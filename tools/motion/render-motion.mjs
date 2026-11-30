#!/usr/bin/env node
// Editorial motion-graphics renderer (Canvas 2D in local headless Edge/Chrome → FFmpeg).
//   node tools/motion/render-motion.mjs <scene-spec.json> [--out-dir <dir>] [--audio <wav>] [--frames a:b]
// The spec names a motion template (templates/motion/<name>.json), the run's storyboard (approved text), the voice-
// aligned subtitles (caption words) and the scenes/components. Output is always a NEW timestamped preview
// (<out-dir>/previews/motion-<stamp>.mp4); nothing existing is overwritten. A report records the font files (hash +
// browser load status + rendering proof), logo uses, sound events and the browser used.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, mkdirSync, renameSync } from "node:fs";
import { dirname, join, resolve, relative, sep } from "node:path";
import { spawn } from "node:child_process";
import { pathToFileURL, fileURLToPath } from "node:url";
import { requireBin } from "../lib/ffmpeg.mjs";
import { PROJECT_ROOT, readJson } from "../lib/schemas.mjs";
import { loadFacts } from "../lib/memory.mjs";
import { launch } from "./browser.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const rel = (p) => relative(PROJECT_ROOT, p).split(sep).join("/");
const sha256 = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const stamp = () => new Date().toISOString().replace(/[:T]/g, "-").replace(/\..+/, "").replace(/-(\d\d)-(\d\d)$/, "_$1-$2");
export const GENERIC_UI = ["name", "role", "company", "illustrative", "post", "link", "post link", "save", "search", "comments", "you", "leads", "ai"];
const norm = (s) => String(s).toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}%₹+'/]+/gu, " ").trim();

export function loadMotionTemplate(name) {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error(`invalid motion template name "${name}"`);
  const f = join(PROJECT_ROOT, "templates", "motion", `${name}.json`);
  if (!existsSync(f)) throw new Error(`motion template not found: templates/motion/${name}.json`);
  return readJson(f);
}

/** Every text a spec will draw (excluding captions, which are the voice-aligned words). */
export function specTexts(spec) {
  const out = [];
  const walk = (list) => { for (const c of list ?? []) { for (const k of ["text", "title"]) if (typeof c[k] === "string") out.push({ where: c.type, text: c[k] }); walk(c.children); } };
  for (const s of spec.scenes) {
    if (s.header?.left) out.push({ where: "header", text: s.header.left });
    if (s.header?.right?.text) out.push({ where: "header", text: s.header.right.text });
    for (const v of s.header?.right?.values ?? []) out.push({ where: "header", text: v.v });
    walk(s.components);
  }
  return out;
}

/** Text rule: every drawn text is in the approved script/overlays or a verified fact, or a generic UI word. */
export function validateSpecText(spec, corpus) {
  const problems = [];
  for (const { where, text } of specTexts(spec)) {
    const n = norm(text.replace(/^\/\/\s*/, "")).replace(/\//g, " ").trim();
    if (!n || /^[\d\s%/+.→-]+$/.test(n)) continue; // numbers / counters / arrows
    if (GENERIC_UI.includes(n) || corpus.some((c) => c.includes(n))) continue;
    problems.push(`${where}: "${text}" is not in the approved script, overlays or verified facts`);
  }
  return problems;
}

/** Minimum readable size: no decorative text below the template minimum. */
export function validateSpecSizes(spec, min) {
  const problems = [];
  const walk = (list) => { for (const c of list ?? []) { if ((c.text || c.title) && c.size !== undefined && c.size < min) problems.push(`${c.type} "${c.text ?? c.title}" is ${c.size}px (minimum ${min}px)`); if (c.title && c.titleSize !== undefined && c.titleSize < min) problems.push(`${c.type} title "${c.title}" is ${c.titleSize}px (minimum ${min}px)`); walk(c.children); } };
  for (const s of spec.scenes) walk(s.components);
  return problems;
}

export async function renderMotion(specPath, { outDir = null, audio = null, frames = null, final = false, eventsOnly = false } = {}) {
  const specFile = resolve(specPath);
  const user = readJson(specFile);
  const tpl = loadMotionTemplate(user.template);
  const sb = readJson(resolve(PROJECT_ROOT, user.storyboard));
  const { facts } = loadFacts(PROJECT_ROOT);
  const corpus = [];
  for (const s of sb.result.scenes) corpus.push(norm(s.voiceover ?? ""), norm(s.text_overlay?.text ?? ""));
  for (const f of facts.values()) if (f.status === "verified") corpus.push(norm(f.statement));
  const textProblems = [...validateSpecText(user, corpus), ...validateSpecSizes(user, tpl.min_text_px ?? 28)];
  if (textProblems.length) throw new Error(`spec text check failed:\n  ${textProblems.join("\n  ")}`);

  // Captions: the voice-aligned words in the rendered time range. A silent PREVIEW (no voice yet) may set
  // "subtitles": null and renders without captions; a final render always needs voice-aligned subtitles.
  if (user.subtitles == null && final) throw new Error("final render refused:\n  a final render needs voice-aligned subtitles");
  const subs = user.subtitles == null ? { source: "none", words: [] } : readJson(resolve(PROJECT_ROOT, user.subtitles));
  if (user.subtitles != null && subs.source !== "voice-aligned") throw new Error("captions must come from voice-aligned subtitles (tools/subtitles.mjs build)");
  if (final) { // FINAL: production voice only, captions built from that exact voice file, full length, real audio
    const voRel = sb.result.audio?.voiceover?.file;
    const problems = [];
    const isSandbox = (p) => String(p ?? "").split(/[\\/]/).includes("sandbox");
    if ([user.storyboard, user.subtitles, voRel].some(isSandbox)) problems.push("sandbox voice/storyboard/subtitles are for previews only");
    if (!voRel || !existsSync(resolve(PROJECT_ROOT, voRel))) problems.push("the storyboard's voiceover file is missing");
    else if (subs.voice_sha256 && subs.voice_sha256 !== sha256(resolve(PROJECT_ROOT, voRel))) problems.push("subtitles were built from a different voice file");
    if (!audio || !existsSync(resolve(audio))) problems.push("final render needs the mixed audio (--audio)");
    if (frames) problems.push("final render must include every frame (no --frames)");
    if (problems.length) throw new Error(`final render refused:\n  ${problems.join("\n  ")}`);
  }
  const t0 = user.from ?? 0, dur = user.duration;
  const words = subs.words.filter((w) => w.start >= t0 - 0.01 && w.start < t0 + dur).map((w) => ({ text: w.text, start: +(w.start - t0).toFixed(3), end: +(w.end - t0).toFixed(3) }));

  // Fonts: files from the template, hashes checked against tools/fonts.lock.json.
  const lock = readJson(join(PROJECT_ROOT, "tools/fonts.lock.json"));
  const locked = Object.values(lock).filter((v) => v?.files).flatMap((v) => Object.entries(v.files));
  const fontFiles = {}, fontB64 = {};
  for (const [role, file] of Object.entries(tpl.fonts)) {
    const abs = resolve(PROJECT_ROOT, file);
    if (!existsSync(abs)) throw new Error(`font for role "${role}" not found: ${file}`);
    const h = sha256(abs), entry = locked.find(([f]) => file.endsWith(f));
    if (!entry) throw new Error(`font ${file} is not in tools/fonts.lock.json`);
    if (entry[1] !== h) throw new Error(`font ${file} differs from tools/fonts.lock.json`);
    const family = `icf-${role}`;
    fontFiles[role] = { file, sha256: h, family };
    fontB64[family] = readFileSync(abs).toString("base64");
  }
  const images = {}, logoInfo = {};
  for (const [k, f] of Object.entries(tpl.logo ?? {})) { const abs = resolve(PROJECT_ROOT, f); images[k] = readFileSync(abs).toString("base64"); logoInfo[k] = { file: f, sha256: sha256(abs) }; }

  const spec = {
    width: tpl.width, height: tpl.height, fps: tpl.fps, duration: dur,
    // A spec may override theme colours (e.g. palette comparisons); fonts always come from the template.
    theme: { ...tpl.theme, ...(user.theme ?? {}), named: { ...tpl.theme.named, ...(user.theme?.named ?? {}) }, fonts: Object.fromEntries(Object.entries(fontFiles).map(([r, v]) => [r, v.family])) },
    layout: tpl.layout, paper: tpl.paper,
    captions: user.captions === false ? null : { ...tpl.captions, ...(user.captions ?? {}), words },
    scenes: user.scenes,
  };

  const ffmpeg = requireBin("ffmpeg");
  // Preview: <out-dir>/previews/motion-<stamp>.mp4. Final: <out-dir>/reel.mp4; an existing reel (and its reports) is
  // moved to <out-dir>/versions/<stamp>/ first, never overwritten.
  const base = resolve(outDir ?? dirname(specFile));
  const out = final ? base : join(base, "previews");
  mkdirSync(out, { recursive: true });
  const name = final ? "reel" : `motion-${stamp()}`, outFile = join(out, `${name}.mp4`);
  let previousVersion = null;
  if (final && existsSync(outFile)) {
    const vdir = join(base, "versions", stamp()); mkdirSync(vdir, { recursive: true });
    for (const f of ["reel.mp4", "reel-cover.jpg", "reel-render-report.json", "reel-motion-report.json"]) if (existsSync(join(out, f))) renameSync(join(out, f), join(vdir, f));
    previousVersion = rel(vdir);
  }
  if (existsSync(outFile)) throw new Error(`refusing to overwrite ${rel(outFile)}`);

  const b = await launch();
  try {
    await b.evaluate(readFileSync(join(HERE, "engine.js"), "utf8"));
    const init = await b.evaluate(`MOTION.init(${JSON.stringify(spec)}, ${JSON.stringify(fontB64)}, ${JSON.stringify(images)})`);
    for (const [fam, st] of Object.entries(init.fonts)) if (st.status !== "loaded" || !st.check) throw new Error(`font ${fam} did not load in the renderer (${JSON.stringify(st)})`);
    for (const [fam, pr] of Object.entries(init.proof)) if (!pr.differs) throw new Error(`font ${fam} renders like the fallback font`);
    // Events only: the animation's sound-effect cue times (deterministic, from MOTION.init), no frames rendered.
    if (eventsOnly) {
      const ev = { mode: "events", spec: rel(specFile), duration_s: dur, frames: init.frames, events: init.events, computed_at: new Date().toISOString() };
      writeFileSync(join(dirname(specFile), "events.json"), JSON.stringify(ev, null, 2) + "\n");
      return ev;
    }
    const total = init.frames, [fa, fb] = frames ? frames.split(":").map(Number) : [0, total];
    const audioArgs = audio ? ["-ss", String(t0 + fa / tpl.fps), "-i", resolve(audio)] : ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"];
    const ff = spawn(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(tpl.fps), "-c:v", "png", "-i", "-", ...audioArgs,
      // Instagram Reels API spec: H.264, closed GOP, 4:2:0, VBR video max 25 Mbps, AAC max 48 kHz at 128 kbps.
      // CRF 17 keeps the quality; the VBV cap keeps every render under the limit (20 Mbps peak, 2 s buffer).
      "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-maxrate", "20M", "-bufsize", "40M", "-pix_fmt", "yuv420p", "-r", String(tpl.fps),
      "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-t", ((fb - fa) / tpl.fps).toFixed(3), "-movflags", "+faststart", outFile], { stdio: ["pipe", "ignore", "pipe"] });
    let err = ""; ff.stderr.on("data", (d) => { err += d; });
    const done = new Promise((res) => ff.on("close", res));
    const started = Date.now();
    for (let i = fa; i < fb; i++) {
      const png = Buffer.from(await b.evaluate(`MOTION.frame(${i})`), "base64");
      if (!ff.stdin.write(png)) await new Promise((r) => ff.stdin.once("drain", r));
      if (i % 90 === 0) process.stdout.write(`  frame ${i}/${fb}\r`);
    }
    ff.stdin.end();
    const code = await done;
    if (code !== 0) throw new Error(`ffmpeg failed: ${err.split(/\r?\n/).slice(-6).join(" | ")}`);
    const usage = await b.evaluate("MOTION.usage()");
    const report = {
      engine: "tools/motion/engine.js (Canvas 2D in headless browser)", browser: b.browser, spec: rel(specFile), template: tpl.name,
      output: rel(outFile), output_sha256: sha256(outFile), frames: fb - fa, fps: tpl.fps, duration_s: +((fb - fa) / tpl.fps).toFixed(3), render_seconds: Math.round((Date.now() - started) / 1000),
      fonts: Object.fromEntries(Object.entries(fontFiles).map(([r, v]) => [r, { ...v, browser_status: init.fonts[v.family].status, document_fonts_check: init.fonts[v.family].check, proof: init.proof[v.family] }])),
      logos: { files: logoInfo, uses: usage.logos, scaling: "uniform (width only; height from the original aspect ratio)" },
      captions: user.subtitles == null ? { source: "none (silent preview)", words: 0, subtitles: null } : spec.captions ? { source: "voice-aligned", words: words.length, subtitles: user.subtitles } : null,
      audio: audio ? rel(resolve(audio)) : null,
      events: init.events, text_check: "pass", ai_generated_footage: false, rendered_at: new Date().toISOString(),
      mode: final ? "final" : "preview", previous_version: previousVersion,
      voice: final ? { file: sb.result.audio.voiceover.file, sha256: subs.voice_sha256 ?? null } : null,
    };
    // Final reports get their own name so the FFmpeg renderer's reel-render-report.json is never confused with it.
    writeFileSync(join(out, final ? "reel-motion-report.json" : `${name}-report.json`), JSON.stringify(report, null, 2) + "\n");
    return report;
  } finally {
    await b.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const a = process.argv.slice(2), get = (f) => { const i = a.indexOf(f); return i > -1 ? a[i + 1] : null; };
  const spec = a.find((x, j) => !x.startsWith("--") && !["--out-dir", "--audio", "--frames"].includes(a[j - 1]));
  if (!spec) { console.error("usage: node tools/motion/render-motion.mjs <scene-spec.json> [--out-dir <dir>] [--audio <wav>] [--frames a:b] [--final]"); process.exit(1); }
  renderMotion(spec, { outDir: get("--out-dir"), audio: get("--audio"), frames: get("--frames"), final: a.includes("--final"), eventsOnly: a.includes("--events-only") })
    .then((r) => { if (r.mode === "events") { console.log(`EVENTS ${r.events.length} cues → ${r.spec.replace(/reel.json$/, "events.json")}`); return; } console.log(`RENDERED ${r.output} (${r.frames} frames, ${r.duration_s} s, ${r.render_seconds} s to render)`); for (const [role, f] of Object.entries(r.fonts)) console.log(`  font ${role.padEnd(8)} ${f.file.split("/").pop()} ${f.browser_status} (sha256 ok)`); })
    .catch((e) => { console.error(`ERROR: ${e.message}`); process.exit(1); });
}
