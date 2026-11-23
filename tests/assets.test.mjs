// Per-scene asset manifest: exact reporting of what each scene needs; nothing silently replaced.
import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, readFileSync, rmSync, copyFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { makeTemp } from "./helpers.mjs";
import { findBin, runOrThrow } from "../tools/lib/ffmpeg.mjs";
import { PROJECT_ROOT, readJson } from "../tools/lib/schemas.mjs";
import { checkAssets, validateManifest } from "../tools/lib/assets.mjs";
import { init, check, apply } from "../tools/assets.mjs";

const ffmpeg = findBin("ffmpeg");
const skip = ffmpeg ? false : "FFmpeg not installed";
const relp = (p) => relative(PROJECT_ROOT, p).split(sep).join("/");
const RUN = join(PROJECT_ROOT, "content/2026-11-23-creamstack-post-engagers");

function pkgWithStoryboard() {
  const dir = makeTemp("icf-assets-");
  // Independent fixture: run-001 storyboard as it was before the AI-voice re-timing (commit 22a054f).
  copyFileSync(join(PROJECT_ROOT, "tests/fixtures/run-001/storyboard.original.json"), join(dir, "storyboard.json"));
  return dir;
}

test("run-001: every recorded scene is reported missing with what to record; the end card needs nothing", () => {
  const dir = pkgWithStoryboard();
  try {
    assert.equal(init(dir).created, true);
    assert.equal(init(dir).created, false, "init never overwrites");
    const r = check(dir, { write: true });
    assert.equal(r.ready, false);
    assert.deepEqual(r.scenes.filter((s) => s.status === "missing").map((s) => s.n), [1, 2, 3, 4, 5, 6, 7]);
    assert.equal(r.scenes.find((s) => s.n === 8).status, "ok");
    assert.match(r.scenes.find((s) => s.n === 3).needs, /paste it into Creamstack/);
    assert.equal(r.voiceover.status, "missing");
    const md = readFileSync(join(dir, "assets-checklist.md"), "utf8");
    assert.match(md, /Not ready for the final render\.\*\* Scenes needing a recording or a fix: 1, 2, 3, 4, 5, 6, 7/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("manifest schema rejects unknown fields and out-of-range areas", () => {
  const base = { run_id: "x", voiceover: { file: null }, scenes: [{ n: 1, file: null, in: 0, out: null, layout: "auto", focus: null, blur: [], real_people_visible: "unknown" }] };
  assert.ok(validateManifest(structuredClone(base)));
  const bad1 = structuredClone(base); bad1.scenes[0].generate_ai = true;
  assert.throws(() => validateManifest(bad1), /invalid/);
  const bad2 = structuredClone(base); bad2.scenes[0].focus = { x: 0.5, y: 0.5, w: 1.5, h: 0.2 };
  assert.throws(() => validateManifest(bad2), /invalid/);
});

test("checks: too-short clip, bad in/out, privacy unconfirmed, people without blur, unsupported file", { skip }, () => {
  const dir = makeTemp("icf-assets-");
  try {
    const clip = join(dir, "clip.mp4"), note = join(dir, "notes.txt");
    runOrThrow(ffmpeg, ["-v", "error", "-f", "lavfi", "-i", "testsrc2=s=1920x1080:r=30:d=3", "-pix_fmt", "yuv420p", clip]);
    writeFileSync(note, "not a video");
    const sb = readJson(join(PROJECT_ROOT, ".claude/skills/reel-builder/evaluations/fixtures/valid-output.json"));
    const s0 = sb.result.scenes[0];
    sb.result.scenes = [1, 2, 3, 4, 5].map((n) => ({ ...s0, n, beat_ref: n, duration_s: 2, visual_type: "screen_recording", asset: null, transition_out: "cut" }));
    sb.result.shots_to_film = [];
    const m = { run_id: "t", voiceover: { file: null }, scenes: [
      { n: 1, file: relp(clip), in: 2, out: null, layout: "framed", focus: null, blur: [], real_people_visible: "no" },      // 1 s left, needs 2 s
      { n: 2, file: relp(clip), in: 0, out: 5, layout: "framed", focus: null, blur: [], real_people_visible: "no" },        // out past end
      { n: 3, file: relp(clip), in: 0, out: null, layout: "framed", focus: null, blur: [], real_people_visible: "unknown" }, // privacy
      { n: 4, file: relp(clip), in: 0, out: null, layout: "framed", focus: null, blur: [], real_people_visible: "yes" },     // no blur
      { n: 5, file: relp(note), in: 0, out: null, layout: "auto", focus: null, blur: [], real_people_visible: "no" },        // unsupported
    ] };
    const r = checkAssets(dir, sb, m);
    const p = (n) => r.scenes.find((s) => s.n === n).problems.join(" | ");
    assert.match(p(1), /clip too short: scene needs 2\.00 s, the chosen part has 1\.00 s/);
    assert.match(p(2), /out-point 5 s is past the end/);
    assert.match(p(3), /privacy not confirmed/);
    assert.match(p(4), /real people visible but no blur areas/);
    assert.match(p(5), /unsupported file type \.txt/);
    assert.ok(r.scenes.every((s) => s.status === "problem"));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("checks: readability warnings for small focus areas and low resolution", { skip }, () => {
  const dir = makeTemp("icf-assets-");
  try {
    const small = join(dir, "small.mp4");
    runOrThrow(ffmpeg, ["-v", "error", "-f", "lavfi", "-i", "testsrc2=s=1024x576:r=30:d=3", "-pix_fmt", "yuv420p", small]);
    const sb = readJson(join(PROJECT_ROOT, ".claude/skills/reel-builder/evaluations/fixtures/valid-output.json"));
    sb.result.scenes = [{ ...sb.result.scenes[0], n: 1, duration_s: 2, visual_type: "screen_recording", asset: null }];
    const m = { run_id: "t", voiceover: { file: null }, scenes: [{ n: 1, file: relp(small), in: 0, out: null, layout: "fill", focus: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, blur: [], real_people_visible: "no" }] };
    const w = checkAssets(dir, sb, m).scenes[0].warnings.join(" | ");
    assert.match(w, /low resolution 1024x576/);
    assert.match(w, /focus area is small/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("apply refuses until every scene and the voice are ready, then fills the storyboard", { skip }, () => {
  const dir = makeTemp("icf-assets-");
  try {
    const clip = join(dir, "clip.mp4"), vo = join(dir, "vo.wav");
    runOrThrow(ffmpeg, ["-v", "error", "-f", "lavfi", "-i", "testsrc2=s=1920x1080:r=30:d=4", "-pix_fmt", "yuv420p", clip]);
    runOrThrow(ffmpeg, ["-v", "error", "-f", "lavfi", "-i", "sine=duration=4", vo]);
    const sb = readJson(join(PROJECT_ROOT, ".claude/skills/reel-builder/evaluations/fixtures/valid-output.json"));
    sb.result.scenes = [{ ...sb.result.scenes[0], n: 1, duration_s: 3, visual_type: "screen_recording", asset: null, transition_out: "none" }];
    sb.result.audio = { voiceover: { mode: "owner_recorded" }, music: {}, ducking: true };
    writeFileSync(join(dir, "storyboard.json"), JSON.stringify(sb));
    init(dir);
    assert.throws(() => apply(dir), /not ready, nothing changed[\s\S]*scene 1[\s\S]*voice/);
    const m = readJson(join(dir, "assets.json"));
    m.voiceover.file = relp(vo);
    Object.assign(m.scenes[0], { file: relp(clip), real_people_visible: "no" });
    writeFileSync(join(dir, "assets.json"), JSON.stringify(m));
    const out = apply(dir);
    assert.equal(out.result.scenes[0].asset, relp(clip));
    assert.equal(out.result.audio.voiceover.file, relp(vo));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
