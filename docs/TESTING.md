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
