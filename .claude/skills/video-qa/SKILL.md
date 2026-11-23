---
name: video-qa
description: "Validate a rendered Reel: resolution, 9:16 aspect, frame rate, duration, codecs, audio presence and loudness, black/frozen frames, subtitles, text readability and safe zones, scene and brand consistency and export integrity — measured with local tools plus a visual review of sampled frames. Use for \"check this video\", \"QA the Reel\"."
argument-hint: "[video path] [storyboard path]"
metadata:
  version: "0.1.0"
  status: draft
  stage: S9
---
# Video QA

> **Status: draft v0.1.0.** The instructions below are usable; they are refined and evaluated in Phase 5
> (see [changelog.md](changelog.md)). Stage: **S9**.

## Purpose
Stop technically or visually broken videos from reaching approval.

## When to use
- S9 after every render
- Owner asks to check a video

## When not to use
- Content-level critique (content-audit)

## Inputs
- Schema: [input.schema.json](input.schema.json). Required: `video_path`.
- Read from memory and files (only these):
  - `content/<run>/output/reel.mp4`
  - `tools/probe-video.mjs output (Phase 5)`
  - `content/<run>/storyboard.json`
  - `shared/rubrics/video-qa-thresholds.md`
  - `config/factory.config.json`
- If a required input is missing, set `meta.status` to `blocked` or `partial`, list it in `meta.missing_inputs`, and ask the owner. Do not invent it.

## Procedure
1. Run tools/probe-video.mjs (Phase 5) to measure. If FFmpeg/ffprobe is missing, mark those checks not_checked and verdict fail — never guess measurements.
2. Sample frames (first 3 s densely, then each scene) and review readability, safe zones, scene order and brand consistency.
3. Apply thresholds; record value and method for each check.
4. Verdict: fail if any check fails or a required check is not_checked; pass_with_warnings if warnings; else pass.
5. List concrete fixes (e.g. 'raise overlay font to 64 px in scene 3').

## Output
- Write a JSON file `{ "meta": {...}, "result": {...} }` matching [output.schema.json](output.schema.json).
  `meta` = skill `video-qa`, skill_version `0.1.0`, run_id (when in a run), created_at (ISO time), status, inputs_used, missing_inputs, warnings.
- Location: `content/<run>/qa-report.json + qa-report.md`.
- Validate: `node tools/validate.mjs video-qa <file.json>`. Fix and re-run on failure (max 2 retries, then report the error).
- Then show the owner a short readable summary (not the raw JSON unless asked).

## Quality bar
- Every check has a method
- No unmeasured passes

## Hard rules
- [Honesty labels](../../../shared/rules/honesty-labels.md)
- Project rules in `.claude/CLAUDE.md` always apply.

## Memory updates
- None.
