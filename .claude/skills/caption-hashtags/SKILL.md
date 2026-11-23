---
name: caption-hashtags
description: "Write the Instagram caption package for a Reel: three caption variants with CTA, a tiered hashtag set, first comment, cover title and alt text, within Instagram limits and with claims cited. Use for \"caption\", \"hashtags\", \"first comment\", \"cover text\"."
argument-hint: "[script file] [strategy file]"
metadata:
  version: "0.1.0"
  status: draft
  stage: S10
---
# Caption & Hashtags

> **Status: draft v0.1.0.** The instructions below are usable; they are refined and evaluated in Phase 5
> (see [changelog.md](changelog.md)). Stage: **S10**.

## Purpose
Give the owner a ready-to-post text package that supports the Reel's objective.

## When to use
- S10 of every run
- Caption/hashtag requests

## When not to use
- Scripts or hooks

## Inputs
- Schema: [input.schema.json](input.schema.json). Required: `script_file`, `strategy_file`.
- Read from memory and files (only these):
  - `content/<run>/04-strategy.json`
  - `content/<run>/06-script.json`
  - `memory/brand/brand-voice.md`
  - `memory/brand/marketing-guidelines.md`
  - `memory/products/<slug>.md`
- If a required input is missing, set `meta.status` to `blocked` or `partial`, list it in `meta.missing_inputs`, and ask the owner. Do not invent it.

## Procedure
1. Write three caption variants (A: short, B: story, C: value/list), each ≤ 2,200 characters, with one CTA matching the objective.
2. Front-load the first line (it is what shows before 'more').
3. Hashtags: up to 30 total (aim 5–15), tiered broad / niche / brand; relevant only, no banned or misleading tags.
4. First comment (optional extra context or question), cover title (≤ 6 words, readable on the grid), alt text describing the video.
5. Cite fact ids for any claim; then humanizer → claims-guard run on the result.

## Output
- Write a JSON file `{ "meta": {...}, "result": {...} }` matching [output.schema.json](output.schema.json).
  `meta` = skill `caption-hashtags`, skill_version `0.1.0`, run_id (when in a run), created_at (ISO time), status, inputs_used, missing_inputs, warnings.
- Location: `content/<run>/10-caption.json`.
- Validate: `node tools/validate.mjs caption-hashtags <file.json>`. Fix and re-run on failure (max 2 retries, then report the error).
- Then show the owner a short readable summary (not the raw JSON unless asked).

## Quality bar
- Within limits
- First line hooks
- CTA consistent with the Reel

## Hard rules
- [Claims policy](../../../shared/rules/claims-policy.md)
- [Using the brand voice](../../../shared/rules/brand-voice-use.md)
- [Originality](../../../shared/rules/originality.md)
- Project rules in `.claude/CLAUDE.md` always apply.

## Memory updates
- None directly.
