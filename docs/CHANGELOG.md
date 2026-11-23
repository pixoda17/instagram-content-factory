# Project changelog

## 0.13.0 — 2026-11-23 — Brand fonts
- Downloaded DM Sans (Bold, Medium; OFL 1.1; checksums verified against GitHub) and Satoshi (Fontshare zip; ITF
  FFL 2.0) into `.tools/fonts/` on D: (git-ignored). Sources, licences and hashes are in `tools/fonts.lock.json`.
- Templates gained typeface roles. The `creamstack` template uses DM Sans Bold for headlines/hook/CTA and Satoshi
  Bold for supporting text and UI labels. Files are used as-is, with no conversion.
- The typography brand check now verifies the fonts used, their hashes and licences.
- New Bright preview with brand fonts + QA. Narration, subtitles and sound are byte-identical. 84 tests.

## 0.12.0 — 2026-11-23 — Creamstack brand kit and branded Bright preview
- Brand kit from the owner's official logo:
  - exact colours sampled from its pixels;
  - logo and symbol verified pixel-identical to the website and VSL assets;
  - typography read from the website (Satoshi / DM Sans).
- New `creamstack` brand template. Animations use the official logo in the opening and the CTA (uniform scaling
  only) and cycle the logo colours.
- New `tools/brand-check.mjs` (measured brand consistency).
- Branded V2 Bright preview + QA report. Narration, subtitles and sound mix are unchanged.
- 83 tests.

## 0.11.0 — 2026-11-23 — Reel V2 voice, sound design and previews
- `ai_voice.py`: per-line delivery (`EN[rate=..]:`, limited to ±12%) and `PAUSE:` lines; words are unchanged.
- V2 auditions (6 voices/variants, identical script) + report. Recommendation: keep en-IN-PrabhatNeural.
- V2 narration (28.67 s), voice-synced subtitles (≤ 0.012 s onset offset), scenes re-timed to the voice.
- New `tools/sound-design.mjs`: original SFX + original music bed, event plan from the render timeline, ducked mix,
  audio QA (all checks pass for V2). The renderer uses the premix while the voice matches.
- Templates: readable `accent_text`; new neutral `bright` template.
- V2 previews (default and bright) + video QA report. Brand consistency fails until the brand kit arrives.
- 79 tests.

## 0.10.0 — 2026-11-23 — Animation-first production, V2 preparation (Phase 1)
- Fixed the 2 failing tests with an independent fixture (`tests/fixtures/run-001/storyboard.original.json`).
- Animation-first scenes in `assets.json`: kinetic_text, ui_mockup, dashboard_cards, workflow, counter, brand_reveal,
  cta. Recordings are now optional.
  - Text is checked against the approved script and verified facts.
  - Conceptual UI is labelled Illustrative.
  - Counters require verified facts.
- Added `tools/voice_audition.py` and 10 auditions (`research/voice-auditions/`). Default voices are unchanged.
- Added the V2 hook evaluation: `research/2026-11-23-creamstack-v2-hooks.md` (15 scored hooks, top 3, sourced
  trend notes).
- Docs: rewrote VOICE.md from the implementation; added animation-first and voice-option sections to
  VIDEO-PRODUCTION.md.

## 0.9.0 — 2026-11-23 — AI voice (edge-tts)
- See docs/VOICE.md. Skill `creamstack-ai-voice` added; 23 skills.

## 0.8.0 — 2026-11-23 — Real-footage pipeline: asset manifest, final/preview modes, motion design
- Added the `assets.json` manifest and `tools/assets.mjs` (init / check / apply). The per-scene checklist names
  exactly what is missing or wrong.
- Final render:
  - refuses placeholders and lists each scene that needs a recording;
  - requires the voice and voice-aligned subtitles;
  - versions an older `reel.mp4` instead of overwriting it.
- Preview renders go to `output/previews/`; `animatic.mp4` is never overwritten.
- New layouts: framed (rounded card, shadow, gradient) and fill (focus crop). Eased zooms and pans, privacy blur,
  text fade/rise, boxed subtitles, progress bar, end-card recap of the script's steps. All of these live in the
  template.
- run-001: transitions smoothed, `assets.json` and recording guide written. Scenes 1–7 and the voice are still
  missing.
- 65 tests.

## 0.7.1 — 2026-11-23 — whisper.cpp installed; sync verified on real audio
- Installed whisper.cpp b5454 and `ggml-base.en` (owner approved), with SHA-256 verified and pinned; 164 MB on D:.
- Fixed: the binary finder picked the deprecated `main.exe` stub; it now prefers `whisper-cli.exe`.
- Alignment now handles hyphenated words, both split and joined.
- Added an independent sync check against speech onsets that FFmpeg measures in the voice file.
- Added `tools/retime.mjs`, which fits scene durations to the spoken beats.
- Voice loudness is now normalised in two passes (linear, natural dynamics).
- 60 tests, none skipped.

## 0.7.0 — 2026-11-23 — Phase 5 (part 2): voice-synced subtitles, templates, package gate
- `tools/subtitles.mjs` (transcribe / build / check):
  - subtitle text comes from the approved script, timing from the recorded voice via whisper.cpp;
  - refuses recordings that differ from the script;
  - mobile readability rules.
- whisper.cpp and the `base.en` model are prepared in `setup-tools.mjs` with pinned SHA-256s, but **not downloaded**
  (awaiting owner approval).
- `templates/video/default.json` and its schema hold all visual settings (neutral, not brand-specific).
  `render.mjs` reads templates, burns voice-synced subtitles, and verifies the original voice file is unchanged.
- `probe-video.mjs --subtitles` adds the subtitle check to QA.
- `tools/check-package.mjs`: per-Reel deliverables gate (incomplete / ready for approval / approved /
  invalidated).
- Run 001: caption package (3 variants, 9 hashtags, cover text, first comment, alt text), humanizer pass, claims pass.
- 55 tests.

## 0.6.0 — 2026-11-23 — Phase 5 (part 1): local video production
- Installed FFmpeg 9.1 (owner approved) to `.tools/ffmpeg` on D:, with its SHA-256 verified and pinned
  (`tools/setup-tools.mjs`, `tools/tools.lock.json`).
- Added `tools/render.mjs` (storyboard → vertical MP4, placeholders → animatic), `tools/probe-video.mjs`
  (measured QA checks) and `tools/lib/ffmpeg.mjs`.
- Run 001: script approved, storyboard and shot list written, animatic rendered, QA recorded (fails as expected
  without footage).
- Tests now use `.tmp/` on D: (C: is full). 41 tests.

## 0.5.0 — 2026-11-23 — Phase 3: AI Brain
- Created the `memory/` tree (brand, products, competitors, hooks, scripts, strategies, analytics) and `INDEX.md`.
- Added Creamstack product memory: 30 fact-ID'd entries (20 verified, 10 needing evidence), from the live website
  (rendered in the browser) and the owner's VSL source.
- Added brand, voice, audience and marketing guidelines, with privacy and LinkedIn-terms cautions proposed for owner
  confirmation.
- Added the review of the owner's four Reel ideas: `research/2026-11-23-creamstack-reel-ideas.md`.
- Added `tools/check-memory.mjs` and `tools/lib/memory.mjs`. `validate.mjs` now enforces fact citations
  (`--no-facts` to skip).
- Added 7 tests (33 total).

## 0.4.0 — 2026-11-23 — Phase 2: Claude foundation
- Architecture changed to Claude-only (BLUEPRINT rev. 4, approved by owner 2026-11-23). Rev. 3 is archived at
  `docs/archive/BLUEPRINT-rev3-saas.md`.
- Retired the SaaS code: `packages/db`, `packages/config`, the Garnet/.NET setup script, the pnpm workspace,
  Turborepo and the TypeScript base config. It is preserved in Git commit "Snapshot rev. 3 SaaS foundation and rev. 4 blueprint".
- Added:
  - `.claude/CLAUDE.md` and `.claude/settings.json`;
  - `config/factory.config.json` with its schema (₹0 locks);
  - `shared/` rules, rubrics, the common schema and the skill registry;
  - 22 skills at v0.1.0 (draft), each with SKILL.md, input/output schemas, evaluation cases, fixtures and changelog;
  - `tools/validate.mjs`, `tools/check-skills.mjs`, `tools/append-history.mjs`;
  - 26 tests;
  - docs.
- Dependencies are now only `ajv` 8.20.0 and `ajv-formats` 3.0.1, replacing drizzle, pg, embedded-postgres, zod,
  turbo, typescript, tsx and vitest.
- `.gitignore` now versions `memory/` and ignores large media.

## 0.2.0 — 2026-11-23 — rev. 3 SaaS foundation (superseded)
- Monorepo with Postgres/Drizzle schema and Garnet setup. Retired in 0.4.0.
