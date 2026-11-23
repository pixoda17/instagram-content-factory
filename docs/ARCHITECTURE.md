# Architecture

The design and its reasons are in [BLUEPRINT.md](BLUEPRINT.md) (rev. 4). This page describes what exists **now**.

## Layers

| Layer | Where | Who executes it |
|---|---|---|
| Project rules + request routing | `.claude/CLAUDE.md` | Claude Code loads it at session start |
| Permissions | `.claude/settings.json` | Claude Code (denies reading `.env`, blocks the future live-publish tool) |
| 22 skills | `.claude/skills/<name>/` | Claude, when a skill is loaded (by description match or `/name`) |
| Shared rules, rubrics, schemas, registry | `shared/` | Read by skills; schemas used by `tools/` |
| AI Brain | `memory/` (Phase 3) | Claude reads/writes Markdown; history files via `tools/append-history.mjs` |
| Deterministic tools | `tools/` | Node scripts run by Claude through Bash |
| Configuration and locks | `config/factory.config.json` (+ schema) | Checked by `tools/validate.mjs --config` and `check-skills` |
| Per-Reel packages | `content/<YYYY-MM-DD>-<slug>/` | Created by `content-factory` |

No server, database, queue, container or cloud service exists. The only npm dependencies are `ajv` and
`ajv-formats` (JSON Schema validation).

## Data flow for one Reel

```
owner request ──► content-factory (playbook) ──► stage skill (instructions) ──► JSON output
                        ▲                                                      │
                        │                     tools/validate.mjs ◄─────────────┘
                        │                           │ valid?
                        └──── run.json (state) ◄────┘
```

Every stage output has the same envelope (`meta` + `result`). `meta` is defined in
`shared/schemas/common.schema.json`, together with the reusable definitions that carry the safety rules:
- `labelled`: an honesty label, plus a source unless it's an interpretation.
- `metric`: `null` when unavailable, never 0.
- `factId`: `F-<CODE>-NNN`.
- `claim`.
- `score`.

## Safety rules enforced in code (Phase 2)

| Rule | Where |
|---|---|
| S11 cannot be `passed` without `approval.status: approved` + owner quote + approval file | `content-factory/output.schema.json` |
| Any non-supported claim forces claims-guard `block` | `claims-guard/output.schema.json` |
| Script benefits/claims must cite ≥ 1 fact id | `reel-scripter/output.schema.json` |
| Video QA cannot pass with a failed or unmeasured check | `video-qa/output.schema.json` |
| Content audit with a blocker must `block` | `content-audit/output.schema.json` |
| Skill activation/rollback needs the owner's quote | `skill-evolution/output.schema.json` |
| Comment replies can never be marked sent | `comment-responder/output.schema.json` |
| Storyboards can never claim AI-generated footage | `reel-builder/output.schema.json` |
| Missing metrics are null, never 0; observed/verified data needs a source | `shared/schemas/common.schema.json` |
| ₹0 locks paid services; live publishing locked; max 5 Reels/day | `config/factory.config.schema.json` |
| History files are append-only and tamper-evident (hash chain) | `tools/append-history.mjs` |
| Drafts cannot sit in the active skill folder; registry must match SKILL.md versions | `tools/check-skills.mjs` |

**Limits of this enforcement:** schemas check what Claude writes to files. They cannot stop Claude from
saying something in chat. Approval still depends on Claude following `approval-policy.md`, and a hash check
at publish time is added in Phase 6.
