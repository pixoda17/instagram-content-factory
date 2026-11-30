# Instagram integration

Design and limitations: [BLUEPRINT.md §9](BLUEPRINT.md#9-zero-budget-limitations-honest). Built in **Phase 6**.

## Current state

- `config/factory.config.json`: `publishing.mode = "manual"`, `live_enabled = false`, and
  `comments.sending_enabled = false`. The config schema rejects `mode: "live"` while `live_enabled` is false.
- `.claude/settings.json` denies Claude reading `.env` and running `tools/publish-live.mjs` (that tool does not
  exist yet).
- Publishing today means you upload the approved package yourself.

## Update 2026-11-27: scheduled publisher built (not live)

The owner approved the plan (`docs/plans/2026-11-27-auto-publisher-plan.md`). Built:
- `tools/publish/` (publisher, eligibility, ledger, Meta client and a fake Graph API for tests);
- `config/campaign-2026-12.json`;
- a commercial-voice gate in `check-package`;
- `tests/publish.test.mjs`.

Operating guide: [PUBLISHER-RUNBOOK.md](PUBLISHER-RUNBOOK.md).

Meta docs read on 2026-11-27 show API v27.0. Login path: **Facebook Login for Business**, because resumable upload of a local file is "Only for apps that have implemented Facebook Login for Business".

Still off:
- `live_enabled` is false;
- campaign `dry_run` is true;
- there is no token;
- no Reel is eligible yet.

Still to verify: the media-insights metric names.

## Phase 6 plan (original)

1. Re-read the current official Meta documentation for the Instagram Platform. Record the date and version
   used, and verify:
   - account requirements;
   - permissions and App Review;
   - Reels publishing and resumable upload;
   - rate limits;
   - Insights metric names;
   - comment endpoints.
2. Write the manual publishing checklist.
3. Write `publish-mock.mjs`. It checks the approval hashes and refuses unapproved or altered files.
4. Write the analytics import for your own exports or manual entries. Missing metrics stay `unavailable`.
5. Write a live adapter that stays locked until you have:
   - configured the account and Meta app yourself;
   - put the token in `.env` yourself;
   - explicitly approved activation.

Before any of this, answer: is your account Business or Creator, and is it linked to a Facebook Page?
