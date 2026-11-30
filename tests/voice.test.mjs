// AI voice (edge-tts) integration. Offline logic always runs; live generation needs the project venv + internet
// and is skipped (not failed) without them. Test audio lives in .tmp/ and is never Creamstack content.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, writeFileSync, readFileSync, rmSync, mkdirSync, copyFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, relative, sep } from "node:path";
import { spawnSync } from "node:child_process";
import { makeTemp } from "./helpers.mjs";
import { PROJECT_ROOT, readJson } from "../tools/lib/schemas.mjs";
import { findBin, runOrThrow } from "../tools/lib/ffmpeg.mjs";
import { alignScript, norm, voiceManifestToBeatWords } from "../tools/lib/align.mjs";
import { retimeFromVoiceManifest } from "../tools/retime.mjs";
import { build as buildSubs, check as checkSubs } from "../tools/subtitles.mjs";
import { useVoice } from "../tools/assets.mjs";
import { checkAssets } from "../tools/lib/assets.mjs";

const PY = join(PROJECT_ROOT, ".tools", "pyenv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
const venv = existsSync(PY);
const ffmpeg = findBin("ffmpeg");
const relp = (p) => relative(PROJECT_ROOT, p).split(sep).join("/");
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const py = (...args) => spawnSync(PY, [join(PROJECT_ROOT, "tools", "ai_voice.py"), ...args], { encoding: "utf8", env: { ...process.env, PYTHONIOENCODING: "utf-8" } });

const EN = "Your competitor already found your next customers.";
const TA = "உங்கள் போட்டியாளரின் கமெண்ட்களில் உங்கள் அடுத்த வாடிக்கையாளர்கள் இருக்கிறார்கள்.";
const MIX_EN = "Paste the post link into Creamstack.";
const MIX_TA = "பிறகு முடிவெடுப்பவர்களை மட்டும் தேர்ந்தெடுங்கள்.";

function testRun(dir, { enText = EN } = {}) {
  const sb = readJson(join(PROJECT_ROOT, ".claude/skills/reel-builder/evaluations/fixtures/valid-output.json"));
  const s0 = sb.result.scenes[0];
  sb.result.scenes = [
    { ...s0, n: 1, beat_ref: 1, duration_s: 3, visual_type: "screen_recording", asset: null, transition_out: "cut", voiceover: EN },
    { ...s0, n: 2, beat_ref: 2, duration_s: 3, visual_type: "screen_recording", asset: null, transition_out: "slide_left", voiceover: TA },
    { ...s0, n: 3, beat_ref: 3, duration_s: 3, visual_type: "text_card", asset: null, transition_out: "none", voiceover: `${MIX_EN} ${MIX_TA}` },
  ];
  sb.result.total_duration_s = 9;
  sb.result.audio = { voiceover: { mode: "tts" }, music: {}, ducking: true };
  sb.result.shots_to_film = [];
  writeFileSync(join(dir, "storyboard.json"), JSON.stringify(sb, null, 2));
  writeFileSync(join(dir, "voice-script.txt"), `# TEST ONLY\n[scene 1]\nEN: ${enText}\n\n[scene 2]\nTA: ${TA}\n\n[scene 3]\nEN: ${MIX_EN}\nTA: ${MIX_TA}\n`, "utf8");
}

// ---------------------------------------------------------------- offline
test("Tamil words survive normalisation; compound brand words heard split are merged", () => {
  assert.equal(norm("போட்டியாளரின்"), "போட்டியாளரின்");
  const r = alignScript(["into", "Creamstack."], [{ word: "into", start: 0, end: 0.2 }, { word: "Cream", start: 0.2, end: 0.5 }, { word: "Stack.", start: 0.5, end: 0.9 }]);
  assert.equal(r.coverage, 1);
  assert.deepEqual(r.extra, []);
  assert.deepEqual([r.words[1].start, r.words[1].end], [0.2, 0.9]);
});

test("scene-level re-timing follows where each scene's audio starts; speech is never squeezed", () => {
  const sb = readJson(join(PROJECT_ROOT, ".claude/skills/reel-builder/evaluations/fixtures/valid-output.json"));
  const s0 = sb.result.scenes[0];
  sb.result.scenes = [1, 2, 3].map((n) => ({ ...s0, n, beat_ref: n, duration_s: 2, transition_out: "cut", voiceover: "x" }));
  const vm = { voice_source: "ai_tts", duration: 12.4, scenes: [{ n: 1, start: 0.25 }, { n: 2, start: 4.1 }, { n: 3, start: 8.0 }] };
  const r = retimeFromVoiceManifest(sb, vm);
  assert.deepEqual(r.plan.map((p) => p.after), [4.1, 3.9, 4.4]);
  assert.equal(r.total, 12.4);
  assert.throws(() => retimeFromVoiceManifest(sb, { ...vm, scenes: vm.scenes.slice(0, 2) }), /no AI voice: 3/);
  assert.throws(() => retimeFromVoiceManifest(sb, { ...vm, voice_source: "x" }), /not an AI-voice manifest/);
});

test("subtitles from an AI-voice manifest keep EN and TA display text, one scene per beat", () => {
  const vm = { voice_source: "ai_tts", scenes: [{ n: 1, segments: [{ lang: "EN", text: MIX_EN }, { lang: "TA", text: MIX_TA }] }] };
  const ws = voiceManifestToBeatWords(vm);
  assert.equal(ws.at(-1).text, "தேர்ந்தெடுங்கள்.");
  assert.ok(ws.every((w) => w.beat === 1));
  assert.deepEqual([...new Set(ws.map((w) => w.lang))], ["EN", "TA"]);
});

test("per-Reel voice choice: AI and recorded both selectable; stale AI audio is caught", { skip: ffmpeg ? false : "FFmpeg not installed" }, () => {
  const dir = makeTemp("icf-voice-");
  try {
    testRun(dir);
    mkdirSync(join(dir, "assets", "voice-ai"), { recursive: true });
    const wav = join(dir, "assets", "voice-ai.wav"), rec = join(dir, "assets", "voice.m4a");
    runOrThrow(ffmpeg, ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=200:duration=3", "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", wav]);
    runOrThrow(ffmpeg, ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=300:duration=3", rec]);
    const vm = { voice_source: "ai_tts", notice: "AI-generated voice", file: relp(wav), sha256: sha(wav), duration: 3, scenes: [{ n: 1, start: 0.25, segments: [{ voice: "en-IN-PrabhatNeural" }] }] };
    writeFileSync(join(dir, "assets", "voice-ai", "manifest.json"), JSON.stringify(vm));
    assert.equal(useVoice(dir, "ai").source, "ai_tts");
    assert.equal(readJson(join(dir, "storyboard.json")).result.audio.voiceover.mode, "tts");
    let r = checkAssets(dir, readJson(join(dir, "storyboard.json")));
    assert.equal(r.voiceover.status, "ok", r.voiceover.detail);
    assert.match(r.voiceover.detail, /AI voice.*en-IN-PrabhatNeural/);
    writeFileSync(wav, Buffer.concat([readFileSync(wav), Buffer.alloc(4)])); // audio changed after build
    r = checkAssets(dir, readJson(join(dir, "storyboard.json")));
    assert.match(r.voiceover.detail, /does not match its manifest/);
    assert.equal(useVoice(dir, "recorded", relp(rec)).source, "owner_recorded");
    assert.equal(readJson(join(dir, "storyboard.json")).result.audio.voiceover.mode, "owner_recorded");
    assert.ok(existsSync(wav), "switching never deletes the AI voice");
    assert.throws(() => useVoice(dir, "recorded"), /--file/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("ai_voice.py: bad labels are rejected; prepare never overwrites; unapproved English is refused", { skip: venv ? false : "project venv not installed" }, () => {
  const dir = makeTemp("icf-voice-");
  try {
    testRun(dir);
    let r = py("prepare", relp(dir));
    assert.equal(r.status, 2);
    assert.match(r.stderr, /already exists/);
    writeFileSync(join(dir, "voice-script.txt"), "[scene 1]\nFR: Bonjour\n", "utf8");
    r = py("build", relp(dir));
    assert.equal(r.status, 2);
    assert.match(r.stderr, /expected '\[scene N\]' or 'EN: text'/);
    testRun(dir, { enText: "Your competitor found customers you will never get." });
    r = py("build", relp(dir));
    assert.equal(r.status, 2);
    assert.match(r.stderr, /scene 1: EN text differs from the approved storyboard/);
    writeFileSync(join(dir, "approval.md"), "decision: approved\n");
    testRun(dir);
    r = py("build", relp(dir));
    assert.match(r.stderr, /approved final video/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------- live (network)
const online = venv && spawnSync(PY, ["-c", "import asyncio,edge_tts;asyncio.run(edge_tts.list_voices())"], { encoding: "utf8", timeout: 30000 }).status === 0;

test("live: EN, TA and mixed voices generate, convert to 48 kHz mono WAV, sync, re-time and render", { skip: online ? false : "edge-tts not reachable (offline or venv missing)", timeout: 300000 }, () => {
  const dir = makeTemp("icf-voice-");
  try {
    testRun(dir);
    let r = py("build", relp(dir));
    assert.equal(r.status, 0, r.stderr);
    const m = readJson(join(dir, "assets", "voice-ai", "manifest.json"));
    // Voice selection from labels.
    const seg = (n, k) => m.scenes.find((s) => s.n === n).segments[k];
    const vcfg = readJson(join(PROJECT_ROOT, "config", "voice.json")).languages; // EN/TA voices come from the config
    assert.equal(seg(1, 0).voice, vcfg.EN.voice);
    assert.equal(seg(2, 0).voice, vcfg.TA.voice);
    assert.deepEqual(m.scenes.find((s) => s.n === 3).segments.map((s) => s.voice), [vcfg.EN.voice, vcfg.TA.voice]);
    // Format and duration.
    assert.deepEqual(m.format, { sample_rate: 48000, channels: 1, codec: "pcm_s16le" });
    const probe = JSON.parse(runOrThrow(findBin("ffprobe"), ["-v", "error", "-show_streams", "-of", "json", join(PROJECT_ROOT, m.file)]).stdout).streams[0];
    assert.equal(probe.codec_name, "pcm_s16le"); assert.equal(Number(probe.sample_rate), 48000); assert.equal(probe.channels, 1);
    assert.ok(m.duration > 8 && m.duration < 40, `duration ${m.duration}`);
    assert.ok(m.scenes.every((s) => s.segments.every((g) => g.duration > 0.5)));
    // Cache: a second build regenerates nothing; one forced scene regenerates only that scene.
    r = py("build", relp(dir));
    assert.match(r.stdout, /generated 0, reused 4/);
    r = py("build", relp(dir), "--scene", "2", "--force");
    assert.match(r.stdout, /generated 1, reused 3/);
    // Validation.
    r = py("check", relp(dir));
    assert.notEqual(r.status, 1, r.stdout);
    // Subtitles from the generated audio, independent onset check, re-timing and a preview render.
    const vm = join(dir, "assets", "voice-ai", "manifest.json");
    buildSubs(vm, join(dir, "assets", "voice-ai", "words.json"), join(dir, "subtitles"));
    const sc = checkSubs(join(dir, "subtitles", "subtitles.srt"), { metaFile: join(dir, "subtitles", "subtitles.json") });
    assert.notEqual(sc.result, "fail", sc.problems.join("\n"));
    assert.ok(sc.stats.onset_cues_checked >= 3 && sc.stats.max_onset_offset_s <= 0.2, JSON.stringify(sc.stats));
    const rt = retimeFromVoiceManifest(readJson(join(dir, "storyboard.json")), readJson(vm));
    assert.ok(Math.abs(rt.total - readJson(vm).duration) < 0.05);
    // English pronunciation spot-check with whisper (if installed).
    const whisper = join(PROJECT_ROOT, ".tools", "whisper", "models", "ggml-base.en.bin");
    if (existsSync(whisper)) {
      const out = join(dir, "w.json");
      const t = spawnSync(process.execPath, [join(PROJECT_ROOT, "tools/subtitles.mjs"), "transcribe", join(PROJECT_ROOT, seg(3, 0).wav), "--out", out], { encoding: "utf8" });
      assert.equal(t.status, 0, t.stderr);
      const heard = readJson(out).words.map((w) => norm(w.word)).join("");
      assert.match(heard, /pastethepostlinkintocreamstack/);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
