// End-to-end package gate: incomplete → ready_for_approval → approved → invalidated by a later change.
// Uses synthetic media (FFmpeg test pattern, a tone as "voice", simulated word timings). Skipped without FFmpeg.
import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, writeFileSync, readFileSync, rmSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, relative, sep } from "node:path";
import { makeTemp } from "./helpers.mjs";
import { findBin, runOrThrow } from "../tools/lib/ffmpeg.mjs";
import { PROJECT_ROOT, readJson } from "../tools/lib/schemas.mjs";
import { build } from "../tools/subtitles.mjs";
import { render } from "../tools/render.mjs";
import { probe } from "../tools/probe-video.mjs";
import { checkPackage, approvalHashes, toMarkdown, animationReport } from "../tools/check-package.mjs";

const ffmpeg = findBin("ffmpeg");
const RUN = join(PROJECT_ROOT, "content/2026-11-23-creamstack-post-engagers");
const relp = (p) => relative(PROJECT_ROOT, p).split(sep).join("/");
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const meta = (skill) => ({ skill, skill_version: "0.1.0", created_at: "2026-11-24T10:00:00+05:30", status: "ok" });

test("package gate: only a fully checked package can be approved, and later changes invalidate approval", { skip: ffmpeg ? false : "FFmpeg not installed" }, () => {
  const pkg = makeTemp("icf-pkg-");
  try {
    for (const f of ["06c-claims.json", "10-caption.json", "10b-humanized.json", "10d-claims.json"]) copyFileSync(join(RUN, f), join(pkg, f));
    assert.equal(checkPackage(pkg).status, "incomplete");

    // Media: a 16:9 clip and a "voice" recording.
    const clip = join(pkg, "clip.mp4"), vo = join(pkg, "voice.wav");
    runOrThrow(ffmpeg, ["-v", "error", "-f", "lavfi", "-i", "testsrc2=s=1920x1080:r=30:d=4", "-pix_fmt", "yuv420p", clip]);
    runOrThrow(ffmpeg, ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=250:duration=6", "-af", "volume=0.3", vo]);
    const voHash = sha(vo);

    // Approved script (two beats) + simulated recognised words → voice-synced subtitles.
    const script = { result: { beats: [{ voiceover: "Your competitor already found your next customers." }, { voiceover: "Save this for your next prospecting day." }] } };
    writeFileSync(join(pkg, "06-script.json"), JSON.stringify(script));
    const spoken = "your competitor already found your next customers save this for your next prospecting day".split(" ");
    const words = spoken.map((w, i) => ({ word: w, start: 0.3 + i * 0.36 + (i >= 7 ? 0.5 : 0), end: 0.3 + i * 0.36 + (i >= 7 ? 0.5 : 0) + 0.3 }));
    writeFileSync(join(pkg, "words.json"), JSON.stringify({ source: "whisper.cpp", voice_file: relp(vo), voice_sha256: voHash, words }));
    build(join(pkg, "06-script.json"), join(pkg, "words.json"), join(pkg, "subtitles"));

    // Storyboard → reel.mp4 with the voice-synced subtitles.
    const sb = structuredClone(readJson(join(PROJECT_ROOT, ".claude/skills/reel-builder/evaluations/fixtures/valid-output.json")));
    const s0 = sb.result.scenes[0];
    sb.result.scenes = [
      { ...s0, n: 1, beat_ref: 1, duration_s: 3.5, visual_type: "product_video", asset: relp(clip), camera_movement: "zoom_in", transition_out: "crossfade" },
      { ...s0, n: 2, beat_ref: 2, duration_s: 2.5, visual_type: "text_card", asset: null, camera_movement: "static", transition_out: "none" },
    ];
    sb.result.total_duration_s = 6;
    sb.result.audio = { voiceover: { mode: "owner_recorded", file: relp(vo) }, music: {}, ducking: true };
    writeFileSync(join(pkg, "storyboard.json"), JSON.stringify(sb));
    writeFileSync(join(pkg, "assets.json"), JSON.stringify({ run_id: "test", voiceover: { file: relp(vo) }, scenes: [
      { n: 1, file: relp(clip), in: 0, out: null, layout: "framed", focus: null, blur: [], real_people_visible: "no" },
      { n: 2, file: null, in: 0, out: null, layout: "auto", focus: null, blur: [], real_people_visible: "no" },
    ] }));
    const rep = render(join(pkg, "storyboard.json"), { subtitlesFile: join(pkg, "subtitles", "subtitles.ass"), fast: true });
    assert.equal(rep.kind, "reel");
    assert.equal(sha(vo), voHash, "voice recording untouched");

    let r = checkPackage(pkg);
    assert.equal(r.status, "incomplete");
    for (const name of ["reel.mp4", "original voice preserved", "subtitle file", "caption", "hashtags", "cover text", "caption claims check"])
      assert.equal(r.items.find((i) => i.name === name).status, "pass", `${name}: ${r.items.find((i) => i.name === name).detail}`);
    assert.equal(r.items.find((i) => i.name === "QA report").status, "fail");

    // QA (probe incl. subtitles + visual checks) and content audit.
    const reel = join(PROJECT_ROOT, rep.output);
    const p = probe(reel, { storyboard: sb, subtitles: { srt: join(pkg, "subtitles", "subtitles.srt"), meta: join(pkg, "subtitles", "subtitles.json") } });
    assert.ok(p.checks.find((c) => c.check === "subtitles"), "probe includes the subtitle check");
    const visual = ["text_readability", "safe_zones", "scene_consistency", "brand_consistency"].map((check) => ({ check, result: "pass", value: "reviewed on sampled frames", method: "visual" }));
    const checks = [...p.checks, ...visual];
    const failing = checks.filter((c) => c.result === "fail");
    assert.deepEqual(failing, [], JSON.stringify(failing));
    writeFileSync(join(pkg, "qa-report.json"), JSON.stringify({ meta: meta("video-qa"), result: { video_path: p.video_path, sha256: p.sha256, checks, verdict: checks.some((c) => c.result === "warn") ? "pass_with_warnings" : "pass", fixes: [] } }));
    const sc = (score) => ({ score, reason: "reviewed" });
    writeFileSync(join(pkg, "10c-audit.json"), JSON.stringify({ meta: meta("content-audit"), result: { scope: "package", scores: { brand_consistency: sc(4), content_quality: sc(4), hook_quality: sc(5), storytelling: sc(4), product_accuracy: sc(5), cta: sc(5), visual_quality: sc(4), originality: sc(5), repetition: sc(5) }, issues: [], verdict: "pass" } }));

    r = checkPackage(pkg);
    assert.equal(r.status, "ready_for_approval", JSON.stringify(r.items.filter((i) => i.status === "fail")));
    assert.equal(r.approval.status, "awaiting_owner_approval");
    assert.match(toMarkdown(r), /READY FOR OWNER APPROVAL/);

    // Approval without the owner's quote is not approval.
    const hashes = approvalHashes(pkg, "A");
    const lines = Object.entries(hashes).map(([k, v]) => `sha256 ${k}: ${v}`).join("\n");
    writeFileSync(join(pkg, "approval.md"), `decision: approved\ncaption_variant: A\n${lines}\n`);
    assert.notEqual(checkPackage(pkg).status, "approved");
    writeFileSync(join(pkg, "approval.md"), `# Approval\ndecision: approved\ndate: 2026-11-24\nowner_quote: "Approved, post caption A"\ncaption_variant: A\n${lines}\n`);
    r = checkPackage(pkg);
    assert.equal(r.status, "approved");
    assert.equal(r.approval.owner_quote, "Approved, post caption A");

    // Changing the approved caption afterwards invalidates the approval.
    const cap = readJson(join(pkg, "10-caption.json"));
    cap.result.captions[0].text += " Edited later.";
    writeFileSync(join(pkg, "10-caption.json"), JSON.stringify(cap));
    assert.equal(checkPackage(pkg).status, "approval_invalidated");

    // Changing the voice recording after rendering is detected.
    writeFileSync(vo, Buffer.concat([readFileSync(vo), Buffer.from([0])]));
    assert.equal(checkPackage(pkg).items.find((i) => i.name === "original voice preserved").status, "fail");
  } finally { rmSync(pkg, { recursive: true, force: true }); }
});

test("animation renderer reports: only final ones count, normalised for the gate", () => {
  const files = {
    "output/reel-studio-report.json": { mode: "preview", output_sha256: "a".repeat(64), duration_s: 10 },
    "output/reel-motion-report.json": { mode: "final", output_sha256: "b".repeat(64), duration_s: 12, template: "editorial",
      voice: { file: "content/x/assets/voice-ai.wav", sha256: "c".repeat(64) }, captions: { source: "voice-aligned", subtitles: "content/x/subtitles/subtitles.json" } },
  };
  const r = animationReport("unused", (f) => files[f] ?? null);
  assert.equal(r.source_report, "output/reel-motion-report.json", "preview studio report ignored");
  assert.equal(r.kind, "reel");
  assert.deepEqual(r.placeholders, []);
  assert.equal(r.output_sha256, "b".repeat(64));
  assert.equal(r.voiceover.sha256, "c".repeat(64));
  assert.equal(r.subtitles.file, "content/x/subtitles/subtitles.json");
  assert.equal(animationReport("unused", () => null), null);
});
