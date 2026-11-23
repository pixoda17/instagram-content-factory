---
name: content-repurposer
description: "Turn existing Reels, product photos and videos, long-form content, scripts or campaigns into new, original variations (new hook, angle or format) without repetitive duplication, checked against production history. Use for \"repurpose this\", \"new versions of this Reel\", \"what else can we make from these assets\"."
argument-hint: "[source files or past run ids]"
metadata:
  version: "0.1.0"
  status: draft
  stage: S4
---
# Content Repurposer

> **Status: draft v0.1.0.** The instructions below are usable; they are refined and evaluated in Phase 4
> (see [changelog.md](changelog.md)). Stage: **S4**.

## Purpose
Get more value from existing assets and ideas while keeping each piece meaningfully new.

## When to use
- Owner supplies long-form or past content
- Low asset weeks

## When not to use
- Reposting the same video (not repurposing)

## Inputs
- Schema: [input.schema.json](input.schema.json). Required: `sources`.
- Read from memory and files (only these):
  - `the source files / content/<run>/ packages`
  - `memory/content/production-history.md`
  - `products/<slug>/ assets`
- If a required input is missing, set `meta.status` to `blocked` or `partial`, list it in `meta.missing_inputs`, and ask the owner. Do not invent it.

## Procedure
1. Summarise each source: message, assets, what already performed (if analytics exist).
2. Generate variations that change at least the hook AND the angle or format.
3. Check each against production history for near-duplicates; drop or change them.
4. List reused assets (fine) and what is new (required).

## Output
- Write a JSON file `{ "meta": {...}, "result": {...} }` matching [output.schema.json](output.schema.json).
  `meta` = skill `content-repurposer`, skill_version `0.1.0`, run_id (when in a run), created_at (ISO time), status, inputs_used, missing_inputs, warnings.
- Location: `content/repurpose-<YYYY-MM-DD>.json (briefs that can start new runs)`.
- Validate: `node tools/validate.mjs content-repurposer <file.json>`. Fix and re-run on failure (max 2 retries, then report the error).
- Then show the owner a short readable summary (not the raw JSON unless asked).

## Quality bar
- Each variation clearly different
- Source linked

## Hard rules
- [Originality](../../../shared/rules/originality.md)
- [Honesty labels](../../../shared/rules/honesty-labels.md)
- Project rules in `.claude/CLAUDE.md` always apply.

## Memory updates
- Variations that get produced are logged in production history with source links.
