# Week 1 motion plan (1–7 Dec 2026): 21 Reels, 2D only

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

- shield
- coin
- warning
- pen
- clock/timer
- generic network icon (no LinkedIn logo)
- message composer card
- calendar
- funnel (shape)
- ladder (shape + connectors)
- table/chairs
- gate

These are small additions to `tools/motion/engine.js`. They will be generic shapes, with no third-party logos. Each is checked on a contact sheet before use.

## Reels

| Folder | Title | Scenes | Est. s | Hero moment (opening) | Engine components | Needs new icon/shape |
|---|---|---|---|---|---|---|
| `2026-12-01-know-the-company-not-the-person` | You know the company, not the person | 6 | 37.24 | A company building icon with a row of identical grey people icons and a question mark | progress, card, tag, connector, bubble, search, icon, logo | — |
| `2026-12-01-no-decision-is-the-rival` | 38% of big purchases end in no decision | 5 | 36.31 | Two vendor cards face off; a third card labelled 'No decision' slides between them and both dim | progress, ring, card, tag, connector, icon, logo, button, bigText | shield, coin |
| `2026-12-01-three-questions-who-signs` | 3 questions to find who signs off | 5 | 33.69 | Email reply card from 'Contact'; a pen hovers over a different, greyed-out card | card, bubble, icon, logo, button | coin, warning, pen |
| `2026-12-02-map-an-account-in-four-boxes` | Map an account in four boxes | 5 | 33.27 | A pen draws a 2×2 grid on a clean canvas | progress, dots, card, tag, connector, bubble, icon, logo, button | pen |
| `2026-12-02-start-from-a-website` | Start from a website | 5 | 36.74 | A browser bar with a placeholder domain (example.com) types itself | progress, card, tag, search, strike, icon, logo | — |
| `2026-12-02-twenty-two-people-in-your-deal` | 22 people influence your deal | 5 | 38.05 | Two bright contact cards; twenty dim cards fade in around them | card, tag, connector, bubble, icon, logo, button | — |
| `2026-12-03-decode-job-titles` | Decode job titles | 5 | 38.47 | One title card splits into three cards | card, tag, connector, icon, logo, button | — |
| `2026-12-03-found-them-on-linkedin-now-what` | Found them on LinkedIn. Now what? | 5 | 35.44 | A generic profile card (placeholder) with a pending 'Connect' button | progress, card, tag, connector, icon, logo, button | clock/timer, generic network icon (no LinkedIn logo) |
| `2026-12-03-procurement-now-decides` | Procurement now decides | 5 | 34.57 | A 'Purchase order' card with a stamp; the card flips to read 'Decision-maker' | progress, ring, card, tag, stamp, connector, logo, button, bigText | — |
| `2026-12-04-buyers-choose-what-they-can-defend` | Buyers choose what they can defend | 5 | 45.01 | Two product cards; a shield forms around the second one | progress, card, connector, bubble, icon, logo, bigText | shield |
| `2026-12-04-five-tabs-one-lead` | Five tabs to research one lead | 5 | 36.32 | Five browser tabs stack up and jitter | progress, card, tag, bubble, icon, logo | message composer card |
| `2026-12-04-reach-a-second-contact-politely` | Reach a second contact politely | 5 | 37.18 | A second contact card appears; a dotted line sneaks around the champion card and turns red | card, connector, bubble, search, icon, logo, button | — |
| `2026-12-05-five-more-weeks-after-they-pick-you` | Five more weeks after they pick you | 5 | 38.92 | A 'Preferred' badge lands on a vendor card; a calendar starts flipping weeks | card, tag, connector, icon, logo, button | calendar |
| `2026-12-05-icp-in-four-questions` | Your ICP in four questions | 5 | 38.48 | A crowd of grey dots labelled 'Any business' | dots, card, tag, connector, bubble, search, icon, logo, button | funnel (shape) |
| `2026-12-05-one-channel-isnt-enough` | One channel isn't enough | 5 | 34.13 | An unopened envelope; a LinkedIn-style generic icon glows next to it | card, tag, connector, icon, logo | generic network icon (no LinkedIn logo) |
| `2026-12-06-ceo-or-manager-first` | CEO or manager first? | 5 | 35.87 | An arrow shoots to the top of a ladder and bounces off | card, tag, connector, bubble, icon, logo | ladder (shape + connectors) |
| `2026-12-06-new-category-bigger-group` | New category, bigger group | 5 | 38.04 | A table with chairs; extra chairs slide in | progress, dots, card, connector, icon, logo, button | table/chairs, gate |
| `2026-12-06-target-one-industry` | Target one industry, not everyone | 5 | 35.88 | An endless scroll of mixed company cards | dots, card, tag, bubble, search, icon, logo | message composer card |
| `2026-12-07-ai-sped-up-finding-not-buying` | AI sped up finding, not buying | 5 | 35.02 | Two progress bars: 'Find' races to full, 'Decide' crawls | progress, card, connector, icon, logo, button, bigText | — |
| `2026-12-07-came-across-your-profile` | 'I came across your profile' isn't personal | 5 | 35.43 | The line appears on many identical message cards at once | dots, card, tag, connector, bubble, icon, logo | — |
| `2026-12-07-monday-15-minute-research` | A 15-minute Monday research routine | 5 | 38.48 | A 15-minute timer ring starts | ring, card, connector, search, icon, logo, button | clock/timer |

## Production order once the voice is ready

For each Reel:
1. **Narration.** Generate it in ElevenLabs with Dan. Use one take, the approved sample's tags, and numbers written as digits.
2. **Check the audio.** Transcribe it, check the onsets and measure loudness.
3. **Captions.** Build them with `tools/subtitles.mjs` from the approved script text.
4. **Re-time** the storyboard to the narration, then write the motion spec `motion/reel.json`.
5. **Preview.** Render a preview and review contact sheets at every beat and transition midpoint. Fix and repeat until clean.
6. **Final render.** Then run probe and video QA, the caption package, claims, content audit and `check-package`.
7. **Owner approval** of that Reel.
