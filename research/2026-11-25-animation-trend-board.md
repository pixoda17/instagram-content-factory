# Animation trend board — short-form motion design (2026-11-25)

Sources are trend commentary (no adoption data): [Mean CEO, Nov 2026](https://blog.mean.ceo/motion-design-trends-november-2026/) ·
[GarageFarm](https://garagefarm.net/blog/animation-trends-to-watch) · [Tangence](https://www.tangence.com/blog/top-motion-graphic-trends-in-2026-every-brand-should-know/) ·
[GDJ](https://graphicdesignjunction.com/2026/01/video-and-motion-creative-trends-2026/) · [makashif](https://makashif.com/blog/future-of-motion-design-2026);
plus the owner's reference Reel analysis (`docs/REFERENCE_STYLE_ANALYSIS.md`) and the competitor study. Techniques are
extracted, never copied; each is mapped to what our stack can really do (verified render tests 2026-11-25).

| Technique | Seen as a 2026 theme | Our implementation | Feasibility on this PC | Use in the winner |
|---|---|---|---|---|
| Real 3D + 2D/3D hybrid | yes (all sources) | Remotion + React Three Fiber (`studio/`), paper 2D layers on top | ✅ tested (≈ 4 s render per video second) | yes — 3D timeline + cards, 2D captions |
| 3D typography | yes | three.js TextGeometry needs a converted font: **DM Sans only** (OFL allows); **Satoshi may not be converted** (licence) | ✅ possible with DM Sans; to test | the "82%" and "month 6" as extruded DM Sans numerals |
| Floating glass UI cards | yes ("liquid glass") | MeshPhysicalMaterial transmission — heavy on a 2 GB GPU; fallback frosted look (alpha + blur texture) | ⚠️ to test; fallback ready | shortlist card as frosted glass over the timeline |
| Kinetic typography | strongest theme | KineticHeadline (word-synced captions) + 3D numerals | ✅ | yes, every scene |
| Animated charts / data viz | yes | BarChart / DataBars3D from verified numbers only | ✅ | 82 / 92 bars or ring, source on screen |
| Modular card transitions | yes | CardStack / CardFlip / card → card morphs | ✅ | shortlist cards stack, one is stamped |
| Camera movement & parallax | yes | CameraRig keyframes, layered depth | ✅ | dolly along the 10-month timeline |
| Tactile, playful motion | yes (micro-interactions) | springs (pop/settle), button presses | ✅ | stamps, press on CTA |
| Seamless loop | short-form practice | last frame composed to match frame 0 | ✅ (composition choice) | optional |
| Sound-reactive animation | yes | offline audio envelope (FFmpeg) → props driving scale/glow | ✅ feasible, new (small tool) | subtle pulse on the beat at the reveal |

Rules kept: animation explains the story; no particle storms; one hero moment; captions readable without sound;
safe areas (90 px sides, top 260 / bottom 360 px).
