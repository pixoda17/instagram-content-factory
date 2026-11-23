# Recording guide: "Your competitor's comments are your lead list"

The final Reel uses **only your real Creamstack and LinkedIn screen recordings and your own voice**. Nothing is
generated or mocked up. Any scene without a recording stops the final render, with a message naming that scene.
Live status: `assets-checklist.md`.

## What to record (7 clips + voice)

| Scene | Record this | Recommended framing | Privacy | Minimum length |
|---|---|---|---|---|
| 1 | Scroll the LinkedIn feed, stop on a busy post, scroll into its comments | **Fill**: zoomed into the comment section | Real names/photos: use a demo post or tell me so I can blur them | 6 s |
| 2 | Type a niche keyword in LinkedIn search, hover a post with many comments | **Framed**: whole page in a card | Blur names in results if real | 5 s |
| 3 | Copy the post link → paste into Creamstack's post-URL / Past Engagers input → start | **Fill**: zoomed onto the input field and button | Usually none | 6 s |
| 4 | Results table filling in (name, designation, company visible) | **Framed**, slow zoom onto the columns | Demo prospects, or I blur names, emails and phone numbers | 6 s |
| 5 | Tick 3–5 rows whose role is Founder / Head of Sales | **Fill**: zoomed onto the rows | Demo data or blur | 6 s |
| 6 | Open the first message step, trigger the AI writing assistant | **Fill**: zoomed onto the composer | Blur the prospect name if real | 6 s |
| 7 | Edit a few words of the AI suggestion by hand | **Fill**: zoomed onto the composer | Same as scene 6 | 6 s |
| 8 | Nothing to record | Built from the script's steps + call to action; logo/colours from the brand kit | – | – |

Minimum lengths are generous on purpose: the scenes are re-timed to your voice, so each clip should run 1–2 s
longer than its line.

## How to record

- **One continuous recording is fine.** Do the whole flow once, slowly, and tell me roughly where each scene
  starts, or I'll find the in/out points from the frames.
- **Resolution:** 1920×1080 or higher (2560×1440 is better), browser zoom 125–150%, 30 or 60 fps.
- **Tools:** Windows Snipping Tool screen recording, or Xbox Game Bar (Win + Alt + R).
- **Clean screen:** hide bookmarks, notifications and other tabs; close chat apps.
- **Pace:** move the mouse slowly, and pause about 1 second after every click and before scrolling on.
- **Save to:** `products/creamstack/videos/` (any file names). These files are never modified.

## Voice recording

- Read the six lines in `script.md` **exactly as written**. Subtitles use the approved wording, and the tool
  refuses a recording that matches less than 85% of it, so no unreviewed words get published.
- Use a quiet room and a phone voice memo about 15 cm from your mouth. Leave a short natural pause between lines.
- Save as `assets/voice.m4a` (or `.wav`) in this folder. The original file is kept byte-for-byte; only a
  processed copy goes into the video.

## After you supply the files

1. I link each clip in `assets.json`: file, in/out seconds, framing, focus area, blur areas, privacy.
2. `tools/assets.mjs check` must say **READY**. It reports exactly which scene needs what.
3. Transcribe the voice → voice-synced subtitles → re-time scenes to the voice → final render (`output/reel.mp4`).
   The existing `animatic.mp4` is never touched.
4. Video QA (measured and visual), content audit, then `check-package` → you review and approve. Nothing is published.
