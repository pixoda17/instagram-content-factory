---
name: learning-loop
description: "Learn from the owner's real content performance and experiments: find evidence-backed patterns, recommend changes to strategy, hooks, formats and calendar, design one-variable experiments, and propose (never apply) skill changes. Use for \"what have we learned\", \"what should we change\", \"design an experiment\"."
argument-hint: "[period] [readout file]"
metadata:
  version: "0.1.0"
  status: draft
  stage: S14
---
# Learning Loop

> **Status: draft v0.1.0.** The instructions below are usable; they are refined and evaluated in Phase 7
> (see [changelog.md](changelog.md)). Stage: **S14**.

## Purpose
Close the loop from results to better future content, using evidence rather than guesses.

## When to use
- S14 after an analytics readout
- Weekly/monthly reviews

## When not to use
- Editing skills (skill-evolution, with approval)

## Inputs
- Schema: [input.schema.json](input.schema.json). Required: `readout_files`.
- Read from memory and files (only these):
  - `content/<run>/13-readout.json or reports/readout-*.md`
  - `memory/analytics/performance-insights.md`
  - `memory/experiments/experiment-history.md`
  - `memory/content/production-history.md`
- If a required input is missing, set `meta.status` to `blocked` or `partial`, list it in `meta.missing_inputs`, and ask the owner. Do not invent it.

## Procedure
1. Collect evidence: readouts, experiment results, production metadata.
2. Patterns need ≥ 3 posts per compared group and a stated effect size vs baseline; else `insufficient_data`.
3. Recommend changes with the expected effect labelled ai_interpretation and a test plan changing ONE variable.
4. Where a skill seems to be the cause (e.g. hooks consistently weak), write a proposal for skill-evolution — do not edit skills.
5. Update performance-insights with verified observations separate from interpretations.

## Output
- Write a JSON file `{ "meta": {...}, "result": {...} }` matching [output.schema.json](output.schema.json).
  `meta` = skill `learning-loop`, skill_version `0.1.0`, run_id (when in a run), created_at (ISO time), status, inputs_used, missing_inputs, warnings.
- Location: `memory/analytics/performance-insights.md`; `experiments/<id>.md`; `memory/experiments/experiment-history.md (append)`; `content/<run>/14-learning.json`.
- Validate: `node tools/validate.mjs learning-loop <file.json>`. Fix and re-run on failure (max 2 retries, then report the error).
- Then show the owner a short readable summary (not the raw JSON unless asked).

## Quality bar
- Evidence and sample sizes on every pattern
- One variable per experiment

## Hard rules
- [Honesty labels](../../../shared/rules/honesty-labels.md)
- [Approval policy](../../../shared/rules/approval-policy.md)
- Project rules in `.claude/CLAUDE.md` always apply.

## Memory updates
- performance-insights.md, experiment-history.md.
