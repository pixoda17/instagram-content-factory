#!/usr/bin/env node
// Produce a Reel with the Remotion studio module, using the factory's own voice, captions, sound and QA.
//   node tools/studio-reel.mjs <content/run> --composition DemoReel [--final]
// Steps: props from voice-aligned words + storyboard timing → text check (approved script / verified facts) →
// original music bed + SFX on animation events (tools/motion/sfx-mix.mjs) → Remotion render (video) → FFmpeg finish
// (x264 yuv420p, AAC mix, faststart) → report compatible with tools/motion/qa-motion.mjs.
// Preview: <run>/output/previews/studio-<stamp>.mp4. Final: <run>/output/reel.mp4 (an existing reel is versioned).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join, resolve, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { PROJECT_ROOT, readJson } from "./lib/schemas.mjs";
import { loadFacts } from "./lib/memory.mjs";
import { requireBin, runOrThrow } from "./lib/ffmpeg.mjs";
import { musicExpression } from "./sound-design.mjs";
import { mix } from "./motion/sfx-mix.mjs";
import { render } from "../studio/scripts/render.mjs";

const rel = (p) => relative(PROJECT_ROOT, p).split(sep).join("/");
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const stamp = () => new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);
const norm = (s) => String(s).toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}%₹+']+/gu, " ").trim();
export const GENERIC_UI = ["name", "role", "company", "illustrative", "save", "lead", "leads", "inbox", "email", "linkedin", "credits"];

/** Composition recipes: on-screen texts (validated), key times from spoken words, SFX events. */
export const RECIPES = {
  ShortlistReel: {
    texts: ["Shortlist", "favourite", "Decision-makers", "right people", "What they've shared", "First line", "Lead", "Save", "ten-month journey", "day-one shortlist", "outreach", "creamstack", "save this", "Illustrative"],
    sources: ["Source: 6sense, 2026 B2B Buyer Experience Report (Nov 2026) — verified on https://6sense.com/blog/9-findings-2026-b2b-buyer-experience-report"],
    keys: (at, S) => ({ favourite: at("favourite.") - 0.05, journey: at("journey,"), month: at("month"), six: at("six."), p82: at("82%"), p92: at("92%"), dayone: at("day-one"), outreach: at("outreach"), tested: at("tested."), people: at("people"), shared: at("shared."), save: at("save") }),
    events: (S, k) => [
      { t: 0.05, kind: "reveal" }, { t: k.favourite, kind: "slam" },
      { t: S(2).start - 0.3, kind: "whoosh" }, { t: k.journey, kind: "draw" }, { t: k.six, kind: "pop" }, { t: k.six + 0.05, kind: "slam" },
      { t: S(3).start, kind: "whoosh" }, { t: k.p82 - 0.2, kind: "slam" }, { t: k.p92 - 0.2, kind: "slam" }, { t: k.dayone, kind: "tick" },
      { t: S(4).start - 0.3, kind: "whoosh" }, { t: k.outreach - 0.1, kind: "swing" }, { t: k.outreach + 1.2, kind: "pop" }, { t: k.tested - 0.6, kind: "draw" },
      { t: S(5).start, kind: "whoosh" }, { t: k.people - 0.4, kind: "pop" }, { t: k.people + 0.3, kind: "pop" }, { t: k.shared - 0.7, kind: "draw" },
      { t: S(6).start, kind: "whoosh" }, { t: S(6).start + 0.3, kind: "reveal" },
      { t: S(7).start - 0.3, kind: "whoosh" }, { t: S(7).start, kind: "reveal" }, { t: k.save + 0.35, kind: "click" },
    ],
  },
  DemoReel: {
    texts: ["Lead", "Role", "Company", "Name", "Contact details", "LinkedIn connect", "Wait 2 days if accepted", "Personalized email", "LinkedIn", "Email", "Inbox", "5-day trial", "Full subscription", "Save", "one place", "find and enrich", "one sequence", "one inbox", "five-day trial", "save this", "Illustrative"],
    keys: (at, S) => ({ flipIn: S(2).start + 0.5, flip: at("name.") - 0.25, channels: at("channels"), inbox: at("inbox."), credits: at("hundred"), save: at("save") }),
    events: (S, k) => [
      ...[0.05, 0.27, 0.49].map((t) => ({ t, kind: "pop" })),
      { t: S(2).start - 0.3, kind: "whoosh" }, { t: S(2).start + 0.15, kind: "reveal" }, { t: k.flipIn, kind: "pop" }, { t: k.flip, kind: "swing" },
      { t: S(3).start, kind: "whoosh" }, ...[0, 1, 2].map((i) => ({ t: S(3).start - 0.2 + 0.2 + i * 0.45, kind: "pop" })), { t: S(3).start + 0.3, kind: "draw" },
      { t: S(4).start, kind: "whoosh" }, { t: k.channels, kind: "pop" }, { t: k.channels + 0.35, kind: "pop" }, { t: S(4).start + 0.15, kind: "slam" },
      { t: S(5).start - 0.3, kind: "whoosh" }, { t: k.credits - 0.3, kind: "tick" }, { t: k.credits + 0.05, kind: "tick" },
      { t: S(6).start, kind: "whoosh" }, { t: S(6).start - 0.1, kind: "reveal" }, { t: k.save + 0.3, kind: "click" },
    ],
  },
};

export async function studioReel(runDir, { composition = "DemoReel", final = false } = {}) {
  const R = resolve(PROJECT_ROOT, runDir), recipe = RECIPES[composition];
  if (!recipe) throw new Error(`no recipe for composition ${composition}`);
  const sb = readJson(join(R, "storyboard.json")), subs = readJson(join(R, "subtitles", "subtitles.json"));
  if (subs.source !== "voice-aligned") throw new Error("captions must be voice-aligned (tools/subtitles.mjs build)");
  const voice = resolve(PROJECT_ROOT, sb.result.audio.voiceover.file);
  if (!existsSync(voice)) throw new Error("voice file missing");
  if (subs.voice_sha256 && subs.voice_sha256 !== sha(voice)) throw new Error("captions were built from a different voice file");
  if (final && String(voice).split(/[\\/]/).includes("sandbox")) throw new Error("final render refused: sandbox voice");
  // Text check: approved script/overlays + verified facts + generic UI words.
  const { facts } = loadFacts(PROJECT_ROOT);
  const corpus = [...sb.result.scenes.flatMap((s) => [norm(s.voiceover), norm(s.text_overlay?.text ?? "")]), ...[...facts.values()].filter((f) => f.status === "verified").map((f) => norm(f.statement))];
  const bad = recipe.texts.filter((tx) => { const n = norm(tx); return !(GENERIC_UI.includes(n) || corpus.some((c) => c.includes(n))); });
  if (bad.length) throw new Error(`on-screen text not in the approved script / verified facts: ${bad.join(", ")}`);
  // Timing from the voice.
  let t = 0; const scenes = sb.result.scenes.map((s) => { const r = { n: s.n, start: +t.toFixed(3), end: +(t + s.duration_s).toFixed(3) }; t += s.duration_s; return r; });
  const duration = +t.toFixed(3), S = (n) => scenes.find((s) => s.n === n);
  const words = subs.words.map((w) => ({ text: w.text, start: w.start, end: w.end }));
  const at = (txt) => { const w = words.find((x) => norm(x.text) === norm(txt)); if (!w) throw new Error(`word "${txt}" not found in captions`); return +w.start.toFixed(3); };
  const keys = recipe.keys(at, S);
  const props = { words, scenes, keys, duration };
  mkdirSync(join(R, "studio"), { recursive: true });
  writeFileSync(join(R, "studio", "props.json"), JSON.stringify(props, null, 2) + "\n");
  // Sound: original music bed + SFX on the same event times.
  const ffmpeg = requireBin("ffmpeg"), soundDir = join(R, "assets", "sound"); mkdirSync(soundDir, { recursive: true });
  const marks = { groove: S(2).start, build: S(3).start, resolve: S(scenes.length).start };
  runOrThrow(ffmpeg, ["-v", "error", "-y", "-f", "lavfi", "-i", `aevalsrc='${musicExpression(duration, marks)}':s=48000:d=${duration}`, "-af", "lowpass=f=6000,volume=-6dB", "-c:a", "pcm_s16le", join(soundDir, "music-bed.wav")]);
  const events = recipe.events(S, keys).filter((e) => e.t >= 0 && e.t < duration - 0.05).map((e) => ({ ...e, t: +e.t.toFixed(3) })).sort((a, b) => a.t - b.t);
  const evFile = join(R, "studio", "events.json");
  writeFileSync(evFile, JSON.stringify({ duration_s: duration, events }, null, 2) + "\n");
  const mixFile = join(R, "studio", "mix.wav");
  const plan = mix(evFile, { voice, music: join(soundDir, "music-bed.wav"), out: mixFile, duration });
  // Render (video) then finish with FFmpeg.
  const tmpVideo = join(PROJECT_ROOT, ".tmp", `studio-${composition}-${stamp()}.mp4`);
  const { report: rr } = await render({ composition, props, out: tmpVideo });
  const outDir = final ? join(R, "output") : join(R, "output", "previews"); mkdirSync(outDir, { recursive: true });
  const outFile = final ? join(outDir, "reel.mp4") : join(outDir, `studio-${stamp()}.mp4`);
  let previous = null;
  if (final && existsSync(outFile)) { const v = join(outDir, "versions", stamp()); mkdirSync(v, { recursive: true }); for (const f of ["reel.mp4", "reel-motion-report.json", "reel-studio-report.json"]) if (existsSync(join(outDir, f))) renameSync(join(outDir, f), join(v, f)); previous = rel(v); }
  if (existsSync(outFile)) throw new Error(`refusing to overwrite ${rel(outFile)}`);
  runOrThrow(ffmpeg, ["-v", "error", "-y", "-i", tmpVideo, "-i", mixFile, "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p", "-color_range", "tv", "-r", "30", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-t", String(duration), "-movflags", "+faststart", outFile]);
  // Report in the qa-motion format.
  const lock = readJson(join(PROJECT_ROOT, "tools/fonts.lock.json"));
  const fontFile = { "cs-head": "DMSans-Bold.ttf", "cs-caption": "DMSans-Medium.ttf", "cs-ui": "Satoshi-Bold.otf", "cs-body": "Satoshi-Medium.otf", "cs-emph": "Satoshi-BoldItalic.otf" };
  const fonts = Object.fromEntries(Object.entries(rr.font_proof ?? {}).map(([fam, p]) => [fam, { file: fontFile[fam], sha256: rr.assets.fonts[fontFile[fam]], family: fam, browser_status: p.status, document_fonts_check: p.check, proof: { differs: p.differs, width: p.width, fallback_width: p.fallback_width } }]));
  const kit = readJson(join(PROJECT_ROOT, "products/creamstack/brand/brand-kit.json"));
  const logoUse = (w) => `logo:${w}x${(w * kit.logo.size[1] / kit.logo.size[0]).toFixed(2)}`;
  const report = {
    engine: "studio/ (Remotion 4.0.547 + React Three Fiber) → FFmpeg finish", composition, output: rel(outFile), output_sha256: sha(outFile), duration_s: duration, fps: 30,
    mode: final ? "final" : "preview", previous_version: previous, browser: rr.browser, remotion: rr.remotion,
    fonts, logos: { files: { logo: { file: kit.logo.file, sha256: rr.assets.brand.logo.sha256 }, symbol: { file: kit.symbol.file, sha256: rr.assets.brand.symbol.sha256 } }, uses: [logoUse(360), logoUse(620)], scaling: "uniform (CSS width, height auto)" },
    captions: { source: "voice-aligned", words: words.length, subtitles: rel(join(R, "subtitles", "subtitles.json")) }, voice: { file: rel(voice), sha256: sha(voice) },
    audio: rel(mixFile), events, text_check: "pass", ai_generated_footage: false, render_seconds: rr.render_seconds, rendered_at: new Date().toISOString(),
  };
  const repFile = final ? join(outDir, "reel-studio-report.json") : outFile.replace(/\.mp4$/, "-report.json");
  writeFileSync(repFile, JSON.stringify(report, null, 2) + "\n");
  return { report, repFile, mixPlan: mixFile.replace(/\.wav$/, "-plan.json"), plan };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const a = process.argv.slice(2), get = (f) => { const i = a.indexOf(f); return i > -1 ? a[i + 1] : null; };
  if (!a[0]) { console.error("usage: node tools/studio-reel.mjs <content/run> --composition DemoReel [--final]"); process.exit(1); }
  studioReel(a[0], { composition: get("--composition") ?? "DemoReel", final: a.includes("--final") })
    .then(({ report, repFile, mixPlan }) => { console.log(`RENDERED ${report.output} (${report.duration_s} s, ${report.render_seconds} s render)\nreport: ${rel(repFile)}\nmix plan: ${rel(mixPlan)}`); })
    .catch((e) => { console.error(`ERROR: ${e.message}`); process.exit(1); });
}
