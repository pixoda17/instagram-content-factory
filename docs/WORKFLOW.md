# Workflow

## Talking to the factory

Open this folder in Claude Code and ask in plain language. Examples:

| You say | What Claude does |
|---|---|
| "Run the complete Content Factory for <product>" | `content-factory`, workflow `full` (S1–S12) |
| "Build a 30-second Reel" | `content-factory`, workflow `full`, target 30 s |
| "Create five Reel ideas for my product" | `content-factory`, workflow `ideas` |
| "Generate three different hooks" | `viral-hook-writer` |
| "Analyse this competitor Reel" (attach/point to the file) | `reel-analyzer` |
| "Find content gaps" | `agent-reach` (+ `trend-spotter`) |
| "Create this week's content calendar" | `content-calendar` |
| "Analyse my last ten Reels" (with an export in `analytics/raw/`) | `analytics-readout` → `learning-loop` |
| "Improve the hook-writing skill" | `skill-evolution` (draft → evaluation → your approval) |
| "Prepare a publishing package" | `content-factory`, workflow `publish-package` |

You can also type `/<skill-name>` to call a skill directly.

## The 14 stages

| # | Stage | Skills | Output in `content/<run>/` | Available from |
|---|---|---|---|---|
| S1 | Product knowledge | product-intelligence | 01-product.json | Phase 3 (needs your product facts) |
| S2 | Research | agent-reach, trend-spotter | 02-*.json | Phase 4 |
| S3 | Competitor analysis | reel-analyzer, competitor-teardown, hook-mining | 03-*.json | Phase 4 (frame/transcript tools) |
| S4 | Strategy | going-viral (+ calendar, repurposer) | 04-strategy.json | Phase 4 |
| S5 | Hooks | viral-hook-writer | 05-hooks.json | Phase 4 |
| S6 | Script | reel-scripter → humanizer → claims-guard | 06-*.json | Phase 4 |
| S7 | Storyboard | reel-builder | storyboard.json | Phase 5 |
| S8 | Production | tools/render | output/reel.mp4 | Phase 5 (needs FFmpeg) |
| S9 | Video QA | tools/probe-video + video-qa | qa-report.json | Phase 5 |
| S10 | Caption & metadata | caption-hashtags → humanizer → claims-guard → content-audit | 10-*.json | Phase 5 |
| S11 | **Your approval** | you | approval.md | always required |
| S12 | Publishing prep | manual checklist | publish-checklist.md | Phase 6 |
| S13 | Analytics | analytics-readout | 13-readout.json | Phase 7 |
| S14 | Learning | learning-loop, skill-evolution | 14-learning.json | Phase 7 |

All skills already have instructions and schemas, so Claude can follow them today. "Available from" is when
a stage's supporting tools and evaluations are complete and tested.

## When Claude stops and asks you

- Required information is missing (product facts, assets, an objective).
- A claim has no evidence.
- A video fails QA twice.
- Anything needs money, an account or an external connection.
- Every time before publishing, sending a reply, or changing an active skill.
