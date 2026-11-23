# AI Brain index

Read this file first, then **only** the files the current skill lists. Each file keeps **Verified facts**,
**Observations**, **Interpretations** and **Open questions** in separate sections
(`shared/rules/honesty-labels.md`). Supersede entries instead of deleting them. Git keeps every change.

| File | Holds | Load when |
|---|---|---|
| `brand/brand-profile.md` | Who the brand is, what it sells, positioning, accounts | Every run (S1, S4) |
| `brand/brand-voice.md` | How copy should sound; words to use/avoid | Writing anything owner-facing (S5, S6, S10, replies) |
| `brand/target-audience.md` | Segments, pains, desires, objections | S2, S4, S5 |
| `brand/marketing-guidelines.md` | Restrictions, compliance cautions, visual rules | S6, S7, S10, claims-guard, video-qa |
| `products/product-index.md` | List of products and codes | S1 |
| `products/<slug>.md` | Fact-ID'd product knowledge (`F-<CODE>-NNN`) | S1, S5, S6, S10, claims-guard |
| `competitors/competitor-index.md` | Known competitors and candidates | S2, S3 |
| `competitors/<handle>.md` | One competitor's teardown history | S3 |
| `hooks/hook-library.md` | Reusable hook patterns `HP-###` with evidence | S5 |
| `hooks/hook-playbook.md` | Pattern categories and when to use them | S5 |
| `scripts/script-library.md` | Summaries of approved scripts | S6, repurposing |
| `strategies/strategy-history.md` | Strategy decisions per run/idea batch | S4 |
| `analytics/account-baselines.md` | The account's own baselines (medians) | S13 |
| `analytics/performance-insights.md` | What the data shows / what we think it means | S4, S14 |
| `experiments/experiment-history.md` | Append-only experiment log | S14 |
| `content/production-history.md` | Append-only log of every package produced | Run setup, S4, audits |
| `skills/skill-improvement-history.md` | Append-only log of skill changes | skill-evolution |
| `runs/run-NNN.md` | One note per factory run (immutable once closed) | Only when a run is referenced |

Append-only files are written only with `node tools/append-history.mjs`. Check the whole Brain with
`node tools/check-memory.mjs`.
