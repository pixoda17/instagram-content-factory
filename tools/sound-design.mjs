#!/usr/bin/env node
// Sound design for a Reel: original SFX + original music bed + mix, timed to the render timeline.
//   node tools/sound-design.mjs build <content/<run>>     plan events, make music bed + SFX track + mix (assets/sound/)
//   node tools/sound-design.mjs qa <content/<run>>        audio QA of the mix (loudness, peaks, balance, jumps, gaps, sync)
//
// Everything is synthesised locally with FFmpeg (no downloads, no third-party audio, no licences needed).
// The voice stays the source of truth: the timeline comes from the re-timed storyboard and the voice-synced words.
// Effects that would land on a spoken word are attenuated so narration stays on top. The original voice file is only read.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { requireBin, runOrThrow, run } from "./lib/ffmpeg.mjs";
import { PROJECT_ROOT, readJson } from "./lib/schemas.mjs";
import { loadManifest } from "./lib/assets.mjs";
import { loudnormTwoPass } from "./render.mjs";

const SR = 48000;
// Music level before ducking. Tuned so narration sits about 12-20 LU above music+SFX while speaking (audible bed,
// voice clearly on top). See the voice_over_bed QA check.
export const MUSIC_GAIN_DB = 1;
const rel = (p) => relative(PROJECT_ROOT, p).split(sep).join("/");
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const r3 = (x) => Math.round(x * 1000) / 1000;

// ------------------------------------------------------------------------------------------------- SFX library
// [expression, duration, extra filters, loud-part seconds (for speech-overlap checks)]
export const SFX = {
  impact: ["0.9*sin(2*PI*(58-26*t)*t)*exp(-5*t)+0.22*(random(0)*2-1)*exp(-28*t)", 1.3, "lowpass=f=900,aecho=0.8:0.5:40:0.2", 0.35],
  bass_hit: ["0.85*sin(2*PI*46*t)*exp(-4.5*t)", 1.0, "lowpass=f=320", 0.4],
  whoosh: ["(random(0)*2-1)*sin(PI*t/0.7)*sin(PI*t/0.7)", 0.7, "bandpass=f=1400:w=1100,highpass=f=300", 0.5],
  click: ["0.6*sin(2*PI*2600*t)*exp(-130*t)+0.25*(random(0)*2-1)*exp(-220*t)", 0.12, "highpass=f=800", 0.06],
  notify: ["0.35*(sin(2*PI*1320*t)*exp(-7*t)*lt(t,0.16)+sin(2*PI*1760*(t-0.13))*exp(-5*(t-0.13))*gte(t,0.13))", 0.9, "aecho=0.7:0.4:60:0.25", 0.3],
  blip: ["0.4*sin(2*PI*(900+4200*t)*t)*exp(-16*t)", 0.28, "highpass=f=400", 0.12],
  riser: ["(0.22*sin(2*PI*(180+260*t)*t)+0.06*(random(0)*2-1))*(t/2.4)*(t/2.4)", 2.4, "lowpass=f=2800", 2.4],
  text_tick: ["0.28*sin(2*PI*3300*t)*exp(-95*t)", 0.09, "", 0.04],
  reveal: ["0.16*(sin(2*PI*523.25*t)+sin(2*PI*659.25*t)+sin(2*PI*783.99*t)+sin(2*PI*1046.5*t))*min(1,t/0.12)*exp(-1.7*t)", 2.0, "aecho=0.8:0.6:70|140:0.3|0.2", 0.6],
  cta_end: ["0.6*sin(2*PI*55*t)*exp(-5*t)+0.12*(sin(2*PI*523.25*t)+sin(2*PI*783.99*t))*exp(-2.2*t)", 1.6, "aecho=0.8:0.5:60:0.2", 0.4],
};

export function ensureSfxLibrary(dir = join(PROJECT_ROOT, "templates", "sound", "sfx")) {
  const ffmpeg = requireBin("ffmpeg");
  mkdirSync(dir, { recursive: true });
  for (const [name, [expr, d, filt]] of Object.entries(SFX)) {
    const out = join(dir, `${name}.wav`);
    if (existsSync(out)) continue;
    runOrThrow(ffmpeg, ["-v", "error", "-y", "-f", "lavfi", "-i", `aevalsrc='${expr}':s=${SR}:d=${d}`, ...(filt ? ["-af", filt] : []), "-ac", "1", "-c:a", "pcm_s16le", out]);
  }
  return dir;
}

// ------------------------------------------------------------------------------------------------- event plan
/** Scene start times exactly as the renderer lays them out (transitions overlap into the next scene's time). */
export function sceneTimeline(storyboard) {
  let t = 0;
  return storyboard.result.scenes.map((s) => { const row = { n: s.n, start: r3(t), end: r3(t + s.duration_s), scene: s }; t += s.duration_s; return row; });
}

/**
 * Plan sound effects from the timeline, the animation specs and the spoken words. Story-led and sparse:
 * the hook impact, one emphasis tick, story transitions, UI moments, the workflow build, the brand reveal and the CTA.
 */
export function planEvents(storyboard, assets, words) {
  const tl = sceneTimeline(storyboard);
  const anim = (n) => assets?.scenes?.find((x) => x.n === n)?.animation ?? null;
  const ev = [];
  const add = (t, sfx, gain_db, anchor) => ev.push({ t: r3(Math.max(0, t)), sfx, gain_db, anchor });
  tl.forEach((row, i) => {
    const a = anim(row.n);
    const prev = i ? tl[i - 1].scene.transition_out : null;
    if (i === 0) add(0, "impact", -5, "hook appears (scene 1 starts)");
    if (i > 0) {
      if (a?.type === "ui_mockup") add(row.start, "bass_hit", -7, `solution reveal (scene ${row.n} starts)`);
      else if (a?.type === "cta" || a?.type === "brand_reveal") add(row.start, "reveal", -9, `brand reveal (scene ${row.n} starts)`);
      else if (a?.type === "kinetic_text") add(row.start, "bass_hit", -9, `story beat line (scene ${row.n} starts)`);
      else if (prev && prev !== "cut" && prev !== "none") add(row.start - 0.25, "whoosh", -13, `${prev} transition into scene ${row.n}`);
    }
    if (!a) return;
    if (a.type === "kinetic_text" && a.emphasis?.length) {
      const w = words.find((x) => x.start >= row.start && x.start < row.end && a.emphasis.some((e) => x.text.toLowerCase().includes(e.toLowerCase())));
      if (w) add(w.start, "text_tick", -12, `emphasis word "${w.text}" appears (spoken at ${w.start.toFixed(2)} s)`);
    }
    if (a.type === "ui_mockup") {
      add(row.start + 0.3, "click", -15, "app window lands");
      if (Number.isInteger(a.highlight_row)) add(row.start + 0.35 + a.highlight_row * 0.22 + 0.15, "notify", -15, `row ${a.highlight_row + 1} highlights`);
    }
    if (a.type === "workflow") {
      add(row.start + 0.05, "riser", -19, "workflow starts building");
      const n = Math.min((a.items ?? []).length, 5);
      for (let k = 0; k < n - 1 && k < 2; k++) add(row.start + 0.1 + k * 0.5 + 0.3, "blip", -16, `step ${k + 1} connects to step ${k + 2}`);
    }
    if (a.type === "cta") {
      const lines = Math.max(1, Math.ceil(String(a.text ?? "").length / 16));
      add(row.start + 0.5 + lines * 0.15, "cta_end", -9, "Save button appears");
    }
  });
  // Keep narration on top: an effect whose loud part overlaps a spoken word is turned down by 6 dB.
  for (const e of ev) {
    const loud = SFX[e.sfx][3];
    const overlap = words.some((w) => w.start < e.t + loud && w.end > e.t);
    if (overlap && e.sfx !== "riser") { e.gain_db -= 6; e.under_speech = true; }
  }
  return ev.sort((a, b) => a.t - b.t);
}

// ------------------------------------------------------------------------------------------------- music bed
/** Original 112 bpm bed (Am-F-C-G): pad from the start, pulse from scene 2, hats + arpeggio from the solution, resolve on the CTA. */
export function musicExpression(total, marks) {
  const BEAT = 60 / 112, BAR = BEAT * 4;
  const chords = [[110, 130.81, 164.81, 220], [87.31, 110, 130.81, 174.61], [130.81, 164.81, 196, 261.63], [98, 123.47, 146.83, 196]];
  const k = `mod(floor(t/${BAR}),4)`;
  const pad = chords.map((c, i) => `eq(${k},${i})*(${c.map((f) => `sin(2*PI*${f}*t)+0.6*sin(2*PI*${(f * 1.004).toFixed(3)}*t)`).join("+")})`).join("+");
  const edge = `min(1,min(mod(t,${BAR})/0.06,(${BAR}-mod(t,${BAR}))/0.06))`;
  const root = `(eq(${k},0)*220+eq(${k},1)*174.61+eq(${k},2)*261.63+eq(${k},3)*196)`;
  const step = `mod(floor(t/${BEAT / 2}),4)`;
  const mult = `(eq(${step},0)+1.5*eq(${step},1)+2*eq(${step},2)+1.5*eq(${step},3))`;
  const intro = `(0.45+0.55*min(1,t/1.6))`;
  const outro = `min(1,max(0,(${total.toFixed(3)}-t)/1.6))`;
  const pulse = `gte(t,${marks.groove})*lt(t,${marks.resolve})*0.5*sin(2*PI*52*mod(t,${BEAT}))*exp(-9*mod(t,${BEAT}))`;
  const hats = `gte(t,${marks.build})*lt(t,${marks.resolve})*0.05*(random(1)*2-1)*exp(-70*mod(t+${BEAT / 2},${BEAT}))`;
  const arp = `gte(t,${marks.build})*lt(t,${marks.resolve})*0.07*sin(2*PI*2*${root}*${mult}*t)*exp(-9*mod(t,${BEAT / 2}))`;
  const swell = `gte(t,${marks.resolve})*(1+0.5*min(1,(t-${marks.resolve})/0.8))`;
  return `(0.035*${edge}*${intro}*(1+${swell})*(${pad})+${pulse}+${hats}+${arp})*${outro}`;
}

// ------------------------------------------------------------------------------------------------- build
export function build(runDir) {
  const ffmpeg = requireBin("ffmpeg");
  const pkg = resolve(runDir);
  const sb = readJson(join(pkg, "storyboard.json"));
  const assets = loadManifest(pkg);
  if (!assets?.voiceover?.file) throw new Error("no voice selected for this Reel (tools/assets.mjs voice <run> ai|recorded)");
  const voice = resolve(PROJECT_ROOT, assets.voiceover.file);
  const subsMeta = join(pkg, "subtitles", "subtitles.json");
  if (!existsSync(subsMeta)) throw new Error("build voice-synced subtitles first (tools/subtitles.mjs build)");
  const meta = readJson(subsMeta);
  const voiceHash = sha(voice);
  if (meta.voice_sha256 && meta.voice_sha256 !== voiceHash) throw new Error("subtitles were built from a different voice file; rebuild them first");
  const words = meta.words ?? [];
  const tl = sceneTimeline(sb);
  const total = tl.at(-1).end;
  const out = join(pkg, "assets", "sound");
  mkdirSync(out, { recursive: true });
  const lib = ensureSfxLibrary();

  // Events + SFX track.
  const events = planEvents(sb, assets, words);
  const sfxInputs = events.flatMap((e) => ["-i", join(lib, `${e.sfx}.wav`)]);
  const parts = events.map((e, i) => `[${i + 1}:a]volume=${e.gain_db}dB,adelay=${Math.round(e.t * 1000)}:all=1[e${i}]`);
  parts.push(`[0:a]${events.map((_, i) => `[e${i}]`).join("")}amix=inputs=${events.length + 1}:normalize=0:duration=first[fx]`);
  writeFileSync(join(out, "sfx-graph.txt"), parts.join(";\n"));
  runOrThrow(ffmpeg, ["-v", "error", "-y", "-f", "lavfi", "-i", `anullsrc=r=${SR}:cl=mono:d=${total.toFixed(3)}`, ...sfxInputs, "-/filter_complex", join(out, "sfx-graph.txt"), "-map", "[fx]", "-t", total.toFixed(3), "-c:a", "pcm_s16le", join(out, "sfx-track.wav")]);

  // Music bed (original). Sections follow the story: groove from scene 2, build from the solution, resolve at the CTA.
  const sceneOf = (type) => tl.find((r) => assets.scenes.find((x) => x.n === r.n)?.animation?.type === type);
  const marks = { groove: tl[1]?.start ?? 0, build: (sceneOf("ui_mockup") ?? tl[Math.floor(tl.length / 2)]).start, resolve: (sceneOf("cta") ?? tl.at(-1)).start };
  writeFileSync(join(out, "music-expr.txt"), musicExpression(total, marks));
  runOrThrow(ffmpeg, ["-v", "error", "-y", "-f", "lavfi", "-i", `aevalsrc='${musicExpression(total, marks)}':s=${SR}:d=${total.toFixed(3)}`,
    "-af", "lowpass=f=5000,aecho=0.8:0.6:90|180:0.18|0.1,loudnorm=I=-20:TP=-3:LRA=11", "-ar", String(SR), "-ac", "1", "-c:a", "pcm_s16le", join(out, "music-bed.wav")]);

  // Mix: voice (two-pass normalised) on top; music ducked under the voice (sidechain); SFX; limiter; final loudness.
  const vo = loudnormTwoPass(ffmpeg, voice);
  const g = [
    `[0:a]${vo},apad,atrim=0:${total.toFixed(3)},asplit=3[vo][vok][vostem]`,
    `[1:a]volume=${MUSIC_GAIN_DB}dB[mus]`, `[mus][vok]sidechaincompress=threshold=0.03:ratio=4:attack=20:release=400:makeup=1[duck]`,
    `[2:a]volume=0dB[fx]`, `[duck][fx]amix=inputs=2:normalize=0:duration=first,asplit=2[bed][bedstem]`,
    `[vo][bed]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.84:level=false[mixpre]`,
  ];
  writeFileSync(join(out, "mix-graph.txt"), g.join(";\n"));
  const pre = join(out, "mix-pre.wav");
  runOrThrow(ffmpeg, ["-v", "error", "-y", "-i", voice, "-i", join(out, "music-bed.wav"), "-i", join(out, "sfx-track.wav"), "-/filter_complex", join(out, "mix-graph.txt"),
    "-map", "[mixpre]", "-ar", String(SR), "-c:a", "pcm_s16le", pre, "-map", "[vostem]", "-c:a", "pcm_s16le", join(out, "stem-voice.wav"), "-map", "[bedstem]", "-c:a", "pcm_s16le", join(out, "stem-bed.wav")]);
  runOrThrow(ffmpeg, ["-v", "error", "-y", "-i", pre, "-af", `${loudnormTwoPass(ffmpeg, pre)},apad,atrim=0:${total.toFixed(3)}`, "-ar", String(SR), "-c:a", "pcm_s16le", join(out, "mix.wav")]);
  if (sha(voice) !== voiceHash) throw new Error("the voice file changed during the mix (it must only be read)");

  const plan = { run: rel(pkg), voice_file: rel(voice), voice_sha256: voiceHash, total_s: total, music: { file: rel(join(out, "music-bed.wav")), source: "original, synthesised in this project with FFmpeg (tools/sound-design.mjs musicExpression)", licence: "owned by the project; no third-party material", bpm: 112, progression: "Am-F-C-G", sections: marks },
    sfx_library: { dir: rel(lib), source: "original, synthesised in this project with FFmpeg (tools/sound-design.mjs SFX)", licence: "owned by the project; no third-party material" },
    events, mix: { file: rel(join(out, "mix.wav")), stems: [rel(join(out, "stem-voice.wav")), rel(join(out, "stem-bed.wav"))], chain: `voice two-pass loudnorm → music ${MUSIC_GAIN_DB >= 0 ? "+" : ""}${MUSIC_GAIN_DB} dB with sidechain ducking (ratio 4, release 400 ms) + SFX → limiter (−1.5 dBFS) → two-pass loudnorm to −14 LUFS` },
    built_at: new Date().toISOString() };
  writeFileSync(join(out, "sound-plan.json"), JSON.stringify(plan, null, 2) + "\n");
  // Make the renderer use this mix for this voice (falls back to its own mix if the voice changes).
  const ap = join(pkg, "assets.json");
  const am = readJson(ap);
  am.sound = { mix: rel(join(out, "mix.wav")), plan: rel(join(out, "sound-plan.json")), voice_sha256: voiceHash, music_licence: "original (project-owned)" };
  writeFileSync(ap, JSON.stringify(am, null, 2) + "\n");
  return plan;
}

// ------------------------------------------------------------------------------------------------- QA
function series(file, key) {
  const ffmpeg = requireBin("ffmpeg");
  const log = run(ffmpeg, ["-hide_banner", "-nostats", "-i", file, "-af", "ebur128", "-f", "null", "-"]).stderr;
  return [...log.matchAll(new RegExp(`t:\\s*([\\d.]+)\\s+TARGET:[^\\n]*?\\b${key}:\\s*(-?[\\d.]+|-inf)`, "g"))].map((m) => ({ t: Number(m[1]), v: m[2] === "-inf" ? -120 : Number(m[2]) }));
}

export function qa(runDir) {
  const ffmpeg = requireBin("ffmpeg");
  const pkg = resolve(runDir);
  const plan = readJson(join(pkg, "assets", "sound", "sound-plan.json"));
  const mix = resolve(PROJECT_ROOT, plan.mix.file);
  const checks = [];
  const add = (check, result, value) => checks.push({ check, result, value });
  // Loudness, true peak, LRA.
  const log = run(ffmpeg, ["-hide_banner", "-nostats", "-i", mix, "-af", "ebur128=peak=true", "-f", "null", "-"]).stderr;
  const s = log.slice(log.lastIndexOf("Summary:"));
  const I = Number(s.match(/I:\s+(-?[\d.]+) LUFS/)?.[1]), TP = Number(s.match(/Peak:\s+(-?[\d.]+) dBFS/)?.[1]), LRA = Number(s.match(/LRA:\s+([\d.]+) LU/)?.[1]);
  add("integrated_loudness", I >= -16 && I <= -12 ? "pass" : I >= -18 && I <= -10 ? "warn" : "fail", `${I} LUFS (target -14)`);
  add("true_peak", TP <= -1 ? "pass" : TP < 0 ? "warn" : "fail", `${TP} dBTP (limit -1)`);
  add("loudness_range", LRA <= 12 ? "pass" : "warn", `${LRA} LU`);
  // Voice clarity: voice vs bed (music+SFX) momentary loudness while speaking.
  const words = readJson(join(pkg, "subtitles", "subtitles.json")).words ?? [];
  const speaking = (t) => words.some((w) => t >= w.start && t <= w.end);
  const vo = series(resolve(PROJECT_ROOT, plan.mix.stems[0]), "M"), bed = series(resolve(PROJECT_ROOT, plan.mix.stems[1]), "M");
  const diffs = vo.filter((p) => speaking(p.t) && p.v > -45).map((p) => p.v - (bed.find((b) => Math.abs(b.t - p.t) < 0.051)?.v ?? -120)).sort((a, b) => a - b);
  const med = diffs[Math.floor(diffs.length / 2)], p10 = diffs[Math.floor(diffs.length * 0.1)];
  add("voice_over_bed", med >= 12 && p10 >= 6 ? "pass" : med >= 8 ? "warn" : "fail", `voice is ${med?.toFixed(1)} LU above music+SFX while speaking (median; 10th percentile ${p10?.toFixed(1)} LU)`);
  add("music_audible", med <= 22 ? "pass" : "warn", med <= 22 ? "music bed audible under the voice" : `music bed may be too quiet (${med?.toFixed(1)} LU under the voice; aim 12-22)`);
  // SFX under speech.
  const under = plan.events.filter((e) => e.under_speech);
  add("sfx_vs_narration", "pass", `${plan.events.length} effects; ${under.length} overlap speech and were attenuated by 6 dB (${under.map((e) => `${e.sfx}@${e.t}s`).join(", ") || "none"})`);
  // Sudden volume changes in the mix (short-term loudness jumps over 0.5 s, outside planned hits).
  const S = series(mix, "S");
  const hits = plan.events.filter((e) => ["impact", "bass_hit", "cta_end", "reveal"].includes(e.sfx)).map((e) => e.t);
  // A hit changes the 3-s short-term reading both when it enters and when it leaves the window, so ±3.5 s is excluded.
  const jumps = S.filter((p, i) => i >= 5 && Math.abs(p.v - S[i - 5].v) > 6 && p.t > 3 && !hits.some((h) => p.t - h > -0.5 && p.t - h < 3.5));
  add("sudden_volume_changes", jumps.length ? "warn" : "pass", jumps.length ? `${jumps.length} jump(s) > 6 LU/0.5 s at ${jumps.slice(0, 5).map((j) => j.t.toFixed(1)).join(", ")} s` : "none outside planned hits");
  // Silence / gaps.
  const sil = [...run(ffmpeg, ["-hide_banner", "-nostats", "-i", mix, "-af", "silencedetect=n=-50dB:d=0.4", "-f", "null", "-"]).stderr.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) => Number(m[1])).filter((t) => t > 0.3 && t < plan.total_s - 0.5);
  add("unwanted_gaps", sil.length ? "fail" : "pass", sil.length ? `silence at ${sil.join(", ")} s` : "no silence over 0.4 s inside the Reel");
  // Sync with visuals: events must sit inside their scene and inside the video.
  const sb = readJson(join(pkg, "storyboard.json"));
  const tl = sceneTimeline(sb);
  const inside = plan.events.every((e) => e.t >= 0 && e.t < plan.total_s);
  add("sync_with_visuals", inside && Math.abs(tl.at(-1).end - plan.total_s) < 0.01 ? "pass" : "fail", `events planned from the same timeline the renderer uses (scene starts + animation entrance times); video ${tl.at(-1).end} s, mix ${plan.total_s} s`);
  const dur = Number(runOrThrow(requireBin("ffprobe"), ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mix]).stdout);
  add("mix_duration", Math.abs(dur - plan.total_s) < 0.06 ? "pass" : "fail", `${dur.toFixed(2)} s`);
  add("voice_unchanged", sha(resolve(PROJECT_ROOT, plan.voice_file)) === plan.voice_sha256 ? "pass" : "fail", plan.voice_file);
  const verdict = checks.some((c) => c.result === "fail") ? "fail" : checks.some((c) => c.result === "warn") ? "pass_with_warnings" : "pass";
  const report = { mix: plan.mix.file, verdict, checks, checked_at: new Date().toISOString() };
  writeFileSync(join(pkg, "assets", "sound", "audio-qa.json"), JSON.stringify(report, null, 2) + "\n");
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [cmd, runDir] = process.argv.slice(2);
  try {
    if (!runDir || !["build", "qa"].includes(cmd)) throw new Error("usage: node tools/sound-design.mjs <build|qa> <content/<run>>");
    if (cmd === "build") {
      const p = build(runDir);
      console.log(`BUILT mix ${p.mix.file} (${p.total_s} s) with ${p.events.length} effects + original music bed`);
      for (const e of p.events) console.log(`  ${e.t.toFixed(2).padStart(6)} s  ${e.sfx.padEnd(9)} ${String(e.gain_db).padStart(4)} dB${e.under_speech ? " (under speech)" : ""}  ${e.anchor}`);
    } else {
      const r = qa(runDir);
      for (const c of r.checks) console.log(`  ${c.result.toUpperCase().padEnd(5)} ${c.check.padEnd(22)} ${c.value}`);
      console.log(`${r.verdict.toUpperCase()} audio QA`);
      process.exit(r.verdict === "fail" ? 1 : 0);
    }
  } catch (e) {
    console.error(`ERROR: ${e.message}`);
    process.exit(2);
  }
}
