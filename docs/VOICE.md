# AI voice (Edge TTS): implementation

| Part | Where |
|---|---|
| Skill | `.claude/skills/creamstack-ai-voice/SKILL.md` |
| Generator | `tools/ai_voice.py` (Python, run with the project venv `.tools/pyenv`) |
| Auditions | `tools/voice_audition.py` |
| Settings | `config/voice.json` (validated by `config/voice.schema.json`) |
| Dependency | `edge-tts==7.3.1` (`tools/voice/requirements.txt`), installed only in `.tools/pyenv` on D: |

## Voices and languages

| Label | Voice | Rate | Notes |
|---|---|---|---|
| `EN` | `en-IN-PrabhatNeural` (male, Indian English) | +0% | The only Indian English male voice in the free Edge list (checked 2026-11-23) |
| `TA` | `ta-IN-ValluvarNeural` (male, Tamil, India) | −4% | Alternatives in the free list: ta-LK-Kumar, ta-MY-Surya, ta-SG-Anbu (regional accents) |

- The schema allows only these two voices, so changing the default needs a deliberate config and schema change.
- There's no voice cloning and no paid service. Auditions of alternatives are in `research/voice-auditions/` (Phase 1) and
  `research/voice-auditions/v2/` (identical V2 script for every voice).

## Voice script and mixed language

`content/<run>/voice-script.txt` has one `[scene N]` block per storyboard scene and one labelled line per segment:

```
[scene 3]
EN: Paste the post link into Creamstack.
TA: பிறகு முடிவெடுப்பவர்களை மட்டும் தேர்ந்தெடுங்கள்.
```

- The label picks the voice.
- A mixed scene is several segments, each with one voice from start to end, separated by a 0.18 s gap.
- `prepare` writes the script from the approved storyboard (`--lang EN|TA`). It never overwrites without `--force`.
- `build` refuses three things:
  - EN text that differs from the approved storyboard voiceover;
  - unknown labels;
  - a Reel that has an approved final video (`approval.md` with `decision: approved`).

## Delivery controls (same voice, same words)

| Syntax | Effect |
|---|---|
| `EN[rate=+3%,pitch=+0Hz,volume=+0%]: text` | Per-line prosody. Rate is limited to ±12%, so speech can't be made unnaturally fast or slow; unknown settings are refused |
| `PAUSE: 0.12` | Extra silence after the previous line, inside a scene (0–1.5 s) |

- EN lines still have to join up to the approved storyboard voiceover, so the delivery can change but the words
  can't.
- V2 uses a +3% hook and a 0.12 s beat before the payoff.
- A pitch lift was tested and rejected after whisper misheard the hook word.

## Text preparation and pronunciation

- Light normalisation for speech only: curly quotes, `·`, `→`, `&` and dashes become natural punctuation, and a
  final full stop is added if missing.
- `pronunciation.EN/TA` maps a written term to a spoken form. It changes the audio only; subtitles keep the
  approved text.
- **English:** none needed. whisper hears Prabhat's "Creamstack" as "cream stack".
- **Tamil:** optional Tamil-script spoken forms are auditioned (`ta-2`) but not enabled.

## Generation and caching

`build` works through four steps:
1. **Generate:** for each segment, edge-tts → MP3 with word boundaries, saved in `assets/voice-ai/segments/`
   (`.mp3` + `.json`).
2. **Cache:** the cache key is a hash of the spoken text, voice, prosody and edge-tts version. An unchanged segment
   is reused; `--scene N --force` regenerates one scene.
3. **Convert:** the project FFmpeg converts each segment to **48 kHz, mono, PCM 16-bit WAV** and trims leading and
   trailing silence to 0.06 s.
4. **Merge** in storyboard order: 0.25 s lead-in, 0.38 s between scenes, 0.6 s tail (config). The merge copies
   exact samples, with no resampling.

Outputs:
- `assets/voice-ai.wav` (the voice file the pipeline uses);
- `assets/voice-ai/scenes/scene-NN.wav`;
- `manifest.json`: scene, start/end offset, language, voice ID, files, durations, cache key, and the SHA-256 of
  the final file;
- `words.json`: word timings for subtitles.

Behaviour:
- **Network errors:** retried 4 times with backoff. Without edge-tts or FFmpeg, it stops with install steps.
- **Never overwrites a changed take:** the previous `voice-ai.wav` moves to `assets/voice-ai/versions/`.
- **Git:** the audio is git-ignored (`*.wav`, `content/**/assets/`). It's reproducible from `voice-script.txt`.

## Timing: the generated audio is the source of truth

1. **Word timings:** edge-tts word boundaries, corrected per segment by the speech onset FFmpeg measures in the
   decoded audio. MP3 decoding adds about 50–100 ms of delay.
2. **Subtitles:**
   ```powershell
   node tools/subtitles.mjs build <run>/assets/voice-ai/manifest.json --words <run>/assets/voice-ai/words.json --out-dir <run>/subtitles
   ```
   The text comes from the voice script; English and Tamil are both supported, with Unicode-aware matching.
3. **Subtitle check:** `subtitles.mjs check` covers mobile readability plus an **independent** comparison with the
   speech onsets that FFmpeg's silence detection finds in the voice file. That's the existing silence check,
   unchanged.
4. **Scene re-timing:**
   ```powershell
   node tools/retime.mjs <run>/storyboard.json --voice-manifest <run>/assets/voice-ai/manifest.json --write
   ```
   Each scene runs from its audio start to the next scene's start. Speech is never sped up or cut.
5. **Optional cross-check:** `subtitles.mjs transcribe` (whisper, English only) then
   `subtitles.mjs compare words.json whisper.json`.
6. **Choosing the voice:** `node tools/assets.mjs voice <run> ai` or `… voice <run> recorded --file <path>`.
   Both stay available.

## Audio QA

| Check | Tool |
|---|---|
| Format, unchanged since build, duration, every segment present, audible level, no clipping (true peak < −0.1 dB), no pause > 1.2 s, word timings present, English pace 1.8–3.6 words/s | `ai_voice.py check` |
| Voice file matches its manifest (stale audio is caught) | `assets.mjs check` |
| Loudness after the renderer's two-pass normalisation (target −14 LUFS), audio present, silence | `probe-video.mjs` |
| Original voice file unchanged by rendering | render report + `check-package.mjs` |

**Run-001 result:**
- 35.96 s of narration at 2.28 words/s;
- voice check PASS;
- subtitles 100% matched, within 0.034 s of the measured onsets;
- preview at −14.7 LUFS.

## Limitations

- **edge-tts is not an official Microsoft API:**
  - script text is sent to Microsoft's service;
  - availability can change;
  - commercial-use terms for the audio are unclear.

  You decide before publishing. Consider disclosing that the voice is AI-generated.
- **Tamil:**
  - pronunciation can't be verified automatically (whisper base.en is English-only), so you listen;
  - Tamil text must be approved by you, because claims-guard can't read Tamil.
- **Text emphasis:** SSML styles and emphasis aren't available through this free endpoint. Only rate, pitch and
  volume can be adjusted.
