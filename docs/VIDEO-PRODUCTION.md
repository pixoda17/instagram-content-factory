# Video production

Design: [BLUEPRINT.md §8–9](BLUEPRINT.md#8-what-runs-where). **Phase 5 in progress.**

## Pipeline for one Reel

```
owner's voice recording ──► subtitles.mjs transcribe ──► words.json (word timings; original file only read)
approved 06-script.json ─┐
                         └► subtitles.mjs build ──► subtitles/subtitles.srt + .ass + .json
                               (text = approved script, timing = your voice; refuses if the recording differs)
storyboard.json + footage + template ──► render.mjs --subtitles-file subtitles/subtitles.ass ──► output/reel.mp4
output/reel.mp4 ──► probe-video.mjs --subtitles … + video-qa visual review ──► qa-report.json
10-caption.json → humanizer → claims-guard → content-audit (on the final package)
check-package.mjs ──► deliverables.md: incomplete | ready_for_approval | approved
```

Commands:
```powershell
node tools/subtitles.mjs transcribe content/<run>/assets/voice.m4a --out content/<run>/subtitles/words.json
```
```powershell
node tools/subtitles.mjs build content/<run>/06-script.json --words content/<run>/subtitles/words.json --out-dir content/<run>/subtitles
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

## Awaiting your approval: subtitle timing model (not downloaded)

Subtitles have to follow your real voice, so I need speech recognition that gives word timings. Proposal:

| | Program | Model |
|---|---|---|
| **Name** | whisper.cpp, release b5454 (matches v1.9.5), CPU build `whisper-bin-x64.zip` | `ggml-base.en.bin` (Whisper "base", English-only) |
| **Source** | Official GitHub release: github.com/ggml-org/whisper.cpp/releases | Hugging Face repository of the whisper.cpp project: huggingface.co/ggerganov/whisper.cpp |
| **Licence** | MIT | MIT (OpenAI Whisper weights, MIT) |
| **Download size** | 8.9 MB (8,928,640 bytes) | 141 MiB (147,964,211 bytes) |
| **Verification** | SHA-256 `6ba69e34…d5816ccb` (published by GitHub) | SHA-256 `a03779c8…e36c6d002` (published by Hugging Face) |
| **Stored at** | `D:\project\instagram-content-factory\.tools\whisper\bin\` (git-ignored) | `D:\project\instagram-content-factory\.tools\whisper\models\` (git-ignored) |
| **Disk space** | about 20 MB unpacked | 141 MiB |

- **Total:** about 160 MB on D: (25 GB free). Nothing goes on C:.
- **Purpose:** recognise *when* each word is spoken in your voice recording. Subtitle **wording** always comes from
  the approved script; the model only supplies timing.
- **How it runs:**
  - It runs offline on this laptop's CPU, about 10–20 s for a 30 s clip. No account, no API, no cost.
  - It reads a 16 kHz copy of your recording, so the original is never modified.
- **Alternatives:**
  - `tiny.en` (74 MiB): less accurate timing.
  - `small.en` (465 MiB): more accurate, slower.

  For timing a known script, `base.en` is the sensible middle.

Approve the download in chat. It's installed with:
```powershell
node tools/setup-tools.mjs whisper
```
```powershell
node tools/setup-tools.mjs whisper-model-base.en
```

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
  - approval of the whisper.cpp download.
- Status from `check-package.mjs`: **INCOMPLETE** (`deliverables.md` in the package).
