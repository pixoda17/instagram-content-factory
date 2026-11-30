# Reference style analysis — editorial motion-graphics Reel

Reference: `references/style-reference.mp4` (supplied by the owner, 2026-11-24; sha256 `b766263d…9505`; git-ignored —
third-party video, kept locally for analysis only). Everything below was measured with the project FFmpeg/ffprobe and
whisper.cpp, or read from extracted frames (2 fps contact sheets + full-resolution stills + transition frames).
Labels: **measured** = tool output; **observed** = read from frames; **interpretation** = my reading of why it works.

> Originality: we adopt the *visual language* (paper, ink outlines, editorial type, illustrated metaphors, continuous
> motion). We do **not** copy its objects, wording, characters, scene ideas or brand. Each client keeps its own brand.

## 1. Technical facts (measured)

| Property | Value |
|---|---|
| Container | MP4, H.264 + AAC 48 kHz stereo |
| Resolution / fps | 720 × 1280 (9:16), 30 fps |
| Duration | 30.42 s |
| Hard cuts / transitions (scene score) | 3.4–3.9 s, 5.3 s, 8.6 s, 12.4–12.9 s, 17.7–17.9 s, 20.4 s, 24.4–24.6 s |
| Frozen frames (freezedetect 0.4 s) | **none** — something moves in every frame |
| Loudness | −14.0 LUFS integrated, LRA 1.9 LU, peak −3.3 dBFS |
| Silences (−40 dB, 0.3 s) | none — continuous voice + bed |
| Voice | 94 words over 29.5 s = **3.19 words/s**, no pause longer than 0.25 s (whisper word timings) |
| Palette (pixel samples) | paper `#FCFAF6`/`#FAF8F2` (52 % of pixels near white), ink `#1A1814`, terracotta `#D97656` / dark `#BE6042`, blush fill `#F4E2DB`, warm grey label `#8A8882` |

## 2. Scene-by-scene breakdown (observed)

Every scene has the same frame grammar: **header row** (small mono label left, e.g. "// org chart", and a live state
counter right, e.g. "SEATS 0/5 → 5/5"), **headline captions** top-left (the narration itself, word by word), and **one
illustrated metaphor** filling the lower 60 % of the frame.

| # | Time | Idea | Visual elements | Animation behaviour | Out-transition |
|---|---|---|---|---|---|
| 1 | 0.0–3.4 | something gets built | crane, building floors, neon sign, windows with faces, progress bar "// build 21 % → COMPLETE ✓", price tag | floors are lowered by the crane and land with dust puffs; windows fill with characters one by one; sign flickers on; bar fills with a % counter; tag swings in on a string; a rotated stamp slams onto it | **venetian blinds**: ~12 dark horizontal bars close then open (3.4–3.8 s) |
| 2 | 3.8–5.3 | the name | split-flap board hanging on two strings, "NOW OPEN" sign | letters flip randomly then settle; sign swings in, falls away | cut |
| 3 | 5.3–8.6 | the size of the team | giant number in terracotta with halftone blur, mono caption, grid of ~50 avatar characters, AI chip, repo card, padlock, stamp, "on GitHub" chip | number draws in stroke by stroke; avatars pop in waves (overshoot); grid shrinks and *becomes* the card (object continuity); padlock opens; stamp slams | cut |
| 4 | 8.6–12.8 | the org chart | "YOU" node, 5 seats, ID badge on lanyard, trend card with magnifier + line chart, hashtag chip | node pops; connector lines **draw on**; seats fill one by one while the counter ticks 0/5→5/5; badge swings like a pendulum and settles; chart line draws; chip flies in | **push/slide** left with a dark gutter (12.4–12.9 s) |
| 5 | 12.9–15.4 | the roles | role cards hanging on strings dropping into dashed numbered slots (01/02/03), hook, script lines, pencil, video strip | each card drops on its word, bounces on its string; dashed slot fills; tools animate inside (pencil writes, lines appear) | cut |
| 6 | 15.4–17.5 | comments → DMs → leads | phone with post + comment list, headset avatar badge, DMs card, LEADS folder | comments slide in; badge swings; DMs card flips dark with "Sent ✓"; folder bounces | **diagonal wipe** in terracotta (17.5–17.9 s) |
| 7 | 17.9–20.4 | each has a method | five colourful characters, tags on strings, open books | characters hop in left→right; tags drop and swing; books flip open | cut |
| 8 | 20.4–22.0 | plug it in | cable, plug, app tile | cable **draws** along a path, plug inserts with a jolt, tile changes to terracotta with spark lines | cut |
| 9 | 22.0–24.4 | autopilot | robot mascot, dashed connector, phone posting, grid, toggle | robot waves; photo drops into the phone; "Posted ✓"; grid fills; toggle switches ON | **dip to dark** (24.4–24.6 s) |
| 10 | 24.6–27.4 | payoff | dark room, spotlight cone, desk, flap nameplate, crown, callback to scene-1 building | spotlight fades up; nameplate flips; crown drops with sparkles; building from scene 1 returns (callback) | cut to light |
| 11 | 27.4–30.4 | CTA | comment box typing a keyword, big extruded word, button ✓, DM bubble with link chip, confetti | text types letter by letter; big word pops and wobbles; button ticks; bubble slides up; confetti bursts | end |

Average scene length ≈ 2.8 s; a new visual event roughly every 0.3–0.5 s.

## 3. Visual language (observed + interpretation)

- **Background:** warm paper, never flat: a fine dot grid/halftone texture, light grain, and scattered small
  terracotta "×" marks at low opacity that drift very slowly. Gives depth without blur or gradients.
- **Illustration style:** flat 2D, thick near-black outlines (~3 px at 720 p ≈ 4–5 px at 1080 p), terracotta and
  blush fills, off-white panels, **halftone dot shadows** (offset dotted shading instead of blurred drop shadows),
  slight hand-made irregularity. Characters are simple round heads with minimal faces, varied skin and hair.
- **Typography hierarchy:**
  1. Headline/captions: grotesk sans, regular-medium weight, ≈ 6 % of frame width per glyph height (≈ 66 px at
     1080 p), near-black, **left-aligned at x ≈ 12 %**, top at y ≈ 15 %, max two lines.
  2. Emphasis words inside the headline: *italic serif* in terracotta, slightly larger — one or two per line.
  3. Header labels: small monospace, warm grey, with the live value in terracotta.
  4. Labels inside illustrations: condensed bold caps / mono, always short.
- **Motion rules (interpretation):** every element enters with ease-out + slight overshoot; hanging things swing and
  settle (damped pendulum); lines draw on; numbers count; states change (OFF→ON, 0/5→5/5) — the scene keeps telling
  the story after the entrance. Objects transform into the next idea (grid → card) instead of being replaced.
- **Captions = headline:** no separate subtitle track at the bottom. Each spoken word appears in the headline as it
  is said; this doubles as accessibility captions and keeps the lower frame free for the illustration.
- **Sound (measured + interpretation):** fast, continuous voice; a steady bed underneath; short UI-style hits on
  entrances (pops, ticks, whooshes on transitions). Loudness at the Reels norm (−14 LUFS).

## 4. Audit — why our current renderer looks generic

| Cause | Where | Effect |
|---|---|---|
| FFmpeg filtergraphs are the animation engine: only translate, fade and alpha are practical; no rotation, strokes, Bézier paths, masks, per-frame vector drawing | `tools/render.mjs`, `tools/lib/animations.mjs`, `tools/lib/editorial.mjs` | everything becomes rectangles + text; no illustrations, lines that curve, swinging, characters or stamps |
| Scene types are slide templates (`kinetic_text`, `ui_mockup`, `dashboard_cards`, `workflow`, `cta`) | `assets.json` animation specs | each scene is a card layout, not a visual metaphor |
| "No invented UI text" is met with grey skeleton bars | animations/editorial | correct, but reads as empty wireframes |
| One entrance per element, then holds | all scene types | static cards; nothing happens after the first second |
| Soft blurred shadows, gradient + blurred colour orbs | editorial background/cards | generic SaaS look, no texture or depth language |
| Separate bottom subtitles repeating the headline | `subtitles.ass` burn-in | duplicated text, two reading points |
| xfade presets for transitions | `render.mjs` | stock look |
| Sound events planned from approximate scene timings, not from animation events | `tools/sound-design.mjs` | hits not locked to what you see |

## 5. Decision: a reusable motion system (proposed, implemented next)

**Renderer:** keep Node + FFmpeg, and draw frames with the **Canvas 2D API inside the locally installed Microsoft Edge
(headless)**, driven over the DevTools protocol with Node's built-in WebSocket. No npm packages, no downloads, no cloud,
no Docker, no AI models. FFmpeg still encodes, mixes audio and runs QA. Why: Canvas gives real vector drawing
(paths, strokes, rotation, masks, halftone patterns) and real font metrics; `document.fonts` proves which font files
were loaded. The existing FFmpeg renderer stays as it is for the current templates.

**Components** (each takes `t0`, `dur`, `x`, `y`, `scale`, `ease`, `style`): paper background + decorative marks,
header label + live counter, headline captions (voice-timed words, emphasis styling, measured wrapping), big kinetic
word/number, hand-drawn shape reveal (stroke draw-on + boil), characters (entrance + reaction), connectors and
diagrams (draw-on Bézier), UI cards/phone/window/input/button, hanging tags and stamps (pendulum, slam),
progress/timeline with counters, logo reveal (official PNG, uniform scale only), CTA button, transitions (blinds,
diagonal wipe, push, dip), and an event log for sound design.

**Creamstack adaptation:** paper `#FAF7F1` with warm ink `#1A1814` and warm grey; terracotta `#C8553D` as the
structural accent (≥ 3:1 on paper for large text); the exact logo colours **#74B7FF, #FF9AA3, #FFD971** for
characters, fills, highlights and tags; official logo unchanged in the opening and the CTA. Type: DM Sans Bold
headlines, **Satoshi Bold Italic** in terracotta for emphasis words (brand-safe stand-in for the reference's serif
italic; a licensed serif can be configured per client), Satoshi Bold/Medium for labels and UI. No tiny decorative
text: minimum 28 px at 1080 p.

## 6. Style test vs reference (2026-11-24)

Style test: `content/2026-11-23-creamstack-v2-warmest-leads/output/previews/motion-2026-11-24-04_53-55.mp4`
(15.3 s, scenes 1–4 of the approved V2 script, sandbox voice candidate A). Spec:
`content/…/motion/style-test.json`; command:
`node tools/motion/render-motion.mjs <spec> --out-dir content/<run>/output --audio <mix.wav>`; sound:
`node tools/motion/sfx-mix.mjs <render-report.json> --voice <wav> --music <wav> --out <mix.wav>`.

Measured: 1080×1920, 30 fps, 15.3 s, −14.3 LUFS / −1.4 dBTP, no black or frozen frames, 0 decode errors; all six font
roles loaded in the renderer (`FontFace.status = loaded`, `document.fonts.check` true, width differs from a fallback
face) from files whose SHA-256 match `tools/fonts.lock.json`; 40 SFX placed on the engine's own animation events.

Fixed after comparing frames side by side: a fully black frame at the blinds transition (bars now stagger and cap at
86 % cover); light-only compositions (ink headers added as dark anchors); illustrations too small (per-scene stage
scale); no hanging motion (swing entrances, hanging tag); empty hook frame (logo and search bar already entering at
frame 0); tag string crossing the caption; a header value flipping on frame 0; a blank window (drop zone + link icon).

Remaining differences (honest):
- The reference uses bespoke illustrated hero objects (crane, building, split-flap board). Our library has generic
  primitives (cards, characters, bubbles, tags, stamps, connectors, search, window, progress, cursor, icons). Bespoke
  objects per Reel are the next step; they are added as new components, not new frameworks.
- No serif: Creamstack's brand type is DM Sans + Satoshi, so emphasis uses Satoshi Bold Italic. A serif can be set
  per client in a motion template once a licensed file is supplied.
- Reference voice is faster (3.19 words/s vs 3.0 for candidate A).
- Rendering takes ~6–8 s per second of video (Canvas frames over the DevTools protocol).
