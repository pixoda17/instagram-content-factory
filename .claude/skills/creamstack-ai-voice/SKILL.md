---
name: creamstack-ai-voice
description: "Generate a natural AI voiceover for a Reel with free Microsoft Edge neural voices (edge-tts): English male en-IN-PrabhatNeural (EN), Tamil male ta-IN-ValluvarNeural (TA), or mixed EN/TA scripts, one audio file per scene, merged in storyboard order and used as the timing source for subtitles and scenes. Use for \"AI voice\", \"voiceover\", \"Tamil voiceover\", \"generate narration\", \"no time to record\"."
argument-hint: "[content/<run>] [EN|TA] [--scene N]"
metadata:
  version: "0.1.0"
  status: draft
  stage: S8
---
# Creamstack AI voice (Edge TTS)

> **Status: draft v0.1.0.** Stage: **S8** (production). Tools: `tools/ai_voice.py` (Python, project venv) and the
> existing Node pipeline. Full guide: `docs/VOICE.md`.

## Purpose
Give a Reel a clear, natural, professional narration without recording: free Microsoft neural voices, ₹0, no
account, no API key, **no voice cloning**. The generated audio, not the script length, becomes the timing source
for subtitles and scene changes.

## When to use
- The owner chooses AI voice for a Reel (it is selectable per Reel; recorded voice stays available).
- A Tamil or mixed English/Tamil version of an approved script is needed.

## When not to use
- The owner has recorded their own voice for this Reel. Use it (`node tools/assets.mjs voice <run> recorded --file …`).
- To change wording: voice only the **approved** script. EN lines must match the approved storyboard (the tool
  refuses otherwise). Tamil lines must be approved by the owner before publishing; claims-guard cannot read Tamil.

## Hard rules
- Only `edge-tts` with the two configured voices (`config/voice.json`). No Claude/OpenAI/ElevenLabs or any paid
  TTS, no cloning, no imitation of a real person.
- Never speed speech up (or cut it) to fit a scene. Scenes are re-timed to the speech instead.
- Never overwrite: a changed voice moves the previous take to `assets/voice-ai/versions/`; a Reel with an approved
  final video refuses regeneration; videos are never touched by this skill.
- Label it honestly: the manifest says "AI-generated voice". Do not present it as the owner speaking. Recommend
  disclosing AI voice where the platform asks for it.
- Script text is sent to Microsoft's online service. edge-tts is free but **not an official Microsoft API**:
  availability can change and commercial-use terms are unclear. Remind the owner before publishing.
- [Budget policy](../../../shared/rules/budget-policy.md) · [Claims policy](../../../shared/rules/claims-policy.md) ·
  [Approval policy](../../../shared/rules/approval-policy.md)

## Inputs
- Schema: [input.schema.json](input.schema.json). Required: `run_dir`.
- Read: `content/<run>/storyboard.json`, `content/<run>/voice-script.txt`, `config/voice.json`.

## Procedure

### 1. Voice script (language labels pick the voice)
- Create from the approved storyboard: `.tools/pyenv/Scripts/python.exe tools/ai_voice.py prepare content/<run>`
  (default EN; `--lang TA` labels every line TA). Never overwrites an existing script without `--force`.
- Format — one `[scene N]` block per storyboard scene, one line per segment:
  ```
  [scene 3]
  EN: Paste the post link into Creamstack.
  TA: பிறகு முடிவெடுப்பவர்களை மட்டும் தேர்ந்தெடுங்கள்.
  ```
- **Automatic voice selection:** `EN:` → `en-IN-PrabhatNeural`, `TA:` → `ta-IN-ValluvarNeural`. Each segment keeps
  one voice from start to end; a mixed scene is several segments (short 0.18 s gap), never a voice switch
  mid-sentence.

### 2. Text preparation for natural speech
- Light, meaning-preserving normalisation only (curly quotes, `·`, `→`, `&`, dashes → natural punctuation; a final
  full stop if missing). Display text (subtitles) stays exactly as written.
- **Brand and technical terms** (`protected_terms` in `config/voice.json`: Creamstack, LinkedIn, AI, URL, Past
  Engagers) are kept as written. If a term is mispronounced, add an explicit spoken form under `pronunciation`
  (e.g. `"EN": {"Creamstack": "Cream stack"}`) — it changes the audio only, never the subtitles.
- In Tamil lines, keep English brand names in Latin script; the Tamil voice reads them in its own accent.

### 3. Generate (scene-level, cached)
- `.tools/pyenv/Scripts/python.exe tools/ai_voice.py build content/<run>`
  - one MP3 + word timings per segment (`assets/voice-ai/segments/`), converted with the project FFmpeg to
    48 kHz mono 16-bit WAV, leading/trailing silence trimmed to 0.06 s;
  - unchanged segments are reused; regenerate one scene with `--scene N --force`;
  - network errors are retried (4 attempts with backoff); a missing package or FFmpeg stops with install steps.

### 4. Merge in storyboard order
- Scenes are merged in storyboard order: 0.25 s lead-in, 0.38 s between scenes, 0.6 s tail (config).
- Output: `assets/voice-ai.wav` (48 kHz, mono, PCM 16-bit), per-scene `assets/voice-ai/scenes/scene-NN.wav`,
  `assets/voice-ai/manifest.json` (scene, language, voice ID, files, durations, start/end offsets) and
  `assets/voice-ai/words.json` (word timings, corrected by the measured speech onset of the decoded audio).

### 5. Validate
- `.tools/pyenv/Scripts/python.exe tools/ai_voice.py check content/<run>` — format, duration, unchanged since build,
  audible level, no clipping, no pause over 1.2 s, word timings present, English pace 2–3.5 words/s.
- English pronunciation spot-check: `node tools/subtitles.mjs transcribe assets/voice-ai/segments/<EN segment>.wav`
  and read what whisper heard. Tamil cannot be checked automatically (whisper base.en is English-only): the owner
  listens to `assets/voice-ai/scenes/*.wav`.

### 6. Use it in the Reel
1. `node tools/assets.mjs voice content/<run> ai` (switch back any time: `… voice content/<run> recorded --file …`).
2. `node tools/subtitles.mjs build assets/voice-ai/manifest.json --words assets/voice-ai/words.json --out-dir subtitles`
   then `node tools/subtitles.mjs check subtitles/subtitles.srt --meta subtitles/subtitles.json` (independent onset check).
3. `node tools/retime.mjs storyboard.json --voice-manifest assets/voice-ai/manifest.json --write` (scene-level).
4. Render (`tools/render.mjs`), probe, video QA and `check-package` exactly as for a recorded voice.

## Output
- `assets/voice-ai/manifest.json` summarised as `{ meta, result }` per [output.schema.json](output.schema.json);
  validate with `node tools/validate.mjs creamstack-ai-voice <file>`.

## Memory updates
- Append a line to `memory/content/production-history.md` noting AI voice, voices and duration.
