# "The shortlist is written before you arrive": storyboard, copy and production plan

Concept approved by the owner on 2026-11-25 ("#1 Shortlist (winner)"). Research and ideas are in
`research/2026-11-25-trend-research.md`, `research/2026-11-25-reel-ideas.md` and
`research/2026-11-25-animation-trend-board.md`.
**Status: preview for review. Not approved and not published.**

- Format: 1080×1920 at 30 fps, 34.07 s.
- Voice: AI voice (edge-tts en-GB-RyanNeural, as for the previous Reel).
- Renderer: Remotion studio with React Three Fiber.

## 1. Scene-by-scene storyboard

Times are taken from the real voice timing. "Cam" is the 3D camera; "Tx" is the transition into the next scene.

| # | Time | Voiceover | On-screen text | 3D objects | Card animation | Camera | Transition out | SFX |
|---|---|---|---|---|---|---|---|---|
| 1 Hook | 0.00–4.21 | "By the time a buyer talks to you, they've usually already picked a favourite." | Word-synced caption; "favourite." in blue; logo top left | Frosted shortlist card (3 rows, top row yellow) over a receding 10-month timeline | Card is already on screen at frame 0 (thumbnail); a "favourite" stamp slams onto it at the word | Slow push-in, 9.5 → 7.8 units | Zoom-through | reveal, slam on "favourite" |
| 2 Context | 4.21–10.59 | "New research from 6sense: on an average ten-month journey, buyers don't contact sellers until month six." | Caption; header "// ten-month journey", 1/5 | 10 month discs on a track; seller pin; extruded DM Sans "6" | Months 1–5 light up from "journey" to "month"; the seller pin drops onto month 6 at "six"; the "6" rises | Dolly along the track from month 1 to month 6 | Diagonal wipe (blue) | whoosh, draw, pop on "six", slam |
| 3 Proof | 10.59–18.05 | "That early favourite wins 82% of deals. And 92% of winners were on the day-one shortlist." | Caption ("82%" and "92%" emphasised); source line "Source: 6sense, 2026 B2B Buyer Experience Report (Nov 2026)" | Extruded blue "82%", then ink "92%"; small shortlist card | 82% rises, then leaves; 92% rises; shortlist card rises; top row highlights at "day-one" | Slow drift, 9.5 → 8.2 | Zoom-through | slam per number, tick on "day-one" |
| 4 Tension | 18.05–22.80 | "So outreach isn't where their search starts. It's where you're tested." | Caption ("tested." emphasised); "Illustrative" | Shortlist card; flying envelope card | Envelope arcs in on "outreach" and lands on the list; a scan line passes over it at "tested" | Slight orbit left | Blinds | whoosh, swing, pop, draw |
| 5 Value | 22.80–26.67 | "Reach the right people early, with messages built on what they've shared." | Caption ("right people" emphasised); lead card chip "Decision-makers", tick "right people"; steps "What they've shared" → "First line" | — (2D editorial layer) | Lead card enters; tick at "right people"; two-step workflow draws | Static | Diagonal wipe (pink) | whoosh, pop, pop, draw |
| 6 Product | 26.67–31.66 | "Creamstack helps you find decision-makers and write first lines from their recent posts." | Caption ("decision-makers" emphasised); header "// creamstack"; "Illustrative" | 3D laptop with an illustrative list; two floating "Lead" cards ("Decision-makers", "First line") | Laptop opens; cards float in front of the screen | Slow pull-in with orbit | Zoom-through | whoosh, reveal |
| 7 CTA | 31.66–34.07 | "Save this for your next campaign." | Caption ("Save" emphasised); official logo; "Save" button | Timeline returns at the bottom (loop back to the opening) | Logo reveal; Save button pressed by the cursor | Pull-out | End | whoosh, reveal, click |

**Music direction:** an original, quiet bed made in the project by `tools/sound-design.mjs`. It ducks under the voice and swells slightly at the CTA. No licensed or downloaded music.

## 2. Voiceover and on-screen copy (88 words)

1. By the time a buyer talks to you, they've usually already picked a favourite.
2. New research from 6sense: on an average ten-month journey, buyers don't contact sellers until month six.
3. That early favourite wins 82% of deals. And 92% of winners were on the day-one shortlist.
4. So outreach isn't where their search starts. It's where you're tested.
5. Reach the right people early, with messages built on what they've shared.
6. Creamstack helps you find decision-makers and write first lines from their recent posts.
   - "find decision-makers" is fact F-CS-003; "first lines from recent posts" is fact F-CS-008.
7. Save this for your next campaign.

Claims check: `06c-claims.json`, verdict **pass**.
- The statistics are quoted from the 6sense 2026 B2B Buyer Experience Report (findings blog, 2026-11-05), and the source is on screen.
- The Reel makes no claim that Creamstack gets a vendor onto a shortlist.

**Audio-only pronunciation** (subtitles are unchanged):
- "Creamstack" is spoken as "Cream stack".
- "outreach" is spoken as "out-reach".

## 3. Production plan (as built)

| Step | Tool | Output |
|---|---|---|
| Script, claims and storyboard | reel-scripter, claims-guard, reel-builder | `06-script.json`, `06c-claims.json`, `storyboard.json` (validated) |
| Voice | `tools/ai_voice.py` (Ryan) | `assets/voice-ai.wav`, 34.07 s |
| Captions | `tools/subtitles.mjs build` / `check` | `subtitles/` (word-aligned to the voice) |
| 3D components | `studio/src/library/shortlist.tsx` | Timeline3D, Extruded3DText, ShortlistCard3D, MessageFlight3D |
| Composition | `studio/src/compositions/ShortlistReel.tsx` | 7 scenes driven by the voice keys |
| Sound | `tools/motion/sfx-mix.mjs` | 23 SFX on animation events plus the music bed: `studio/mix.wav` |
| Render | `node tools/studio-reel.mjs <run> --composition ShortlistReel` | Remotion render, then FFmpeg finish (H.264 yuv420p, AAC, faststart) |
| QA | `tools/motion/qa-motion.mjs` and contact sheets | `qa-report-studio.json`, `qa-report.md` |

- Render time is about 2.5–3 minutes per pass on this PC.
- Next steps after the owner's approval:
  1. Final render (`--final`).
  2. caption-hashtags.
  3. content-audit.
  4. `check-package`.
  5. approval.md, written only from the owner's own words.
