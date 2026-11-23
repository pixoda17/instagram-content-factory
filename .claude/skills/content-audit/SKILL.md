---
name: content-audit
description: "Audit a content package or a set of past Reels for brand consistency, quality, hook strength, storytelling, product accuracy, CTA, visual quality, repetition and originality, with a pass / revise / block verdict. Use for \"audit my content\", \"review this package\", \"what should I stop doing\"."
argument-hint: "[package dir | last N Reels]"
metadata:
  version: "0.1.0"
  status: draft
  stage: S10
---
# Content Audit

> **Status: draft v0.1.0.** The instructions below are usable; they are refined and evaluated in Phase 5
> (see [changelog.md](changelog.md)). Stage: **S10**.

## Purpose
Catch quality, consistency and originality problems before approval, and spot patterns across past content.

## When to use
- S10 before approval
- Periodic account audits

## When not to use
- Claims verification detail (claims-guard)
- Technical video checks (video-qa)

## Inputs
- Schema: [input.schema.json](input.schema.json). Required: `scope`, `targets`.
- Read from memory and files (only these):
  - `content/<run>/ (all stage outputs)`
  - `memory/brand/*`
  - `memory/content/production-history.md`
  - `memory/competitors/* (originality check)`
- If a required input is missing, set `meta.status` to `blocked` or `partial`, list it in `meta.missing_inputs`, and ask the owner. Do not invent it.

## Procedure
1. Score each area 1–5 with reasons.
2. Compare hooks/scripts/captions against recent own content (repetition) and stored competitor transcripts (originality).
3. List issues with severity and a concrete fix.
4. Verdict: block if any blocker (e.g. copied wording, off-brand claim); revise if majors; else pass.
5. For account audits: double-down and stop-doing lists, with evidence where analytics exist.

## Output
- Write a JSON file `{ "meta": {...}, "result": {...} }` matching [output.schema.json](output.schema.json).
  `meta` = skill `content-audit`, skill_version `0.1.0`, run_id (when in a run), created_at (ISO time), status, inputs_used, missing_inputs, warnings.
- Location: `content/<run>/10c-audit.json or reports/audit-<YYYY-MM-DD>.md`.
- Validate: `node tools/validate.mjs content-audit <file.json>`. Fix and re-run on failure (max 2 retries, then report the error).
- Then show the owner a short readable summary (not the raw JSON unless asked).

## Quality bar
- Specific, fixable issues
- Severity justified

## Hard rules
- [Originality](../../../shared/rules/originality.md)
- [Using the brand voice](../../../shared/rules/brand-voice-use.md)
- [Honesty labels](../../../shared/rules/honesty-labels.md)
- Project rules in `.claude/CLAUDE.md` always apply.

## Memory updates
- Account audit summaries appended to memory/analytics/performance-insights.md as interpretations.
