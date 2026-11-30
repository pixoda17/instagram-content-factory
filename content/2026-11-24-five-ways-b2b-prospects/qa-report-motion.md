# QA — 5 ways to find better B2B prospects (PREVIEW, not final, not approved)

- File: `content/2026-11-24-five-ways-b2b-prospects/output/previews/motion-2026-11-24-06_34-55.mp4` (new; nothing overwritten) · 42.03 s · spec `motion/reel.json` · mix `motion/audio/reel-mix.wav`
- Voice: **sandbox en-US-BrianNeural (NOT approved)**, rate +12 %, scene gap 0.25 s, audio-only "One:" → "One," pauses; production config unchanged
- Music: original bed synthesised in-project (`sandbox/voice-brian/assets/sound/music-bed.json`); SFX: project library on 59 engine events
- Verdict: **PASS**

| Area | Check | Result | Value |
|---|---|---|---|
| video | resolution | PASS | 1080x1920 |
| video | aspect_ratio | PASS | 0.5625 (9:16 = 0.5625) |
| video | frame_rate | PASS | 30.000 fps |
| video | duration | PASS | 42.03 s |
| video | codecs | PASS | h264/yuv420p + aac, faststart |
| video | audio_present | PASS | audio present |
| video | loudness | PASS | -14.2 LUFS, peak -1.4 dBFS |
| video | black_frames | PASS | longest 0 s |
| video | frozen_frames | PASS | longest 0 s (check in visual review if planned) |
| video | export_integrity | PASS | 0 decode error line(s) |
| fonts | font_caption | PASS | DMSans-Medium.ttf sha256 4f6a909db85e… loaded=loaded distinct_from_fallback=true |
| fonts | font_head | PASS | DMSans-Bold.ttf sha256 9d801f8a966a… loaded=loaded distinct_from_fallback=true |
| fonts | font_emph | PASS | Satoshi-BoldItalic.otf sha256 b7ae114a1ac1… loaded=loaded distinct_from_fallback=true |
| fonts | font_ui | PASS | Satoshi-Bold.otf sha256 50e4f9b7c186… loaded=loaded distinct_from_fallback=true |
| fonts | font_body | PASS | Satoshi-Medium.otf sha256 93330866d109… loaded=loaded distinct_from_fallback=true |
| fonts | font_label | PASS | Satoshi-Bold.otf sha256 50e4f9b7c186… loaded=loaded distinct_from_fallback=true |
| brand | logo_uniform_scaling | PASS | max aspect deviation 0.010 % over 2 size(s) |
| brand | logo_file_unchanged | PASS | products/creamstack/brand/creamstack-logo.png |
| brand | symbol_file_unchanged | PASS | products/creamstack/brand/creamstack-symbol.png |
| brand | logo_colours_opening | PASS | blue 4420 px, pink 4255 px, yellow 2067 px at 1.20 s |
| brand | logo_colours_cta | PASS | blue 2437 px, pink 1588 px, yellow 27270 px at 41.03 s |
| captions | source | PASS | 92 words from content/2026-11-24-five-ways-b2b-prospects/sandbox/voice-brian/subtitles/subtitles.json |
| audio | loudness | PASS | -14.2 LUFS |
| audio | true_peak | PASS | -1.5 dBFS |
| audio | sfx_on_events | PASS | 59 SFX on animation events |
| content | text_check | PASS | all drawn text from the approved script / generic UI words; min 28 px |
| captions | sync | PASS | 16 cues; 0.000 s to aligned words, max 0.043 s to measured speech onsets |
| video | darkest_frame | PASS | lowest frame average luma 184 (no blank frames, transitions included) |
| voice | pronunciation | PASS | whisper heard every word (numbers transcribed as digits) |
| length | target 30–40 s | WARN | 42.03 s — the approved 92 words at this voice's natural pace; shortening needs a script change |

## Scene-by-scene review
| # | Time | Seen | Notes |
|---|---|---|---|
| 1 | 0–3.8 | logo + map already drawn on frame 0, pins drop, magnifier wanders then settles on one pulsing pin; "randomly" struck | lens transition opens from the pin |
| 2 | 3.8–10.0 | audience dot field inside a blue ring that tightens on Industry / Company size / Location / Role; profile card + "Ideal customer" | tag sits tight to the card |
| 3 | 10.0–16.4 | search window, chips on their words, company/person result cards, cursor highlights a person; "Decision-makers" | Illustrative label; no LinkedIn logo |
| 4 | 16.4–21.3 | isometric street rises, folds away as cards drop into a tabbed directory (Directories / Listings / Associations) | pink diagonal wipe out |
| 5 | 21.3–28.2 | competitor node with flag → lines → three dashed clusters of similar companies; note "Opportunities, not proof"; dashed verify ring | first ~0.5 s sparse while lines draw |
| 6 | 28.2–33.3 | Communities panel, then Groups (chat) and Events panels drop; people hop; connectors to company nodes | first 2 s one panel only |
| 7 | 33.3–42.0 | camera pulls back to the map; five landmarks; dashed paths converge; check ring + "Relevant"; official logo; cursor presses Save | ends on logo + Save, no blank frame |
