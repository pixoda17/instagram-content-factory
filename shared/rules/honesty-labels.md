# Honesty labels

Every research finding, analysis field, metric and memory entry carries exactly one label.

| Label | Meaning | Example |
|---|---|---|
| `verified` | Confirmed from an authoritative source that is cited (owner-supplied spec sheet, own account export, official API response) | "Battery 5,000 mAh — spec.pdf p2" |
| `observed` | Directly seen in supplied material, but not independently confirmed | "Hook text appears at 0.4 s in the supplied video"; "Reel shows 12.4K likes on the screenshot" |
| `estimated` | A calculated or approximated value, with the method stated | "≈ 28 s, from 840 frames at 30 fps" |
| `ai_interpretation` | Claude's judgment or hypothesis | "The opening likely works because it shows the result first" |
| `missing` | Needed but not available | "Average watch time: not in export" |

## Rules

1. Never present `ai_interpretation` or `estimated` as `verified`.
2. A metric that is not available is `{"value": null, "status": "unavailable"}`. It is **never 0**.
3. Engagement numbers for competitors are at most `observed` (what was visible in supplied material, with the
   date seen). Never estimate a competitor's reach, saves, shares or watch time as if known.
4. Cite sources: a file path (with page/timestamp), URL with access date, or "owner, in chat, <date>".
5. When information conflicts, keep both with sources and flag the conflict; do not silently pick one.
6. Say "not enough data" when the sample is too small. Small samples do not become trends.
7. In prose for the owner, mark interpretations clearly ("my read:", "hypothesis:").
