# Testing

Run everything:

```powershell
pnpm test
```
```powershell
node tools/check-skills.mjs
```

## Phase 2 results (2026-11-23)

| # | Exit test (BLUEPRINT §13) | Result | Evidence |
|---|---|---|---|
| 1 | All 22 skills appear in Claude Code's skill list | **Pass** (2026-11-23) | Right after creation the session reported `Unknown skill`. On the next turn the session's skill listing showed all 22 project skills with their descriptions |
| 2 | `check-skills` passes on the project and rejects malformed samples | **Pass** | 22 skills OK; tests reject malformed frontmatter, name mismatch, bad semver, registry drift, missing schema, failing "valid" fixture, draft inside `.claude/skills`, missing folder |
| 3 | Validator accepts good / rejects bad fixtures | **Pass** | every skill has a valid fixture (passes) and ≥ 2 invalid fixtures (rejected); 15 schema tests check that safety-critical fixtures fail **for the intended reason** |
| 4 | Claude routes 10 sample requests to the right skill | **Not yet verified** | Needs a new session (same reason as #1). Checklist below |
| — | Config locks (₹0, live publishing, 5/day max) | **Pass** | `tests/tools.test.mjs` |
| — | Append-only history detects edits and deletions | **Pass** | `tests/tools.test.mjs` |

Totals at the end of Phase 2: **26/26 automated tests pass.** Routing (#4) still needs the owner's manual check below.

## Phase 3 results (2026-11-23)

| Exit test (BLUEPRINT §13) | Result | Evidence |
|---|---|---|
| A fact added with a source can be cited by ID | **Pass** | 30 Creamstack facts parse with ID, field, status and source; `validate.mjs` accepts outputs citing verified facts (F-CS-005) |
| Unverified or unknown facts cannot be cited | **Pass** | A hook citing F-CS-027 (direct phone numbers, needs_evidence) is rejected by the CLI; unknown IDs are rejected; claims-guard may cite needs_evidence facts to report on them |
| Append-only tool refuses edits to history | **Pass** | Phase 2 tests (edit, delete, non-history file); `check-memory` verifies every history chain |
| Brain structure is valid | **Pass** | `check-memory` rejects missing files, malformed or duplicate fact lines, wrong product codes and superseded facts without a pointer |
| Recall loads only listed files | **Not automated** | It's an instruction (INDEX.md and each skill's "Read from memory" list). It can be checked by observation during the first real run |

Totals: **33/33 automated tests pass.**

Commands:
```powershell
node tools/check-memory.mjs
```

## Phase 5 results so far (2026-11-23)

| Exit test (BLUEPRINT §13) | Result | Evidence |
|---|---|---|
| A storyboard renders 1080×1920, 30 fps, H.264/AAC, within duration | **Pass** (synthetic media) | `tests/video.test.mjs`: video + image + text card with crossfade and voiceover → all probe checks pass, duration within 0.1 s, loudness within ±1.5 LU of −14 |
| QA catches injected faults | **Pass** | A 16:9 video fails resolution and aspect ratio (CLI exits 1); a silent track fails when a voiceover is expected; an invalid storyboard (`ai_generated_footage: true`) is refused |
| Missing footage is never passed off as a finished Reel | **Pass** | Scenes without assets → `animatic.mp4` with placeholders, never `reel.mp4` |
| Cut → crossfade → cut joins correctly | **Pass** | Regression test added after the real run-001 storyboard exposed a timebase bug |
| Full package reaches approval | **Not yet** | Needs real footage, voiceover and brand kit, plus the S10 caption stage |

Totals: **41/41 automated tests pass** (video tests skip automatically if FFmpeg is not installed).

### Subtitles, templates and package gate (2026-11-23)

| Requirement | Result | Evidence (`tests/subtitles.test.mjs`, `tests/package.test.mjs`) |
|---|---|---|
| Subtitles sync with the recorded voice | **Pass (test voice)** | whisper.cpp installed (owner approved). On an offline Windows-synthesised reading of the script: 98.6% match, 12 cues, all within 0.152 s of the speech onsets FFmpeg measured independently in the recording. Tests: real transcription, tone-burst onset test (cue in silence fails), hyphenated words. **Still to do with the owner's real voice** |
| Subtitle text = approved script | **Pass** | A recording matching < 85% of the script is refused (no unreviewed words get published) |
| Original voice preserved | **Pass** | Render hashes the voice file before and after; the gate re-checks it; a changed byte is detected |
| Mobile readability | **Pass** | ≤ 2 lines × 32 chars, ≥ 0.8 s, ≤ 20 cps (25 fails), no overlaps, inside video length |
| Modular templates, no brand template | **Pass** | Only neutral `default.json`; template schema validated; brand templates require a brand kit path |
| Video QA before final | **Pass** | Gate fails unless QA ran on the current `reel.mp4` with all 15 checks and no fail/not_checked |
| Caption package alongside the video | **Pass** | Gate requires caption, hashtags, cover text, both claims checks and content audit |
| Approval before publishing | **Pass** | Approval needs the owner's quote and file hashes; editing the caption afterwards invalidates it |

| Scenes follow the voice | **Pass** | `retime.mjs` sets each beat's scenes to when that line is spoken (tested) |
| Loudness | **Pass with caveat** | Two-pass linear normalisation (no limiter). A peaky recording may land around −18 LUFS: QA warns, it does not fail |

Totals: **60/60 automated tests pass, none skipped.**

## Manual routing checklist (new session)

For each request, confirm Claude loads the expected skill. Only the routing step is checked: there is no
product data until Phase 3, so the skills should stop and ask for inputs.

| Request | Expected skill |
|---|---|
| "Analyse this competitor Reel." | reel-analyzer |
| "Create five Reel ideas for my product." | content-factory (ideas) → going-viral |
| "Generate three different hooks." | viral-hook-writer |
| "Build a 30-second Reel." | content-factory |
| "Analyse my last ten Reels." | analytics-readout |
| "Find content gaps." | agent-reach |
| "Create this week's content calendar." | content-calendar |
| "Improve the hook-writing skill." | skill-evolution |
| "Prepare a publishing package." | content-factory |
| "Run the complete Content Factory." | content-factory |

## Phase 1 for V2 (2026-11-23)

| Item | Result | Evidence |
|---|---|---|
| Two failing tests fixed without weakening them | **Pass** | `assets.test.mjs` and `subtitles.test.mjs` now read `tests/fixtures/run-001/storyboard.original.json`, a copy of run-001's storyboard at commit 22a054f. Only the data source line changed; the assertions are identical |
| Animation-only Reel renders in final mode with zero recordings | **Pass** | `tests/animation.test.mjs`: all 7 animation types; mockups, cards and workflows marked illustrative |
| Invented text / unverified numbers refused | **Pass** | Unapproved card/CTA text rejected; a counter on a `needs_evidence` fact, a wrong value or an unknown fact ID is rejected |
| AI voice (EN/TA/mixed) | **Pass** | `tests/voice.test.mjs` (live edge-tts) |
