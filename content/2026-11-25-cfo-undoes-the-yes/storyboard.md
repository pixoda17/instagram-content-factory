> **Superseded by v2 (2026-11-26):** scenes 6-7 were replaced by the contact-methods scenes and the Reel is now 46.4 s. See CHANGES-v2.md. The text below describes v1.

# "The CFO undoes the yes": storyboard, voice and QA

| | |
|---|---|
| Topic | Idea #1 in `research/2026-11-25-reel-ideas-v2.md` (research in `research/2026-11-25-trend-research-v2.md`) |
| Status | **READY FOR OWNER APPROVAL. Not approved, not published.** |
| Final video | `output/reel.mp4`: 1080×1920, 30 fps, 37.9 s, H.264 + AAC |
| Renderer | Pure 2D Canvas motion engine (`tools/motion`). No 3D anywhere: no isometric component, no 3D studio. |
| Voice | ElevenLabs, details below |

## ElevenLabs voice

| | |
|---|---|
| Voice | **Dan – Friendly, Relaxed & Real**, ID `XA3P1cj7XJexe6Zq0ATX`. American English, middle-aged male; chosen by the owner. |
| Model | `eleven_v4` |
| Settings | Model defaults. The MCP tool exposes no settings, and eleven_v4 has no speed control. Delivery is shaped with the tags `[confident]`, `[short pause]`, `[conversational]` and `[warmly]`. |
| Takes | 1 take, 593 credits |
| Files | `assets/voice-elevenlabs.mp3` (original) and `.wav` (48 kHz mono) |
| Record | `assets/voice-elevenlabs.json` |
| Measured | 36.96 s, all 95 words recognised by whisper, longest pause 0.44 s |

**Samples before production** (in `research/voice-auditions/elevenlabs-2026-11-25/`), 201 credits each:
- Roland
- George
- Dan

**ElevenLabs credits:** 1,196 of the 10,000 monthly free characters used in total.

No fallback provider was used.

## Scene-by-scene storyboard

Times are taken from the narration.

| # | Time | Voiceover | On-screen text | Composition | 2D technique | Transition out | SFX |
|---|---|---|---|---|---|---|---|
| 1 Hook | 0–4.35 | "Your deal got a yes. Then the CFO said no." | Caption · **APPROVED** · **CFO** · **REVERSED** | Deal card with APPROVED already stamped on frame 0. The CFO card slides in from the right. | Slide-in, strike-through drawn on, stamp slam with shake, slow push-in | Lens reveal | whoosh, draw, slam |
| 2 Proof | 4.35–12.75 | "G2 surveyed over a thousand B2B buyers this year. 49% said their CFO reversed a deal the team had already approved." | **49%** · "of buyers: CFO reversed an approved deal" · "B2B buyers" · "CFO" · G2 source line | Big numeral over a circle of buyer icons. At "49%" the coloured area shrinks to 49%. | Pop-in numeral, people grid whose coloured radius animates, connector draw | Diagonal wipe (blue) | draw, pop, slam, pop, draw |
| 3 Insight | 12.75–19.45 | "And finance now joins far more decisions: up from 31% to 46% in a single year." | "Finance involvement" · **31%** · **46%** · "in a single year" · Champion / CFO / Finance chips | Bar chart, with a buying-group row underneath | Chips drop in and pulse; bars fill on the spoken numbers | Push | pop, tick, tick |
| 4 Turn | 19.45–22.2 | "So your champion's yes isn't the finish line." | "Champion" · "finish line" · "Sign-off" | Champion card gets a check. The "finish line" tag slides away onto the Sign-off card. | Keyframed move, dashed connector, rise-in | Push | pop, draw |
| 5 Advice | 22.2–28.6 | "Reach the people who sign off early, and give finance its own reason to agree: cost, risk, payback." | "You" · "CFO" · "Finance" · "early" · **Cost · Risk · Payback** | You card connected to the CFO and Finance cards. Chips stack under Finance. | Connectors draw on, pulse and nod reactions, chips drop in on each word | Diagonal wipe (pink) | pop, draw, 3 × pop |
| 6 Product | 28.6–33.85 | "Creamstack helps you find decision-makers by seniority, then reach them on LinkedIn and email." | "Creamstack" · search "decision-makers" · "Seniority" · "LinkedIn" · "Email" · **Illustrative** | Illustrative app window: typed search, a seniority filter, result rows, then channel chips | Rise-in, typed text with caret, staggered rows | Fade | pop × 6 |
| 7 CTA | 33.85–37.9 | "Save this before your next deal reaches finance." | Official logo · **Save** | Logo reveal, then the cursor presses Save | Logo wipe-reveal, button press | — | reveal, pop, click |

**Music.** An original bed synthesised in the project (`assets/sound/music-bed.wav`). It changes at 4.35 s and 12.75 s, resolves at 33.85 s, is sidechain-ducked under the voice and fades out at the end.

**Mix.** The voice is loudness-normalised and 39 SFX play on the animation events. The result is −14.4 LUFS with a true peak of −1.5 dBFS.

## Fixes made during review

1. **Hook stamps.** REVERSED landed on top of the struck APPROVED, so it was moved below.
2. **49% scene.** The circle, tags and source line touched, so the layout was rebuilt with clear spacing.
3. **Bar chart.** It was empty for its first 3 s. The tracks now appear early, and an odd connector was removed.
4. **Blinds transition.** It threw heavy black bars across the caption and was replaced with a push.
5. **Product scene.** The app window was blank for about 2 s. The result rows now appear on "decision-makers".
6. **Caption sync.** Whisper started "So your champion's…" 0.58 s early. Word starts were corrected to the measured speech onsets, and every caption now starts within 0.17 s of the speech.

Superseded final: `output/versions/2026-11-25-10_55-39/`.

## QA summary

- **Video and audio** (`tools/probe-video.mjs` and `tools/motion/qa-motion.mjs`). All pass:
  - 1080×1920, 9:16, 30 fps, 37.9 s, H.264 yuv420p + AAC with faststart;
  - −14.4 LUFS, peak −1.4 dBFS;
  - no black frames, frozen frames, long silence or decode errors;
  - fonts hash-checked and loaded;
  - logo scaled uniformly, with its colours checked at the opening and the CTA;
  - every drawn text comes from the approved script or overlays, minimum 28 px.
- **Captions:** 13 cues with 100% script coverage, all in sync.
- **Visual review:** contact sheets at 28 timestamps, including the middle of every transition.
- **Verdicts and tests:**
  - `qa-report.json`: pass with warnings;
  - claims for the script and the captions: pass;
  - content audit: pass;
  - `check-package`: READY_FOR_APPROVAL;
  - `npm test`: 102 of 102 pass, and `check-skills` is OK.

## Remaining issues (owner decisions)

1. **Accent.** The narrator is American English. That was your choice of Dan; the original brief asked for Indian English.
2. **ElevenLabs licence.** Commercial use on the free plan is unconfirmed. Please check before publishing.
3. **Sparse areas.** Some scenes leave the lower third empty (y 1450–1560).
4. **Dated numbers.** The G2 figures are from 2026, so do not repost the Reel after the next edition.
