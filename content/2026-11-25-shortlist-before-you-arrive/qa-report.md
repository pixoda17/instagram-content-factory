# QA report: final `output/reel.mp4` (sha256 24d973b5…)

Date: 2026-11-25. Measured with `tools/motion/qa-motion.mjs`; raw results are in `qa-report-studio.json`.
Final QA: `qa-report.json` (video-qa, validated) and `qa-report-final.json` (motion QA).
**Verdict: PASS with warnings. Package check: READY_FOR_APPROVAL.**

## Measured checks

| Check | Result | Status |
|---|---|---|
| Resolution / aspect | 1080×1920, 9:16 | PASS |
| Frame rate / duration | 30 fps, 34.07 s | PASS |
| Codecs | H.264 yuv420p + AAC, faststart | PASS |
| Loudness | −14.2 LUFS, peak −1.5 dBFS | PASS |
| Black frames / frozen frames | none (longest 0 s) | PASS |
| Decode errors | 0 | PASS |
| Fonts | DM Sans Bold/Medium and Satoshi Bold/Medium/BoldItalic loaded (hash-checked, different from the fallback font) | PASS |
| Logo | uniform scale (max deviation 0.010 %); brand colours present at 1.20 s and 33.08 s | PASS |
| Captions | 88 words, aligned to the voice; one cue at 20.9 chars/s | PASS / WARN |
| SFX | 23 sounds, all on animation events | PASS |
| Text check | every drawn text comes from the approved script or is a generic UI word; minimum 28 px | PASS |
| Project tests | `npm test`: 102 tests, 102 pass; `check-skills` OK | PASS |

## Visual review

- Contact sheets were checked at 0.0, 2.0, 4.0, 8.0, 12.4, 15.5, 20.0, 24.0, 28.5, 30.5 and 33.9 s.
- Frame 0 is not empty: logo, shortlist card and timeline are visible, so it works as a thumbnail.
- Fixed during review (preview and final passes):
  - The seller pin crossed the caption while it dropped (9.9 s). It now drops from lower.
  - The left product card touched the frame edge at 30–31 s. The camera move was reduced.
  - The extruded "6" was close to the right edge. It now sits inside the safe area.
  - A ghost shortlist card appeared under "82%". It is gone.
  - The hook caption overlapped the card. It now has space.
  - The product cards showed their backs and touched the caption. They now float in front, larger, below the caption.

## Warnings for the owner

1. The AI voice may sometimes say "Creme stack" (a known edge-tts variation). Please listen to scene 6.
2. "6sense" sounds like "six cents" when spoken, which is correct for the brand. The on-screen caption spells it correctly.
3. Caption cue 2 is fast (20.9 chars/s, above the 20 limit). This is a warning only.
4. The 3D shortlist card looks slightly grey under the scene lighting.
5. Sound-reactive animation from the trend board is not implemented.
6. The previous final is kept in `output/versions/` (two earlier final renders, superseded by the fixes).
7. Not done: owner approval and publishing. Both are the owner's decisions.
