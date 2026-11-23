---
name: skill-evolution
description: "Improve one skill safely: observation → proposal → draft in skills-lab → evaluation against the current version → owner approval → activation with version bump → monitoring → rollback if needed. Never overwrites an active skill without approval. Use for \"improve the hook-writing skill\", \"update a skill\", \"roll back a skill\"."
argument-hint: "[skill name] [observation]"
metadata:
  version: "0.1.0"
  status: draft
  stage: on_demand
---
# Skill Evolution

> **Status: draft v0.1.0.** The instructions below are usable; they are refined and evaluated in Phase 7
> (see [changelog.md](changelog.md)). Stage: **on_demand**.

## Purpose
Change skills deliberately, with evidence, evaluation and a rollback path.

## When to use
- Owner asks to improve or roll back a skill
- learning-loop raised a skill proposal

## When not to use
- One-off tweaks to a single output (just revise the output)

## Inputs
- Schema: [input.schema.json](input.schema.json). Required: `skill`, `action`.
- Read from memory and files (only these):
  - `.claude/skills/<skill>/ (current)`
  - `skills-lab/<skill>/`
  - `memory/skills/skill-improvement-history.md`
  - `the evidence files`
- If a required input is missing, set `meta.status` to `blocked` or `partial`, list it in `meta.missing_inputs`, and ask the owner. Do not invent it.

## Procedure
1. State the observation and evidence (outputs, analytics, owner feedback).
2. Write a proposal: what changes, why, expected effect, risk.
3. Copy the current skill to skills-lab/<skill>/proposed/<new-version>/ and edit the copy only.
4. Run the skill's evaluations on current vs proposed (blind evaluator subagent in Phase 7; until then, deterministic checks + side-by-side for the owner).
5. Present results and the diff; wait for the owner's explicit approval.
6. On approval only: tools/promote-skill.mjs (Phase 7) archives current, activates proposed, bumps version/changelog/registry, commits.
7. Monitor the next runs; roll back with tools/rollback-skill.mjs on regression (also needs approval).

## Output
- Write a JSON file `{ "meta": {...}, "result": {...} }` matching [output.schema.json](output.schema.json).
  `meta` = skill `skill-evolution`, skill_version `0.1.0`, run_id (when in a run), created_at (ISO time), status, inputs_used, missing_inputs, warnings.
- Location: `skills-lab/<skill>/proposed/<version>/`; `skills-lab/<skill>/evals/<date>.json`; `memory/skills/skill-improvement-history.md (append, via tools/append-history.mjs)`.
- Validate: `node tools/validate.mjs skill-evolution <file.json>`. Fix and re-run on failure (max 2 retries, then report the error).
- Then show the owner a short readable summary (not the raw JSON unless asked).

## Quality bar
- Evidence-based
- Evaluated before approval
- Rollback path recorded

## Hard rules
- [Approval policy](../../../shared/rules/approval-policy.md)
- [Honesty labels](../../../shared/rules/honesty-labels.md)
- Project rules in `.claude/CLAUDE.md` always apply.

## Memory updates
- memory/skills/skill-improvement-history.md (append-only).
