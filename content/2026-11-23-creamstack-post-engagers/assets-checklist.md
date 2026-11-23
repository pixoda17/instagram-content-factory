# Asset checklist: content/2026-11-23-creamstack-post-engagers

**Not ready for the final render.** Scenes needing a recording or a fix: 1, 2, 3, 4, 5, 6, 7. Voice: missing.

| Scene | Time | On-screen text | What to record | Status | File | Notes |
|---|---|---|---|---|---|---|
| 1 | 0.0–4.0 s | Your competitor's comments are your lead list | Scroll the LinkedIn feed and stop on a busy post, then scroll into its comments. Use your own or a demo post; names and photos will be blurred. | ⬜ missing |  | no recording supplied for scene 1<br>Recommended: layout fill, focus on the comment section. Real names/photos visible: set real_people_visible "yes" and add blur areas, or use a demo post. |
| 2 | 4.0–7.0 s | Step 1: find a busy post in your niche | Type a niche keyword in LinkedIn search and hover a post with many comments. | ⬜ missing |  | no recording supplied for scene 2<br>Recommended: layout framed (whole search results page), browser zoom 125-150%. |
| 3 | 7.0–10.5 s | Step 2: paste the post URL into Creamstack | Copy the post link, paste it into Creamstack's post-URL / Past Engagers input and start the enrichment. | ⬜ missing |  | no recording supplied for scene 3<br>Recommended: layout fill, focus on the Creamstack post-URL input and the Run/Enrich button so the text is readable. |
| 4 | 10.5–14.0 s | Name · role · company | Let the results table fill in (demo or test prospects). Keep the name, designation and company columns visible. | ⬜ missing |  | no recording supplied for scene 4<br>Recommended: layout framed with focus on the name/designation/company columns (camera zoom_in). Use demo prospects or blur names, emails and phone numbers. |
| 5 | 14.0–18.0 s | Step 3: keep the decision-makers | Tick 3–5 rows whose role is Founder / Head of Sales. | ⬜ missing |  | no recording supplied for scene 5<br>Recommended: layout fill, focus on the selected rows and the designation column. Demo data or blur names. |
| 6 | 18.0–22.0 s | Step 4: open with the post, not a pitch | Open the first message step for a selected prospect and trigger the AI writing assistant. | ⬜ missing |  | no recording supplied for scene 6<br>Recommended: layout fill, focus on the message composer and the AI suggestion. Blur the prospect name if real. |
| 7 | 22.0–26.0 s | AI drafts it. You make it yours. | Edit a few words of the AI suggestion by hand. | ⬜ missing |  | no recording supplied for scene 7<br>Recommended: layout fill, focus on the composer while you edit the AI line. |
| 8 | 26.0–29.5 s | Save this for your next prospecting day | Nothing to record: built from on-screen text (logo and colours from the brand kit once supplied). | ✅ |  |  |

| Voice recording | ⬜ missing | no voice recording supplied |
|---|---|---|
| Brand kit | ⬜ missing | no brand kit yet (logo, colours, font) |

Times are the current storyboard; they are re-fitted to your voice (`tools/retime.mjs`) before the final render.
Link each recording in `assets.json` (file, in/out seconds, layout, focus area, blur areas, privacy), then run
`node tools/assets.mjs check content/2026-11-23-creamstack-post-engagers --write`.
