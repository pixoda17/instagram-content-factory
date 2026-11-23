# AI voice (Edge TTS)

Skill: `.claude/skills/creamstack-ai-voice/SKILL.md` (full procedure). Tool: `tools/ai_voice.py`, run with the project
venv `.tools/pyenv` (edge-tts 7.3.1; see `tools/voice/requirements.txt`). Settings: `config/voice.json`.

- Voices: EN → `en-IN-PrabhatNeural`, TA → `ta-IN-ValluvarNeural` (male, Microsoft neural). Language labels in
  `content/<run>/voice-script.txt` pick the voice. No cloning, no paid service, ₹0.
- Output per Reel:
  - `assets/voice-ai.wav` (48 kHz, mono, PCM 16-bit);
  - `assets/voice-ai/segments|scenes/` (intermediate files);
  - `manifest.json` (scene, language, voice, files, durations, offsets);
  - `words.json` (word timings used for subtitles).
- Per-Reel choice: `node tools/assets.mjs voice <run> ai` or `… voice <run> recorded --file <path>`. Both stay
  available, and switching never deletes a file.
- Timing source: the generated audio.
  - Subtitles come from the word timings, checked against the speech onsets FFmpeg measures.
  - Scenes are re-timed with `retime.mjs --voice-manifest`.
  - Speech is never sped up.

## Caveats (owner to decide before publishing)

- edge-tts is free but **not an official Microsoft API**:
  - the script text is sent to Microsoft's online service;
  - the service can change or stop;
  - commercial-use terms for the audio are unclear.
- The voice is AI-generated, so consider disclosing that where Instagram asks.
- Tamil pronunciation can't be checked automatically (whisper base.en is English-only). Listen to
  `assets/voice-ai/scenes/*.wav`. Tamil text must be approved by the owner; claims-guard can't read Tamil.
