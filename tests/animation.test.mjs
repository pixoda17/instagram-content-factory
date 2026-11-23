// Animation-first production: no recordings required, text only from approved script/verified facts,
// conceptual UI labelled Illustrative, counters only from verified facts. Recordings stay supported (video tests).
import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, readFileSync, rmSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, relative, sep } from "node:path";
import { makeTemp } from "./helpers.mjs";
import { PROJECT_ROOT, readJson } from "../tools/lib/schemas.mjs";
import { findBin, runOrThrow } from "../tools/lib/ffmpeg.mjs";
import { loadFacts } from "../tools/lib/memory.mjs";
import { validateAnimation, approvedCorpus } from "../tools/lib/animations.mjs";
import { checkAssets } from "../tools/lib/assets.mjs";
import { build as buildSubs } from "../tools/subtitles.mjs";
import { render } from "../tools/render.mjs";

const ffmpeg = findBin("ffmpeg");
const relp = (p) => relative(PROJECT_ROOT, p).split(sep).join("/");
const SB = readJson(join(PROJECT_ROOT, "tests/fixtures/run-001/storyboard.original.json"));
const { facts } = loadFacts(PROJECT_ROOT);
const corpus = approvedCorpus(SB, facts);
const v = (a) => validateAnimation(a, { corpus, facts });

test("animation text must come from the approved script, overlays or verified facts", () => {
  assert.deepEqual(v({ type: "kinetic_text", lines: ["Your competitor already found", "your next customers."] }), []);
  assert.deepEqual(v({ type: "ui_mockup", title: "Creamstack", columns: ["Name", "Role", "Company"] }), []);
  assert.deepEqual(v({ type: "workflow", items: ["Find a busy post in your niche", "Keep the decision-makers"] }), []);
  const bad = v({ type: "dashboard_cards", items: ["10x more replies guaranteed"] });
  assert.equal(bad.length, 1);
  assert.match(bad[0], /not in the approved script, overlays or verified facts/);
  assert.match(v({ type: "cta", text: "Book a free demo today" })[0], /not in the approved/);
  assert.match(v({ type: "nonsense" })[0], /unknown animation type/);
});

test("counters animate only verified facts with their exact value", () => {
  assert.deepEqual(v({ type: "counter", fact_id: "F-CS-014", value: 500, prefix: "₹", caption: "5-day trial" }), []);
  assert.match(v({ type: "counter", fact_id: "F-CS-021", value: 95 }).join(), /needs_evidence.*only verified facts/);
  assert.match(v({ type: "counter", fact_id: "F-CS-014", value: 999 }).join(), /does not appear in fact F-CS-014/);
  assert.match(v({ type: "counter", fact_id: "F-CS-999", value: 1 }).join(), /counter needs a fact_id/);
});

test("asset check: an animation scene needs no recording; a scene with neither is still reported", () => {
  const dir = makeTemp("icf-anim-");
  try {
    const sb = structuredClone(SB);
    sb.result.scenes = sb.result.scenes.slice(0, 2);
    const m = { run_id: "t", voiceover: { file: null }, scenes: [
      { n: 1, file: null, in: 0, out: null, layout: "auto", focus: null, blur: [], real_people_visible: "unknown", animation: { type: "kinetic_text" } },
      { n: 2, file: null, in: 0, out: null, layout: "auto", focus: null, blur: [], real_people_visible: "unknown" },
    ] };
    const r = checkAssets(dir, sb, m);
    assert.equal(r.scenes[0].status, "ok");
    assert.equal(r.scenes[0].kind, "animation");
    assert.equal(r.scenes[1].status, "missing");
    assert.match(r.scenes[1].problems[0], /no recording or animation for scene 2/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("final render with zero recordings: every animation type renders; conceptual UI is marked illustrative", { skip: ffmpeg ? false : "FFmpeg not installed", timeout: 300000 }, () => {
  const dir = makeTemp("icf-anim-");
  try {
    const vo = join(dir, "voice.wav");
    runOrThrow(ffmpeg, ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=220:duration=16", "-af", "volume=0.3", "-ar", "48000", "-ac", "1", vo]);
    const sb = structuredClone(SB);
    const S = sb.result.scenes;
    sb.result.scenes = [0, 2, 3, 4, 5, 6, 7].map((k, i) => ({ ...S[k], n: i + 1, beat_ref: i + 1, duration_s: 2.2, transition_out: i < 6 ? "slide_left" : "none", visual_type: i === 6 ? "text_card" : "screen_recording", asset: null }));
    sb.result.total_duration_s = 15.4;
    sb.result.audio = { voiceover: { mode: "tts", file: relp(vo) }, music: {}, ducking: true };
    writeFileSync(join(dir, "storyboard.json"), JSON.stringify(sb));
    const anims = [
      { type: "kinetic_text", emphasis: ["comments"] },
      { type: "ui_mockup", title: "Creamstack", columns: ["Name", "Role", "Company"], rows: 4 },
      { type: "dashboard_cards", items: ["Paste the post link into Creamstack", "with their role and company"] },
      { type: "workflow", items: ["Paste the post URL into Creamstack", "Keep the decision-makers"] },
      { type: "counter", fact_id: "F-CS-014", value: 500, prefix: "₹", caption: "5-day trial" },
      { type: "brand_reveal", text: "Creamstack" },
      { type: "cta", text: "Save this for your next prospecting day", button: "Save" },
    ];
    writeFileSync(join(dir, "assets.json"), JSON.stringify({ run_id: "t", voiceover: { file: relp(vo), source: "owner_recorded", manifest: null },
      scenes: anims.map((animation, i) => ({ n: i + 1, file: null, in: 0, out: null, layout: "auto", focus: null, blur: [], real_people_visible: "no", animation })) }));
    const words = [];
    sb.result.scenes.forEach((s, i) => s.voiceover.split(/\s+/).forEach((w, k) => words.push({ word: w, start: i * 2.2 + 0.2 + k * 0.18, end: i * 2.2 + 0.35 + k * 0.18 })));
    writeFileSync(join(dir, "words.json"), JSON.stringify({ source: "test", voice_file: relp(vo), voice_sha256: createHash("sha256").update(readFileSync(vo)).digest("hex"), words }));
    writeFileSync(join(dir, "script.json"), JSON.stringify({ result: { beats: sb.result.scenes.map((s) => ({ n: s.n, voiceover: s.voiceover })) } }));
    buildSubs(join(dir, "script.json"), join(dir, "words.json"), join(dir, "subtitles"));
    const r = render(join(dir, "storyboard.json"), { subtitlesFile: join(dir, "subtitles", "subtitles.ass"), fast: true });
    assert.equal(r.kind, "reel");
    assert.deepEqual(r.placeholders, []);
    assert.deepEqual(r.scenes.map((s) => s.animation), anims.map((a) => a.type));
    assert.deepEqual(r.scenes.filter((s) => s.illustrative).map((s) => s.animation), ["ui_mockup", "dashboard_cards", "workflow"]);
    assert.ok(existsSync(join(PROJECT_ROOT, r.output)));
    assert.equal(r.ai_generated_footage, false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
