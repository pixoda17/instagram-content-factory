# Day 1 Reel A preview: QA report

**"38% of big purchases end in no decision"** (`content/2026-12-01-no-decision-is-the-rival/`)

| | |
|---|---|
| Preview video | `content/2026-12-01-no-decision-is-the-rival/output/previews/day1-reel-a-preview.mp4` (sha256 `829ea6563e94806f…`) |
| Status | **PREVIEW, not final, not approved, not published** |
| Verdict | **Pass with warnings** (all measured checks pass) |
| Length | 30.6 s · 1080×1920 · 30 fps · H.264 + AAC |
| Renderer | 2D Canvas motion engine (`tools/motion`). No 3D, no footage. |
| Voice | ElevenLabs **Dan – Friendly, Relaxed & Real**, `eleven_v4`, one take of 544 credits. Free plan, **test only**. |

## Measured checks (all pass)

- PASS · video:resolution · 1080x1920
- PASS · video:aspect_ratio · 0.5625 (9:16 = 0.5625)
- PASS · video:frame_rate · 30.000 fps
- PASS · video:duration · 30.6 s
- PASS · video:codecs · h264/yuv420p + aac, faststart
- PASS · video:audio_present · audio present
- PASS · video:loudness · -14.4 LUFS, peak -1.4 dBFS
- PASS · video:black_frames · longest 0 s
- PASS · video:frozen_frames · longest 0 s (check in visual review if planned)
- PASS · video:export_integrity · 0 decode error line(s)
- PASS · fonts:font_caption · DMSans-Medium.ttf sha256 4f6a909db85e… loaded=loaded distinct_from_fallback=true
- PASS · fonts:font_head · DMSans-Bold.ttf sha256 9d801f8a966a… loaded=loaded distinct_from_fallback=true
- PASS · fonts:font_emph · Satoshi-BoldItalic.otf sha256 b7ae114a1ac1… loaded=loaded distinct_from_fallback=true
- PASS · fonts:font_ui · Satoshi-Bold.otf sha256 50e4f9b7c186… loaded=loaded distinct_from_fallback=true
- PASS · fonts:font_body · Satoshi-Medium.otf sha256 93330866d109… loaded=loaded distinct_from_fallback=true
- PASS · fonts:font_label · Satoshi-Bold.otf sha256 50e4f9b7c186… loaded=loaded distinct_from_fallback=true
- PASS · brand:logo_uniform_scaling · max aspect deviation 0.010 % over 2 size(s)
- PASS · brand:logo_file_unchanged · products/creamstack/brand/creamstack-logo.png
- PASS · brand:symbol_file_unchanged · products/creamstack/brand/creamstack-symbol.png
- PASS · brand:logo_colours_opening · blue 30483 px, pink 627 px, yellow 30046 px at 1.20 s
- PASS · brand:logo_colours_cta · blue 1452 px, pink 865 px, yellow 21144 px at 29.60 s
- PASS · captions:source · 74 words from content/2026-12-01-no-decision-is-the-rival/subtitles/subtitles.json
- PASS · content:text_check · all drawn text from the approved script / generic UI words; min 28 px

## Narration, subtitles and visual review

- **text_readability**: Captions DM Sans in the top zone; headlines 50-60 px, labels 40-48 px, source line 28 px; stats 38% / 39% / 34% match the source exactly
- **safe_zones**: Content inside 90 px side margins; nothing touches the frame edge; captions never covered after the push transition was replaced
- **scene_consistency**: 5 scenes in script order; transitions lens, blue wipe, yellow wipe, fade; checked at every transition midpoint; frame 0 shows logo + two vendor cards (not empty)
- **brand_consistency**: Official logo at opening and CTA (uniform scale, colours measured); brand fonts hash-checked; accent blue; generic icons only (no third-party logos)
- **narration**: Dan (eleven_v4) one take, 29.28 s, 2.5 words/s; whisper heard every script word; pauses 0.25-0.44 s; voice -23.4 LUFS raw, mixed to -14.4 LUFS
- **subtitles_sync**: 11 cues, text from the approved script; max offset to measured speech onsets 0.105 s

## Fixed during review

1. **Missing coloured labels.** Three labels coloured `accentText` didn't draw: "end with no decision", "39%" and "Make choosing you feel safe". The engine only resolves colours listed in `theme.named`. I added `accentText` to this Reel's named colours, so the engine is unchanged.
   - This may also have affected the "46%" label in the approved CFO Reel. Worth checking; the approved file was not touched.
2. **Push transition.** It drew a thick ink bar through the caption. It's now a yellow colour wipe.
3. **Scene 2 spacing.** "end with no decision" touched the dashed ring, so the ring moved down 70 px.
4. **Scene 4 headlines.** The two headlines overlapped for a moment and the shield arrived late. The first headline now exits earlier, and the shield enters on "Make" and pulses on "safe".

## Warnings and open items

- PREVIEW ONLY: narration is ElevenLabs FREE-PLAN test audio (no commercial licence); not for publishing
- VML figures are reported (secondary coverage), labelled 'as reported' on screen
- Slot-A background kit (cool white) not applied: the brand template's paper background is used
- Before publishing: regenerate the narration under a paid ElevenLabs plan with commercial rights, then re-time, re-render and re-run QA
- Optional: fill the lower third (y 1300-1550) in scenes 1 and 3

## Credits

- **This preview.** 544 credits for one take. No retakes.
- **ElevenLabs total so far.** About 2,218 of the 10,000 free monthly characters.
