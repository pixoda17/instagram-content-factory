# Instagram integration

Design and limitations: [BLUEPRINT.md §9](BLUEPRINT.md#9-zero-budget-limitations-honest). Built in **Phase 6**.

## Current state

- `config/factory.config.json`: `publishing.mode = "manual"`, `live_enabled = false`, and
  `comments.sending_enabled = false`. The config schema rejects `mode: "live"` while `live_enabled` is false.
- `.claude/settings.json` denies Claude reading `.env` and running `tools/publish-live.mjs` (that tool does not
  exist yet).
- Publishing today means you upload the approved package yourself.

## Phase 6 plan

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
