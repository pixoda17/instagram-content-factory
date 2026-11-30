#!/usr/bin/env node
// Completeness gate for one Reel package. Video production is complete only when every check passes.
//   node tools/check-package.mjs <content/<run>> [--write]
//   node tools/check-package.mjs <content/<run>> --approval-hashes --variant <A|B|C>   (prints the hash lines an
//       approval.md must contain; only after the owner approves in chat, see shared/rules/approval-policy.md)
//
// Status: incomplete (exit 1) → ready_for_approval (exit 0) → approved (exit 0) / approval_invalidated (exit 1).
// --write saves deliverables.json and deliverables.md in the package.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { PROJECT_ROOT, readJson, createAjv, validateData } from "./lib/schemas.mjs";
import { loadFacts, checkCitations } from "./lib/memory.mjs";
import { check as checkSubtitles } from "./subtitles.mjs";

const rel = (p) => relative(PROJECT_ROOT, p).split(sep).join("/");
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const fileSha = (p) => sha256(readFileSync(p));
const REQUIRED_QA = ["resolution", "aspect_ratio", "frame_rate", "duration", "codecs", "audio_present", "loudness", "black_frames", "frozen_frames", "export_integrity", "subtitles", "text_readability", "safe_zones", "scene_consistency", "brand_consistency"];

export function captionText(caption, variant) {
  const c = caption.result.captions.find((x) => x.variant === variant);
  if (!c) throw new Error(`caption variant ${variant} not found`);
  return c.text;
}

export function approvalHashes(pkg, variant) {
  const caption = readJson(join(pkg, "10-caption.json"));
  return {
    "output/reel.mp4": fileSha(join(pkg, "output", "reel.mp4")),
    "output/reel-cover.jpg": fileSha(join(pkg, "output", "reel-cover.jpg")),
    [`caption ${variant}`]: sha256(Buffer.from(captionText(caption, variant), "utf8")),
  };
}

// Final reports of the animation renderers (tools/motion → reel-motion-report.json, studio/ → reel-studio-report.json),
// normalised to the fields checked below. Only final-mode reports count; captions are drawn by the renderer from the
// voice-aligned subtitles.json (no .ass burn-in), so that file is the one recorded.
export function animationReport(pkg, load) {
  for (const f of ["output/reel-studio-report.json", "output/reel-motion-report.json"]) {
    const r = load(f);
    if (!r || r.mode !== "final" || !r.output_sha256) continue;
    return {
      kind: "reel", source_report: f, placeholders: [], output_sha256: r.output_sha256, total_duration_s: r.duration_s,
      template: r.composition ? `studio ${r.composition}` : `motion ${r.template ?? r.spec ?? ""}`.trim(),
      voiceover: r.voice ? { file: r.voice.file, sha256: r.voice.sha256, unchanged: true } : null,
      subtitles: r.captions ? { source: r.captions.source, file: r.captions.subtitles } : null,
    };
  }
  return null;
}

/**
 * Commercial-licence and voice-identity check for publishing (does not change the package status).
 * Passes only when the rendered voice file has an ElevenLabs record (assets/voice-elevenlabs*.json) for the
 * required voice, generated on a PAID plan tier and flagged commercial_licence=true, with a matching file hash.
 * Free-plan or test takes never pass.
 */
export function commercialVoice(pkgDir, report, required = { provider: "ElevenLabs", voice_id: "XA3P1cj7XJexe6Zq0ATX" }) {
  const pkg = resolve(pkgDir);
  const vo = report?.voiceover;
  if (!vo?.file || !existsSync(join(PROJECT_ROOT, vo.file))) return { ok: false, detail: "no rendered voiceover file" };
  const voiceSha = fileSha(join(PROJECT_ROOT, vo.file));
  const dir = join(pkg, "assets");
  const records = existsSync(dir) ? readdirSync(dir).filter((f) => /^voice-elevenlabs.*\.json$/.test(f)).map((f) => ({ f, r: readJson(join(dir, f)) })) : [];
  const fileName = vo.file.split(/[\\/]/).pop();
  const rec = records.find(({ r }) => r.file === fileName || r.files?.wav === voiceSha || r.sha256 === voiceSha);
  if (!rec) return { ok: false, detail: `no ElevenLabs voice record for ${fileName}` };
  const r = rec.r, problems = [];
  if (!String(r.provider ?? "").startsWith(required.provider)) problems.push(`provider is ${r.provider ?? "unknown"}`);
  if (r.voice_id !== required.voice_id) problems.push(`voice ${r.voice_id ?? "unknown"} is not the locked voice`);
  if (!r.plan_tier || r.plan_tier === "free") problems.push(`plan tier ${r.plan_tier ?? "not recorded"} (a paid plan is required)`);
  if (r.commercial_licence !== true) problems.push("commercial licence not confirmed");
  if (/TEST/i.test(String(r.status ?? "")) || /TEST/.test(fileName)) problems.push("marked as test audio");
  const recordedSha = r.sha256 ?? r.files?.wav;
  if (recordedSha && recordedSha !== voiceSha) problems.push("voice file changed since the record was written");
  return problems.length ? { ok: false, detail: problems.join("; "), record: `assets/${rec.f}` } : { ok: true, detail: `${r.voice_name ?? r.voice_id}, ${r.plan_tier} plan, commercial licence confirmed`, record: `assets/${rec.f}` };
}

export function checkPackage(pkgDir) {
  const pkg = resolve(pkgDir);
  const ajv = createAjv();
  const { facts } = loadFacts(PROJECT_ROOT);
  const items = [];
  const item = (name, ok, detail, file = null) => items.push({ name, status: ok ? "pass" : "fail", detail, file });
  const load = (f) => (existsSync(join(pkg, f)) ? readJson(join(pkg, f)) : null);
  const valid = (skill, data) => {
    const r = validateData(ajv, PROJECT_ROOT, skill, data);
    const cites = r.valid ? checkCitations(skill, data, facts) : [];
    return { ok: r.valid && !cites.length, errors: [...r.errors, ...cites] };
  };

  // 1. Final video.
  const reel = join(pkg, "output", "reel.mp4");
  const report = load("output/reel-render-report.json") ?? animationReport(pkg, load);
  const reelOk = existsSync(reel) && report?.kind === "reel" && !report.placeholders?.length && report.output_sha256 === fileSha(reel);
  item("reel.mp4", reelOk, !existsSync(reel) ? (existsSync(join(pkg, "output", "animatic.mp4")) ? "only an animatic (timing preview) exists" : "not rendered")
    : !reelOk ? "render report missing or does not match the file" : `${report.total_duration_s} s, template ${report.template}`, existsSync(reel) ? rel(reel) : null);

  // 2. Original voice preserved.
  const vo = report?.voiceover;
  const voOk = Boolean(vo?.unchanged && existsSync(join(PROJECT_ROOT, vo.file)) && fileSha(join(PROJECT_ROOT, vo.file)) === vo.sha256);
  item("original voice preserved", voOk, vo ? (voOk ? `${vo.file} unchanged (sha256 ${vo.sha256.slice(0, 12)}…)` : "voice file missing or changed since render") : "no voiceover in the render", vo?.file ?? null);

  // 3. Subtitles synced to the voice, readable, and the ones burned in.
  const srt = join(pkg, "subtitles", "subtitles.srt");
  const meta = load("subtitles/subtitles.json");
  if (!existsSync(srt) || !meta) item("subtitle file", false, "subtitles not built from the recorded voice yet");
  else {
    const r = checkSubtitles(srt, { metaFile: join(pkg, "subtitles", "subtitles.json"), video: existsSync(reel) ? reel : null });
    const burned = report?.subtitles?.source === "voice-aligned" && [rel(join(pkg, "subtitles", "subtitles.ass")), rel(join(pkg, "subtitles", "subtitles.json"))].includes(report.subtitles.file);
    const voiceMatch = !vo || meta.voice_sha256 === vo.sha256;
    item("subtitle file", r.result !== "fail" && burned && voiceMatch,
      r.result === "fail" ? r.problems.filter((p) => p.startsWith("fail")).join("; ") : !burned ? "the video was not rendered with these voice-synced subtitles" : !voiceMatch ? "subtitles were built from a different recording" : `${r.stats.cues} cues, ${r.result}${r.stats.max_sync_offset_s !== null ? `, max sync offset ${r.stats.max_sync_offset_s.toFixed(3)} s` : ""}`, rel(srt));
  }

  // 4. Caption package.
  const caption = load("10-caption.json");
  const cv = caption ? valid("caption-hashtags", caption) : { ok: false, errors: ["missing"] };
  item("caption", cv.ok, cv.ok ? `${caption.result.captions.length} variants` : cv.errors.join("; "), caption ? rel(join(pkg, "10-caption.json")) : null);
  const tags = caption ? Object.values(caption.result.hashtags).flat() : [];
  item("hashtags", cv.ok && tags.length > 0 && tags.length <= 30, `${tags.length} hashtags`);
  item("cover text", cv.ok && Boolean(caption.result.cover_title), caption?.result.cover_title ?? "missing");
  const capClaims = load("10d-claims.json");
  item("caption claims check", Boolean(capClaims && valid("claims-guard", capClaims).ok && capClaims.result.verdict === "pass" && capClaims.result.target.endsWith("10-caption.json")),
    capClaims ? `verdict ${capClaims.result.verdict}` : "claims-guard has not checked the caption");
  const scriptClaims = load("06c-claims.json");
  item("script claims check", scriptClaims?.result.verdict === "pass", scriptClaims ? `verdict ${scriptClaims.result.verdict}` : "missing");
  const audit = load("10c-audit.json");
  item("content audit", Boolean(audit && valid("content-audit", audit).ok && audit.result.verdict === "pass"), audit ? `verdict ${audit.result.verdict}` : "content-audit not run on the final package");

  // 5. QA report on THIS file, with every required check present and none failing.
  const qa = load("qa-report.json");
  if (!qa) item("QA report", false, "video QA not run");
  else {
    const qv = valid("video-qa", qa);
    const missing = REQUIRED_QA.filter((c) => !qa.result.checks.some((x) => x.check === c));
    const failing = qa.result.checks.filter((c) => c.result === "fail" || c.result === "not_checked").map((c) => c.check);
    const sameFile = existsSync(reel) && qa.result.sha256 === fileSha(reel);
    item("QA report", qv.ok && sameFile && !missing.length && !failing.length && qa.result.verdict !== "fail",
      !sameFile ? "QA was not run on the current reel.mp4" : missing.length ? `missing checks: ${missing.join(", ")}` : failing.length ? `failing: ${failing.join(", ")}` : `verdict ${qa.result.verdict}`, rel(join(pkg, "qa-report.json")));
  }

  const productionComplete = items.every((i) => i.status === "pass");

  // 6. Approval status (owner only; approval.md written after the owner's explicit words in chat).
  let approval = { status: productionComplete ? "awaiting_owner_approval" : "not_ready" };
  const apPath = join(pkg, "approval.md");
  if (existsSync(apPath)) {
    const text = readFileSync(apPath, "utf8");
    const decision = text.match(/^decision:\s*(\w+)/m)?.[1];
    const quote = text.match(/^owner_quote:\s*"(.+)"\s*$/m)?.[1];
    const variant = text.match(/^caption_variant:\s*([ABC])\s*$/m)?.[1];
    const recorded = Object.fromEntries([...text.matchAll(/^sha256 (.+?):\s*([a-f0-9]{64})\s*$/gm)].map((m) => [m[1], m[2]]));
    let matches = false;
    try {
      const now = variant && productionComplete ? approvalHashes(pkg, variant) : null;
      matches = Boolean(now && Object.keys(now).length === Object.keys(recorded).length && Object.entries(now).every(([k, v]) => recorded[k] === v));
    } catch { matches = false; }
    if (decision === "approved" && quote && matches) approval = { status: "approved", caption_variant: variant, owner_quote: quote };
    else if (decision === "approved") approval = { status: "approval_invalidated", reason: !productionComplete ? "package no longer passes every check" : "approved files changed after approval (hash mismatch)" };
    else approval = { status: decision === "changes_requested" ? "changes_requested" : decision === "rejected" ? "rejected" : "unknown", note: "see approval.md" };
  }
  const status = !productionComplete ? "incomplete" : approval.status === "approved" ? "approved" : approval.status === "approval_invalidated" ? "approval_invalidated" : "ready_for_approval";
  const commercial_voice = commercialVoice(pkg, report);
  return { package: rel(pkg), status, production_complete: productionComplete, items, approval, commercial_voice, checked_at: new Date().toISOString() };
}

export function toMarkdown(r) {
  const label = { incomplete: "INCOMPLETE: video production is not finished", ready_for_approval: "READY FOR OWNER APPROVAL", approved: "APPROVED BY OWNER", approval_invalidated: "APPROVAL INVALIDATED" }[r.status];
  return [`# Deliverables: ${r.package}`, "", `Status: **${label}**`, `Approval: **${r.approval.status.replace(/_/g, " ")}**${r.approval.owner_quote ? ` ("${r.approval.owner_quote}")` : ""}`, "",
    "| Item | Status | Detail | File |", "|---|---|---|---|",
    ...r.items.map((i) => `| ${i.name} | ${i.status === "pass" ? "✅ pass" : "❌ fail"} | ${String(i.detail).replace(/\|/g, "/")} | ${i.file ?? ""} |`),
    "", `Checked ${r.checked_at} with \`node tools/check-package.mjs\`. Publishing always needs the owner's explicit approval.`, ""].join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const pkg = args.find((a) => !a.startsWith("--") && args[args.indexOf(a) - 1] !== "--variant");
  try {
    if (!pkg) throw new Error("usage: node tools/check-package.mjs <content/<run>> [--write] | --approval-hashes --variant <A|B|C>");
    if (args.includes("--approval-hashes")) {
      const variant = args[args.indexOf("--variant") + 1];
      const r = checkPackage(pkg);
      if (!r.production_complete) throw new Error("package is incomplete; it cannot be approved yet");
      for (const [k, v] of Object.entries(approvalHashes(resolve(pkg), variant))) console.log(`sha256 ${k}: ${v}`);
      process.exit(0);
    }
    const r = checkPackage(pkg);
    if (args.includes("--write")) {
      writeFileSync(join(resolve(pkg), "deliverables.json"), JSON.stringify(r, null, 2) + "\n");
      writeFileSync(join(resolve(pkg), "deliverables.md"), toMarkdown(r));
    }
    console.log(`${r.status.toUpperCase()} — ${r.package}`);
    for (const i of r.items) console.log(`  ${i.status === "pass" ? "PASS" : "FAIL"}  ${i.name.padEnd(26)} ${i.detail}`);
    console.log(`  approval: ${r.approval.status}`);
    console.log(`  commercial voice (publishing): ${r.commercial_voice.ok ? "PASS" : "FAIL"} ${r.commercial_voice.detail}`);
    process.exit(["ready_for_approval", "approved"].includes(r.status) ? 0 : 1);
  } catch (e) {
    console.error(`ERROR: ${e.message}`);
    process.exit(2);
  }
}
