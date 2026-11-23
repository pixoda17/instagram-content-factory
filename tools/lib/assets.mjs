// Per-scene asset manifest (content/<run>/assets.json): load, check and report.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve, extname } from "node:path";
import { PROJECT_ROOT, readJson, createAjv, formatErrors } from "./schemas.mjs";
import { requireBin, runOrThrow } from "./ffmpeg.mjs";
import { loadFacts } from "./memory.mjs";
import { validateAnimation, approvedCorpus } from "./animations.mjs";

const sha256File = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");

export const VIDEO_EXT = [".mp4", ".mov", ".m4v", ".webm", ".mkv"];
export const IMAGE_EXT = [".jpg", ".jpeg", ".png", ".webp"];
export const AUDIO_EXT = [".m4a", ".wav", ".mp3", ".aac", ".ogg", ".flac"];
export const XFADE_PAD_S = 0.4;
const XFADE = ["crossfade", "slide_left", "slide_up", "zoom", "whip"];

export function validateManifest(m) {
  const ajv = createAjv();
  const v = ajv.compile(readJson(join(PROJECT_ROOT, "shared", "schemas", "assets.schema.json")));
  if (!v(m)) throw new Error(`assets.json is invalid: ${formatErrors(v.errors).join("; ")}`);
  return m;
}

export function loadManifest(pkg) {
  const p = join(pkg, "assets.json");
  return existsSync(p) ? validateManifest(readJson(p)) : null;
}

/** Empty manifest for a storyboard: every scene listed with no file (nothing is assumed or invented). */
export function emptyManifest(storyboard, runId) {
  return {
    $schema: "../../shared/schemas/assets.schema.json",
    run_id: runId,
    voiceover: { file: storyboard.result.audio?.voiceover?.file ?? null, source: storyboard.result.audio?.voiceover?.mode === "tts" ? "ai_tts" : "owner_recorded", manifest: null },
    scenes: storyboard.result.scenes.map((s) => ({
      n: s.n, file: null, in: 0, out: null, layout: "auto", focus: null, blur: [], real_people_visible: "unknown",
      notes: s.visual_type === "text_card" ? "No recording needed: built from text + brand kit." : "",
    })),
  };
}

/** Duration, size and kind of a media file (ffprobe). */
export function probeMedia(path) {
  const ffprobe = requireBin("ffprobe");
  const info = JSON.parse(runOrThrow(ffprobe, ["-v", "error", "-show_streams", "-show_format", "-of", "json", path]).stdout);
  const v = info.streams.find((s) => s.codec_type === "video");
  const a = info.streams.find((s) => s.codec_type === "audio");
  const ext = extname(path).toLowerCase();
  return {
    kind: IMAGE_EXT.includes(ext) ? "image" : v ? "video" : a ? "audio" : "unknown",
    duration: Number(info.format.duration) || null, width: v?.width ?? null, height: v?.height ?? null, has_audio: Boolean(a),
  };
}

/** Effective layout: auto → framed for landscape screen recordings, fill otherwise. */
export function effectiveLayout(entry, media) {
  if (entry.layout !== "auto") return entry.layout;
  return media?.width && media?.height && media.width > media.height ? "framed" : "fill";
}

/**
 * Check every scene against its manifest entry. Returns a report that says exactly which scene needs what.
 * A scene is ready only with a real, long-enough file and a privacy decision.
 */
export function checkAssets(pkg, storyboard, manifest = loadManifest(pkg)) {
  const scenes = storyboard.result.scenes;
  const shots = new Map((storyboard.result.shots_to_film ?? []).map((s) => [s.scene, s.description]));
  const byN = new Map((manifest?.scenes ?? []).map((s) => [s.n, s]));
  const report = { manifest: manifest ? "content/…/assets.json" : null, scenes: [], voiceover: null, brand_kit: null, ready: false };
  const { facts } = loadFacts(PROJECT_ROOT);
  scenes.forEach((sc, idx) => {
    const isLast = idx === scenes.length - 1;
    const needed = sc.duration_s + (!isLast && XFADE.includes(sc.transition_out) ? XFADE_PAD_S : 0);
    const entry = byN.get(sc.n);
    const r = { n: sc.n, duration_s: sc.duration_s, needs: shots.get(sc.n) ?? sc.subject, visual_type: sc.visual_type, status: "ok", problems: [], warnings: [], file: entry?.file ?? null, media: null, note: entry?.notes ?? "" };
    report.scenes.push(r);
    if (sc.visual_type === "text_card") {
      r.needs = "Nothing to record: built from on-screen text (logo and colours from the brand kit once supplied).";
      return;
    }
    if (!entry) { r.status = "missing"; r.problems.push(`no recording supplied for scene ${sc.n} (${manifest?.scenes?.length ? "scene not listed in assets.json" : "create assets.json with: node tools/assets.mjs init <run>"})`); return; }
    if (!entry.file && entry.animation) {
      // Animation-first scene: no recording needed. Text must come from the approved script or verified facts.
      r.kind = "animation";
      r.animation = entry.animation.type;
      r.needs = `Animation (${entry.animation.type}); no recording needed.`;
      r.problems.push(...validateAnimation(entry.animation, { corpus: approvedCorpus(storyboard, facts), facts }));
      if (r.problems.length) r.status = "problem";
      return;
    }
    if (!entry.file) { r.status = "missing"; r.problems.push(`no recording or animation for scene ${sc.n} (add a recording file, or an "animation" block in assets.json)`); return; }
    const path = resolve(PROJECT_ROOT, entry.file);
    if (!existsSync(path)) { r.status = "problem"; r.problems.push(`file not found: ${entry.file}`); return; }
    const ext = extname(path).toLowerCase();
    if (![...VIDEO_EXT, ...IMAGE_EXT].includes(ext)) { r.status = "problem"; r.problems.push(`unsupported file type ${ext}`); return; }
    let media;
    try { media = r.media = probeMedia(path); } catch (e) { r.status = "problem"; r.problems.push(`cannot read file: ${e.message.split("\n")[0]}`); return; }
    const layout = r.layout = effectiveLayout(entry, media);
    if (media.kind === "video") {
      if (entry.in >= media.duration) r.problems.push(`in-point ${entry.in} s is past the end of the file (${media.duration.toFixed(2)} s)`);
      if (entry.out !== null && entry.out > media.duration + 0.05) r.problems.push(`out-point ${entry.out} s is past the end of the file (${media.duration.toFixed(2)} s)`);
      if (entry.out !== null && entry.out <= entry.in) r.problems.push("out-point must be after the in-point");
      const available = (entry.out ?? media.duration) - entry.in;
      if (available + 0.05 < needed) r.problems.push(`clip too short: scene needs ${needed.toFixed(2)} s, the chosen part has ${available.toFixed(2)} s`);
    }
    if (media.width && media.height) {
      const landscape = media.width >= media.height;
      if ((landscape && (media.width < 1280 || media.height < 720)) || (!landscape && media.width < 720)) r.warnings.push(`low resolution ${media.width}x${media.height}: UI text may be blurry`);
      if (layout === "fill") {
        const fw = (entry.focus?.w ?? 1) * media.width, fh = (entry.focus?.h ?? 1) * media.height;
        const scale = Math.max(1080 / fw, 1920 / fh);
        if (!entry.focus && landscape) r.warnings.push("fill layout without a focus area crops the centre of a landscape recording; add a focus area or use framed");
        if (scale > 2.2) r.warnings.push(`focus area is small (${Math.round(fw)}x${Math.round(fh)} px): enlarged ${scale.toFixed(1)}x, may look soft`);
      } else if (landscape && media.width < 1600) r.warnings.push("framed layout shows the whole screen small; record at 125-150% browser zoom or use fill with a focus area");
    }
    if (entry.real_people_visible === "unknown") r.problems.push("privacy not confirmed: set real_people_visible to \"no\", or \"yes\" with blur areas over names, photos, comments and contact details");
    if (entry.real_people_visible === "yes" && !entry.blur.length) r.problems.push("real people visible but no blur areas listed");
    if (r.problems.length) r.status = "problem";
  });
  // Voiceover.
  const vo = manifest?.voiceover?.file ?? storyboard.result.audio?.voiceover?.file ?? null;
  const voNeeded = storyboard.result.audio?.voiceover?.mode !== "none";
  if (!voNeeded) report.voiceover = { status: "ok", detail: "no voiceover planned" };
  else if (!vo) report.voiceover = { status: "missing", detail: "no voice yet: record it (shot-list.md) or generate the AI voice (tools/ai_voice.py)" };
  else if (!existsSync(resolve(PROJECT_ROOT, vo))) report.voiceover = { status: "problem", detail: `file not found: ${vo}` };
  else {
    const m = probeMedia(resolve(PROJECT_ROOT, vo));
    const source = manifest?.voiceover?.source ?? "owner_recorded";
    if (!(m.kind === "audio" || m.has_audio)) report.voiceover = { status: "problem", detail: `${vo} has no audio track` };
    else if (source === "ai_tts") {
      // AI voice: must match the manifest it was built from (no stale or hand-edited audio).
      const mp = manifest.voiceover.manifest ? resolve(PROJECT_ROOT, manifest.voiceover.manifest) : null;
      const vm = mp && existsSync(mp) ? readJson(mp) : null;
      if (!vm) report.voiceover = { status: "problem", detail: "AI voice selected but its manifest is missing (run tools/ai_voice.py build)" };
      else if (vm.file !== vo || vm.sha256 !== sha256File(resolve(PROJECT_ROOT, vo))) report.voiceover = { status: "problem", detail: "AI voice file does not match its manifest (rebuild with tools/ai_voice.py build)" };
      else report.voiceover = { status: "ok", source, file: vo, detail: `AI voice: ${vo} (${m.duration?.toFixed(1)} s; ${[...new Set(vm.scenes.flatMap((s) => s.segments.map((g) => g.voice)))].join(", ")})` };
    } else report.voiceover = { status: "ok", source, file: vo, detail: `recorded voice: ${vo} (${m.duration?.toFixed(1)} s)` };
  }
  // Brand kit (needed for consistent branding; does not block rendering, blocks QA brand_consistency).
  const brandTemplates = existsSync(join(PROJECT_ROOT, "templates", "video"))
    ? readdirJson(join(PROJECT_ROOT, "templates", "video")).filter((t) => t.brand_specific) : [];
  report.brand_kit = brandTemplates.length ? { status: "ok", detail: `brand template(s): ${brandTemplates.map((t) => t.name).join(", ")}` } : { status: "missing", detail: "no brand kit yet (logo, colours, font)" };
  report.ready = report.scenes.every((s) => s.status === "ok") && report.voiceover.status === "ok";
  return report;
}

function readdirJson(dir) {
  return readdirSync(dir).filter((f) => f.endsWith(".json") && !f.endsWith(".schema.json")).map((f) => { try { return readJson(join(dir, f)); } catch { return {}; } });
}

export function checklistMarkdown(report, storyboard, runDir) {
  const icon = { ok: "✅", missing: "⬜ missing", problem: "❌ problem" };
  // A scene is ready with either a real recording or a validated animation.
  let t = 0;
  const rows = report.scenes.map((s) => {
    const sc = storyboard.result.scenes.find((x) => x.n === s.n);
    const from = t; t += s.duration_s;
    const issues = [...s.problems, ...s.warnings.map((w) => `warning: ${w}`), ...(s.note && s.visual_type !== "text_card" ? [s.note] : [])].join("<br>") || (s.file ? "ready" : "");
    return `| ${s.n} | ${from.toFixed(1)}–${t.toFixed(1)} s | ${(sc.text_overlay?.text ?? "").replace(/\|/g, "/")} | ${s.needs.replace(/\|/g, "/")} | ${icon[s.status]} | ${s.file ?? ""} | ${issues.replace(/\|/g, "/")} |`;
  });
  const missing = report.scenes.filter((s) => s.status !== "ok").map((s) => s.n);
  return [`# Asset checklist: ${runDir}`, "",
    report.ready ? "**All scene recordings and the voice are ready for the final render.**"
      : `**Not ready for the final render.** Scenes needing a recording or a fix: ${missing.length ? missing.join(", ") : "none"}. Voice: ${report.voiceover.status}.`,
    "", "| Scene | Time | On-screen text | What to record | Status | File | Notes |", "|---|---|---|---|---|---|---|", ...rows, "",
    `| Voice recording | ${icon[report.voiceover.status]} | ${report.voiceover.detail} |`, `|---|---|---|`,
    `| Brand kit | ${report.brand_kit.status === "ok" ? "✅" : "⬜ missing"} | ${report.brand_kit.detail} |`, "",
    "Times are the current storyboard; they are re-fitted to your voice (`tools/retime.mjs`) before the final render.",
    "Link each recording in `assets.json` (file, in/out seconds, layout, focus area, blur areas, privacy), then run",
    "`node tools/assets.mjs check " + runDir + " --write`.", ""].join("\n");
}
