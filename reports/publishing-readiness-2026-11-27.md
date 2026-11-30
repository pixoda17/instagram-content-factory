# Publishing readiness: 30-day, 3 Reels a day campaign (checked 2026-11-27)

**Nothing has been published, and publishing is not enabled.** `config/factory.config.json` has `publishing.mode: manual` and `live_enabled: false`. Nothing was changed.

## 1. Instagram integration (read-only checks)

| Check | Result |
|---|---|
| Connection | Connected: Instagram Actions MCP, account **creamstack.io** (id 29465501486406576), **Business** account |
| Publishing tools | Present: `post_ig_user_media` (creates a REELS container) and `post_ig_user_media_publish` (publishes it, waits for processing). **Not tested**: running them would create content on the account. |
| Video input | The container needs a **public `video_url`** or a `video_file` stored in the integration's own storage (`s3key`). Our videos are local files on D:, and there is no verified upload route yet. |
| Rate limit | Instagram applies an account-specific publishing limit over a rolling 24 h. Read it live before the first post. |
| Insights for posting times | `online_followers` returned **no data**. The account has 0 followers and 0 posts, so per the brief the plan uses **IST**. |
| Bio | Verified: matches the approved option C. |
| Automation plan | The integration's "Advanced (automation)" plan is **not connected**. It only covers likes, follows and DMs, which this campaign doesn't need. |

## 2. Videos that are actually ready to publish: **none**

| Reel | Status | Can it be published? |
|---|---|---|
| CFO undoes the yes | APPROVED (2026-11-26) | **No.** Dan narration on the ElevenLabs **free plan**: no commercial licence. Regenerate under a paid plan, then re-approve. |
| Day 1 A: no decision | Preview approved | **No.** Free-plan test voice, preview render, no caption package or final QA. |
| Shortlist before you arrive | Ready for approval | **No.** It uses 3D and the Ryan voice (campaign rule: 2D and Dan only). |
| V2 warmest leads | Ready for approval | **No.** Edge TTS voice (not Dan). |
| Week 1, other 20 | Scripts and storyboards approved, motion specs written | **No.** No narration and no render yet. |

## 3. The silent-render failure (exit code 4)

- **Cause:** the batch job was stopped from outside about 3 minutes into the first Reel (2026-11-26 17:33 IST), when the previous session ended. The renderer reported no error.
- **Effect:** one truncated file, `content/2026-12-01-know-the-company-not-the-person/motion/previews/motion-2026-11-26-12_00-35.mp4`. It has no MP4 index and can't be played; it is left in place. No other Reel started.
- **Fix:** re-run the batch in a session that stays open. Each Reel takes about 3–4 min, about 70 min for 20. No code change is needed.

## 4. Blockers and the setup each one needs

1. **Commercial voice (owner).** Upgrade ElevenLabs to a plan with commercial rights. The campaign needs about 50,000–60,000 characters (90 Reels × ~550–650, plus retakes). Under the project rules this is a budget change, and only the owner can approve and buy it.
2. **Video hosting for the Instagram API (owner decision).** Each Reel must be reachable at a public URL, or uploaded to the integration's storage, before publishing.
   - **Option a:** the integration's own file storage, if it supports uploads. Not verified yet.
   - **Option b:** a new hosting service, for example Cloudflare R2. That means a new external account or service, which needs owner approval and may cost money.
   - Until one is chosen, every Reel can be posted manually from the phone, as the CFO checklist does now.
3. **Per-post approval (project rule and Claude's own rules).** Publishing needs the owner's explicit approval in chat for each post. A standing "publish everything for 30 days" authorisation can't replace that, and an automated run with no one present can't publish. The workable version:
   - each day, Claude prepares that day's 3 finished Reels and posts a short approval message;
   - the owner replies naming the posts (for example "approve D3 A, B, C");
   - Claude publishes those posts at the planned times, confirms each one through the Instagram API, and records the URL, date and time.
4. **Production capacity.** Each finished Reel needs narration → captions → render → QA → caption package → claims check → audit → check-package, about 30–60 min of work and machine time. Three a day is possible, but only once the voice is unblocked. Today, 27 Nov, can't start with finished Reels. The calendar starts on 1 Dec.
5. **Analytics.** Views, reach, saves, shares and watch time can be read per post through the integration's media-insights tools once posts exist. Missing metrics stay "unavailable", never 0.

## 5. Proposed posting times (IST, no audience data yet)

Until Insights has data: around **09:00, 13:30 and 19:30 IST**. These are spaced through the day as requested. They are a neutral starting point, not a prediction, and are reviewed once the account has two weeks of data.

## 6. What's needed from the owner

- ~~Accept the per-post approval workflow.~~ **Accepted 2026-11-27 ("Yes, daily approval").**
- Upgrade ElevenLabs (paid plan with commercial rights) and say "ElevenLabs upgrade completed. Verify my account."
- Choose a hosting route (integration storage if it works, or approve a specific service).
- Approve changing `publishing.live_enabled` to `true` only when the above is in place.
