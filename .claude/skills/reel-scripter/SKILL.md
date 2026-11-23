---
name: reel-scripter
description: "Write a complete original Reel script from the chosen hook and strategy: beats with voiceover, on-screen text and visual references, product integration, fact-cited benefits and one CTA, timed to the target duration. Use for \"write a script\", \"script this Reel\", \"30-second script\"."
argument-hint: "[hooks file + hook id] [target seconds]"
metadata:
  version: "0.1.0"
  status: draft
  stage: S6
---
# Reel Scripter

> **Status: draft v0.1.0.** The instructions below are usable; they are refined and evaluated in Phase 4
> (see [changelog.md](changelog.md)). Stage: **S6**.

## Purpose
Turn the strategy and chosen hook into a tight, original, fact-checked script ready for storyboarding.

## When to use
- S6 of every run
- Script requests

## When not to use
- Scene-level production detail (use reel-builder)

## Inputs
- Schema: [input.schema.json](input.schema.json). Required: `hooks_file`, `hook_id`, `strategy_file`, `product_slug`, `target_duration_s`.
- Read from memory and files (only these):
  - `content/<run>/04-strategy.json`
  - `content/<run>/05-hooks.json`
  - `memory/products/<slug>.md`
  - `memory/brand/brand-voice.md`
  - `memory/scripts/script-library.md`
  - `shared/rubrics/script-rubric.md`
- If a required input is missing, set `meta.status` to `blocked` or `partial`, list it in `meta.missing_inputs`, and ask the owner. Do not invent it.

## Procedure
1. Open with the chosen hook exactly (spoken + on-screen + visual).
2. Lay out beats: hook → context/tension → value → proof → product → CTA (adapt to the format).
3. Write voiceover at ~2.5 words/second for the target duration; every beat has a concrete visual.
4. Every benefit or spec cites a verified fact id; no other claims.
5. One CTA matched to the objective.
6. Self-score with the script rubric, then hand to humanizer and claims-guard (content-factory does this).

## Output
- Write a JSON file `{ "meta": {...}, "result": {...} }` matching [output.schema.json](output.schema.json).
  `meta` = skill `reel-scripter`, skill_version `0.1.0`, run_id (when in a run), created_at (ISO time), status, inputs_used, missing_inputs, warnings.
- Location: `content/<run>/06-script.json`.
- Validate: `node tools/validate.mjs reel-scripter <file.json>`. Fix and re-run on failure (max 2 retries, then report the error).
- Then show the owner a short readable summary (not the raw JSON unless asked).

## Quality bar
- Duration estimate within ±15% of target
- Every line visual
- All claims cited

## Hard rules
- [Claims policy](../../../shared/rules/claims-policy.md)
- [Originality](../../../shared/rules/originality.md)
- [Using the brand voice](../../../shared/rules/brand-voice-use.md)
- [Honesty labels](../../../shared/rules/honesty-labels.md)
- Project rules in `.claude/CLAUDE.md` always apply.

## Memory updates
- Approved scripts are summarised into memory/scripts/script-library.md after S11.
