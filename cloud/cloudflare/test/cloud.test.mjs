// Behaviour of the Cloudflare port, offline: fake Meta, fake private R2, SQLite Durable Object, Workflows step engine.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture, cloudWorld, AT_0900, AT_1330, AT_1930, AT_D2_0900 } from "./fixture.mjs";
import { signed, KEYS, makeEnv, FakeR2, clock, sha } from "./harness.mjs";
import { sign } from "../src/approval.js";
import { STALE_ATTEMPT_MS } from "../src/state.js";
import { buildApproval } from "../tools/records.mjs";
import worker, { admin, instanceId, loadCampaign } from "../src/worker.js";

const events = async (w) => (await w.d.stub.entries()).map((e) => e.event);
const publishes = (w) => w.meta.calls.filter((c) => c.path.endsWith("/media_publish")).length;
const containers = (w) => w.meta.calls.filter((c) => c.method === "POST" && /\/media$/.test(c.path)).length;
const later = (iso, ms) => new Date(Date.parse(iso) + ms).toISOString();

test("publishes one Reel per slot through a private link; the second run in a slot does nothing", async () => {
  const f = fixture(); const w = await cloudWorld(f);
  const a = await w.run();
  assert.equal(a.action, "published"); assert.equal(a.run, "r1"); assert.equal(a.slot_status, "PUBLISHED");
  assert.match(a.permalink, /instagram\.com\/reel\//);
  assert.equal((await w.run({ at: AT_0900 })).action, "slot_done");
  assert.equal((await w.run({ at: AT_1330 })).run, "r2");
  assert.deepEqual(await events(w), ["attempt_started", "container_created", "container_status", "publish_requested", "published", "attempt_started", "container_created", "container_status", "publish_requested", "published"]);
  const create = w.meta.calls.find((c) => c.method === "POST" && /\/media$/.test(c.path));
  assert.equal(create.form.media_type, "REELS"); assert.equal(create.form.thumb_offset, "3500", "cover frame from the signed record");
  assert.equal(create.form.caption, w.recs[0].caption.text, "exactly the signed caption");
  assert.match(create.form.video_url, /X-Amz-Signature=/, "Meta gets a signed link, the bucket stays private");
  assert.ok(w.meta.calls.every((c) => c.auth), "token only in the Authorization header");
  assert.ok(w.meta.calls.every((c) => !JSON.stringify(c).includes(w.meta.token)), "token never in a URL or form");
  assert.equal(w.r2.downloads.length, 2);
  assert.equal((await w.d.stub.verify()).ok, true);
});

test("missed slots never become a burst; the daily cap holds", async () => {
  const f = fixture(); const w = await cloudWorld(f, { at: AT_1930 });
  assert.equal((await w.run()).run, "r1", "backlog first");
  assert.equal((await w.run({ at: AT_1930 })).action, "slot_done");
  assert.equal((await w.run({ at: AT_1930 })).action, "slot_done");
  assert.equal(publishes(w), 1);
  const g = fixture(); const v = await cloudWorld(g); v.camp.max_per_day = 1;
  assert.equal((await v.run()).action, "published");
  assert.equal((await v.run({ at: AT_1330 })).action, "daily_cap");
});

test("the cron starts at most one Workflow per slot (a second firing is refused by its instance id)", async () => {
  const f = fixture(); const w = await cloudWorld(f);
  const first = await worker._scheduled({ scheduledTime: Date.parse("2026-12-01T03:30:00Z") }, w.env);
  const again = await worker._scheduled({ scheduledTime: Date.parse("2026-12-01T03:30:00Z") }, w.env);
  assert.equal(first.started, true); assert.equal(again.started, false); assert.match(again.reason, /already exists/);
  assert.equal(instanceId(w.camp, new Date("2026-12-01T05:00:00Z")), null, "outside a window: no instance");
  assert.equal((await worker._scheduled({ scheduledTime: Date.parse("2026-12-01T05:00:00Z") }, w.env)).started, false);
});

test("nothing happens unless every live switch is on (variable, signed bundle host + dry_run, kill switch)", async () => {
  for (const mut of [(w) => { w.env.PUBLISHING_LIVE = "false"; }, (w) => { w.camp.publisher_host = "windows"; }, (w) => { w.camp.dry_run = true; }, async (w) => { await w.d.stub.kill("owner stop", AT_0900); }]) {
    const f = fixture(); const w = await cloudWorld(f); await mut(w);
    const r = await w.run();
    assert.equal(r.action, "refused"); assert.equal(w.meta.calls.length, 0, "no Meta call at all");
  }
});

test("a failed container goes to the owner and is never retried; the next Reel goes in a later slot", async () => {
  const f = fixture(); const w = await cloudWorld(f, { scenario: { containerError: true } });
  const r = await w.run();
  assert.equal(r.action, "failed_safe"); assert.equal(r.slot_status, "FAILED_SLOT");
  assert.deepEqual((await events(w)).slice(-2), ["attempt_failed", "failed_needs_owner"]);
  w.meta.scenario.containerError = false;
  const n = await w.run({ at: AT_1330 });
  assert.equal(n.run, "r2", "r1 is not retried");
  assert.equal(containers(w), 2); assert.equal(publishes(w), 1);
});

test("storage fingerprint: missing, checksum-less or altered videos are never published", async () => {
  for (const [name, setup] of [
    ["missing", (w) => w.r2.objects.delete(w.recs[0].video.r2_key)],
    ["no checksum", (w) => w.r2.put(w.recs[0].video.r2_key, f0.video("r1"), { checksum: false })],
    ["altered", (w) => w.r2.put(w.recs[0].video.r2_key, Buffer.concat([f0.video("r1"), Buffer.from("x")]))],
  ]) {
    var f0 = fixture(); const w = await cloudWorld(f0); setup(w);
    const r = await w.run();
    assert.equal(r.run, "r2", `${name}: r1 skipped`);
  }
  const f = fixture(); const w = await cloudWorld(f); w.r2.objects.delete(w.recs[0].video.r2_key);
  const res = await admin(new Request("https://w/dry-run?at=2026-12-01T03:31:00Z", { headers: { authorization: `Bearer ${w.env.ADMIN_TOKEN}` } }), w.env);
  const body = await res.json();
  assert.equal(body.result.next.run, "r2");
});

test("signed records: forged, re-keyed or not-cleared approvals are rejected", async () => {
  const f = fixture(); const w = await cloudWorld(f);
  const rec = buildApproval(f.cfg, "r1", { root: f.root, checkPackage: f.checkPackage });
  const forged = signed(rec); forged.record.caption.text = "A different caption";
  await assert.rejects(w.d.stub.putApproval(forged, AT_0900), /signature does not match/);
  await assert.rejects(w.d.stub.putApproval(sign(rec, "x".repeat(40), "other-key"), AT_0900), /unknown signing key/);
  // Signed, but the laptop said the voice was not cleared: stored, never eligible.
  const g = fixture({ badVoice: ["r1"] });
  const bad = buildApproval(g.cfg, "r2", { root: g.root, checkPackage: g.checkPackage });
  const r1 = { ...bad, run: "r1", calendar: { date: "2026-12-01", letter: "A" }, video: { ...bad.video, sha256: sha(g.video("r1")), r2_key: "k/r1.mp4", bytes: 4096 }, checks: { ...bad.checks, commercial_voice: { ok: false, detail: "plan tier free" } } };
  const v = await cloudWorld(g, { records: [r1, bad] });
  const out = await v.run();
  assert.equal(out.run, "r2");
  await assert.rejects(loadCampaign({ ...v.env, SIGNING_KEYS: JSON.stringify({ "test-key": "y".repeat(64) }) }), /signature does not match/);
});

test("lost publish response: confirmed from Instagram, never published twice", async () => {
  const f = fixture(); const w = await cloudWorld(f, { scenario: { publishLostOnce: true } });
  const r = await w.run();
  assert.equal(r.action, "published"); assert.match(r.note, /lost response/);
  assert.equal(publishes(w), 1);
  assert.equal((await w.run({ at: AT_0900 })).action, "slot_done");
});

test("interrupted after the publish request was saved: resuming publishes once; a new run verifies, never re-publishes", async () => {
  // (a) The Workflows engine resumes the same instance: the publish step had not started, so it runs once.
  const f = fixture(); const w = await cloudWorld(f);
  const memo = new Map();
  await assert.rejects(w.run({ crash: { after: "publish-requested" }, memo }), /simulated crash/);
  const resumed = await w.run({ memo });
  assert.equal(resumed.action, "published"); assert.equal(publishes(w), 1);
  // (b) The instance is lost; the next slot's run finds the request unconfirmed and checks Meta first.
  const g = fixture(); const v = await cloudWorld(g);
  await assert.rejects(v.run({ crash: { after: "publish-requested" } }), /simulated crash/);
  const next = await v.run({ at: AT_1330 });
  assert.equal(next.run, "r2"); assert.equal(publishes(v), 1, "r1 never published (container was FINISHED, not PUBLISHED)");
  assert.match(JSON.stringify(await v.d.stub.entries()), /container FINISHED: publish was not applied/);
});

test("interrupted right after Meta published: the re-entered step does not call publish again", async () => {
  const f = fixture(); const w = await cloudWorld(f);
  const memo = new Map();
  await assert.rejects(w.run({ crash: { after: "publish" }, memo }), /simulated crash/);
  assert.equal(publishes(w), 1);
  const resumed = await w.run({ memo });
  assert.equal(resumed.action, "published"); assert.match(resumed.note, /lost response/);
  assert.equal(publishes(w), 1, "media_publish called exactly once");
});

test("interrupted during container creation: the re-entered step does not create another container", async () => {
  const f = fixture(); const w = await cloudWorld(f);
  const memo = new Map();
  await assert.rejects(w.run({ crash: { after: "create-container" }, memo }), /simulated crash/);
  const r = await w.run({ memo });
  assert.equal(r.action, "failed_safe"); assert.match(r.reason, /interrupted while creating/);
  assert.equal(containers(w), 1); assert.equal(publishes(w), 0);
});

test("interrupted attempt: BUSY while recent, then closed as never published and handed to the owner", async () => {
  const f = fixture(); const w = await cloudWorld(f);
  await assert.rejects(w.run({ crash: { after: "begin-attempt" } }), /simulated crash/);
  const busy = await w.run({ at: later(AT_0900, 5 * 60000) });
  assert.equal(busy.action, "busy"); assert.equal(busy.halted, false); assert.equal(containers(w), 0);
  const after = await w.run({ at: later(AT_0900, STALE_ATTEMPT_MS + 10 * 60000) }); // 09:56 IST: outside the window
  assert.equal(after.action, "no_slot");
  const next = await w.run({ at: AT_1330 });
  assert.equal(next.run, "r2", "r1 closed (needs owner), never retried");
  assert.match(JSON.stringify(await w.d.stub.entries()), /interrupted before publish/);
});

test("a publish that stays unconfirmed halts everything with the kill switch", async () => {
  const f = fixture(); const w = await cloudWorld(f, { scenario: { statuses: ["FINISHED", "IN_PROGRESS"] } });
  await assert.rejects(w.run({ crash: { after: "publish-requested" } }), /simulated crash/);
  const r = await w.run({ at: AT_1330 });
  assert.equal(r.action, "blocked_uncertain"); assert.equal(r.halted, true);
  assert.ok(await w.d.stub.killReason());
  const next = await w.run({ at: AT_1930 });
  assert.equal(next.action, "refused"); assert.equal(publishes(w), 0);
});

test("independent duplicate guard: a Reel already on Instagram but missing from the ledger halts publishing", async () => {
  const f = fixture(); const w0 = await cloudWorld(f);
  const caption = w0.recs[0].caption.text;
  const w = await cloudWorld(f, { scenario: { existing: [{ caption }] } });
  const r = await w.run();
  assert.equal(r.action, "duplicate_found"); assert.equal(r.halted, true);
  assert.equal(containers(w), 0); assert.equal(publishes(w), 0);
});

test("rejected token (401) halts; a full quota fails safely", async () => {
  const f = fixture(); const w = await cloudWorld(f, { scenario: { unauthorized: true } });
  const r = await w.run();
  assert.equal(r.halted, true); assert.match(r.reason, /HTTP 401/); assert.ok(!r.reason.includes(w.meta.token));
  const g = fixture(); const q = await cloudWorld(g, { scenario: { quotaFull: true } });
  assert.equal((await q.run()).action, "failed_safe");
});

test("ledger integrity: an edited row stops publishing and sets the kill switch", async () => {
  const f = fixture(); const w = await cloudWorld(f);
  await w.run();
  const row = w.d.storage.db.prepare("SELECT seq, line FROM ledger WHERE seq = 2").get();
  w.d.storage.db.prepare("UPDATE ledger SET line = ? WHERE seq = 2").run(row.line.replace(/"container_id":"C\d+"/, '"container_id":"C999"'));
  const r = await w.run({ at: AT_1330 });
  assert.equal(r.action, "refused"); assert.equal(r.halted, true); assert.match(r.blockers[0], /ledger integrity/);
});

test("cached chain check: a changed or extra newest entry forces the full check, which refuses the write", async () => {
  const f = fixture(); const w = await cloudWorld(f);
  await w.run();
  const I = w.d.instance;
  I.verify();
  const db = w.d.storage.db, last = db.prepare("SELECT seq, line FROM ledger ORDER BY seq DESC LIMIT 1").get();
  db.prepare("UPDATE ledger SET line = ? WHERE seq = ?").run(last.line.replace("media_publish + read-back", "edited"), last.seq);
  assert.throws(() => I.append({ key: "k", run: "x", event: "owner_reset" }, AT_1330), /ledger integrity check failed: entry \d+: content changed/);
  db.prepare("UPDATE ledger SET line = ? WHERE seq = ?").run(last.line, last.seq);
  db.prepare("INSERT INTO ledger (seq, line) VALUES (?, ?)").run(last.seq + 1, JSON.stringify({ seq: last.seq + 1, at: AT_1330, key: "k", run: "x", event: "published", data: {}, prev: "forged", hash: "f".repeat(64) }));
  assert.throws(() => I.append({ key: "k", run: "x", event: "owner_reset" }, AT_1330), /broken chain/);
});

test("owner reset: refuses unsafe cases, then lets a failed Reel be tried in a later slot", async () => {
  const f = fixture(); const w = await cloudWorld(f, { scenario: { containerError: true } });
  await w.run();
  const reset = (run, reason, at) => w.d.stub.reset({ run, reason, at, campaign: w.camp });
  await assert.rejects(reset("r1", "", AT_1330), /reason is required/);
  await assert.rejects(reset("r2", "checked Instagram", AT_1330), /no attempts/);
  const ok = await reset("r1", "checked Instagram: not posted", AT_1330);
  assert.equal(ok.previous_state, "failed_needs_owner");
  w.meta.scenario.containerError = false;
  assert.equal((await w.run({ at: AT_1330 })).run, "r1");
  await assert.rejects(reset("r1", "try again please", AT_1930), /already published/);
});

test("Meta-changing steps never retry automatically; read steps may", async () => {
  const f = fixture(); const w = await cloudWorld(f);
  const { steps } = await w.run();
  for (const s of ["begin-attempt", "create-container", "publish-requested", "publish", "container-status"]) assert.equal(steps.configs.get(s).retries.limit, 0, s);
  assert.ok(steps.configs.get("quota").retries.limit > 0);
});

test("admin API: token required, no publish route, dry run changes nothing, imports only into an empty ledger", async () => {
  const f = fixture(); const w = await cloudWorld(f);
  const call = (path, init = {}, token = w.env.ADMIN_TOKEN) => admin(new Request(`https://w${path}`, { ...init, headers: { authorization: `Bearer ${token}`, ...(init.headers ?? {}) } }), w.env, () => new Date(AT_0900));
  assert.equal((await admin(new Request("https://w/status"), w.env)).status, 401);
  assert.equal((await call("/status", {}, "wrong".repeat(10))).status, 401);
  assert.equal((await call("/publish", { method: "POST" })).status, 404);
  assert.equal((await call("/run-slot", { method: "POST" })).status, 404);
  const dry = await (await call("/dry-run?at=2026-12-01T03:31:00Z")).json();
  assert.equal(dry.result.next.run, "r1"); assert.equal(w.meta.calls.length, 0); assert.equal((await w.d.stub.entries()).length, 0);
  const bad = signed(buildApproval(f.cfg, "r1", { root: f.root, checkPackage: f.checkPackage })); bad.signature.value = "0".repeat(64);
  assert.equal((await call("/approvals", { method: "POST", body: JSON.stringify(bad) })).status, 400);
  assert.equal((await call("/kill", { method: "POST", body: JSON.stringify({ reason: "test" }) })).status, 200);
  assert.equal((await w.run()).action, "refused");
  assert.equal((await call("/kill/clear", { method: "POST", body: JSON.stringify({ reason: "checked" }) })).status, 200);
  await w.run({ at: AT_1330 });
  assert.equal((await call("/import-ledger", { method: "POST", body: "" })).status, 400, "ledger not empty");
  const status = await (await call("/status")).json();
  assert.equal(status.ledger_chain.ok, true); assert.equal(status.published, 1);
  const env2 = { ...w.env, ADMIN_TOKEN: "" };
  assert.equal((await admin(new Request("https://w/status"), env2)).status, 503);
});
