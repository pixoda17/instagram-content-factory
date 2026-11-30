// Subtitles synced to the recorded voice: alignment, mobile readability, voice preservation, templates.
import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, readFileSync, rmSync, existsSync, mkdirSync, copyFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { join, relative, sep } from "node:path";
import { makeTemp } from "./helpers.mjs";
import { alignScript, norm, similar } from "../tools/lib/align.mjs";
import { buildCues, layout, toSrt, parseSrt, checkCues, DEFAULT_RULES } from "../tools/lib/subtitles.mjs";
import { build, check, parseWhisperJson, MIN_COVERAGE } from "../tools/subtitles.mjs";
import { loadTemplate } from "../tools/lib/template.mjs";
import { findBin, runOrThrow } from "../tools/lib/ffmpeg.mjs";
import { render } from "../tools/render.mjs";
import { PROJECT_ROOT, readJson } from "../tools/lib/schemas.mjs";

const relp = (p) => relative(PROJECT_ROOT, p).split(sep).join("/");
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const SCRIPT = readJson(join(PROJECT_ROOT, "content/2026-11-23-creamstack-post-engagers/06-script.json"));
const SCRIPT_WORDS = SCRIPT.result.beats.flatMap((b) => b.voiceover.split(/\s+/));

/** Simulated recognition of the approved script: lower-case, no punctuation, realistic pacing with pauses. */
function heardFor(words, { start = 0.3, rate = 0.38, pauseEvery = 12, slips = {} } = {}) {
  let t = start;
  return words.map((w, i) => {
    const word = slips[i] ?? w.toLowerCase().replace(/[^a-z0-9']/g, "");
    const d = { word, start: +t.toFixed(3), end: +(t + rate * 0.85).toFixed(3) };
    t += rate + (i % pauseEvery === pauseEvery - 1 ? 0.35 : 0);
    return d;
  });
}

test("normalisation and fuzzy matching", () => {
  assert.equal(norm("Creamstack's"), "creamstack");
  assert.equal(norm("decision-makers."), "decisionmakers");
  assert.ok(similar("creamstack", "creamstacks"));
  assert.ok(!similar("post", "pitch"));
});

test("alignment: script text keeps punctuation, timing comes from the voice, slips are tolerated", () => {
  const heard = heardFor(SCRIPT_WORDS, { slips: { [SCRIPT_WORDS.indexOf("Creamstack.")]: "creamsteak" } });
  const { words, coverage, extra } = alignScript(SCRIPT_WORDS, heard);
  assert.equal(words.length, SCRIPT_WORDS.length);
  assert.equal(words[0].text, "Your");
  assert.equal(words[0].start, heard[0].start);
  assert.ok(coverage > 0.97, `coverage ${coverage}`);
  assert.deepEqual(extra, []);
});

test("alignment: missing and extra spoken words are handled; unmatched words are interpolated in order", () => {
  const script = ["Keep", "the", "decision-makers.", "Founders,", "heads", "of", "sales."];
  const heard = [
    { word: "keep", start: 1.0, end: 1.2 }, { word: "the", start: 1.25, end: 1.35 },
    { word: "uh", start: 1.4, end: 1.5 }, // filler, not in script
    { word: "founders", start: 2.0, end: 2.4 }, { word: "heads", start: 2.5, end: 2.7 },
    { word: "of", start: 2.75, end: 2.8 }, { word: "sales", start: 2.85, end: 3.2 },
  ];
  const { words, coverage, extra } = alignScript(script, heard);
  assert.deepEqual(extra, ["uh"]);
  assert.equal(words[2].matched, false);
  assert.ok(words[2].start >= words[1].end && words[2].end <= words[3].start, "interpolated between neighbours");
  assert.ok(Math.abs(coverage - 6 / 7) < 1e-9);
});

test("cues: mobile limits (≤ 2 lines × 32 chars), sentence breaks, no overlaps", () => {
  const { words } = alignScript(SCRIPT_WORDS, heardFor(SCRIPT_WORDS));
  const cues = buildCues(words);
  for (const c of cues) {
    const lines = c.text.split("\n");
    assert.ok(lines.length <= 2 && lines.every((l) => l.length <= 32), JSON.stringify(c));
  }
  for (let i = 1; i < cues.length; i++) assert.ok(cues[i].start >= cues[i - 1].end - 0.001);
  assert.equal(cues.at(-1).text.replace(/\n/g, " "), "Save this for your next prospecting day.");
  assert.equal(cues.length, 12, "one cue per sentence, long sentences split at a clause");
  const r = checkCues(cues, { words, source: "voice-aligned", videoDuration: 40 });
  assert.notEqual(r.result, "fail", r.problems.join("\n"));
  assert.ok(r.stats.max_sync_offset_s <= DEFAULT_RULES.sync_tolerance_s);
});

test("layout splits into two balanced lines", () => {
  assert.equal(layout("It pulls in the people who engaged, with their role"), "It pulls in the people who\nengaged, with their role");
  assert.equal(layout("Not a pitch."), "Not a pitch.");
});

test("SRT round-trip", () => {
  const cues = [{ start: 0.3, end: 1.65, text: "Your competitor already\nfound your next customers." }, { start: 1.7, end: 3.04, text: "They're sitting in the comments." }];
  const back = parseSrt(toSrt(cues));
  assert.deepEqual(back, cues);
});

test("check: script-timed or unknown-source subtitles fail (must sync with the recorded voice)", () => {
  const cues = [{ start: 0, end: 1.5, text: "Save this." }];
  assert.equal(checkCues(cues, { source: "script-timing" }).result, "fail");
  assert.equal(checkCues(cues, { source: "unknown" }).result, "fail");
  assert.equal(checkCues(cues, { source: "voice-aligned" }).result, "pass");
});

test("check: unreadable cues fail (3 lines, long lines, too fast, overlapping, past the end)", () => {
  const bad = [
    { start: 0, end: 1, text: "one\ntwo\nthree" },
    { start: 0.9, end: 2, text: "This line is far too long for a phone screen to show" },
    { start: 2, end: 2.3, text: "Way too many characters for this time" },
    { start: 2.3, end: 9, text: "Ends late" },
  ];
  const r = checkCues(bad, { source: "voice-aligned", videoDuration: 5 });
  assert.equal(r.result, "fail");
  for (const k of ["3 lines", "chars (max 32)", "chars/s", "overlaps", "ends after the video"]) assert.ok(r.problems.some((p) => p.includes(k)), k);
});

test("check: cues out of sync with the voice fail", () => {
  const words = [{ text: "Save", start: 1.0, end: 1.2 }, { text: "this.", start: 1.25, end: 1.5 }];
  assert.equal(checkCues([{ start: 1.6, end: 2.4, text: "Save this." }], { words, source: "voice-aligned" }).result, "fail");
  assert.equal(checkCues([{ start: 1.05, end: 2.0, text: "Save this." }], { words, source: "voice-aligned" }).result, "pass");
});

test("build: writes SRT + ASS + metadata, and refuses a recording that differs from the approved script", () => {
  const dir = makeTemp("icf-sub-");
  try {
    const scriptFile = join(PROJECT_ROOT, "content/2026-11-23-creamstack-post-engagers/06-script.json");
    const good = join(dir, "words.json");
    writeFileSync(good, JSON.stringify({ source: "whisper.cpp", voice_file: "x.wav", voice_sha256: "a".repeat(64), words: heardFor(SCRIPT_WORDS) }));
    const r = build(scriptFile, good, dir);
    for (const f of ["subtitles.srt", "subtitles.ass", "subtitles.json"]) assert.ok(existsSync(join(dir, f)), f);
    assert.equal(readJson(join(dir, "subtitles.json")).source, "voice-aligned");
    assert.notEqual(check(join(dir, "subtitles.srt"), { metaFile: join(dir, "subtitles.json") }).result, "fail");
    assert.ok(r.coverage > 0.97);

    const off = join(dir, "off.json");
    const adlib = "so today I want to talk about something totally different that we never wrote down at all".split(" ");
    writeFileSync(off, JSON.stringify({ source: "whisper.cpp", voice_file: "x.wav", voice_sha256: "a".repeat(64), words: heardFor([...SCRIPT_WORDS.slice(0, 8), ...adlib, ...adlib]) }));
    assert.throws(() => build(scriptFile, off, join(dir, "off")), new RegExp(`minimum ${MIN_COVERAGE * 100}%`));
    assert.equal(readJson(join(dir, "off", "subtitles.json")).status, "blocked");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("whisper.cpp JSON parsing drops blanks and non-speech tags", () => {
  const words = parseWhisperJson({ transcription: [
    { offsets: { from: 300, to: 620 }, text: " Your" }, { offsets: { from: 620, to: 1100 }, text: " competitor" },
    { offsets: { from: 1100, to: 1200 }, text: " [BLANK_AUDIO]" }, { offsets: { from: 1200, to: 1300 }, text: " " },
    { offsets: { from: 1300, to: 1400 }, text: "(music)" },
  ] });
  assert.deepEqual(words, [{ word: "Your", start: 0.3, end: 0.62 }, { word: "competitor", start: 0.62, end: 1.1 }]);
});

test("templates: default is neutral and valid; brand templates need a brand kit", () => {
  const tpl = loadTemplate("default");
  assert.equal(tpl.brand_specific, false);
  assert.equal(tpl.end_card.logo, null);
  // The brand kit now exists (owner supplied it 2026-11-23), so the brand template loads. A brand template whose kit
  // file is missing must still be refused.
  assert.equal(loadTemplate("creamstack").brand_specific, true);
  assert.throws(() => loadTemplate("no-such-brand"), /template not found/);
  const root = makeTemp("icf-tpl-");
  try {
    mkdirSync(join(root, "templates", "video"), { recursive: true });
    mkdirSync(join(root, "shared", "schemas"), { recursive: true });
    copyFileSync(join(PROJECT_ROOT, "templates/video/template.schema.json"), join(root, "templates/video/template.schema.json"));
    copyFileSync(join(PROJECT_ROOT, "shared/schemas/common.schema.json"), join(root, "shared/schemas/common.schema.json"));
    const t = readJson(join(PROJECT_ROOT, "templates/video/creamstack.json"));
    writeFileSync(join(root, "templates/video/brandless.json"), JSON.stringify({ ...t, name: "brandless", brand_kit_source: "products/missing/brand-kit.json" }));
    assert.throws(() => loadTemplate("brandless", root), /brand kit not found/);
  } finally { rmSync(root, { recursive: true, force: true }); }
  assert.throws(() => loadTemplate("../config"), /invalid template name/);
});

const ffmpeg = findBin("ffmpeg");
test("render: voice-synced subtitles are burned in and the original voice file is preserved byte-for-byte", { skip: ffmpeg ? false : "FFmpeg not installed" }, () => {
  const dir = makeTemp("icf-sub-");
  try {
    const vo = join(dir, "voice.wav");
    runOrThrow(ffmpeg, ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=300:duration=6", "-af", "volume=0.05", vo]);
    const voHash = sha(vo);
    const words = [
      { word: "save", start: 0.5, end: 0.8 }, { word: "this", start: 0.85, end: 1.1 }, { word: "for", start: 1.2, end: 1.35 },
      { word: "your", start: 1.4, end: 1.55 }, { word: "next", start: 1.6, end: 1.85 }, { word: "prospecting", start: 1.9, end: 2.5 }, { word: "day", start: 2.55, end: 2.9 },
    ];
    const script = { result: { beats: [{ voiceover: "Save this for your next prospecting day." }] } };
    writeFileSync(join(dir, "script.json"), JSON.stringify(script));
    writeFileSync(join(dir, "words.json"), JSON.stringify({ source: "whisper.cpp", voice_file: relp(vo), voice_sha256: voHash, words }));
    build(join(dir, "script.json"), join(dir, "words.json"), join(dir, "subs"));

    const sb = structuredClone(readJson(join(PROJECT_ROOT, ".claude/skills/reel-builder/evaluations/fixtures/valid-output.json")));
    sb.result.scenes = [{ ...sb.result.scenes[0], asset: null, visual_type: "text_card", duration_s: 5.5, transition_out: "none" }];
    sb.result.total_duration_s = 5.5;
    sb.result.audio = { voiceover: { mode: "owner_recorded", file: relp(vo) }, music: {}, ducking: true };
    writeFileSync(join(dir, "storyboard.json"), JSON.stringify(sb));
    const r = render(join(dir, "storyboard.json"), { subtitlesFile: join(dir, "subs", "subtitles.ass"), fast: true });
    assert.equal(r.kind, "reel");
    assert.deepEqual(r.subtitles, { source: "voice-aligned", file: relp(join(dir, "subs", "subtitles.ass")) });
    assert.equal(r.voiceover.sha256, voHash);
    assert.equal(sha(vo), voHash, "original voice file must be unchanged");
    assert.equal(r.output_sha256, sha(join(PROJECT_ROOT, r.output)));

    // Subtitles built from a different recording are refused.
    writeFileSync(join(dir, "words2.json"), JSON.stringify({ source: "whisper.cpp", voice_file: "other.wav", voice_sha256: "b".repeat(64), words }));
    build(join(dir, "script.json"), join(dir, "words2.json"), join(dir, "subs2"));
    assert.throws(() => render(join(dir, "storyboard.json"), { subtitlesFile: join(dir, "subs2", "subtitles.ass"), fast: true }), /different voice recording/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---- Added after installing whisper.cpp (2026-11-23) ----
import { retime } from "../tools/retime.mjs";
import { loudnormTwoPass } from "../tools/render.mjs";
import { findWhisper, transcribe } from "../tools/subtitles.mjs";
import { scriptToBeatWords } from "../tools/lib/align.mjs";

test("alignment: hyphenated script words match two recognised words", () => {
  const r = alignScript(["Keep", "the", "decision-makers."], [
    { word: "keep", start: 0, end: 0.2 }, { word: "the", start: 0.2, end: 0.3 }, { word: "decision", start: 0.3, end: 0.7 }, { word: "makers", start: 0.7, end: 1.1 },
  ]);
  assert.equal(r.coverage, 1);
  assert.deepEqual(r.extra, []);
  assert.equal(r.words[2].start, 0.3);
  assert.equal(r.words[2].end, 1.1);
});

test("independent sync check: cues are compared with speech onsets measured in the recording", { skip: ffmpeg ? false : "FFmpeg not installed" }, () => {
  const dir = makeTemp("icf-sub-");
  try {
    // Three "phrases" (tone bursts) starting at 0.5 s, 2.0 s and 3.5 s, silence in between.
    const vo = join(dir, "bursts.wav");
    runOrThrow(ffmpeg, ["-v", "error", "-f", "lavfi", "-i",
      "aevalsrc='0.3*sin(2*PI*300*t)*(between(t,0.5,1.5)+between(t,2.0,3.0)+between(t,3.5,4.5))':s=48000:d=5", vo]);
    const words = [{ text: "One.", start: 0.5, end: 1.5 }, { text: "Two.", start: 2.0, end: 3.0 }, { text: "Three.", start: 3.5, end: 4.5 }];
    const write = (cues, name) => {
      writeFileSync(join(dir, `${name}.srt`), toSrt(cues));
      writeFileSync(join(dir, `${name}.json`), JSON.stringify({ source: "voice-aligned", voice_file: relp(vo), words }));
      return check(join(dir, `${name}.srt`), { metaFile: join(dir, `${name}.json`) });
    };
    const good = write([{ start: 0.5, end: 1.6, text: "One." }, { start: 2.0, end: 3.1, text: "Two." }, { start: 3.5, end: 4.6, text: "Three." }], "good");
    assert.notEqual(good.result, "fail", good.problems.join("\n"));
    assert.equal(good.stats.onset_cues_checked, 3);
    assert.ok(good.stats.max_onset_offset_s <= 0.2, `offset ${good.stats.max_onset_offset_s}`);
    const early = write([{ start: 0.5, end: 1.6, text: "One." }, { start: 1.6, end: 3.1, text: "Two." }, { start: 3.5, end: 4.6, text: "Three." }], "early");
    assert.equal(early.result, "fail");
    assert.ok(early.problems.some((p) => p.includes("before the speaker starts")), early.problems.join("\n"));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("retime: scenes follow the spoken beats; multi-scene beats keep their proportions", () => {
  // Independent fixture: run-001 storyboard before the AI-voice re-timing (commit 22a054f).
  const sb = structuredClone(readJson(join(PROJECT_ROOT, "tests/fixtures/run-001/storyboard.original.json")));
  const W = scriptToBeatWords(SCRIPT);
  // Simulated voice: 0.4 s per word, 0.5 s pause between beats.
  let t = 0.2, last = W[0].beat;
  const words = W.map((w) => { if (w.beat !== last) { t += 0.5; last = w.beat; } const o = { ...w, start: t, end: t + 0.35, matched: true }; t += 0.4; return o; });
  const r = retime(sb, { source: "voice-aligned", words });
  const firstOf = (b) => words.find((w) => w.beat === b).start;
  let clock = 0;
  for (const s of r.storyboard.result.scenes) {
    const beatScenes = r.storyboard.result.scenes.filter((x) => x.beat_ref === s.beat_ref);
    if (beatScenes[0] === s && s.beat_ref > 1) assert.ok(Math.abs(clock - firstOf(s.beat_ref)) < 0.02, `beat ${s.beat_ref} starts at ${clock}`);
    clock += s.duration_s;
  }
  assert.ok(Math.abs(r.total - (words.at(-1).end + 0.8)) < 0.02);
  const s3 = r.storyboard.result.scenes.find((s) => s.n === 3), s4 = r.storyboard.result.scenes.find((s) => s.n === 4);
  assert.ok(Math.abs(s3.duration_s - s4.duration_s) <= 0.01, "equal original durations stay equal");
  assert.throws(() => retime(sb, { source: "script-timing", words }), /not voice-aligned/);
});

test("two-pass loudness: measured values are applied as a linear gain", { skip: ffmpeg ? false : "FFmpeg not installed" }, () => {
  const dir = makeTemp("icf-sub-");
  try {
    const vo = join(dir, "v.wav");
    runOrThrow(ffmpeg, ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=220:duration=3", "-af", "volume=0.1", vo]);
    const f = loudnormTwoPass(ffmpeg, vo);
    assert.match(f, /measured_I=-?[\d.]+:.*linear=true/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

const whisperReady = findWhisper().bin && findWhisper().model && ffmpeg;
test("whisper.cpp: real transcription of synthetic speech gives word timings; the original file is untouched", { skip: whisperReady ? false : "whisper.cpp or model not installed" }, () => {
  const dir = makeTemp("icf-whisper-");
  try {
    // A short spoken phrase from the Windows speech synthesizer (offline). Skipped elsewhere.
    const vo = join(dir, "phrase.wav");
    const ps = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SetOutputToWaveFile('${vo}'); $s.Speak('Save this for your next prospecting day.'); $s.Dispose()`], { encoding: "utf8" });
    if (ps.status !== 0 || !existsSync(vo)) return; // no speech synthesizer available: nothing to test with
    const before = sha(vo);
    const out = transcribe(vo, join(dir, "words.json"));
    assert.equal(sha(vo), before);
    const heard = out.words.map((w) => norm(w.word)).join(" ");
    assert.match(heard, /save this for your next prospecting day/);
    assert.ok(out.words.every((w, i) => w.end >= w.start && (i === 0 || w.start >= out.words[i - 1].start - 0.01)));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("sync check matches each cue to its own first word, not an earlier occurrence of a common word", () => {
  const w = (text, start) => ({ text, start, end: start + 0.2 });
  const words = [w("Start", 8.3), w("with", 8.6), w("the", 8.9), w("role,", 9.1), w("the", 10.55), w("seniority,", 10.8)];
  const cues = [{ start: 8.3, end: 10.5, text: "Start with the\nrole," }, { start: 10.55, end: 11.5, text: "the seniority," }];
  const r = checkCues(cues, { words });
  assert.equal(r.stats.max_sync_offset_s, 0, "cue 2 is matched to the 'the' at 10.55 s, not 8.9 s");
  const late = [{ start: 8.3, end: 10.5, text: "Start with the\nrole," }, { start: 11.3, end: 12, text: "the seniority," }];
  assert.match(checkCues(late, { words }).problems.join(" "), /cue start up to 0\.750 s/);
});
