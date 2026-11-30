# Creative direction 4/4 — Typography and colour system (Phase 2 proposal, 2026-11-24)

Status: **proposal — awaiting owner approval.** Implemented as tokens in `templates/motion/creamstack-editorial.json`;
the renderer proves each font file is loaded (hash + browser load status + rendering differs from a fallback).

## Typefaces (verified files, `tools/fonts.lock.json`)
| Role | Font | Use |
|---|---|---|
| Headline captions | DM Sans Medium | narration headline, 72 px, line-height 1.14, max 2 lines, left-aligned at x 90 |
| Display | DM Sans Bold | big words/numbers, CTA, logo-adjacent titles (96–260 px) |
| Emphasis | Satoshi Bold Italic | 1–2 emphasis words per line inside the headline, 1.1× size, accent text colour |
| UI / labels | Satoshi Bold | tags, buttons, window titles, header labels (30–44 px) |
| Body | Satoshi Medium | small supporting text inside cards (≥ 28 px) |
| Editorial serif (optional) | **none installed** | for creative treatments; recommended OFL candidates: **DM Serif Display** (pairs with DM Sans), Instrument Serif, Fraunces — **download needs your approval** |

Rules: minimum on-screen text 28 px at 1080 p (enforced by the renderer); one emphasis colour; no all-caps body;
measured wrapping (canvas metrics), never fixed character counts; headline never collides with the stage.

## Colour tokens
| Token | Hex | Source | Use | Contrast on paper |
|---|---|---|---|---|
| paper | #FAF7F1 | direction (warm off-white) | background | — |
| ink | #1A1814 | direction (warm black) | text, outlines, dark anchors | 16.6 : 1 |
| grey | #857E76 | direction | labels, muted words | 3.75 : 1 (labels ≥ 28 px only) |
| accent (terracotta) | #D9694F | direction (reference-inspired structure accent) | strikes, stamps, progress, connectors | 3.2 : 1 (graphics) |
| accentText | #B84A33 | derived darker terracotta | emphasis words | 4.83 : 1 (tested) |
| **brand blue** | **#74B7FF** | official logo pixels | people, highlights, tags, "lit" states | graphic only |
| **brand pink** | **#FF9AA3** | official logo pixels | people, wipes, hearts, highlights | graphic only |
| **brand yellow** | **#FFD971** | official logo pixels | kept/selected state, buttons, markers | graphic only |
| blush / card | #F6E1D8 / #FFFFFF | direction | panels, cards | — |

Brand rules: official logo and symbol files unchanged, only uniform scaling; logo in the opening and the CTA (brand
check measures exact logo colours in frames); brand colours never used for small text (contrast).

**Question for you:** keep terracotta as the structural accent (reference look) next to the logo colours, or replace
it with a darker derivative of brand blue (#0062CC, 5.43 : 1 on paper) for a more Creamstack-only palette? The style board shows the
current terracotta version.

## Header row
Left: `// section` label (Satoshi Bold 30 px, grey). Right: live state (label + value flipping in accent text),
e.g. `LEADS 3 → 1`. Opening scene: official logo (360 px) instead of the left label.
