// Scheduled publisher: eligibility gates, ledger integrity, duplicate prevention, retries, kill switch, daily cap and
// insights, all against a local fake Graph API (tools/publish/mock-graph.mjs). No real network, no real account.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync, readFileSync, appendFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { PROJECT_ROOT, readJson } from "../tools/lib/schemas.mjs";
import { makeTemp } from "./helpers.mjs";
import { loadCampaign, currentSlot, localParts, liveBlockers } from "../tools/publish/campaign.mjs";
import { readLedger, verifyChain, appendEvent, stateByKey, idempotencyKey, countedOnDate } from "../tools/publish/ledger.mjs";
import { evaluate, nextEligible } from "../tools/publish/eligibility.mjs";
import { createClient, MetaError, uploadTimeoutFor } from "../tools/publish/meta-client.mjs";
import { startMockGraph } from "../tools/publish/mock-graph.mjs";
import { runSlot, runSlotReported, verifyUncertain, collectInsights, dryRun, resetReel, STALE_ATTEMPT_MS } from "../tools/publish/publisher.mjs";
import { commercialVoice } from "../tools/check-package.mjs";

const LIVE = "config/campaign-2026-11-27.json"; // the active campaign (loadCampaign() defaults to the older 30-day file)
const liveAttempts = () => loadCampaign(LIVE).max_attempts_per_reel;
const sha = (b) => createHash("sha256").update(b).digest("hex");
const AT_0900 = new Date("2026-12-01T03:31:00Z"); // 09:01 IST
const AT_1330 = new Date("2026-12-01T08:02:00Z"); // 13:32 IST

function fixture({ goodRuns = ["r1", "r2", "r3", "r4"], badVoice = [] } = {}) {
  const root = makeTemp("publish");
  const entries = [["2026-12-01", 1], ["2026-12-01", 2], ["2026-12-01", 3], ["2026-12-02", 1]];
  mkdirSync(join(root, "content"), { recursive: true });
  writeFileSync(join(root, "content", "cal.json"), JSON.stringify({ result: { entries: entries.map(([date, slot], i) => ({ date, slot, title: `T${i + 1}` })) } }));
  entries.forEach(([date, slot], i) => {
    const run = `r${i + 1}`, d = join(root, "content", run);
    mkdirSync(join(d, "output"), { recursive: true });
    writeFileSync(join(d, "06-script.json"), JSON.stringify({ result: { hook_id: `CAL-${date}-${"ABC"[slot - 1]}` } }));
    writeFileSync(join(d, "output", "reel.mp4"), randomBytes(2048));
    writeFileSync(join(d, "10-caption.json"), JSON.stringify({ result: { captions: ["A", "B", "C"].map((v) => ({ variant: v, text: `Caption ${v} for ${run}`, cta: "Save" })), hashtags: { broad: ["#b2bsales"], niche: [], brand: ["#creamstack"] }, alt_text: "alt" } }));
  });
  const checkPackage = (pkg) => {
    const run = pkg.split(/[\\/]/).pop();
    return { production_complete: goodRuns.includes(run), status: goodRuns.includes(run) ? "approved" : "incomplete", items: goodRuns.includes(run) ? [] : [{ name: "reel.mp4", status: "fail", detail: "not rendered" }], approval: { caption_variant: "C" }, commercial_voice: badVoice.includes(run) ? { ok: false, detail: "plan tier free (a paid plan is required)" } : { ok: true, detail: "paid" } };
  };
  const base = loadCampaign();
  const cfg = { ...base, calendar: "content/cal.json", dry_run: false, api: { ...base.api, status_poll_seconds: 0, timeout_ms: 800 },
    files: { ledger: "content/campaign/publish-ledger.jsonl", metrics: "content/campaign/metrics.jsonl", kill_switch: "content/campaign/KILL" } };
  const factoryCfg = { publishing: { mode: "scheduled", live_enabled: true } };
  return { root, cfg, factoryCfg, checkPackage };
}
const clientFor = (mock, cfg) => createClient({ token: mock.token, igUserId: mock.igUserId, graphHost: mock.base, uploadHost: mock.base, version: cfg.api.version, timeoutMs: cfg.api.timeout_ms });

test("campaign config is valid; IST slots and windows are computed correctly", () => {
  const cfg = loadCampaign();
  assert.deepEqual(cfg.slots, ["09:00", "13:30", "19:30"]);
  assert.equal(cfg.dry_run, true, "shipped config must stay in dry-run");
  assert.equal(localParts(AT_0900, 330).date, "2026-12-01");
  assert.equal(currentSlot(cfg, AT_0900), 0);
  assert.equal(currentSlot(cfg, AT_1330), 1);
  assert.equal(currentSlot(cfg, new Date("2026-12-01T05:30:00Z")), null, "11:00 IST is not a slot");
});

test("ledger: hash chain detects edits; idempotency key is stable per campaign, run and file", () => {
  const root = makeTemp("ledger"), f = join(root, "l.jsonl");
  appendEvent(f, { key: "k1", run: "r1", event: "attempt_started" });
  appendEvent(f, { key: "k1", run: "r1", event: "published", data: { media_id: "M1", timestamp: "2026-12-01T03:30:00.000Z" } });
  assert.equal(verifyChain(readLedger(f)).ok, true);
  assert.equal(stateByKey(readLedger(f)).get("k1").state, "published");
  writeFileSync(f, readFileSync(f, "utf8").replace('"M1"', '"M9"'));
  assert.equal(verifyChain(readLedger(f)).ok, false);
  assert.throws(() => appendEvent(f, { key: "k2", run: "r2", event: "attempt_started" }), /integrity/);
  assert.equal(idempotencyKey("c", "r", "abc"), idempotencyKey("c", "r", "abc"));
  assert.notEqual(idempotencyKey("c", "r", "abc"), idempotencyKey("c", "r", "abd"));
});

test("eligibility: incomplete packages, free-plan voices and missing packages are skipped with reasons", () => {
  const { root, cfg, checkPackage } = fixture({ goodRuns: ["r2", "r3"], badVoice: ["r2"] });
  const opts = { root, checkPackage };
  const e1 = evaluate({ date: "2026-12-01", slot: 1, letter: "A", run: "r1" }, cfg, opts);
  assert.equal(e1.eligible, false); assert.match(e1.reasons.join(" "), /incomplete/);
  const e2 = evaluate({ date: "2026-12-01", slot: 2, letter: "B", run: "r2" }, cfg, opts);
  assert.equal(e2.eligible, false); assert.match(e2.reasons.join(" "), /commercial use/);
  assert.match(evaluate({ date: "2026-12-01", slot: 1, letter: "A", run: null }, cfg, opts).reasons[0], /no content package/);
  const n = nextEligible(cfg, "2026-12-01", opts);
  assert.equal(n.next.run, "r3", "first eligible in calendar order");
  assert.match(n.next.caption.text, /Caption C for r3[\s\S]*#b2bsales #creamstack/);
  assert.equal(nextEligible(cfg, "2026-11-30", opts).next, null, "nothing before the campaign start");
});

test("refuses without every live switch; kill switch stops publishing; no network calls are made", async () => {
  const f = fixture();
  const mock = await startMockGraph();
  try {
    const client = clientFor(mock, f.cfg);
    for (const [cfg, fac] of [[{ ...f.cfg, dry_run: true }, f.factoryCfg], [f.cfg, { publishing: { mode: "manual", live_enabled: false } }]]) {
      const r = await runSlot({ cfg, factoryCfg: fac, now: AT_0900, root: f.root, client, evalOpts: { checkPackage: f.checkPackage } });
      assert.equal(r.action, "refused");
    }
    mkdirSync(join(f.root, "content", "campaign"), { recursive: true });
    writeFileSync(join(f.root, f.cfg.files.kill_switch), "stop");
    const r = await runSlot({ cfg: f.cfg, factoryCfg: f.factoryCfg, now: AT_0900, root: f.root, client, evalOpts: { checkPackage: f.checkPackage } });
    assert.equal(r.action, "refused"); assert.match(r.blockers.join(" "), /kill switch/);
    assert.equal(mock.state.calls.length, 0);
    assert.equal(liveBlockers(loadCampaign(), readJson(join(PROJECT_ROOT, "config", "factory.config.json"))).length > 0, true, "the real project is not live");
  } finally { await mock.close(); }
});

test("publishes one Reel per slot, confirms it, and never posts the same slot twice", async () => {
  const f = fixture();
  const mock = await startMockGraph();
  try {
    const args = { cfg: f.cfg, factoryCfg: f.factoryCfg, root: f.root, client: clientFor(mock, f.cfg), evalOpts: { checkPackage: f.checkPackage } };
    const r1 = await runSlot({ ...args, now: AT_0900 });
    assert.equal(r1.action, "published"); assert.equal(r1.run, "r1"); assert.match(r1.permalink, /instagram\.com\/reel\//);
    assert.equal((await runSlot({ ...args, now: AT_0900 })).action, "slot_done", "a second run in the same slot does nothing");
    const r2 = await runSlot({ ...args, now: AT_1330 });
    assert.equal(r2.run, "r2");
    assert.equal(mock.state.published, 2);
    const ledger = readLedger(join(f.root, f.cfg.files.ledger));
    assert.equal(verifyChain(ledger).ok, true);
    assert.equal(mock.state.calls.find((c) => c.path.startsWith("/ig-api-upload/")).bytes, 2048, "the local file is uploaded (resumable)");
    assert.equal(mock.state.calls.find((c) => c.path.endsWith("/media") && c.method === "POST").query.upload_type, "resumable");
  } finally { await mock.close(); }
});

test("missed slots never become a burst: one Reel per window, with the recorded cover frame", async () => {
  const f = fixture();
  writeFileSync(join(f.root, "content", "r1", "output", "reel-cover.json"), JSON.stringify({ time_s: 3.99 }));
  const mock = await startMockGraph();
  try {
    const args = { cfg: f.cfg, factoryCfg: f.factoryCfg, root: f.root, client: clientFor(mock, f.cfg), evalOpts: { checkPackage: f.checkPackage } };
    const AT_1930 = new Date("2026-12-01T14:02:00Z"); // 19:32 IST; the 09:00 and 13:30 slots were missed
    const r1 = await runSlot({ ...args, now: AT_1930 });
    assert.equal(r1.action, "published"); assert.equal(r1.run, "r1", "backlog first");
    assert.equal((await runSlot({ ...args, now: AT_1930 })).action, "slot_done", "a re-run in the same window publishes nothing");
    assert.equal((await runSlot({ ...args, now: AT_1930 })).action, "slot_done");
    assert.equal(mock.state.published, 1);
    assert.equal(String(mock.state.calls.find((c) => c.path.endsWith("/media") && c.method === "POST").query.thumb_offset), "3990", "cover frame applied");
  } finally { await mock.close(); }
});

test("a lost publish response is confirmed by verification, not re-published (no duplicate)", async () => {
  const f = fixture();
  const mock = await startMockGraph({ scenario: { publishTimeoutOnce: true } });
  try {
    const args = { cfg: f.cfg, factoryCfg: f.factoryCfg, root: f.root, client: clientFor(mock, f.cfg), evalOpts: { checkPackage: f.checkPackage } };
    const r = await runSlot({ ...args, now: AT_0900 });
    assert.equal(r.action, "published"); assert.match(r.note, /lost response/);
    assert.equal(mock.state.calls.filter((c) => c.path.endsWith("/media_publish")).length, 1, "media_publish called exactly once");
    assert.equal((await runSlot({ ...args, now: AT_0900 })).action, "slot_done");
  } finally { await mock.close(); }
});

test("retry mechanism (when a config allows 2 attempts): retried, then handed to the owner after the limit", async () => {
  const f = fixture({ goodRuns: ["r1"] });
  const mock = await startMockGraph({ scenario: { containerError: true } });
  try {
    const cfg = { ...f.cfg, max_attempts_per_reel: 2 }; // pinned: tests the mechanism, independent of the campaign value
    const args = { cfg, factoryCfg: f.factoryCfg, root: f.root, client: clientFor(mock, f.cfg), evalOpts: { checkPackage: f.checkPackage } };
    assert.equal((await runSlot({ ...args, now: AT_0900 })).action, "failed_safe");
    assert.equal((await runSlot({ ...args, now: AT_0900 })).action, "failed_safe");
    const r3 = await runSlot({ ...args, now: AT_0900 });
    assert.equal(r3.action, "nothing_eligible");
    assert.match(JSON.stringify(r3.skipped), /needs the owner/);
    assert.equal(mock.state.published, 0);
  } finally { await mock.close(); }
});

test("campaign config: a failed or uncertain Reel gets exactly one attempt (no automatic retry)", () => {
  assert.equal(loadCampaign(LIVE).max_attempts_per_reel, 1);
});

test("no automatic retry: a failed upload goes to the owner and later slots never re-attempt it", async () => {
  const f = fixture({ goodRuns: ["r1"] });
  const mock = await startMockGraph({ scenario: { containerError: true } });
  try {
    const cfg = { ...f.cfg, max_attempts_per_reel: liveAttempts() }; // the real campaign value
    const args = { cfg, factoryCfg: f.factoryCfg, root: f.root, client: clientFor(mock, f.cfg), evalOpts: { checkPackage: f.checkPackage } };
    assert.equal((await runSlot({ ...args, now: AT_0900 })).action, "failed_safe");
    const r2 = await runSlot({ ...args, now: AT_1330 });
    assert.equal(r2.action, "nothing_eligible");
    assert.match(JSON.stringify(r2.skipped), /needs the owner/);
    assert.equal(mock.state.calls.filter((c) => c.path.endsWith("/media") && c.method === "POST").length, 1, "one container, never a second");
    assert.equal(mock.state.published, 0);
    assert.equal(stateByKey(readLedger(join(f.root, f.cfg.files.ledger))).get([...stateByKey(readLedger(join(f.root, f.cfg.files.ledger))).keys()][0]).state, "failed_needs_owner");
  } finally { await mock.close(); }
});

test("no automatic retry: an uncertain upload later found unpublished is not re-attempted; the next Reel goes instead", async () => {
  const f = fixture();
  const mock = await startMockGraph();
  try {
    const ledger = join(f.root, f.cfg.files.ledger);
    mkdirSync(join(f.root, "content", "campaign"), { recursive: true });
    const key = idempotencyKey(f.cfg.campaign_id, "r1", sha(readFileSync(join(f.root, "content", "r1", "output", "reel.mp4"))));
    appendEvent(ledger, { key, run: "r1", event: "attempt_started", data: { date: "2026-11-30", slot: "19:30" } });
    appendEvent(ledger, { key, run: "r1", event: "publish_requested", data: {} }); // uncertain, and no container exists
    const cfg = { ...f.cfg, max_attempts_per_reel: liveAttempts() }; // the real campaign value
    const args = { cfg, factoryCfg: f.factoryCfg, root: f.root, client: clientFor(mock, f.cfg), evalOpts: { checkPackage: f.checkPackage } };
    const r = await runSlot({ ...args, now: AT_0900 });
    assert.equal(r.action, "published"); assert.equal(r.run, "r2", "r1 is not retried");
    const st = stateByKey(readLedger(ledger)).get(key);
    assert.equal(st.state, "failed_retryable"); assert.equal(st.attempts, 1);
    const ev = evaluate({ date: "2026-12-01", slot: 1, letter: "A", run: "r1" }, cfg, { root: f.root, checkPackage: f.checkPackage });
    assert.equal(ev.eligible, false); assert.match(ev.reasons.join(" "), /attempt limit reached/);
    assert.equal(mock.state.published, 1);
  } finally { await mock.close(); }
});

test("no automatic retry: a still-uncertain upload halts the campaign with the kill switch", async () => {
  const f = fixture();
  const mock = await startMockGraph();
  try {
    const ledger = join(f.root, f.cfg.files.ledger);
    mkdirSync(join(f.root, "content", "campaign"), { recursive: true });
    const key = idempotencyKey(f.cfg.campaign_id, "r1", sha(readFileSync(join(f.root, "content", "r1", "output", "reel.mp4"))));
    appendEvent(ledger, { key, run: "r1", event: "attempt_started", data: {} });
    appendEvent(ledger, { key, run: "r1", event: "container_created", data: { container_id: "unknown-container" } });
    appendEvent(ledger, { key, run: "r1", event: "publish_requested", data: {} });
    const args = { cfg: f.cfg, factoryCfg: f.factoryCfg, root: f.root, client: clientFor(mock, f.cfg), evalOpts: { checkPackage: f.checkPackage } };
    const r = await runSlotReported({ ...args, now: AT_0900 });
    assert.equal(r.halted, true);
    assert.ok(existsSync(join(f.root, f.cfg.files.kill_switch)), "kill switch created");
    assert.equal(mock.state.published, 0);
    assert.equal((await runSlotReported({ ...args, now: AT_1330 })).action, "refused", "nothing runs while the kill switch is present");
    assert.equal(mock.state.published, 0);
  } finally { await mock.close(); }
});

// ---- 27 Nov 2026 incident: Ctrl+C interrupted Reel A's upload, the re-run started Reel B, whose 78 MB upload hit the 60 s limit.
const keyFor = (f, run) => idempotencyKey(f.cfg.campaign_id, run, sha(readFileSync(join(f.root, "content", run, "output", "reel.mp4"))));
const seedInterrupted = (f, run, at) => {
  const ledger = join(f.root, f.cfg.files.ledger), key = keyFor(f, run);
  mkdirSync(join(f.root, "content", "campaign"), { recursive: true });
  appendEvent(ledger, { key, run, event: "attempt_started", data: { date: "2026-12-01", slot: "09:00" } }, at);
  appendEvent(ledger, { key, run, event: "container_created", data: { container_id: "old-container" } }, at);
  return { ledger, key };
};

test("upload time limit is sized to the file (an ~80 MB Reel gets minutes, not 60 s)", async () => {
  assert.equal(uploadTimeoutFor(1000), 120000 + 1000);
  const t80 = uploadTimeoutFor(80177798); assert.ok(t80 > 10 * 60000 && t80 < 13 * 60000, String(t80));
  assert.equal(uploadTimeoutFor(5e9), 20 * 60000, "capped at 20 min");
  // Per-call limits: a slow upload completes while a slow ordinary request still times out at the short limit.
  const slow = (ms) => (url, { signal }) => new Promise((res, rej) => { const t = setTimeout(() => res(new Response("{}", { status: 200 })), ms); signal.addEventListener("abort", () => { clearTimeout(t); const e = new Error("aborted"); e.name = "AbortError"; rej(e); }); });
  const f = fixture();
  const c = createClient({ token: "fake-token-abc123", igUserId: "1", graphHost: "http://x", uploadHost: "http://x", version: "v27.0", timeoutMs: 50, uploadTimeoutMs: 1000, fetchImpl: slow(150) });
  await c.upload("http://x/ig-api-upload/v27.0/1", join(f.root, "content", "r1", "output", "reel.mp4"));
  await assert.rejects(c.account(), /timed out after 0 s/);
});

test("interrupted attempt (recent): the next run is BUSY and never moves on to the next Reel", async () => {
  const f = fixture();
  const mock = await startMockGraph();
  try {
    seedInterrupted(f, "r1", new Date(AT_0900.getTime() - 60000));
    const args = { cfg: { ...f.cfg, max_attempts_per_reel: liveAttempts() }, factoryCfg: f.factoryCfg, root: f.root, client: clientFor(mock, f.cfg), evalOpts: { checkPackage: f.checkPackage } };
    const r = await runSlotReported({ ...args, now: AT_0900 });
    assert.equal(r.action, "busy"); assert.equal(r.halted, false); assert.equal(r.slot_status, "SKIPPED_BUSY");
    assert.equal(mock.state.calls.filter((c) => c.path.endsWith("/media") && c.method === "POST").length, 0, "no new container");
    assert.equal(mock.state.published, 0);
  } finally { await mock.close(); }
});

test("interrupted attempt (stale): closed as never published and handed to the owner, not retried", async () => {
  const f = fixture({ goodRuns: ["r1"] });
  const mock = await startMockGraph();
  try {
    const { ledger, key } = seedInterrupted(f, "r1", new Date(AT_0900.getTime() - STALE_ATTEMPT_MS - 60000));
    const args = { cfg: { ...f.cfg, max_attempts_per_reel: liveAttempts() }, factoryCfg: f.factoryCfg, root: f.root, client: clientFor(mock, f.cfg), evalOpts: { checkPackage: f.checkPackage } };
    const r = await runSlot({ ...args, now: AT_0900 });
    assert.equal(r.action, "nothing_eligible");
    assert.equal(stateByKey(readLedger(ledger)).get(key).state, "failed_needs_owner");
    assert.match(JSON.stringify(r.skipped), /needs the owner/);
    assert.equal(mock.state.published, 0);
  } finally { await mock.close(); }
});

test("owner reset: refuses published, uncertain, running or untried Reels; re-enables a failed one with history kept", async () => {
  const f = fixture({ goodRuns: ["r1", "r2"] });
  const mock = await startMockGraph();
  try {
    const cfg = { ...f.cfg, max_attempts_per_reel: liveAttempts() };
    const ledger = join(f.root, f.cfg.files.ledger);
    assert.throws(() => resetReel({ cfg, root: f.root, run: "r1", reason: "checked" }), /no attempts/);
    seedInterrupted(f, "r1", new Date(AT_0900.getTime() - 60000));
    assert.throws(() => resetReel({ cfg, root: f.root, run: "r1", reason: "checked Instagram", now: AT_0900 }), /may still be running/);
    assert.throws(() => resetReel({ cfg, root: f.root, run: "r1", reason: "", now: AT_0900 }), /--reason/);
    const later = new Date(AT_0900.getTime() + STALE_ATTEMPT_MS + 60000);
    const r = resetReel({ cfg, root: f.root, run: "r1", reason: "checked Instagram: not posted", now: later });
    assert.equal(r.previous_state, "in_progress");
    const st = stateByKey(readLedger(ledger)).get(keyFor(f, "r1"));
    assert.equal(st.state, "new"); assert.equal(st.attempts, 0); assert.ok(st.events.includes("attempt_started"), "history kept");
    assert.equal(verifyChain(readLedger(ledger)).ok, true);
    const args = { cfg, factoryCfg: f.factoryCfg, root: f.root, client: clientFor(mock, f.cfg), evalOpts: { checkPackage: f.checkPackage } };
    const p = await runSlot({ ...args, now: AT_1330 });
    assert.equal(p.action, "published"); assert.equal(p.run, "r1");
    assert.throws(() => resetReel({ cfg, root: f.root, run: "r1", reason: "try again please" }), /already published/);
    // A Reel whose publish request may have gone through can never be reset.
    const k2 = keyFor(f, "r2");
    appendEvent(ledger, { key: k2, run: "r2", event: "attempt_started", data: {} });
    appendEvent(ledger, { key: k2, run: "r2", event: "publish_requested", data: {} });
    assert.throws(() => resetReel({ cfg, root: f.root, run: "r2", reason: "checked Instagram" }), /may have been published/);
  } finally { await mock.close(); }
});

test("daily cap: never more than max_per_day, even if a slot is re-run", async () => {
  const f = fixture();
  const mock = await startMockGraph();
  try {
    const f2 = { ...f, cfg: { ...f.cfg, max_per_day: 1 } };
    const args = { cfg: f2.cfg, factoryCfg: f.factoryCfg, root: f.root, client: clientFor(mock, f.cfg), evalOpts: { checkPackage: f.checkPackage } };
    assert.equal((await runSlot({ ...args, now: AT_0900 })).action, "published");
    assert.equal((await runSlot({ ...args, now: AT_1330 })).action, "daily_cap");
    assert.equal(countedOnDate(readLedger(join(f.root, f.cfg.files.ledger)), "2026-12-01", 330), 1);
  } finally { await mock.close(); }
});

test("insights: collected after the due time; missing metrics are null and 'unavailable', never 0", async () => {
  const f = fixture();
  const mock = await startMockGraph();
  try {
    const client = clientFor(mock, f.cfg);
    await runSlot({ cfg: f.cfg, factoryCfg: f.factoryCfg, now: AT_0900, root: f.root, client, evalOpts: { checkPackage: f.checkPackage } });
    assert.equal((await collectInsights({ cfg: f.cfg, client, root: f.root, now: new Date("2026-12-01T10:00:00Z") })).length, 0, "not due yet");
    const rows = await collectInsights({ cfg: f.cfg, client, root: f.root, now: new Date("2026-12-02T04:00:00Z") });
    assert.equal(rows.length, 1);
    assert.deepEqual(rows[0].metrics.reach, { value: 42, status: "verified" });
    assert.deepEqual(rows[0].metrics.saved, { value: null, status: "unavailable" });
    assert.equal((await collectInsights({ cfg: f.cfg, client, root: f.root, now: new Date("2026-12-02T05:00:00Z") })).length, 0, "not collected twice");
  } finally { await mock.close(); }
});

test("token is never exposed in errors; a missing token is refused", async () => {
  assert.throws(() => createClient({ token: "", igUserId: "1", graphHost: "http://x", uploadHost: "http://x", version: "v27.0" }), /IG_ACCESS_TOKEN/);
  const secret = "EAAG-secret-token-123";
  const c = createClient({ token: secret, igUserId: "1", graphHost: "http://127.0.0.1:9", uploadHost: "http://127.0.0.1:9", version: "v27.0", fetchImpl: async () => { throw new Error(`connect failed for ${secret}`); } });
  await assert.rejects(c.account(), (e) => e instanceof MetaError && !e.message.includes(secret) && e.message.includes("[REDACTED]"));
});

test("commercial-voice gate: free-plan or test voices fail; a paid, confirmed Dan take passes", () => {
  const root = makeTemp("cv"), pkg = join(root, "pkg");
  mkdirSync(join(pkg, "assets"), { recursive: true });
  const wav = join(pkg, "assets", "voice-elevenlabs.wav"); writeFileSync(wav, randomBytes(512));
  const relWav = wav.slice(PROJECT_ROOT.length + 1).replace(/\\/g, "/");
  const report = { voiceover: { file: relWav } };
  const rec = { provider: "ElevenLabs (connected MCP)", voice_id: "XA3P1cj7XJexe6Zq0ATX", voice_name: "Dan", file: "voice-elevenlabs.wav", sha256: sha(readFileSync(wav)) };
  writeFileSync(join(pkg, "assets", "voice-elevenlabs.json"), JSON.stringify({ ...rec, plan_tier: "free" }));
  assert.equal(commercialVoice(pkg, report).ok, false);
  writeFileSync(join(pkg, "assets", "voice-elevenlabs.json"), JSON.stringify({ ...rec, plan_tier: "creator", commercial_licence: true }));
  assert.equal(commercialVoice(pkg, report).ok, true);
  writeFileSync(join(pkg, "assets", "voice-elevenlabs.json"), JSON.stringify({ ...rec, voice_id: "other", plan_tier: "creator", commercial_licence: true }));
  assert.match(commercialVoice(pkg, report).detail, /not the locked voice/);
});

test("Claude is denied every live publishing command in project settings", () => {
  const deny = readJson(join(PROJECT_ROOT, ".claude", "settings.json")).permissions.deny.join("\n");
  for (const c of ["publisher.mjs run-slot", "publisher.mjs verify", "publisher.mjs reset", "publisher.mjs check-token", "publisher.mjs insights", "--env-file", "meta-auth.mjs"]) assert.match(deny, new RegExp(c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), c);
});

test("dry-run on the real project is offline, reports the live blockers and never touches the ledger", () => {
  const cfg = loadCampaign(), ledger = join(PROJECT_ROOT, cfg.files.ledger);
  const before = existsSync(ledger) ? readFileSync(ledger, "utf8") : null;
  const r = dryRun({ cfg, factoryCfg: readJson(join(PROJECT_ROOT, "config", "factory.config.json")), now: AT_0900 });
  assert.equal(r.slot, "09:00");
  assert.ok(r.live_blockers.length > 0);
  assert.ok(r.would_publish === null || typeof r.would_publish === "object", "a dry run only reports what it would post");
  assert.equal(existsSync(ledger) ? readFileSync(ledger, "utf8") : null, before, "dry-run writes nothing");
});

test("10-day campaign: config is valid and maps every slot to its re-dated content", () => {
  const cfg = loadCampaign("config/campaign-2026-11-27.json");
  assert.equal(cfg.start_date, "2026-11-27"); assert.equal(cfg.end_date, "2026-12-06"); assert.equal(typeof cfg.dry_run, "boolean");
  const n = nextEligible(cfg, "2026-11-27", { checkPackage: () => ({ production_complete: false, status: "incomplete", items: [], commercial_voice: { ok: false } }) });
  assert.equal(n.evaluated[0].run, "2026-12-01-no-decision-is-the-rival", "27 Nov A = former 1 Dec A");
  assert.equal(n.evaluated.length, 3);
});

test("every slot is reported; failed slots are FAILED_SLOT, never silent", async () => {
  const f = fixture({ goodRuns: [] });
  const cfg = { ...f.cfg, files: { ...f.cfg.files, slot_report: "content/campaign/slot-report.jsonl" } };
  const mock = await startMockGraph();
  try {
    const r = await runSlotReported({ cfg, factoryCfg: f.factoryCfg, now: AT_0900, root: f.root, client: clientFor(mock, cfg), evalOpts: { checkPackage: f.checkPackage } });
    assert.equal(r.slot_status, "FAILED_SLOT"); assert.equal(r.halted, false);
    const rows = readFileSync(join(f.root, cfg.files.slot_report), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    assert.equal(rows.length, 1); assert.equal(rows[0].status, "FAILED_SLOT"); assert.equal(rows[0].slot, "09:00");
    assert.equal(mock.state.published, 0);
  } finally { await mock.close(); }
});

test("critical error (rejected token) halts the campaign with the kill switch and a reason", async () => {
  const f = fixture();
  const cfg = { ...f.cfg, files: { ...f.cfg.files, slot_report: "content/campaign/slot-report.jsonl" } };
  const mock = await startMockGraph({ scenario: { unauthorized: true } });
  try {
    const args = { cfg, factoryCfg: f.factoryCfg, root: f.root, client: clientFor(mock, cfg), evalOpts: { checkPackage: f.checkPackage } };
    const r = await runSlotReported({ ...args, now: AT_0900 });
    assert.equal(r.halted, true); assert.equal(r.slot_status, "HALTED");
    assert.match(readFileSync(join(f.root, cfg.files.kill_switch), "utf8"), /AUTO-HALT/);
    const again = await runSlotReported({ ...args, now: AT_1330 });
    assert.equal(again.action, "refused"); assert.match(again.blockers.join(" "), /kill switch/);
    assert.equal(mock.state.published, 0);
  } finally { await mock.close(); }
});
