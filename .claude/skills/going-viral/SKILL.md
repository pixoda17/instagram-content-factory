---
name: going-viral
description: "Content strategy for a Reel or idea batch: objective, audience emotion, angle, format, funnel stage and hypotheses for shares, saves, comments and follows — without promising virality. Use for \"Reel ideas\", \"content strategy\", \"what angle should we take\", \"five ideas for my product\"."
argument-hint: "[product-slug] [objective] [number of ideas]"
metadata:
  version: "0.1.0"
  status: draft
  stage: S4
---
# Going Viral (content strategy)

> **Status: draft v0.1.0.** The instructions below are usable; they are refined and evaluated in Phase 4
> (see [changelog.md](changelog.md)). Stage: **S4**.

## Purpose
Decide what the Reel is for and why it should earn a specific response, grounded in research, teardowns and the account's own results.

## When to use
- S4 of every production run
- Idea generation requests

## When not to use
- Writing hooks or scripts (later stages)

## Inputs
- Schema: [input.schema.json](input.schema.json). Required: `product_slug`.
- Read from memory and files (only these):
  - `memory/brand/brand-profile.md`
  - `memory/brand/target-audience.md`
  - `memory/products/<slug>.md`
  - `memory/analytics/performance-insights.md`
  - `memory/strategies/strategy-history.md`
  - `content/<run>/02-research.json, 03-*.json (if present)`
- If a required input is missing, set `meta.status` to `blocked` or `partial`, list it in `meta.missing_inputs`, and ask the owner. Do not invent it.

## Procedure
1. Pick ONE primary objective (awareness, saves, shares, comments, follows, profile visits, leads, sales).
2. Name the audience segment and the pain or desire this Reel addresses.
3. Choose the emotion that drives the objective and the angle that triggers it.
4. Choose a format that the available assets can actually support.
5. Write hypotheses for shareability, saves, comments and follower conversion as `ai_interpretation`, each tied to evidence where available.
6. Check strategy-history so the angle is not a repeat of recent runs; if analytics insights exist, prefer patterns with evidence.
7. For idea requests, output N distinct ideas with different angles or formats.

## Output
- Write a JSON file `{ "meta": {...}, "result": {...} }` matching [output.schema.json](output.schema.json).
  `meta` = skill `going-viral`, skill_version `0.1.0`, run_id (when in a run), created_at (ISO time), status, inputs_used, missing_inputs, warnings.
- Location: `content/<run>/04-strategy.json`; `append to memory/strategies/strategy-history.md (at run close)`.
- Validate: `node tools/validate.mjs going-viral <file.json>`. Fix and re-run on failure (max 2 retries, then report the error).
- Then show the owner a short readable summary (not the raw JSON unless asked).

## Quality bar
- One clear objective
- Angle supported by evidence or labelled as a hypothesis
- Feasible with available assets

## Hard rules
- [Honesty labels](../../../shared/rules/honesty-labels.md)
- [Using the brand voice](../../../shared/rules/brand-voice-use.md)
- Project rules in `.claude/CLAUDE.md` always apply.

## Memory updates
- Strategy decision appended to memory/strategies/strategy-history.md when the run closes.
