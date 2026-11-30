# GitHub repository audit and installation plan (2026-11-25)

Status: **inspection done, nothing installed.** Repositories are shallow clones in
`D:\project\instagram-content-factory_reference\` (outside the project), treated as untrusted: no install scripts,
no `npm install`, no code executed; git hooks disabled for the clones.

## 1. Repositories downloaded (verified on disk)

| Repo | How | Size | Last commit | Licence (as read) |
|---|---|---|---|---|
| remotion-dev/remotion | shallow + sparse (root docs, `packages/template-three`, `packages/skills`, package manifests) | 3.2 MB | 2026-11-24 | **Remotion License** (source-available, two-tier) — see §3 |
| VisualxIntelligence/motion-tools-and-skills | shallow | 97 MB | 2026-11-24 | MIT (collection); each folder keeps its upstream licence (mostly MIT / Apache-2.0) |
| htekdev/explainer-3d | shallow | 0.8 MB | 2026-04-28 | "MIT" stated in README only (no LICENSE file, no `license` in package.json) |
| reactvideoeditor/remotion-templates | shallow | 0.5 MB | 2026-04-21 | "MIT" stated in README only (no LICENSE file) |

npm (read-only `npm view`, 2026-11-25): remotion / @remotion/renderer **4.0.547** ("SEE LICENSE IN LICENSE.md");
@remotion/three 4.0.547 (MIT); @react-three/fiber 9.8.2 (MIT); three 0.187.0 (MIT); gsap 3.15.1 ("Standard
no-charge licence", not an open-source licence). Node requirement of the Remotion template: ^20.19 / ^22.13 / ≥24 —
we have **Node 24.19** ✅. Windows: Remotion ships a Windows renderer binary (`@remotion/compositor-win32-x64-msvc`).

## 2. What each repo is good for

| Repo | Useful | Not used, and why |
|---|---|---|
| **remotion** | React → MP4 renderer with frame-accurate `useCurrentFrame/interpolate/spring`, `<Audio>`, captions, `@remotion/three` for React Three Fiber; 14 official agent skills (`remotion-best-practices` router, `-render`, `-captions`, `-license`, …) | Remotion Lambda/Cloud Run (paid AWS/GCP) |
| **template-three** (in remotion) | minimal, current wiring of `<ThreeCanvas>` + R3F + ANGLE GL config | its phone demo/assets |
| **explainer-3d** | reference patterns: keyframe camera, seeded particles, billboard labels, scene crossfades | dark neon bloom look (off-brand); AWS Lambda scripts (paid); unclear licence file → **reference only, no code copied** |
| **remotion-templates** | 81 small examples (card flip, charts, blinds/iris transitions, counters) | template code copied verbatim (we build originals in our brand system) |
| **motion-tools-and-skills** | method docs + a few skills (below) | Blender skills (Blender not installed, 8 GB RAM), Fal.ai/ElevenLabs/generated-B-roll skills (paid keys), HyperFrames/GSAP-stack skills (second stack), `video-shotcraft` (its own notes say a Remotion Company Licence is needed for organisational use), duplicates of our own skills (shot planner, voice-subtitle sync, release QA) |

## 3. Licence and cost findings (decisive)

- **Remotion** is free (including commercial) only for: an **individual**, a **for-profit organisation with up to 3
  employees**, a non-profit, or **evaluation**. Larger for-profit companies must buy a **Company License**
  (remotion.dev/docs/license/pricing). With a ₹0 budget, **Remotion may only be used in production if Creamstack /
  your organisation qualifies for the Free License.** Until you confirm, Remotion use is limited to evaluation.
- `@remotion/three` itself is MIT, but it requires `remotion`, so the rule above still applies.
- **GSAP** 3.15 uses the "Standard no-charge" licence (free incl. commercial, but not OSI; it restricts use in
  competing visual-builder products). Video work is fine, but **it duplicates Remotion's frame-driven animation**,
  so the plan does **not** install GSAP unless a concrete need appears.
- three / @react-three/fiber: MIT. Skills proposed below: MIT/Apache-2.0 (licence files kept).
- Paid services found and **excluded**: Remotion Lambda / Cloud Run, Fal.ai, ElevenLabs (mentioned in a sound skill),
  generated B-roll providers. Remotion telemetry: none found in the template; to be re-checked at install.
- Assets/fonts: none copied. Our fonts (DM Sans OFL, Satoshi FFL) stay local and git-ignored.

## 4. Proposed skills (vendored, pinned, licence kept) — 6, not all

| Skill | From | Licence | Why |
|---|---|---|---|
| `remotion-best-practices`, `remotion-render`, `remotion-captions` | remotion official | Remotion repo | correct Remotion/R3F usage, rendering and captions (only if Remotion is approved) |
| `motion-design-principles` | LottieFiles via collection | MIT | durations, stagger, overshoot, choreography decided before code |
| `claude-motion-motion-design` | whaleyxbt/claude-motion | MIT | timing/easing/typography/continuity rules with numbers |
| `claude-motion-review-loop` | whaleyxbt/claude-motion | MIT | mandatory contact-sheet review loop (matches our "inspect every scene" rule) |

Not proposed: `claude-motion-sound-design` (suggests ElevenLabs; our `tools/sound-design.mjs` already covers this),
`kinetic-reel` (separate three.js + synth-score pipeline; we take its ideas, not its stack).
Integration rule: vendored skills live in `.claude/skills/<name>/` with `VENDOR.json` (source, commit, licence,
file hashes); `tools/check-skills.mjs` gains a vendor section (core 23 unchanged, vendored validated separately:
licence present, pinned commit, unchanged hashes). No vendored skill may override our rules (₹0, approvals, claims).

## 5. Proposed architecture (keeps the current factory)

```
existing pipeline (skills, voice, captions, sound, QA) ── unchanged
        │
        ├─ Canvas editorial engine (tools/motion) ─ 2D editorial explainers (current default)
        └─ NEW studio/ (Remotion + @remotion/three + R3F, isolated package.json, pinned versions)
              src/library/  14 original CreamStack components (3D floating/CRM/lead cards, 3D dashboard panels,
                            charts from VERIFIED data, stack/unstack, flip + perspective, kinetic type, 3D data viz,
                            workflow automation, transitions, notifications, product-style 3D scene, CTA)
              src/brand/    tokens from templates/motion/creamstack-editorial.json + official logo + local fonts
        tools/remotion/render.mjs: same inputs as the motion engine (voice manifest, voice-aligned words, SFX events,
        spec) → preview/final, then qa-motion, captions check, probe, scene-by-scene review.
Creative-direction step picks the renderer and the component set per topic (3D/product/data topics → studio;
editorial explainers → Canvas engine), so Reels don't share one template.
```

Rendering on this PC: Chromium with `angle`/`swangle` GL for WebGL (2 GB GPU, 8 GB RAM) — expect slow 3D renders;
the evaluation measures it. Remotion normally downloads Chrome Headless Shell (~100 MB) on first render; plan: point it
at the installed Edge/Chrome first, download only if that fails and you approve.

## 6. Installation sequence (each step verified before the next)

1. **You confirm Remotion licence eligibility** (individual / ≤ 3 employees) — otherwise stop at evaluation.
2. Create `studio/` and install pinned packages with `--ignore-scripts`; review every install script; enable only the
   ones needed (none expected beyond prebuilt binaries); record sizes, versions and hashes in `studio/DEPENDENCIES.md`.
3. Hello-world render (1080×1920, 30 fps) + font-loading proof + determinism check (same frame twice = same pixels).
4. Vendor the 6 skills with `VENDOR.json`; extend `check-skills`; tests.
5. Build the 14 components with per-component render tests; wire `tools/remotion/render.mjs` into the factory.
6. Demo Reel: one 3D scene, two card sequences, kinetic type, data viz from verified facts (e.g. trial 150 vs
   2,000 monthly credits — F-CS-014/015), camera move, SFX on events, captions, Ryan voice → full QA → you review.

## 7. Result (2026-11-25) — installed and verified

- **Licence:** owner statement "Yes, qualifies" (Remotion Free License) recorded in `studio/LICENSE-DECISION.md`.
- **studio/** (Remotion 4.0.547, @remotion/three 4.0.547, @react-three/fiber 9.8.2, three 0.187.0, React 19.3.1):
  258 packages, `npm audit` 0 vulnerabilities, installed with `ignore-scripts=true` (only install hook found: esbuild
  postinstall — not needed, platform binary present), 609 MB in git-ignored `studio/node_modules`. No browser download
  (renders use local Edge, ANGLE WebGL); temp files on D:; `licenseKey: null` (no usage telemetry).
- **Verified:** 1080×1920 / 30 fps render; brand fonts loaded in the renderer (status loaded, width differs from fallback);
  same frame rendered twice = identical bytes (also for 3D); FFmpeg finish to H.264 yuv420p + AAC.
- **Skills vendored (6):** remotion-best-practices, remotion-render, remotion-captions, motion-design-principles,
  claude-motion-motion-design, claude-motion-review-loop — each with VENDOR.json (commit, licence, hashes, project
  overrides); `check-skills` validates them; Claude Code lists them.
- **Library (14):** FloatingCards3D, CrmCard, LeadProfileCard, Dashboard3D, BarChart (verified data), CardStack,
  CardFlip, KineticHeadline, DataBars3D (verified data), Workflow, transitions (zoom-through, diagonal wipe, blinds),
  Notifications, ProductScene3D, Cta — gallery composition `Library`, render-tested.
- **Pipeline:** `tools/studio-reel.mjs` (props from voice-aligned words, text check, original music + SFX on events,
  render, FFmpeg finish, qa-motion-compatible report; preview or `--final` with versioning).
- **Demo Reel:** `content/2026-11-25-studio-demo/output/previews/studio-2026-11-25-05-38-03.mp4` (23.7 s, production voice en-GB-RyanNeural) — motion QA PASS.
