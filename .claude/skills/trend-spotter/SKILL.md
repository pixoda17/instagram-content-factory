---
name: trend-spotter
description: "Find and assess trends from permitted sources (Claude web search, owner-supplied examples, official Instagram data once approved): relevance to the brand, audience fit, opportunity, lifespan where known and an original adaptation idea. Use for \"what's trending\", \"trend ideas\", \"should we do this trend\"."
argument-hint: "[niche] [optional trend examples]"
metadata:
  version: "0.1.0"
  status: draft
  stage: S2
---
# Trend Spotter

> **Status: draft v0.1.0.** The instructions below are usable; they are refined and evaluated in Phase 4
> (see [changelog.md](changelog.md)). Stage: **S2**.

## Purpose
Separate trends worth adapting from ones that don't fit the brand, with honest uncertainty.

## When to use
- S2 research
- Trend questions

## When not to use
- Copying a trend's exact audio/script (not original)

## Inputs
- Schema: [input.schema.json](input.schema.json). Required: `niche`.
- Read from memory and files (only these):
  - `memory/brand/brand-profile.md`
  - `memory/brand/target-audience.md`
  - `owner-supplied trend examples`
- If a required input is missing, set `meta.status` to `blocked` or `partial`, list it in `meta.missing_inputs`, and ask the owner. Do not invent it.

## Procedure
1. Gather candidate trends from permitted sources with dates and links.
2. Score relevance and audience fit 1–5 with reasons.
3. Lifespan only if a source states it; otherwise `missing`.
4. Propose an original adaptation that fits the product (no copied scripts).
5. Reject poor-fit trends with reasons (brand risk, off-audience, requires unavailable assets).

## Output
- Write a JSON file `{ "meta": {...}, "result": {...} }` matching [output.schema.json](output.schema.json).
  `meta` = skill `trend-spotter`, skill_version `0.1.0`, run_id (when in a run), created_at (ISO time), status, inputs_used, missing_inputs, warnings.
- Location: `content/<run>/02-trends.json or research/trends-<YYYY-MM-DD>.md`.
- Validate: `node tools/validate.mjs trend-spotter <file.json>`. Fix and re-run on failure (max 2 retries, then report the error).
- Then show the owner a short readable summary (not the raw JSON unless asked).

## Quality bar
- Sources dated
- Honest lifespan
- Adaptation is specific

## Hard rules
- [Honesty labels](../../../shared/rules/honesty-labels.md)
- [Untrusted content](../../../shared/rules/untrusted-content.md)
- [Originality](../../../shared/rules/originality.md)
- [Budget policy (₹0)](../../../shared/rules/budget-policy.md)
- Project rules in `.claude/CLAUDE.md` always apply.

## Memory updates
- None by default.
