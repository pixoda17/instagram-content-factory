# Project changelog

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
