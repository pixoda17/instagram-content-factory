# Video production

Design: [BLUEPRINT.md §8–9](BLUEPRINT.md#8-what-runs-where). **Phase 5 in progress.**

## Pipeline for one Reel

```
owner's voice recording ──► subtitles.mjs transcribe ──► words.json (word timings; original file only read)
approved 06-script.json ─┐
                         └► subtitles.mjs build ──► subtitles/subtitles.srt + .ass + .json
                               (text = approved script, timing = your voice; refuses if the recording differs)
assets.json ──► assets.mjs check (READY? else: exactly which scene needs which recording)
storyboard.json ──► retime.mjs --subtitles-meta subtitles/subtitles.json --write (scenes follow the spoken beats)
storyboard.json + footage + template ──► render.mjs --subtitles-file subtitles/subtitles.ass ──► output/reel.mp4
output/reel.mp4 ──► probe-video.mjs --subtitles … + video-qa visual review ──► qa-report.json
10-caption.json → humanizer → claims-guard → content-audit (on the final package)
check-package.mjs ──► deliverables.md: incomplete | ready_for_approval | approved
```

Commands:
```powershell
node tools/assets.mjs check content/<run> --write
```
```powershell
node tools/subtitles.mjs transcribe content/<run>/assets/voice.m4a --out content/<run>/subtitles/words.json
```
```powershell
node tools/subtitles.mjs build content/<run>/06-script.json --words content/<run>/subtitles/words.json --out-dir content/<run>/subtitles
```
```powershell
node tools/retime.mjs content/<run>/storyboard.json --subtitles-meta content/<run>/subtitles/subtitles.json --write
```
```powershell
node tools/render.mjs content/<run>/storyboard.json --subtitles-file content/<run>/subtitles/subtitles.ass
```
```powershell
node tools/probe-video.mjs content/<run>/output/reel.mp4 --storyboard content/<run>/storyboard.json --subtitles content/<run>/subtitles/subtitles.srt
```
```powershell
node tools/check-package.mjs content/<run> --write
```

## Voice options

Each Reel uses either the owner's recording or an AI voice (Edge TTS; see `docs/VOICE.md`). Choose with
`node tools/assets.mjs voice <run> ai|recorded`. The chosen voice drives subtitle timing and scene durations.

## Final vs preview renders (2026-11-23)

| | Final (default) | Preview (`--preview`) |
|---|---|---|
| Footage | Only the owner's recordings listed in `assets.json` | Placeholders allowed (labelled) |
| Missing recording | **Refuses**, naming each scene, what to record, and the voice if missing | Shown as a labelled placeholder |
| Voice + subtitles | Required; subtitles must be voice-aligned | Optional; script-timed subtitles allowed |
| Output | `output/reel.mp4` (+ cover, `reel-render-report.json`); an older reel moves to `output/versions/` | `output/previews/preview-<time>.mp4`; never replaces `animatic.mp4` |

### Asset manifest: `content/<run>/assets.json`

Create it with `node tools/assets.mjs init <run>`. It is never overwritten. Per scene:
- `file`: one of the owner's recordings;
- `in` / `out`: seconds within the file;
- `layout`: `framed` = the whole screen in a rounded card with a soft shadow on a gradient; `fill` = cropped to the
  focus area and filling the vertical frame, so UI text is large; `auto` = framed for landscape;
- `focus`: the area to zoom towards;
- `blur`: areas to blur (names, photos, emails, phone numbers), optionally limited to a time window;
- `real_people_visible`: `no` / `yes` (needs blur areas) / `unknown` (blocks the final render).

`node tools/assets.mjs check <run> --write` writes `assets-checklist.md`. It reports, scene by scene:
- missing files;
- clips too short for their (re-timed) scene;
- in/out points beyond the end of the file;
- unsupported files;
- unconfirmed privacy;
- low resolution or over-enlarged focus areas.

### Motion and typography (template-driven, `templates/video/default.json`)
- Eased (smoothstep) zooms and pans on every clip: a subtle 4% drift by default, zooming towards the focus area
  when one is set.
- Overlay text fades and rises in (0.35 s).
- Subtitles in semi-transparent boxes, readable over busy UI.
- Overlays and subtitles share one typeface (Segoe UI Bold on this PC).
- Slide transitions between steps, cuts within one continuous action, a crossfade into the end card.
- A thin progress bar across the top.
- End card lists the script's own steps one by one ("1. …", "2. …"), then the call to action. Nothing invented.
- Brand colours, logo and font arrive as a brand template once the brand kit is supplied; no code changes needed.

## Animation-first scenes (2026-11-23)

Screen recordings are **optional**. In `assets.json`, a scene with no `file` can have an `animation` block instead.
`tools/lib/animations.mjs` renders it with FFmpeg only.

| Type | What it shows | Text source |
|---|---|---|
| `kinetic_text` | Large lines that appear as the voice speaks them (timed from the voice-synced subtitles); `emphasis` words in the accent colour | The scene's voiceover, or `lines` |
| `ui_mockup` | **Illustrative** app window: title bar, column headers, skeleton rows (no names, no data) | `title`, `columns` (generic UI words allowed) |
| `dashboard_cards` | **Illustrative** floating cards entering from alternating sides | `items` |
| `workflow` | **Illustrative** numbered steps with connectors | `items` |
| `counter` | Number counting up, with "Source: verified product info (F-…)" | Must be a **verified** fact whose statement contains the exact `value` |
| `brand_reveal` | Wordmark + accent bar (logo once the brand kit exists) | `text`, `caption` |
| `cta` | Large call to action + floating button | `text`/`lines`, `button` |

**Safety:**
- `tools/assets.mjs check` rejects any animation text that isn't in the approved script, overlays or verified
  product facts.
- Counters need a verified fact with the exact value.
- Mockups, cards and workflows always carry an "Illustrative" label; the render report marks them
  `illustrative: true`.
- When a scene has both a recording and an animation, the recording wins. All recording features (layouts, focus,
  blur, privacy) are unchanged.

The animation palette lives in the template's `animation` block. It's neutral until the brand kit arrives.

## Sound design (`tools/sound-design.mjs`)

```powershell
node tools/sound-design.mjs build content/<run>
```
```powershell
node tools/sound-design.mjs qa content/<run>
```

**Effects:**
- Original effects only, synthesised with FFmpeg: impact, bass hit, whoosh, click, notify, blip, riser, text tick,
  reveal, CTA end.
- They're planned from the render timeline: re-timed scene starts, animation entrance times and spoken words.
- They're sparse and story-led, with at most one whoosh per story transition.
- An effect whose loud part overlaps a word is turned down by 6 dB.

**Music:**
- An original synthesised bed (112 bpm, Am–F–C–G) that builds from the hook through the solution and resolves on
  the CTA.
- It has no licence issues. A track you supply and are licensed to use can replace it.

**Mix:**
1. The voice gets two-pass loudness normalisation.
2. The music (+1 dB) is sidechain-ducked under the voice (ratio 4).
3. The effects are added.
4. A limiter caps peaks at −1.5 dBFS.
5. A two-pass normalisation brings the whole mix to −14 LUFS.

The renderer uses `assets/sound/mix.wav` only while its recorded voice SHA-256 matches the voice file.

**Audio QA (`qa`):**
- integrated loudness (−16 to −12 LUFS);
- true peak (≤ −1 dBTP);
- loudness range;
- voice over music+SFX while speaking (median ≥ 12 LU, 10th percentile ≥ 6 LU);
- music audible (median ≤ 22 LU);
- effects under speech;
- sudden jumps (short-term loudness > 6 LU in 0.5 s, outside planned hits);
- gaps (silence over 0.4 s);
- event sync, mix duration, voice unchanged.

V2 result: PASS on every check (`content/2026-11-23-creamstack-v2-warmest-leads/sound-design.md`).

## Templates
- `default`: neutral dark.
- `bright`: neutral light, for comparison; not brand colours.

Both include a readable `accent_text` colour for emphasised words. Pick one with `--template`.

## Creamstack brand (2026-11-23)

The brand kit is in `products/creamstack/brand/` (`brand-kit.json`):
- **Logo:** the official logo, pixel-identical to creamstack.io/12.png.
- **Symbol:** the official symbol (`33.png` from the VSL project), identical to the logo's left 279×237 px.
- **Exact logo colours:** blue #74B7FF, pink #FF9AA3, yellow #FFD971.
- **From the website's CSS:** ink #0F172A and body #334155.
- **Derived:** #0062CC for readable blue text (5.8:1 on white).

`templates/video/creamstack.json` builds on it:
- white and light-blue gradients;
- card bars and step badges that cycle through the logo colours;
- brand-blue progress bar and Save button;
- the logo in the opening (`kinetic_text` with `"brand": "logo"`) and above the CTA.

The logo is only ever scaled uniformly; each use is recorded in the render report.

**Brand check:** `node tools/brand-check.mjs <render-report.json>` checks:
- the kit files are unchanged;
- the logo appears in the opening and the CTA;
- proportions are preserved (≤ 0.5%);
- the exact logo colours appear in rendered frames;
- the progress bar is brand blue.

**Brand fonts** (owner-approved 2026-11-23; `tools/fonts.lock.json`). Files are in `.tools/fonts/` on D:,
git-ignored.

| Font | Role in the Reel | Source | Licence |
|---|---|---|---|
| DM Sans Bold | Headlines, hook, CTA (template `fonts.headline`) | googlefonts/dm-fonts (Google Fonts upstream); git checksums verified | SIL OFL 1.1 |
| Satoshi Bold | Supporting text, UI labels, cards, overlays (`fonts.supporting`) | Fontshare (Indian Type Foundry) official download | ITF FFL 2.0 |

Satoshi licence conditions:
- Commercial use in video, social media and digital ads is allowed.
- The files must not be redistributed, committed, converted or given to third parties. A test fails if any font
  file is tracked by git.

On rendering:
- Text is rendered into the frames, so the video looks identical on every device; no font travels with the MP4.
- Subtitles keep their approved style.
- The brand check verifies the render used these exact files (hashes) and that both licences are present.

**Open item:** the logo reads "CreamStack" while the copy says "Creamstack". The owner needs to decide.

## Deliverables per Reel (checked by `check-package.mjs`)

| Deliverable | File | Must be true |
|---|---|---|
| Final video | `output/reel.mp4` (+ `output/reel-cover.jpg`) | Real footage only (no placeholders); matches its render report |
| Original voice | your recording, e.g. `assets/voice.m4a` | Byte-for-byte unchanged (SHA-256 checked at render and again at the gate) |
| Subtitle file | `subtitles/subtitles.srt` (+ `.ass` burned in) | Built from **your recorded voice**; readable on mobile; the same subtitles burned into the video |
| Caption | `10-caption.json` (3 variants, first comment, alt text) | Schema-valid; cites only verified facts |
| Hashtags | in `10-caption.json` | 1–30 |
| Cover text | `cover_title` in `10-caption.json` | Present (≤ 60 chars) |
| Claims checks | `06c-claims.json`, `10d-claims.json` | Both `pass` |
| Content audit | `10c-audit.json` | `pass` on the final package |
| QA report | `qa-report.json` + `.md` | Run on the current `reel.mp4`; all 15 checks present; none `fail` or `not_checked` |
| Approval status | `approval.md` | Only from your words in chat; hashes of the approved video, cover and caption. Any later change invalidates it |

Video production counts as **complete** only when every row before "Approval status" passes.
Publishing needs your separate, explicit approval.

## Subtitle rules (mobile readability)

From `templates/video/default.json`:
- at most 2 lines of 32 characters;
- at least 0.8 s on screen;
- at most 20 characters/second (25 is a hard fail);
- each cue starts within 0.15 s of its first spoken word;
- no overlaps;
- nothing after the video ends;
- 60 px bold white text with a 4 px black outline, placed above Instagram's bottom UI (480 px margin).

One cue per sentence. Longer sentences split at the best clause break.

**Sync is checked two ways:**
1. Against the aligned word timings from whisper.cpp.
2. **Independently**, against the speech onsets that FFmpeg measures in your recording:
   - a cue may not appear more than 0.35 s before you start speaking;
   - its offset to the nearest measured onset must be at most 0.35 s (0.2 s or more is a warning).

On the test voice, all 12 cues were within 0.152 s.

## Voice loudness

The output voice is normalised in two passes: measure, then apply one exact linear gain toward −14 LUFS, with
true peak at most −1.5 dB. There's no compressor or limiter, so the recording keeps its natural dynamics; the
original file is never changed. If a recording is very peaky, the peak ceiling may stop it short of −14 LUFS
(the test voice reached about −18). QA then reports loudness as a **warning**, not a fail. A limiter could force
−14 but audibly squashes speech, so it's not applied.

## Templates (modular)

- Every visual setting comes from `templates/video/<name>.json`, validated against `template.schema.json`:
  - fonts;
  - overlay sizes and positions;
  - card and placeholder colours;
  - subtitle style and rules;
  - logo.
- Only `default.json` exists. It's **neutral** (`brand_specific: false`, no logo or brand colours).
- A brand template (e.g. `creamstack.json`) will be added **only after you send the brand kit**. The schema
  requires a `brand_kit_source` for brand templates. Use it with `--template creamstack`; no code changes are needed.
- Until then, QA marks `brand_consistency` as failing, so a Reel can't be marked complete without the brand kit
  unless you explicitly decide to publish without one.

## Installed tools

| Tool | Version | Where | Verified |
|---|---|---|---|
| FFmpeg + ffprobe (gyan.dev "essentials" build) | 9.1 | `.tools/ffmpeg/` (330 MB) | SHA-256 pinned in `tools/tools.lock.json` |
| whisper.cpp CPU build (MIT), approved by owner 2026-11-23 | b5454 (v1.9.5) | `.tools/whisper/bin/` | SHA-256 `6ba69e34…` matched GitHub's digest |
| Whisper `base.en` model (MIT), approved by owner 2026-11-23 | ggml-base.en | `.tools/whisper/models/` (141 MiB) | SHA-256 `a03779c8…` matched Hugging Face |

Total for whisper: 164 MB on D:. It runs offline on the CPU: about 7 s for 30 s of speech.

## Subtitle model (installed after owner approval, 2026-11-23)

- whisper.cpp + `ggml-base.en` from the official sources, with hashes verified (see the table above).
- It supplies **timing only**; the subtitle wording comes from the approved script.
- Verified on a test voice (Windows' built-in offline speech synthesizer reading the approved script; for testing
  only, never used in a Reel):
  - 76 words recognised in 6.8 s;
  - 98.6% of the script matched;
  - 12 readable cues, all within 0.152 s of the measured speech onsets;
  - the voice file's SHA-256 unchanged.

## Current state of run-001

- **Done:**
  - script approved;
  - storyboard and shot list;
  - animatic (timing preview);
  - caption package: 3 captions, 9 hashtags, cover text, first comment, alt text; humanized; claims pass.
- **Waiting on you:**
  - screen recordings (`shot-list.md`);
  - voice recording;
  - brand kit;
  - (whisper.cpp is installed).
- Status from `check-package.mjs`: **INCOMPLETE** (`deliverables.md` in the package).
