# Video production

Design: [BLUEPRINT.md §8–9](BLUEPRINT.md#8-what-runs-where). Built in **Phase 5**.

## Current state (Phase 2)

- FFmpeg is **not installed** on this machine. Rendering (S8) and measured QA (S9) are blocked until Phase 5.
  `video-qa` is instructed to report `not_checked` / `fail` rather than guess.
- The storyboard schema (`reel-builder/output.schema.json`) is ready. It is the render input format:
  - 1080×1920;
  - scenes with real asset paths or "to film" entries;
  - camera motion, overlays, voiceover, transitions and SFX;
  - `ai_generated_footage` is always `false`.
- QA thresholds are in `shared/rubrics/video-qa-thresholds.md`. Video defaults (1080×1920, 30 fps,
  H.264/AAC, 5–90 s) are in `config/factory.config.json`.

## Phase 5 plan (needs your OK for each download)

| Tool | Why | Size (approx.) | Where |
|---|---|---|---|
| FFmpeg + ffprobe | render, measure, extract frames | ~100 MB | `.tools/ffmpeg` on D: |
| whisper.cpp + small English model | transcripts and subtitles | ~150 MB | `.tools/whisper` |
| Piper + one voice (optional) | free local TTS | ~70 MB | `.tools/piper` |

All of these are free and open source, downloaded with pinned hashes, and used without admin rights.
