#!/usr/bin/env python
"""AI voiceover for Reels with free Microsoft Edge neural voices (edge-tts). Budget: Rs 0, no API key, no cloning.

Run with the project venv:  .tools/pyenv/Scripts/python.exe tools/ai_voice.py <command> ...

  prepare <run-dir> [--lang EN|TA] [--force]
      Write <run-dir>/voice-script.txt from storyboard.json (one [scene N] block per scene, labelled EN:/TA: lines).
      Never overwrites an existing voice script unless --force.
  build <run-dir> [--scene N ...] [--force]
      Generate every segment (cached: unchanged segments are not regenerated; --scene N --force redoes one scene),
      convert to WAV with the project FFmpeg, merge in storyboard order with natural pauses, and write
      assets/voice-ai.wav + assets/voice-ai/manifest.json + assets/voice-ai/words.json (word timings for subtitles).
  check <run-dir>
      Validate the generated voice (files, durations, loudness, clipping, long silences, word timings).

Voice script format (UTF-8). Each line is one segment; the label picks the voice:
    [scene 1]
    EN: Your competitor already found your next customers.
    TA: <Tamil text>
Lines starting with # are comments. EN and TA voices come from config/voice.json (EN: en-GB-RyanNeural since 2026-11-24; TA: ta-IN-ValluvarNeural).
Delivery (same voice, same words): EN[rate=+4%,pitch=+2Hz]: text  -> per-line prosody (rate limited to +/-12%);
PAUSE: 0.3 -> extra pause after the previous line (inside a scene).
"""
from __future__ import annotations

import argparse
import asyncio
import datetime as dt
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import time
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG = ROOT / "config" / "voice.json"
SANDBOX_CONFIG = None  # set by main() for sandbox auditions only
LANGS = ("EN", "TA")
TICKS = 10_000_000  # edge-tts offsets/durations are in 100 ns units


class VoiceError(Exception):
    pass


# --------------------------------------------------------------------------------------------- helpers
def rel(p: Path) -> str:
    return Path(os.path.relpath(p, ROOT)).as_posix()


def load_config() -> dict:
    # A run folder may carry its own voice-config.json ONLY inside a "sandbox" folder (owner voice auditions on the
    # full Reel). Production runs always use config/voice.json, whose schema restricts the approved voices.
    cfg = json.loads(CONFIG.read_text(encoding="utf-8"))
    if SANDBOX_CONFIG is not None:
        cfg = json.loads(SANDBOX_CONFIG.read_text(encoding="utf-8"))
    for lang in LANGS:
        if lang not in cfg["languages"]:
            raise VoiceError(f"config/voice.json has no voice for {lang}")
    return cfg


def find_bin(name: str) -> str:
    exe = f"{name}.exe" if os.name == "nt" else name
    base = ROOT / ".tools" / "ffmpeg"
    if base.exists():
        for d in sorted(base.iterdir()):
            p = d / "bin" / exe
            if p.exists():
                return str(p)
    found = shutil.which(exe)
    if not found:
        raise VoiceError(f"{name} not found. Install it with: node tools/setup-tools.mjs ffmpeg")
    return found


def run(cmd: list[str]) -> subprocess.CompletedProcess:
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        tail = "\n".join(r.stderr.strip().splitlines()[-6:])
        raise VoiceError(f"{Path(cmd[0]).name} failed ({r.returncode}): {tail}")
    return r


def sha256_file(p: Path) -> str:
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def probe_duration(p: Path) -> float:
    r = run([find_bin("ffprobe"), "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)])
    return float(r.stdout.strip())


def edge_tts_module():
    try:
        import edge_tts  # noqa: F401
        return edge_tts
    except ImportError as e:
        raise VoiceError(
            "edge-tts is not installed in this Python. Use the project venv:\n"
            "  python -m venv .tools/pyenv\n"
            "  .tools/pyenv/Scripts/python.exe -m pip install -r tools/voice/requirements.txt\n"
            "and run: .tools/pyenv/Scripts/python.exe tools/ai_voice.py ..."
        ) from e


# --------------------------------------------------------------------------------------------- script
def parse_voice_script(text: str) -> list[dict]:
    """[scene N] blocks of 'EN: text' / 'TA: text' lines -> [{n, segments:[{lang, text}]}]."""
    scenes: list[dict] = []
    cur = None
    for i, raw in enumerate(text.splitlines(), 1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        m = re.fullmatch(r"\[scene\s+(\d+)\]", line, re.I)
        if m:
            cur = {"n": int(m.group(1)), "segments": []}
            if any(s["n"] == cur["n"] for s in scenes):
                raise VoiceError(f"line {i}: scene {cur['n']} appears twice")
            scenes.append(cur)
            continue
        mp = re.fullmatch(r"PAUSE\s*:\s*([0-9]*\.?[0-9]+)", line, re.I)
        if mp:  # extra pause before the next segment (delivery only; no words change)
            if cur is None or not cur["segments"]:
                raise VoiceError(f"line {i}: PAUSE must follow a text line")
            p = float(mp.group(1))
            if not 0 < p <= 1.5:
                raise VoiceError(f"line {i}: PAUSE must be between 0 and 1.5 s")
            cur["segments"][-1]["pause_after"] = p
            continue
        # Optional per-line delivery: EN[rate=+5%,pitch=+2Hz,volume=+0%]: text  (same voice; words unchanged)
        m = re.fullmatch(r"(EN|TA)(?:\[([^\]]*)\])?\s*:\s*(.+)", line, re.I)
        if not m:
            raise VoiceError(f"line {i}: expected '[scene N]' or 'EN: text' / 'TA: text' (also EN[rate=..]: and 'PAUSE: s'), got: {line[:60]}")
        if cur is None:
            raise VoiceError(f"line {i}: text before the first [scene N]")
        over = {}
        for part in filter(None, (m.group(2) or "").split(",")):
            k, _, v = part.strip().partition("=")
            k, v = k.strip().lower(), v.strip()
            pat = {"rate": r"[+-]\d{1,2}%", "pitch": r"[+-]\d{1,2}Hz", "volume": r"[+-]\d{1,2}%"}.get(k)
            if not pat or not re.fullmatch(pat, v):
                raise VoiceError(f"line {i}: bad delivery setting '{part.strip()}' (allowed: rate=+5%, pitch=+2Hz, volume=+0%)")
            if k == "rate" and abs(int(v[:-1])) > 12:
                raise VoiceError(f"line {i}: rate {v} is outside +/-12% (no unnaturally fast or slow speech)")
            over[k] = v
        cur["segments"].append({"lang": m.group(1).upper(), "text": m.group(3).strip(), "prosody_override": over})
    if not scenes:
        raise VoiceError("voice script has no scenes")
    return scenes


def prepare_text(text: str, lang: str, cfg: dict) -> str:
    """Spoken form for the TTS engine. The display text (subtitles) stays exactly as written.
    Only light, meaning-preserving normalisation; protected terms are never altered except by an explicit
    pronunciation entry in config/voice.json."""
    t = text.replace("\u2019", "'").replace("\u2018", "'").replace("\u201c", '"').replace("\u201d", '"')
    t = t.replace("\u00b7", ",").replace("\u2192", ",").replace("&", " and ").replace("\u2014", ", ").replace("\u2013", ", ")
    t = re.sub(r"\s+", " ", t).strip()
    for term, spoken in cfg["pronunciation"].get(lang, {}).items():
        t = re.sub(rf"(?<!\w){re.escape(term)}(?!\w)", spoken, t)
    if t and t[-1] not in ".!?\u0964":
        t += "."
    return t


def check_against_storyboard(scenes: list[dict], storyboard: dict) -> list[str]:
    """EN text must match the approved storyboard voiceover (unreviewed words must not be voiced)."""
    problems = []
    sb = {s["n"]: s for s in storyboard["result"]["scenes"]}
    norm = lambda s: re.sub(r"[^a-z0-9']+", " ", s.lower().replace("\u2019", "'")).strip()
    for sc in scenes:
        if sc["n"] not in sb:
            problems.append(f"scene {sc['n']} is not in the storyboard")
            continue
        en = " ".join(seg["text"] for seg in sc["segments"] if seg["lang"] == "EN")
        has_ta = any(seg["lang"] == "TA" for seg in sc["segments"])
        if not has_ta and norm(en) != norm(sb[sc["n"]].get("voiceover", "")):
            problems.append(f"scene {sc['n']}: EN text differs from the approved storyboard voiceover")
    missing = [n for n, s in sb.items() if s.get("voiceover") and n not in {x["n"] for x in scenes}]
    if missing:
        problems.append(f"scenes with a voiceover in the storyboard but none in the voice script: {missing}")
    return problems


def cmd_prepare(run_dir: Path, lang: str, force: bool) -> Path:
    sb = json.loads((run_dir / "storyboard.json").read_text(encoding="utf-8"))
    out = run_dir / "voice-script.txt"
    if out.exists() and not force:
        raise VoiceError(f"{rel(out)} already exists (use --force to replace it)")
    cfg = load_config()
    lines = [
        f"# Voice script for {rel(run_dir)}. One line per segment; the label picks the voice:",
        f"#   EN = {cfg['languages']['EN']['voice']}, TA = {cfg['languages']['TA']['voice']}",
        "# EN lines must match the approved storyboard. Tamil lines must be approved by the owner before publishing.",
        "",
    ]
    for s in sb["result"]["scenes"]:
        if s.get("voiceover"):
            lines += [f"[scene {s['n']}]", f"{lang}: {s['voiceover']}", ""]
    out.write_text("\n".join(lines), encoding="utf-8")
    return out


# --------------------------------------------------------------------------------------------- synthesis
async def synthesize(text: str, voice: str, prosody: dict, mp3: Path, retry: dict) -> list[dict]:
    """One segment -> mp3 + word boundaries (seconds, relative to the mp3 start). Retries on network errors."""
    edge_tts = edge_tts_module()
    last = None
    for attempt in range(1, retry["attempts"] + 1):
        words: list[dict] = []
        tmp = mp3.with_suffix(".part")
        try:
            com = edge_tts.Communicate(text, voice, rate=prosody["rate"], pitch=prosody["pitch"], volume=prosody["volume"], boundary="WordBoundary")
            with open(tmp, "wb") as f:
                async for chunk in com.stream():
                    if chunk["type"] == "audio":
                        f.write(chunk["data"])
                    elif chunk["type"] == "WordBoundary":
                        words.append({"word": chunk["text"], "start": chunk["offset"] / TICKS, "end": (chunk["offset"] + chunk["duration"]) / TICKS})
            if tmp.stat().st_size == 0:
                raise VoiceError("no audio received")
            tmp.replace(mp3)
            return words
        except Exception as e:  # network, service or protocol errors: retry with backoff
            last = e
            tmp.unlink(missing_ok=True)
            if attempt < retry["attempts"]:
                time.sleep(retry["backoff_s"] * attempt)
    raise VoiceError(f"Edge TTS failed after {retry['attempts']} attempts ({type(last).__name__}: {last}). "
                     "Check the internet connection; nothing was overwritten.")


def segment_key(spoken: str, voice: str, prosody: dict) -> str:
    edge_tts = edge_tts_module()
    blob = json.dumps({"text": spoken, "voice": voice, "prosody": prosody, "engine": f"edge-tts {getattr(edge_tts, '__version__', '?')}"}, sort_keys=True)
    return hashlib.sha256(blob.encode("utf-8")).hexdigest()[:16]


def speech_bounds(wav: Path) -> tuple[float, float]:
    """First and last moment of speech in a segment (FFmpeg silencedetect)."""
    dur = probe_duration(wav)
    r = subprocess.run([find_bin("ffmpeg"), "-hide_banner", "-nostats", "-i", str(wav), "-af", "silencedetect=n=-45dB:d=0.05", "-f", "null", "-"],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    starts = [float(x) for x in re.findall(r"silence_start: (-?[\d.]+)", r.stderr)]
    ends = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", r.stderr)]
    first = ends[0] if starts and starts[0] <= 0.01 and ends else 0.0
    last = starts[-1] if starts and (len(ends) < len(starts) or (ends and ends[-1] >= dur - 0.02)) else dur
    return max(0.0, first), min(dur, last)


def to_wav(src: Path, dst: Path, cfg: dict, trim: tuple[float, float] | None = None) -> None:
    out = cfg["output"]
    af = []
    if trim:
        af.append(f"atrim=start={trim[0]:.4f}:end={trim[1]:.4f},asetpts=PTS-STARTPTS")
    cmd = [find_bin("ffmpeg"), "-v", "error", "-y", "-i", str(src)]
    if af:
        cmd += ["-af", ",".join(af)]
    cmd += ["-ar", str(out["sample_rate"]), "-ac", str(out["channels"]), "-c:a", out["codec"], str(dst)]
    run(cmd)


def read_pcm(p: Path) -> tuple[bytes, int, int, int]:
    with wave.open(str(p), "rb") as w:
        return w.readframes(w.getnframes()), w.getframerate(), w.getnchannels(), w.getsampwidth()


def cmd_build(run_dir: Path, only: list[int], force: bool) -> dict:
    cfg = load_config()
    script_path = run_dir / "voice-script.txt"
    if not script_path.exists():
        raise VoiceError(f"{rel(script_path)} not found. Create it with: tools/ai_voice.py prepare {rel(run_dir)}")
    scenes = parse_voice_script(script_path.read_text(encoding="utf-8"))
    storyboard = json.loads((run_dir / "storyboard.json").read_text(encoding="utf-8"))
    problems = check_against_storyboard(scenes, storyboard)
    if problems:
        raise VoiceError("voice script does not match the approved storyboard:\n  " + "\n  ".join(problems))
    approval = run_dir / "approval.md"
    if approval.exists() and re.search(r"^decision:\s*approved", approval.read_text(encoding="utf-8"), re.M):
        raise VoiceError("this Reel has an approved final video; regenerating its voice would invalidate the approval. "
                         "Start a new run (or remove the approval with the owner's agreement) first.")

    order = [s["n"] for s in storyboard["result"]["scenes"]]
    scenes.sort(key=lambda s: order.index(s["n"]) if s["n"] in order else 10_000)
    vdir = run_dir / "assets" / "voice-ai"
    seg_dir, scene_dir = vdir / "segments", vdir / "scenes"
    seg_dir.mkdir(parents=True, exist_ok=True)
    scene_dir.mkdir(parents=True, exist_ok=True)
    out_cfg = cfg["output"]
    sr, keep = out_cfg["sample_rate"], cfg["trim_silence_to_s"]
    generated, reused = [], []

    for sc in scenes:
        for k, seg in enumerate(sc["segments"], 1):
            lang_cfg = cfg["languages"][seg["lang"]]
            prosody = {**{x: lang_cfg[x] for x in ("rate", "pitch", "volume")}, **seg.get("prosody_override", {})}
            spoken = prepare_text(seg["text"], seg["lang"], cfg)
            key = segment_key(spoken, lang_cfg["voice"], prosody)
            stem = f"scene-{sc['n']:02d}-{k}-{seg['lang']}"
            mp3, meta_p = seg_dir / f"{stem}.mp3", seg_dir / f"{stem}.json"
            meta = json.loads(meta_p.read_text(encoding="utf-8")) if meta_p.exists() else None
            redo = force and (not only or sc["n"] in only)
            if meta and meta.get("key") == key and mp3.exists() and not redo:
                reused.append(stem)
            else:
                words = asyncio.run(synthesize(spoken, lang_cfg["voice"], prosody, mp3, cfg["retry"]))
                meta = {"key": key, "lang": seg["lang"], "voice": lang_cfg["voice"], "prosody": prosody, "text": seg["text"], "spoken_text": spoken,
                        "mp3": rel(mp3), "mp3_sha256": sha256_file(mp3), "words": words, "generated_at": dt.datetime.now(dt.timezone.utc).isoformat()}
                meta_p.write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
                generated.append(stem)
            # Decode, then trim leading/trailing silence to a consistent margin so our own pauses set the pacing.
            full = seg_dir / f"{stem}.full.wav"
            to_wav(mp3, full, cfg)
            first, last = speech_bounds(full)
            t0, t1 = max(0.0, first - keep), min(probe_duration(full), last + keep)
            wav = seg_dir / f"{stem}.wav"
            to_wav(full, wav, cfg, (t0, t1))
            full.unlink(missing_ok=True)
            # Word timings: synthesizer offsets, corrected by the measured speech onset of the decoded audio.
            ws = meta["words"]
            shift = 0.0
            if ws:
                delta = first - ws[0]["start"]
                shift = delta if 0.02 < abs(delta) < 0.3 else 0.0
            seg.update({"voice": lang_cfg["voice"], "prosody": prosody, "spoken_text": spoken, "key": key, "mp3": rel(mp3), "wav": rel(wav),
                        "duration": round(probe_duration(wav), 3), "onset_correction_s": round(shift, 3),
                        "words": [{"word": w["word"], "start": w["start"] + shift - t0, "end": w["end"] + shift - t0} for w in ws]})

    # Merge in storyboard order: lead-in, segments (short gap), scenes (longer pause), tail. Exact sample offsets.
    p = cfg["pauses_s"]
    silence = lambda s: b"\x00\x00" * out_cfg["channels"] * int(round(s * sr))
    pcm = bytearray(silence(p["lead_in"]))
    pos = lambda: len(pcm) / (2 * out_cfg["channels"] * sr)
    all_words, scene_rows = [], []
    for i, sc in enumerate(scenes):
        start = pos()
        scene_pcm_start = len(pcm)
        for k, seg in enumerate(sc["segments"]):
            if k:
                pcm += silence(p["between_segments"] + sc["segments"][k - 1].get("pause_after", 0.0))
            seg_start = pos()
            frames, fr, ch, sw = read_pcm(ROOT / seg["wav"])
            if (fr, ch, sw) != (sr, out_cfg["channels"], 2):
                raise VoiceError(f"{seg['wav']}: unexpected format {fr} Hz / {ch} ch / {sw * 8} bit")
            pcm += frames
            for w in seg["words"]:
                all_words.append({"word": w["word"], "start": round(seg_start + max(0.0, w["start"]), 3), "end": round(seg_start + max(0.0, w["end"]), 3),
                                  "scene": sc["n"], "lang": seg["lang"]})
        speech_end = pos()
        # Per-scene file (for review / single-scene regeneration).
        with wave.open(str(scene_dir / f"scene-{sc['n']:02d}.wav"), "wb") as w:
            w.setnchannels(out_cfg["channels"]); w.setsampwidth(2); w.setframerate(sr)
            w.writeframes(bytes(pcm[scene_pcm_start:]))
        pcm += silence(p["between_scenes"] if i < len(scenes) - 1 else p["tail"])
        scene_rows.append({"n": sc["n"], "start": round(start, 3), "speech_end": round(speech_end, 3), "end": round(pos(), 3),
                           "duration": round(pos() - start, 3), "file": rel(scene_dir / f"scene-{sc['n']:02d}.wav"),
                           "segments": [{k: seg[k] for k in ("lang", "voice", "text", "spoken_text", "prosody", "key", "mp3", "wav", "duration", "onset_correction_s")} for seg in sc["segments"]]})

    final = run_dir / "assets" / "voice-ai.wav"
    tmp = final.with_suffix(".tmp.wav")
    with wave.open(str(tmp), "wb") as w:
        w.setnchannels(out_cfg["channels"]); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes(bytes(pcm))
    archived = None
    if final.exists():
        if sha256_file(final) == sha256_file(tmp):
            tmp.unlink()
        else:  # keep the previous take instead of overwriting it
            vers = vdir / "versions"
            vers.mkdir(exist_ok=True)
            archived = vers / f"voice-ai-{dt.datetime.now().strftime('%Y%m%d-%H%M%S')}.wav"
            final.replace(archived)
            tmp.replace(final)
    else:
        tmp.replace(final)
    digest = sha256_file(final)
    words_doc = {"source": "edge-tts-word-boundaries", "engine": "edge-tts", "voice_file": rel(final), "voice_sha256": digest,
                 "created_at": dt.datetime.now(dt.timezone.utc).isoformat(), "words": all_words}
    (vdir / "words.json").write_text(json.dumps(words_doc, ensure_ascii=False, indent=2), encoding="utf-8")
    manifest = {
        "voice_source": "ai_tts", "engine": "edge-tts", "engine_version": getattr(edge_tts_module(), "__version__", "?"),
        "notice": "AI-generated voice (Microsoft Edge neural TTS via edge-tts). Not a recording of a person.",
        "file": rel(final), "sha256": digest, "duration": round(probe_duration(final), 3),
        "format": {"sample_rate": sr, "channels": out_cfg["channels"], "codec": out_cfg["codec"]},
        "pauses_s": p, "voice_script": rel(script_path), "words_file": rel(vdir / "words.json"),
        "scenes": scene_rows, "generated_segments": generated, "reused_segments": reused,
        "previous_take": rel(archived) if archived else None, "built_at": dt.datetime.now(dt.timezone.utc).isoformat(),
    }
    (vdir / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    return manifest


# --------------------------------------------------------------------------------------------- check
def cmd_check(run_dir: Path) -> dict:
    vdir = run_dir / "assets" / "voice-ai"
    mpath = vdir / "manifest.json"
    if not mpath.exists():
        raise VoiceError(f"{rel(mpath)} not found; run build first")
    m = json.loads(mpath.read_text(encoding="utf-8"))
    final = ROOT / m["file"]
    checks = []
    add = lambda name, ok, detail, level="fail": checks.append({"check": name, "result": "pass" if ok else level, "detail": detail})
    add("file_exists", final.exists(), m["file"])
    if not final.exists():
        return {"result": "fail", "checks": checks}
    add("unchanged_since_build", sha256_file(final) == m["sha256"], "sha256 matches manifest")
    info = json.loads(run([find_bin("ffprobe"), "-v", "error", "-show_streams", "-of", "json", str(final)]).stdout)["streams"][0]
    fmt_ok = int(info["sample_rate"]) == m["format"]["sample_rate"] and info["channels"] == m["format"]["channels"] and info["codec_name"] == m["format"]["codec"]
    add("format", fmt_ok, f"{info['codec_name']} {info['sample_rate']} Hz {info['channels']} ch")
    dur = probe_duration(final)
    add("duration_matches", abs(dur - m["duration"]) < 0.02, f"{dur:.2f} s")
    for sc in m["scenes"]:
        for seg in sc["segments"]:
            add(f"scene_{sc['n']}_{seg['lang']}_audio", (ROOT / seg["wav"]).exists() and seg["duration"] > 0.3, f"{seg['voice']} {seg['duration']:.2f} s")
    # Loudness / clipping / long pauses (whole file).
    r = subprocess.run([find_bin("ffmpeg"), "-hide_banner", "-nostats", "-i", str(final), "-af", "ebur128=peak=true,silencedetect=n=-45dB:d=1.2", "-f", "null", "-"],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    summ = r.stderr[r.stderr.rfind("Summary:"):]
    I = float(re.search(r"I:\s+(-?[\d.]+) LUFS", summ).group(1)) if re.search(r"I:\s+(-?[\d.]+) LUFS", summ) else None
    peak = float(re.search(r"Peak:\s+(-?[\d.]+) dBFS", summ).group(1)) if re.search(r"Peak:\s+(-?[\d.]+) dBFS", summ) else None
    add("audible", I is not None and I > -40, f"{I} LUFS (the renderer normalises to about -14)")
    add("no_clipping", peak is not None and peak < -0.1, f"true peak {peak} dBFS", "warn")
    long_sil = [float(x) for x in re.findall(r"silence_duration: ([\d.]+)", r.stderr)]
    add("no_long_pauses", not long_sil, f"{len(long_sil)} silence(s) over 1.2 s", "warn")
    words = json.loads((vdir / "words.json").read_text(encoding="utf-8"))["words"]
    spoken = sum(len(seg["text"].split()) for sc in m["scenes"] for seg in sc["segments"])
    add("word_timings", len(words) >= 0.8 * spoken, f"{len(words)} timed words for ~{spoken} written words", "warn")
    en_segs = [seg for sc in m["scenes"] for seg in sc["segments"] if seg["lang"] == "EN"]
    if en_segs:  # English pace only (Tamil words are longer; not comparable)
        wps = sum(len(s["text"].split()) for s in en_segs) / max(sum(s["duration"] for s in en_segs), 0.1)
        add("speaking_rate_en", 1.8 <= wps <= 3.6, f"{wps:.2f} words/s (natural: 2-3.5)", "warn")
    worst = "fail" if any(c["result"] == "fail" for c in checks) else "warn" if any(c["result"] == "warn" for c in checks) else "pass"
    report = {"result": worst, "checks": checks, "checked_at": dt.datetime.now(dt.timezone.utc).isoformat()}
    (vdir / "check.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


# --------------------------------------------------------------------------------------------- CLI
def main(argv: list[str]) -> int:
    ap = argparse.ArgumentParser(prog="ai_voice.py", description="AI voiceover with free Edge neural voices (EN/TA).")
    sub = ap.add_subparsers(dest="cmd", required=True)
    p1 = sub.add_parser("prepare"); p1.add_argument("run_dir"); p1.add_argument("--lang", choices=LANGS, default="EN"); p1.add_argument("--force", action="store_true")
    p2 = sub.add_parser("build"); p2.add_argument("run_dir"); p2.add_argument("--scene", type=int, action="append", default=[]); p2.add_argument("--force", action="store_true")
    p3 = sub.add_parser("check"); p3.add_argument("run_dir")
    a = ap.parse_args(argv)
    run_dir = (ROOT / a.run_dir).resolve() if not Path(a.run_dir).is_absolute() else Path(a.run_dir)
    try:
        if ROOT not in run_dir.parents:
            raise VoiceError("run directory must be inside the project")
        global SANDBOX_CONFIG
        if (run_dir / "voice-config.json").exists():
            if "sandbox" not in run_dir.parts:
                raise VoiceError("voice-config.json overrides are only allowed in a sandbox/ folder (production uses config/voice.json)")
            SANDBOX_CONFIG = run_dir / "voice-config.json"
            print(f"SANDBOX voice config: {rel(SANDBOX_CONFIG)} (not production)")
        if a.cmd == "prepare":
            print(f"WROTE {rel(cmd_prepare(run_dir, a.lang, a.force))}")
        elif a.cmd == "build":
            m = cmd_build(run_dir, a.scene, a.force)
            print(f"BUILT {m['file']} ({m['duration']:.2f} s, {len(m['scenes'])} scenes) - generated {len(m['generated_segments'])}, reused {len(m['reused_segments'])}")
            for sc in m["scenes"]:
                voices = ", ".join(f"{s['lang']}={s['voice']}" for s in sc["segments"])
                print(f"  scene {sc['n']:>2}: {sc['start']:6.2f}-{sc['end']:6.2f} s  {voices}")
            if m["previous_take"]:
                print(f"  previous take kept: {m['previous_take']}")
        else:
            r = cmd_check(run_dir)
            for c in r["checks"]:
                print(f"  {c['result'].upper():5} {c['check']:<28} {c['detail']}")
            print(f"{r['result'].upper()} voice check")
            return 1 if r["result"] == "fail" else 0
        return 0
    except VoiceError as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    sys.exit(main(sys.argv[1:]))
