# Video QA: final Reel V2 (output/reel.mp4)

- **Verdict:** **PASS_WITH_WARNINGS**
- **SHA-256:** `d6b8a23fa962a4e381defd70ece21eb83dbbc16a75a8e18a8bdc804637c55006`
- **Not approved for publishing yet.**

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
| frozen_frames | warn | longest 3.466667 s (check in visual review if planned) | probe |
| silence | pass | longest 0 s | probe |
| export_integrity | pass | 0 decode error line(s) | probe |
| subtitles | pass | 10 cues, max sync offset 0.000 s: readable, synced to the voice track | probe |
| text_readability | pass | DM Sans Bold 104 px hook / 96 px CTA; Satoshi Bold 40-56 px labels; ink on white 17.9:1; emphasis 5.8:1; subtitles boxed | visual |
| safe_zones | pass | logo at y 300; text between y 300 and 1460; subtitles above the bottom UI zone | visual |
| scene_consistency | pass | 6 scenes match the approved preview and storyboard; no placeholders; still holds on kinetic and CTA scenes are intentional (frozen_frames warning) | visual |
| brand_consistency | warn | brand check pass_with_warnings: official logo in opening + CTA, proportions kept, exact logo colours, brand fonts verified; open item: CreamStack/Creamstack spelling | probe |

Brand check: pass_with_warnings (`brand-check-final.json`). Audio QA: pass (`sound-design.md`).
