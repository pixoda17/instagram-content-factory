# Creative direction 1/4 — Visual style (Phase 2 proposal, 2026-11-24)

Status: **proposal — awaiting owner approval.** Inputs: reference Reel analysis (`docs/REFERENCE_STYLE_ANALYSIS.md`),
competitor research (`docs/competitor-research/`), Creamstack brand kit, motion-engine style test and full V2 preview.

## Direction in one line
**"Ink on paper, brand colour as light."** Premium editorial explainers: warm paper, confident ink drawings,
a live headline that speaks the narration, and Creamstack's pink, blue and yellow used as the colours of *ideas
lighting up*. It is not decoration.

## What we take, what we leave

| From | Adopt (as a technique, never copied assets) | Leave |
|---|---|---|
| Reference Reel | paper texture, ink outlines, halftone shadows, header row with a live state counter, headline = captions, one illustrated metaphor per scene, objects that transform into the next idea, swing/draw-on/stamp motion, blinds/wipe/push transitions | its brand, objects (crane, building, robot), wording, terracotta-only palette |
| leadgenwithkani | pinned hook that stays readable; whiteboard frameworks → hand-drawn diagrams; objection role-play → dialogue cards | talking head, personal claims |
| vdmsocial | visual change every 1–3 s; numbered tool cards; animated follow end card | saturated gradients, 3D "hype" words, trend-jacking |
| abhijeetawsarmal | paper/serif editorial inserts; sales-oriented highlights | screenshot backdrops of real people's profiles |
| suprava.ss | one recognisable, repeatable frame template | black letterbox bars |

## The frame (every Reel, every scene)
```
 ┌───────────────────────────────┐  y 0–260   Instagram top UI zone: logo/label row only (y≈170)
 │ // section label     COUNTER ↻│
 │ Headline captions, word by    │  y 300–460 Headline zone: narration, 2 lines max, emphasis in italic accent
 │ word, two lines max           │
 │                               │
 │      ILLUSTRATION STAGE       │  y 520–1500 One idea: objects, diagrams, UI, characters
 │   (one metaphor per scene)    │
 │                               │
 │ Illustrative                  │  y ≈1580   honesty label when UI is conceptual
 └───────────────────────────────┘  y 1600–1920 Instagram bottom UI zone: kept clear
```
No separate bottom subtitles: the headline *is* the caption track (word-synced; SRT still produced for Instagram).

## Motion principles
1. **One idea per scene, told by an object.** Every scene has a hero object that *does* something (draws, fills,
   drops, connects, stamps). No static cards.
2. **Something changes every 1–3 s**, calmly: entrances, line draws, counters, state flips (OFF→ON, 3→1).
3. **Continuity over cuts.** Objects carry into the next scene (the window in scenes 4→5 of V2) or transform.
4. **Ease-out with a little overshoot** for entrances; damped swing for hanging things; draw-on for lines.
5. **Hook frame is never empty:** logo + hero object already entering at frame 0.
6. **Restraint:** max 3 moving groups at once; no spin/bounce loops; no particle storms; no 3D.
7. **Transitions with meaning:** blinds (topic change), diagonal brand-colour wipe (new idea), push (same
   workspace continues), dip (reveal/CTA). Never a fully blank frame.

## Illustration language
- Thick warm-ink outlines (5 px at 1080 p), gentle hand-drawn wobble ("boil" at 8 fps), halftone dot shadows.
- Fills: white cards, blush panels, brand pink/blue/yellow for people, highlights, tags and "lit" states.
- Characters: simple round heads, varied skin and hair, no real people; strangers are faceless grey.
- UI is **conceptual and labelled "Illustrative"** until real Creamstack screen recordings are supplied.
- Library to grow in Phase 4: hero objects for outreach ideas (inbox tray, LinkedIn-style post, envelope/sequence
  rail, funnel, magnet, filter sieve, calendar, chat bubbles, data card, gauge, switch, stamp, plug).

## Contrast with today
The FFmpeg templates (default / bright / creamstack / creamstack-editorial) remain for recorded footage. All new
animation-first Reels use the motion engine with this direction.
