# Video production

Design: [BLUEPRINT.md §8–9](BLUEPRINT.md#8-what-runs-where). **Phase 5 in progress.**

## Installed (owner approved 2026-11-23)

| Tool | Version | Where | Verified |
|---|---|---|---|
| FFmpeg + ffprobe (gyan.dev "essentials" build) | 9.1 | `.tools/ffmpeg/` on D: (330 MB, git-ignored) | SHA-256 matched the publisher's hash, now pinned in `tools/tools.lock.json` |

Reinstall on another machine:
```powershell
node tools/setup-tools.mjs ffmpeg
```

## Tools

| Tool | What it does |
|---|---|
| `tools/render.mjs <storyboard.json> [--subtitles] [--fast]` | Renders 1080×1920, 30 fps, H.264/AAC, faststart. See the details below. |
| `tools/probe-video.mjs <video> [--storyboard <file>] [--out <file>]` | Measures the video and scores it on the probe checks in `shared/rubrics/video-qa-thresholds.md`. See the details below. Exit 1 on any fail. |

What `render.mjs` does:
- **Footage:** real video or image assets are scaled and cropped to vertical, with simulated camera motion (zoom, push, pan, tilt).
- **Text:** overlays are drawn in safe zones with balanced line wrapping.
- **Transitions:** cuts, or crossfade/slide/zoom/wipe.
- **Audio:** the voiceover is normalised to about −14 LUFS, and music is ducked under it.
- **Subtitles:** optional, timed from the script.
- **Missing footage:** any scene without footage becomes a labelled placeholder, and the file is then called `animatic.mp4` (a timing preview), never `reel.mp4`.
- **Report:** `render-report.json` lists exactly what was used. Nothing is AI-generated.

What `probe-video.mjs` measures:
- resolution, aspect ratio, frame rate, duration against the storyboard;
- codecs and faststart;
- audio presence and loudness;
- black and frozen frames, silence;
- decode integrity.

Visual checks (readability, safe zones, scene order and brand) are done by the `video-qa` skill from sampled frames.

Speed on this laptop: a 30-second render takes about 10–20 s with the default preset.

## Current state of run-001
- `output/animatic.mp4` is a 29.5 s timing preview: placeholder cards plus the real overlays and subtitles.
- QA result: technical checks pass; the video fails on silent audio, placeholder scenes and the missing brand kit.
  That's expected until the footage arrives.
- To finish:
  1. Record the shots in `shot-list.md`.
  2. Set each scene's `asset` path in `storyboard.json`, and `audio.voiceover.file`.
  3. Re-render: `node tools/render.mjs <storyboard.json> --subtitles`.
  4. Re-run QA.

## Still to build in Phase 5
- `tools/extract-frames.mjs` (contact sheets for reel-analyzer and video-qa) and whisper.cpp transcription.
  whisper.cpp also gives subtitles synced to the real voice; it's a ~150 MB download, and needs your OK first.
- Optional Piper TTS voice (~70 MB download, needs your OK first) if you choose TTS over your own voice.
- Brand templates (`templates/video/`) once the brand kit arrives: colours, fonts, logo end card.
- The S10 caption package (caption-hashtags, content-audit) and a full run to approval.
