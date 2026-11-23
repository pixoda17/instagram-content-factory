#!/usr/bin/env python
"""Voice auditions: render the same short script with several free Edge voices for a fair comparison.

  .tools/pyenv/Scripts/python.exe tools/voice_audition.py <spec.json> <out-dir>

spec.json: {"auditions": [{"id": "en-prabhat", "voice": "en-IN-PrabhatNeural", "lang": "EN", "text": "...",
                           "rate": "+0%", "pronunciation": {"Creamstack": "Cream stack"}}, ...]}
Writes <out-dir>/<id>.wav (48 kHz mono PCM, same as production) and audition-report.json with measured duration,
pace, pauses, loudness and peak. Defaults in config/voice.json are NOT changed. No cloning, no paid service.
"""
from __future__ import annotations

import asyncio
import json
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ai_voice as av  # noqa: E402  (reuses synthesis, conversion and measurement)


def measure(wav: Path) -> dict:
    r = subprocess.run([av.find_bin("ffmpeg"), "-hide_banner", "-nostats", "-i", str(wav), "-af",
                        "ebur128=peak=true,silencedetect=n=-40dB:d=0.25", "-f", "null", "-"],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    s = r.stderr[r.stderr.rfind("Summary:"):]
    num = lambda pat: float(m.group(1)) if (m := re.search(pat, s)) else None
    pauses = [float(x) for x in re.findall(r"silence_duration: ([\d.]+)", r.stderr)]
    return {"loudness_lufs": num(r"I:\s+(-?[\d.]+) LUFS"), "true_peak_dbfs": num(r"Peak:\s+(-?[\d.]+) dBFS"),
            "pauses_over_0_25s": len(pauses), "longest_pause_s": max(pauses) if pauses else 0.0}


def main(spec_path: str, out_dir: str) -> int:
    cfg = av.load_config()
    spec = json.loads(Path(spec_path).read_text(encoding="utf-8"))
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    rows = []
    for a in spec["auditions"]:
        local = dict(cfg)
        local["pronunciation"] = {"EN": {}, "TA": {}, a["lang"]: a.get("pronunciation", {})}
        spoken = av.prepare_text(a["text"], a["lang"], local)
        prosody = {"rate": a.get("rate", "+0%"), "pitch": "+0Hz", "volume": "+0%"}
        mp3 = out / f"{a['id']}.mp3"
        words = asyncio.run(av.synthesize(spoken, a["voice"], prosody, mp3, cfg["retry"]))
        wav = out / f"{a['id']}.wav"
        av.to_wav(mp3, wav, cfg)
        mp3.unlink(missing_ok=True)
        dur = av.probe_duration(wav)
        row = {"id": a["id"], "voice": a["voice"], "lang": a["lang"], "text": a["text"], "spoken_text": spoken,
               "file": av.rel(wav), "duration_s": round(dur, 2), "timed_words": len(words),
               "words_per_s": round(len(a["text"].split()) / dur, 2) if a["lang"] == "EN" else None, **measure(wav)}
        rows.append(row)
        print(f"  {a['id']:<28} {a['voice']:<34} {dur:5.2f} s  {row['loudness_lufs']} LUFS  peak {row['true_peak_dbfs']}  pauses {row['pauses_over_0_25s']}")
    (out / "audition-report.json").write_text(json.dumps({"auditions": rows}, ensure_ascii=False, indent=2), encoding="utf-8")
    return 0


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    if len(sys.argv) != 3:
        print(__doc__)
        sys.exit(2)
    try:
        sys.exit(main(sys.argv[1], sys.argv[2]))
    except av.VoiceError as e:
        print(f"ERROR: {e}", file=sys.stderr)
        sys.exit(2)
