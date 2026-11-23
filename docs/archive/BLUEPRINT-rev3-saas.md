# AI Instagram Content Factory: Technical Blueprint (rev. 3)

Status: **Phase 1 approved (rev. 3 = rev. 2 + the amendments in §A). Phase 2 in progress.**
Date: 2026-11-23
Revision: rev. 3 applies the owner's master project prompt of 2026-11-23. **Where §A conflicts with any later section, §A wins.** Later sections are rev. 2 text, kept for detail.

---

## A. Rev. 3 amendments (authoritative)

### A.1 Zero-budget operation (₹0)

The approved budget is **₹0**. Nothing paid is used, purchased, subscribed to or called until the owner explicitly approves a budget change.

**A.1.1 Global budget controller** (enforced in the backend, in `packages/core/budget`)

| Setting | Initial value |
|---|---|
| `BUDGET_LIMIT_INR` | `0` |
| `PAID_SERVICES_ENABLED` | `false` |
| `AUTO_SPENDING_ENABLED` | `false` |
| `AI_PROVIDER` | `mock` |
| `MEDIA_GEN_PROVIDER` | `disabled` |
| `INSTAGRAM_PUBLISHING_MODE` | `mock` |
| `STORAGE_DRIVER` | `local` |

How it is enforced:
- **Spend authorization:** every provider adapter declares `isPaid` and an estimated cost. Before any call it must get an authorization from `BudgetController.authorize(op)`.
- **Blocked by default:** when the limit is 0, or paid services are disabled, authorization is refused. The refusal is written to `spend_events` (attempted, blocked, reason) and the UI shows why the feature is unavailable.
- **No paid fallbacks:** automatic fallback to a paid provider is not possible. Adapters cannot call each other, and fallback chains may only contain free or mock adapters.
- **Changing the budget:** only via an owner-only API endpoint that requires re-entering the password. The change is written to `budget_changes` and `audit_logs`. Environment flags give an upper bound the DB setting cannot exceed: if the env says `PAID_SERVICES_ENABLED=false`, the DB cannot enable it.
- **Tests:** they assert that a paid adapter cannot be invoked at ₹0, even if called directly.

**A.1.2 Local-first infrastructure** (cloud equivalents in later sections become future, optional adapters)

| Concern | Local now (free) | Future adapter |
|---|---|---|
| Database | PostgreSQL 17 via `embedded-postgres` (real Postgres binaries inside the project; no system install) | Neon (same SQL, Drizzle migrations unchanged) |
| Queue | BullMQ on a local Redis-compatible server (choice in §A.6) | Managed Redis |
| Storage | Local filesystem driver (`./data/storage`) behind `StorageProvider` | Cloudflare R2 |
| AI | `MockProvider` (deterministic, schema-valid outputs from fixtures) | Claude API adapter (prepared, disabled) |
| Media generation | Disabled; scenes use product/sample assets + Remotion | Video/image/TTS adapters (disabled) |
| Voiceover | Phase 4 decides a free local TTS option, or no-VO subtitle-led Reels | Paid TTS (disabled) |
| Publishing | `MockPublisher` (full state machine, no network) | Meta Graph adapter (disabled until owner approval) |
| Hosting | `localhost` only | Vercel / worker host |

### A.2 Research source rules

- **Allowed:**
  - Instagram Business Discovery and Hashtag Search (where eligible);
  - Claude web search (only when the Claude adapter is approved);
  - user-supplied Reel videos, screenshots, transcripts, notes and URLs.
- **Prohibited:** Reddit API, YouTube API, any scraping, cookie-based access, unauthorised downloading, private analytics access.

§10 is amended accordingly.

Every research and analysis output labels each field `observed` / `estimated` / `ai_interpretation` / `missing`. Competitor metrics are never invented.

### A.3 Final skill list (22, replaces §2)

`content-factory`, `agent-reach`, `reel-analyzer`, `going-viral`, `viral-hook-writer`, `hook-mining`, `reel-scripter`, `reel-builder`, `humanizer`, `caption-hashtags`, `content-calendar`, `competitor-teardown`, `content-audit`, `analytics-readout`, `trend-spotter`, `product-intelligence`, `learning-loop`, `skill-evolution`, `video-qa`, `claims-guard`, `content-repurposer`, `comment-responder`.

Changes vs rev. 2:
- `ai-brain` is now a **system module** (`packages/brain`), not a skill. Recall and save are backend services.
- `ab-hook-tester` responsibilities move into `learning-loop` (experiment design + readout) and `viral-hook-writer` (variant pairs).
- `caption-and-hashtags` is renamed `caption-hashtags`.
- `content-audit` (quality/positioning/consistency review) and `trend-spotter` (trends from permitted sources) are added.

**Skill folder layout** (replaces §3):
```
skills/<slug>/
  SKILL.md              # frontmatter (slug, version, status, stage, model_tier) + instructions
  input.schema.json     # JSON Schema 2020-12
  output.schema.json
  evaluations/          # cases.jsonl + rubric.md
  changelog.md
  README.md             # optional
skills/_shared/         # honesty rules, hook rubric, nine boxes, hook patterns, untrusted-data rules
```

### A.4 Factory stages (replace §4.2)

| # | Stage | Main actors |
|---|---|---|
| S1 | Product knowledge | product-intelligence + brain recall |
| S2 | Research | agent-reach, trend-spotter |
| S3 | Competitor analysis | competitor-teardown, reel-analyzer |
| S4 | Content strategy | going-viral, content-calendar, content-repurposer (objective, audience, emotion, category, funnel stage, format) |
| S5 | Hook generation | hook-mining, viral-hook-writer (clarity, relevance, curiosity, specificity, emotion, first-3-seconds) |
| S6 | Script writing | reel-scripter, humanizer, claims-guard |
| S7 | Storyboard | reel-builder (duration, visual, camera, subject movement, background, text overlay, VO, transition, generation method) |
| S8 | Video production | backend render services |
| S9 | Video quality check | deterministic checks + video-qa |
| S10 | Caption and metadata | caption-hashtags, humanizer, claims-guard, content-audit |
| S11 | **Approval** | human; mandatory, never skippable |
| S12 | Publishing | publisher; mock until approved |
| S13 | Analytics | analytics-readout |
| S14 | Learning | learning-loop, skill-evolution proposals, then next content |

`content-factory` may choose proceed / revise / escalate / skip-optional / abort. It may not:
- skip required stages;
- bypass approval;
- exceed budget;
- publish unapproved content;
- invent missing data;
- change skills.

### A.5 Other amendments

- **Memory export folder** is `memory/` with `brand/`, `products/`, `competitors/`, `hooks/`, `strategies/`, `analytics/`, `experiments/`, `runs/` (replaces `brain/` in §6.3). Every memory item carries `provenance`: `verified_fact` | `observed` | `ai_interpretation`.
- **Comment Responder:** manual approval of every reply; no automated sending until the owner explicitly enables it.
- **Navigation (17):** Overview, Content Factory, Products, Competitors, Research, Reel Analyzer, Content Studio, Video Studio, Content Calendar, Publishing, Analytics, Experiments, AI Brain, Skills, Skill Evolution, Comment Manager, Settings. Unbuilt screens show an honest "Available in Phase N" state with no inert buttons.
- **Meta Graph API version:** configuration value (`META_GRAPH_VERSION`), not hard-coded.
- **Roadmap:** follows the owner's 8 phases (Phase 2 now includes the skill registry/loader, orchestration engine, AI Brain, budget controls and audit logs).

### A.6 Phase 2 plan (foundation)

**Monorepo.** pnpm workspaces + Turborepo. TypeScript 6.0.3 is pinned (TS 7's native compiler isn't yet supported by all lint tooling). Vitest is used for tests.

```
apps/web       React 19 + Vite + Tailwind 4 + TanStack Router/Query; app shell, 17 routes, auth screens,
               Overview (live system status), Settings (budget + kill switches), Skills (registry), AI Brain (notes)
apps/api       Hono on Node; /health, /auth/*, /brands, /settings/budget, /controls, /skills, /factory/runs,
               /brain, /audit; Zod validation; RBAC middleware; rate limiting on auth
apps/worker    BullMQ processors: factory-stage, brain-export, maintenance; job recovery on restart
packages/config         env schema (Zod), fails fast on invalid config
packages/db             Drizzle schema + SQL migrations + seed; embedded-postgres dev/test runner
packages/core           domain types, errors, BudgetController, Factory Run state machine + transition table
packages/skills-runtime skill loader (frontmatter + JSON Schema via Ajv), registry sync (content hash → skill_versions)
packages/brain          recall/save services, Markdown renderer, export to memory/
packages/storage        StorageProvider + local driver
packages/ai             LLMProvider interface (mock adapter arrives in Phase 3; the Claude adapter is a disabled stub)
skills/                 22 skill folders: real input/output schemas + SKILL.md marked `status: draft`
                        (full instructions are written in Phase 3)
```

**Phase 2 database tables:**
- `users`, `sessions`, `accounts`, `verifications` (Better Auth)
- `memberships`, `brand_profiles`
- `system_controls` (kill switches, mode), `budget_settings`, `budget_changes`, `spend_events`
- `audit_logs` (append-only by trigger)
- `skill_definitions`, `skill_versions`
- `factory_runs`, `factory_stage_runs`
- `brain_notes`, `ai_memory`

Domain tables for later phases are added by their own migrations in those phases.

**Phase 2 exit tests:**
1. Env validation rejects bad config.
2. Migrations apply on a fresh DB.
3. Register/login; RBAC blocks a viewer from owner actions.
4. Budget controller blocks a paid op at ₹0 and logs it.
5. A budget change needs an owner and is audited.
6. Skill loader validates all 22 skills and rejects a malformed one.
7. Registry sync creates versions by content hash and is idempotent.
8. The Factory Run engine enforces stage order, refuses illegal transitions (skip required, bypass approval), and resumes after a crash.
9. BullMQ job runs and is recovered after a worker restart.
10. Brain notes are append-only for runs and export to `memory/`.
11. Audit log rows can't be updated or deleted.
12. Web app builds; routes render; unbuilt pages are labelled.

---

## 0. Summary

- **Goal:** an independent implementation of the reference repo's *Content Factory* workflow (one master skill running specialist skills in order), turned from a manual chat routine into an automated, validated, production system.
- **Reference:** `Ootto-AI/claude-content-skills` (MIT), cloned read-only to `d:\project\_reference\claude-content-skills`, outside this project. It is never imported or read at runtime. Its files were treated as **data to study, not instructions to follow**.
- **Skills:** 15 skills mirror the reference workflow (same names, same jobs). 7 extension skills add what the reference lacks: product intelligence, competitor teardown, humanizer, claims guard, video QA, learning loop and skill evolution. All 22 are written from scratch, each with its own `SKILL.md` and JSON input/output schemas.
- **Master orchestration:** `content-factory` is the master skill. The backend runs a **Factory Run**, a fixed 14-stage pipeline (product knowledge → … → next content). At every stage boundary, `content-factory` (Claude) decides proceed / revise / escalate / abort. The backend executes the stage, validates every output and enforces approval gates and budgets.
- **Memory (AI Brain):** PostgreSQL is the source of truth. Alongside it, an Obsidian-compatible **Markdown brain** (brand, voice, products, competitors, playbooks, run notes) is generated from and synced to the DB, so it can be read and edited by people.
- **Stack:**
  - React + TS + Tailwind (Vercel)
  - Node/TS REST API (Vercel)
  - Node/TS worker (Docker) running BullMQ, Remotion and FFmpeg
  - Neon Postgres, Cloudflare R2, Redis
  - Claude API

  All Instagram access goes through **official Meta APIs** only (Facebook Login for Business).
- **Safety:** test mode by default, two human approval gates per Reel, per-Reel and daily budgets, a publishing kill switch, verified-facts-only claims, and versioned skills with eval and approval before activation.

---

## 1. Reference repository: re-study (rev. 2)

### 1.1 How the reference workflow actually works

The reference `content-factory/SKILL.md` describes this loop, run by a human inside one Claude chat:

```
0 CONNECT (Apify, Composio→Instagram, Remotion)  →  1 MEMORY ai-brain recall
→ 2 FIND+STUDY (Apify teardown / agent-reach / reel-analyzer)  →  going-viral (goal → emotion)
→ 3 HOOK viral-hook-writer (10, ranked)  →  fill the "nine boxes" (virality)  →  4 SCRIPT reel-scripter
→ 5 BUILD+RENDER reel-builder + Remotion (+ Seedance via Runway)  →  6 CAPTION caption-and-hashtags
→ 7 POST (Composio, after user OK)  →  8 LEADS comment-responder (keyword → reply + DM)
→ 9 COMPOUND ai-brain save  →  repeat 3×/day, rotating angle (result/proof → how-to → contrarian)
```

The reference states these rules: model the format, never the words; the hook carries ~80%; every line gets a visual; never fake a render or a post; the CTA must deliver exactly what it promises; no links in public replies.

### 1.2 What each reference skill contributes (studied as data)

| Reference skill | Core idea we keep (re-expressed in our own words) | What we change |
|---|---|---|
| content-factory | Single orchestrator runs every skill in order and hands each output to the next; pauses for OK at format pick and before posting; rotates angles | Becomes a backend state machine + Claude decision skill; pauses become approval gates; runs unattended within budgets |
| ai-brain | Persistent memory; recall only what is relevant; append-only session notes; tags and links; never invent memories | Postgres as truth + generated Markdown brain; structured recall, not grep |
| agent-reach | A research router: pick the right channel per question, find demand and trending formats, get transcripts | Only official/permitted channels (no yt-dlp, cookies or scraping CLIs) |
| reel-analyzer | Watch frame by frame + transcript → hook, beats, pacing, visual technique, reusable moves, remake plan | Real frame extraction + STT + vision; structured schema; adds message/selling-angle analysis |
| going-viral | Pick ONE goal → emotion → mechanic; open loop: promise → withhold → escalate → pay off; re-hook at dips; one CTA | Same, as a structured strategy brief |
| virality | 8-point first-3-seconds checklist; "nine boxes" filled only from real facts; winner vs loser patterns | Checklist → scored rubric (shared file); nine boxes → driven by product facts; winner patterns seeded as *hypotheses* |
| viral-hook-writer | 10 hooks across distinct angles, on-screen text version, top 3 to test | Ranked by explainable rubric + our own performance data |
| hook-mining | Rank hooks that performed, bucket by psychological pattern, keep the skeleton and swap power words, never verbatim | Persistent hook-pattern library in DB, fed by our own and public competitor data |
| reel-scripter | 30–45 s, hook → context → 3 value beats → payoff + CTA, ~140 words, spoken + on-screen columns | Adds fact citations, objective, anti-repetition |
| reel-builder | Beat table (VO / on-screen text / visual / secs); visual changes every beat; hybrid render (Remotion for text beats, i2v for acting); sync to VO word timings; verify by watching frames | Becomes storyboard + per-scene production plan + render spec consumed by real render code |
| caption-and-hashtags | First line = second hook; 2–4 value lines; one CTA; 12–15 tiered hashtags; first comment; alt text | Same + humanizer + claims guard |
| content-calendar | 2-week plan; rotate pillars and formats; one goal per post; reserves | Weekly plan with 1–5 slots/day, time slots from data (best-time-scheduler concepts merged in) |
| content-repurposer | One long source → 5 reel ideas with hook + 3-beat outline; flag top 2 | Same; sources from your uploaded material and product docs |
| comment-responder | Keyword rule → warm public reply (no link) + DM with the resource; log the lead; unmatched → defer to a human | Official comment and Private Replies APIs; human review by default |
| analytics-readout | One metric that matters; compare against own median; diagnose drop (3s hook / 12s middle / end CTA); two actions; say what the data can't tell | Same, runs automatically on stored metrics |
| ab-hook-tester | Two hooks, different mechanisms, one variable, hypothesis, hold constant, decision metric, sample size | Real experiments tracked in DB; Instagram trial Reels where suitable |
| competitor-teardown | Winners vs median, hook template, structure, cadence, the gap their comments ask for | Extension skill, fed by Business Discovery data |
| humanizer | Remove AI-writing tells without changing facts | Extension skill (own rewrite; MIT attribution for concept) |
| cover-thumbnail-brief, on-screen-text-writer, best-time-scheduler, content-research | Cover text ≤5 words + safe zones; one headline per beat + mute pass; times from own data, hypotheses labelled; outliers ≈2–3× median | Folded into reel-builder, content-calendar and agent-reach |

Not carried over:
- marketing for Ootto;
- the Composio, Apify and Runway dependencies;
- scraping tools (yt-dlp, cookie-based CLIs);
- carousel, LinkedIn and X skills (out of scope);
- claims about "$599 tier" pricing.

### 1.3 Where we deliberately differ

| Reference behaviour | Why we differ | Our version |
|---|---|---|
| Scrapes reels and comments via Apify/Agent Reach/yt-dlp | Likely breaches Instagram Terms; brittle | Business Discovery, Hashtag Search, official comment APIs, Claude web search, user-supplied files |
| Posts via Composio MCP | A third party holds your tokens | Direct Meta Graph API from our worker |
| Memory = Markdown grep | No structure, no metrics | Postgres + generated Markdown |
| Heuristics from one AI-niche account presented as rules | May not transfer to your products | Seeded as `hypothesis` insights; your data confirms or retires them |
| Chat-based "pause for OK" | Not automatable or auditable | Approval gates with roles + audit log |

### 1.4 License and attribution

All skills are written from scratch; no reference file is copied. `THIRD_PARTY_NOTICES.md` will credit:
- Ootto `claude-content-skills` (MIT) for workflow concepts;
- `blader/humanizer` (MIT, Siqi Chen) for the humanizer concept.

If any verbatim text or code is later adapted (e.g. hook-pattern regexes), the MIT notice is placed next to it.

---

## 2. Skill mapping: reference → ours

### 2.1 Mirrored skills (the 15 you listed)

| # | Our skill | Reference source(s) | Type | Factory stage |
|---|---|---|---|---|
| 1 | `content-factory` | content-factory | **Master orchestrator** (decision skill) | All boundaries |
| 2 | `ai-brain` | ai-brain | Memory recall / save | S1, S13 (and every stage via context) |
| 3 | `agent-reach` | agent-reach, content-research, trend-spotter | Research and trend discovery (official sources) | S2 |
| 4 | `reel-analyzer` | reel-analyzer | Frame-by-frame + transcript analysis | S3 |
| 5 | `going-viral` | going-viral, virality (boxes) | Goal → emotion → mechanic strategy | S4 |
| 6 | `viral-hook-writer` | viral-hook-writer, virality (checklist) | Hook generation + ranking | S5 |
| 7 | `hook-mining` | hook-mining | Hook pattern library + remixes | S5 (library refresh in S13) |
| 8 | `reel-scripter` | reel-scripter, virality (boxes → script) | Original script | S6 |
| 9 | `reel-builder` | reel-builder, on-screen-text-writer, cover-thumbnail-brief, b-roll-shot-list | Storyboard + scene production plan + render spec | S7 |
| 10 | `caption-and-hashtags` | caption-and-hashtags | Caption, hashtags, first comment, alt text | S10 |
| 11 | `content-calendar` | content-calendar, best-time-scheduler, content-pillar-builder | Weekly plan, slots, pillar/angle rotation | S4 (weekly), S14 |
| 12 | `content-repurposer` | content-repurposer | Long-form material → Reel ideas | S4 (idea source) |
| 13 | `comment-responder` | comment-responder, comment-mining | Comment classification, replies, lead capture, audience signals | After S11 (continuous) |
| 14 | `analytics-readout` | analytics-readout, content-audit | Per-Reel and period reports vs own median | S12 |
| 15 | `ab-hook-tester` | ab-hook-tester | Controlled hook experiments | S5 (design), S13 (readout) |

### 2.2 Extension skills (your added requirements)

| # | Our skill | Requirement covered | Factory stage |
|---|---|---|---|
| 16 | `product-intelligence` | Product knowledge base; extracts candidate facts from your inputs and documents; never invents | S1 |
| 17 | `competitor-teardown` | Competitor content intelligence: patterns, cadence, messages, selling angles, gaps | S3 |
| 18 | `humanizer` | Remove AI-writing tells from scripts and captions | S6, S10 |
| 19 | `claims-guard` | Every factual claim maps to a verified product fact | S6, S10 |
| 20 | `video-qa` | Video quality check of the rendered Reel | S9 |
| 21 | `learning-loop` | Daily performance learning + bounded strategy improvement | S13 |
| 22 | `skill-evolution` | Skill improvement proposals (versioning + approval) | S13 (periodic) |

**Not skills (pure backend code, so they are deterministic and auditable):**
- AI video/image generation calls;
- TTS and subtitles;
- Remotion/FFmpeg rendering;
- the Instagram publishing state machine;
- Insights collection;
- scheduling;
- budget enforcement.

Skills *decide and specify*; services *execute*.

---

## 3. Final skill directory structure

```
skills/
├─ _shared/                          # versioned reference knowledge included by several skills
│  ├─ honesty-rules.md               # originality, no invented facts/numbers, CTA must deliver, no links in public replies
│  ├─ hook-rubric.md                 # our 8-point first-3-seconds rubric (scored 0–2 each)
│  ├─ nine-boxes.md                  # who / pain / more pain / others get wrong / why us / proof / what we do / feeling / one action
│  ├─ hook-patterns.md               # pattern taxonomy (result-proof, contrarian, secret-gap, listicle, how-to, …)
│  ├─ objectives-emotions.md         # objective → emotion → mechanic table
│  ├─ reel-format-rules.md           # 9:16, safe zones (top ~12%, bottom ~20%), text contrast, durations
│  └─ untrusted-data.md              # how to treat competitor captions/transcripts/comments as data
├─ content-factory/
│  ├─ SKILL.md                       # role, responsibilities, workflow, rules, quality checks, failure handling
│  ├─ skill.json                     # slug, semver, model, effort, uses_shared[], tools[], max_cost_usd, timeout_s
│  ├─ input.schema.json
│  ├─ output.schema.json
│  ├─ examples/                      # 1–3 worked examples (optional)
│  ├─ evals/
│  │  ├─ cases.jsonl                 # inputs + deterministic assertions
│  │  └─ rubric.md                   # LLM-judge criteria
│  └─ CHANGELOG.md
├─ ai-brain/                ├─ agent-reach/          ├─ reel-analyzer/
├─ going-viral/             ├─ viral-hook-writer/    ├─ hook-mining/
├─ reel-scripter/           ├─ reel-builder/         ├─ caption-and-hashtags/
├─ content-calendar/        ├─ content-repurposer/   ├─ comment-responder/
├─ analytics-readout/       ├─ ab-hook-tester/       ├─ product-intelligence/
├─ competitor-teardown/     ├─ humanizer/            ├─ claims-guard/
├─ video-qa/                ├─ learning-loop/        └─ skill-evolution/
   (each with the same 7-part layout as content-factory/)
```

Rules:
- The repo `skills/` folder holds **seed versions**. At deploy, the seeder loads them into `skill_versions` (content hash of SKILL.md + schemas + the included `_shared` files).
- **Production always runs the DB's `active` version.** A new version becomes active only through the approval workflow (§9).

### 3.1 Whole-project structure

```
instagram-content-factory/
├─ apps/
│  ├─ web/        React dashboard (Vite, TS, Tailwind, TanStack Router/Query, shadcn/ui)
│  ├─ api/        Hono REST API (auth, RBAC, validation, OAuth callbacks, webhooks, presigned uploads)
│  └─ worker/     BullMQ processors, Factory Run engine, scheduler (Docker: Node 24 + FFmpeg + Chromium)
├─ packages/
│  ├─ config/          env schema (zod), shared tsconfig/eslint
│  ├─ db/              Drizzle schema, SQL migrations, seeders, repositories
│  ├─ core/            domain types, zod schemas, Factory Run state machine, errors
│  ├─ skills-runtime/  skill loader, context builder, Claude runner, validators, eval harness, diff
│  ├─ brain/           AI Brain: recall, save, Markdown renderer/parser, sync
│  ├─ media/           provider adapters: video-gen, image-gen, TTS, STT, storage (R2)
│  ├─ render/          Remotion compositions + FFmpeg/ffprobe utilities + frame sampling
│  ├─ instagram/       Graph client: OAuth/tokens, publish, insights, business discovery, hashtags, comments, private replies, webhooks
│  ├─ research/        agent-reach channel adapters (Instagram Business Discovery, Hashtag Search, Claude web search, user uploads)
│  └─ analytics/       metric normalization, baselines, effect sizes, experiment stats
├─ skills/             (§3)
├─ brain/              generated Markdown brain export (git-ignored by default; see §6.3)
├─ infra/              worker.Dockerfile, docker-compose.dev.yml (Postgres, Redis, MinIO)
├─ docs/               BLUEPRINT.md, adr/, runbooks/
├─ .env.example        names only
├─ THIRD_PARTY_NOTICES.md
└─ README.md
```

---

## 4. Master Content Factory orchestration

### 4.1 Division of responsibility

| Who | Does |
|---|---|
| `content-factory` skill (Claude) | Reads the run state and stage outputs; decides `proceed`, `revise` (which stage, with what instruction), `escalate_to_human`, `skip_optional`, or `abort`; picks among candidates (idea, model reel, hook, production tier within budget); writes a short rationale |
| Factory Run engine (backend) | Owns stage order and allowed transitions; runs each stage's skill or service; validates outputs against schemas + deterministic checks; enforces budgets, approval gates, kill switch, retry limits; persists everything |
| Humans (dashboard) | Verify product facts; approve the strategy; approve gate 1 (script + storyboard) and gate 2 (final video + caption) in test mode; approve skill versions; handle escalations |

Claude cannot reorder stages, skip a mandatory stage, bypass a gate or spend beyond the budget. Allowed transitions are hard-coded in the state machine.

### 4.2 The 14 stages

```
            ┌───────────────────────── weekly / daily loops ─────────────────────────┐
            │                                                                         │
 S1  PRODUCT KNOWLEDGE    ai-brain.recall + product-intelligence  (gate: verified facts exist)
 S2  RESEARCH             agent-reach                     (cached; refreshed daily)
 S3  COMPETITOR ANALYSIS  competitor-teardown + reel-analyzer   (cached library; picks model reels)
 S4  CONTENT STRATEGY     content-calendar (weekly slots) · content-repurposer (ideas)
                          → content-factory picks the idea for this slot → going-viral (brief)
 S5  HOOK GENERATION      hook-mining (patterns) → viral-hook-writer (10 ranked) → ab-hook-tester (if experiment slot)
 S6  SCRIPT WRITING       reel-scripter → humanizer → claims-guard   (fail → revise S6, max 2)
 S7  STORYBOARD           reel-builder  (beats, on-screen text, scene methods, cover brief, render spec)
     ── GATE 1 (test mode): human approves script + storyboard + cost estimate ──
 S8  VIDEO PRODUCTION     backend: assets → AI gen → TTS → alignment → subtitles → Remotion → FFmpeg
 S9  VIDEO QUALITY CHECK  deterministic checks + video-qa   (fail → revise S7/S8, max 2)
 S10 CAPTION              caption-and-hashtags → humanizer → claims-guard
     ── GATE 2 (test mode): human approves final video + caption ──
 S11 PUBLISHING           backend publisher (scheduled slot) + comment-responder rule armed
 S12 ANALYTICS            backend insights snapshots (1h, 24h, 72h, 7d, 28d) → analytics-readout
 S13 AI LEARNING          learning-loop (daily) → ai-brain.save → hook-mining refresh → skill-evolution (periodic)
 S14 NEXT CONTENT         content-factory reprioritises the idea queue → next Factory Run
            │                                                                         │
            └─────────────────────────────────────────────────────────────────────────┘
```

**Cadences.** Not everything runs per Reel:

| Loop | Trigger | Stages |
|---|---|---|
| Per-Reel Factory Run | Each calendar slot (1–5/day), started ~24 h ahead | S1 (recall only) → S4 (pick + brief) → S5 … S11 |
| Daily | 05:00 brand timezone | S2 refresh, S12 snapshots, S13 learning, S14 reprioritise, comment-responder digest |
| Weekly | Monday 06:00 | S3 competitor refresh, S4 calendar for next week (approval in test mode), analytics-readout weekly |
| Continuous | Webhook / poll every 10 min | comment-responder |
| Monthly / on demand | Admin | skill-evolution proposals, hook-mining full rebuild |

### 4.3 `content-factory` decision contract

Input (built by the backend at each boundary):
```json
{ "run_id": "…", "stage_completed": "S6", "stage_output_ref": "…", "validation": { "passed": false, "errors": ["claim without fact id: line 3"] },
  "attempts": { "S6": 1 }, "budget": { "reel_cap_usd": 6, "spent_usd": 0.9 }, "mode": "test",
  "candidates": null, "brain_context": ["…relevant notes…"] }
```
Output (structured, validated):
```json
{ "decision": "revise", "target_stage": "S6", "instruction": "Remove the '2x faster' claim; no verified fact supports it.",
  "selection": null, "production_tier": null, "rationale": "Claims guard failed on one unsupported claim; fixable in one revision." }
```
`decision` ∈ `proceed | revise | escalate_to_human | skip_optional | abort`. The engine rejects decisions that break the transition table (e.g. `skip` on a mandatory stage), and after the retry limit it forces `escalate_to_human`.

### 4.4 Factory Run state and persistence

- `factory_runs`: one per Reel. Fields: status, current stage, brand, idea, slot, budget, spent, mode.
- `factory_stage_runs`: one per stage attempt. Fields: skill version, input/output refs, validation result, tokens, cost, latency, decision.
- Every stage output is stored as a typed row (e.g. `scripts`, `storyboards`) **and** a JSON snapshot, so any run can be replayed or audited.
- Runs are resumable: a worker crash resumes from the last completed stage. Paid media calls are idempotent by `scene_id + attempt`.

### 4.5 Validation at every stage

Each skill output passes:
1. **Schema validation:** structured output + Zod.
2. **Deterministic checks**, defined per skill (word counts, durations, banned words, fact IDs exist and are verified, hashtag count, no URL in public reply).
3. **Semantic check** where defined (claims-guard, video-qa).

A failure goes back to `content-factory` with the errors. It is never silently passed on.

---

## 5. Skill inputs and outputs

Every skill also receives `brand_context` (from ai-brain recall) and `skill_version_id`, and emits `rationale` + `confidence`. Key fields only are listed; full JSON schemas are written in Phase 3.

| Skill | Inputs | Outputs | Deterministic checks |
|---|---|---|---|
| **content-factory** | run state, stage output, validation result, budget, candidates, brain context | `decision`, `target_stage`, `instruction`, `selection`, `production_tier`, `rationale` | decision allowed by transition table; tier within budget |
| **ai-brain** (recall) | stage, entities (product, pillar, competitor, hook pattern), query | `notes[]` (id, title, excerpt, why_relevant), `facts[]`, `insights[]` (≤ token budget) | only existing note/fact IDs; size limit |
| **ai-brain** (save) | run summary, stage outputs, results | `notes_to_write[]` (type, title, tags, links, body_md), `memory_updates[]` | append-only for run notes; no edits to verified facts |
| **agent-reach** | research question, niche, channels allowed, peers | `findings[]` (claim, evidence_urls/ids, channel, date), `trends[]` (format, angle, examples, verdict TAKE/ADAPT/SKIP, fit reason), `demand_signals[]`, `gaps_in_evidence` | every finding has evidence; no trend without ≥2 examples |
| **reel-analyzer** | transcript with word timings, frame samples (timestamped), audio stats, caption, public metrics | `hook` {spoken, on_screen, frame0, first_3s}, `beats[]` {t_start, t_end, said, shown, technique}, `pacing` {cuts_per_10s, length_s}, `visual_style`, `camera`, `transitions`, `text_overlays`, `sound`, `core_message`, `problem`, `product_or_solution`, `belief_targeted`, `selling_angle`, `emotional_triggers[]`, `cta`, `target_audience`, `why_watch_save_share`, `reusable_moves[]`, `remake_plan`, `hook_pattern` | timestamps monotonic; all beats inside duration |
| **going-viral** | idea, product facts, objective candidates, insights | `objective` (one), `emotion`, `mechanic`, `nine_boxes` {box → fact_id or null}, `retention_plan` {promise, withheld_payoff, rehooks[], payoff}, `cta_type`, `angle` | boxes cite only verified facts; exactly one objective |
| **viral-hook-writer** | brief, pattern library, recent hooks, model reel analysis | `hooks[10]` {spoken, on_screen (≤7 words), frame0_visual, pattern, mechanism, rubric_scores (8 × 0–2), objective_fit, novelty, total, rationale}, `top3[]` | ≤12 words spoken; ≥5 distinct patterns; novelty vs last 30 hooks |
| **hook-mining** | hook dataset (ours + public competitor), metrics, niche | `patterns[]` {pattern, examples, median_multiple, n}, `power_words[]`, `remixes[]` {source_id, skeleton, new_text} | no remix identical to its source; numbers in remixes must map to our facts |
| **reel-scripter** | brief, chosen hook, nine boxes, verified facts, voice rules, target length | `title`, `objective`, `audience`, `angle`, `hook`, `beats[]` {spoken, on_screen, visual_hint, fact_ids[]}, `voiceover_full`, `cta`, `alt_ctas[2]`, `est_duration_s` | spoken words within length (≈ 2.5 words/s); every claim line has fact IDs |
| **reel-builder** | approved script, asset library, brand visual style, budget tier, model reel analysis | `scenes[]` {order, vo_line, on_screen_text, emphasis_word, visual_direction, camera, transition, sfx, method (`product_asset`/`remotion_motion`/`ai_image_motion`/`ai_video`), asset_id or generation_prompt, est_cost}, `music_brief`, `cover` {text options ≤5 words, frame/visual brief}, `render_spec` | visual changes every beat; total duration ±2 s; text in safe zones; product never shown through AI video |
| **caption-and-hashtags** | script, objective, CTA, niche, hashtag insights | `caption` {first_line, body, cta}, `hashtags[12–15]` {tag, tier}, `first_comment`, `alt_text` | caption ≤2,200 chars; hashtags ≤30 (target 12–15); no unverified claims |
| **content-calendar** | approved ideas, cadence (1–5/day), pillars, timing insights, experiments | `slots[]` {datetime, idea_id, pillar, angle, format, objective, slot_role (primary/test)}, `rotation_check`, `reserves[]` | no same angle twice in a row; times labelled data-based vs hypothesis |
| **content-repurposer** | source (doc, transcript, URL text, product doc) | `ideas[5]` {idea, hook, beats[3], source_excerpt_ref, viral_potential}, `top2[]` | each idea cites a source excerpt |
| **comment-responder** | comment text, media context, CTA rules, lead-magnet definition, thread history | `classification` (keyword_lead / question / praise / complaint / spam / other), `public_reply` (no URL), `private_reply` (optional), `lead` {fields}, `needs_human` + reason, `audience_signal` (topic request, objection) | no URL in public reply; private reply only within 7-day window and once per comment |
| **analytics-readout** | metrics snapshots, baselines, script features, objective | `metric_that_matters`, `vs_median` {metric → multiple}, `diagnosis` (hook/middle/CTA/distribution/unknown), `actions[2]`, `unknowns[]` | every number traceable to stored metrics; unavailable ≠ 0 |
| **ab-hook-tester** | script/idea, objective, existing experiments | design: `hook_a`, `hook_b` (different mechanisms), `hypothesis`, `held_constant[]`, `decision_metric`, `min_sample`; readout: `winner` or `inconclusive`, `evidence` | mechanisms differ; only one variable changes |
| **product-intelligence** | product form data, documents, images, website text | `candidate_facts[]` {kind, statement, source_ref, quote}, `missing_info_questions[]`, `conflicts[]` | each fact quotes its source; all marked unverified |
| **competitor-teardown** | account data (Business Discovery), reel analyses, comment themes (own account only) | `winners_vs_median[]`, `hook_template`, `structure`, `cadence`, `core_messages[]`, `selling_angles[]`, `gaps[]`, `ideas_for_us[3]` | no competitor text reused verbatim; metrics from stored data |
| **humanizer** | text, voice samples, mode (script/caption) | `revised_text`, `changes[]` {pattern, before, after}, `facts_preserved: true` | no added or dropped facts, numbers or names (diff check) |
| **claims-guard** | script/caption/cover/on-screen text, verified facts, restrictions | `claims[]` {text, location, fact_id or null, verdict}, `pass`, `fixes[]` | pass only if every claim has a verified fact |
| **video-qa** | sampled frames (timestamps), subtitles, word timings, spec report, storyboard | `issues[]` {t, type (legibility, safe_zone, frozen, desync, subtitle_error, artifact, product_misrepresentation), severity}, `pass`, `fix_stage` | pass requires 0 critical issues; combined with ffprobe and frame-diff checks |
| **learning-loop** | new metrics, readouts, experiments, existing insights, current strategy params | `insights[]` {statement, dimension, effect_size, n, confidence, evidence_ids}, `retire[]`, `param_updates[]` (bounded), `experiments_to_run[]`, `brain_notes[]` | bounds enforced (§8.4); language "associated with", not "caused" |
| **skill-evolution** | target skill version, supporting insights, eval failures, recent outputs | `candidate_instructions_md`, `diff_summary`, `expected_improvement`, `eval_focus[]`, `risks[]` | cannot touch `_shared/honesty-rules.md` or schemas without flag; output goes to `candidate` only |

---

## 6. Persistent AI Brain

### 6.1 Principles (kept from the reference)

- Recall **only what is relevant** to the current stage, within a token budget. Never reload everything.
- Session/run notes are **append-only**. Facts change only through verification.
- Never invent memories; "not in memory yet" is a valid result.
- Tags and links connect notes, plus an index note (map of content).

### 6.2 Storage model (PostgreSQL is the source of truth)

| Layer | Tables | Purpose |
|---|---|---|
| Structured knowledge | `brand_profiles`, `products`, `product_facts`, `product_assets`, `competitors`, `competitor_accounts`, `reference_reels`, `reel_analyses`, `hook_patterns` | Exact, queryable facts |
| Performance memory | `published_reels`, `reel_metrics`, `learning_insights`, `experiments` | What worked, with evidence |
| Narrative memory | `brain_notes` (id, brand_id, path, type, title, tags[], links[], body_md, source_ref, append_only, version, updated_by) | Human-readable notes: voice, playbooks, run notes, decisions |
| Working memory | `ai_memory` (type, content, importance, expires_at) | Short preferences/decisions extracted by ai-brain save |
| Optional semantic index | `embedding vector` on `brain_notes` / `ai_memory` (pgvector) | Added only if tag/entity recall proves insufficient |

### 6.3 Markdown brain (Obsidian-compatible)

Generated from the DB and exported to `brain/` (local folder and an R2 copy). It can be opened in Obsidian or browsed and edited on the dashboard's AI Memory page.

```
brain/
├─ MOC.md                            # index: one line per note
├─ brand/identity.md · voice.md · audience.md · do-not-say.md
├─ products/<product-slug>.md        # rendered from verified product_facts (read-only render)
├─ competitors/<handle>.md           # teardown summaries + selling angles + gaps
├─ playbook/hooks.md                 # pattern library with our medians (from hook_patterns)
├─ playbook/formats.md · angles.md · posting-times.md
├─ experiments/<date>-<slug>.md      # hypothesis, arms, result
├─ insights/active.md · retired.md
└─ runs/<YYYY-MM-DD>-<slug>.md       # append-only note per Factory Run (decisions, hook, result links)
```

**Sync rules:**
- Rendered notes (products, playbooks, insights) are **read-only views** regenerated from tables.
- Authored notes (voice, do-not-say, strategy notes) are editable in the dashboard. Edits write `brain_notes` (versioned) and are audit-logged.
- Run notes are append-only.
- Edits made outside the dashboard (e.g. in Obsidian) are imported via an explicit "Import changes" action that shows a diff and needs approval. They are never auto-ingested, because brain text is fed to Claude and must stay trusted.

### 6.4 Recall algorithm (`packages/brain`)

1. The stage declares the entities it needs (product ID, pillar, competitor IDs, hook patterns, objective).
2. Fetch:
   - verified facts for the product;
   - active insights for those dimensions, ranked by confidence × recency;
   - authored voice notes;
   - the last 30 hooks and angles (for novelty);
   - relevant competitor notes;
   - the last 3 run notes for the same pillar.
3. Trim to the stage's token budget by priority: facts > voice > insights > competitor > run notes.
4. Pass to the skill as delimited context blocks with IDs, so outputs can cite them.

### 6.5 Save ("wrap up")

At the end of each Factory Run and after each learning cycle, `ai-brain` (save) writes the run note and proposes `ai_memory` updates. Duplicates are merged and stale entries expired. The backend applies only allowed writes (never to `product_facts`).

---

## 7. Video production and publishing pipeline

### 7.1 Production methods (chosen per scene by `reel-builder`, priced by the backend)

| Method | Use | Implementation | Approx. cost |
|---|---|---|---|
| `product_asset` | Any depiction of the actual product | Your images/videos; crop, pan, zoom, cut-outs in Remotion | ~$0 |
| `remotion_motion` | Hook graphics, kinetic text, counters, lists, UI mockups, CTA card | Remotion React templates in `packages/render` | ~$0 (CPU) |
| `ai_image_motion` | Lifestyle/context scenes, backgrounds | Image API → parallax/Ken Burns in Remotion | ~$0.02–0.10/image |
| `ai_video` | Cinematic/acting beats only | Video-gen adapter (Veo family / Runway / Kling), 9:16 | ~$0.05–0.40/s |

Rules:
- AI never renders the product performing anything (no fabricated demos).
- AI visuals used → `is_ai_generated=true` on the container.
- Licensed or AI music only (the API cannot attach Instagram library music).

### 7.2 S8 production steps (worker, `render` + `media` queues)

1. **Cost check:** sum scene estimates vs the per-Reel cap. If over, `content-factory` must downgrade methods or escalate.
2. **Assets:** resolve product assets from R2; submit AI image/video jobs in parallel (idempotent keys); poll; store in `video_assets` with provider, model, prompt and cost.
3. **Voiceover:** TTS from `voiceover_full` with the brand voice → audio + word timestamps (from the provider, or forced alignment via STT on our own audio).
4. **Subtitles:** word-level timing → burned-in animated captions (emphasis word highlighted) + `.srt` stored.
5. **Composition:** Remotion renders 1080×1920 at 30 fps from `render_spec`. Scene cuts are aligned to the VO word cues (lead about 10 frames, as the reference suggests). Branding/logo and an end CTA card that uses the same keyword the comment-responder rule uses.
6. **Finishing (FFmpeg):** H.264 High, AAC 48 kHz stereo, loudness normalization to about −14 LUFS, `+faststart`, ≤ 300 MB.
7. **Cover:** a frame or composed cover from `cover` brief; text kept in safe zones.

### 7.3 S9 Video quality check

- **Deterministic:** ffprobe spec (resolution, fps, codecs, duration 3 s–15 min, bitrate, audio present); black/frozen frame detection (frame difference over ~1 s windows while VO speaks); loudness range; subtitle timing vs word timings; text bounding boxes inside safe zones (from Remotion layout data).
- **`video-qa` skill:** frames sampled at about 2 fps (10 fps for the first 3 s) + subtitles → legibility, artifacts, desync, product misrepresentation, and the hook rubric re-checked on the actual frames.
- **Outcome:** pass → S10. Fail → `content-factory` revises S7 (storyboard) or re-runs single scenes in S8 (max 2), then escalates.

### 7.4 S11 Publishing (official Instagram API, Facebook Login for Business)

State machine per `publishing_queue` item:

```
scheduled → preflight → container_creating → container_processing → ready → publishing → published
                 │              │                     │                         │
                 └─ blocked     └─ failed (retryable) └─ error/expired → failed └─ needs_reconcile
```

1. **Preflight:**
   - kill switch off;
   - mode allows publishing (test mode needs gate-2 approval);
   - daily cap not reached;
   - `GET /{ig-id}/content_publishing_limit` (API limit is 100 posts / 24 h);
   - token valid;
   - duplicate check (same `video_project_id` or file checksum never published).
2. **Create container:** `POST /{ig-id}/media` with `media_type=REELS`, `video_url` (short-lived presigned R2 URL) or resumable upload, `caption`, `share_to_feed`, `cover_url` or `thumb_offset`, `is_ai_generated`, and optionally `trial_params` (experiments).
3. **Processing:** poll `status_code` about once per minute, at most 5 minutes per attempt (FINISHED / IN_PROGRESS / ERROR / EXPIRED).
4. **Publish:** `POST /{ig-id}/media_publish` (`creation_id`) → store `ig_media_id` + permalink (unique constraint).
5. **After publish:**
   - post the first comment (hashtags/question) via the comment API;
   - arm the `comment-responder` rule for this media;
   - schedule insights snapshots;
   - write the audit log and run note.

**Safety:**
- `idempotency_key` unique per (video project, slot), plus a Redis lock.
- Ambiguous failures (timeouts after `media_publish`) → `needs_reconcile`: list recent media and match caption hash/time before any retry. No blind retries.
- Backoff with jitter on 429/5xx; Meta error codes classified retryable or permanent.
- Emergency stop: the dashboard button sets `publishing_paused` and pauses the BullMQ publish queue. It is checked again immediately before `media_publish`.

### 7.5 Comment Responder (continuous, after S11)

| Step | API (official) | Default behaviour |
|---|---|---|
| Ingest comments | `comments` webhook (needs **Advanced Access**) or polling `GET /{media-id}/comments` every ~10 min for Reels < 14 days old | Polling first; webhook after access is granted |
| Classify | `comment-responder` skill | keyword_lead / question / praise / complaint / spam / other |
| Public reply | `POST /{comment-id}/replies` (`instagram_manage_comments`) | Keyword leads: auto-reply allowed from a pre-approved template, **link-free**. Questions/complaints: drafted, human approves |
| Private reply (DM) | `POST /{ig-id}/messages` with `recipient.comment_id` (`instagram_manage_messages`) | **One** private reply per comment, within **7 days**; follow-ups only if the person replies, within 24 h of their reply |
| Lead capture | `leads` table (commenter IG-scoped ID, username, media, keyword, status) | Lead list on the dashboard |
| Moderation | hide/unhide `POST /{comment-id}` | Suggested only; human confirms |
| Audience signals | → `ai_memory` / `agent-reach` demand signals | Topic requests feed S4 |

Honesty rules: the DM must deliver exactly what the CTA promised; no link in public replies; unmatched comments go to a human; an assistant never claims to be a person. Whether a link in the DM is allowed or advisable is to be confirmed against Meta's messaging policy in Phase 5.

---

## 8. Analytics and learning feedback loop

### 8.1 S12 collection

- Insights snapshots at **1 h, 24 h, 72 h, 7 d, 28 d** per Reel (data can lag up to 48 h).
- Metrics: `views`, `reach`, `likes`, `comments`, `shares`, `saved`, `reposts`, `total_interactions`, `ig_reels_avg_watch_time`, `ig_reels_video_view_total_time`, `reels_skip_rate`; account-level follower and profile activity daily.
- **NULL = unavailable, 0 = measured zero.** Metrics Meta marks "in development" are flagged in the UI.
- No per-Reel retention curve exists in the API. The reference's "drop at 3s/12s/end" diagnosis uses `reels_skip_rate` (first-3-seconds skips) and average watch time vs duration.

### 8.2 Readouts (`analytics-readout`)

- Per Reel at 72 h and 7 d: the metric that matters for that Reel's objective, multiples vs the rolling median of the last 30 Reels, diagnosis, two actions, unknowns.
- Weekly and monthly: best/worst Reels, best hooks and patterns, pillars, angles, publishing times, week-over-week.

### 8.3 Daily learning (`learning-loop`, 05:00)

```
new snapshots ─► feature table (hook pattern, mechanic, objective, pillar, product, angle, duration,
                 scenes, method mix, cuts/10s, CTA type, post hour/day, cover style, experiment arm)
             ─► analytics.baselines (rolling medians)  ─► effect sizes per dimension
             ─► learning-loop skill: candidate insights + retirements + experiment proposals
             ─► backend applies bounded updates  ─► ai-brain.save (playbooks, insights notes)
             ─► hook-mining library refresh  ─► content-factory reprioritises idea queue (S14)
```

Insight lifecycle:
- seeded reference heuristics start as `hypothesis`;
- n ≥ 5 with a consistent direction → `weak`;
- replicated or confirmed by an experiment → `moderate` / `strong`;
- contradicted → `retired`.

Statements use "associated with"; causal language is reserved for completed experiments.

### 8.4 Automatic strategy improvement, with bounds

| Parameter | Auto-update allowed | Bound per week | Beyond bound |
|---|---|---|---|
| Hook pattern weights in ranking | Yes | ±20% relative | Proposal → approval |
| Pillar mix in calendar | Yes | ±10 percentage points | Proposal → approval |
| Posting time slots | Yes | Move ≤ 2 slots | Proposal → approval |
| Daily cadence | No | — | Always approval |
| Budget caps, models, production tiers | No | — | Always approval |
| Skill instructions | No | — | `skill-evolution` → eval → approval |

Every automatic update is audit-logged with its evidence and can be reverted from the Learning Centre.

### 8.5 Experiments (`ab-hook-tester`)

- One variable per experiment (hook mechanism, cover, length, post time, angle); everything else held constant.
- The primary metric is chosen up front (hooks: `reels_skip_rate` and 3 s hold; saves objective: `saved`/reach).
- A minimum sample is set before the experiment starts. Results are `winner` or `inconclusive`.
- Instagram **trial Reels** (`trial_params`) are used where suitable; they are shown to non-followers first.

### 8.6 Skill evolution (`skill-evolution`, monthly or on demand)

```
repeated insights / eval failures → candidate version (status=candidate)
 → diff shown → eval harness runs old vs new on the same suite
   (deterministic assertions + LLM-judge rubric + replay of last 10 real inputs)
 → proposal: expected improvement, eval deltas, cost delta, risks
 → owner/admin approves (audit-logged) → active_version_id switched atomically
 → previous version retained → one-click rollback
```

No code path lets an AI step activate a version. Activation is a human-authenticated API call.

---

## 9. Database schema (rev. 2)

Same conventions as rev. 1: UUIDs, timestamps, enums, `brand_id` scoping, JSONB only for variable payloads, nullable metrics.

```
users ─< memberships >─ brand_profiles
brand_profiles ─< products ─< product_facts            products ─< product_assets
brand_profiles ─< content_pillars
brand_profiles ─< competitors ─< competitor_accounts ─< reference_reels ─1 reel_analyses
brand_profiles ─< research_findings (agent-reach)       brand_profiles ─< repurpose_sources
brand_profiles ─< hook_patterns (hook-mining library)
brand_profiles ─< content_calendars ─< calendar_slots ─1 content_ideas
content_ideas ─< factory_runs ─< factory_stage_runs
factory_runs ─1 strategy_briefs (going-viral) ─< hook_variants
factory_runs ─1 scripts ─1 storyboards ─< storyboard_scenes
factory_runs ─1 video_projects ─< video_assets
video_projects ─1 publishing_queue ─1 published_reels ─< reel_metrics
published_reels ─< ig_comments ─< comment_actions        brand_profiles ─< comment_rules, leads
brand_profiles ─< experiments, learning_insights, strategy_param_changes
brand_profiles ─< brain_notes (versioned), ai_memory
skill_definitions ─< skill_versions ─< skill_evaluations ; skill_change_proposals
integrations (encrypted tokens) ; audit_logs (append-only) ; system_controls (kill switch, caps, mode)
```

Changes since rev. 1:
- **New:** `research_findings`, `repurpose_sources`, `hook_patterns`, `content_calendars`/`calendar_slots`, `strategy_briefs`, `ig_comments`, `comment_actions`, `comment_rules`, `leads`, `brain_notes`, `strategy_param_changes`.
- **Renamed:** `workflow_runs/steps` → `factory_runs`/`factory_stage_runs`.
- **Removed:** `content_strategies`, replaced by calendars + briefs.

Key tables, new or changed:

| Table | Key columns |
|---|---|
| `factory_runs` | id, brand_id, idea_id, slot_id, status, current_stage (S1–S14), mode, budget_cap_usd, spent_usd, gate1_approved_by/at, gate2_approved_by/at, started_at, finished_at |
| `factory_stage_runs` | id, run_id, stage, attempt, skill_version_id, input_snapshot jsonb, output_snapshot jsonb, validation jsonb, decision jsonb (content-factory), tokens_in/out, cost_usd, latency_ms, status, error |
| `hook_patterns` | id, brand_id, pattern enum, skeleton, examples jsonb, n, median_multiple, power_words text[], source(`own`,`competitor_public`,`seed`), updated_at |
| `research_findings` | id, brand_id, channel, kind(`trend`,`demand`,`format`), statement, evidence jsonb (urls/ids), verdict, captured_at, expires_at |
| `strategy_briefs` | id, run_id, objective, emotion, mechanic, nine_boxes jsonb (box → fact_id/null), retention_plan jsonb, cta_type, angle |
| `calendar_slots` | id, calendar_id, scheduled_for, pillar_id, angle, format, objective, slot_role, idea_id, experiment_id, time_basis(`data`,`hypothesis`) |
| `comment_rules` | id, brand_id, media_id (nullable), keywords text[], public_reply_template, private_reply_template, deliverable_ref, auto_reply boolean, active |
| `ig_comments` | id, published_reel_id, ig_comment_id (unique), from_ig_id, username, text, created_at, classification, needs_human |
| `comment_actions` | id, comment_id, action(`public_reply`,`private_reply`,`hide`), text, status, approved_by, sent_at, ig_response_id |
| `leads` | id, brand_id, ig_scoped_id, username, source_comment_id, keyword, status(`new`,`contacted`,`replied`,`qualified`,`closed`), notes |
| `brain_notes` | id, brand_id, path (unique per brand), type(`rendered`,`authored`,`run`), title, tags text[], links text[], body_md, source_ref, version, updated_by |
| `strategy_param_changes` | id, brand_id, param, old_value, new_value, evidence_insight_ids, applied_by(`learning_loop`,`user`), reverted_at |

Unchanged from rev. 1 (definitions kept): `users`, `memberships`, `brand_profiles`, `content_pillars`, `products`, `product_facts`, `product_assets`, `competitors`, `competitor_accounts`, `reference_reels`, `reel_analyses`, `content_ideas`, `scripts`, `hook_variants`, `storyboards`, `storyboard_scenes`, `video_projects`, `video_assets`, `publishing_queue`, `published_reels`, `reel_metrics`, `experiments`, `learning_insights`, `ai_memory`, `skill_definitions`, `skill_versions`, `skill_evaluations`, `skill_change_proposals`, `integrations`, `audit_logs`, `system_controls`.

**Key indexes:**
- `factory_runs(brand_id, status)`
- `factory_stage_runs(run_id, stage, attempt)`
- `publishing_queue(state, scheduled_for)` + unique `idempotency_key`
- unique `published_reels.ig_media_id`
- `reel_metrics(published_reel_id, age_bucket)` unique
- unique `ig_comments.ig_comment_id`
- `hook_patterns(brand_id, pattern)`
- `learning_insights(brand_id, status, dimension)`
- unique `brain_notes(brand_id, path)`

**Migrations:** Drizzle SQL migrations committed and reviewed; expand → backfill → contract; Neon branches for dev, preview and main; no `push` to production.

---

## 10. Research channels for `agent-reach` (official/permitted only)

| Channel | What it gives | Limits / notes |
|---|---|---|
| Instagram Business Discovery | Public profile + recent media of Business/Creator accounts: caption, like_count (unless hidden), comments_count, view_count | No saves/shares; personal accounts not queryable |
| Instagram Hashtag Search | Top/recent public media for a hashtag | **30 unique hashtags per rolling 7 days**; `top_media` capped at 200 results from 16 Feb 2027 |
| Claude web search / web fetch (server tools) | Articles, news, product pages, public discussions | Results stored with URLs; content treated as untrusted data |
| ~~Reddit official API~~ | **Prohibited (rev. 3 §A.2)** | — |
| ~~YouTube Data API~~ | **Prohibited (rev. 3 §A.2)** | — |
| RSS / your newsletters / your long-form content | Repurposing and topical sources | — |
| User-supplied files | Competitor Reels you recorded or downloaded legitimately, transcripts, notes | Main input for full frame-by-frame competitor analysis |

`reel-analyzer` runs on **your own Reels** (files in R2) and on **user-supplied reference files**. For competitor media without a file, it runs a reduced analysis (caption + metrics + any transcript you paste) and marks lower confidence.

---

## 11. Security, reliability, compliance (unchanged from rev. 1, plus comments)

- **Auth and access:** Better Auth sessions, optional TOTP 2FA, RBAC (owner/admin/editor/viewer). Approvals, live mode, integrations and skill activation are owner/admin only.
- **Secrets:** platform env vars only; OAuth tokens encrypted at rest with AES-256-GCM (versioned key); never sent to the frontend.
- **Validation:** Zod on all API inputs and all skill outputs; presigned uploads with MIME and size limits.
- **Webhooks:** `X-Hub-Signature-256` verified with the app secret (HMAC-SHA256); respond 200 quickly; process asynchronously; idempotent by comment ID.
- **Budgets:** per-Reel cap, daily cap and Anthropic Console spend limit; checked before every paid call.
- **Reliability:** test mode by default, kill switch, idempotency, reconcile-before-retry.
- **Operations:** append-only audit logs, Sentry, alerts (publish failure, token expiry, budget hit, queue stall), Neon PITR + weekly `pg_dump` to a separate R2 bucket, R2 versioning.
- **Untrusted data:** competitor captions, transcripts, comments, web pages and imported brain edits are passed to Claude inside delimited data blocks, with instructions to treat them as data. Research skills have read-only tools, and outputs are schema-validated.
- **Meta permissions:**
  - publishing and insights: `instagram_basic`, `instagram_content_publish`, `instagram_manage_insights`, `pages_read_engagement`, `pages_show_list`;
  - Comment Responder: `instagram_manage_comments`, `instagram_manage_messages`;
  - `business_management` if a Business Manager is used.

  Standard Access covers accounts you own and have added to the app. **The comments webhook needs Advanced Access** (App Review), so polling is the default until it is granted.

---

## 12. Services and costs (from rev. 1; prices to be confirmed against live vendor pages before integration)

**Claude API is billed separately from your Claude subscription.** It needs an Anthropic Console account with credits, a server-side key and a spend limit.

**Fixed infrastructure: ≈ $45–110/month**

| Service | Cost |
|---|---|
| Vercel Pro | $20 |
| Worker host (Railway/Fly) | $20–60 |
| Redis | $5–10 |
| Neon | $0–19 |
| R2 | < $3 |
| Licensed music | $10–20 |
| Remotion | Free if your team is ≤ 3 people; company license required at 4+ |

**Per-Reel variable cost (35 s)**

| Item | Template / product assets | Mixed (2 AI clips, Fast) | Cinematic (all AI video) |
|---|---|---|---|
| Claude (≈ 18–22 skill calls incl. revisions, cached) | $1.00–1.80 | $1.00–1.80 | $1.00–1.80 |
| Video QA vision | $0.10–0.25 | $0.10–0.25 | $0.10–0.25 |
| AI video (incl. retries) | $0 | $1.80–2.50 | $12–15 |
| AI images | $0.20–0.50 | $0.20–0.40 | $0–0.20 |
| TTS + alignment | $0.05–0.10 | $0.05–0.10 | $0.05–0.10 |
| **Total** | **≈ $1.40–2.70** | **≈ $3.20–5.10** | **≈ $13–17** |

**Other recurring costs:**
- Comment Responder: ≈ $0.002–0.01 per comment classified.
- Daily learning + research: ≈ $0.50–1.50/day.
- Weekly calendar + competitor refresh: ≈ $2–5/week.

**Monthly at 3 Reels/day:** ≈ $150–500 variable for a template/mixed blend, plus fixed costs.

Model defaults: Claude Opus 5.5 with adaptive thinking; effort per skill (`low` for caption/comment classification, `high` for factory decisions, strategy and analysis). Using a cheaper model for specific skills is a setting you can choose; it is not assumed.

---

## 13. Risks and limitations

| Risk | Mitigation |
|---|---|
| Meta API/permission changes; comments webhook needs Advanced Access | Pin API version; polling fallback; isolate in `packages/instagram`; early access spike in Phase 2 |
| Instagram suppressing unoriginal or AI-heavy content | Format-not-words rule, real product assets first, AI label, start at 1/day and ramp on evidence |
| 5/day may cannibalise reach | Cadence changes need approval; tested as an experiment |
| No sanctioned download of competitor videos | User-supplied files; reduced-confidence analysis otherwise |
| Video-gen model churn and price changes | Adapters, fallbacks to Remotion/product assets, caps |
| Hallucinated claims | Verified facts only + claims-guard + human fact verification |
| False learnings from small samples | Medians, effect sizes, confidence levels, experiments, "not enough signal" |
| Master skill making bad routing decisions | Hard transition table, retry limits, forced escalation, eval suite for content-factory |
| Prompt injection via comments, captions, web | Delimited data blocks, read-only research tools, schema validation, no tool access in comment-responder |
| Private reply/DM policy limits (one per comment, 7 days, 24 h follow-up) | Enforced in code before any send |
| Remotion rendering resources | Dedicated worker, 1–2 concurrent renders, Lambda option later |
| Token expiry | System User token preferred; expiry alerts; preflight token check |

---

## 14. Implementation roadmap (rev. 2)

Each phase ends with a demo and your approval.

| Phase | Build | Skills delivered | Exit criteria |
|---|---|---|---|
| **1. Architecture** | This blueprint | — | You approve rev. 2 |
| **2. Foundation** (~1–1.5 wk) | Monorepo; React shell with all dashboard pages as routes; Hono API; Drizzle schema + migrations on a Neon dev branch; Better Auth + RBAC; R2 presigned uploads; Redis/BullMQ worker skeleton; `system_controls`, `audit_logs`; CI; docker-compose dev stack; Meta app access spike (read-only `me` call on your account, if you approve connecting it) | — | Log in, create brand, upload an asset, run a test job; no paid AI calls |
| **3. Skill runtime + brain + core creative skills** (~2.5–3 wk) | `skills-runtime` (loader, context builder, Claude runner with caching, schema validation, cost logging, seeding); Factory Run engine (stages, transitions, gates, budgets) running S1, S4–S7 and S10; AI Brain (tables, recall, save, Markdown render/export); product fact verification UI; Script Studio | content-factory, ai-brain, product-intelligence, going-viral, viral-hook-writer, reel-scripter, humanizer, claims-guard, caption-and-hashtags, content-repurposer | From your verified product facts, a Factory Run produces a ranked hook set, a fact-cited script and a caption, with gate 1 shown in the UI |
| **4. Research + competitor analysis** (~2 wk) | `research` adapters (Business Discovery, Hashtag Search, Claude web search); frame extraction + STT pipeline; competitor library UI; hook pattern library | agent-reach, reel-analyzer, competitor-teardown, hook-mining | Competitor accounts synced; uploaded Reels analysed with message/selling angle; hook library feeds the hook writer |
| **5. Video production + QC** (~3 wk) | Remotion templates (hook, kinetic text, list, product showcase, CTA card, captions); TTS + alignment; subtitles; one image + one video-gen adapter; FFmpeg finishing; covers; Video Production Studio with cost per Reel | reel-builder, video-qa | A Factory Run renders a spec-valid 1080×1920 Reel that passes QC, without manual editing |
| **6. Calendar + publishing + comments** (~2 wk) | Meta OAuth + encrypted tokens; publishing state machine; scheduler; queue UI; kill switch; test → live switch; comment ingestion (polling), replies, private replies, leads UI | content-calendar, comment-responder | First Reel published to your account in test mode after gate 2; duplicate/failure-injection tests pass; a keyword comment produces an approved reply + DM + lead |
| **7. Analytics + learning + experiments** (~2 wk) | Insights snapshots; analytics dashboard (unavailable ≠ 0); baselines; feature table; daily learning job; bounded parameter updates with revert; experiments incl. trial Reels; Learning Centre UI | analytics-readout, learning-loop, ab-hook-tester | Readouts on real Reels; first evidence-backed insights; one experiment running; S14 reprioritises the next run |
| **8. Skill evolution + release** (~2 wk) | Eval suites for all 22 skills; eval harness; proposal/diff/approve/rollback UI; full end-to-end and failure tests; security review; backup restore drill; deploy; runbooks | skill-evolution | A skill change evaluated, approved, activated and rolled back; 7 days of supervised live operation at 1/day, then ramp |

Total ≈ 14–16 weeks.

Milestones:
- **End of Phase 3:** scripts and captions in your brand voice.
- **End of Phase 5:** finished videos.
- **End of Phase 6:** auto-publishing in test mode.
- **End of Phase 7:** the full closed loop.

---

## 15. Decisions needed before Phase 2

1. **Instagram account:** Business or Creator? Linked to a Facebook Page? Do you have a Meta Business Manager (for a non-expiring System User token)?
2. **Team size:** ≤ 3 people (Remotion free) or 4+ (company license)?
3. **Budget:** monthly cap for AI + media (e.g. $300 / $750 / $1,500) and the per-Reel cap.
4. **Worker host:** Railway (recommended), Fly.io or a VPS?
5. **Voice:** stock AI voice, or a consented clone of a real person?
6. **Comment Responder scope:** auto-send keyword-rule replies, or human approval for every reply at first (recommended)? What is your first lead magnet or deliverable?
7. ~~Research sources~~: resolved in rev. 3: Reddit and YouTube APIs are prohibited.
8. **Approve rev. 2**, including the 7 extension skills and the stage/gate design, or tell me what to change.

Nothing has been installed, connected or integrated. Phase 2 starts only after your approval.
