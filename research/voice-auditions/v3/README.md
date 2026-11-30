# Reel V2 voice auditions — round 3 (owner did not approve Prabhat)

Status: **auditions only.** The production voice (`config/voice.json`, `assets/voice-ai.wav`) is unchanged until the
owner chooses. Every audition reads the **exact approved V2 script** (65 words, Hook #11), no rewording, no
per-line speed tricks, default rate and pitch. Engine: edge-tts 7.3.1 (free, no account, no cloning).

- Raw files: `v3-<voice>.wav` (as generated, 48 kHz mono). **Listen to `listen/`** — the same takes
  loudness-matched to −16 LUFS so no voice sounds "better" just because it is louder.
- Spec: `audition-spec.json`; measurements: `audition-report.json`.
- Audio-only pronunciation hint: "Creamstack" is sent as "Cream stack" (subtitles keep "Creamstack").
- Pronunciation check: each take transcribed with whisper.cpp base.en and aligned word by word to the script.

## Honest limit on "Indian English"
Edge TTS has exactly **one** Indian-English male voice: `en-IN-PrabhatNeural` (the one you rejected). There is no
other Indian male English voice in the free set. The shortlist below is therefore the most natural, clear,
premium-sounding male voices available; `en-SG-WayneNeural` (Singapore English) is the closest to a South-Asian
cadence. Re-tuning Prabhat is still possible if you prefer the accent over the delivery.

## Shortlist (word-perfect in whisper)

| # | File (listen/) | Voice | Length | Pace | Whisper match | Character |
|---|---|---|---|---|---|---|
| **A** | `v3-brian.wav` | en-US-BrianNeural | 24.2 s | 2.7 w/s | **100 %** | Warm, conversational, confident; least "announcer". |
| **B** | `v3-ryan-gb.wav` | en-GB-RyanNeural | 26.7 s | 2.4 w/s | **100 %** | British, calm authority, very crisp consonants; premium B2B feel. |
| **C** | `v3-wayne-sg.wav` | en-SG-WayneNeural | 30.3 s | 2.1 w/s | **100 %** | Asian-English cadence, clear and unhurried; slowest — reel would run ~31 s. |

## Also generated (not shortlisted)

| File | Voice | Length | Whisper | Why not shortlisted |
|---|---|---|---|---|
| `v3-andrew.wav` | en-US-AndrewNeural | 22.4 s | 97 % | Heard as "Creme Stack" twice even with the hint; fastest. |
| `v3-andrew-ml.wav` | en-US-AndrewMultilingualNeural | 23.8 s | 97 % | Same "Creme Stack" issue. |
| `v3-christopher.wav` | en-US-ChristopherNeural | 27.9 s | 97 % | "Creme Stack"; deeper, more formal. |
| `v3-guy.wav` | en-US-GuyNeural | 27.1 s | 98 % | "and" heard as "in"; more promo-style energy. |
| `v3-steffan.wav` | en-US-SteffanNeural | 25.9 s | 97 % | "Creamstack's Save" blurred to "cream stacks say". |
| `v3-thomas-gb.wav` | en-GB-ThomasNeural | 27.0 s | 97 % | Expanded "They're" to "They are" in whisper; quieter, flatter. |

## Recommendation (ai_interpretation — your ears decide)
**A, Brian** for the most human, natural B2B delivery at a good Reels pace; **B, Ryan** if you want a more premium,
authoritative tone. Whisper accuracy is a proxy for clarity, not for how natural a voice sounds.

After you choose: the chosen voice becomes the production voice (config + schema change, recorded in the changelog),
the narration is rebuilt per scene, subtitles re-synced to its word timings, scenes re-timed, sound design rebuilt,
and only then the final render.
