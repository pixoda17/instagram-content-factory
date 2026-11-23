---
name: viral-hook-writer
description: "Write and score original Reel hooks for the first 1–3 seconds (spoken line, on-screen text and visual), ranked on curiosity, clarity, relevance, specificity, emotion, audience connection and first-3-second strength. Use for \"hooks\", \"opening line\", \"first three seconds\", \"generate three hooks\"."
argument-hint: "[strategy file or topic] [count]"
metadata:
  version: "0.1.0"
  status: draft
  stage: S5
---
# Viral Hook Writer

> **Status: draft v0.1.0.** The instructions below are usable; they are refined and evaluated in Phase 4
> (see [changelog.md](changelog.md)). Stage: **S5**.

## Purpose
Produce several original, scored hook options so the strongest opening is chosen deliberately.

## When to use
- S5 of every run
- Any hook request

## When not to use
- Building the reusable library (use hook-mining)

## Inputs
- Schema: [input.schema.json](input.schema.json). Required: none individually (see `anyOf` in the schema).
- Read from memory and files (only these):
  - `content/<run>/04-strategy.json`
  - `memory/hooks/hook-playbook.md`
  - `memory/hooks/hook-library.md (patterns with evidence)`
  - `memory/brand/brand-voice.md`
  - `memory/products/<slug>.md`
  - `shared/rubrics/hook-rubric.md`
- If a required input is missing, set `meta.status` to `blocked` or `partial`, list it in `meta.missing_inputs`, and ask the owner. Do not invent it.

## Procedure
1. Read the strategy objective, emotion and angle.
2. Draft at least the requested count (default 8) across different patterns from the playbook. Each hook has a spoken line (optional), on-screen text and a concrete visual.
3. Any factual element must cite a fact id.
4. Score every hook with the rubric; reject any with Clarity or Relevance = 1.
5. Rank by total; recommend one; optionally propose an A/B pair differing in one variable.
6. Check none matches competitor wording or a recent own hook.

## Output
- Write a JSON file `{ "meta": {...}, "result": {...} }` matching [output.schema.json](output.schema.json).
  `meta` = skill `viral-hook-writer`, skill_version `0.1.0`, run_id (when in a run), created_at (ISO time), status, inputs_used, missing_inputs, warnings.
- Location: `content/<run>/05-hooks.json`.
- Validate: `node tools/validate.mjs viral-hook-writer <file.json>`. Fix and re-run on failure (max 2 retries, then report the error).
- Then show the owner a short readable summary (not the raw JSON unless asked).

## Quality bar
- ≥ 3 viable hooks
- Distinct patterns
- Scores have reasons

## Hard rules
- [Honesty labels](../../../shared/rules/honesty-labels.md)
- [Originality](../../../shared/rules/originality.md)
- [Claims policy](../../../shared/rules/claims-policy.md)
- [Using the brand voice](../../../shared/rules/brand-voice-use.md)
- Project rules in `.claude/CLAUDE.md` always apply.

## Memory updates
- None directly; the chosen hook is recorded by content-factory in production history.
