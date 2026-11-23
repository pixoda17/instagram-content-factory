#!/usr/bin/env node
// Measure a rendered Reel and score it against shared/rubrics/video-qa-thresholds.md.
//   node tools/probe-video.mjs <video.mp4> [--storyboard <storyboard.json>] [--subtitles <subtitles.srt>] [--out <report.json>]
// Produces only "probe" checks. Visual checks (readability, safe zones, scene and brand consistency) are added
// by the video-qa skill from sampled frames.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync, openSync, readSync, closeSync, statSync } from "node:fs";
import { resolve, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { requireBin, run, runOrThrow } from "./lib/ffmpeg.mjs";
import { PROJECT_ROOT, readJson } from "./lib/schemas.mjs";
import { check as checkSubtitles } from "./subtitles.mjs";

const rel = (p) => relative(PROJECT_ROOT, p).split(sep).join("/");
const num = (s) => { if (!s) return null; const [a, b] = String(s).split("/").map(Number); return b ? a / b : a; };

/** True when the 'moov' atom comes before 'mdat' (fast start, plays before full download). */
function hasFaststart(path) {
  const fd = openSync(path, "r");
  try {
    let pos = 0;
    const size = statSync(path).size;
    const buf = Buffer.alloc(16);
    while (pos < size) {
      readSync(fd, buf, 0, 16, pos);
      let len = buf.readUInt32BE(0);
      const type = buf.toString("ascii", 4, 8);
      if (type === "moov") return true;
      if (type === "mdat") return false;
      if (len === 1) len = Number(buf.readBigUInt64BE(8));
      if (len < 8) return false;
      pos += len;
    }
    return false;
  } finally { closeSync(fd); }
}

export function probe(videoPath, { storyboard = null, subtitles = null, config = readJson(resolve(PROJECT_ROOT, "config/factory.config.json")) } = {}) {
  const ffprobe = requireBin("ffprobe");
  const ffmpeg = requireBin("ffmpeg");
  const info = JSON.parse(runOrThrow(ffprobe, ["-v", "error", "-show_streams", "-show_format", "-of", "json", videoPath]).stdout);
  const v = info.streams.find((s) => s.codec_type === "video");
  const a = info.streams.find((s) => s.codec_type === "audio");
  const duration = Number(info.format.duration);
  const m = {
    width: v?.width ?? null, height: v?.height ?? null,
    fps: num(v?.avg_frame_rate), r_fps: num(v?.r_frame_rate),
    duration_s: Math.round(duration * 100) / 100,
    video_codec: v?.codec_name ?? null, pix_fmt: v?.pix_fmt ?? null, audio_codec: a?.codec_name ?? null,
    container: info.format.format_name, faststart: hasFaststart(videoPath),
  };

  // One analysis pass: black/frozen video, loudness and silence.
  const filters = ["-vf", "blackdetect=d=0.5:pix_th=0.05,freezedetect=n=0.003:d=1"];
  if (a) filters.push("-af", "ebur128=peak=true,silencedetect=n=-45dB:d=1.5");
  const pass = run(ffmpeg, ["-hide_banner", "-nostats", "-i", videoPath, ...filters, "-f", "null", "-"]);
  const log = pass.stderr;
  const black = [...log.matchAll(/black_duration:([\d.]+)/g)].map((x) => Number(x[1]));
  const frozen = [...log.matchAll(/freeze_duration: ([\d.]+)/g)].map((x) => Number(x[1]));
  const silences = [...log.matchAll(/silence_duration: ([\d.]+)/g)].map((x) => Number(x[1]));
  const summary = log.slice(log.lastIndexOf("Summary:"));
  const I = a ? Number(summary.match(/I:\s+(-?[\d.]+|-inf) LUFS/)?.[1] ?? NaN) : null;
  const peak = a ? Number(summary.match(/Peak:\s+(-?[\d.]+|-inf) dBFS/)?.[1] ?? NaN) : null;
  m.loudness_lufs = Number.isFinite(I) ? I : null;
  m.true_peak_dbtp = Number.isFinite(peak) ? peak : null;
  m.longest_black_s = Math.max(0, ...black);
  m.longest_freeze_s = Math.max(0, ...frozen);
  m.longest_silence_s = Math.max(0, ...silences);

  // Decode integrity.
  const integrity = run(ffmpeg, ["-v", "error", "-i", videoPath, "-f", "null", "-"]);
  m.decode_errors = integrity.stderr.split(/\r?\n/).filter(Boolean).length;

  const vcfg = config.video;
  const sb = storyboard?.result;
  const target = sb?.total_duration_s ?? null;
  const voExpected = sb ? sb.audio?.voiceover?.mode !== "none" || Boolean(sb.audio?.music?.file) : null;
  const checks = [];
  const add = (check, result, value) => checks.push({ check, result, value: String(value), method: "probe" });

  const vertical = m.width && m.height && m.height > m.width;
  add("resolution", m.width === vcfg.width && m.height === vcfg.height ? "pass" : vertical && m.width >= 720 ? "warn" : "fail", `${m.width}x${m.height}`);
  add("aspect_ratio", vertical && Math.abs(m.width / m.height - 9 / 16) < 0.01 ? "pass" : "fail", vertical ? `${(m.width / m.height).toFixed(4)} (9:16 = 0.5625)` : "not vertical");
  const cfr = m.fps && m.r_fps && Math.abs(m.fps - m.r_fps) < 0.01;
  add("frame_rate", m.fps >= 24 && m.fps <= 60 ? (cfr ? "pass" : "warn") : "fail", `${m.fps?.toFixed(3)} fps${cfr ? "" : " (variable)"}`);
  let durResult = duration >= vcfg.min_duration_s && duration <= vcfg.max_duration_s ? "pass" : "fail";
  if (durResult === "pass" && target) {
    const dev = Math.abs(duration - target) / target;
    durResult = dev <= 0.1 ? "pass" : dev <= 0.2 ? "warn" : "fail";
  }
  add("duration", durResult, `${m.duration_s} s${target ? ` (target ${target} s)` : ""}`);
  const codecsOk = m.video_codec === vcfg.video_codec && m.pix_fmt === "yuv420p" && (!a || m.audio_codec === vcfg.audio_codec) && /mp4/.test(m.container);
  add("codecs", codecsOk ? (m.faststart ? "pass" : "warn") : "fail", `${m.video_codec}/${m.pix_fmt} + ${m.audio_codec ?? "no audio"}, ${m.faststart ? "faststart" : "no faststart"}`);

  const silent = !a || m.loudness_lufs === null || m.loudness_lufs < -60;
  if (voExpected === null) add("audio_present", a ? "pass" : "warn", a ? (silent ? "audio track present but silent" : "audio present") : "no audio track (no storyboard to compare)");
  else if (voExpected) add("audio_present", a && !silent ? "pass" : "fail", a ? (silent ? "track is silent; voiceover/music expected" : "audio present") : "no audio track; voiceover/music expected");
  else add("audio_present", "pass", "no voiceover/music planned");

  if (silent) add("loudness", voExpected ? "fail" : "not_checked", "no audible audio");
  else {
    const L = m.loudness_lufs;
    let r = L >= -16 && L <= -12 ? "pass" : L >= -18 && L <= -10 ? "warn" : "fail";
    if (r === "pass" && m.true_peak_dbtp !== null && m.true_peak_dbtp > -1) r = "warn";
    add("loudness", r, `${L} LUFS, peak ${m.true_peak_dbtp} dBFS`);
  }
  add("black_frames", m.longest_black_s > 1 ? "fail" : m.longest_black_s >= 0.5 ? "warn" : "pass", `longest ${m.longest_black_s} s`);
  // Screen recordings and title cards are often still on purpose, so frozen video is a warning for visual review.
  add("frozen_frames", m.longest_freeze_s > 1 ? "warn" : "pass", `longest ${m.longest_freeze_s} s (check in visual review if planned)`);
  if (!silent && voExpected) add("silence", m.longest_silence_s > 1.5 ? "warn" : "pass", `longest ${m.longest_silence_s} s`);
  add("export_integrity", m.decode_errors === 0 ? "pass" : "fail", `${m.decode_errors} decode error line(s)`);
  if (subtitles) {
    // Readability + sync with the recorded voice (tools/subtitles.mjs); the burned-in look is checked visually.
    const r = checkSubtitles(subtitles.srt, { metaFile: subtitles.meta, video: videoPath });
    const detail = r.problems.length ? r.problems.slice(0, 4).join("; ") : "readable, synced to the recorded voice";
    add("subtitles", r.result, `${r.stats.cues} cues${r.stats.max_sync_offset_s !== null ? `, max sync offset ${r.stats.max_sync_offset_s.toFixed(3)} s` : ""}: ${detail}`);
  }

  const sha256 = createHash("sha256").update(readFileSync(videoPath)).digest("hex");
  return { video_path: rel(videoPath), sha256, measurements: m, checks };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const get = (f) => { const i = args.indexOf(f); return i > -1 ? args[i + 1] : null; };
  const video = args.find((x, i) => !x.startsWith("--") && !["--storyboard", "--out", "--subtitles"].includes(args[i - 1]));
  try {
    if (!video || !existsSync(video)) throw new Error("usage: node tools/probe-video.mjs <video.mp4> [--storyboard <file>] [--out <file>]");
    const sbPath = get("--storyboard");
    const srt = get("--subtitles");
    const subtitles = srt ? { srt: resolve(srt), meta: resolve(srt).replace(/\.srt$/, ".json") } : null;
    const report = probe(resolve(video), { storyboard: sbPath ? readJson(resolve(sbPath)) : null, subtitles });
    const json = JSON.stringify(report, null, 2) + "\n";
    if (get("--out")) writeFileSync(resolve(get("--out")), json);
    for (const c of report.checks) console.log(`${c.result.toUpperCase().padEnd(11)} ${c.check.padEnd(16)} ${c.value}`);
    if (get("--out")) console.log(`report → ${get("--out")}`);
    process.exit(report.checks.some((c) => c.result === "fail") ? 1 : 0);
  } catch (e) {
    console.error(`ERROR: ${e.message}`);
    process.exit(2);
  }
}
