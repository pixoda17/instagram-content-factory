# Reel V2: sound design (preview, not final)

## Narration
- **Voice:** `en-IN-PrabhatNeural`, the unchanged default. Script words are exactly the approved V2 script.
- **Delivery tuning** (`voice-script.txt`):
  - hook lines at +3% rate;
  - a 0.12 s extra beat before "They're in the comments.";
  - a short breath between the two halves of scene 5.

  A +2 Hz pitch lift was tried and **rejected**: whisper heard "warmest" as "war must".
- **Result:**
  - 28.67 s;
  - voice check PASS: no clipping, no pause over 1.2 s, English pace 2.56 words/s;
  - whisper transcribes every word correctly, including "warmest" and "Creamstack";
  - subtitles: 10 cues, 100% of the script, within 0.012 s of the speech onsets measured in the audio.
- **Timing:** scenes are re-timed to the generated voice (30.8 s estimate → 28.67 s). Nothing was sped up or cut.

## Sound-effect plan

Effects are planned from the same timeline the renderer uses: scene starts after re-timing, animation entrance
times, and spoken-word times. An effect whose loud part overlaps a spoken word is turned down by 6 dB.

| Time | Effect | Level | Visual anchor |
|---|---|---|---|
| 0.00 s | impact | -11 dB (−6 dB, under speech) | hook appears (scene 1 starts) |
| 4.35 s | text_tick | -18 dB (−6 dB, under speech) | emphasis word "comments." appears (spoken at 4.35 s) |
| 5.35 s | bass_hit | -15 dB (−6 dB, under speech) | story beat line (scene 2 starts) |
| 7.28 s | whoosh | -19 dB (−6 dB, under speech) | slide_left transition into scene 3 |
| 11.47 s | bass_hit | -13 dB (−6 dB, under speech) | solution reveal (scene 4 starts) |
| 11.77 s | click | -21 dB (−6 dB, under speech) | app window lands |
| 12.19 s | notify | -21 dB (−6 dB, under speech) | row 2 highlights |
| 17.11 s | whoosh | -19 dB (−6 dB, under speech) | slide_left transition into scene 5 |
| 17.41 s | riser | -19 dB | workflow starts building |
| 17.76 s | blip | -22 dB (−6 dB, under speech) | step 1 connects to step 2 |
| 18.26 s | blip | -22 dB (−6 dB, under speech) | step 2 connects to step 3 |
| 25.34 s | reveal | -15 dB (−6 dB, under speech) | brand reveal (scene 6 starts) |
| 26.29 s | cta_end | -15 dB (−6 dB, under speech) | Save button appears |

- 13 effects in 28.67 s. One whoosh per story transition only (2 in total); no sound on every card.
- Every effect is **original**, synthesised in this project with FFmpeg (`tools/sound-design.mjs`, `SFX`). There
  is no third-party audio and no licence needed.

## Music
- **Original 112 bpm bed** in Am–F–C–G, generated in-project (`musicExpression`):
  - soft pad from the hook;
  - pulse from the problem beat (5.35 s);
  - hats and an arpeggio from the solution reveal (11.47 s);
  - resolves and swells at the CTA (25.34 s), then fades out.
- **Licence:** owned by the project; no third-party material. No commercial songs or downloads.
- **Quality:** it's a simple synthesised bed, not a produced track. To use a professionally produced royalty-free
  track instead, put a file you are licensed to use in `content/2026-11-23-creamstack-v2-warmest-leads/assets/`, record its licence here, and I'll mix it in
  through the same ducking chain.

## Mix
- **Chain:** voice two-pass loudnorm → music +1 dB with sidechain ducking (ratio 4, release 400 ms) + SFX → limiter (−1.5 dBFS) → two-pass loudnorm to −14 LUFS.
- **Stems for QA:** `assets/sound/stem-voice.wav`, `assets/sound/stem-bed.wav`.
- **Mixed audio preview:** `assets/sound/mix.wav`. The renderer uses it only while it matches this exact voice file.

## Audio QA (all checks ran on 2026-11-23)

Verdict: **PASS**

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

**Not measured automatically:** subjective quality (musical taste, effect choice). Please listen to the previews.
