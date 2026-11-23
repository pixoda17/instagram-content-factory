#!/usr/bin/env node
// Render a storyboard.json (reel-builder output) to a vertical MP4 with FFmpeg.
//   node tools/render.mjs <storyboard.json> [--out-dir <dir>] [--subtitles] [--fast]
//
// - Scenes with a real asset (video or image) are scaled/cropped to 1080x1920, with simulated camera motion.
// - Scenes with no asset are rendered as clearly labelled PLACEHOLDER cards. If any placeholder is used, the
//   output is named animatic.mp4 (a timing preview), never reel.mp4.
// - text_card scenes are rendered from text (brand logo overlay comes later).
// - Audio: voiceover file (loudness-normalised to about -14 LUFS) and optional music (ducked under the voice).
//   With neither, a silent AAC track is added so the file is valid for Instagram.
// - Nothing is AI-generated. render-report.json records exactly what was used.
import { existsSync, mkdirSync, writeFileSync, rmSync, copyFileSync, readFileSync } from "node:fs";
import { join, resolve, dirname, extname, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { requireBin, runOrThrow } from "./lib/ffmpeg.mjs";
import { PROJECT_ROOT, readJson, createAjv, validateData } from "./lib/schemas.mjs";

const W = 1080, H = 1920, FPS = 30, XFADE_S = 0.4;
const XFADE = { crossfade: "fade", slide_left: "slideleft", slide_up: "slideup", zoom: "zoomin", whip: "wipeleft" };
const VIDEO_EXT = [".mp4", ".mov", ".m4v", ".webm", ".mkv"];
const IMAGE_EXT = [".jpg", ".jpeg", ".png", ".webp"];
const rel = (p) => relative(PROJECT_ROOT, p).split(sep).join("/");

/** Greedy word wrap for drawtext (which does not wrap). */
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
  // Balanced: keep the greedy line count but use the narrowest width that achieves it (no one-word last line).
  const n = greedy(max).length;
  const len = String(text).trim().length;
  for (let width = Math.ceil(len / n); width < max; width++) {
    const lines = greedy(width);
    if (lines.length === n) return lines.join("\n");
  }
  return greedy(max).join("\n");
}

function findFont() {
  const candidates = ["C:/Windows/Fonts/arialbd.ttf", "C:/Windows/Fonts/arial.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "/Library/Fonts/Arial Bold.ttf"];
  const f = candidates.find((p) => existsSync(p));
  if (!f) throw new Error("No usable font found for on-screen text");
  return f;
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

function overlayFilter(overlay, textFile) {
  if (!overlay?.text) return null;
  const big = overlay.position === "center";
  const y = overlay.position === "top" ? "300" : overlay.position === "bottom" ? `h-460-text_h` : "(h-text_h)/2";
  return `drawtext=fontfile=font.ttf:textfile=${textFile}:fontsize=${big ? 68 : 56}:fontcolor=white:line_spacing=14:` +
    `box=1:boxcolor=black@0.6:boxborderw=28:text_align=C:x=(w-text_w)/2:y=${y}`;
}

function srtTime(t) {
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = Math.floor(t % 60), cs = Math.round((t % 1) * 100);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

/** ASS subtitles from scene voiceover, split into ~4-word chunks spread evenly over each scene. */
export function buildAss(scenes) {
  const head = `[Script Info]\nScriptType: v4.00+\nPlayResX: ${W}\nPlayResY: ${H}\n\n[V4+ Styles]\n` +
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n" +
    "Style: Sub,Arial,58,&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,1,0,0,0,100,100,0,0,1,4,1,2,80,80,480,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n";
  let t = 0;
  const lines = [];
  for (const sc of scenes) {
    const words = String(sc.voiceover ?? "").split(/\s+/).filter(Boolean);
    // Balanced chunks of at most 4 words (5 words → 3 + 2, never 4 + 1).
    const count = Math.ceil(words.length / 4);
    const size = Math.ceil(words.length / Math.max(count, 1));
    const chunks = [];
    for (let i = 0; i < words.length; i += size) chunks.push(words.slice(i, i + size).join(" "));
    chunks.forEach((c, i) => {
      const s = t + (sc.duration_s * i) / chunks.length, e = t + (sc.duration_s * (i + 1)) / chunks.length;
      lines.push(`Dialogue: 0,${srtTime(s)},${srtTime(e)},Sub,,0,0,0,,${c.replace(/[{}]/g, "")}`);
    });
    t += sc.duration_s;
  }
  return head + lines.join("\n") + "\n";
}

export function render(storyboardPath, { outDir = null, subtitles = false, fast = false } = {}) {
  const ffmpeg = requireBin("ffmpeg");
  const sbFile = resolve(storyboardPath);
  const sb = readJson(sbFile);
  const check = validateData(createAjv(), PROJECT_ROOT, "reel-builder", sb);
  if (!check.valid) throw new Error(`storyboard is invalid:\n  ${check.errors.join("\n  ")}`);
  const { scenes, audio } = sb.result;
  const pkg = dirname(sbFile);
  const out = resolve(outDir ?? join(pkg, "output"));
  const work = join(pkg, ".render");
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  mkdirSync(out, { recursive: true });
  copyFileSync(findFont(), join(work, "font.ttf"));
  const enc = ["-c:v", "libx264", "-preset", fast ? "veryfast" : "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-r", String(FPS)];
  const report = { storyboard: rel(sbFile), scenes: [], placeholders: [], warnings: [], ai_generated_footage: false };

  const segLens = [];
  scenes.forEach((sc, idx) => {
    const isLast = idx === scenes.length - 1;
    const pad = !isLast && XFADE[sc.transition_out] ? XFADE_S : 0;
    const len = sc.duration_s + pad;
    const frames = Math.round(len * FPS);
    const assetPath = sc.asset ? resolve(PROJECT_ROOT, sc.asset) : null;
    const ext = assetPath ? extname(assetPath).toLowerCase() : "";
    const filters = [];
    let inputs;
    let kind;
    if (assetPath && existsSync(assetPath) && (VIDEO_EXT.includes(ext) || IMAGE_EXT.includes(ext))) {
      kind = VIDEO_EXT.includes(ext) ? "video" : "image";
      inputs = kind === "video" ? ["-i", assetPath] : ["-loop", "1", "-framerate", String(FPS), "-i", assetPath];
      filters.push(`scale=${W}:${H}:force_original_aspect_ratio=increase`, `crop=${W}:${H}`, `fps=${FPS}`, "setsar=1");
      if (kind === "video") filters.push(`tpad=stop_mode=clone:stop_duration=${len}`);
      const mv = motion(sc.camera_movement, frames);
      if (mv) filters.push(mv);
    } else if (sc.visual_type === "text_card") {
      kind = "text_card";
      inputs = ["-f", "lavfi", "-i", `color=c=0x111827:s=${W}x${H}:r=${FPS}:d=${len}`];
      if (!sc.asset) report.warnings.push(`scene ${sc.n}: text card rendered without logo/brand assets`);
    } else {
      kind = "placeholder";
      if (sc.asset) report.warnings.push(`scene ${sc.n}: asset not found or unsupported: ${sc.asset}`);
      report.placeholders.push(sc.n);
      inputs = ["-f", "lavfi", "-i", `color=c=0x2b2f36:s=${W}x${H}:r=${FPS}:d=${len}`];
      writeFileSync(join(work, `ph${sc.n}.txt`), `PLACEHOLDER ${sc.n}: ${sc.visual_type.replace(/_/g, " ")}\n${wrap(sc.subject, 34)}`);
      filters.push(`drawtext=fontfile=font.ttf:textfile=ph${sc.n}.txt:fontsize=36:fontcolor=0xF5C542:line_spacing=8:text_align=C:x=(w-text_w)/2:y=500`);
    }
    if (sc.text_overlay?.text) {
      writeFileSync(join(work, `ov${sc.n}.txt`), wrap(sc.text_overlay.text, sc.text_overlay.position === "center" ? 22 : 26));
      filters.push(overlayFilter(sc.text_overlay, `ov${sc.n}.txt`));
    }
    filters.push("format=yuv420p");
    const seg = `seg${String(sc.n).padStart(2, "0")}.mp4`;
    runOrThrow(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", ...inputs, "-t", String(len), "-vf", filters.join(","), "-an", ...enc, seg], { cwd: work });
    segLens.push(len);
    report.scenes.push({ n: sc.n, kind, asset: kind === "video" || kind === "image" ? sc.asset : null, duration_s: sc.duration_s, transition_out: isLast ? "none" : sc.transition_out });
  });

  // Join segments: xfade where the storyboard asks for a transition, plain concat for cuts.
  const total = scenes.reduce((s, x) => s + x.duration_s, 0);
  const inputs = segLens.flatMap((_, i) => ["-i", `seg${String(scenes[i].n).padStart(2, "0")}.mp4`]);
  // Every link gets the same timebase (AVTB) so xfade can follow concat and vice versa.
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
  if (subtitles) {
    writeFileSync(join(work, "subs.ass"), buildAss(scenes));
    parts.push(`[${acc}]ass=subs.ass:fontsdir=.[vsub]`);
    acc = "vsub";
  }

  // Audio.
  const audioInputs = [];
  const n = segLens.length;
  const voFile = audio.voiceover?.file ? resolve(PROJECT_ROOT, audio.voiceover.file) : null;
  const musicFile = audio.music?.file ? resolve(PROJECT_ROOT, audio.music.file) : null;
  const hasVo = Boolean(voFile && existsSync(voFile));
  const hasMusic = Boolean(musicFile && existsSync(musicFile));
  if (audio.voiceover?.mode !== "none" && !hasVo) report.warnings.push("voiceover planned but no voiceover file found: rendered without voice");
  if (audio.music?.file && !hasMusic) report.warnings.push(`music file not found: ${audio.music.file}`);
  let aLabel;
  if (hasVo) { audioInputs.push("-i", voFile); parts.push(`[${n}:a]loudnorm=I=-14:TP=-1.5:LRA=11,apad[vo]`); aLabel = "vo"; }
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
  writeFileSync(join(work, "graph.txt"), parts.join(";\n"));
  runOrThrow(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", ...inputs, ...audioInputs,
    "-/filter_complex", "graph.txt", "-map", `[${acc}]`, "-map", aLabel.includes(":") ? aLabel : `[${aLabel}]`,
    "-t", total.toFixed(3), ...enc, "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-movflags", "+faststart", outFile], { cwd: work });

  const cover = join(out, `${name}-cover.jpg`);
  runOrThrow(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", "-ss", String(Math.min(1, total / 2)), "-i", outFile, "-frames:v", "1", "-q:v", "3", cover]);

  Object.assign(report, {
    output: rel(outFile), cover: rel(cover), kind: name, total_duration_s: total, subtitles,
    voiceover: hasVo ? rel(voFile) : null, music: hasMusic ? rel(musicFile) : null, rendered_at: new Date().toISOString(),
  });
  writeFileSync(join(out, "render-report.json"), JSON.stringify(report, null, 2) + "\n");
  rmSync(work, { recursive: true, force: true });
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const i = args.indexOf("--out-dir");
  const sb = args.find((x, j) => !x.startsWith("--") && args[j - 1] !== "--out-dir");
  try {
    if (!sb) throw new Error("usage: node tools/render.mjs <storyboard.json> [--out-dir <dir>] [--subtitles] [--fast]");
    const r = render(sb, { outDir: i > -1 ? args[i + 1] : null, subtitles: args.includes("--subtitles"), fast: args.includes("--fast") });
    console.log(`RENDERED ${r.output} (${r.kind}, ${r.total_duration_s} s)`);
    if (r.placeholders.length) console.log(`  placeholders for scenes: ${r.placeholders.join(", ")} (timing preview only, not a finished Reel)`);
    for (const w of r.warnings) console.log(`  warning: ${w}`);
  } catch (e) {
    console.error(`ERROR: ${e.message}`);
    process.exit(1);
  }
}
