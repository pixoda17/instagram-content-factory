#!/usr/bin/env node
// Render a storyboard.json (reel-builder output) to a vertical MP4 with FFmpeg.
//   node tools/render.mjs <storyboard.json> [--template <name>] [--subtitles-file <subtitles.ass>]
//                         [--preview-subtitles] [--out-dir <dir>] [--fast]
//
// Modular: every visual setting comes from templates/video/<name>.json (default: neutral "default").
// - Scenes with a real asset (video or image) are scaled/cropped to 1080x1920, with simulated camera motion.
// - Scenes without an asset become labelled PLACEHOLDER cards; the output is then animatic.mp4, never reel.mp4.
// - Subtitles: --subtitles-file burns voice-synced subtitles (tools/subtitles.mjs build). --preview-subtitles
//   burns script-timed subtitles for previews only; they are recorded as "script-timing" and fail the package gate.
// - Voiceover: the original file is only read. Its SHA-256 is checked before and after rendering.
//   The output is loudness-normalised (about -14 LUFS); music is ducked under the voice.
// - Nothing is AI-generated. render-report.json records exactly what was used.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync, rmSync, copyFileSync, readFileSync } from "node:fs";
import { join, resolve, dirname, extname, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { requireBin, runOrThrow } from "./lib/ffmpeg.mjs";
import { PROJECT_ROOT, readJson, createAjv, validateData } from "./lib/schemas.mjs";
import { loadTemplate } from "./lib/template.mjs";
import { buildCues, toAss, DEFAULT_RULES } from "./lib/subtitles.mjs";

const W = 1080, H = 1920, FPS = 30, XFADE_S = 0.4;
const XFADE = { crossfade: "fade", slide_left: "slideleft", slide_up: "slideup", zoom: "zoomin", whip: "wipeleft" };
const VIDEO_EXT = [".mp4", ".mov", ".m4v", ".webm", ".mkv"];
const IMAGE_EXT = [".jpg", ".jpeg", ".png", ".webp"];
const rel = (p) => relative(PROJECT_ROOT, p).split(sep).join("/");
const sha256 = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");

/** Balanced word wrap for drawtext (which does not wrap): keeps the greedy line count, avoids one-word last lines. */
export function wrap(text, max = 22) {
  const greedy = (width) => {
    const lines = [];
    let line = "";
    for (const word of String(text).split(/\s+/).filter(Boolean)) {
      if ((line + " " + word).trim().length > width && line) { lines.push(line); line = word; }
      else line = (line + " " + word).trim();
    }
    if (line) lines.push(line);
    return lines;
  };
  const n = greedy(max).length;
  const len = String(text).trim().length;
  for (let width = Math.ceil(len / n); width < max; width++) {
    const lines = greedy(width);
    if (lines.length === n) return lines.join("\n");
  }
  return greedy(max).join("\n");
}

/** Camera motion as a zoompan filter (d=1 → one output frame per input frame). */
function motion(move, frames) {
  const N = Math.max(frames - 1, 1);
  const zp = (z, x, y) => `zoompan=z='${z}':x='${x}':y='${y}':d=1:s=${W}x${H}:fps=${FPS}`;
  const cx = "iw/2-(iw/zoom/2)", cy = "ih/2-(ih/zoom/2)";
  switch (move) {
    case "zoom_in": return zp(`1+0.10*on/${N}`, cx, cy);
    case "push_in": return zp(`1+0.18*on/${N}`, cx, cy);
    case "zoom_out": return zp(`1.10-0.10*on/${N}`, cx, cy);
    case "pull_out": return zp(`1.18-0.18*on/${N}`, cx, cy);
    case "pan_left": return zp("1.12", `(iw-iw/zoom)*(1-on/${N})`, cy);
    case "pan_right": return zp("1.12", `(iw-iw/zoom)*on/${N}`, cy);
    case "tilt_up": return zp("1.12", cx, `(ih-ih/zoom)*(1-on/${N})`);
    case "tilt_down": return zp("1.12", cx, `(ih-ih/zoom)*on/${N}`);
    default: return null; // static, handheld, orbit: no simulated motion
  }
}

/**
 * Two-pass EBU R128 normalisation to about -14 LUFS: measure the voice first, then apply a linear gain
 * (single-pass loudnorm undershoots on speech with pauses and squeezes dynamics). Reads the voice file only.
 */
export function loudnormTwoPass(ffmpeg, voiceFile, target = { I: -14, TP: -1.5, LRA: 11 }) {
  const base = `loudnorm=I=${target.I}:TP=${target.TP}:LRA=${target.LRA}`;
  const log = runOrThrow(ffmpeg, ["-hide_banner", "-nostats", "-i", voiceFile, "-af", `${base}:print_format=json`, "-f", "null", "-"]).stderr;
  const json = log.slice(log.lastIndexOf("{"), log.lastIndexOf("}") + 1);
  let m;
  try { m = JSON.parse(json); } catch { return base; }
  if (!Number.isFinite(Number(m.input_i)) || Number(m.input_i) < -70) return base; // silent input: nothing to measure
  return `${base}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
}

/** Script-timed words (each scene's voiceover spread evenly over the scene). Previews only. */
export function scriptTimedWords(scenes) {
  let t = 0;
  const words = [];
  for (const sc of scenes) {
    const ws = String(sc.voiceover ?? "").split(/\s+/).filter(Boolean);
    ws.forEach((w, i) => words.push({ text: w, start: t + (sc.duration_s * i) / ws.length, end: t + (sc.duration_s * (i + 1)) / ws.length }));
    t += sc.duration_s;
  }
  return words;
}

/** Preview ASS from script timing (NOT synced to a voice). */
export function buildAss(scenes, tpl = loadTemplate("default")) {
  return toAss(buildCues(scriptTimedWords(scenes), { ...DEFAULT_RULES, ...tpl.subtitles.rules }), tpl.subtitles.style);
}

export function render(storyboardPath, { outDir = null, template = "default", subtitlesFile = null, previewSubtitles = false, fast = false } = {}) {
  const ffmpeg = requireBin("ffmpeg");
  const tpl = loadTemplate(template);
  const sbFile = resolve(storyboardPath);
  const sb = readJson(sbFile);
  const check = validateData(createAjv(), PROJECT_ROOT, "reel-builder", sb);
  if (!check.valid) throw new Error(`storyboard is invalid:\n  ${check.errors.join("\n  ")}`);
  if (subtitlesFile && previewSubtitles) throw new Error("use either --subtitles-file or --preview-subtitles, not both");
  const { scenes, audio } = sb.result;
  const pkg = dirname(sbFile);
  const out = resolve(outDir ?? join(pkg, "output"));
  const work = join(pkg, ".render");
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  mkdirSync(out, { recursive: true });
  const font = tpl.fonts.candidates.find((p) => existsSync(p));
  if (!font) throw new Error(`template ${tpl.name}: none of its fonts exist on this machine`);
  copyFileSync(font, join(work, "font.ttf"));
  const enc = ["-c:v", "libx264", "-preset", fast ? "veryfast" : "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-r", String(FPS)];
  const report = { storyboard: rel(sbFile), template: tpl.name, brand_specific_template: tpl.brand_specific, scenes: [], placeholders: [], warnings: [], ai_generated_footage: false };
  const ov = tpl.overlay;

  // Voiceover: hash first; the original file is never written.
  const voFile = audio.voiceover?.file ? resolve(PROJECT_ROOT, audio.voiceover.file) : null;
  const hasVo = Boolean(voFile && existsSync(voFile));
  const voHashBefore = hasVo ? sha256(voFile) : null;

  const segLens = [];
  scenes.forEach((sc, idx) => {
    const isLast = idx === scenes.length - 1;
    const pad = !isLast && XFADE[sc.transition_out] ? XFADE_S : 0;
    const len = sc.duration_s + pad;
    const frames = Math.round(len * FPS);
    const assetPath = sc.asset ? resolve(PROJECT_ROOT, sc.asset) : null;
    const ext = assetPath ? extname(assetPath).toLowerCase() : "";
    const filters = [];
    let inputs, kind;
    if (assetPath && existsSync(assetPath) && (VIDEO_EXT.includes(ext) || IMAGE_EXT.includes(ext))) {
      kind = VIDEO_EXT.includes(ext) ? "video" : "image";
      inputs = kind === "video" ? ["-i", assetPath] : ["-loop", "1", "-framerate", String(FPS), "-i", assetPath];
      filters.push(`scale=${W}:${H}:force_original_aspect_ratio=increase`, `crop=${W}:${H}`, `fps=${FPS}`, "setsar=1");
      if (kind === "video") filters.push(`tpad=stop_mode=clone:stop_duration=${len}`);
      const mv = motion(sc.camera_movement, frames);
      if (mv) filters.push(mv);
    } else if (sc.visual_type === "text_card") {
      kind = "text_card";
      inputs = ["-f", "lavfi", "-i", `color=c=${tpl.text_card.background}:s=${W}x${H}:r=${FPS}:d=${len}`];
      if (!tpl.end_card.logo) report.warnings.push(`scene ${sc.n}: text card rendered without a logo (no brand kit yet)`);
    } else {
      kind = "placeholder";
      if (sc.asset) report.warnings.push(`scene ${sc.n}: asset not found or unsupported: ${sc.asset}`);
      report.placeholders.push(sc.n);
      const ph = tpl.placeholder;
      inputs = ["-f", "lavfi", "-i", `color=c=${ph.background}:s=${W}x${H}:r=${FPS}:d=${len}`];
      writeFileSync(join(work, `ph${sc.n}.txt`), `PLACEHOLDER ${sc.n}: ${sc.visual_type.replace(/_/g, " ")}\n${wrap(sc.subject, 34)}`);
      filters.push(`drawtext=fontfile=font.ttf:textfile=ph${sc.n}.txt:fontsize=${ph.font_size}:fontcolor=${ph.font_colour}:line_spacing=8:text_align=C:x=(w-text_w)/2:y=${ph.y}`);
    }
    if (sc.text_overlay?.text) {
      const pos = ov.positions[sc.text_overlay.position] ?? ov.positions.center;
      writeFileSync(join(work, `ov${sc.n}.txt`), wrap(sc.text_overlay.text, pos.wrap));
      filters.push(`drawtext=fontfile=font.ttf:textfile=ov${sc.n}.txt:fontsize=${pos.font_size}:fontcolor=${ov.font_colour}:line_spacing=${ov.line_spacing}:` +
        `box=1:boxcolor=${ov.box_colour}:boxborderw=${ov.box_border}:text_align=C:x=(w-text_w)/2:y=${pos.y}`);
    }
    filters.push("format=yuv420p");
    const seg = `seg${String(sc.n).padStart(2, "0")}.mp4`;
    runOrThrow(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", ...inputs, "-t", String(len), "-vf", filters.join(","), "-an", ...enc, seg], { cwd: work });
    segLens.push(len);
    report.scenes.push({ n: sc.n, kind, asset: kind === "video" || kind === "image" ? sc.asset : null, duration_s: sc.duration_s, transition_out: isLast ? "none" : sc.transition_out });
  });

  // Join segments. Every link gets the same timebase (AVTB) so xfade can follow concat and vice versa.
  const total = scenes.reduce((s, x) => s + x.duration_s, 0);
  const inputs = segLens.flatMap((_, i) => ["-i", `seg${String(scenes[i].n).padStart(2, "0")}.mp4`]);
  const parts = segLens.map((_, i) => `[${i}:v]setpts=PTS-STARTPTS,fps=${FPS},settb=AVTB,setsar=1[s${i}]`);
  let acc = "s0", accLen = segLens[0];
  for (let i = 1; i < segLens.length; i++) {
    const tr = XFADE[scenes[i - 1].transition_out];
    const outLabel = `j${i}`;
    if (tr) {
      parts.push(`[${acc}]settb=AVTB[a${i}]`);
      parts.push(`[a${i}][s${i}]xfade=transition=${tr}:duration=${XFADE_S}:offset=${(accLen - XFADE_S).toFixed(3)}[${outLabel}]`);
      accLen += segLens[i] - XFADE_S;
    } else {
      parts.push(`[${acc}][s${i}]concat=n=2:v=1:a=0[${outLabel}]`);
      accLen += segLens[i];
    }
    acc = outLabel;
  }
  let subtitles = null;
  if (subtitlesFile) {
    const src = resolve(subtitlesFile);
    if (!existsSync(src)) throw new Error(`subtitles file not found: ${subtitlesFile}`);
    const metaFile = join(dirname(src), "subtitles.json");
    const meta = existsSync(metaFile) ? readJson(metaFile) : null;
    copyFileSync(src, join(work, "subs.ass"));
    subtitles = { source: meta?.source ?? "unknown", file: rel(src) };
    if (meta?.voice_sha256 && hasVo && meta.voice_sha256 !== voHashBefore) throw new Error("subtitles were built from a different voice recording than the storyboard's voiceover file");
  } else if (previewSubtitles) {
    writeFileSync(join(work, "subs.ass"), buildAss(scenes, tpl));
    subtitles = { source: "script-timing", file: null };
    report.warnings.push("subtitles are script-timed (preview only), not synced to a recorded voice");
  }
  if (subtitles) {
    parts.push(`[${acc}]ass=subs.ass:fontsdir=.[vsub]`);
    acc = "vsub";
  }

  // Audio.
  const audioInputs = [];
  const n = segLens.length;
  const musicFile = audio.music?.file ? resolve(PROJECT_ROOT, audio.music.file) : null;
  const hasMusic = Boolean(musicFile && existsSync(musicFile));
  if (audio.voiceover?.mode !== "none" && !hasVo) report.warnings.push("voiceover planned but no voiceover file found: rendered without voice");
  if (audio.music?.file && !hasMusic) report.warnings.push(`music file not found: ${audio.music.file}`);
  let aLabel;
  if (hasVo) {
    audioInputs.push("-i", voFile);
    parts.push(`[${n}:a]${loudnormTwoPass(ffmpeg, voFile)},apad[vo]`);
    aLabel = "vo";
  }
  if (hasMusic) {
    const mi = n + (hasVo ? 1 : 0);
    audioInputs.push("-stream_loop", "-1", "-i", musicFile);
    if (hasVo && audio.ducking) {
      parts.push(`[${mi}:a]volume=0.25[mus]`, `[vo]asplit=2[vo1][vo2]`, `[mus][vo2]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=300[duck]`, `[vo1][duck]amix=inputs=2:duration=first:normalize=0[mix]`);
      aLabel = "mix";
    } else if (hasVo) {
      parts.push(`[${mi}:a]volume=0.12[mus]`, `[vo][mus]amix=inputs=2:duration=first:normalize=0[mix]`);
      aLabel = "mix";
    } else {
      parts.push(`[${mi}:a]volume=0.5,loudnorm=I=-14:TP=-1.5[mus]`);
      aLabel = "mus";
    }
  }
  if (!aLabel) {
    audioInputs.push("-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo");
    aLabel = `${n}:a`;
  }
  const name = report.placeholders.length ? "animatic" : "reel";
  const outFile = join(out, `${name}.mp4`);
  if (hasVo && resolve(outFile) === voFile) throw new Error("output path would overwrite the voiceover file");
  writeFileSync(join(work, "graph.txt"), parts.join(";\n"));
  runOrThrow(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", ...inputs, ...audioInputs,
    "-/filter_complex", "graph.txt", "-map", `[${acc}]`, "-map", aLabel.includes(":") ? aLabel : `[${aLabel}]`,
    "-t", total.toFixed(3), ...enc, "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-movflags", "+faststart", outFile], { cwd: work });

  const cover = join(out, `${name}-cover.jpg`);
  runOrThrow(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", "-ss", String(Math.min(1, total / 2)), "-i", outFile, "-frames:v", "1", "-q:v", "3", cover]);

  let voiceover = null;
  if (hasVo) {
    const after = sha256(voFile);
    if (after !== voHashBefore) throw new Error("the original voiceover file changed during rendering");
    voiceover = { file: rel(voFile), sha256: voHashBefore, unchanged: true };
  }
  Object.assign(report, {
    output: rel(outFile), output_sha256: sha256(outFile), cover: rel(cover), kind: name, total_duration_s: Math.round(total * 1000) / 1000,
    subtitles, voiceover, music: hasMusic ? rel(musicFile) : null, rendered_at: new Date().toISOString(),
  });
  writeFileSync(join(out, "render-report.json"), JSON.stringify(report, null, 2) + "\n");
  rmSync(work, { recursive: true, force: true });
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const get = (f) => { const i = args.indexOf(f); return i > -1 ? args[i + 1] : null; };
  const valued = ["--out-dir", "--template", "--subtitles-file"];
  const sb = args.find((x, j) => !x.startsWith("--") && !valued.includes(args[j - 1]));
  try {
    if (!sb) throw new Error("usage: node tools/render.mjs <storyboard.json> [--template <name>] [--subtitles-file <ass>] [--preview-subtitles] [--out-dir <dir>] [--fast]");
    const r = render(sb, { outDir: get("--out-dir"), template: get("--template") ?? "default", subtitlesFile: get("--subtitles-file"), previewSubtitles: args.includes("--preview-subtitles"), fast: args.includes("--fast") });
    console.log(`RENDERED ${r.output} (${r.kind}, ${r.total_duration_s.toFixed(2)} s, template ${r.template})`);
    if (r.placeholders.length) console.log(`  placeholders for scenes: ${r.placeholders.join(", ")} (timing preview only, not a finished Reel)`);
    if (r.voiceover) console.log(`  voiceover preserved: ${r.voiceover.file} (sha256 unchanged)`);
    for (const w of r.warnings) console.log(`  warning: ${w}`);
  } catch (e) {
    console.error(`ERROR: ${e.message}`);
    process.exit(1);
  }
}
