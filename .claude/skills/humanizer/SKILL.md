---
name: humanizer
description: "Make scripts, captions, hooks and replies sound like a real person in the brand's voice: remove generic AI phrasing, filler, forced lists and repetition, and tone down exaggeration — without changing meaning or adding claims. Use for \"make this sound human\", \"less AI\", \"natural\", and on every script/caption."
argument-hint: "[file or text] [kind: script|caption|hook|reply]"
metadata:
  version: "0.1.0"
  status: draft
  stage: S6
---
# Humanizer

> **Status: draft v0.1.0.** The instructions below are usable; they are refined and evaluated in Phase 4
> (see [changelog.md](changelog.md)). Stage: **S6**.

## Purpose
Edit copy for naturalness and brand voice while preserving meaning and facts.

## When to use
- After reel-scripter (S6) and caption-hashtags (S10)
- Any owner request to make copy sound natural

## When not to use
- Fact checking (claims-guard does that)

## Inputs
- Schema: [input.schema.json](input.schema.json). Required: `kind`.
- Read from memory and files (only these):
  - `the text`
  - `memory/brand/brand-voice.md`
  - `memory/brand/marketing-guidelines.md`
  - `references/ai-tells.md (this skill)`
- If a required input is missing, set `meta.status` to `blocked` or `partial`, list it in `meta.missing_inputs`, and ask the owner. Do not invent it.

Longer reference material: [references/ai-tells.md](references/ai-tells.md).

## Procedure
1. Read the brand voice file; note vocabulary, rhythm, language mix and emoji use.
2. Scan for AI tells listed in references/ai-tells.md and for filler, stacked adjectives, forced triads, repeated openings and exaggeration.
3. Rewrite only what needs it; keep facts, numbers, fact ids and the CTA intact.
4. List each edit with before/after and the reason.
5. Confirm meaning preserved and no new claims added; if a rewrite would need a new claim, don't make it.

## Output
- Write a JSON file `{ "meta": {...}, "result": {...} }` matching [output.schema.json](output.schema.json).
  `meta` = skill `humanizer`, skill_version `0.1.0`, run_id (when in a run), created_at (ISO time), status, inputs_used, missing_inputs, warnings.
- Location: `content/<run>/06b-humanized.json or 10b-humanized.json`.
- Validate: `node tools/validate.mjs humanizer <file.json>`. Fix and re-run on failure (max 2 retries, then report the error).
- Then show the owner a short readable summary (not the raw JSON unless asked).

## Quality bar
- Fewer edits is fine when copy is already natural
- No new claims
- Voice matches file

## Hard rules
- [Using the brand voice](../../../shared/rules/brand-voice-use.md)
- [Claims policy](../../../shared/rules/claims-policy.md)
- Project rules in `.claude/CLAUDE.md` always apply.

## Memory updates
- Recurring edit patterns can be proposed to memory/brand/brand-voice.md (owner confirms).
