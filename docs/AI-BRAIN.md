# AI Brain

Design: [BLUEPRINT.md §7](BLUEPRINT.md#7-the-ai-brain-markdown-memory). The `memory/` tree is built in **Phase 3**.

## What exists in Phase 2

- `.gitignore` no longer ignores `memory/`: memory is versioned in Git.
- `tools/append-history.mjs` writes and checks the append-only history files:
  - `memory/content/production-history.md`
  - `memory/skills/skill-improvement-history.md`
  - `memory/experiments/experiment-history.md`

  Each entry is chained to the previous one by a hash. If an earlier line is edited, reordered or removed, the
  check fails and new entries are refused until the file is restored from Git.

  ```powershell
  node tools/append-history.mjs memory/content/production-history.md "2026-11-24-travel-mug-commute | full | approved"
  ```
  ```powershell
  node tools/append-history.mjs --verify memory/content/production-history.md
  ```
- Fact IDs (`F-<CODE>-NNN`) are defined in `shared/schemas/common.schema.json`. Scripts, captions and
  claims-guard must cite them.

## Phase 3 (done 2026-11-23)

- `memory/INDEX.md` and the full tree. Each file has **Verified facts / Observations / Interpretations /
  Open questions** sections. The append-only logs are created on their first entry.
- First product: **Creamstack** (`memory/products/creamstack.md`):
  - 20 verified facts from the live website and the owner's VSL source;
  - 10 claims that need evidence (site statistics, "GDPR Compliant", and "direct phone numbers").
- Fact line format:
  `- **F-CS-NNN** · <field> · <verified|needs_evidence|rejected|superseded> · <statement> — source: <source>`.
- `tools/check-memory.mjs` checks the structure, fact lines, IDs and history chains.
- `tools/validate.mjs` now rejects outputs that cite unknown facts, or cite non-verified facts (except
  claims-guard, which reports on them).
