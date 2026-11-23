---
name: agent-reach
description: "Research router using only permitted sources (Claude web search/fetch, owner-supplied files and links, official Instagram APIs once approved). Finds topics, content opportunities, gaps and competitor candidates, with every finding labelled. Use for \"research my niche\", \"find content gaps\", \"what should I post about\"."
argument-hint: "[topic or question] [product-slug]"
metadata:
  version: "0.1.0"
  status: draft
  stage: S2
---
# Agent Reach (research router)

> **Status: draft v0.1.0.** The instructions below are usable; they are refined and evaluated in Phase 4
> (see [changelog.md](changelog.md)). Stage: **S2**.

## Purpose
Collect permitted research on topics, audience questions, content gaps and competitors, and route each question to the right allowed source.

## When to use
- Starting a run with no recent research (S2)
- The owner asks for topics, gaps or competitor discovery

## When not to use
- Analysing one specific Reel (use reel-analyzer)
- Trend assessment only (use trend-spotter)

## Inputs
- Schema: [input.schema.json](input.schema.json). Required: `topic`.
- Read from memory and files (only these):
  - `memory/INDEX.md`
  - `memory/products/<slug>.md`
  - `memory/brand/target-audience.md`
  - `memory/competitors/competitor-index.md`
  - `research/ (recent files, to avoid repeating work)`
- If a required input is missing, set `meta.status` to `blocked` or `partial`, list it in `meta.missing_inputs`, and ask the owner. Do not invent it.

## Procedure
1. Restate the research questions (max 5) from the request, product and audience.
2. For each question pick a permitted source: WebSearch/WebFetch for public pages; owner files/links; Instagram Business Discovery or Hashtag Search only if Phase 6 access is approved. Instagram pages often need login — if a page cannot be read, record it in `blocked_sources` rather than working around it.
3. Never use Reddit/YouTube APIs or scraping, cookies, or download tools.
4. Extract findings as labelled items with sources. Separate what the source says (`observed`/`verified`) from your reading of it (`ai_interpretation`).
5. Turn findings into opportunities: who it is for, why now, which evidence supports it.
6. List competitor candidates found (handle + why), without guessing their metrics.
7. List what is missing and what the owner could supply to close the gap.

## Output
- Write a JSON file `{ "meta": {...}, "result": {...} }` matching [output.schema.json](output.schema.json).
  `meta` = skill `agent-reach`, skill_version `0.1.0`, run_id (when in a run), created_at (ISO time), status, inputs_used, missing_inputs, warnings.
- Location: `research/<YYYY-MM-DD>-<topic>.md`; `content/<run>/02-research.json`.
- Validate: `node tools/validate.mjs agent-reach <file.json>`. Fix and re-run on failure (max 2 retries, then report the error).
- Then show the owner a short readable summary (not the raw JSON unless asked).

## Quality bar
- Every non-interpretation finding has a source
- Opportunities cite evidence ids
- No invented numbers

## Hard rules
- [Honesty labels](../../../shared/rules/honesty-labels.md)
- [Untrusted content](../../../shared/rules/untrusted-content.md)
- [Budget policy (₹0)](../../../shared/rules/budget-policy.md)
- Project rules in `.claude/CLAUDE.md` always apply.

## Memory updates
- Append notable competitor candidates to memory/competitors/competitor-index.md (as candidates, unverified).
