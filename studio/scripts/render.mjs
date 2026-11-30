#!/usr/bin/env node
// Render a Remotion composition from the studio module (Node API; no Remotion Cloud/Lambda; no licence telemetry).
//   node studio/scripts/render.mjs --composition <id> [--props <json file>] [--out <mp4>] [--still <frame> --still-out <png>]
//        [--determinism <frame>]
// - Temp files go to <project>/.tmp/remotion (C: is full); the bundle goes to studio/build.
// - Brand fonts are copied from .tools/fonts after their SHA-256 matches tools/fonts.lock.json; the official logo and
//   symbol are copied from products/creamstack/brand (hash-checked against the brand kit). Neither is committed.
// - Uses the locally installed Edge/Chrome (no browser download); WebGL via ANGLE.
// - Writes <out>.render.json with font proof (from the page), versions, browser, timings and determinism result.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const STUDIO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ROOT = resolve(STUDIO, "..");
const TMP = join(ROOT, ".tmp", "remotion");
mkdirSync(TMP, { recursive: true });
process.env.TMP = TMP; process.env.TEMP = TMP; process.env.TMPDIR = TMP;
const require = createRequire(join(STUDIO, "package.json"));
const { bundle } = require("@remotion/bundler");
const { selectComposition, renderMedia, renderStill } = require("@remotion/renderer");

const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const args = process.argv.slice(2);
const get = (f, d = null) => { const i = args.indexOf(f); return i > -1 ? args[i + 1] : d; };
const BROWSERS = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe"];

export function stageAssets() {
  const lock = JSON.parse(readFileSync(join(ROOT, "tools/fonts.lock.json"), "utf8"));
  const want = { "DMSans-Bold.ttf": ".tools/fonts/dm-sans/", "DMSans-Medium.ttf": ".tools/fonts/dm-sans/", "Satoshi-Bold.otf": ".tools/fonts/satoshi/Satoshi_Complete/Fonts/OTF/", "Satoshi-Medium.otf": ".tools/fonts/satoshi/Satoshi_Complete/Fonts/OTF/", "Satoshi-BoldItalic.otf": ".tools/fonts/satoshi/Satoshi_Complete/Fonts/OTF/" };
  const locked = Object.fromEntries(Object.values(lock).filter((v) => v?.files).flatMap((v) => Object.entries(v.files)));
  const fontsDir = join(STUDIO, "public", "fonts"); mkdirSync(fontsDir, { recursive: true });
  const fonts = {};
  for (const [f, dir] of Object.entries(want)) {
    const src = join(ROOT, dir, f);
    if (!existsSync(src)) throw new Error(`font missing: ${dir}${f}`);
    const h = sha(src);
    if (locked[f] !== h) throw new Error(`font ${f} does not match tools/fonts.lock.json`);
    copyFileSync(src, join(fontsDir, f)); fonts[f] = h;
  }
  const kit = JSON.parse(readFileSync(join(ROOT, "products/creamstack/brand/brand-kit.json"), "utf8"));
  const brandDir = join(STUDIO, "public", "brand"); mkdirSync(brandDir, { recursive: true });
  const brand = {};
  for (const k of ["logo", "symbol"]) {
    const src = join(ROOT, kit[k].file);
    if (sha(src) !== kit[k].sha256) throw new Error(`${k} file differs from the brand kit`);
    copyFileSync(src, join(brandDir, `${k}.png`)); brand[k] = { file: kit[k].file, sha256: kit[k].sha256, size: kit[k].size };
  }
  return { fonts, brand };
}

export async function render({ composition, props = {}, out = null, still = null, stillOut = null, determinism = null, stills = null }) {
  const started = Date.now();
  const assets = stageAssets();
  const browserExecutable = BROWSERS.find((b) => existsSync(b));
  if (!browserExecutable) throw new Error("no local Edge/Chrome found");
  const common = { browserExecutable, chromeMode: "chrome-for-testing", chromiumOptions: { gl: "angle" }, logLevel: "warn" };
  const serveUrl = await bundle({ entryPoint: join(STUDIO, "src", "index.ts"), outDir: join(STUDIO, "build"), enableCaching: true });
  const comp = await selectComposition({ serveUrl, id: composition, inputProps: props, ...common });
  const logs = [];
  const onBrowserLog = (l) => { if (/^FONTPROOF/.test(l.text)) logs.push(l.text); };
  const report = { composition, width: comp.width, height: comp.height, fps: comp.fps, durationInFrames: comp.durationInFrames, browser: browserExecutable, remotion: require("remotion/package.json").version, assets };
  if (still !== null) {
    await renderStill({ serveUrl, composition: comp, inputProps: props, frame: Number(still), output: resolve(stillOut), onBrowserLog, ...common });
    report.still = { frame: Number(still), file: resolve(stillOut), sha256: sha(resolve(stillOut)) };
  }
  if (stills?.length) { // several stills from one bundle: [{ frame, out }]
    report.stills = [];
    for (const s of stills) { mkdirSync(dirname(resolve(s.out)), { recursive: true }); await renderStill({ serveUrl, composition: comp, inputProps: props, frame: s.frame, output: resolve(s.out), onBrowserLog, ...common }); report.stills.push({ frame: s.frame, file: resolve(s.out), sha256: sha(resolve(s.out)) }); }
  }
  if (determinism !== null) { // same frame twice must give identical pixels
    const a = join(TMP, "det-a.png"), b = join(TMP, "det-b.png");
    for (const f of [a, b]) await renderStill({ serveUrl, composition: comp, inputProps: props, frame: Number(determinism), output: f, ...common });
    report.determinism = { frame: Number(determinism), identical: sha(a) === sha(b), sha256: sha(a) };
  }
  if (out) {
    mkdirSync(dirname(resolve(out)), { recursive: true });
    if (existsSync(resolve(out))) throw new Error(`refusing to overwrite ${out}`);
    await renderMedia({ serveUrl, composition: comp, inputProps: props, codec: "h264", crf: 17, pixelFormat: "yuv420p", audioCodec: "aac", outputLocation: resolve(out), onBrowserLog, licenseKey: null, concurrency: 2, ...common });
    report.output = { file: resolve(out), sha256: sha(resolve(out)) };
  }
  const proof = logs.map((l) => l.replace(/^FONTPROOF(-ERROR)?:/, "")).find(Boolean);
  try { report.font_proof = proof ? JSON.parse(proof) : null; } catch { report.font_proof = { error: proof }; }
  report.render_seconds = Math.round((Date.now() - started) / 1000);
  report.rendered_at = new Date().toISOString();
  const reportFile = (out ? resolve(out) : resolve(stillOut ?? join(TMP, "render"))) + ".render.json";
  writeFileSync(reportFile, JSON.stringify(report, null, 2) + "\n");
  return { report, reportFile };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const composition = get("--composition");
  if (!composition) { console.error("usage: node studio/scripts/render.mjs --composition <id> [--props f.json] [--out x.mp4] [--still N --still-out x.png] [--determinism N]"); process.exit(1); }
  const propsFile = get("--props");
  render({ composition, props: propsFile ? JSON.parse(readFileSync(resolve(propsFile), "utf8")) : {}, out: get("--out"), still: get("--still"), stillOut: get("--still-out"), determinism: get("--determinism") })
    .then(({ report, reportFile }) => { console.log(JSON.stringify({ composition: report.composition, size: `${report.width}x${report.height}`, fps: report.fps, frames: report.durationInFrames, determinism: report.determinism, font_proof: report.font_proof, output: report.output?.file ?? report.still?.file, seconds: report.render_seconds }, null, 1)); console.log("report:", reportFile); })
    .catch((e) => { console.error("ERROR:", e.message); process.exit(1); });
}
