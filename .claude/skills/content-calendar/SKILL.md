---
name: content-calendar
description: "Plan daily, weekly or monthly Reel calendars paced to real production capacity: categories and mix, campaigns, dates, objectives, formats and hook ideas, avoiding repetition. Use for \"content calendar\", \"plan this week\", \"posting schedule\", \"monthly plan\"."
argument-hint: "[day|week|month] [start date] [reels per day]"
metadata:
  version: "0.1.0"
  status: draft
  stage: S4
---
# Content Calendar

> **Status: draft v0.1.0.** The instructions below are usable; they are refined and evaluated in Phase 4
> (see [changelog.md](changelog.md)). Stage: **S4**.

## Purpose
Turn strategy, campaigns and learnings into a realistic posting plan.

## When to use
- Planning requests
- Before batch production

## When not to use
- Optimal posting times (no data-free claims; use analytics when available)

## Inputs
- Schema: [input.schema.json](input.schema.json). Required: `period`, `start_date`.
- Read from memory and files (only these):
  - `memory/brand/brand-profile.md`
  - `memory/strategies/strategy-history.md`
  - `memory/content/production-history.md`
  - `memory/analytics/performance-insights.md`
  - `config/factory.config.json (capacity)`
- If a required input is missing, set `meta.status` to `blocked` or `partial`, list it in `meta.missing_inputs`, and ask the owner. Do not invent it.

## Procedure
1. Read capacity from config (target_reels_per_day) unless the owner sets one; never plan beyond max_reels_per_day.
2. Choose 3–5 content categories (pillars) with share %; rotate objectives and formats.
3. Place campaigns and fixed dates; fill remaining slots with ideas that don't repeat recent production history.
4. Each entry: date, slot, title, category, objective, format, hook idea.
5. Posting times: only recommend from the owner's own analytics; otherwise say no data yet.

## Output
- Write a JSON file `{ "meta": {...}, "result": {...} }` matching [output.schema.json](output.schema.json).
  `meta` = skill `content-calendar`, skill_version `0.1.0`, run_id (when in a run), created_at (ISO time), status, inputs_used, missing_inputs, warnings.
- Location: `memory/content/calendar-<YYYY-MM-DD>.md`; `content/calendar-<YYYY-MM-DD>.json`.
- Validate: `node tools/validate.mjs content-calendar <file.json>`. Fix and re-run on failure (max 2 retries, then report the error).
- Then show the owner a short readable summary (not the raw JSON unless asked).

## Quality bar
- Feasible volume
- Varied mix
- No near-duplicates of recent Reels

## Hard rules
- [Honesty labels](../../../shared/rules/honesty-labels.md)
- Project rules in `.claude/CLAUDE.md` always apply.

## Memory updates
- Calendar saved under memory/content/.
