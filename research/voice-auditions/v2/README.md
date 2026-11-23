# Reel V2 voice auditions (identical script for every voice)

- **Script:** every audition reads the full approved V2 narration (65 words). These are audition files only.
- **Measurement:** levels are raw. The final mix normalises to −14 LUFS, so loudness differences don't matter.
- **Pronunciation:** checked with whisper.cpp.

## Candidates

The free Edge voice list has only **one Indian English male voice**, `en-IN-PrabhatNeural` (the current default).
The other English male voices have US or Australian accents. Indian English female voices (Neerja) exist but
weren't requested.

| File | Voice | Length | Pace | Loudness / peak | Pronunciation (whisper) |
|---|---|---|---|---|---|
| `v2-1-prabhat-default.wav` | en-IN-PrabhatNeural | 31.75 s | 2.05 w/s | -16.8 / -2 | 100% of words; Creamstack correct |
| `v2-2-prabhat-energetic.wav` | en-IN-PrabhatNeural +5% | 30.24 s | 2.15 w/s | -16.7 / -2.1 | all words correct (whisper split “Creamstack’s” into “cream stacks”) |
| `v2-3-prabhat-measured.wav` | en-IN-PrabhatNeural −4% | 33.07 s | 1.97 w/s | -16.7 / -1.8 | 100%; Creamstack correct |
| `v2-4-andrew-us.wav` | en-US-AndrewMultilingualNeural | 23.42 s | 2.77 w/s | -21 / -4.2 | ⚠️ “Creme” stack; “Save this” heard as “Save us” |
| `v2-5-brian-us.wav` | en-US-BrianMultilingualNeural | 24.14 s | 2.69 w/s | -20.6 / -3.3 | 100% this time (said “Creme-stack” in the first round) |
| `v2-6-william-au.wav` | en-AU-WilliamMultilingualNeural | 23.71 s | 2.74 w/s | -20.6 / -3.5 | ⚠️ “CremeStack”; “They’re” → “They are” |
| `v2-0-prabhat-tuned-delivery.wav` | en-IN-PrabhatNeural, tuned delivery (the V2 narration) | 28.67 s | 2.56 w/s (speech only) | normalised in the mix | 100%; "warmest" and Creamstack correct |

## Recommendation: keep `en-IN-PrabhatNeural`

1. It's the only voice with **natural Indian English pronunciation**, which suits an Indian B2B audience.
2. It's the only one that's **consistently correct** across both audition rounds:
   - Andrew and William say "Creme-stack", and Andrew also changed "Save this" to "Save us";
   - Brian was correct in one round but not the other.
3. The pace is clear and professional. The delivery tuning gives the hook energy without sounding rushed.
4. Changing the voice gives no measurable benefit. The others only *sound different*, and different isn't better.

## Delivery choices applied (same voice, same words)
- Hook at +3% rate, plus a 0.12 s extra beat before the payoff "They're in the comments."
- Pitch lift tried and **rejected**: whisper heard "warmest" as "war must".
- Breath between "Keep the decision-makers." and the rest of scene 5.

## Limits of the free voices
- There's no SSML emphasis or styles through the free endpoint, so emphasis comes from line breaks, pauses and rate.
- I can't judge subjective naturalness. Please listen to `v2-0` against `v2-1`.
