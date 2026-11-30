# Plan: automatic Instagram publisher (90 Reels, 3 a day): FOR OWNER APPROVAL

**Status: plan only.** Nothing is implemented. The approval policy is unchanged, live publishing is off, no Meta app exists, and nothing has been uploaded.

**Sources checked 2026-11-27:**
- Meta's Instagram Platform docs: [Content Publishing](https://developers.facebook.com/documentation/instagram-platform/content-publishing), [IG User Media](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media) and [Overview](https://developers.facebook.com/documentation/instagram-platform/overview). The pages show API **v27.0** and carry no page date.
- The project architecture: `docs/BLUEPRINT.md`, `docs/INSTAGRAM-INTEGRATION.md`, `config/*`, `tools/*` and `.claude/settings.json`.

## 0. What exists today

| Area | State |
|---|---|
| Content factory | Skills, then scripts, storyboards, the 2D motion engine (`tools/motion`), captions, QA, claims, audit and `check-package`, which gives APPROVED or READY_FOR_APPROVAL. This is all preserved; the publisher only *reads* its outputs. |
| Publishing design | `BLUEPRINT.md` plans a Meta API adapter that is "designed but **disabled**", plus `publish-mock.mjs`. **Neither has been built.** |
| Config | `publishing.mode: manual` and `live_enabled: false`. `providers.tts: edge-tts`, which is out of date because the campaign uses ElevenLabs Dan. |
| Safeguards already in place | Claude is denied reading `.env*` and running `tools/publish-live.mjs`, and `.env` is git-ignored. |
| Instagram account | creamstack.io: Business account, 0 posts, connected to the Instagram Actions MCP. That MCP **can't** be used by an unattended script. |
| Final Reels | **0 of 90.** The voice is blocked: the ElevenLabs free plan has no commercial licence. |

## 1. Meta developer setup and permissions

**Recommended path: Instagram API with Facebook Login for Business.** Meta says resumable upload (`upload_type=resumable`, sending bytes to `rupload.facebook.com`) is "Only for apps that have implemented Facebook Login for Business". Resumable upload is what lets the publisher upload the **local MP4 directly**, with **no paid video hosting**. The Instagram Login path would need a public `video_url`, which means hosting.

**What the owner does (Claude can't create accounts or apps):**
1. **Facebook Page.** Create one, or use an existing one, and **link creamstack.io** to it. This path requires a Page. You need admin-equivalent rights on the Page (the MANAGE or CREATE_CONTENT task).
2. **Meta developer account.** Register with your own Facebook account.
3. **App.** Create a Business-type app and add "Facebook Login for Business" and the Instagram product.
4. **Permissions:**
   - publishing: `instagram_basic`, `instagram_content_publish`, `pages_read_engagement`;
   - insights: `instagram_manage_insights`;
   - only if your user has a Business Manager role on the Page: also `ads_management` or `ads_read`.
5. **Access level: Standard Access.** Meta describes it as "intended for apps that will only be used by people who have roles on them". You own both the app and the account, so **no App Review or Business Verification** should be needed. Advanced Access is only for accounts you don't manage.
6. **Token.** Generate a long-lived **Page access token**, or a system-user token if you use a Business portfolio.
   - Put it in `.env` yourself as `IG_ACCESS_TOKEN=…` and `IG_USER_ID=29465501486406576`.
   - Claude never reads `.env` and never sees the token.
   - Long-lived user tokens expire, so the plan includes an expiry check and an alert.

**Limits from Meta's docs:**
- **Rate:** 100 API-published posts per rolling 24 h, checked with `GET /<IG_ID>/content_publishing_limit`. One section of the page says 50 instead. Either way, 3 a day is far below it.
- **Containers:** 400 per 24 h, and each expires after 24 h.
- **Reel spec:** MP4 with the moov atom at the front, H.264/HEVC, 23–60 fps, AAC ≤ 48 kHz, 3 s–15 min, ≤ 300 MB, 9:16 recommended. Our renders are 1080×1920, 30 fps, H.264 + AAC with faststart (moov at the front), about 30–45 s and roughly 10–40 MB, so they comply.

**Still to verify during implementation:** the media-insights metric names for Reels (views, reach, saves, shares, average watch time). They aren't on the pages read so far.

## 2. Files and architecture changes

**Architecture change, needs your approval.** The project gains a **local scheduled process**, the publisher, that runs without Claude. `docs/BLUEPRINT.md` must record this. The publisher is plain Node, has no AI in it, and makes no decisions beyond fixed rules.

### New files

| File | Purpose |
|---|---|
| `config/campaign-2026-12.json` (+ schema) | Campaign ID; calendar file; timezone `Asia/Kolkata`; slots `09:00`, `13:30`, `19:30`; `max_per_day: 3`; `start_date`; `dry_run: true` (default); API version; slot window (e.g. ±20 min) |
| `tools/publish/eligibility.mjs` | Picks the **next three eligible Reels** in calendar order (below) |
| `tools/publish/meta-client.mjs` | The only code that talks to Meta. Reads the token from the environment, never logs it, retries with backoff, times out every call |
| `tools/publish/publisher.mjs` | `run-slot` (publish the next due Reel), `status`, `verify`, `dry-run` |
| `tools/publish/ledger.mjs` | Append-only, hash-chained **publish ledger**, `content/campaign-2026-12/publish-ledger.jsonl` |
| `tools/publish/insights.mjs` | Collects metrics per published Reel into `content/campaign-2026-12/metrics.jsonl`. Missing values are `null` with status `unavailable`, never 0 |
| `tools/publish/mock-graph.mjs` | Local **fake Graph API** server for tests (no network) |
| `tests/publish.test.mjs` | Tests for eligibility, the ledger, duplicate prevention, the kill switch, retries and a full mock publish |
| `docs/PUBLISHER-RUNBOOK.md` | Setup, Task Scheduler entries, kill switch, recovery, token renewal |
| `content/campaign-2026-12/KILL` (created only when needed) | **Kill switch**: if this file exists, the publisher does nothing |

### Changes to existing files

| File | Change |
|---|---|
| `config/factory.config.json` (+ schema) | Allow `publishing.mode: "scheduled"`. Keep `live_enabled: false` until you switch it. Set `providers.tts: "elevenlabs"` |
| `config/voice.json` (+ schema) | An ElevenLabs Dan profile (`XA3P1cj7XJexe6Zq0ATX`, `eleven_v4`) with `commercial_licence_required: true` |
| Voice records (`assets/voice-elevenlabs*.json`) | A required `plan_tier` field, captured from ElevenLabs at generation time, plus a `commercial_licence: true` flag. The flag is set only from a paid tier together with your written confirmation of the plan's terms |
| `tools/check-package.mjs` | Add a **commercial-licence check** and a **Dan-only check**. Both become part of `ready` |
| `.claude/settings.json` | Also **deny** `node tools/publish/publisher.mjs run-slot`, `--live` and the `verify` write mode, so Claude can never publish. Allow `dry-run` and `status` |
| `docs/BLUEPRINT.md`, `docs/INSTAGRAM-INTEGRATION.md`, `docs/CHANGELOG.md` | Record the design |
| **Not changed** | `shared/rules/approval-policy.md` and `.claude/CLAUDE.md`, as you asked. See open decision D1 |

### Eligibility rules (all must pass, or the Reel is skipped and logged)

1. `check-package` passes: a final render (not a preview) with an unchanged file hash.
2. The QA verdict is `pass` or `pass_with_warnings`, with no fail and nothing `not_checked`.
3. Claims-guard has passed for both the script and the caption, and the content audit is not `block`.
4. The voice is ElevenLabs **Dan** with `commercial_licence: true` and a paid `plan_tier`, and the voice file's hash matches its record.
5. The captions come from that exact voice file, a cover exists, and a caption variant is chosen.
6. The Reel is not already in the ledger as published.
7. It is the Reel's calendar date or later, and it is next in the slot order (A, B, C).

### Publishing a slot

1. If the kill switch file exists or `live_enabled` is false, stop.
2. Check the slot window, and that fewer than 3 posts have gone out today (read from the ledger).
3. Pick the next eligible Reel.
4. Write a ledger entry with an **idempotency key** made from the campaign, the Reel and the file hash.
5. Create a REELS container with resumable upload, upload the bytes, and poll `status_code` once a minute for at most 5 minutes until it reads FINISHED.
6. Check `content_publishing_limit`, then call `media_publish`.
7. **Verify:** read the new media's `permalink` and `timestamp` back from Instagram. Only then record it as `published`.
8. Collect insights later, at +24 h, +72 h and +7 d.

### Duplicate prevention and retries

- One idempotency key per Reel. Once the ledger shows `published`, that Reel is never sent again.
- **Before any retry,** the publisher re-reads the ledger and Instagram:
  - it checks the existing container's status, and if it reads PUBLISHED it records the post instead of publishing again;
  - it lists recent media and matches the caption's first line and the time window.
- It retries only on errors that mean the post can't have gone out: network errors before publish, ERROR or EXPIRED containers, or rate-limit responses.
- If `media_publish` times out, it **never** re-publishes blindly. It verifies first.
- After 2 failed attempts it marks the Reel `failed_needs_owner` and moves on. It never catches up later with extra posts.

## 3. Implementation steps and estimate

| # | Step | Who | Estimate |
|---|---|---|---|
| 1 | Decide the open questions below (D1–D4) | Owner | — |
| 2 | Config and schemas (campaign, voice, factory mode) and tests | Claude | ~1 h |
| 3 | Licence and Dan checks in `check-package`, plus tests | Claude | ~1 h |
| 4 | `eligibility.mjs` and tests | Claude | ~1 h |
| 5 | `ledger.mjs` (hash chain, idempotency) and tests | Claude | ~1 h |
| 6 | `mock-graph.mjs` and `meta-client.mjs` (errors, timeouts, redaction) | Claude | ~2 h |
| 7 | `publisher.mjs` (dry-run, run-slot, verify, kill switch) and a full mock test | Claude | ~2 h |
| 8 | `insights.mjs` (after verifying metric names in Meta's docs) and tests | Claude | ~1 h |
| 9 | Settings deny rules, runbook, BLUEPRINT and CHANGELOG, full `npm test` | Claude | ~1 h |
| 10 | Meta setup (Page link, developer account, app, token in `.env`) | Owner | ~1 h |
| 11 | Read-only live check: the token works, `content_publishing_limit` and account info. **Nothing is uploaded** | Owner runs it | 10 min |
| 12 | Upgrade ElevenLabs, then produce the first finished Reels, keeping 3+ days ahead | Owner, then Claude | ongoing |
| 13 | First live publish with the owner watching. Then create the Task Scheduler entries | Owner | 30 min |

**Claude's implementation work:** about 10 hours, over one or two sessions. **Start:** only after you approve this plan.

## 4. Security risks and safeguards

| Risk | Safeguard |
|---|---|
| Token leak | The token lives only in `.env` (git-ignored, and Claude is denied reading it). It's read only by `meta-client.mjs`, redacted from every log and error, and never placed in URLs we log. Least-privilege permissions. |
| Token expiry stops publishing silently | Check the expiry before each slot. Warn 7 days ahead in the ledger and a status file. Never retry a 401 in a loop. |
| Claude publishes by mistake | `.claude/settings.json` denies `run-slot` and live mode, the default is `dry_run: true`, and `live_enabled` is false. Only your scheduler runs live. |
| Unfinished or failed-QA video goes out | Eligibility rules 1–5, checked again at publish time against file hashes. |
| Free-plan voice goes out | Licence check rule 4: a paid `plan_tier` plus the commercial flag, or the Reel is skipped. |
| Unsupported claim goes out | Claims-guard is required for both the script and the caption. Facts marked `needs_evidence` are blocked by existing rules. |
| Duplicate posts | Idempotency key, ledger and verify-before-retry. No blind retry after a publish timeout. |
| Runaway posting (bug or clock skew) | A hard cap of 3 per day from the ledger, slot windows, no catch-up bursts, and the Meta rate check. |
| A bad batch needs stopping | **Kill switch:** create `content/campaign-2026-12/KILL`, or set `live_enabled: false`. The runbook also covers deleting a post by hand in the Instagram app. |
| Tampered queue or ledger | The ledger is hash-chained, as production history is. The file hashes of each Reel must match their QA and approval records. |
| PC asleep or offline at a slot | That slot is skipped and logged, and the next slot continues in order. Nothing is published late in bulk. |
| Meta platform rules | Only the official API, the account you own, and standard rate limits. No scraping and no unofficial automation. |
| Approval rule conflict | See D1. Without your decision, the publisher must stay off. |

## 5. Testing without publishing

1. **Unit tests** cover eligibility, the ledger, the hash chain, the duplicate guard, the kill switch, the cap and slot windows.
2. **A fake Meta API** (`mock-graph.mjs`) runs end-to-end on localhost and simulates:
   - success;
   - ERROR or EXPIRED containers;
   - a timeout on `media_publish`, to prove there is no double post;
   - 401 and 429 errors.
3. **Dry-run against real files** prints the next three eligible Reels, their slot times and the exact calls it *would* make. No network.
4. **Read-only live check** confirms the token, the account ID and the publishing quota. It makes no upload or container. You run it after the Meta setup.
5. **Optional container-only check:** create a REELS container, upload one finished Reel, wait for FINISHED, and **never publish**. The container expires after 24 h. Note that this *uploads the video to Meta* without making it visible, so it needs your separate approval.
6. **There is no sandbox or private test post in Instagram's API.** "Trial reels" are still shown publicly to non-followers. So the first real publish is the first campaign Reel itself, with you present.

## Open decisions for the owner

- **D1. Approval policy.** `approval-policy.md` and `CLAUDE.md` say publishing needs approval for each post. You asked not to change them. The publisher can be built and tested under the current policy, but **switching on live automatic publishing contradicts it**. Before go-live you'll need to decide whether to amend the policy for this campaign (for example, a signed campaign-approval record), or keep the daily approval you accepted earlier. Claude won't amend it without your instruction.
- **D2. Login path.** Facebook Login (recommended: no hosting cost, but needs a Facebook Page) or Instagram Login (needs paid or free public video hosting).
- **D3. Content review.** With one campaign approval you won't watch each Reel before it posts. The automatic gates replace your review. Do you want a lighter check instead, such as reviewing each 3-day batch before it enters the queue?
- **D4. Runner.** Windows Task Scheduler on this PC, which must be on at 09:00, 13:30 and 19:30 IST, or another always-on machine you control.
