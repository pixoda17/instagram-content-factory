# Video QA thresholds

Measured by `tools/probe-video.mjs` (Phase 5) unless marked *visual* (checked by Claude on sampled frames).
Defaults come from `config/factory.config.json` → `video`.

| Check | Pass | Warn | Fail |
|---|---|---|---|
| Resolution | 1080×1920 | 720×1280 (vertical, lower) | anything not 9:16 vertical |
| Aspect ratio | 9:16 | — | other |
| Frame rate | 30 (or 24–60 constant) | variable frame rate | < 24 |
| Duration | within brief target ±10% and within config min/max | within ±20% | outside config min/max |
| Codecs / container | H.264 + AAC in MP4, yuv420p, faststart | — | other / unreadable |
| Audio present | yes (if the storyboard has VO or music) | — | missing when expected |
| Loudness | −16 to −12 LUFS integrated, true peak ≤ −1 dBTP | −18 to −10 LUFS | clipping / silent track |
| Black / frozen frames | none > 0.5 s (except planned) | 0.5–1 s | > 1 s unplanned |
| Silence | none > 1.5 s inside VO | — | — |
| Subtitles | present when VO exists; timed within ±0.3 s | minor drift | missing / wrong text |
| Text readability (*visual*) | ≥ ~48 px cap height at 1080 w, high contrast, on screen ≥ ~1 s per 3 words | borderline | unreadable |
| Safe zones (*visual*) | key text clear of top ~220 px and bottom ~420 px (Instagram UI) | partially covered | covered |
| Scene consistency (*visual*) | matches storyboard order and content | minor deviation | wrong/missing scenes |
| Brand consistency (*visual*) | brand colours/fonts/logo usage per guidelines | minor | off-brand |
| Export integrity | full decode with no errors | — | decode errors |

The safe-zone values are `estimated` (approximate Instagram UI overlays) and should be re-checked against
current app screenshots.
