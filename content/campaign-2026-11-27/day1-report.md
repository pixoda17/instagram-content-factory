# Day 1 report: 27 Nov 2026 (campaign-2026-11-27)

Status: **PRODUCTION + QA COMPLETE · APPROVED · NOT PUBLISHED** (no Reel was uploaded; Instagram shows 0 posts)

## Reels

| Slot | Package | Length | Loudness / true peak | Package check | Cover |
|---|---|---|---|---|---|
| A 09:00 | 2026-12-01-no-decision-is-the-rival | 31.37 s | -14.4 LUFS / -1.3 dBFS | APPROVED | 3.99 s, "Your biggest competitor: NO DECISION" |
| B 13:30 | 2026-12-01-three-questions-who-signs | 30.30 s | -14.7 LUFS / -1.4 dBFS | APPROVED | 3.82 s, "3 questions to find who signs" |
| C 19:30 | 2026-12-01-know-the-company-not-the-person | 29.97 s | -14.5 LUFS / -1.3 dBFS | APPROVED | 3.71 s, "Right company. Wrong person?" |

All three: 1080×1920, 30 fps, H.264 + AAC 48 kHz, ~20 Mbps (under Instagram's 25 Mbps / 300 MB limits), full decode
with 0 errors, captions voice-synced (max offset 0.000 s), motion QA PASS (brand colours, fonts, logo scaling), video QA
pass_with_warnings, content audit pass, caption + script claims pass, commercial voice PASS (ElevenLabs Dan, eleven_v4).
Caption variant C + 8 hashtags per Reel (all under 2,200 characters). Contact sheets: `content/<run>/output/qa/contact-sheet.png`.

Approval: recorded in each `approval.md` from the owner's chat instruction "Publish all three Day 1 Reels to the
connected Instagram account" (given in advance, conditional on QA passing; hashes of video, cover and caption C).

## Warnings
- C is 29.97 s, 0.03 s under the 30 s target (Instagram accepts it).
- A: VML statistics are "as reported" (secondary coverage); the source line is on screen and in the caption.
- B and C: breathing pauses added at beat boundaries to reach 30 s (original ElevenLabs takes kept).
- C: one caption cue reads at 22.4 chars/s; product UI is labelled Illustrative.
- AI-generated voice: turn on Instagram's AI label when posting. ElevenLabs commercial-licence basis: owner to confirm (Starter plan).
- Alt text and first comment are not sent by the publisher (Graph API Reels container); add them in the app if wanted.
- Insights: the token lacks `instagram_manage_insights`; metrics collection will report "unavailable" until it is added.

## Why nothing was published (exact reasons)
1. **Connected Instagram MCP:** its Reel tool needs a public `video_url` (or a file already in the MCP's storage). The
   Reels are local files and the MCP has no upload tool, so it cannot publish them.
2. **Project publisher** (`tools/publish/publisher.mjs`, resumable upload of the local file): `run-slot` is denied to
   Claude in `.claude/settings.json` by design. Claude does not change its own permissions; the owner runs it.
3. **Live switches are off:** `factory.config.json` publishing.mode "manual", live_enabled false; campaign dry_run true.
4. **Time:** the 09:00 and 13:30 windows had passed when QA finished (about 15:20 IST). Only the 19:30 window (19:10–19:50) is left today.

## Publisher fixes made today (tests added, 17/17 publisher tests pass)
- Cover applied: the container now sends `thumb_offset` from `output/reel-cover.json` (it was 0 = first frame).
- No catch-up bursts: a second `run-slot` in a window where a Reel was already published (or may have been) now does
  nothing. Before, three runs in the 19:30 window could have posted three Reels.

## Tests
- `npm test`: 133/134 pass. The 1 failure is the legacy Edge-TTS live test (network; whisper heard "cremestack"); it
  passes when re-run alone. No campaign Reel uses Edge TTS.
- `check-skills` OK (23 skills); `check-memory` OK.

## Ledger
- No publish attempt was made, so `publish-ledger.jsonl` and `slot-report.jsonl` have no Day 1 entries. Duplicate check:
  the account has 0 media.
