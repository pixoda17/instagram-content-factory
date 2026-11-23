# QA: Reel V2 Bright brand preview with brand fonts (not final, not approved)

- **File:** `content/2026-11-23-creamstack-v2-warmest-leads/output/previews/preview-2026-11-23_12-33-11.mp4`
- **Template:** creamstack
- **Verdict:** **PASS_WITH_WARNINGS**

## Fonts
| Role | File | Licence |
|---|---|---|
| Headlines, hook, CTA | .tools/fonts/dm-sans/DMSans-Bold.ttf | SIL OFL 1.1 |
| Supporting text, UI labels, cards, overlays | .tools/fonts/satoshi/Satoshi_Complete/Fonts/OTF/Satoshi-Bold.otf | ITF Free Font License 2.0 (commercial use incl. video allowed; files never redistributed or committed) |
| Subtitles | approved style (Segoe UI), unchanged | system font |

Text is rendered into the video frames, so the Reel looks identical on every device. No font file is needed or
shipped with the video.

## Video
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
| frozen_frames | warn | longest 3.133333 s (check in visual review if planned) | probe |
| silence | pass | longest 0 s | probe |
| export_integrity | pass | 0 decode error line(s) | probe |
| subtitles | pass | 10 cues, max sync offset 0.000 s: readable, synced to the voice track | probe |
| text_readability | pass | DM Sans Bold 104 px hook/96 px CTA; Satoshi Bold 40-56 px labels; ink #0F172A on white (17.9:1); emphasis #0062CC (5.8:1); subtitles boxed | visual |
| safe_zones | pass | logo at y 300, text between y 300 and 1460, subtitles above the bottom UI zone | visual |
| scene_consistency | pass | 6 scenes in storyboard order; no placeholders; narration, subtitles and sound mix byte-identical to the approved versions | visual |
| brand_consistency | warn | brand check pass_with_warnings: logo, colours, proportions and typography pass; open item: CreamStack/Creamstack spelling | probe |

## Brand consistency (`tools/brand-check.mjs`): PASS_WITH_WARNINGS
| Check | Result | Value |
|---|---|---|
| brand_template | pass | creamstack (kit: products/creamstack/brand/brand-kit.json) |
| logo_file_unchanged | pass | products/creamstack/brand/creamstack-logo.png |
| symbol_file_unchanged | pass | products/creamstack/brand/creamstack-symbol.png |
| logo_in_opening | pass | logo 520x62 |
| logo_in_cta | pass | logo 640x76 |
| logo_proportions | pass | max aspect-ratio deviation 0.29% across 2 use(s) (limit 0.5%); scaled uniformly, not redrawn |
| logo_colours_opening | pass | blue 1224 px, pink 530 px, yellow 292 px at 1.20 s (exact logo colours, ±14 per channel) |
| logo_colours_cta | pass | blue 50420 px, pink 861 px, yellow 451 px at 26.94 s (exact logo colours, ±14 per channel) |
| progress_bar_brand_blue | pass | 1600 brand-blue px in the bar region |
| typography | pass | headlines DMSans-Bold.ttf, supporting Satoshi-Bold.otf (hashes match tools/fonts.lock.json; licences present). Subtitles keep their approved style. |
| wordmark_spelling | warn | logo reads 'CreamStack'; on-screen copy uses 'Creamstack' (owner to confirm) |

## Audio (`tools/sound-design.mjs qa`): PASS (mix byte-identical to the approved one)
| Check | Result | Value |
|---|---|---|
| integrated_loudness | pass | -14.4 LUFS (target -14) |
| true_peak | pass | -1.5 dBTP (limit -1) |
| loudness_range | pass | 1.8 LU |
| voice_over_bed | pass | voice is 18.7 LU above music+SFX while speaking (median; 10th percentile 7.4 LU) |
| music_audible | pass | music bed audible under the voice |
| sfx_vs_narration | pass | 13 effects; 12 overlap speech and were attenuated by 6 dB (impact@0s, text_tick@4.354s, bass_hit@5.35s, whoosh@7.28s, bass_hit@11.47s, click@11.77s, notify@12.19s, whoosh@17.11s, blip@17.76s, blip@18.26s, reveal@25.34s, cta_end@26.29s) |
| sudden_volume_changes | pass | none outside planned hits |
| unwanted_gaps | pass | no silence over 0.4 s inside the Reel |
| sync_with_visuals | pass | events planned from the same timeline the renderer uses (scene starts + animation entrance times); video 28.67 s, mix 28.67 s |
| mix_duration | pass | 28.64 s |
| voice_unchanged | pass | content/2026-11-23-creamstack-v2-warmest-leads/assets/voice-ai.wav |
