---
name: hook-mining
description: "Build and maintain the reusable hook library: extract hook structures from analyses and own analytics, categorise them by pattern, audience, emotion and objective, attach performance evidence, never store competitor wording. Use for \"build a hook library\", \"mine hooks\", \"which hook patterns work\"."
argument-hint: "[source files: teardowns, analytics]"
metadata:
  version: "0.1.0"
  status: draft
  stage: S5
---
# Hook Mining (hook library)

> **Status: draft v0.1.0.** The instructions below are usable; they are refined and evaluated in Phase 4
> (see [changelog.md](changelog.md)). Stage: **S5**.

## Purpose
Turn observed hooks into reusable, evidence-tagged patterns that viral-hook-writer can draw on.

## When to use
- After reel-analyzer / competitor-teardown
- After analytics-readout identifies strong hooks
- Library review

## When not to use
- Writing hooks for a specific Reel (use viral-hook-writer)

## Inputs
- Schema: [input.schema.json](input.schema.json). Required: `sources`.
- Read from memory and files (only these):
  - `memory/hooks/hook-library.md`
  - `memory/hooks/hook-playbook.md`
  - `the supplied analysis/analytics files`
- If a required input is missing, set `meta.status` to `blocked` or `partial`, list it in `meta.missing_inputs`, and ask the owner. Do not invent it.

## Procedure
1. Collect candidate hooks from the sources (each with its source reference).
2. Abstract each into a structure with [placeholders]; drop the original wording.
3. Assign category, audience, emotional angle and objective.
4. Attach performance evidence: own-account metrics (verified) > observed competitor engagement > none. Never invent.
5. Merge duplicates with existing library entries; supersede rather than delete.

## Output
- Write a JSON file `{ "meta": {...}, "result": {...} }` matching [output.schema.json](output.schema.json).
  `meta` = skill `hook-mining`, skill_version `0.1.0`, run_id (when in a run), created_at (ISO time), status, inputs_used, missing_inputs, warnings.
- Location: `memory/hooks/hook-library.md (add/supersede entries)`; `content/<run>/05-hook-mining.json (when in a run)`.
- Validate: `node tools/validate.mjs hook-mining <file.json>`. Fix and re-run on failure (max 2 retries, then report the error).
- Then show the owner a short readable summary (not the raw JSON unless asked).

## Quality bar
- No verbatim competitor text
- Evidence labelled
- No duplicate patterns

## Hard rules
- [Originality](../../../shared/rules/originality.md)
- [Honesty labels](../../../shared/rules/honesty-labels.md)
- [Untrusted content](../../../shared/rules/untrusted-content.md)
- Project rules in `.claude/CLAUDE.md` always apply.

## Memory updates
- memory/hooks/hook-library.md entries HP-###; playbook summary refreshed when categories change.
