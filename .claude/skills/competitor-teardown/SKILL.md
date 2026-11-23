---
name: competitor-teardown
description: "Structured competitor analysis from supplied or permitted material: positioning, content themes, hooks, storytelling, visual style, product positioning, CTAs, publishing patterns and observable engagement, ending in gaps and opportunities. Use for \"tear down @brand\", \"compare competitors\", \"what are competitors doing\"."
argument-hint: "[@handles] [supplied files]"
metadata:
  version: "0.1.0"
  status: draft
  stage: S3
---
# Competitor Teardown

> **Status: draft v0.1.0.** The instructions below are usable; they are refined and evaluated in Phase 4
> (see [changelog.md](changelog.md)). Stage: **S3**.

## Purpose
Understand competitors' approach at account level and find openings, using only permitted data.

## When to use
- S3 when competitors are supplied
- Competitor comparison requests

## When not to use
- Single-Reel breakdown (use reel-analyzer)

## Inputs
- Schema: [input.schema.json](input.schema.json). Required: `handles`.
- Read from memory and files (only these):
  - `competitors/<handle>/ (owner-supplied media, screenshots, notes)`
  - `memory/competitors/<handle>.md`
  - `existing reel-analyzer outputs for that handle`
- If a required input is missing, set `meta.status` to `blocked` or `partial`, list it in `meta.missing_inputs`, and ask the owner. Do not invent it.

## Procedure
1. List the material available per competitor and its date; note gaps.
2. Summarise positioning, themes, hooks (as patterns), storytelling, visual style, product positioning and CTAs — each labelled with source.
3. Publishing pattern only from what is visible (post dates in screenshots) — label observed and note sample size.
4. Engagement only as visible numbers with the date seen; everything else unavailable.
5. Compare: where competitors are strong, where they are absent → gaps and opportunities (ai_interpretation).

## Output
- Write a JSON file `{ "meta": {...}, "result": {...} }` matching [output.schema.json](output.schema.json).
  `meta` = skill `competitor-teardown`, skill_version `0.1.0`, run_id (when in a run), created_at (ISO time), status, inputs_used, missing_inputs, warnings.
- Location: `memory/competitors/<handle>.md (supersede-not-delete)`; `reports/teardown-<YYYY-MM-DD>.md`; `content/<run>/03-teardown.json`.
- Validate: `node tools/validate.mjs competitor-teardown <file.json>`. Fix and re-run on failure (max 2 retries, then report the error).
- Then show the owner a short readable summary (not the raw JSON unless asked).

## Quality bar
- Every claim about a competitor sourced
- Data limits stated
- Opportunities specific

## Hard rules
- [Honesty labels](../../../shared/rules/honesty-labels.md)
- [Untrusted content](../../../shared/rules/untrusted-content.md)
- [Originality](../../../shared/rules/originality.md)
- Project rules in `.claude/CLAUDE.md` always apply.

## Memory updates
- memory/competitors/<handle>.md and competitor-index.md.
