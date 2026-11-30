# Days 8–10 motion plan (publish 4–6 Dec 2026): 9 Reels, 2D only

- **Status: preparation.** Storyboards are written, but nothing has been rendered.
  - **Voice.** The Dan voiceovers are generated under a paid plan with commercial rights.
  - **Timing.** Scenes are timed provisionally at 2.3 words per second, the pace of the approved sample, and re-timed to the real narration before rendering.
- **Renderer.** The Canvas 2D engine (`tools/motion`) for every Reel. The 3D studio is not used.
- **Files.** Each folder has `storyboard.json`, validated with reel-builder. Each was built from that Reel's approved `06-script.json`, after checking its hash.

## Look and feel by slot

| Slot | Background | Accent | Type and motion | Transitions (rotating) |
|---|---|---|---|---|
| A | Cool white with a slow-drifting dot grid | Creamstack blue | kinetic numerals, DM Sans headline | zoom, whip, slide_left, crossfade |
| B | Warm paper with subtle grain | Creamstack blue + one warm highlight | handwritten-feel draw-on lines, DM Sans headline | slide_up, slide_left, whip, crossfade |
| C | Soft blue tint with layered 2D panels (parallax) | Creamstack blue | clean UI-card layout, Illustrative label on product UI | slide_left, zoom, slide_up, crossfade |

**All Reels**
- Brand template: logo, DM Sans headlines and the colour palette.
- Captions are burned in the top zone. Nothing is closer than 90 px to the frame edge.
- Only one focal point per frame.
- Motion: entrances ease out and exits are about half as long.
- Every readable state holds at least 1 s.
- The end card holds 1.2 s.
- Statistics always show their source line. VML figures say "as reported".

## Engine gaps to fill before rendering (generic 2D icons and shapes)

- clock/timer
- calendar

These are small additions to `tools/motion/engine.js`. They will be generic shapes, with no third-party logos. Each is checked on a contact sheet before use.

## Reels

| Folder | Title | Scenes | Est. s | Hero moment (opening) | Engine components | Needs new icon/shape |
|---|---|---|---|---|---|---|
| `2026-12-08-cmos-write-for-ai-readers` | CMOs now write for AI readers | 5 | 43.26 | A web page; a 2D 'reader' beam scans it line by line | ring, card, connector, bubble, icon, logo, button, bigText | — |
| `2026-12-08-make-your-profile-buyer-facing` | Make your profile buyer-facing | 5 | 35 | A message card; a magnifier moves to a profile card (placeholder) | progress, card, connector, bubble, icon, logo, button | — |
| `2026-12-08-same-email-forty-times` | Writing the same email 40 times | 5 | 33.27 | A counter ticks up beside a stack of identical message cards | progress, ring, card, tag, stamp, bubble, icon, logo | — |
| `2026-12-09-is-ai-wrong-about-your-brand` | Is AI wrong about your brand? | 5 | 44.57 | Illustrative chat bubble about 'your company' with a question mark | ring, card, connector, bubble, icon, logo, bigText | — |
| `2026-12-09-one-pager-your-champion-can-forward` | A one-pager your champion can forward | 5 | 36.32 | A closed meeting-room door; your card waits outside | card, bubble, icon, logo, button | clock/timer |
| `2026-12-09-the-deal-died-on-day-four` | The deal died on day four | 5 | 35.88 | Calendar strip; day 4 lights up red | card, tag, connector, bubble, logo | calendar |
| `2026-12-10-ai-and-the-cmos-job` | AI and the CMO's job | 5 | 44.14 | Job card splits; a quarter slides to an 'AI' side | progress, card, tag, connector, bubble, icon, logo | — |
| `2026-12-10-no-case-studies-dont-invent-them` | No case studies? Don't invent them | 5 | 34.57 | A fake quote card gets crossed out | card, tag, strike, icon, logo, button | — |
| `2026-12-10-no-linkedin-login-to-find-leads` | No LinkedIn login needed to find leads | 5 | 34.58 | A lock icon over a generic network icon | card, tag, connector, icon, logo | — |

## Production order once the voice is ready

For each Reel:
1. **Narration.** Generate it in ElevenLabs with Dan. Use one take, the approved sample's tags, and numbers written as digits.
2. **Check the audio.** Transcribe it, check the onsets and measure loudness.
3. **Captions.** Build them with `tools/subtitles.mjs` from the approved script text.
4. **Re-time** the storyboard to the narration, then write the motion spec `motion/reel.json`.
5. **Preview.** Render a preview and review contact sheets at every beat and transition midpoint. Fix and repeat until clean.
6. **Final render.** Then run probe and video QA, the caption package, claims, content audit and `check-package`.
7. **Owner approval** of that Reel.
