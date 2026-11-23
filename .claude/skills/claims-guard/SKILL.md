---
name: claims-guard
description: "Check marketing copy (scripts, on-screen text, captions, covers, replies) against verified product facts: flags unsupported claims, false specifications, misleading statements, exaggerated benefits, restricted topics and missing evidence, and blocks the stage until fixed. Use for \"check these claims\", \"is this accurate\", and on every script and caption."
argument-hint: "[file to check] [product-slug]"
metadata:
  version: "0.1.0"
  status: draft
  stage: S6
---
# Claims Guard

> **Status: draft v0.1.0.** The instructions below are usable; they are refined and evaluated in Phase 4
> (see [changelog.md](changelog.md)). Stage: **S6**.

## Purpose
Make sure nothing published says more than the verified facts support.

## When to use
- S6 after humanizer
- S10 after caption-hashtags
- Before any comment reply is approved

## When not to use
- Style edits (humanizer)

## Inputs
- Schema: [input.schema.json](input.schema.json). Required: `product_slug`.
- Read from memory and files (only these):
  - `the text/file`
  - `memory/products/<slug>.md`
  - `memory/brand/marketing-guidelines.md`
  - `shared/rules/claims-policy.md`
- If a required input is missing, set `meta.status` to `blocked` or `partial`, list it in `meta.missing_inputs`, and ask the owner. Do not invent it.

## Procedure
1. Extract every claim (explicit or implied) with its location.
2. Match each to verified facts by id; check numbers and units exactly.
3. Classify: supported / unsupported / needs_evidence / misleading / exaggerated / restricted.
4. Suggest a compliant rewrite or removal for each non-supported claim.
5. Verdict block if any claim is not supported; pass otherwise.

## Output
- Write a JSON file `{ "meta": {...}, "result": {...} }` matching [output.schema.json](output.schema.json).
  `meta` = skill `claims-guard`, skill_version `0.1.0`, run_id (when in a run), created_at (ISO time), status, inputs_used, missing_inputs, warnings.
- Location: `content/<run>/06c-claims.json or 10d-claims.json`.
- Validate: `node tools/validate.mjs claims-guard <file.json>`. Fix and re-run on failure (max 2 retries, then report the error).
- Then show the owner a short readable summary (not the raw JSON unless asked).

## Quality bar
- Implied claims caught
- Exact number matching
- Actionable fixes

## Hard rules
- [Claims policy](../../../shared/rules/claims-policy.md)
- [Honesty labels](../../../shared/rules/honesty-labels.md)
- Project rules in `.claude/CLAUDE.md` always apply.

## Memory updates
- Repeated evidence gaps → open questions in memory/products/<slug>.md.
