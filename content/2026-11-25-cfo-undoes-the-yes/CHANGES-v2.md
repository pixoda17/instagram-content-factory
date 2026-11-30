# v2: multi-channel lead discovery (feedback of 2026-11-26)

The feedback was: "One point can be added: LinkedIn, email and also find direct phone numbers."

| | |
|---|---|
| Status | **READY FOR OWNER APPROVAL. Not approved, not published.** |
| Final video | `output/reel.mp4`: 46.4 s, 1080×1920, 30 fps |
| Earlier versions | Previous final renders are in `output/versions/`; v1 run files are in `versions/v1/` |

## What changed

| | v1 | v2 |
|---|---|---|
| Length | 37.9 s | 46.4 s: +8.5 s for the requested message and a 1 s hold so the profile can be read |
| Scenes 1–5 (hook to "cost, risk, payback") | — | Unchanged: same audio, same animation |
| Product scene | One scene: search "decision-makers", Seniority filter, LinkedIn and Email chips | Two scenes (6 and 7, below) |
| CTA | — | Unchanged audio and animation, now scene 8 |

**Scene 6 (28.6–33.65 s).** "Finding the right prospect is only the beginning. You also need the right way to reach them."
- A Prospect card appears in the centre with an "only the beginning" tag.
- It slides down, and three dashed "?" contact slots draw on above it.

**Scene 7 (33.65–42.3 s).** "Creamstack helps you find decision-makers on LinkedIn, plus professional emails and available business phone numbers, in one lead profile."

| Card | Text | Entrance |
|---|---|---|
| **LinkedIn** | Find the right decision-makers. | Slides in |
| **Email** | Discover professional email contacts. | Drops in like a notification, with a badge |
| **Phone** | Find available business contact numbers. | Pops in while the phone icon rings |

- Each card connects into one **Lead profile** with the fields Company, Job title, LinkedIn, Email and Phone.
- Each field fills with a placeholder bar and a check as its card connects, and the profile pulses on "one lead profile".

## ElevenLabs narration

- Only the new lines were generated: Dan, `eleven_v4`, one take, 260 credits.
- The approved take is kept for beats 1–5 and the CTA. The new take is spliced in at measured silences, with its loudness matched (−1.5 dB) and short fades at each seam.
- Whisper heard all 117 script words, and every caption starts within 0.26 s of the speech.
- No Edge TTS or other fallback was used.
- **Credits:** 1,456 of the 10,000 free monthly characters are now used.
- **Record:** `assets/voice-elevenlabs-v2.json`.

## Claims: what was deliberately not said

- **"Direct" phone numbers.** Fact F-CS-027 is marked *needs evidence*. The only verified fact is the generic "phone" field in lead enrichment (F-CS-004). So the card says **"Phone · Find available business contact numbers"**, and the narration says "available business phone numbers". That wording doesn't suggest every prospect has a number.
- **Email "verification".** F-CS-021 ("95%+ verified emails") is marked *needs evidence*. So the copy says "Discover professional email contacts" and never "verified".
- **No contact data on screen.** The profile shows placeholder bars only: no names, emails or numbers, real or invented.
- **No third-party logos.** The LinkedIn, mail and phone icons are generic shapes, and the UI is labelled **Illustrative**.
- **"Direct Phone".** I can change the card to this once you confirm, with product evidence, that Creamstack returns direct numbers (F-CS-027).

## Fixes during review

1. **Phone icon:** it read like a bone, so it was redrawn as a mobile phone.
2. **Email badge:** it sat on the connector, so it moved onto the mail icon.
3. **Scene 6 layout:** the top half was empty for 3.5 s. The Prospect card now starts in the centre and slides down when the slots appear.
4. **Ghosted text:** "Prospect" showed through the new profile at the S6 to S7 fade. The card now shrinks away just before the fade.
5. **Cursor:** the end scene's cursor appeared over the fading profile. It now comes in after the fade.
6. **Profile edge:** the profile's pulse touched the "Illustrative" label, so the profile was shortened slightly and the pulse softened.
7. **Mixer safety:** the mixer silently mixed without music when given a music file that doesn't exist. It now stops with an error (`tools/motion/sfx-mix.mjs`).

## QA

- **Video and audio:** 1080×1920, 9:16, 30 fps, 46.4 s, H.264 + AAC with faststart; −14.3 LUFS, peak −1.5 dBFS; no black frames, frozen frames, long silences or decode errors.
- **Text:** every drawn text comes from the approved script or overlays, with a minimum size of 28 px.
- **Brand:** fonts are hash-checked, and the logo keeps its proportions with its colours checked.
- **Captions:**
  - 16 cues covering 100% of the script;
  - every cue starts within 0.26 s of the speech, and starts more than 0.2 s off count as a warning;
  - one cue is fast at 22.6 characters per second, also a warning.
- **Frames inspected:** contact sheets at 23 timestamps, including the middle of every new transition.
- **Verdicts:**
  - script claims, caption claims and content audit: pass;
  - `qa-report.json`: pass with warnings;
  - `check-package`: READY_FOR_APPROVAL;
  - `npm test`: 102 of 102 pass, and `check-skills` is OK.

**Engine change:** I added generic `mail` and `phone` icons to the 2D engine (`tools/motion/engine.js`).

## Still open (owner decisions)

1. **Direct phone numbers:** confirm F-CS-027 if you want the card to say "Direct Phone".
2. **ElevenLabs licence:** commercial use on the free plan is still unconfirmed.
3. **Length:** the Reel is now 46 s. Removing beat 4 would bring it to about 43 s.
4. **Accent:** Dan has an American accent, which was your choice.
