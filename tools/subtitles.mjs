#!/usr/bin/env node
// Subtitles synced to the owner's recorded voice.
//   node tools/subtitles.mjs transcribe <voice-file> --out <words.json>
//   node tools/subtitles.mjs build <06-script.json> --words <words.json> --out-dir <dir> [--template <name>]
//   node tools/subtitles.mjs check <subtitles.srt> [--meta <subtitles.json>] [--video <mp4>] [--template <name>]
//
// transcribe: whisper.cpp word timestamps from a 16 kHz mono COPY of the voice file (the original is only read).
// build:      subtitle TEXT = approved script; TIMING = aligned voice timestamps. Fails if the recording differs
//             from the approved script (coverage below 85%), because unreviewed words must not be published.
// check:      mobile readability + sync rules from the template.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync, readdirSync } from "node:fs";
import { join, resolve, relative, sep, dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { requireBin, runOrThrow, run, findBin } from "./lib/ffmpeg.mjs";
import { PROJECT_ROOT, readJson } from "./lib/schemas.mjs";
import { alignScript, scriptToBeatWords, voiceManifestToBeatWords } from "./lib/align.mjs";
import { buildCues, toSrt, toAss, parseSrt, checkCues, DEFAULT_RULES } from "./lib/subtitles.mjs";
import { loadTemplate } from "./lib/template.mjs";

export const MIN_COVERAGE = 0.85;
const rel = (p) => relative(PROJECT_ROOT, p).split(sep).join("/");
const sha256 = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");

export function findWhisper(root = PROJECT_ROOT) {
  const dir = join(root, ".tools", "whisper", "bin");
  // Prefer whisper-cli: in current releases main.exe is a deprecated stub that only prints a notice and exits.
  const names = process.platform === "win32" ? ["whisper-cli.exe", "main.exe"] : ["whisper-cli", "main"];
  const walk = (d, name) => {
    if (!existsSync(d)) return null;
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) { const r = walk(p, name); if (r) return r; }
      else if (e.name === name) return p;
    }
    return null;
  };
  const bin = names.map((n) => walk(dir, n)).find(Boolean) ?? null;
  const model = join(root, ".tools", "whisper", "models", "ggml-base.en.bin");
  return { bin, model: existsSync(model) ? model : null };
}

/** Parse whisper.cpp JSON output (-oj with -ml 1 -sow: one segment per word, offsets in ms). */
export function parseWhisperJson(json) {
  return (json.transcription ?? [])
    .map((s) => ({ word: String(s.text ?? "").trim(), start: s.offsets.from / 1000, end: s.offsets.to / 1000 }))
    .filter((w) => w.word && !/^\[.*\]$/.test(w.word) && !/^\(.*\)$/.test(w.word));
}

export function transcribe(voiceFile, outFile) {
  const { bin, model } = findWhisper();
  if (!bin || !model) throw new Error("whisper.cpp is not installed. It needs the owner's approval to download (see docs/VIDEO-PRODUCTION.md), then: node tools/setup-tools.mjs whisper && node tools/setup-tools.mjs whisper-model-base.en");
  const ffmpeg = requireBin("ffmpeg");
  const src = resolve(voiceFile);
  const before = sha256(src);
  const work = join(PROJECT_ROOT, ".tmp", `whisper-${Date.now()}`);
  mkdirSync(work, { recursive: true });
  try {
    const wav = join(work, "voice16k.wav");
    runOrThrow(ffmpeg, ["-v", "error", "-y", "-i", src, "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wav]);
    const base = ["-m", model, "-f", wav, "-l", "en", "-ml", "1", "-sow", "-oj", "-of", join(work, "out"), "-np"];
    let r = run(bin, [...base, "--dtw", "base.en"]); // DTW token timestamps are more precise when supported
    if (r.status !== 0) r = run(bin, base);
    if (r.status !== 0) throw new Error(`whisper.cpp failed (exit ${r.status}): ${r.stderr.split(/\r?\n/).filter(Boolean).slice(-5).join(" | ")}`);
    const words = parseWhisperJson(JSON.parse(readFileSync(join(work, "out.json"), "utf8")));
    if (sha256(src) !== before) throw new Error("voice file changed during transcription (it must only be read)");
    const out = { source: "whisper.cpp", model: "ggml-base.en", voice_file: rel(src), voice_sha256: before, created_at: new Date().toISOString(), words };
    writeFileSync(resolve(outFile), JSON.stringify(out, null, 2) + "\n");
    return out;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

export function build(scriptFile, wordsFile, outDir, templateName = "default") {
  const tpl = loadTemplate(templateName);
  const rules = { ...DEFAULT_RULES, ...tpl.subtitles.rules };
  const script = readJson(resolve(scriptFile));
  const heard = readJson(resolve(wordsFile));
  // Text source: the approved script, or (for AI voice) the voice manifest's approved segment text.
  const scriptWords = script.voice_source ? voiceManifestToBeatWords(script) : scriptToBeatWords(script);
  const { words, coverage, extra } = alignScript(scriptWords, heard.words);
  const meta = {
    source: "voice-aligned",
    script: rel(resolve(scriptFile)), words_file: rel(resolve(wordsFile)),
    voice_file: heard.voice_file, voice_sha256: heard.voice_sha256, timing_source: heard.source ?? "unknown",
    coverage: Math.round(coverage * 1000) / 1000, extra_words_heard: extra, template: tpl.name, rules,
    created_at: new Date().toISOString(), words,
  };
  const dir = resolve(outDir);
  mkdirSync(dir, { recursive: true });
  if (coverage < MIN_COVERAGE) {
    writeFileSync(join(dir, "subtitles.json"), JSON.stringify({ ...meta, status: "blocked" }, null, 2) + "\n");
    throw new Error(`The recording matches only ${(coverage * 100).toFixed(0)}% of the approved script (minimum ${MIN_COVERAGE * 100}%). ` +
      `Re-record, or update and re-approve the script (claims-guard must re-check it). Extra words heard: ${extra.slice(0, 12).join(" ") || "none"}`);
  }
  const cues = buildCues(words, rules);
  writeFileSync(join(dir, "subtitles.srt"), toSrt(cues));
  writeFileSync(join(dir, "subtitles.ass"), toAss(cues, tpl.subtitles.style, { words }));
  writeFileSync(join(dir, "subtitles.json"), JSON.stringify({ ...meta, status: "ok", cues: cues.length }, null, 2) + "\n");
  return { cues, coverage, extra, meta };
}

export function check(srtFile, { metaFile = null, video = null, templateName = "default" } = {}) {
  const tpl = loadTemplate(templateName);
  const rules = { ...DEFAULT_RULES, ...tpl.subtitles.rules };
  const cues = parseSrt(readFileSync(resolve(srtFile), "utf8"));
  const meta = metaFile && existsSync(resolve(metaFile)) ? readJson(resolve(metaFile)) : null;
  let videoDuration = null;
  if (video) {
    const ffprobe = requireBin("ffprobe");
    videoDuration = Number(runOrThrow(ffprobe, ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", resolve(video)]).stdout.trim());
  }
  const r = checkCues(cues, { rules, videoDuration, words: meta?.words ?? null, source: meta?.source ?? "unknown" });
  // Independent sync check: compare cue starts with speech onsets measured in the voice recording itself.
  const voice = meta?.voice_file ? resolve(PROJECT_ROOT, meta.voice_file) : null;
  if (voice && existsSync(voice)) {
    const { onsets, silences } = speechActivity(voice);
    let maxOffset = 0, checked = 0, maxEarly = 0;
    cues.forEach((c) => {
      // Early: the cue appears while the speaker is still silent.
      const inSilence = silences.find((s) => c.start >= s.start && c.start < s.end);
      if (inSilence) maxEarly = Math.max(maxEarly, inSilence.end - c.start);
      // Offset: distance to the nearest measured speech onset, for cues that have one nearby.
      const nearest = onsets.reduce((b, t) => (Math.abs(t - c.start) < Math.abs(b - c.start) ? t : b), Infinity);
      if (Number.isFinite(nearest) && Math.abs(nearest - c.start) <= ONSET_WINDOW_S) {
        maxOffset = Math.max(maxOffset, Math.abs(nearest - c.start));
        checked++;
      }
    });
    r.stats.onset_cues_checked = checked;
    r.stats.max_onset_offset_s = checked ? Math.round(maxOffset * 1000) / 1000 : null;
    r.stats.max_early_s = Math.round(maxEarly * 1000) / 1000;
    const fail = (m) => { r.problems.push(`fail: ${m}`); r.result = "fail"; };
    const warn = (m) => { r.problems.push(`warn: ${m}`); if (r.result === "pass") r.result = "warn"; };
    if (maxEarly > ONSET_FAIL_S) fail(`a cue appears ${maxEarly.toFixed(2)} s before the speaker starts (measured in the recording)`);
    if (checked && maxOffset > ONSET_FAIL_S) fail(`a cue starts ${maxOffset.toFixed(2)} s from the measured speech onset (max ${ONSET_FAIL_S})`);
    else if (checked && maxOffset > ONSET_WARN_S) warn(`a cue starts ${maxOffset.toFixed(2)} s from the measured speech onset`);
    if (!checked) warn("no measured speech onsets near any cue; independent sync could not be confirmed");
  } else if (meta?.voice_file) {
    r.problems.push("warn: voice recording not found; independent onset check skipped");
    if (r.result === "pass") r.result = "warn";
  }
  return r;
}

const ONSET_WARN_S = 0.2, ONSET_FAIL_S = 0.35, ONSET_WINDOW_S = 0.6;

/** Silences and speech onsets (s) measured with FFmpeg silencedetect on the voice file (independent of whisper). */
export function speechActivity(voiceFile) {
  const ffmpeg = requireBin("ffmpeg");
  const log = run(ffmpeg, ["-hide_banner", "-nostats", "-i", voiceFile, "-af", "silencedetect=n=-35dB:d=0.15", "-f", "null", "-"]).stderr;
  const starts = [...log.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Math.max(0, Number(m[1])));
  const ends = [...log.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  const silences = starts.map((s, i) => ({ start: s, end: ends[i] ?? Infinity }));
  const onsets = ends.filter(Number.isFinite);
  if (!starts.length || starts[0] > 0.05) onsets.unshift(0); // recording starts with speech
  return { onsets: onsets.sort((a, b) => a - b), silences };
}

/**
 * Independent timing cross-check: align words A (e.g. TTS word boundaries) to words B (e.g. whisper.cpp) and report
 * how far apart the start times of matched words are.
 */
export function compareWords(a, b) {
  const { words, coverage } = alignScript(a.words.map((w) => w.word), b.words);
  const diffs = [];
  words.forEach((w, i) => { if (w.matched) diffs.push(Math.abs(w.start - a.words[i].start)); });
  diffs.sort((x, y) => x - y);
  const pick = (q) => (diffs.length ? diffs[Math.min(diffs.length - 1, Math.floor(q * diffs.length))] : null);
  return { matched: diffs.length, of: a.words.length, coverage, median_s: pick(0.5), p90_s: pick(0.9), max_s: diffs.length ? diffs.at(-1) : null };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [cmd, file, ...rest] = process.argv.slice(2);
  const get = (f) => { const i = rest.indexOf(f); return i > -1 ? rest[i + 1] : null; };
  try {
    if (cmd === "transcribe") {
      if (!file || !get("--out")) throw new Error("usage: transcribe <voice-file> --out <words.json>");
      const r = transcribe(file, get("--out"));
      console.log(`TRANSCRIBED ${r.words.length} words → ${get("--out")} (voice file unchanged, sha256 ${r.voice_sha256.slice(0, 12)}…)`);
    } else if (cmd === "build") {
      if (!file || !get("--words") || !get("--out-dir")) throw new Error("usage: build <06-script.json> --words <words.json> --out-dir <dir>");
      const r = build(file, get("--words"), get("--out-dir"), get("--template") ?? "default");
      console.log(`BUILT ${r.cues.length} cues, script coverage ${(r.coverage * 100).toFixed(1)}% → ${get("--out-dir")}/subtitles.srt|.ass|.json`);
      if (r.extra.length) console.log(`  note: words heard that are not in the script: ${r.extra.join(" ")}`);
    } else if (cmd === "check") {
      if (!file) throw new Error("usage: check <subtitles.srt> [--meta <subtitles.json>] [--video <mp4>]");
      const r = check(file, { metaFile: get("--meta"), video: get("--video"), templateName: get("--template") ?? "default" });
      console.log(`${r.result.toUpperCase()} subtitles (${r.stats.cues} cues${r.stats.max_sync_offset_s !== null ? `, max offset to aligned words ${r.stats.max_sync_offset_s.toFixed(3)} s` : ""}${r.stats.max_onset_offset_s != null ? `, max offset to measured speech onsets ${r.stats.max_onset_offset_s.toFixed(3)} s over ${r.stats.onset_cues_checked} cues, max early ${r.stats.max_early_s.toFixed(3)} s` : ""})`);
      for (const p of r.problems) console.log(`  ${p}`);
      process.exit(r.result === "fail" ? 1 : 0);
    } else if (cmd === "compare") {
      const other = rest.find((x) => !x.startsWith("--"));
      if (!file || !other) throw new Error("usage: compare <wordsA.json> <wordsB.json>");
      const r = compareWords(readJson(resolve(file)), readJson(resolve(other)));
      console.log(`COMPARED ${r.matched}/${r.of} words matched; start-time difference median ${r.median_s?.toFixed(3)} s, 90% ${r.p90_s?.toFixed(3)} s, max ${r.max_s?.toFixed(3)} s`);
    } else throw new Error("usage: node tools/subtitles.mjs <transcribe|build|check|compare> …");
  } catch (e) {
    console.error(`ERROR: ${e.message}`);
    process.exit(1);
  }
}
