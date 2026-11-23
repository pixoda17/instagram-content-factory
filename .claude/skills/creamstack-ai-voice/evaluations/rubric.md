# creamstack-ai-voice evaluation rubric

An output passes when:
1. It validates against `output.schema.json` (voice matches language; `speed_changed` is false).
2. `tools/ai_voice.py check` passes or warns only.
3. Subtitles built from `words.json` pass `tools/subtitles.mjs check` including the independent onset check.
4. English segments are transcribed by whisper as the approved words (pronunciation spot-check). Tamil: owner listening review.

Shared rules: budget, claims and approval policies.
