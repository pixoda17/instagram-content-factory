# Scheduled publisher runbook (10-day campaign: campaign-2026-11-27)

The publisher (`tools/publish/`) posts finished campaign Reels to Instagram through Meta's official API: **Instagram API with Unified Login**. Unified Login is built on Facebook Login for Business and uses `graph.facebook.com`, plus resumable upload of the local MP4 to `rupload.facebook.com`. **You** run it with your own Meta token. **Claude never runs live or login commands**: `.claude/settings.json` denies them.

The active campaign is `config/campaign-2026-11-27.json` (27 Nov to 6 Dec 2026, 30 Reels). The 30-day config `config/campaign-2026-12.json` is kept for reference.

Plan and decisions: `docs/plans/2026-11-27-auto-publisher-plan.md`.

## Current state

**Built and tested** against a local fake Meta API (`tests/publish.test.mjs`). **Not live.**

Live publishing needs **all** of these:

| Switch | Where | Now |
|---|---|---|
| `publishing.mode: "scheduled"` and `live_enabled: true` | `config/factory.config.json` | manual / false |
| `dry_run: false` | `config/campaign-2026-11-27.json` | true |
| No kill switch file | `content/campaign-2026-11-27/KILL` | absent |
| `IG_ACCESS_TOKEN`, `IG_USER_ID` | `.env` (written by `meta-auth.mjs`; Claude can't read it) | not set |
| At least one eligible Reel | `publisher.mjs status` | 0 of 30 |

`require_owner_approval: true` (the default) means only packages whose `approval.md` is valid can be published. This matches the current approval policy. Setting it to `false` is a policy decision for you (decision D1 in the plan).

## Commands

```powershell
node tools/publish/publisher.mjs status                       # offline: every slot, eligible or not and why
node tools/publish/publisher.mjs dry-run --at 2026-12-01T03:31:00Z   # offline: what the slot would publish
node tools/publish/publisher.mjs report                       # offline: today's slots, including failed slots and halts
node --env-file=.env tools/publish/publisher.mjs check-token  # read-only: assigned accounts, IG_USER_ID match, quota
node --env-file=.env tools/publish/publisher.mjs run-slot     # LIVE: publish the Reel due now
node --env-file=.env tools/publish/publisher.mjs verify       # resolve unconfirmed publishes (never publishes)
node --env-file=.env tools/publish/publisher.mjs insights     # read-only: metrics at +24 h / +72 h / +7 d
```

## What a Reel must pass to be published

The publisher checks all of these at publish time:
1. `check-package` passes: final render, matching file hashes, synced captions, caption package, claims (script and caption), content audit, and QA with nothing failing or not checked.
2. Owner approval, while `require_owner_approval` is true.
3. **Commercial voice**: an ElevenLabs **Dan** record (`assets/voice-elevenlabs*.json`) with a paid `plan_tier`, `commercial_licence: true` and a matching file hash. Free-plan or TEST takes never pass.
4. Not already published, not unconfirmed, and under the attempt limit.

## One slot, step by step

1. Check the switches, the slot window (±20 min of 09:00, 13:30 or 19:30 IST) and the ledger hash chain.
2. Resolve any unconfirmed earlier publish first, and stop if one is still unclear.
3. Check the daily cap (3, which counts unconfirmed posts too), so no slot is ever posted twice.
4. Pick the next eligible Reel in calendar order: the backlog first, one per slot, never a burst.
5. Check the publishing quota, create a REELS container (resumable), upload the bytes and poll `status_code` (≤ 5×).
6. Call `media_publish`, then read the post back (`permalink`, `timestamp`). It's recorded as `published` only after that read-back.

**Records:**
- `content/campaign-2026-11-27/publish-ledger.jsonl`: append-only and hash-chained. Don't edit it; edits break the chain and stop publishing.
- `content/campaign-2026-11-27/metrics.jsonl`: insights. Missing metrics are `null` / `unavailable`, never 0. The metric names still have to be checked against Meta's media-insights reference (`metrics_verified: false`).

## Duplicate prevention and failures

- Each Reel has an idempotency key made from the campaign, the package and the video hash.
- **No response from `media_publish`:** the publisher does not publish again. It checks the container status and recent posts, and records what it finds. If it can't tell, the Reel is marked `publish_uncertain`, and nothing else posts until `verify` resolves it.
- **ERROR or EXPIRED container, quota reached, or a network error before publishing:** this is a safe retry at the next slot.
- **Two failed attempts:** the Reel becomes `failed_needs_owner` and the next one continues.
- **PC off or asleep at a slot:** the slot is skipped. Nothing is posted late in bulk.

## Emergency stop

- Create the file `content/campaign-2026-11-27/KILL` (any content). The next run refuses to publish.
- Or set `live_enabled: false`.
- To remove a post already published, delete it in the Instagram app. The API cannot delete it.

## Setup (owner, when the plan's decisions D1–D4 are made)

1. **Meta: Unified Login configuration.** Meta's docs say:
   - **A Business portfolio** must own the app.
   - **No Facebook Page** is needed for Unified Login.
   - **The asset to share** is the Instagram professional account **creamstack.io**. You can skip the ad account.
   - **Permissions:** only `instagram_basic` and `instagram_content_publish` (publishing) and `instagram_manage_insights` (insights). Not `pages_read_engagement`, not `ads_*`, not `business_management`.
   - **Token:** you choose its expiry when you create the configuration. Meta's default for these tokens is never-expiring.
   - **Access:** Standard Access is enough, because you have a role on the app and own the account. Meta doesn't support test users, so the real account is used.
2. **Redirect URL.** Meta requires an HTTPS redirect URL that your app controls. No fixed value is required. Enter the same URL in the App Dashboard's **Redirect URL** field and in `.env` as `META_REDIRECT_URI`, character for character. Choose one:
   - **A page on a domain you own**, for example under `https://creamstack.io/`. After you log in, the browser lands there with `?code=…&state=…` in the address bar. The page itself doesn't need to do anything. Copy that full address into `exchange --url`.
   - **This PC:** `http://localhost:<port>/<path>`, used with `listen`. Meta's Unified Login guide asks for HTTPS and doesn't confirm that a localhost address is accepted. Use this only if the App Dashboard accepts it.
3. **`.env`** (create it yourself in the project folder; Claude can't read it):
   ```
   META_APP_ID=<App ID from the App Dashboard>
   META_APP_SECRET=<App Secret: never share it>
   META_CONFIG_ID=<your existing Unified Login configuration ID>
   META_REDIRECT_URI=<exactly the Redirect URL saved in the App Dashboard>
   META_IG_USERNAME=creamstack.io
   ```
4. **Log in once** in PowerShell, in the project folder:
   ```powershell
   node --env-file=.env tools/publish/meta-auth.mjs login-url
   ```
   - Open the link it prints (valid for 15 minutes) and choose your Business portfolio and creamstack.io.
   - **Redirect URL on your domain:** copy the address the browser lands on, then run
     ```powershell
     node --env-file=.env tools/publish/meta-auth.mjs exchange --url "<that full address>"
     ```
   - **localhost Redirect URL:** run `node --env-file=.env tools/publish/meta-auth.mjs listen` *before* opening the link. It waits for the redirect and finishes by itself.
   - Either way, the helper:
     - checks the one-time `state`, which guards against forged redirects;
     - exchanges the code for the system-user token, server to server, using the App Secret;
     - reads `/me/assigned_instagram_accounts`;
     - writes `IG_ACCESS_TOKEN` and `IG_USER_ID` into `.env`.
   - It prints only the account ID and username, never the secret or the token.
   - Note: the old `IG_USER_ID=29465501486406576` came from the MCP integration and may not be the ID this API uses. Use the one the helper writes.
5. **Check:** `node --env-file=.env tools/publish/publisher.mjs check-token`. It's read-only and prints no secrets. It reports:
   - the token's type, validity and expiry, through `debug_token` with `META_APP_ID` and `META_APP_SECRET`;
   - whether `instagram_basic`, `instagram_content_publish` and `instagram_manage_insights` are granted;
   - the creamstack.io account ID, from `/me/assigned_instagram_accounts` for Unified Login, or from the Page's `instagram_business_account` for a Page token;
   - whether `IG_USER_ID` matches that ID;
   - the publishing quota.

   If `IG_USER_ID` is empty, it prints the ID to put there. It exits with code 2 if anything is wrong.
6. **Voice.** Upgrade ElevenLabs. Each final narration record must have `plan_tier` (paid) and `commercial_licence: true`. Set the flag only after you confirm the plan's commercial terms.
7. **First publish with you present.** Set the switches and run `run-slot` once inside a slot window. Check the post in the Instagram app.
8. **Windows Task Scheduler.** One task, `\CreamStack\CreamStack Publish Reel Slot`, registered by
   `tools/publish/register-scheduler.ps1` (modes: `Check`, `Register`, `Verify`, `Unregister`). Its three daily triggers
   are the campaign `slots` (09:00, 13:30, 19:30 IST) until `end_date`. It runs `tools/publish/run-slot-scheduled.cmd`
   headless (no console window to close mid-upload), which runs `publisher.mjs run-slot` once and appends to
   `content/campaign-2026-11-27/scheduler.log`. Settings: 30 min limit, overlapping runs ignored, no catch-up after a
   missed start, no restarts, runs on battery, wakes the PC; runs only while you are logged on. All publishing rules stay
   in the publisher. Stop everything: create `content/campaign-2026-11-27/KILL`; pause: `Disable-ScheduledTask`; remove:
   `register-scheduler.ps1 -Mode Unregister`. No `insights` task until `instagram_manage_insights` is granted.
9. **Token expiry.** If your configuration sets an expiry, renew the token (log in again) before it expires. A 401 stops publishing and is logged; it's never retried in a loop.
