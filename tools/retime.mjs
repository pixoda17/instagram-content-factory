#!/usr/bin/env node
// Fit storyboard scene durations to the recorded voice, so each scene is on screen while its line is spoken.
//   node tools/retime.mjs <storyboard.json> --subtitles-meta <subtitles/subtitles.json> [--write] [--out <file>]
//   node tools/retime.mjs <storyboard.json> --voice-manifest <assets/voice-ai/manifest.json> [--write]   (AI voice: per scene)
//
// Beat k starts when its first word is spoken (beat 1 starts at 0) and ends when beat k+1 starts; the last beat
// ends 0.8 s after the last word. A beat's scenes share its time in their original proportions.
// Without --write/--out it only prints the plan. The voice recording is not touched.
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { PROJECT_ROOT, readJson, createAjv, validateData } from "./lib/schemas.mjs";

export const TAIL_S = 0.8;

export function retime(storyboard, meta, config = readJson(resolve(PROJECT_ROOT, "config/factory.config.json"))) {
  if (meta.source !== "voice-aligned") throw new Error("subtitles metadata is not voice-aligned; build it with tools/subtitles.mjs build");
  const words = meta.words ?? [];
  if (!words.length || words.some((w) => w.beat == null)) throw new Error("subtitles metadata has no beat numbers; rebuild it with the current tools/subtitles.mjs");
  const sb = structuredClone(storyboard);
  const scenes = sb.result.scenes;
  const beats = [...new Set(scenes.map((s) => s.beat_ref))].sort((a, b) => a - b);
  const firstWord = new Map();
  for (const w of words) if (!firstWord.has(w.beat)) firstWord.set(w.beat, w.start);
  const missing = beats.filter((b) => !firstWord.has(b));
  if (missing.length) throw new Error(`no spoken words found for beat(s) ${missing.join(", ")}`);
  const lastEnd = Math.max(...words.map((w) => w.end));
  const plan = [];
  beats.forEach((b, i) => {
    const start = i === 0 ? 0 : firstWord.get(b);
    const end = i < beats.length - 1 ? firstWord.get(beats[i + 1]) : lastEnd + TAIL_S;
    const dur = end - start;
    if (dur <= 0.3) throw new Error(`beat ${b} would last only ${dur.toFixed(2)} s; check the recording order`);
    const group = scenes.filter((s) => s.beat_ref === b);
    const orig = group.reduce((a, s) => a + s.duration_s, 0);
    let used = 0;
    group.forEach((s, k) => {
      const before = s.duration_s;
      s.duration_s = k === group.length - 1 ? Math.round((dur - used) * 100) / 100 : Math.round(((dur * before) / orig) * 100) / 100;
      used += s.duration_s;
      plan.push({ scene: s.n, beat: b, before, after: s.duration_s });
    });
  });
  sb.result.total_duration_s = Math.round(scenes.reduce((a, s) => a + s.duration_s, 0) * 100) / 100;
  const { min_duration_s, max_duration_s } = config.video;
  if (sb.result.total_duration_s < min_duration_s || sb.result.total_duration_s > max_duration_s)
    throw new Error(`re-timed length ${sb.result.total_duration_s} s is outside ${min_duration_s}–${max_duration_s} s`);
  const v = validateData(createAjv(), PROJECT_ROOT, "reel-builder", sb);
  if (!v.valid) throw new Error(`re-timed storyboard is invalid: ${v.errors.join("; ")}`);
  return { storyboard: sb, plan, total: sb.result.total_duration_s, before: storyboard.result.total_duration_s };
}

/**
 * Scene-level re-timing from an AI-voice manifest (tools/ai_voice.py), which records exactly where each scene's
 * audio starts in the merged voice file. Scene k runs from its audio start to the next scene's audio start
 * (scene 1 from 0; the last scene to the end of the voice file). Speech is never sped up or cut to fit.
 */
export function retimeFromVoiceManifest(storyboard, vm, config = readJson(resolve(PROJECT_ROOT, "config/factory.config.json"))) {
  if (vm.voice_source !== "ai_tts") throw new Error("not an AI-voice manifest");
  const sb = structuredClone(storyboard);
  const scenes = sb.result.scenes;
  const starts = new Map(vm.scenes.map((s) => [s.n, s.start]));
  const voiced = scenes.filter((s) => starts.has(s.n));
  const unvoiced = scenes.filter((s) => !starts.has(s.n) && s.voiceover);
  if (unvoiced.length) throw new Error(`scenes with a voiceover line but no AI voice: ${unvoiced.map((s) => s.n).join(", ")}`);
  if (voiced.length !== scenes.length) throw new Error("every scene needs voice audio for scene-level re-timing (use the beat-level mode otherwise)");
  const plan = [];
  scenes.forEach((s, i) => {
    const start = i === 0 ? 0 : starts.get(s.n);
    const end = i < scenes.length - 1 ? starts.get(scenes[i + 1].n) : vm.duration;
    const before = s.duration_s;
    s.duration_s = Math.round((end - start) * 100) / 100;
    if (s.duration_s <= 0.3) throw new Error(`scene ${s.n} would last ${s.duration_s} s; check the scene order`);
    plan.push({ scene: s.n, beat: s.beat_ref, before, after: s.duration_s });
  });
  sb.result.total_duration_s = Math.round(scenes.reduce((a, s) => a + s.duration_s, 0) * 100) / 100;
  const { min_duration_s, max_duration_s } = config.video;
  if (sb.result.total_duration_s < min_duration_s || sb.result.total_duration_s > max_duration_s)
    throw new Error(`re-timed length ${sb.result.total_duration_s} s is outside ${min_duration_s}–${max_duration_s} s`);
  const v = validateData(createAjv(), PROJECT_ROOT, "reel-builder", sb);
  if (!v.valid) throw new Error(`re-timed storyboard is invalid: ${v.errors.join("; ")}`);
  return { storyboard: sb, plan, total: sb.result.total_duration_s, before: storyboard.result.total_duration_s };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const get = (f) => { const i = args.indexOf(f); return i > -1 ? args[i + 1] : null; };
  const file = args.find((a, i) => !a.startsWith("--") && !["--subtitles-meta", "--voice-manifest", "--out"].includes(args[i - 1]));
  try {
    if (!file || !(get("--subtitles-meta") || get("--voice-manifest"))) throw new Error("usage: node tools/retime.mjs <storyboard.json> (--subtitles-meta <subtitles.json> | --voice-manifest <assets/voice-ai/manifest.json>) [--write] [--out <file>]");
    const r = get("--voice-manifest")
      ? retimeFromVoiceManifest(readJson(resolve(file)), readJson(resolve(get("--voice-manifest"))))
      : retime(readJson(resolve(file)), readJson(resolve(get("--subtitles-meta"))));
    for (const p of r.plan) console.log(`  scene ${String(p.scene).padStart(2)} (beat ${p.beat}): ${p.before.toFixed(2)} s → ${p.after.toFixed(2)} s`);
    console.log(`total ${r.before} s → ${r.total} s`);
    const out = get("--out") ?? (args.includes("--write") ? file : null);
    if (out) { writeFileSync(resolve(out), JSON.stringify(r.storyboard, null, 2) + "\n"); console.log(`WROTE ${out}`); }
    else console.log("(plan only; add --write to update the storyboard)");
  } catch (e) {
    console.error(`ERROR: ${e.message}`);
    process.exit(1);
  }
}
