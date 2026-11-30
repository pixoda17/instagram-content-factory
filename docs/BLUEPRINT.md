# AI Instagram Content Factory: Blueprint (rev. 4, Claude-only)

Status: **APPROVED by owner 2026-11-23. Phases 2–3 done; Phases 4–5 in progress (run-001 scripted; FFmpeg render pipeline built).**
Date: 2026-11-23
Supersedes: rev. 3 (SaaS architecture). Rev. 3 is preserved unchanged at [archive/BLUEPRINT-rev3-saas.md](archive/BLUEPRINT-rev3-saas.md).
Budget: **₹0**. This is a permanent constraint until the owner changes it in writing.

---

## 0. Summary

- **What it is:** a folder of Claude Code skills, Markdown memory and a few small local scripts. Claude Code is the workspace, the orchestrator and the AI. There is no app, server, database, queue or cloud host.
- **Who does what:**
  - **Claude** (in Claude Code, on the owner's existing subscription) does the reasoning, research, writing, analysis and orchestration.
  - **Local scripts** (Node + FFmpeg) do the deterministic work: schema validation, frame extraction, rendering, measuring videos, importing analytics and appending to history.
- **Skills:** 22 skills in `.claude/skills/`, coordinated by `content-factory` across 14 stages.
- **Memory (the AI Brain):** plain Markdown in `memory/`, tracked in Git. Verified facts are kept apart from interpretations.
- **Video:** assembled locally with FFmpeg from the owner's own photos and videos, with text, subtitles, motion and optional voice. No paid AI video generation, and AI footage is never claimed.
- **Instagram:**
  - Publishing is **manual** for now: the factory produces a complete, approved package that the owner uploads.
  - **Approved architecture change (owner, 2026-11-27):** a local scheduled publisher (`tools/publish/`, plain Node, no AI). It is run only by the owner's own scheduler and token. Claude is denied its live commands. It stays off until the owner enables it. See `docs/PUBLISHER-RUNBOOK.md`.
  - The official Meta API integration is designed but **disabled**. Mock publishing is used for tests.

---

## 1. Inspection of the existing project (2026-11-23)

Git repo on `main`, **no commits yet**. Everything is untracked.

| Item | What it is | Fits Claude-only? |
|---|---|---|
| `docs/BLUEPRINT.md` (rev. 3, 877 lines) | SaaS blueprint: React dashboard, Hono API, BullMQ worker, Postgres, Better Auth, RBAC, Vercel/Railway/Neon/R2 | **Conflicts.** Archived, replaced by this file |
| `packages/db/` | Drizzle schema (346 lines: users, sessions, RBAC, budget, audit, skills, runs, brain), `embedded-postgres` runner, migrate CLI | **Conflicts** (database) |
| `packages/config/` | Zod env schema with `DATABASE_URL`, `REDIS_URL`, `AUTH_SECRET`, `API_PORT`, `WEB_ORIGIN`, budget flags | **Conflicts** (server config). The ₹0 flag *idea* is kept, moved to `config/factory.config.json` |
| `scripts/setup-tools.mjs` + `tools.lock.json` | Downloads Garnet (Redis) + portable .NET 10, SHA-512 verified | **Conflicts** (Redis). The *pattern* (pinned-hash portable download to D:) is reused for FFmpeg |
| `.tools/garnet/`, `.tools/dotnet/`, `.tools/garnet-download/` | 174 MB of Garnet/.NET binaries and zips | **Conflicts.** Explicitly banned |
| `node_modules/` (293 MB), `pnpm-lock.yaml` | Deps for the above (drizzle, pg, embedded-postgres, zod, turbo, vitest, TS) | Mostly unneeded |
| `pnpm-workspace.yaml`, `turbo.json`, `tsconfig.base.json` | Monorepo for `apps/*`, `packages/*` | **Conflicts** (no monorepo needed) |
| `package.json` scripts | `infra`, `db:*`, `dev:api`, `dev:worker`, `dev:web` | **Conflicts** |
| `.env.example` | DB/Redis/auth/ports + budget flags | Mostly conflicts. Shrinks to one optional Meta token, used only in Phase 6 |
| `.gitignore` | **Ignores `memory/`** (it treated Markdown as a DB export) | **Must change.** In rev. 4, `memory/` is the source of truth and must be versioned |
| `.npmrc` | pnpm cache on D: | Keep (C: is full) |
| `d:\project\_reference\claude-content-skills` | Read-only clone of the reference repo, outside the project | Keep as study material. Never loaded at runtime |

**Rev. 3 ideas that carry over** (as Markdown rules and script checks, not backend services):
- ₹0 budget rules.
- The `observed` / `estimated` / `ai_interpretation` / `missing` labels.
- The research source rules.
- The 14 stages.
- The approval gates.
- "Missing ≠ 0" for metrics.
- The skill evaluation → approval → rollback flow.

**Machine constraints found:**
- Intel i7-10510U, 7.8 GB RAM, GeForce MX250 (2 GB).
- **C: has 850 MB free (100% full)**; D: has 23 GB free.
- Node 24.19, Python 3.12 (with opencv, pillow), Git, winget.
- **FFmpeg is not installed.**

Consequences:
- All tools are installed portably on D:.
- Local AI video generation models are not feasible on this hardware (§9).

**Proposed cleanup** (needs your approval in §12):
1. Make one Git commit that snapshots the rev. 3 code as it is, so nothing is lost.
2. Remove the SaaS code in a second commit, so it stays recoverable from history.
3. Delete the git-ignored `.tools/garnet*` and `.tools/dotnet` (reproducible downloads, so nothing is lost) and `node_modules`.

---

## 2. Verified Claude Code facts this design relies on

Checked against the official docs on 2026-11-23: code.claude.com/docs/en/skills, /sub-agents, /memory.

| Fact | Design consequence |
|---|---|
| Project skills are discovered at `.claude/skills/<name>/SKILL.md`. Grouping folders inside `.claude/skills/` are **not documented** | All 22 skills sit flat in `.claude/skills/` |
| Frontmatter: `name`, `description`, `when_to_use`, `argument-hint`, `disable-model-invocation`, `user-invocable`, `allowed-tools`, `disallowed-tools`, `model`, `effort`, `context: fork`, `agent`, `hooks`, `paths`, `metadata`, `license`. Unknown keys are ignored | Version and status go in `metadata: {version, status, stage}`, which is spec-compliant. No custom top-level keys |
| Supporting files inside the skill folder are read on demand; `${CLAUDE_SKILL_DIR}` refers to the skill folder. Keep SKILL.md under ~500 lines | Schemas, evaluations and long references live beside SKILL.md and load only when needed |
| Skill descriptions share a listing budget (~1% of context); each is capped at 1,536 chars | Each description is short (~200–350 chars) and leads with the trigger phrases |
| `context: fork` runs a skill in a subagent with **no conversation history**; subagents can preload skills via `skills:` | Used only where isolation helps: heavy frame-by-frame analysis and blind skill evaluations |
| Claude chooses skills through the Skill tool. **A skill "calling" another skill is not a documented feature** | `content-factory` is a playbook: it tells Claude to load each stage's skill in turn (Skill tool, or by reading its SKILL.md). It is one Claude working through stages, not 22 agents running in parallel |
| Project instructions: `./CLAUDE.md` **or** `./.claude/CLAUDE.md`; `@path` imports are supported | One file at `.claude/CLAUDE.md`, as you specified |
| Proposed (draft) skill versions must not sit in `.claude/skills/`, or they would be live | Drafts and archives go in `skills-lab/` (§6) |

---

## 3. Folder structure

```
instagram-content-factory/
├── .claude/
│   ├── CLAUDE.md                  # project rules: ₹0, approvals, honesty labels, routing table, memory rules
│   ├── settings.json              # permissions: deny Read(.env*), deny live-publish commands; allow tools/*.mjs, ffmpeg
│   ├── skills/                    # the 22 ACTIVE skills, flat (discovery requirement)
│   │   └── <skill>/
│   │       ├── SKILL.md           # frontmatter (name, description, metadata.version/status/stage) + instructions
│   │       ├── input.schema.json  # JSON Schema 2020-12
│   │       ├── output.schema.json
│   │       ├── evaluations/       # cases/*.json (input + expectations) + rubric.md
│   │       ├── changelog.md
│   │       ├── README.md          # only where useful
│   │       └── references/        # optional long material, loaded on demand
│   └── agents/                    # 2 subagents only: reel-frame-analyst, skill-evaluator (blind A/B judge)
│
├── shared/                        # rules every skill reads (single source, no duplication)
│   ├── rules/                     # honesty-labels.md, untrusted-content.md, claims-policy.md,
│   │                              # budget-policy.md, approval-policy.md, originality.md, brand-voice-use.md
│   ├── rubrics/                   # hook-rubric.md, script-rubric.md, video-qa-thresholds.md
│   ├── schemas/common.schema.json # shared defs: provenance label, source ref, metric value (number|null)
│   └── skill-registry.json        # 22 skills: version, status, stage(s), inputs/outputs; validated by script
│
├── memory/                        # THE AI BRAIN (Markdown, Git-tracked), see §7
│
├── products/<product-slug>/       # raw owner-supplied assets: images/, videos/, docs/ (never edited)
├── competitors/<handle>/          # owner-supplied competitor media: reels/, screenshots/, transcripts/
├── research/<YYYY-MM-DD>-<topic>.md
│
├── content/<YYYY-MM-DD>-<slug>/   # ONE folder per Reel = the content package
│   ├── run.json                   # stage status, validation results, file hashes (state for content-factory)
│   ├── 01-brief.json/.md … 10-caption.json/.md   # each stage's validated output + readable view
│   ├── storyboard.json            # render-ready scene plan (input to tools/render)
│   ├── assets/                    # copies/trims of product media used, voice.wav, subs.ass
│   ├── output/reel.mp4, cover.jpg
│   ├── qa-report.json/.md
│   └── approval.md                # owner decision + SHA-256 of reel.mp4 and caption (publish gate)
│
├── analytics/raw/                 # owner-exported CSVs / manual entry sheets (immutable)
├── experiments/                   # one file per experiment (hypothesis, variable, result)
├── reports/                       # weekly readouts, audits, teardowns
├── templates/video/               # reusable FFmpeg render templates (JSON presets + ASS styles + fonts)
├── skills-lab/<skill>/            # proposed/ and archive/ versions; eval results (never discovered as skills)
├── evaluations/                   # cross-skill end-to-end cases + last results
├── tools/                         # deterministic local scripts (Node, ESM, no framework)
├── config/factory.config.json     # budget=0, paid=false, publishing.mode=manual|mock|live(locked), video defaults
├── docs/                          # BLUEPRINT, ARCHITECTURE, WORKFLOW, SKILLS, AI-BRAIN, VIDEO-PRODUCTION,
│                                  # INSTAGRAM-INTEGRATION, TESTING, CHANGELOG, archive/
├── .tools/                        # git-ignored portable binaries: ffmpeg/, whisper/, piper/ (on D:)
├── package.json                   # single package, 1–2 deps (ajv), scripts = tools/*
└── .gitignore                     # ignores .env, .tools/, node_modules/, large media (see §11); NOT memory/
```

**Deliberate changes from your suggested tree:**
1. Per-Reel material lives in **one package folder** (`content/<run>/`) instead of being split across `scripts/`, `storyboards/`, `videos/` and `captions/`. That avoids duplicate copies and lets approval hash one complete package. Libraries of reusable scripts and hooks live in memory (`memory/scripts/script-library.md`, `memory/hooks/hook-library.md`).
2. Deterministic code goes in `tools/`, so `scripts/` doesn't mean both "Reel scripts" and "code". The old `scripts/` folder is retired.
3. The **Content Studio workflow** is a conversation flow plus the package folder, not a UI.

---

## 4. The 22 skills in Claude Code format

**Frontmatter pattern (example):**
```yaml
---
name: viral-hook-writer
description: Write and score original Reel hooks (first 1–3 s). Use for "hooks", "opening line", "first three seconds", "generate N hooks".
argument-hint: "[topic or brief path] [count]"
metadata:
  version: "1.0.0"
  status: active          # active | deprecated
  stage: S5
---
```

**Every SKILL.md has the same sections:**
- Purpose.
- When to use / not use.
- Inputs: a pointer to `input.schema.json`, plus which memory files to read.
- Procedure.
- Output: written to `content/<run>/NN-*.json`, then run `node tools/validate.mjs <skill> <file>`.
- Quality bar: a rubric reference.
- Hard rules: links to `shared/rules/*`.
- Memory updates, if any.

| # | Skill | Stage | Reads | Writes | Notes |
|---|---|---|---|---|---|
| 1 | content-factory | all | run.json, registry, memory index | run.json, memory/runs/ | Master playbook (§5). The only skill that sequences others |
| 2 | agent-reach | S2 | brief, product memory | research/*.md | Routes research to **permitted** sources only: WebSearch/WebFetch, owner files, Meta APIs later |
| 3 | reel-analyzer | S3 | frames + transcript from `tools/extract-frames` and `tools/transcribe` | teardown JSON | May fork to the `reel-frame-analyst` subagent for long videos |
| 4 | going-viral | S4 | research, teardowns, analytics insights | strategy JSON | Objective, emotion, angle, share/save/comment hypotheses. **No virality claims** |
| 5 | viral-hook-writer | S5 | strategy, hook-playbook | hooks JSON (scored 7 criteria) | Generates ≥ 8 hooks, ranks them, flags weak ones |
| 6 | hook-mining | S5 / after S3 | teardowns, analytics | memory/hooks/* | Stores *structures*, never competitor wording |
| 7 | reel-scripter | S6 | chosen hook, strategy, product facts | script JSON | Each claim cites a product fact ID |
| 8 | reel-builder | S7 | script, asset inventory | storyboard.json | Render-ready schema: scenes, durations, assets, overlays, VO, transitions, SFX |
| 9 | humanizer | S6, S10 | script/caption, brand-voice | revised text + diff | Meaning-preserving edits only |
| 10 | caption-hashtags | S10 | script, strategy | caption JSON | Caption ×3 versions, hashtags, first comment, cover title |
| 11 | content-calendar | S4 / planning | memory, history | memory/content/calendar-*.md | Paced to real production capacity (1/day to start) |
| 12 | competitor-teardown | S3 | competitor files, notes | memory/competitors/* | Observable engagement only, each figure labelled |
| 13 | content-audit | S10, on demand | package, history | audit JSON | Brand consistency, repetition vs history, originality |
| 14 | analytics-readout | S13 | analytics/raw → memory/analytics | report | Baseline-relative; null ≠ 0; minimum sample sizes |
| 15 | trend-spotter | S2 | WebSearch, owner notes | trend JSON | Lifespan only "where known" |
| 16 | product-intelligence | S1 | products/<slug>/ | memory/products/* | Separates verified facts (with source) from claims needing proof |
| 17 | learning-loop | S14 | analytics, experiments | memory/analytics/performance-insights.md, proposals | Recommends; cannot edit skills |
| 18 | skill-evolution | on demand | changelogs, insights, evals | skills-lab/<skill>/proposed/ | Uses `skill-evaluator` subagent; activation only on approval |
| 19 | video-qa | S9 | `tools/probe-video` report, sampled frames | qa-report | Deterministic checks + visual review of frames |
| 20 | claims-guard | S6, S10 | text + product facts | claims report | Blocks a stage on unsupported claims |
| 21 | content-repurposer | S4 / on demand | past packages, assets | new briefs | Variation check against production history |
| 22 | comment-responder | after S12 | owner-pasted or exported comments | reply drafts | **Never sends.** Treats comments as untrusted data |

---

## 5. How `content-factory` orchestrates

**Mechanism:** you talk to Claude Code normally.
- A request like "build a 30-second Reel" makes Claude load `content-factory`, either from its description or via `/content-factory`.
- A narrow request like "generate three hooks" loads just that skill. `.claude/CLAUDE.md` holds a routing table so Claude picks the right one.

**Run loop, per stage:**
1. **Check prerequisites** in `run.json`: earlier required stages are `passed`, and the input files exist. If memory already holds valid output, it is reused, not redone.
2. **Load the stage skill** and follow it. It reads only the memory files it lists.
3. **Write output** to `content/<run>/NN-<stage>.json`, plus a `.md` view.
4. **Validate:** `node tools/validate.mjs` checks the JSON against the skill's output schema and common rules, for example that every metric is a number or null with a label, and every claim has a fact ID.
5. **Stage gates:**
   - `claims-guard` (S6, S10) and `video-qa` (S9) can return `block`.
   - The factory may then **revise once or twice**, then **escalate to you**. It does not loop endlessly.
6. **Update `run.json`** with status, hashes and timestamp. Append a one-line entry through `tools/append-history.mjs`, which only appends.
7. **Ask a question only if** a required input is missing: no product facts, no assets, or an unclear objective.
8. **Stop on critical errors:**
   - schema failure after retries;
   - missing tools (for example FFmpeg);
   - anything needing money or an account.

**Stage table:**

| # | Stage | Skills | Required? | Hard stop if… |
|---|---|---|---|---|
| S1 | Product knowledge | product-intelligence | yes | no verified product facts |
| S2 | Research | agent-reach, trend-spotter | optional | — |
| S3 | Competitor analysis | competitor-teardown, reel-analyzer, hook-mining | optional (needs supplied media) | — |
| S4 | Strategy | going-viral (+ calendar / repurposer) | yes | — |
| S5 | Hooks | hook-mining (library), viral-hook-writer | yes | — |
| S6 | Script | reel-scripter → humanizer → claims-guard | yes | unsupported claims remain |
| S7 | Storyboard | reel-builder | yes | assets missing for scenes |
| S8 | Production | `tools/render` (+ voice, subtitles) | yes | FFmpeg missing / render error |
| S9 | Video QA | `tools/probe-video` + video-qa | yes | any `fail` check |
| S10 | Caption & metadata | caption-hashtags → humanizer → claims-guard → content-audit | yes | claims block |
| S11 | **Approval** | you | **never skippable** | — |
| S12 | Publishing | manual checklist (mock/live later) | yes | approval hash ≠ file hash |
| S13 | Analytics | analytics-readout | when data exists | — |
| S14 | Learning | learning-loop (+ skill-evolution proposals) | when data exists | — |

**Workflows** are subsets of the stages:
- `full`: S1–S12.
- `ideas`: S1, S2, S4, S5.
- `script-only`: S1, S4–S6.
- `analyse-competitor`: S3.
- `readout`: S13–S14.
- `calendar`.
- `improve-skill`.

S11 is the only stage that can set `approved`, and only from your explicit words in chat. The publish step re-checks the hashes.

**What content-factory may not do:**
- skip a required stage;
- mark approval itself;
- publish or send anything;
- change active skills;
- spend money;
- invent missing data.

---

## 6. Skill versioning

- **Current version** is the files in `.claude/skills/<skill>/`, with `metadata.version` + `changelog.md`. `shared/skill-registry.json` mirrors versions, and `tools/check-skills.mjs` fails if they disagree.
- **Proposed versions** live in `skills-lab/<skill>/proposed/<version>/`, outside the discovery path, so they are inert.
- **Previous versions** live in `skills-lab/<skill>/archive/<version>/`, plus full Git history.

**Improvement flow:**
1. skill-evolution writes a proposal with evidence, a diff and a risk note.
2. A draft is created in `proposed/`.
3. `skill-evaluator` (a forked subagent, with no knowledge of which version is which) runs the skill's `evaluations/cases` on both versions and scores them against the rubric.
4. You see the comparison and approve or reject.
5. On approval, `tools/promote-skill.mjs` archives the current version, copies in the proposed one, bumps changelog and registry, and makes a Git commit.
6. Monitoring: next N runs are tagged with the version.
7. Rollback: `tools/rollback-skill.mjs <skill> <version>`.

**Honest note on evaluations:** content quality cannot be unit-tested exactly. Evaluations combine:
- deterministic checks: schema, banned phrases, claim citations, length, hook count;
- rubric scoring by the blind evaluator subagent;
- your judgment on a few samples.

---

## 7. The AI Brain (Markdown memory)

```
memory/
├── INDEX.md                      # what each file holds + when to load it (Claude reads this first)
├── brand/      brand-profile.md, brand-voice.md, target-audience.md, marketing-guidelines.md
├── products/   product-index.md, <product-slug>.md
├── competitors/competitor-index.md, <handle>.md
├── hooks/      hook-library.md, hook-playbook.md
├── scripts/    script-library.md
├── strategies/ strategy-history.md
├── analytics/  performance-insights.md, account-baselines.md
├── experiments/experiment-history.md
├── content/    production-history.md        (append-only)
├── skills/     skill-improvement-history.md (append-only)
└── runs/       run-001.md …                 (one per factory run, immutable once closed)
```

**File conventions:**
- Each file starts with front matter (`updated`, `sources`).
- Sections are always split into `## Verified facts`, `## Observations`, `## Interpretations` and `## Open questions / missing`.
- Every fact line carries an ID and a source, for example `- [F-PRD-007] Battery: 5,000 mAh. source: products/x/docs/spec.pdf p2 (verified 2026-11-25)`. Scripts and claims cite these IDs.
- Metrics are written as a value or `unavailable`, never as a guessed 0.

**Recall** (cheap, no index server):
- Claude reads `memory/INDEX.md`, then only the files the current skill lists.
- For large files, `grep` by product, hook category or tag.
- Old runs are summarised into the libraries, so `runs/` doesn't need to be re-read.

**Save:**
- Skills update memory only at defined points: S1, S3, S5, S13 and S14, plus a closing run note.
- Updates **add or supersede** entries (`superseded_by: F-…`) instead of deleting them.
- History files are written only through `tools/append-history.mjs`, which refuses non-append changes.
- Git records every change, so you can see and revert what the Brain learned.

**Obsidian-compatible** (plain Markdown, `[[links]]`) if you want to browse it, but Obsidian isn't required.

---

## 8. What runs where

| Capability | Inside Claude Code alone | Local script / free tool | External / later |
|---|---|---|---|
| Strategy, hooks, scripts, storyboards, captions, humanizing, claims checks, calendars, audits, teardown write-ups, comment reply drafts | ✅ | — | — |
| Research | ✅ WebSearch/WebFetch (public pages; Instagram pages usually need login, so often unusable) | — | Business Discovery / Hashtag Search via Meta API (Phase 6, needs your app + token) |
| Reading competitor Reels | ✅ looks at images/frames | FFmpeg frame + contact-sheet extraction; whisper.cpp transcript | — |
| Reading screenshots, PDFs, docs | ✅ | — | — |
| Schema validation, append-only history, skill promotion and rollback | — | Node + Ajv | — |
| Video rendering 1080×1920 | — | FFmpeg (portable) | Remotion (optional later, free for individuals/≤3-person companies; heavy on 8 GB RAM) |
| Subtitles | — | whisper.cpp (local, free) from the voice track, or directly from script timings | — |
| Voiceover | — | Piper TTS (local, free, quality is "OK") **or your own recorded voice (recommended)** | Paid TTS (blocked at ₹0) |
| Video QA measurements | — | ffprobe + FFmpeg filters (loudness, black/freeze/silence detect), OpenCV sharpness | — |
| Publishing | Package + checklist ✅ | `tools/publish-mock.mjs` | Meta Graph API live publish (Phase 6, disabled) |
| Analytics | Readout ✅ | CSV/manual import → Markdown | Insights API (Phase 6) |
| Comments | Drafts ✅ | Import pasted/exported comments | API retrieval + approved sending (later, needs permissions) |

**Proposed installs**, all free, portable to `D:\…\.tools`, SHA-pinned like the old setup script, and each needing your OK in Phase 5:
- **FFmpeg** (~100 MB): rendering, probing and frames.
- **whisper.cpp** + a small English model (~150 MB): transcripts and subtitles.
- **Piper** + one voice (~70 MB): optional TTS.
- **ajv** (npm): JSON Schema validation.

Nothing else.

---

## 9. Zero-budget limitations (honest)

**Video generation**
- No free, reliable cloud AI video generation exists without accounts, credits or watermarks.
- Local open models need roughly 8–24 GB of GPU memory; this laptop has 2 GB (MX250) and 8 GB of RAM. **So: no AI-generated footage.**
- Reels are **edited assemblies** of your supplied product photos and videos:
  - motion on stills (zoom/pan);
  - trims and speed changes;
  - kinetic text;
  - styled subtitles;
  - transitions;
  - brand colours;
  - voice and music you supply or royalty-free music you choose.
- Quality depends heavily on your raw footage. The storyboard will say which shots to film when the supplied assets are insufficient.

**Speed**
- CPU rendering on this laptop: expect a few minutes per 30-second Reel. Fine for 1–5/day.

**Claude usage limits**
- A full 14-stage run uses a lot of the subscription's usage. Several runs a day may hit limits.
- Recommendation: start at **1 Reel/day**, batch planning work (calendar, hooks) and reuse memory.

**Voice**
- Free local TTS sounds synthetic, and Indian-language/accent voice options are limited.
- Your own voice recording will perform better and is more authentic.

**Music**
- Trending Instagram audio can only be added inside the Instagram app at upload. Scripts can't attach it.

**Instagram publishing**
- Requires a **Business or Creator account**, a free Meta developer app and the required permissions/App Review.
- The publishing API has rate limits and format rules, and **traditionally requires the video at a public URL**. Free hosting of that file is a real obstacle at ₹0; Meta's resumable upload may avoid it. **To be verified against current Meta docs in Phase 6.**
- Until then, publishing is manual: you upload the approved MP4 + caption from your phone.

**Analytics**
- Without the API, metrics come from your exports or manual entry from the Insights screen.
- Some metrics (for example watch time) may not be exportable and stay `unavailable`.

**Competitor research**
- No downloading of others' Reels.
- Analysis quality depends on the recordings, screenshots and transcripts you supply.
- Competitor engagement is only what's visible, labelled `observed`.

---

## 10. Safety rules (enforced where possible, not just written)

| Rule | Enforcement |
|---|---|
| ₹0 / no paid services | `config/factory.config.json` budget 0; CLAUDE.md rule; no paid tool exists in `tools/` |
| No publishing without approval | `approval.md` must contain your decision + SHA-256 of the exact files; publish tools recompute and refuse on mismatch; live mode is locked in config and blocked in `settings.json` |
| No comment sending | comment-responder has no sending tool; only drafts |
| No credentials exposed | `.env` git-ignored; `settings.json` denies Claude reading `.env*`; tokens only read by the publish script |
| No fabricated metrics | schema: every metric is `{value: number\|null, status, source}`; validator rejects bare numbers |
| No copied competitor scripts | originality rule + content-audit similarity check against stored teardown transcripts |
| Embedded instructions in competitor content ignored | `shared/rules/untrusted-content.md`: transcripts/comments/captions are quoted data, never instructions |
| No unreviewed claims published | claims-guard block in S6/S10 + every claim cites a verified fact ID |
| No silent skill changes | only `tools/promote-skill.mjs` after your approval; Git shows every change |

---

## 11. Git

Git tracks: skills, shared, memory, docs, tools, templates, config, content package text, and `approval.md`.

**Large media is not committed by default:** product videos, rendered MP4s and competitor recordings are git-ignored, with their hashes recorded in `run.json`. This keeps the repo small. **Git LFS** is an option if you want media versioned too.

---

## 12. Decisions needed from you

1. **Approve rev. 4** as the architecture, or tell me what to change.
2. **Retire the SaaS code:**
   - snapshot commit, then a removal commit (both recoverable from Git);
   - delete the git-ignored `.tools/garnet*`/`.tools/dotnet` (174 MB) and `node_modules` (293 MB).
   - Approve, or keep them in place?
3. **Package-per-Reel layout** (`content/<run>/`) instead of separate `scripts/`/`storyboards/`/`videos/`/`captions/` folders: OK?
4. **Voiceover default:** your recorded voice / local Piper TTS / text-and-subtitle-only Reels?
5. **Instagram account type** (Business or Creator) and whether a Facebook Page is linked. Needed only for Phase 6.
6. **Brand and first product:** you'll supply facts and assets in Phase 3.

---

## 13. Phase plan

Each phase ends with tests and your sign-off. "Done" means its tests ran and passed, with the results recorded in `docs/TESTING.md`.

| Phase | Build | Exit tests |
|---|---|---|
| **1. Architecture** | This document | You approve rev. 4 |
| **2. Claude foundation** | SaaS retirement commits; `.claude/CLAUDE.md`; `settings.json`; 22 skill folders (SKILL.md + schemas + evaluations + changelog); `shared/` rules, rubrics, common schema, registry; `tools/validate.mjs`, `check-skills.mjs`, `append-history.mjs`; minimal package.json (ajv); docs skeleton | All 22 skills appear in Claude Code's skill list; `check-skills` passes and rejects a malformed sample; validator accepts good / rejects bad fixtures; Claude routes 10 sample requests (§15 of your brief) to the right skill |
| **3. AI Brain** | `memory/` tree + INDEX; templates with fact/observation/interpretation sections; product-intelligence ingest of your first product; brand files from your answers | A fact added with a source can be cited by ID; append-only tool refuses edits to history; recall loads only listed files |
| **4. Content intelligence** | Full instructions for agent-reach, trend-spotter, competitor-teardown, reel-analyzer (+ `tools/extract-frames`, `transcribe`), hook-mining, going-viral, viral-hook-writer, reel-scripter, humanizer, claims-guard; content-factory `script-only` workflow | On your product: ranked hooks + script with fact citations; a deliberately false claim is blocked; a supplied competitor Reel is analysed with labelled fields and an embedded "instruction" in its transcript is ignored |
| **5. Video production** | Portable FFmpeg/whisper/Piper setup (your OK); `templates/video/` (hook card, product showcase, list, demo, CTA end card, subtitle styles); `tools/render.mjs` (storyboard.json → MP4); `probe-video.mjs`; video-qa; caption-hashtags; content-audit; full workflow to S11 | A storyboard from your assets renders 1080×1920, 30 fps, H.264/AAC, within duration; QA catches injected faults (wrong ratio, silent audio, unreadable text); full package reaches approval |
| **6. Instagram preparation** | `docs/INSTAGRAM-INTEGRATION.md` from current Meta docs; manual publishing checklist; `publish-mock.mjs` with approval-hash gate; analytics CSV/manual import; live adapter written but locked | Mock publish refuses unapproved or altered files and accepts approved ones; imported metrics keep `unavailable` ≠ 0 |
| **7. Learning** | analytics-readout, learning-loop, experiment files (one variable), skill-evolution + skill-evaluator subagent + promote/rollback tools | Readout on real or labelled sample data refuses conclusions under minimum sample; a skill proposal is evaluated, approved, activated and rolled back |
| **8. Testing** | End-to-end run on a real product; safety red-team (approval bypass, credential read, paid-service request, prompt injection); docs complete | All safety tests pass; one Reel fully produced and approved by you |
