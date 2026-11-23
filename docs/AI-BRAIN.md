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

## Phase 3 adds

- `memory/INDEX.md` and the full tree (brand, products, competitors, hooks, scripts, strategies, analytics,
  experiments, content, skills, runs).
- File templates with **Verified facts / Observations / Interpretations / Open questions** sections.
- `product-intelligence` ingest of your first product.
