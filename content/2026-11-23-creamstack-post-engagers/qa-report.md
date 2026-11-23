# Video QA: animatic (timing preview)

Verdict: **FAIL**. Expected for a preview without footage or voice.

| Check | Result | Value | Method |
|---|---|---|---|
| resolution | pass | 1080x1920 | probe |
| aspect_ratio | pass | 0.5625 (9:16 = 0.5625) | probe |
| frame_rate | pass | 30.000 fps | probe |
| duration | pass | 29.5 s (target 29.5 s) | probe |
| codecs | pass | h264/yuv420p + aac, faststart | probe |
| audio_present | fail | track is silent; voiceover/music expected | probe |
| loudness | fail | no audible audio | probe |
| black_frames | pass | longest 0 s | probe |
| frozen_frames | warn | longest 4.033333 s (check in visual review if planned) | probe |
| export_integrity | pass | 0 decode error line(s) | probe |
| subtitles | warn | burned in from script timing (no voiceover yet, so not synced to speech) | visual |
| text_readability | pass | overlays 56-68 px bold white on 60% black boxes; subtitles 58 px with outline | visual |
| safe_zones | pass | step labels start y=300 (below top 220 px); subtitles above bottom 420 px; centre text mid-frame | visual |
| scene_consistency | fail | scenes 1-7 are PLACEHOLDER cards; order and timing match storyboard | visual |
| brand_consistency | fail | no logo, colours or fonts supplied; end card uses default dark background | visual |

## Fixes
- Record scenes 1-7 per shot-list.md and set each scene asset path in storyboard.json
- Record the voiceover and set audio.voiceover.file; re-render (audio_present, loudness, subtitles sync)
- Supply logo + brand colours for the end card and overlay styling
- Frozen frames: re-check after real screen recordings (static UI moments are expected)
