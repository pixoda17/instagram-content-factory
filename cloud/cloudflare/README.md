# CreamStack publisher on Cloudflare Workers (Phase 1: built and tested offline, NOT deployed)

The Windows publisher (`tools/publish/`) and its Task Scheduler task are the live system and are unchanged.
This folder is a separate implementation of the same rules for Cloudflare Workers Free, so Reels can be published
with the laptop switched off. Nothing here talks to Cloudflare or Instagram yet: every test uses local fakes.

## Architecture

```
Laptop (owner)                                   Cloudflare (laptop can be off)
 check-package ✔ + approval in chat               Cron 30 3 * * *, 0 8,14 * * *  (09:00 / 13:30 / 19:30 IST)
 tools/records.mjs  ── signs ──┐                    └─ scheduled(): one Workflow instance per slot, id = campaign-date-slot
   campaign bundle             │                       (a second firing for the same slot is refused by the id)
   approval record per Reel    │                  SlotWorkflow (src/workflow.js, resumable steps)
 MP4 → private R2 bucket       │                    preconditions → verify-uncertain → plan → begin-attempt
   (with SHA-256 checksum)     │                    → preflight-duplicate → quota → create-container (Meta fetches a
                               │                      1-hour private R2 link) → status → publish-requested → publish → confirm
                               └──── POST /campaign, /approvals ──►  PublisherStateDO (SQLite Durable Object)
                                                                        ledger (same JSON lines as Windows), kill switch,
                                                                        signed records, slot reports, step markers
```

| File | What it is |
|---|---|
| `src/ledger.js` | Port of `tools/publish/ledger.mjs`: identical entry format, hash chain, idempotency key, state rules, daily count. `verifyLines` is a faster check proven to give the Windows verdict (tests). |
| `src/campaign.js` | Slot windows (same rule as Windows) and the live switches. |
| `src/approval.js` | Signed records (HMAC-SHA256 over canonical JSON): approval records and the campaign bundle; record and storage checks. |
| `src/eligibility.js` | Port of the eligibility rules (ledger state + signed record + stored-video fingerprint). |
| `src/state.js` | Durable Object core: ledger, atomic `beginAttempt` (the lock), `fail`, `reset`, kill switch, slot reports, planning next to the data. |
| `src/workflow.js` | The slot run as Workflow steps (port of `runSlot` + `verifyUncertain`). |
| `src/meta.js` | Graph API client (fetch, token only in the Authorization header, redacted errors, parameters in the form body). |
| `src/presign.js` | Short-lived private R2 links (AWS SigV4, checked against AWS's published example). |
| `src/worker.js` | Entry: cron handler, Workflow class, Durable Object class, owner-only admin API (no publish route). |
| `tools/records.mjs` | Owner tool: builds and signs the campaign bundle and approval records using the Windows checks. |
| `tools/measure-cpu.mjs` | CPU measurement at end-of-campaign size. |
| `test/*` | Offline harness (SQLite Durable Object, Workflows step engine with crash simulation, fake private R2, fake Meta) and tests. |
| `wrangler.example.jsonc` | Example configuration only. Not used in Phase 1. |

## Rules carried over unchanged

One Reel per slot window (±20 min, no catch-up: a late start publishes nothing), backlog in calendar order, at most
3 a day (uncertain posts count), one attempt per Reel (`max_attempts_per_reel` 1), never re-publish after an
uncertain result (verify first; halt if still unconfirmed), busy while an attempt is recent (< 45 min), interrupted
attempts closed as "never published, needs owner", owner-only reset (same refusals), kill switch, every slot reported,
critical outcomes halt automatically (ledger integrity, unconfirmed publish, 401, unexpected error, duplicate found).

**Added in the cloud version:**
- **Signed approval records.** The Worker cannot run check-package (no ffprobe, no files). The laptop runs it, and
  `records.mjs` refuses anything not `APPROVED` (which already proves `approval.md`'s hashes match the video, cover and
  caption), not production-complete, or without a cleared voice. The record carries the exact caption Windows would
  post, the approved caption hash from `approval.md`, the video and cover fingerprints and the cover frame. The Worker
  publishes only records with a valid signature from a known key.
- **Stored-video fingerprint.** R2 keeps the SHA-256 checksum given at upload. The Worker compares it, and the size, with
  the signed fingerprint. Missing, checksum-less or altered videos are skipped.
- **Pre-flight duplicate check.** Before creating a container, recent posts are read. If this Reel's caption is already
  on Instagram but not in the ledger, publishing halts for the owner.
- **Two-key live switch.** Live needs the Worker variable `PUBLISHING_LIVE="true"` AND a signed campaign bundle with
  `dry_run: false` and `publisher_host: "cloudflare"`. `records.mjs` always signs bundles as `dry_run: true`,
  `publisher_host: "windows"`. Changing that is a separate Phase 3 step.
- **Re-entered steps are not repeated.** Container creation and publishing first set a one-time marker; if a step is
  re-run after an interruption it is treated as "may have happened" and verified, never repeated.

## Private video delivery (R2)

- The bucket (`creamstack-reels`) stays **private**: no public access, no r2.dev URL, no custom domain.
- Upload (owner, laptop): one object per approved Reel at the record's `video.r2_key`
  (`<campaign>/<run>/<sha256>.mp4`), **with a SHA-256 checksum** so R2 stores and verifies it, e.g.
  `aws s3api put-object --endpoint-url https://<account>.r2.cloudflarestorage.com --bucket creamstack-reels --key <r2_key> --body reel.mp4 --checksum-algorithm SHA256`
  (or any S3 client that sends `x-amz-checksum-sha256`). Without a stored checksum the Worker refuses the Reel.
- At publish time the Worker signs a **GET link for that one object, valid 1 hour** (`LINK_SECONDS`), with an R2 API
  token limited to **Object Read on this bucket only**. Meta downloads the video from it (`video_url`); the link
  cannot be changed to another object or a longer validity (tests), and it expires.
- The Worker never streams the ~80 MB file (that would not fit Workers Free CPU limits, and outbound request bodies
  are capped at 100 MiB).
- Storage: about 77 MB per Reel, ~2.3 GB for 30 Reels; R2 includes 10 GB-month free, no egress charges.

## CPU (Workers Free: 10 ms per invocation / Workflow step)

`node --import ./cloud/cloudflare/test/register.mjs cloud/cloudflare/tools/measure-cpu.mjs` measures every operation at
end-of-campaign size (30 signed Reels, 27 published, 360 ledger lines), as elapsed time with in-process fakes (an
upper bound of CPU; Windows CPU counters only tick every 15.6 ms). Worker figures exclude the time inside Durable
Object methods, which run as a separate invocation on Cloudflare and are listed separately. Latest result:
`build/cpu-report.txt` / `build/cpu-report.json` (60 runs). Warm: every Worker step ≤ 2.4 ms at p95, every Durable
Object method ≤ 8.2 ms at p95. Cold first calls are higher in Node (module and JIT warm-up, e.g. the first `fetch`
~70 ms); Cloudflare isolates differ, so Phase 2 must read the real CPU-time metrics.

## Running the tests

```
node --import ./cloud/cloudflare/test/register.mjs --test cloud/cloudflare/test/*.test.mjs
```
(`register.mjs` maps `cloudflare:workers` to a local shim so the real `src/worker.js` runs in Node.)

## Phase 2: deploy with publishing OFF, probe Meta, shadow the Windows publisher

Approved by the owner 2026-11-28. Every Cloudflare write is shown and approved in chat before it runs. No Wrangler
download: `tools/build-deploy.mjs <account id>` generates `build/deploy.execute.js`, run through the Cloudflare API.

**Added for Phase 2 (tested offline):**
- `POST /probe/container {run}` + `GET /probe/status?id=`: creates a Reels container that Meta fills from the private
  R2 link and reports its processing status. That code path has no publish call; only works while
  `PROBE_ENABLED="true"`; never touches the ledger.
- `POST /shadow/ledger` (mirror of the Windows ledger, read-only, never used to publish) and
  `GET /shadow/replay?date=`: for each slot, what the cloud would have decided from the ledger as it stood when the
  window opened. `tools/owner.mjs shadow-compare` compares it with what Windows attempted.
- Every slot report carries `scheduled_time` and `start_delay_s` (cron punctuality on Cloudflare).
- `tools/upload-video.mjs`: signed upload to the private bucket with a SHA-256 checksum, read back and compared.
- `tools/owner.mjs`: status, push signed records, shadow sync/compare, report, dry run, probe.

**Order:**
1. Owner: enable R2 in the dashboard (R2 Object Storage). Cloudflare may ask for a payment method; the free tier is
   10 GB-month.
2. Approved write: account `workers.dev` subdomain.
3. Approved write: private bucket `creamstack-reels`.
4. Approved write: deploy (`build/deploy.execute.js`): Worker + Durable Object + Workflow + 2 crons + workers.dev URL,
   `PUBLISHING_LIVE="false"`, `PROBE_ENABLED="false"`, no secrets.
5. Owner, in the dashboard (Workers > creamstack-publisher > Settings > Variables and Secrets), as **Secret**:
   `IG_ACCESS_TOKEN`, `IG_USER_ID` (same as `.env`), `ADMIN_TOKEN` (new random, ≥ 32 chars),
   `SIGNING_KEYS` = `{"owner-1":"<new random, ≥ 32 chars>"}`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`
   (R2 API token: **Object Read only**, this bucket only). Random values:
   `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` (run locally; never paste in chat).
6. Owner, in `.env`: `CREAMSTACK_SIGNING_KEY` (same value as in SIGNING_KEYS), `CREAMSTACK_SIGNING_KEY_ID=owner-1`,
   `WORKER_URL`, `ADMIN_TOKEN`, `R2_ACCOUNT_ID`, `R2_BUCKET=creamstack-reels`, and a SEPARATE upload token
   `R2_UPLOAD_ACCESS_KEY_ID` / `R2_UPLOAD_SECRET_ACCESS_KEY` (Object Write, this bucket only).
7. Owner, laptop: `records.mjs campaign`, `records.mjs approval <run>` (Day 1 A, B, C), `upload-video.mjs <run>`,
   `owner.mjs push-campaign`, `owner.mjs push-approval <run>`, `owner.mjs shadow-sync`.
8. Approved write: `PROBE_ENABLED="true"`; owner: `owner.mjs probe <run>`, then `owner.mjs probe-status <id>` until
   FINISHED; approved write: `PROBE_ENABLED="false"`.
9. Read-only: real CPU metrics and cron delays; daily `shadow-sync` + `shadow-compare` for at least one full day.
10. Stop and report. Going live (Phase 3) is a separate approval.
