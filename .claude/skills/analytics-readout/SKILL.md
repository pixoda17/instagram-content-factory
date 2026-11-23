---
name: analytics-readout
description: "Analyse the owner's own Instagram performance from imported, verified data: per-Reel metrics against the account's baseline, strong and weak content, hook and category patterns and changes over time — with missing metrics kept unavailable, never zero. Use for \"analyse my last ten Reels\", \"how did this week do\", \"performance report\"."
argument-hint: "[last N | period] [data files]"
metadata:
  version: "0.1.0"
  status: draft
  stage: S13
---
# Analytics Readout

> **Status: draft v0.1.0.** The instructions below are usable; they are refined and evaluated in Phase 7
> (see [changelog.md](changelog.md)). Stage: **S13**.

## Purpose
Explain what the owner's numbers say, relative to their own baseline, without overreaching on small samples.

## When to use
- S13 after posts have data
- Owner performance questions

## When not to use
- Competitor metrics (not available)
- Recommendations about skill changes (learning-loop)

## Inputs
- Schema: [input.schema.json](input.schema.json). Required: `data_files`.
- Read from memory and files (only these):
  - `analytics/raw/* (owner exports / manual entry)`
  - `memory/analytics/account-baselines.md`
  - `memory/content/production-history.md (to join hooks/categories)`
- If a required input is missing, set `meta.status` to `blocked` or `partial`, list it in `meta.missing_inputs`, and ask the owner. Do not invent it.

## Procedure
1. Load only imported data; note the export source and date for every file.
2. Missing metrics → null/unavailable. Never fill with 0 or estimates.
3. Compute the baseline (median per metric over the last 10–30 posts, as available) and each post's ratio to it.
4. Join posts to production history (hook category, format, duration, objective).
5. Report strong/weak posts and patterns. Require ≥ 3 posts per group and state sample sizes; otherwise insufficient_data.
6. Separate observations (numbers) from interpretations (why).

## Output
- Write a JSON file `{ "meta": {...}, "result": {...} }` matching [output.schema.json](output.schema.json).
  `meta` = skill `analytics-readout`, skill_version `0.1.0`, run_id (when in a run), created_at (ISO time), status, inputs_used, missing_inputs, warnings.
- Location: `reports/readout-<YYYY-MM-DD>.md`; `memory/analytics/account-baselines.md (update)`; `content/<run>/13-readout.json`.
- Validate: `node tools/validate.mjs analytics-readout <file.json>`. Fix and re-run on failure (max 2 retries, then report the error).
- Then show the owner a short readable summary (not the raw JSON unless asked).

## Quality bar
- Every number traceable to a file
- Baseline-relative
- Sample sizes stated

## Hard rules
- [Honesty labels](../../../shared/rules/honesty-labels.md)
- Project rules in `.claude/CLAUDE.md` always apply.

## Memory updates
- Baselines in memory/analytics/account-baselines.md; insights handed to learning-loop.
