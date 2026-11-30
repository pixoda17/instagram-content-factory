# Project changelog
## 0.20.1 — 2026-11-27 — Read-only token verification

- New `tools/publish/check-token.mjs`, used by `publisher.mjs check-token`. It checks:
  - the token's type, validity and expiry, plus the three required permissions, using `debug_token` with the app access token;
  - the Instagram account the token can use, from `/me/assigned_instagram_accounts` or, for Page tokens, from the Page's `instagram_business_account`;
  - whether `IG_USER_ID` matches that account;
  - the publishing quota.
- Secrets are redacted from all output. The command no longer needs `IG_USER_ID` beforehand: it prints the correct ID.
- `.env` was created with empty placeholders only. It is git-ignored.
- Tests: `tests/check-token.test.mjs` (4).
## 0.20.0 — 2026-11-27 — 10-day campaign; Unified Login for the publisher (not live)

- **10-day campaign (27 Nov to 6 Dec 2026, 30 Reels):** `content/calendar-2026-11-27.json` and `config/campaign-2026-11-27.json`. A `content_date_map` points each slot at its approved script. The 30-day files are kept.
- **Nine scripts for days 8–10:** approved, with storyboards.
- **Publisher:**
  - a slot report (`report` command) records every slot, and failed slots are reported, never skipped;
  - critical errors auto-halt the campaign via the KILL file;
  - a gate refuses videos over 25 Mbps or 300 MB.
- **Motion renders:** capped at 20 Mbps peak, with 128 kbps AAC, to meet Meta's Reels spec.
- **Unified Login:**
  - new `tools/publish/meta-auth.mjs` (`login-url`, `listen`, `exchange`) with a one-time `state` check;
  - the code is exchanged for a system-user token server to server, then `/me/assigned_instagram_accounts` is read;
  - `.env` is written, and the secret and token are never printed.
- `meta-client.mjs`: uploads to `rupload.facebook.com` now send `Authorization: OAuth <token>`, as Meta documents. Added `assignedInstagramAccounts()`.
- `check-token` now verifies that `IG_USER_ID` is one of the token's assigned accounts.
- The campaign schema's `login_path` accepts `unified_login`, which the 10-day config uses.
- `.claude/settings.json`: Claude is also denied `meta-auth.mjs`.
- Tests: new `tests/meta-auth.test.mjs`, and the publisher tests now cover the slot report, auto-halt and date map. The runbook is rewritten for Unified Login.
## 0.19.0 — 2026-11-27 — Scheduled Instagram publisher (built, not live)

- New `tools/publish/`:
  - `publisher.mjs`: status, dry-run, check-token, run-slot, verify and insights;
  - `eligibility.mjs`;
  - `ledger.mjs`: hash-chained and idempotent;
  - `meta-client.mjs`: Facebook Login for Business, resumable upload, token redaction;
  - `mock-graph.mjs`.
- Config: new `config/campaign-2026-12.json` and its schema (IST slots 09:00, 13:30 and 19:30; max 3 a day; `dry_run` true; Dan voice lock). `factory.config.schema.json` now allows `mode: "scheduled"` and `tts: "elevenlabs"`. The config values themselves are unchanged.
- `tools/check-package.mjs`: a new `commercial_voice` result. It reports, separately from the package status, whether the voice is ElevenLabs Dan with a paid plan and a confirmed commercial licence. This keeps the CFO Reel's existing approval intact, while that Reel is correctly blocked from publishing.
- `.claude/settings.json`: Claude is denied every live publisher command and `node --env-file`.
- `tools/motion/render-motion.mjs`: silent previews may set `subtitles: null`. Final renders still refuse without voice-aligned captions, and a test covers this.
- Tests: `tests/publish.test.mjs`, 13 tests run against a local fake Graph API.
- Docs: `docs/PUBLISHER-RUNBOOK.md`, plus updates to BLUEPRINT and INSTAGRAM-INTEGRATION.
## 0.18.0 — 2026-11-26 — December campaign preparation (2D)

- 30-day, 90-Reel calendar (`content/calendar-2026-12-01.json`, `memory/content/calendar-2026-12-01.md`), with research in
  `research/2026-11-26-campaign-trend-research.md`.
- Week 1: 21 owner-approved scripts and claims checks, plus 21 storyboards (2D), in `content/2026-12-0[1-7]-*/`. The Dan
  voice sample is approved; it is free-plan test-only audio.
- `tools/motion/engine.js`: 12 generic 2D icons and shapes (shield, coin, warning, pen, clock, calendar, network,
  composer, funnel, ladder, table, gate). No third-party logos. All of them are covered by the engine render test.
- `tools/motion/browser.mjs`: DevTools calls now time out (120 s) and fail when the browser exits or the connection
  closes. Before this, a browser that stopped answering left `npm test` hanging indefinitely.
## 0.17.0 — 2026-11-25 — 3D Shortlist Reel; package gate for animation renders

- New run `content/2026-11-25-shortlist-before-you-arrive` (owner-selected concept #1): 3D components in
  `studio/src/library/shortlist.tsx` (Timeline3D, Extruded3DText, ShortlistCard3D, MessageFlight3D) and
  `ShortlistReel` composition; final `output/reel.mp4` (34.08 s), caption package, claims, audit, QA.
- `tools/check-package.mjs` now also accepts final reports from the motion engine (`reel-motion-report.json`) and the
  studio (`reel-studio-report.json`): same checks (file hash, voice unchanged, voice-aligned captions); previews never count.
- `ProductScene3D` takes an optional `cardY` (default unchanged).

## 0.16.0 — 2026-11-25 — Remotion studio module (3D), vendored skills

- Reference repos audited (`docs/GITHUB_INTEGRATION_PLAN.md`); Remotion used under the Free License per owner statement.
- New `studio/` (Remotion + React Three Fiber) with 14 brand components, `studio/scripts/render.mjs` (local Edge,
  ANGLE, D: temp, font proof, determinism), `tools/studio-reel.mjs` (factory integration), demo Reel run
  `content/2026-11-25-studio-demo`.
- 6 vendored skills with VENDOR.json; `check-skills` validates vendored skills (hashes, licence, no scripts).
- Tests: 101 (new: vendor-skills, studio). Known: production voice occasionally transcribed as "Creme stack" by
  whisper base.en (≈1 in 3 live runs); "Kreem stack" is an equally clean alternative spoken form if the owner hears it.

## 0.15.0 — 2026-11-24 — Production voice, final motion renders, map components

- **Production EN voice is now en-GB-RyanNeural** (owner choice 2026-11-24). `config/voice.json` + schema (Prabhat stays
  allowed for earlier runs); audio-only pronunciation: "Creamstack" → "Cream stack", "One:"…"Five:" → softer pauses.
  The live voice test now reads the configured voices. Note: the `creamstack-ai-voice` skill text still names Prabhat —
  updating an active skill's text goes through the skill-evolution approval flow.
- **Motion renderer `--final`**: writes `output/reel.mp4` + `reel-motion-report.json`, versions any existing reel,
  refuses sandbox voices, captions from a different voice file, missing audio or partial renders (tested).
- **Engine v2 components:** map (draw-on roads/river/districts), pin (drop + pulse), ring (radius keyframes, dashed),
  dots (narrowing audience field), shape, isometric building (grow + fold), icons (building, person, people, target,
  cluster, flag), fixed layer, camera keyframes, lens and fade transitions; all in the live engine test.
- `sfx-mix.mjs --duration`; spec theme overrides; style board; Phase 1 audit + competitor research; Phase 2 creative
  direction; new Reel "5 ways to find better B2B prospects" (final render awaiting approval).

## 0.14.0 — 2026-11-24 — Editorial motion-graphics system

- **Reference analysis:** `docs/REFERENCE_STYLE_ANALYSIS.md` (measured scene-by-scene breakdown of the owner's reference
  Reel, audit of why the FFmpeg renderer looked generic, style-test comparison and remaining gaps). The reference
  file stays local (git-ignored).
- **New renderer:** `tools/motion/` — Canvas 2D engine (`engine.js`) drawn in the locally installed Edge/Chrome in
  headless mode over the DevTools protocol (`browser.mjs`, Node's built-in WebSocket; no packages, downloads or
  network), frames piped to FFmpeg (`render-motion.mjs`). Components: paper texture + marks, header labels with live
  values, voice-timed headline captions with emphasis/strike, characters with reactions, cards/windows, bubbles,
  search field, tags (hanging/swinging), stamps, connectors, progress, cursor, icons, logo reveal, CTA button, big
  text, groups, stage scale; transitions blinds / diagonal wipe / push / dip. Each has t0, dur, x, y, scale, ease,
  style. Text is validated against the approved script; minimum text size 28 px; fonts hash-checked and proven loaded.
- **Sound on animation events:** `tools/motion/sfx-mix.mjs` places the project's own SFX on engine events, ducks the
  original music bed under the voice, normalises to −14 LUFS.
- **Template:** `templates/motion/creamstack-editorial.json` (paper, ink, terracotta structure accent, exact logo colours).
  Satoshi Bold Italic added to `tools/fonts.lock.json` (same verified download).
- **Also in this round:** voice auditions v3 (`research/voice-auditions/v3/`), sandbox voice builds
  (`voice-config.json` only inside a `sandbox/` folder), box-free karaoke subtitles option, libass font-selection proof
  and drawtext font usage in FFmpeg render reports, `creamstack-editorial` FFmpeg template, sound-design mix padded to
  the exact timeline length. Production voice, script, approved files and earlier previews unchanged.
- Tests: 90 (new `tests/motion.test.mjs` incl. a live engine test that renders every component).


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
