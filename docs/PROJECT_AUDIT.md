# Project audit — Instagram Content Factory (2026-11-24)

Phase 1 of the "competitor intelligence & premium Reel factory" upgrade. Everything below was checked in the
repository or by running the tools on 2026-11-24. Nothing was deleted or overwritten.

## 1. Existing architecture (as built)

```
Claude Code (orchestrator) ── 23 skills in .claude/skills (content-factory runs the 14-stage pipeline)
   │                           shared/rules, rubrics, JSON schemas; validate.mjs gates every stage output
   ├── Markdown AI Brain: memory/ (brand, products/creamstack.md = 30 facts, 20 verified; hooks; analytics; runs)
   ├── Research: agent-reach, trend-spotter, reel-analyzer, competitor-teardown, hook-mining (instructions only)
   ├── Voice: tools/ai_voice.py (edge-tts, per-scene, cached, word timings) + voice_audition.py; config/voice.json
   ├── Subtitles: tools/subtitles.mjs (whisper.cpp base.en, script↔voice alignment, onset sync check)
   ├── Timing: tools/retime.mjs (scenes from the voice manifest)
   ├── Sound: tools/sound-design.mjs (original synthesised SFX + music bed, ducking, loudness QA)
   ├── Render A (FFmpeg): tools/render.mjs + lib/animations.mjs + lib/editorial.mjs, templates/video/*.json
   ├── Render B (motion engine, new): tools/motion/ — Canvas 2D in local headless Edge → FFmpeg; sfx-mix; qa-motion
   ├── QA: probe-video.mjs, brand-check.mjs, qa-motion.mjs, check-package.mjs, video-qa + content-audit skills
   └── Instagram: claude.ai connector "Instagram" (third-party Instagram Actions service), @creamstack.io linked
Local tools on D: (.tools/): FFmpeg 9.1, whisper.cpp b5454 + base.en, Python venv (edge-tts 7.3.1), brand fonts.
```

## 2. What is working (verified today)

| Area | Evidence |
|---|---|
| Skills | `node tools/check-skills.mjs` → OK, 23 skills, registry, schemas, fixtures, config valid |
| Memory | `node tools/check-memory.mjs` → OK, 30 facts (20 verified), history chains intact |
| Tests | 90 tests pass (`node --test "tests/*.test.mjs"`), plus 5 new competitor-data tests |
| Voice pipeline | Edge TTS per scene, sandbox builds for auditions, whisper pronunciation checks (round 3: 9 voices) |
| Subtitles | voice-aligned, max offset 0.000 s to aligned words, 0.008 s to measured speech onsets |
| Motion engine | 25 s full Reel V2 preview rendered; QA pass on 1080×1920/30 fps/H.264+AAC, −14.4 LUFS, fonts proven loaded, logo colours + uniform scaling, no blank/frozen frames |
| Instagram | `@creamstack.io` readable (Business account; profile, media, insights) via read-only tools |
| Safety | budget ₹0 in config + schema, publishing `manual`, comment sending disabled, approval gates in skills |

## 3. Incomplete or broken

| # | Finding | Impact |
|---|---|---|
| 1 | **22 paths uncommitted** (motion engine, editorial template, auditions v3, sandbox, reports, tests). | Work could be lost; no reviewable history. |
| 2 | **Two renderers, not integrated.** The motion engine (tools/motion) only makes previews: no `final` mode, no versioning to `output/reel.mp4`, not wired into `reel-builder`, `assets.mjs check`, `check-package.mjs` or `brand-check.mjs` (`qa-motion.mjs` duplicates part of brand-check). | A motion Reel can't pass the package/approval gate yet. |
| 3 | **Duplicated presentation code.** `tools/lib/editorial.mjs` (FFmpeg "editorial" style) is superseded by the motion engine. | Maintenance cost; keep until owner decides (no deletion). |
| 4 | **No production voice the owner accepts.** `config/voice.json` is still `en-IN-PrabhatNeural` (rejected); its schema allows only Prabhat/Valluvar; the `creamstack-ai-voice` skill text names Prabhat. | Final renders blocked on a voice decision + config/schema change. |
| 5 | **Reel V2 package status is stale.** `deliverables.md`/`run.json` say READY_FOR_APPROVAL for the FFmpeg render the owner rejected. | Misleading state; must be updated, not deleted. |
| 6 | **Competitor research has no tooling or data.** `memory/competitors/` is empty; skills assume owner-supplied files. The connector **cannot read other accounts** (no Business Discovery). Public profile and embed pages *are* readable without login (this audit used them). | Research is manual; needs a repeatable, permitted workflow + data schema. |
| 7 | **Instagram connector exposes write tools** (publish, like, follow, DM, comment) in every session. Only `tools/publish-live.mjs` is denied in `.claude/settings.json`. | Accidental write risk. Recommend deny rules for the MCP write tools (needs your approval — config change). |
| 8 | **Docs out of date:** `docs/BLUEPRINT.md` status line, `docs/INSTAGRAM-INTEGRATION.md` ("Phase 6 not built"), `docs/VIDEO-PRODUCTION.md` (no motion engine). | Confusing for future sessions. |
| 9 | Motion engine gaps: no bespoke illustration library (crane-level hero objects), no serif option configured, no data-viz component, no rotation/opacity/direction parameters on every component (partly present), render speed ~6–8 s per video second. | Limits Phase 4 quality targets. |
| 10 | Audio: SFX library is synthesised and small (10 sounds); one original music bed generator. | Sound variety is limited. |

## 4. What needs improvement (for the requested upgrade)

1. One renderer path for premium Reels: motion engine with `final` mode, approval/versioning, package and brand
   checks (keep the FFmpeg renderer for recorded-footage edits).
2. Component library v2 (Part 5 list) with full parameters (timing, position, scale, rotation, easing, opacity,
   direction) and per-component tests.
3. Competitor research workflow: dataset schema + integrity tests (started: `research/competitors/*.json`,
   `tests/competitor-research.test.mjs`), a repeatable "public embed sampling" procedure in `reel-analyzer`.
4. Voice: audition set for the new brief (4+ voices) → owner choice → config/schema update via approval.
5. Typography: optional editorial serif needs a licensed file (download needs your approval).
6. Docs refresh + commit.

## 5. Risks and dependencies

| Risk | Mitigation |
|---|---|
| edge-tts is an unofficial Microsoft endpoint; commercial terms unclear | Keep the recorded-voice path; disclose AI voice; owner decision before publishing |
| Headless Edge is a runtime dependency of the motion engine | Uses the system browser, no downloads; FFmpeg renderer stays as fallback |
| Third-party Instagram connector (app.mcp.ai) with write scopes | Read-only use only; propose deny rules; never act without explicit approval |
| Public Instagram pages may change or start requiring login | Record `blocked_sources`; never use logged-in cookies or scraping tools |
| 8 GB RAM / 2 GB GPU | Canvas 2D + FFmpeg x264 CPU encode; 25 s Reel renders in ~2.5 min; no AI video models |
| C: drive full | All tools, temp, browser profiles on D: (`.tmp/`) |
| Satoshi licence (no redistribution) | Fonts git-ignored; tests assert none are committed |
| Competitors' claims (results, income) are unverified | Stored as "creator's claim"; never reused as facts |

## 6. Recommended implementation sequence

1. **Now (Phase 1):** commit the current work (with your OK), audit + competitor research (this delivery).
2. **Phase 2 – creative direction:** content strategy + visual/voice/typography direction from the research. Approval.
3. **Phase 3 – voice:** 4+ auditions of one approved script, pronunciation-verified, comparison report. Your choice.
4. **Phase 4 – engine:** component library v2, final mode, package/brand integration, component tests.
5. **Phase 5 – style test:** 10–15 s sample vs reference. Approval.
6. **Phase 6 – full production** with the approved voice. **Phase 7 – final QA** + scene-by-scene review. Approval.
7. **Phase 8 – Instagram prep:** caption, hashtags, cover, posting plan. Never publish without explicit approval.
