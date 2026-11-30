#!/usr/bin/env node
// Sound for motion renders: SFX placed at the engine's own animation events (so hits land on what you see), the
// project's original music bed ducked under the voice, loudness-normalised to the Reels norm.
//   node tools/motion/sfx-mix.mjs <motion-report.json> --voice <wav> [--music <wav>] [--from s] --out <wav>
// Only project-owned audio: synthesised SFX library (templates/sound/sfx) and the original music bed.
import { existsSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { requireBin, runOrThrow, run } from "../lib/ffmpeg.mjs";
import { PROJECT_ROOT, readJson } from "../lib/schemas.mjs";
import { ensureSfxLibrary } from "../sound-design.mjs";
import { loudnormTwoPass } from "../render.mjs";

// event kind -> [library file, gain dB]
export const SFX_MAP = { pop: ["blip", -21], slam: ["impact", -13], swing: ["whoosh", -26], reveal: ["reveal", -17], draw: ["text_tick", -25], tick: ["text_tick", -22], click: ["click", -15], whoosh: ["whoosh", -15] };

/** Keep events readable: drop same-kind hits closer than `gap` s, cap pops per second. */
export function thinEvents(events, gap = 0.09) {
  const out = [];
  for (const e of events) {
    if (!SFX_MAP[e.kind]) continue;
    if (out.some((o) => o.kind === e.kind && Math.abs(o.t - e.t) < gap)) continue;
    if (e.kind === "pop" && out.filter((o) => o.kind === "pop" && e.t - o.t < 1).length >= 4) continue;
    out.push(e);
  }
  return out;
}

export function mix(reportPath, { voice, music = null, from = 0, out, duration = null }) {
  const report = readJson(resolve(reportPath));
  const ffmpeg = requireBin("ffmpeg"), dur = duration ?? report.duration_s; // --duration: mix length when the report covers only some frames
  const lib = ensureSfxLibrary();
  const events = thinEvents(report.events.filter((e) => e.t >= 0 && e.t < dur - 0.05));
  const inputs = ["-ss", String(from), "-t", String(dur), "-i", resolve(voice)];
  const g = [`[0:a]${loudnormTwoPass(ffmpeg, resolve(voice))},aresample=48000,aformat=channel_layouts=mono,apad,atrim=0:${dur}[vo]`];
  let n = 1;
  if (music && !existsSync(resolve(music))) throw new Error(`music file not found: ${music}`); // never mix silently without the bed asked for
  if (music && existsSync(resolve(music))) {
    inputs.push("-ss", String(from), "-t", String(dur), "-i", resolve(music));
    g.push(`[${n}:a]aresample=48000,aformat=channel_layouts=mono,volume=1dB,afade=t=out:st=${(dur - 1.2).toFixed(2)}:d=1.2,apad,atrim=0:${dur}[mus]`, `[vo]asplit=2[vo1][vok]`, `[mus][vok]sidechaincompress=threshold=0.03:ratio=4:attack=20:release=400[duck]`);
    n++;
  } else g.push(`[vo]asplit=2[vo1][vok]`, `anullsrc=r=48000:cl=mono,atrim=0:${dur}[duck]`, `[vok]anullsink`);
  const fx = [];
  for (const e of events) {
    const [file, db] = SFX_MAP[e.kind];
    inputs.push("-i", join(lib, `${file}.wav`));
    g.push(`[${n}:a]aresample=48000,aformat=channel_layouts=mono,volume=${db}dB,adelay=${Math.round(e.t * 1000)}:all=1[f${n}]`);
    fx.push(`[f${n}]`); n++;
  }
  g.push(`[duck]${fx.join("")}amix=inputs=${fx.length + 1}:normalize=0:duration=first[bed]`, `[vo1][bed]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.84:level=false[pre]`);
  mkdirSync(dirname(resolve(out)), { recursive: true });
  const pre = resolve(out).replace(/\.wav$/, "-pre.wav");
  const gf = resolve(out).replace(/\.wav$/, "-graph.txt");
  writeFileSync(gf, g.join(";\n"));
  runOrThrow(ffmpeg, ["-v", "error", "-y", ...inputs, "-/filter_complex", gf, "-map", "[pre]", "-c:a", "pcm_s16le", pre]);
  runOrThrow(ffmpeg, ["-v", "error", "-y", "-i", pre, "-af", `${loudnormTwoPass(ffmpeg, pre)},apad,atrim=0:${dur}`, "-ar", "48000", "-c:a", "pcm_s16le", resolve(out)]);
  // Measure what we made.
  const m = run(ffmpeg, ["-hide_banner", "-i", resolve(out), "-af", "ebur128=peak=true", "-f", "null", "-"]).stderr;
  const I = Number(/I:\s+(-?[\d.]+) LUFS/.exec(m.split("Summary:").pop())?.[1]), TP = Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(m.split("Summary:").pop())?.[1]);
  const plan = { mix: resolve(out), voice: resolve(voice), music: music ? resolve(music) : null, duration_s: dur, events, loudness_lufs: I, true_peak_dbfs: TP,
    checks: { loudness: Math.abs(I + 14) <= 1 ? "pass" : "fail", true_peak: TP <= -1 ? "pass" : "fail" }, sfx_source: "templates/sound/sfx (synthesised in this project)", music_source: "original bed from tools/sound-design.mjs" };
  writeFileSync(resolve(out).replace(/\.wav$/, "-plan.json"), JSON.stringify(plan, null, 2) + "\n");
  return plan;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const a = process.argv.slice(2), get = (f) => { const i = a.indexOf(f); return i > -1 ? a[i + 1] : null; };
  try {
    if (!a[0] || !get("--voice") || !get("--out")) throw new Error("usage: node tools/motion/sfx-mix.mjs <motion-report.json> --voice <wav> [--music <wav>] [--from s] --out <wav>");
    const p = mix(a[0], { voice: get("--voice"), music: get("--music"), from: Number(get("--from") ?? 0), out: get("--out"), duration: get("--duration") ? Number(get("--duration")) : null });
    console.log(`MIXED ${p.events.length} SFX on animation events; ${p.loudness_lufs} LUFS, true peak ${p.true_peak_dbfs} dBFS (${p.checks.loudness}/${p.checks.true_peak})`);
  } catch (e) { console.error(`ERROR: ${e.message}`); process.exit(1); }
}
void PROJECT_ROOT;
