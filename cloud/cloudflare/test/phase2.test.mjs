// Phase 2 additions: container-only probe, shadow replay vs Windows, cron punctuality, owner upload tool.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

import * as W from "../../../tools/publish/ledger.mjs";
import { runSlot } from "../../../tools/publish/publisher.mjs";
import { createClient } from "../../../tools/publish/meta-client.mjs";
import { startMockGraph } from "../../../tools/publish/mock-graph.mjs";
import { admin } from "../src/worker.js";
import { createMetaClient } from "../src/meta.js";
import { buildApproval } from "../tools/records.mjs";
import { buildUpload } from "../tools/upload-video.mjs";
import { compareShadow } from "../tools/owner.mjs";
import { signed } from "./harness.mjs";
import { fixture, cloudWorld, AT_0900, AT_1330, AT_1930 } from "./fixture.mjs";

const call = (w, path, init = {}, deps = {}) => admin(new Request(`https://w${path}`, { ...init, headers: { authorization: `Bearer ${w.env.ADMIN_TOKEN}`, ...(init.headers ?? {}) } }), w.env, () => w.clk.now(), deps);

test("container-only probe: off by default; when on it creates a container from the private link and can never publish", async () => {
  const f = fixture(); const w = await cloudWorld(f, { live: false });
  const meta = w.meta.client(createMetaClient);
  assert.equal((await call(w, "/probe/container", { method: "POST", body: JSON.stringify({ run: "r1" }) }, { meta })).status, 403);
  w.env.PROBE_ENABLED = "true";
  const res = await call(w, "/probe/container", { method: "POST", body: JSON.stringify({ run: "r1" }) }, { meta });
  assert.equal(res.status, 200);
  const { container_id } = await res.json();
  const st = await (await call(w, `/probe/status?id=${container_id}`, {}, { meta })).json();
  assert.equal(st.status.status_code, "FINISHED"); assert.equal(st.published, false);
  assert.equal(w.meta.containers.get(container_id).fetched, 200, "Meta fetched the video through the signed link");
  assert.equal(w.meta.calls.filter((c) => c.path.endsWith("/media_publish")).length, 0, "no publish call exists on this path");
  assert.equal((await w.d.stub.entries()).length, 0, "the publish ledger is untouched");
  assert.equal((await call(w, "/probe/status?id=C999", {}, { meta })).status, 404, "only probe containers can be queried");
  w.r2.objects.delete(w.recs[1].video.r2_key);
  assert.equal((await call(w, "/probe/container", { method: "POST", body: JSON.stringify({ run: "r2" }) }, { meta })).status, 400, "stored video must match");
});

// Windows decides with real time; to replay, its exact events are re-written at the simulated slot times (a valid,
// Windows-format chain written by the Windows appendEvent).
async function windowsLedgerAt(f, times, scenario = {}) {
  const mock = await startMockGraph({ scenario });
  try {
    const client = createClient({ token: mock.token, igUserId: mock.igUserId, graphHost: mock.base, uploadHost: mock.base, version: f.cfg.api.version, timeoutMs: f.cfg.api.timeout_ms });
    const marks = [];
    for (const t of times) {
      const before = W.readLedger(join(f.root, f.cfg.files.ledger)).length;
      await runSlot({ cfg: f.cfg, factoryCfg: { publishing: { mode: "scheduled", live_enabled: true } }, root: f.root, client, now: new Date(t), evalOpts: { checkPackage: f.checkPackage } });
      marks.push([before, t]);
    }
    const real = W.readLedger(join(f.root, f.cfg.files.ledger));
    const out = join(mkdtempSync(join(tmpdir(), "shadow-")), "ledger.jsonl");
    real.forEach((e, i) => { const t = [...marks].reverse().find(([n]) => i >= n)[1]; W.appendEvent(out, { key: e.key, run: e.run, event: e.event, data: e.data }, new Date(Date.parse(t) + i * 1000)); });
    return { file: out, entries: W.readLedger(out) };
  } finally { await mock.close(); }
}

for (const [name, scenario, cScenario] of [["normal day", {}, {}], ["container error at 09:00", { containerError: true }, {}]]) {
  test(`shadow replay agrees with what Windows attempted: ${name}`, { timeout: 60000 }, async () => {
    const f = fixture();
    const win = await windowsLedgerAt(f, [AT_0900, AT_1330, AT_1930], scenario);
    const same = await cloudWorld(f, { live: false, scenario: cScenario }); // the same packages, so keys match
    const imp = await (await call(same, "/shadow/ledger", { method: "POST", body: (await import("node:fs")).readFileSync(win.file, "utf8") })).json();
    assert.equal(imp.mirrored, win.entries.length);
    const rep = await (await call(same, "/shadow/replay?date=2026-12-01")).json();
    const rows = compareShadow(rep.slots, win.entries, "2026-12-01");
    assert.ok(rows.every((r) => r.match), JSON.stringify(rows));
    assert.deepEqual(rows.map((r) => r.windows_attempted), ["r1", "r2", "r3"]);
    assert.equal((await same.d.stub.entries()).length, 0, "the real (cloud) ledger is untouched by shadow mode");
  });
}

test("every slot report records the cron's scheduled time and the real start delay", async () => {
  const f = fixture(); const w = await cloudWorld(f, { live: false });
  const { createMetaClient: mk } = await import("../src/meta.js");
  const { runSlotWorkflow } = await import("../src/workflow.js");
  const { Steps, KEYS } = await import("./harness.mjs");
  const { r2Media } = await import("../src/worker.js");
  const r = await runSlotWorkflow({ step: new Steps({ clk: w.clk }), clock: w.clk.now, env: w.env, campaign: w.camp, state: w.d.stub, meta: w.meta.client(mk), media: r2Media(w.env, w.clk.now), keys: KEYS, scheduledTime: "2026-12-01T03:30:00.000Z" });
  assert.equal(r.action, "refused"); assert.equal(r.start_delay_s, 60);
  const rep = await w.d.stub.slotReports("2026-12-01");
  assert.equal(rep[0].scheduled_time, "2026-12-01T03:30:00.000Z"); assert.equal(rep[0].start_delay_s, 60);
});

test("upload tool: signed PUT with the SHA-256 checksum; refuses a video that differs from the signed record", () => {
  const f = fixture();
  const build = mkdtempSync(join(tmpdir(), "build-")); mkdirSync(join(build, "approvals"));
  const rec = buildApproval(f.cfg, "r1", { root: f.root, checkPackage: f.checkPackage });
  writeFileSync(join(build, "approvals", "r1.signed.json"), JSON.stringify(signed(rec)));
  const env = { R2_ACCOUNT_ID: "acct", R2_BUCKET: "creamstack-reels", R2_UPLOAD_ACCESS_KEY_ID: "AK", R2_UPLOAD_SECRET_ACCESS_KEY: "s".repeat(40) };
  const u = buildUpload({ run: "r1", root: f.root, build, env, now: new Date("2026-12-01T00:00:00Z") });
  assert.equal(u.url, `https://acct.r2.cloudflarestorage.com/creamstack-reels/${rec.video.r2_key.split("/").map(encodeURIComponent).join("/")}`);
  assert.equal(Buffer.from(u.headers["x-amz-checksum-sha256"], "base64").toString("hex"), rec.video.sha256);
  assert.match(u.headers.authorization, /SignedHeaders=content-type;host;x-amz-checksum-sha256;x-amz-content-sha256;x-amz-date,/);
  assert.ok(!JSON.stringify(u.headers).includes("s".repeat(40)), "secret never in headers");
  writeFileSync(join(f.root, "content", "r1", "output", "reel.mp4"), Buffer.from("different video"));
  assert.throws(() => buildUpload({ run: "r1", root: f.root, build, env }), /does not match the signed fingerprint/);
  assert.throws(() => buildUpload({ run: "r1", root: f.root, build, env: {} }), /does not match|is not set/);
});

test("shadow compare: a different choice is reported as a mismatch with the cloud's reasons", () => {
  const rows = compareShadow([{ slot: "09:00", would: { action: "nothing_eligible", skipped: [{ run: "r1", reasons: ["no signed approval record for this Reel yet"] }] } }],
    [{ event: "attempt_started", run: "r1", data: { date: "2026-12-01", slot: "09:00" } }], "2026-12-01");
  assert.equal(rows[0].match, false); assert.match(rows[0].note, /no signed approval record/);

});
