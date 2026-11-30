# QA — Reel V2 full preview, editorial motion system (NOT final, NOT approved)

- File: `content/2026-11-23-creamstack-v2-warmest-leads/output/previews/motion-2026-11-24-05_12-23.mp4` (new preview; no earlier file overwritten)
- Spec: `motion/full-reel.json` · mix: `motion/audio/full-reel-mix.wav` (+ `-plan.json`)
- Voice: **sandbox candidate A, en-US-BrianNeural** (AI-generated, edge-tts). The production voice is unchanged until
  the owner chooses; the final render follows only after approval.
- Verdict: **PASS** (2026-11-24T05:15:03.639Z)

| Area | Check | Result | Value |
|---|---|---|---|
| video | resolution | PASS | 1080x1920 |
| video | aspect_ratio | PASS | 0.5625 (9:16 = 0.5625) |
| video | frame_rate | PASS | 30.000 fps |
| video | duration | PASS | 24.93 s |
| video | codecs | PASS | h264/yuv420p + aac, faststart |
| video | audio_present | PASS | audio present |
| video | loudness | PASS | -14.4 LUFS, peak -1.4 dBFS |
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
| brand | logo_colours_opening | PASS | blue 576 px, pink 355 px, yellow 192 px at 1.20 s |
| brand | logo_colours_cta | PASS | blue 8181 px, pink 7602 px, yellow 63337 px at 23.93 s |
| captions | source | PASS | 65 words from content/2026-11-23-creamstack-v2-warmest-leads/sandbox/voice-brian/subtitles/subtitles.json |
| audio | loudness | PASS | -14.4 LUFS |
| audio | true_peak | PASS | -1.5 dBFS |
| audio | sfx_on_events | PASS | 68 SFX on animation events |
| content | text_check | PASS | all drawn text from the approved script / generic UI words; min 28 px |
| video | darkest_frame | PASS | lowest frame average luma 63 (paper ≈ 240, solid ink ≈ 25): no blank frames, transitions included |
| captions | sync | PASS | tools/subtitles.mjs check: max offset to aligned words 0.000 s, to measured speech onsets 0.008 s |

## Scene-by-scene review (visual, sampled frames)

| Scene | Time | Story beat → what moves | Notes |
|---|---|---|---|
| 1 | 0–4.9 s | Search bar types "warmest leads", anonymous results appear, strike on "aren't in search"; post card drops in, three warm commenters pop with flame bubbles | Logo + search bar already entering on frame 0 (hook frame not empty) |
| 2 | 4.9–7.0 s | Blinds → search bar, nine faceless strangers in waves, "strangers" stamp slams | Blinds capped at 86 % cover |
| 3 | 7.0–10.1 s | Pink diagonal wipe → post card, connectors draw to three commenters, comment bubbles, hanging "already told you" tag swings, heart/bulb/chart bubbles on "care about" | Counter COMMENTS 0→3 |
| 4 | 10.1–15.3 s | Push → cursor drags "post link" into the Creamstack window (drop zone), progress fills, engaged people with Role/Company tags | Header ROLE → COMPANY on the words |
| 5 | 15.3–22.0 s | Same window continues; two rows drop, "Keep" stamps the decision-maker; the post (✓) vs a pitch (struck, stamp, drops); kept lead + Creamstack window, AI tag, first line drawn | LEADS 3→1 |
| 6 | 22.0–24.9 s | Dip → official logo reveal, cursor presses Save, "next prospecting day" tag swings, characters hop | Official logo, uniform scaling |

All on-screen text comes from the approved script or generic UI words (validated before rendering); conceptual UI is
labelled "Illustrative"; no real people, customer data or product screens are shown.
