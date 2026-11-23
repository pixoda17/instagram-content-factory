# Video QA: Reel V2 previews (not final, not approved)

The only failing check is **brand_consistency**: there is no brand kit yet. `frozen_frames` is a warning: the kinetic and CTA scenes hold still by design (checked visually).

### Preview: template `bright`

`content/2026-11-23-creamstack-v2-warmest-leads/output/previews/preview-2026-11-23_12-05-18.mp4`

Verdict: **FAIL**

| Check | Result | Value | Method |
|---|---|---|---|
| resolution | pass | 1080x1920 | probe |
| aspect_ratio | pass | 0.5625 (9:16 = 0.5625) | probe |
| frame_rate | pass | 30.000 fps | probe |
| duration | pass | 28.67 s (target 28.67 s) | probe |
| codecs | pass | h264/yuv420p + aac, faststart | probe |
| audio_present | pass | audio present | probe |
| loudness | pass | -14.4 LUFS, peak -1.5 dBFS | probe |
| black_frames | pass | longest 0 s | probe |
| frozen_frames | warn | longest 2.4 s (check in visual review if planned) | probe |
| silence | pass | longest 0 s | probe |
| export_integrity | pass | 0 decode error line(s) | probe |
| subtitles | pass | 10 cues, max sync offset 0.000 s: readable, synced to the voice track | probe |
| text_readability | pass | kinetic 104 px, cards 40-46 px, subtitles 58 px boxed; accent text contrast fixed | visual |
| safe_zones | pass | text between y 300 and 1460; subtitles above the bottom UI zone | visual |
| scene_consistency | pass | 6 scenes match the storyboard order; no placeholders | visual |
| brand_consistency | fail | no brand kit yet (logo, colours, font); neutral template bright | visual |

### Preview: template `default`

`content/2026-11-23-creamstack-v2-warmest-leads/output/previews/preview-2026-11-23_12-04-38.mp4`

Verdict: **FAIL**

| Check | Result | Value | Method |
|---|---|---|---|
| resolution | pass | 1080x1920 | probe |
| aspect_ratio | pass | 0.5625 (9:16 = 0.5625) | probe |
| frame_rate | pass | 30.000 fps | probe |
| duration | pass | 28.67 s (target 28.67 s) | probe |
| codecs | pass | h264/yuv420p + aac, faststart | probe |
| audio_present | pass | audio present | probe |
| loudness | pass | -14.4 LUFS, peak -1.5 dBFS | probe |
| black_frames | pass | longest 0 s | probe |
| frozen_frames | warn | longest 2.4 s (check in visual review if planned) | probe |
| silence | pass | longest 0 s | probe |
| export_integrity | pass | 0 decode error line(s) | probe |
| subtitles | pass | 10 cues, max sync offset 0.000 s: readable, synced to the voice track | probe |
| text_readability | pass | kinetic 104 px, cards 40-46 px, subtitles 58 px boxed; accent text contrast fixed | visual |
| safe_zones | pass | text between y 300 and 1460; subtitles above the bottom UI zone | visual |
| scene_consistency | pass | 6 scenes match the storyboard order; no placeholders | visual |
| brand_consistency | fail | no brand kit yet (logo, colours, font); neutral template default | visual |
