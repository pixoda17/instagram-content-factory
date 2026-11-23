---
name: reel-builder
description: "Convert an approved script into a render-ready storyboard: per scene duration, visual, asset, subject, camera angle and movement, background, action, text overlay, voiceover, transition and sound effect, plus a shot list for anything the owner must film. Use for \"storyboard\", \"shot list\", \"production plan\", \"build the Reel\"."
argument-hint: "[script file] [assets folder]"
metadata:
  version: "0.1.0"
  status: draft
  stage: S7
---
# Reel Builder (storyboard / production plan)

> **Status: draft v0.1.0.** The instructions below are usable; they are refined and evaluated in Phase 5
> (see [changelog.md](changelog.md)). Stage: **S7**.

## Purpose
Produce storyboard.json that tools/render (Phase 5) can turn into a 1080×1920 MP4 using only real, supplied assets.

## When to use
- S7 of every run
- Storyboard or shot-list requests

## When not to use
- Writing the script (use reel-scripter)

## Inputs
- Schema: [input.schema.json](input.schema.json). Required: `script_file`.
- Read from memory and files (only these):
  - `content/<run>/06-script.json (final, after humanizer + claims-guard)`
  - `products/<slug>/images|videos (asset inventory)`
  - `memory/brand/marketing-guidelines.md (colours, fonts)`
  - `templates/video/ (available templates)`
- If a required input is missing, set `meta.status` to `blocked` or `partial`, list it in `meta.missing_inputs`, and ask the owner. Do not invent it.

## Procedure
1. Inventory available assets (paths, type, orientation, duration).
2. One or more scenes per script beat; scene durations sum to the script duration (±0.5 s).
3. Assign each scene a real asset path, or mark it `owner_footage_to_film` / `b_roll_to_film` and add it to shots_to_film.
4. Specify camera angle/movement (for stills: the motion to simulate, e.g. zoom_in), overlay text and position within safe zones, transition and optional SFX.
5. Set audio plan: voiceover mode (none / owner_recorded / tts) per config, music file if supplied.
6. `ai_generated_footage` is always false at ₹0. Never describe assembled footage as AI-generated.

## Output
- Write a JSON file `{ "meta": {...}, "result": {...} }` matching [output.schema.json](output.schema.json).
  `meta` = skill `reel-builder`, skill_version `0.1.0`, run_id (when in a run), created_at (ISO time), status, inputs_used, missing_inputs, warnings.
- Location: `content/<run>/storyboard.json`.
- Validate: `node tools/validate.mjs reel-builder <file.json>`. Fix and re-run on failure (max 2 retries, then report the error).
- Then show the owner a short readable summary (not the raw JSON unless asked).

## Quality bar
- Durations add up
- Every scene has an asset or a shot-to-film entry
- Overlay text short enough to read

## Hard rules
- [Originality](../../../shared/rules/originality.md)
- [Honesty labels](../../../shared/rules/honesty-labels.md)
- [Budget policy (₹0)](../../../shared/rules/budget-policy.md)
- Project rules in `.claude/CLAUDE.md` always apply.

## Memory updates
- None.
