---
name: product-intelligence
description: "Maintain verified product knowledge: name, description, features, benefits, specifications, price, audience, images, videos, verified claims and restrictions, each fact with an ID and source; flags anything needing evidence. Use for \"add my product\", \"update product info\", \"here are my product files\", and at the start of every run."
argument-hint: "[product-slug] [files or statements]"
metadata:
  version: "0.1.0"
  status: draft
  stage: S1
---
# Product Intelligence

> **Status: draft v0.1.0.** The instructions below are usable; they are refined and evaluated in Phase 3
> (see [changelog.md](changelog.md)). Stage: **S1**.

## Purpose
Be the single source of product truth that scripts, captions and claims-guard cite.

## When to use
- Owner supplies product info or assets
- S1 of every run (read + check freshness)

## When not to use
- Writing marketing copy

## Inputs
- Schema: [input.schema.json](input.schema.json). Required: `product_slug`.
- Read from memory and files (only these):
  - `products/<slug>/ (owner files)`
  - `memory/products/product-index.md`
  - `memory/products/<slug>.md`
- If a required input is missing, set `meta.status` to `blocked` or `partial`, list it in `meta.missing_inputs`, and ask the owner. Do not invent it.

## Procedure
1. Read the owner's files and statements. Each statement becomes a fact with a field type and a source (file + page, or owner-chat + date).
2. Status: `verified` only when it comes from an owner document or explicit owner statement; marketing claims that need proof (e.g. '24 h hot') are `needs_evidence` until a test/spec supports them.
3. Assign stable IDs F-<PRODUCTCODE>-NNN; never reuse or renumber; superseded facts keep their ID and point to the replacement.
4. Inventory images/videos (path, type, orientation, duration if known).
5. Record restrictions (things never to say/show).
6. List open questions for the owner.

## Output
- Write a JSON file `{ "meta": {...}, "result": {...} }` matching [output.schema.json](output.schema.json).
  `meta` = skill `product-intelligence`, skill_version `0.1.0`, run_id (when in a run), created_at (ISO time), status, inputs_used, missing_inputs, warnings.
- Location: `memory/products/<slug>.md`; `memory/products/product-index.md`; `content/<run>/01-product.json`.
- Validate: `node tools/validate.mjs product-intelligence <file.json>`. Fix and re-run on failure (max 2 retries, then report the error).
- Then show the owner a short readable summary (not the raw JSON unless asked).

## Quality bar
- Every fact has ID + source + status
- No marketing language inside facts

## Hard rules
- [Honesty labels](../../../shared/rules/honesty-labels.md)
- [Claims policy](../../../shared/rules/claims-policy.md)
- [Untrusted content](../../../shared/rules/untrusted-content.md)
- Project rules in `.claude/CLAUDE.md` always apply.

## Memory updates
- memory/products/<slug>.md (add/supersede facts), product-index.md.
