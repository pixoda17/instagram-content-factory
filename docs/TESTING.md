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
| 1 | All 22 skills appear in Claude Code's skill list | **Not yet verified** | `.claude/skills/` did not exist when the building session started, so that session could not load them (`Unknown skill`). Verify in a **new** session: type `/` and check the 22 names appear |
| 2 | `check-skills` passes on the project and rejects malformed samples | **Pass** | 22 skills OK; tests reject malformed frontmatter, name mismatch, bad semver, registry drift, missing schema, failing "valid" fixture, draft inside `.claude/skills`, missing folder |
| 3 | Validator accepts good / rejects bad fixtures | **Pass** | every skill has a valid fixture (passes) and ≥ 2 invalid fixtures (rejected); 15 schema tests check that safety-critical fixtures fail **for the intended reason** |
| 4 | Claude routes 10 sample requests to the right skill | **Not yet verified** | Needs a new session (same reason as #1). Checklist below |
| — | Config locks (₹0, live publishing, 5/day max) | **Pass** | `tests/tools.test.mjs` |
| — | Append-only history detects edits and deletions | **Pass** | `tests/tools.test.mjs` |

Totals: **26/26 automated tests pass.** Two checks need a new session.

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
