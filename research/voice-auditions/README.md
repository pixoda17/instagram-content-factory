# Voice auditions (2026-11-23): for comparison only, not final content

- **Same script for every voice:**
  - EN: hook #11 + approved run-001 lines.
  - TA: a **draft** Tamil translation, for audition only; it needs your approval before any use.
- **Format:** 48 kHz mono WAV, exactly as in production. The files sit in this folder; they're git-ignored, so
  regenerate them with the command at the end.
- **Defaults are unchanged** (`config/voice.json`): EN `en-IN-PrabhatNeural`, TA `ta-IN-ValluvarNeural`.

## What the free Edge voice list offers (checked live)

| Need | Available |
|---|---|
| Indian English, male | **only `en-IN-PrabhatNeural`** (current). The other Indian English voices are female (`en-IN-NeerjaNeural`, `en-IN-NeerjaExpressiveNeural`) |
| Other English male (non-Indian accent) | `en-US-AndrewMultilingualNeural`, `en-US-BrianMultilingualNeural`, `en-AU-WilliamMultilingualNeural` |
| Tamil, male | `ta-IN-ValluvarNeural` (current, India), `ta-LK-KumarNeural` (Sri Lanka), `ta-MY-SuryaNeural` (Malaysia), `ta-SG-AnbuNeural` (Singapore) |

## Results

**Measured:**
- **Duration and pace:** from the audio file.
- **Loudness and peak:** EBU R128. The renderer later normalises everything to about −14 LUFS, so raw level
  differences don't matter in the final video.
- **Pauses:** silences of 0.25 s or more.
- **English pronunciation:** whisper.cpp transcription of each file.

| File | Voice | Duration | Pace | Loudness / peak | Pauses | What whisper heard (EN) |
|---|---|---|---|---|---|---|
| `en-1-prabhat-current.wav` | en-IN-PrabhatNeural | 11.42 s | 1.93 w/s | −16.5 LUFS / −2.3 dB | 4 | All words correct; "Creamstack" → "cream stack" ✅ |
| `en-2-prabhat-slower.wav` | en-IN-PrabhatNeural, rate −6% | 12.14 s | 1.81 w/s | −16.4 / −2.1 | 4 | All words correct ✅ |
| `en-3-andrew-multilingual.wav` | en-US-AndrewMultilingualNeural | 9.00 s | 2.44 w/s | −21.4 / −4.5 | 4 | ⚠️ heard **"are in search"**: the negation "aren't" was not recognised, which reverses the hook's meaning |
| `en-4-brian-multilingual.wav` | en-US-BrianMultilingualNeural | 9.14 s | 2.41 w/s | −20.3 / −3.9 | 4 | ⚠️ brand heard as **"CremeStack"** |
| `en-5-william-multilingual.wav` | en-AU-WilliamMultilingualNeural | 8.40 s | 2.62 w/s | −20.7 / −4.2 | 4 | ⚠️ brand heard as **"Creme Stack"** |
| `ta-1-valluvar-current.wav` | ta-IN-ValluvarNeural | 8.93 s | – | −21.7 / −4.6 | 2 | (Tamil: listen) |
| `ta-2-valluvar-brand-tamil.wav` | ta-IN-ValluvarNeural + Tamil-script spoken forms for Creamstack / LinkedIn | 9.58 s | – | −22.5 / −4.5 | 2 | (Tamil: listen; compare brand pronunciation with ta-1) |
| `ta-3-kumar-sri-lanka.wav` | ta-LK-KumarNeural | 9.38 s | – | −21.7 / −4.6 | 2 | (listen: Sri Lankan Tamil accent) |
| `ta-4-surya-malaysia.wav` | ta-MY-SuryaNeural | 9.38 s | – | −21.7 / −4.6 | 2 | (listen: Malaysian Tamil accent) |
| `ta-5-anbu-singapore.wav` | ta-SG-AnbuNeural | 8.50 s | – | −21.7 / −4.3 | 2 | (listen: Singapore Tamil accent) |

## Observations

These are `ai_interpretation`, from the measurements only. Rhythm, emphasis and naturalness need your ears.

- **English:**
  - Prabhat is the only Indian English male voice, and the only one whose transcription was fully correct.
  - It speaks more slowly (about 1.9 words/s here), which suits clear B2B narration. It makes a Reel about 20%
    longer than the US/AU voices would.
  - The −6% variant is slower still. I'd keep the default rate.
- **Andrew:** the lost negation is a real risk for this hook, whose contrast depends on "aren't".
- **Brian and William:** "Creme" for Creamstack would need a spoken-form fix (`"Creamstack": "Cream stack"`) if you
  chose either.
- **Tamil:**
  - Valluvar (India) matches an Indian Tamil audience. The LK/MY/SG voices carry regional accents.
  - `ta-2` shows the pronunciation handling: Creamstack and LinkedIn are spoken from Tamil-script forms, while the
    subtitles keep "Creamstack". Choose ta-1 or ta-2 by ear.

## Pronunciation handling

- `config/voice.json → pronunciation.EN/TA` maps a written term to a spoken form. It changes the audio only;
  subtitles always show the approved text.
- **English:** no entry is needed for Prabhat ("Creamstack" is clear).
- **Tamil:** if you prefer ta-2, I'll add `"TA": {"Creamstack": "க்ரீம்ஸ்டாக்", "LinkedIn": "லிங்க்ட்இன்"}`. It isn't added yet,
  pending your choice.

Regenerate the audition files:
```powershell
.tools/pyenv/Scripts/python.exe tools/voice_audition.py research/voice-auditions/audition-spec.json research/voice-auditions
```
