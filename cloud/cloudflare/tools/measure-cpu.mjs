#!/usr/bin/env node
// CPU per Worker operation against a realistic END-OF-CAMPAIGN state (30 signed Reels, 27 already published, ~360
// ledger events), offline. Workers Free allows 10 ms CPU per invocation and per Workflow step; waiting on the network
// does not count. Measured in Node (same V8 engine) as ELAPSED time with the high-resolution timer: every fake service
// answers in-process with no waiting, so elapsed time >= CPU time (an upper bound). process.cpuUsage() is not used:
// on Windows it only ticks every ~15.6 ms. The Durable Object runs in-process here, so step figures INCLUDE its work.
//   node --import ./cloud/cloudflare/test/register.mjs cloud/cloudflare/tools/measure-cpu.mjs [--iterations 30]
import { writeFileSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { performance } from "node:perf_hooks";
import { createHash } from "node:crypto";
import { clock, FakeR2, FakeMeta, Steps, makeEnv, signed, KEYS } from "../test/harness.mjs";
import { runSlotWorkflow } from "../src/workflow.js";
import { createMetaClient } from "../src/meta.js";
import worker, { r2Media, admin } from "../src/worker.js";
import { idempotencyKey } from "../src/ledger.js";
import { APPROVAL_SCHEMA, CAMPAIGN_SCHEMA, checkApproval } from "../src/approval.js";
import { presignR2 } from "../src/presign.js";
import { BUILD } from "./records.mjs";

const LIMIT_MS = 10;

async function world() {
  const clk = clock("2026-12-06T08:01:00Z"), r2 = new FakeR2({ clk });
  const { env, do: d } = makeEnv({ r2, live: true });
  const days = Array.from({ length: 10 }, (_, i) => new Date(Date.UTC(2026, 10, 27 + i)).toISOString().slice(0, 10));
  const entries = days.flatMap((date) => [1, 2, 3].map((slot) => ({ date, slot, letter: "ABC"[slot - 1], title: `T ${date} ${slot}`, run: `${date}-reel-${slot}` })));
  const camp = { schema: CAMPAIGN_SCHEMA, campaign_id: "campaign-2026-11-27", timezone: "Asia/Kolkata", utc_offset_minutes: 330, start_date: days[0], end_date: days.at(-1), slots: ["09:00", "13:30", "19:30"], slot_window_minutes: 20, max_per_day: 3, max_attempts_per_reel: 1, require_owner_approval: true, default_caption_variant: "C", api: { version: "v27.0", status_poll_seconds: 60, status_poll_max: 5 }, dry_run: false, publisher_host: "cloudflare", entries };
  await d.stub.putCampaign(signed(camp), clk.now().toISOString());
  const caption = (run) => `38% of big purchases end in no decision: ${run}\n\n→ A realistic caption length for the campaign, with a source line and a call to action to save it.\n\nSource: VML (as reported)\n\nSave this for your next pipeline review.\n\n#b2bsales #b2bmarketing #salestips #b2bbuying #salesstrategy #marketingstrategy #buyerjourney #creamstack`;
  for (const [i, e] of entries.entries()) {
    const bytes = Buffer.alloc(2048, i), vsha = createHash("sha256").update(bytes).digest("hex"), text = caption(e.run);
    const rec = { schema: APPROVAL_SCHEMA, campaign_id: camp.campaign_id, run: e.run, calendar: { date: e.date, letter: e.letter }, created_at: "2026-11-27T00:00:00Z",
      video: { r2_key: `${camp.campaign_id}/${e.run}/${vsha}.mp4`, sha256: vsha, bytes: bytes.length, duration_s: 31 }, cover: { sha256: "c".repeat(64), time_s: 3.9, thumb_offset_ms: 3900 },
      caption: { variant: "C", text, sha256: createHash("sha256").update(text).digest("hex"), approved_sha256: "a".repeat(64) },
      approval: { status: "approved", owner_quote: "Publish all three", caption_variant: "C", approval_md_sha256: "b".repeat(64) },
      checks: { status: "approved", production_complete: true, items: Array.from({ length: 10 }, (_, k) => ({ name: `check ${k}`, status: "pass" })), commercial_voice: { ok: true, detail: "Dan, paid plan" } } };
    await d.stub.putApproval(signed(rec), "2026-11-27T00:00:00Z");
    r2.put(rec.video.r2_key, bytes);
    if (i < 27) { // already published: the full Windows event sequence per Reel
      const key = idempotencyKey(camp.campaign_id, e.run, vsha), at = new Date(Date.UTC(2026, 10, 27, 3, 30) + i * 3600000).toISOString();
      for (const [event, data] of [["attempt_started", { date: e.date, slot: camp.slots[e.slot - 1], calendar: `${e.date} ${e.letter}`, video_sha256: vsha, caption_variant: "C", caption_start: text.slice(0, 60) }], ["container_created", { container_id: `C${i}` }], ["uploaded", { bytes: 80000000 }], ["container_status", { status_code: "FINISHED" }], ["publish_requested", { container_id: `C${i}` }], ["published", { media_id: `M${i}`, permalink: `https://www.instagram.com/reel/M${i}/`, timestamp: at, confirmed_by: "media_publish + read-back" }]])
        d.instance.append({ key, run: e.run, event, data }, at);
    }
  }
  for (let i = 0; i < 198; i++) d.instance.append({ key: "x".repeat(24), run: "history-padding", event: "container_status", data: { status_code: "FINISHED" } }, "2026-11-30T00:00:00.000Z"); // ledger grows to ~360 lines
  return { clk, r2, env, d, camp, meta: new FakeMeta({ r2, clk }) };
}

// Time spent inside Durable Object methods is booked to "DO <method>" and SUBTRACTED from the Worker figure: on
// Cloudflare the Durable Object is a separate invocation with its own CPU budget. Argument/result copying (RPC
// serialisation) stays on the Worker side (conservative).
const doClock = { ms: 0 };
function timedStub(instance, sink) {
  return new Proxy({}, { get: (_, name) => async (...args) => {
    const a = args.map((x) => structuredClone(x)), t0 = performance.now();
    let r;
    try { r = await instance[name](...a); } finally { const dt = performance.now() - t0; doClock.ms += dt; (sink[`DO ${name}`] ??= []).push({ cpu: dt }); }
    return structuredClone(r);
  } });
}

class TimedSteps extends Steps {
  constructor(o, sink) { super(o); this.sink = sink; }
  async do(name, opts, fn) {
    if (typeof opts === "function") { fn = opts; opts = {}; }
    return super.do(name, opts, async () => {
      const t0 = performance.now(), d0 = doClock.ms;
      try { return await fn(); } finally { (this.sink[`step ${name.replace(/-\d+$/, "-N")}`] ??= []).push({ cpu: performance.now() - t0 - (doClock.ms - d0) }); }
    });
  }
}

async function timeIt(sink, name, fn) { const t0 = performance.now(), d0 = doClock.ms; const v = await fn(); (sink[name] ??= []).push({ cpu: performance.now() - t0 - (doClock.ms - d0) }); return v; }

export async function measure({ iterations = 30 } = {}) {
  const sink = {};
  let ledgerLines = 0;
  for (let i = 0; i < iterations; i++) {
    const w = await world();
    ledgerLines = (await w.d.stub.entries()).length;
    const state = timedStub(w.d.instance, sink);
    w.env.STATE = { getByName: () => state };
    const steps = new TimedSteps({ clk: w.clk }, sink);
    const r = await runSlotWorkflow({ step: steps, clock: w.clk.now, env: w.env, campaign: w.camp, state, meta: w.meta.client(createMetaClient), media: r2Media(w.env, w.clk.now), keys: KEYS });
    if (r.action !== "published") throw new Error(`measurement run did not publish: ${r.action}`);
    await timeIt(sink, "cron handler (scheduled)", () => worker._scheduled({ scheduledTime: Date.parse("2026-12-06T08:00:00Z") + i }, w.env));
    const auth = { authorization: `Bearer ${w.env.ADMIN_TOKEN}` };
    await timeIt(sink, "admin GET /status", () => admin(new Request("https://w/status", { headers: auth }), w.env));
    await timeIt(sink, "admin GET /dry-run", () => admin(new Request("https://w/dry-run?at=2026-12-06T13:59:00Z", { headers: auth }), w.env));
    await state.verify();
    await state.append({ key: "y".repeat(24), run: "m", event: "owner_reset", data: { reason: "measure" } }, "2026-12-06T09:00:00.000Z");
    const rec = w.d.instance.getApproval(w.camp.entries[29].run);
    await timeIt(sink, "approval check (signature + fingerprints)", () => checkApproval(rec, { campaign: w.camp, keys: KEYS, entry: w.camp.entries[29], videoHead: { size: rec.record.video.bytes, sha256: rec.record.video.sha256 } }));
    await timeIt(sink, "private link (SigV4)", () => presignR2({ accountId: "a", bucket: "b", key: rec.record.video.r2_key, accessKeyId: "k", secretAccessKey: "s".repeat(40) }));
  }
  const stats = Object.entries(sink).map(([op, xs]) => {
    const warm = xs.slice(1).map((x) => x.cpu).sort((a, b) => a - b);
    const pick = (q) => (warm.length ? warm[Math.min(warm.length - 1, Math.floor(q * warm.length))] : xs[0].cpu);
    return { operation: op, cold_ms: +xs[0].cpu.toFixed(2), warm_p50_ms: +pick(0.5).toFixed(2), warm_p95_ms: +pick(0.95).toFixed(2), warm_max_ms: +(warm.at(-1) ?? xs[0].cpu).toFixed(2), samples: xs.length, under_limit: pick(0.95) < LIMIT_MS };
  });
  return { measured_at: new Date().toISOString(), method: "elapsed time with in-process fakes (upper bound of CPU); Worker figures exclude time inside Durable Object methods, listed separately as 'DO <method>'", node: process.version, iterations, ledger_lines: ledgerLines, limit_ms: LIMIT_MS, stats };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const a = process.argv.slice(2), n = Number(a[a.indexOf("--iterations") + 1]) || 30;
  const rep = await measure({ iterations: n });
  mkdirSync(BUILD, { recursive: true });
  writeFileSync(join(BUILD, "cpu-report.json"), JSON.stringify(rep, null, 2) + "\n");
  console.log(`CPU upper bound per operation (ms, elapsed in-process), ${rep.iterations} runs, ledger ${rep.ledger_lines} lines, limit ${rep.limit_ms} ms (Workers Free)`);
  console.log("operation".padEnd(44) + "cold".padStart(7) + "p50".padStart(7) + "p95".padStart(7) + "max".padStart(7) + "  ok");
  for (const s of rep.stats) console.log(s.operation.padEnd(44) + String(s.cold_ms).padStart(7) + String(s.warm_p50_ms).padStart(7) + String(s.warm_p95_ms).padStart(7) + String(s.warm_max_ms).padStart(7) + `  ${s.under_limit ? "yes" : "NO"}`);
}
