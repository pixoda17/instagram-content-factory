# Implementation plan: Phase 1 (animation-first production, test fixes, hooks, voice auditions)

Date: 2026-11-23 · Scope: Phase 1 only. Phase 2 (Creamstack Reel V2) starts only after the owner approves a hook
and a production voice.

## Inspection summary
- Git is clean (11 commits). No `approval.md` anywhere, so there are **no approved videos**.
- Existing media for run-001:
  - `output/animatic.mp4` (preserved, hash-checked);
  - one preview in `output/previews/`;
  - AI voice `assets/voice-ai.wav` (35.96 s, en-IN-PrabhatNeural).
- 69/71 tests pass. The two failures copy *live* run-001 files that the AI-voice work changed on purpose:
  - `assets.test.mjs` → the voice is now AI-selected, but the copied package has no voice manifest;
  - `subtitles.test.mjs` → the storyboard is now re-timed to the voice.
- The pipeline requires a screen recording for every non-`text_card` scene (`tools/lib/assets.mjs`). There is no
  animation scene type.
- The storyboard schema belongs to the `reel-builder` skill, so it is **not** changed (no skill edits without
  skill-evolution approval).

## Steps
1. **Tests:** add `tests/fixtures/run-001/storyboard.original.json`, a copy of run-001's storyboard from commit
   22a054f (before the AI voice). Point the two tests at it. The assertions stay unchanged.
2. **Animation-first:**
   - `assets.json` scenes get an optional `animation` block: kinetic_text, ui_mockup, dashboard_cards, workflow,
     counter, brand_reveal, cta.
   - A scene with an animation needs no recording.
   - Recordings stay optional and fully supported (`file` wins when both are set).
   - Animations are rendered with FFmpeg only: layered rounded cards, eased motion, and kinetic text timed to the
     voice's word timings.
   - Mockups and diagrams show an "Illustrative" label.
   - Text in animations must be the approved script/overlay text or verified product facts. `counter` requires a
     verified fact ID and its exact value.
3. **Docs:** VOICE.md, VIDEO-PRODUCTION.md, TESTING.md, CHANGELOG.md, written from the code as it is.
4. **Hooks:** 15 scored hooks + top-3 in `research/2026-11-23-creamstack-v2-hooks.md`. Trend notes only from
   permitted sources, clearly labelled.
5. **Voices:** list the Edge voices actually available. Render auditions of one short script (current + alternative
   EN/TA voices, plus Creamstack pronunciation variants) in `research/voice-auditions/`. Defaults stay unchanged.
6. Full test suite, commit, report, **stop for approval**.

## Not done in Phase 1
- No V2 run.
- No change to the default voices.
- No publishing.
- No new dependencies.
