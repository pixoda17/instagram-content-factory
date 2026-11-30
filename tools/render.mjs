#!/usr/bin/env node
// Render a storyboard.json (reel-builder output) to a vertical 1080x1920 MP4 with FFmpeg.
//
//   FINAL (default):  node tools/render.mjs <storyboard.json> --subtitles-file <subtitles/subtitles.ass> [--template <name>]
//   PREVIEW:          node tools/render.mjs <storyboard.json> --preview [--preview-subtitles | --subtitles-file <ass>]
//
// FINAL mode never shows a placeholder. It refuses to render, naming each scene that is missing a recording or has a
// problem (tools/assets.mjs check), and it requires the owner's voice and voice-synced subtitles. Output:
// output/reel.mp4 (+ reel-cover.jpg, reel-render-report.json). An existing reel is moved to output/versions/ first.
// PREVIEW mode may use labelled placeholders and writes output/previews/preview-<time>.mp4. Neither mode ever
// touches output/animatic.mp4 or any other existing preview.
//
// Footage comes only from the owner's files listed in content/<run>/assets.json (file, in/out, layout, focus, blur),
// or a scene is animation-first (assets.json "animation": kinetic_text, ui_mockup, dashboard_cards, workflow, counter,
// brand_reveal, cta). Recordings are optional; conceptual UI is labelled "Illustrative".
// Layouts: "framed" = whole screen recording in a rounded card on a gradient; "fill" = crop to the focus area and fill
// the frame. Motion: eased zoom/pan, text fade-and-rise, progress bar, end-card recap of the script's own steps.
// Every visual setting comes from templates/video/<name>.json. Nothing is AI-generated.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync, rmSync, copyFileSync, readFileSync, renameSync, readdirSync } from "node:fs";
import { join, resolve, dirname, extname, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { requireBin, runOrThrow } from "./lib/ffmpeg.mjs";
import { PROJECT_ROOT, readJson, createAjv, validateData } from "./lib/schemas.mjs";
import { loadTemplate } from "./lib/template.mjs";
import { buildCues, toAss, DEFAULT_RULES } from "./lib/subtitles.mjs";
import { loadManifest, checkAssets, probeMedia, effectiveLayout, VIDEO_EXT, IMAGE_EXT, XFADE_PAD_S } from "./lib/assets.mjs";
import { animationScene } from "./lib/animations.mjs";

const W = 1080, H = 1920, FPS = 30, XFADE_S = XFADE_PAD_S;
const XFADE = { crossfade: "fade", slide_left: "slideleft", slide_up: "slideup", zoom: "zoomin", whip: "wipeleft" };
const rel = (p) => relative(PROJECT_ROOT, p).split(sep).join("/");
const sha256 = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const even = (n) => Math.max(2, Math.round(n / 2) * 2);
const stamp = () => new Date().toISOString().replace(/[:.]/g, "-").replace("T", "_").slice(0, 19);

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

/** Smoothstep easing of scene time t over L seconds, as an FFmpeg expression. */
const ease = (L) => `(min(t/${L},1)*min(t/${L},1)*(3-2*min(t/${L},1)))`;

/** Camera plan for a scene: zoom from z0 to z1 while the view centre moves from c0 to c1 (fractions). */
export function cameraPlan(move, tpl, focusCentre = null) {
  const c = focusCentre ?? { x: 0.5, y: 0.5 };
  const dz = tpl.motion.default_zoom, fz = tpl.motion.focus_zoom;
  const toward = (z1) => ({ z0: 1, z1, c0: { x: 0.5, y: 0.5 }, c1: c });
  switch (move) {
    case "zoom_in": return toward(focusCentre ? 1 + fz * 0.6 : 1.10);
    case "push_in": return toward(focusCentre ? 1 + fz : 1.18);
    case "zoom_out": return { z0: 1.10, z1: 1, c0: c, c1: { x: 0.5, y: 0.5 } };
    case "pull_out": return { z0: 1.18, z1: 1, c0: c, c1: { x: 0.5, y: 0.5 } };
    case "pan_left": return { z0: 1.12, z1: 1.12, c0: { x: 0.62, y: c.y }, c1: { x: 0.38, y: c.y } };
    case "pan_right": return { z0: 1.12, z1: 1.12, c0: { x: 0.38, y: c.y }, c1: { x: 0.62, y: c.y } };
    case "tilt_up": return { z0: 1.12, z1: 1.12, c0: { x: c.x, y: 0.62 }, c1: { x: c.x, y: 0.38 } };
    case "tilt_down": return { z0: 1.12, z1: 1.12, c0: { x: c.x, y: 0.38 }, c1: { x: c.x, y: 0.62 } };
    default: return focusCentre ? toward(1 + dz * 2) : { z0: 1, z1: 1 + dz, c0: c, c1: c }; // static/handheld/orbit: subtle drift
  }
}

/** Smooth zoom/pan of a w×h picture, keeping its size (scale per frame, then crop around the moving centre). */
function cameraFilter(w, h, plan, L) {
  const E = ease(L);
  const Z = `(${plan.z0}+(${plan.z1 - plan.z0})*${E})`;
  const CX = `(${plan.c0.x}+(${plan.c1.x - plan.c0.x})*${E})`, CY = `(${plan.c0.y}+(${plan.c1.y - plan.c0.y})*${E})`;
  if (plan.z0 === 1 && plan.z1 === 1) return null;
  return `scale=w='trunc(${w}*${Z}/2)*2':h='trunc(${h}*${Z}/2)*2':eval=frame:flags=bicubic,` +
    `crop=${w}:${h}:x='clip(${CX}*in_w-${w / 2},0,in_w-${w})':y='clip(${CY}*in_h-${h / 2},0,in_h-${h})'`;
}

/** Animated drawtext (fade + rise) for an overlay box. */
function textFilter(file, fontSize, y, tpl, { delay = null, colour = null, box = true, font = null } = {}) {
  const ov = tpl.overlay, an = tpl.text_animation;
  const d = delay ?? an.delay_s, T = an.duration_s;
  const p = `min(1,max(0,(t-${d})/${T}))`;
  const alpha = an.enabled ? `:alpha='${p}'` : "";
  const yy = an.enabled ? `'${y}+${an.rise_px}*(1-${p})'` : `'${y}'`;
  return `drawtext=fontfile=${font ?? tpl.runtime?.fontUi ?? "font.ttf"}:textfile=${file}:fontsize=${fontSize}:fontcolor=${colour ?? ov.font_colour}:line_spacing=${ov.line_spacing}` +
    (box ? `:box=1:boxcolor=${ov.box_colour}:boxborderw=${ov.box_border}` : "") + `:text_align=C:x=(w-text_w)/2:y=${yy}${alpha}`;
}

/** Make rounded-corner mask and soft shadow PNGs for the framed card. */
function cardAssets(ffmpeg, work, cw, ch, radius) {
  const rr = (w, h, r) => `if(gt(abs(X-${w}/2),${w}/2-${r})*gt(abs(Y-${h}/2),${h}/2-${r}),if(lte(hypot(abs(X-${w}/2)-(${w}/2-${r}),abs(Y-${h}/2)-(${h}/2-${r})),${r}),255,0),255)`;
  const mask = join(work, `mask_${cw}x${ch}.png`), shadow = join(work, `shadow_${cw}x${ch}.png`);
  if (!existsSync(mask)) runOrThrow(ffmpeg, ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=black:s=${cw}x${ch}`, "-vf", `format=gray,geq=lum='${rr(cw, ch, radius)}'`, "-frames:v", "1", mask]);
  if (!existsSync(shadow)) runOrThrow(ffmpeg, ["-v", "error", "-y", "-i", mask, "-vf", "pad=iw+120:ih+120:60:60:black,gblur=sigma=22", "-frames:v", "1", shadow]);
  return { mask, shadow };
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
  if (!Number.isFinite(Number(m.input_i)) || Number(m.input_i) < -70) return base;
  return `${base}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
}

/** Explain exactly which scenes block a final render. */
export function blockingReport(report) {
  const lines = [];
  for (const s of report.scenes) if (s.status !== "ok") lines.push(`scene ${s.n} (${s.duration_s.toFixed(2)} s): ${s.problems.join("; ")}. Needs: ${s.needs}`);
  if (report.voiceover.status !== "ok") lines.push(`voice: ${report.voiceover.detail}`);
  return lines;
}

export function render(storyboardPath, { mode = "final", outDir = null, template = "default", subtitlesFile = null, previewSubtitles = false, fast = false } = {}) {
  const ffmpeg = requireBin("ffmpeg");
  const tpl = loadTemplate(template);
  const sbFile = resolve(storyboardPath);
  const sb = readJson(sbFile);
  const check = validateData(createAjv(), PROJECT_ROOT, "reel-builder", sb);
  if (!check.valid) throw new Error(`storyboard is invalid:\n  ${check.errors.join("\n  ")}`);
  if (!["final", "preview"].includes(mode)) throw new Error(`unknown mode ${mode}`);
  if (subtitlesFile && previewSubtitles) throw new Error("use either --subtitles-file or --preview-subtitles, not both");
  const pkg = dirname(sbFile);
  const manifest = loadManifest(pkg);
  const { scenes, audio } = sb.result;

  // FINAL: every scene needs a real, checked recording; voice and voice-synced subtitles are required.
  if (mode === "final") {
    const ar = checkAssets(pkg, sb, manifest ?? { run_id: "", voiceover: { file: audio.voiceover?.file ?? null }, scenes: [] });
    const blocking = blockingReport(ar);
    if (blocking.length) throw new Error(`final render refused: ${blocking.length} item(s) missing or need fixing:\n  ${blocking.join("\n  ")}`);
    if (previewSubtitles) throw new Error("final render refused: script-timed subtitles are for previews only");
    if (!subtitlesFile) throw new Error("final render refused: build voice-synced subtitles first (tools/subtitles.mjs build) and pass --subtitles-file");
  }

  const baseOut = resolve(outDir ?? join(pkg, "output"));
  const out = mode === "final" ? baseOut : join(baseOut, "previews");
  const work = join(pkg, ".render");
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  mkdirSync(out, { recursive: true });
  const font = tpl.fonts.candidates.find((p) => existsSync(p));
  if (!font) throw new Error(`template ${tpl.name}: none of its fonts exist on this machine`);
  copyFileSync(font, join(work, "font.ttf"));
  // Typeface roles (brand templates): headline font for hooks/CTA, supporting font for labels/cards/overlays.
  // Files are copied as-is (no conversion) and recorded with their hashes in the render report.
  const fontRole = (role) => {
    const f = tpl.fonts[role] ? resolve(PROJECT_ROOT, tpl.fonts[role]) : null;
    if (tpl.fonts[role] && !existsSync(f)) throw new Error(`template ${tpl.name}: ${role} font not found: ${tpl.fonts[role]} (see tools/fonts.lock.json)`);
    const name = `font-${role}${f ? extname(f).toLowerCase() : ".ttf"}`;
    copyFileSync(f ?? font, join(work, name));
    return { name, file: rel(f ?? font), sha256: sha256(f ?? font) };
  };
  const fonts = { headline: fontRole("headline"), supporting: fontRole("supporting"), ...(tpl.fonts.body ? { body: fontRole("body") } : {}) };
  tpl.runtime = { fontHead: fonts.headline.name, fontUi: fonts.supporting.name, fontBody: (fonts.body ?? fonts.supporting).name, fontUses: {} };
  // Template transitions (e.g. softer wipes for a brand) override the defaults; storyboard transition names stay.
  const xfadeName = (tr) => (XFADE[tr] ? (tpl.transitions?.[tr] ?? XFADE[tr]) : null);
  const enc = ["-c:v", "libx264", "-preset", fast ? "veryfast" : "medium", "-crf", "19", "-pix_fmt", "yuv420p", "-r", String(FPS)];
  const report = { mode, storyboard: rel(sbFile), template: tpl.name, brand_specific_template: tpl.brand_specific, fonts, scenes: [], placeholders: [], warnings: [], ai_generated_footage: false };
  const fr = tpl.layouts.framed;
  const gradient = (len) => `gradients=s=${W}x${H}:c0=${fr.background.c0}:c1=${fr.background.c1}:x0=0:y0=0:x1=${W}:y1=${H}:speed=0.004:d=${len}:r=${FPS}`;

  // Voiceover: hashed first; the original file is never written.
  const voRel = manifest?.voiceover?.file ?? audio.voiceover?.file ?? null;
  const voFile = voRel ? resolve(PROJECT_ROOT, voRel) : null;
  const hasVo = Boolean(voFile && existsSync(voFile));
  const voHashBefore = hasVo ? sha256(voFile) : null;

  // Voice word timings (from the voice-synced subtitles) drive kinetic typography in animation scenes.
  const subMetaPath = subtitlesFile ? join(dirname(resolve(subtitlesFile)), "subtitles.json") : null;
  const voiceWords = subMetaPath && existsSync(subMetaPath) ? (readJson(subMetaPath).words ?? []) : [];

  // Steps shown on the end card come from the storyboard's own step overlays (nothing invented).
  const steps = scenes.map((s) => s.text_overlay?.text ?? "").filter((t) => /^Step \d+:/i.test(t));

  const segLens = [];
  scenes.forEach((sc, idx) => {
    const isLast = idx === scenes.length - 1;
    const len = sc.duration_s + (!isLast && XFADE[sc.transition_out] ? XFADE_S : 0);
    const entry = manifest?.scenes.find((x) => x.n === sc.n) ?? null;
    const assetRel = entry?.file ?? sc.asset ?? null;
    const assetPath = assetRel ? resolve(PROJECT_ROOT, assetRel) : null;
    const ext = assetPath ? extname(assetPath).toLowerCase() : "";
    const inputs = [];
    const g = [];
    let kind, v = "[0:v]";
    const usable = assetPath && existsSync(assetPath) && (VIDEO_EXT.includes(ext) || IMAGE_EXT.includes(ext)) && sc.visual_type !== "text_card";

    if (usable) {
      const media = probeMedia(assetPath);
      kind = media.kind;
      const inPt = entry?.in ?? 0;
      inputs.push(...(kind === "video" ? ["-ss", String(inPt), "-t", String(len + 0.5), "-i", assetPath] : ["-loop", "1", "-framerate", String(FPS), "-t", String(len), "-i", assetPath]));
      const sw = media.width, sh = media.height;
      g.push(`[0:v]fps=${FPS},setsar=1,format=yuv420p${kind === "video" ? `,tpad=stop_mode=clone:stop_duration=${len}` : ""}[src0]`);
      v = "[src0]";
      // Privacy blur (fractions of the source; optional window in seconds from the in-point).
      (entry?.blur ?? []).forEach((b, i) => {
        const bx = Math.round(b.x * sw), by = Math.round(b.y * sh), bw = even(b.w * sw), bh = even(b.h * sh);
        const en = b.from !== undefined || b.to !== undefined ? `:enable='between(t,${b.from ?? 0},${b.to ?? 99999})'` : "";
        g.push(`${v}split=2[bA${i}][bB${i}]`, `[bB${i}]crop=${bw}:${bh}:${bx}:${by},gblur=sigma=28:steps=3[bC${i}]`, `[bA${i}][bC${i}]overlay=${bx}:${by}${en}[src${i + 1}]`);
        v = `[src${i + 1}]`;
      });
      const layout = effectiveLayout(entry ?? { layout: "auto" }, media);
      const focus = entry?.focus ?? null;
      if (layout === "fill") {
        // Crop a 9:16 region around the focus area (or the centre), then fill the frame.
        const fx = (focus?.x ?? 0) * sw, fy = (focus?.y ?? 0) * sh, fw = (focus?.w ?? 1) * sw, fh = (focus?.h ?? 1) * sh;
        let rw = fw, rh = fh;
        if (rw / rh > W / H) rh = rw * H / W; else rw = rh * W / H;
        const k = Math.min(1, sw / rw, sh / rh);
        rw = even(rw * k); rh = even(rh * k);
        const rx = Math.round(Math.min(Math.max(fx + fw / 2 - rw / 2, 0), sw - rw)), ry = Math.round(Math.min(Math.max(fy + fh / 2 - rh / 2, 0), sh - rh));
        g.push(`${v}crop=${rw}:${rh}:${rx}:${ry},scale=${W}:${H}:flags=lanczos[filled]`);
        const cam = cameraFilter(W, H, cameraPlan(sc.camera_movement, tpl), len);
        g.push(`[filled]${cam ?? "null"}[base]`);
      } else {
        // Framed: whole screen in a rounded card with a soft shadow, on a gradient; zoom happens inside the card.
        const cw = even(fr.width), ch = even(cw * sh / sw);
        const fc = focus ? { x: focus.x + focus.w / 2, y: focus.y + focus.h / 2 } : null;
        const cam = cameraFilter(cw, ch, cameraPlan(sc.camera_movement, tpl, fc), len);
        const { mask, shadow } = cardAssets(ffmpeg, work, cw, ch, fr.radius);
        const n0 = 1;
        inputs.push("-f", "lavfi", "-i", gradient(len), "-loop", "1", "-t", String(len), "-i", mask, "-loop", "1", "-t", String(len), "-i", shadow);
        const cy = fr.y, cx = (W - cw) / 2;
        g.push(`${v}scale=${cw}:${ch}:flags=lanczos${cam ? "," + cam : ""},format=yuva420p[card0]`,
          `[${n0 + 1}:v]format=gray,scale=${cw}:${ch}[m]`, `[card0][m]alphamerge[card]`);
        if (fr.shadow) {
          g.push(`color=c=black:s=${cw + 120}x${ch + 120}:r=${FPS}:d=${len},format=yuva420p[sblk]`, `[${n0 + 2}:v]format=gray,scale=${cw + 120}:${ch + 120}[sm]`,
            `[sblk][sm]alphamerge,colorchannelmixer=aa=0.55[shadow]`, `[${n0}:v]format=yuv420p[bg]`, `[bg][shadow]overlay=${cx - 60}:${cy - 60 + 18}[bgs]`, `[bgs][card]overlay=${cx}:${cy}[base]`);
        } else g.push(`[${n0}:v]format=yuv420p[bg]`, `[bg][card]overlay=${cx}:${cy}[base]`);
      }
      report.scenes.push({ n: sc.n, kind, layout, asset: assetRel, in: entry?.in ?? 0, focus, blur_areas: (entry?.blur ?? []).length, duration_s: sc.duration_s });
    } else if (entry?.animation) {
      // Animation-first scene (no recording): kinetic text timed to the voice's words, illustrative UI, cards, etc.
      kind = "animation";
      const sceneStart = scenes.slice(0, idx).reduce((a, s) => a + s.duration_s, 0);
      const sceneWords = voiceWords.filter((w) => w.start >= sceneStart - 0.05 && w.start < sceneStart + sc.duration_s - 0.05).map((w) => ({ text: w.text, start: w.start - sceneStart }));
      const a = animationScene(ffmpeg, work, { sceneN: sc.n, anim: entry.animation, tpl, len, words: sceneWords });
      inputs.push(...a.inputs);
      g.push(...a.graph);
      report.scenes.push({ n: sc.n, kind, animation: entry.animation.type, illustrative: a.illustrative, logos: a.logos, asset: null, duration_s: sc.duration_s });
    } else if (sc.visual_type === "text_card") {
      kind = "text_card";
      inputs.push("-f", "lavfi", "-i", gradient(len));
      g.push(`[0:v]format=yuv420p[base]`);
      if (!tpl.end_card.logo) report.warnings.push(`scene ${sc.n}: end card has no logo yet (brand kit not supplied)`);
      report.scenes.push({ n: sc.n, kind, asset: null, duration_s: sc.duration_s });
    } else {
      if (mode === "final") throw new Error(`scene ${sc.n} has no usable recording (internal check failed)`);
      kind = "placeholder";
      if (assetRel) report.warnings.push(`scene ${sc.n}: asset not found or unsupported: ${assetRel}`);
      report.placeholders.push(sc.n);
      const ph = tpl.placeholder;
      inputs.push("-f", "lavfi", "-i", `color=c=${ph.background}:s=${W}x${H}:r=${FPS}:d=${len}`);
      writeFileSync(join(work, `ph${sc.n}.txt`), `PLACEHOLDER ${sc.n}: ${sc.visual_type.replace(/_/g, " ")}\n${wrap(sc.subject, 34)}`);
      g.push(`[0:v]drawtext=fontfile=${tpl.runtime.fontUi}:textfile=ph${sc.n}.txt:fontsize=${ph.font_size}:fontcolor=${ph.font_colour}:line_spacing=8:text_align=C:x=(w-text_w)/2:y=${ph.y}[base]`);
      report.scenes.push({ n: sc.n, kind, asset: null, duration_s: sc.duration_s });
    }

    // Text: the end card shows the script's own steps one by one, then the call to action; other scenes animate
    // their overlay in.
    const texts = [];
    if (kind === "text_card" && tpl.end_card.recap && steps.length) {
      steps.forEach((s, i) => {
        writeFileSync(join(work, `st${sc.n}_${i}.txt`), wrap(s.replace(/^Step (\d+):\s*(.)/i, (_, n, c) => `${n}. ${c.toUpperCase()}`), 30));
        texts.push(textFilter(`st${sc.n}_${i}.txt`, 44, String(520 + i * 120), tpl, { delay: 0.1 + i * 0.18, box: false }));
      });
      if (sc.text_overlay?.text) {
        writeFileSync(join(work, `ov${sc.n}.txt`), wrap(sc.text_overlay.text, 22));
        texts.push(textFilter(`ov${sc.n}.txt`, 64, String(560 + steps.length * 120 + 60), tpl, { delay: 0.25 + steps.length * 0.18, font: tpl.runtime.fontHead }));
      }
    } else if (sc.text_overlay?.text && !(kind === "animation" && (tpl.animation.style === "editorial" || ["kinetic_text", "cta", "brand_reveal", "counter"].includes(entry.animation.type)))) {
      // (Editorial scenes set their own headline from the script, so no separate overlay box is drawn.)
      // (Text-led animations already show the words; other scenes animate their overlay in.)
      const pos = kind === "animation" ? tpl.overlay.positions.top : (tpl.overlay.positions[sc.text_overlay.position] ?? tpl.overlay.positions.center);
      writeFileSync(join(work, `ov${sc.n}.txt`), wrap(sc.text_overlay.text, pos.wrap));
      texts.push(textFilter(`ov${sc.n}.txt`, pos.font_size, pos.y, tpl));
    }
    g.push(`[base]${texts.length ? texts.join(",") + "," : ""}format=yuv420p,trim=duration=${len},setpts=PTS-STARTPTS[out]`);
    const seg = `seg${String(sc.n).padStart(2, "0")}.mp4`;
    writeFileSync(join(work, `seg${sc.n}.txt`), g.join(";\n"));
    runOrThrow(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", ...inputs, "-/filter_complex", `seg${sc.n}.txt`, "-map", "[out]", "-an", "-t", String(len), ...enc, seg], { cwd: work });
    segLens.push(len);
    report.scenes.at(-1).transition_out = isLast ? "none" : sc.transition_out;
  });

  // Join segments. Every link gets the same timebase so xfade can follow concat and vice versa.
  const total = scenes.reduce((s, x) => s + x.duration_s, 0);
  const segInputs = segLens.flatMap((_, i) => ["-i", `seg${String(scenes[i].n).padStart(2, "0")}.mp4`]);
  const parts = segLens.map((_, i) => `[${i}:v]setpts=PTS-STARTPTS,fps=${FPS},settb=AVTB,setsar=1[s${i}]`);
  let acc = "s0", accLen = segLens[0];
  for (let i = 1; i < segLens.length; i++) {
    const tr = xfadeName(scenes[i - 1].transition_out);
    if (tr) {
      parts.push(`[${acc}]settb=AVTB[a${i}]`, `[a${i}][s${i}]xfade=transition=${tr}:duration=${XFADE_S}:offset=${(accLen - XFADE_S).toFixed(3)}[j${i}]`);
      accLen += segLens[i] - XFADE_S;
    } else {
      parts.push(`[${acc}][s${i}]concat=n=2:v=1:a=0[j${i}]`);
      accLen += segLens[i];
    }
    acc = `j${i}`;
  }
  if (tpl.progress_bar.enabled) {
    const pb = tpl.progress_bar;
    parts.push(`color=c=${pb.colour}:s=${W}x${pb.height}:r=${FPS}:d=${total.toFixed(3)},format=yuva420p[pb]`, `[${acc}][pb]overlay=x='-w+w*t/${total.toFixed(3)}':y=${pb.y}:shortest=1[vpb]`);
    acc = "vpb";
  }
  let subtitles = null;
  if (subtitlesFile) {
    const src = resolve(subtitlesFile);
    if (!existsSync(src)) throw new Error(`subtitles file not found: ${subtitlesFile}`);
    const metaFile = join(dirname(src), "subtitles.json");
    const meta = existsSync(metaFile) ? readJson(metaFile) : null;
    if (mode === "final" && meta?.source !== "voice-aligned") throw new Error("final render refused: the subtitles are not synced to the recorded voice");
    if (meta?.voice_sha256 && hasVo && meta.voice_sha256 !== voHashBefore) throw new Error("subtitles were built from a different voice recording than the voiceover file");
    copyFileSync(src, join(work, "subs.ass"));
    subtitles = { source: meta?.source ?? "unknown", file: rel(src) };
  } else if (previewSubtitles) {
    writeFileSync(join(work, "subs.ass"), buildAss(scenes, tpl));
    subtitles = { source: "script-timing", file: null };
    report.warnings.push("subtitles are script-timed (preview only), not synced to a recorded voice");
  }
  if (subtitles) { parts.push(`[${acc}]ass=subs.ass:fontsdir=.[vsub]`); acc = "vsub"; }

  // Audio.
  const audioInputs = [];
  const n = segLens.length;
  const musicFile = audio.music?.file ? resolve(PROJECT_ROOT, audio.music.file) : null;
  const hasMusic = Boolean(musicFile && existsSync(musicFile));
  if (audio.voiceover?.mode !== "none" && !hasVo) report.warnings.push("voiceover planned but no voiceover file found: rendered without voice");
  if (audio.music?.file && !hasMusic) report.warnings.push(`music file not found: ${audio.music.file}`);
  let aLabel;
  // A premixed soundtrack from tools/sound-design.mjs (voice + ducked original music + SFX, loudness-checked) is used
  // as-is, but only while it was built from exactly this voice file. Otherwise the renderer mixes the voice itself.
  const sound = manifest?.sound ?? null;
  const soundMix = sound?.mix ? resolve(PROJECT_ROOT, sound.mix) : null;
  const usePremix = Boolean(hasVo && soundMix && existsSync(soundMix) && sound.voice_sha256 === voHashBefore);
  if (sound?.mix && !usePremix) report.warnings.push("sound-design mix ignored: missing, or built from a different voice file (rebuild with tools/sound-design.mjs build)");
  if (usePremix) {
    audioInputs.push("-i", soundMix);
    parts.push(`[${n}:a]apad[premix]`);
    aLabel = "premix";
    report.sound = { mix: sound.mix, plan: sound.plan ?? null, music_licence: sound.music_licence ?? null };
  } else if (hasVo) { audioInputs.push("-i", voFile); parts.push(`[${n}:a]${loudnormTwoPass(ffmpeg, voFile)},apad[vo]`); aLabel = "vo"; }
  if (hasMusic && !usePremix) {
    const mi = n + (hasVo ? 1 : 0);
    audioInputs.push("-stream_loop", "-1", "-i", musicFile);
    if (hasVo && audio.ducking) {
      parts.push(`[${mi}:a]volume=0.25[mus]`, `[vo]asplit=2[vo1][vo2]`, `[mus][vo2]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=300[duck]`, `[vo1][duck]amix=inputs=2:duration=first:normalize=0[mix]`);
      aLabel = "mix";
    } else if (hasVo) { parts.push(`[${mi}:a]volume=0.12[mus]`, `[vo][mus]amix=inputs=2:duration=first:normalize=0[mix]`); aLabel = "mix"; }
    else { parts.push(`[${mi}:a]volume=0.5,loudnorm=I=-14:TP=-1.5[mus]`); aLabel = "mus"; }
  }
  if (!aLabel) { audioInputs.push("-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"); aLabel = `${n}:a`; }

  // Output names: final → reel.mp4 (an existing reel is moved to versions/ first); preview → a new timestamped file.
  const name = mode === "final" ? "reel" : `preview-${stamp()}`;
  if (mode === "final" && existsSync(join(out, "reel.mp4"))) {
    const vdir = join(out, "versions", stamp());
    mkdirSync(vdir, { recursive: true });
    for (const f of ["reel.mp4", "reel-cover.jpg", "reel-render-report.json"]) if (existsSync(join(out, f))) renameSync(join(out, f), join(vdir, f));
    report.previous_version = rel(vdir);
  }
  const outFile = join(out, `${name}.mp4`);
  if (hasVo && resolve(outFile) === voFile) throw new Error("output path would overwrite the voiceover file");
  writeFileSync(join(work, "graph.txt"), parts.join(";\n"));
  // With subtitles, run verbose so libass reports which font face it really selected for each style.
  const fin = runOrThrow(ffmpeg, ["-y", "-hide_banner", "-loglevel", subtitles ? "verbose" : "error", ...segInputs, ...audioInputs,
    "-/filter_complex", "graph.txt", "-map", `[${acc}]`, "-map", aLabel.includes(":") ? aLabel : `[${aLabel}]`,
    "-t", total.toFixed(3), ...enc, "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-movflags", "+faststart", outFile], { cwd: work });
  // Font proof: drawtext font files actually referenced by the scene graphs and card images, and libass selections.
  const usage = {};
  for (const f of readdirSync(work).filter((x) => /^seg\d+\.txt$/.test(x))) for (const m of readFileSync(join(work, f), "utf8").matchAll(/fontfile=([^:]+):/g)) usage[m[1]] = (usage[m[1]] ?? 0) + 1;
  for (const [k, v] of Object.entries(tpl.runtime.fontUses ?? {})) usage[k] = (usage[k] ?? 0) + v;
  fonts.drawtext_usage = usage;
  if (subtitles) {
    const sel = [...new Set([...fin.stderr.matchAll(/fontselect: \(([^,]+), (\d+), (\d+)\) -> ([^,\r\n]+)/g)].map((m) => `${m[1]}|${m[2]}|${m[4].trim()}`))]
      .map((s) => { const [requested, weight, selected] = s.split("|"); return { requested, weight: Number(weight), selected }; });
    const squash = (x) => x.toLowerCase().replace(/[\s-]/g, "");
    const fallback = sel.filter((s) => !squash(s.selected).startsWith(squash(s.requested)));
    fonts.subtitles = { fontsdir: "render work dir (template font roles only)", selections: sel, fallback: fallback.length > 0 };
    if (!sel.length) report.warnings.push("libass did not report a font selection (no subtitle text rendered?)");
    if (fallback.length) throw new Error(`subtitle font fallback: ${fallback.map((s) => `${s.requested} -> ${s.selected}`).join(", ")} (the requested font is not available to the renderer)`);
  }
  const cover = join(out, `${name}-cover.jpg`);
  runOrThrow(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", "-ss", String(Math.min(1.2, total / 2)), "-i", outFile, "-frames:v", "1", "-q:v", "2", cover]);

  let voiceover = null;
  if (hasVo) {
    if (sha256(voFile) !== voHashBefore) throw new Error("the original voiceover file changed during rendering");
    voiceover = { file: rel(voFile), sha256: voHashBefore, unchanged: true };
  }
  Object.assign(report, {
    output: rel(outFile), output_sha256: sha256(outFile), cover: rel(cover), kind: mode === "final" ? "reel" : (report.placeholders.length ? "preview-with-placeholders" : "preview"),
    total_duration_s: Math.round(total * 1000) / 1000, subtitles, voiceover, music: hasMusic ? rel(musicFile) : null, rendered_at: new Date().toISOString(),
  });
  writeFileSync(join(out, `${name}-render-report.json`), JSON.stringify(report, null, 2) + "\n");
  rmSync(work, { recursive: true, force: true });
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const get = (f) => { const i = args.indexOf(f); return i > -1 ? args[i + 1] : null; };
  const valued = ["--out-dir", "--template", "--subtitles-file"];
  const sb = args.find((x, j) => !x.startsWith("--") && !valued.includes(args[j - 1]));
  try {
    if (!sb) throw new Error("usage: node tools/render.mjs <storyboard.json> [--subtitles-file <ass>] [--template <name>] | --preview [--preview-subtitles]");
    const r = render(sb, { mode: args.includes("--preview") ? "preview" : "final", outDir: get("--out-dir"), template: get("--template") ?? "default", subtitlesFile: get("--subtitles-file"), previewSubtitles: args.includes("--preview-subtitles"), fast: args.includes("--fast") });
    console.log(`RENDERED ${r.output} (${r.kind}, ${r.total_duration_s.toFixed(2)} s, template ${r.template})`);
    if (r.placeholders.length) console.log(`  placeholders for scenes: ${r.placeholders.join(", ")} (preview only)`);
    if (r.previous_version) console.log(`  previous reel kept in ${r.previous_version}`);
    if (r.voiceover) console.log(`  voiceover preserved: ${r.voiceover.file} (sha256 unchanged)`);
    for (const w of r.warnings) console.log(`  warning: ${w}`);
  } catch (e) {
    console.error(`ERROR: ${e.message}`);
    process.exit(1);
  }
}
