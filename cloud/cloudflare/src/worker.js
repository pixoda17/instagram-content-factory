// Cloudflare Worker entry: cron -> one Workflow instance per slot -> one Durable Object holding the ledger.
// Phase 2: deployable with PUBLISHING_LIVE="false" (cannot publish). Bindings and secrets it expects (see wrangler.example.jsonc and README.md):
//   STATE (Durable Object PublisherStateDO), SLOT_WORKFLOW (Workflow SlotWorkflow), MEDIA (R2 bucket, private)
//   vars:    PUBLISHING_LIVE ("false" until the owner switches over), PROBE_ENABLED ("false" except during the container test)
//   secrets: IG_ACCESS_TOKEN, IG_USER_ID, SIGNING_KEYS (JSON {"key-id":"secret"}), ADMIN_TOKEN,
//            R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY
import { DurableObject, WorkflowEntrypoint } from "cloudflare:workers";
import { PublisherState } from "./state.js";
import { runSlotWorkflow, plan, replay, NO_RETRY } from "./workflow.js";
import { currentSlot, localParts, liveBlockers } from "./campaign.js";
import { openCampaign, recordReasons, storageReasons } from "./approval.js";
import { createMetaClient } from "./meta.js";
import { presignR2 } from "./presign.js";
import { stateByKey, verifyChain } from "./ledger.js";
import { safeEqual } from "./hash.js";

export const LINK_SECONDS = 3600;
const keysOf = (env) => { try { return JSON.parse(env.SIGNING_KEYS ?? "{}"); } catch { return {}; } };
const stub = (env) => env.STATE.getByName("creamstack-publisher");

export function r2Media(env, now = () => new Date()) {
  return {
    async head(key) {
      const o = await env.MEDIA.head(key);
      if (!o) return null;
      const sum = o.checksums?.sha256;
      return { size: o.size, sha256: sum ? [...new Uint8Array(sum)].map((b) => b.toString(16).padStart(2, "0")).join("") : null };
    },
    link: (key) => presignR2({ accountId: env.R2_ACCOUNT_ID, bucket: env.R2_BUCKET, key, accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY, expires: LINK_SECONDS, now: now() }),
  };
}

/** Durable Object: every method is synchronous inside, so each call is atomic. */
export class PublisherStateDO extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.core = new PublisherState(ctx.storage.sql, ctx.storage).init(); }
  entries() { return this.core.entries(); }
  verify() { return this.core.verify(); }
  append(ev, at) { return this.core.append(ev, at); }
  gate(entries, c, slot, date) { return this.core.gate(entries, c, slot, date); }
  planCandidates(a) { return this.core.planCandidates({ ...a, keys: keysOf(this.env) }); }
  pending() { return this.core.pending(); }
  stateOf(key) { return this.core.stateOf(key); }
  beginAttempt(a) { return this.core.beginAttempt(a); }
  fail(a) { return this.core.fail(a); }
  markOnce(name, at) { return this.core.markOnce(name, at); }
  recordSlot(r, o) { return this.core.recordSlot(r, o); }
  slotReports(d) { return this.core.slotReports(d); }
  killReason() { return this.core.killReason(); }
  kill(reason, at) { return this.core.kill(reason, at); }
  clearKill(reason, at) { return this.core.clearKill(reason, at); }
  getApproval(run) { return this.core.getApproval(run); }
  putApproval(signed, at) { return this.core.putApproval(signed, keysOf(this.env), at); }
  getCampaignSigned() { return this.core.getRecord("campaign"); }
  putCampaign(signed, at) { return this.core.putCampaign(signed, keysOf(this.env), at); }
  importLedger(text) { return this.core.importLedger(text); }
  exportLedger() { return this.core.exportLedger(); }
  reset(a) { return this.core.reset(a); }
  importShadow(text) { return this.core.importShadow(text); }
  recordProbe(id, data) { this.core.kvSet(`probe:${id}`, JSON.stringify(data)); return { recorded: id }; }
  getProbe(id) { const v = this.core.kvGet(`probe:${id}`); return v ? JSON.parse(v) : null; }
}

export async function loadCampaign(env) {
  const signed = await stub(env).getCampaignSigned();
  if (!signed) throw new Error("no campaign bundle uploaded");
  return openCampaign(signed, keysOf(env));
}

/** Workflow: one slot. Uses real time (a late start outside the window publishes nothing: no catch-up). */
export class SlotWorkflow extends WorkflowEntrypoint {
  async run(event, step) {
    const env = this.env;
    const campaign = await step.do("load-campaign", NO_RETRY, () => loadCampaign(env));
    let meta = null;
    try { meta = createMetaClient({ token: env.IG_ACCESS_TOKEN, igUserId: env.IG_USER_ID, version: campaign.api?.version }); } catch { meta = null; }
    return runSlotWorkflow({ step, clock: () => new Date(), env, campaign, state: stub(env), meta, media: r2Media(env), keys: keysOf(env), scheduledTime: event?.payload?.scheduled_time ?? null });
  }
}

/** Instance id per campaign/date/slot: a second firing for the same slot cannot start a second instance. */
export function instanceId(c, now) {
  const slot = currentSlot(c, now);
  if (slot === null) return null;
  return `${c.campaign_id}-${localParts(now, c.utc_offset_minutes).date}-${c.slots[slot].replace(":", "")}`;
}

async function scheduled(controller, env) {
  const c = await loadCampaign(env).catch(() => null);
  if (!c) return { started: false, reason: "no valid campaign bundle" };
  const id = instanceId(c, new Date(controller.scheduledTime));
  if (!id) return { started: false, reason: "not a slot" };
  try { await env.SLOT_WORKFLOW.create({ id, params: { scheduled_time: new Date(controller.scheduledTime).toISOString() } }); return { started: true, id }; }
  catch (e) { if (/already exists|duplicate/i.test(e.message)) return { started: false, reason: `instance ${id} already exists` }; throw e; }
}

// ---- admin API (owner only). There is deliberately NO route that publishes. ---------------------------------------
const json = (status, body) => new Response(JSON.stringify(body, null, 2), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

export async function admin(request, env, now = () => new Date(), deps = {}) {
  if (!env.ADMIN_TOKEN || env.ADMIN_TOKEN.length < 32) return json(503, { error: "admin disabled (ADMIN_TOKEN not set)" });
  const auth = request.headers.get("authorization") ?? "";
  if (!safeEqual(auth, `Bearer ${env.ADMIN_TOKEN}`)) return json(401, { error: "unauthorized" });
  const url = new URL(request.url), s = stub(env), at = now().toISOString();
  const body = async () => { try { return await request.json(); } catch { return null; } };
  try {
    const route = `${request.method} ${url.pathname}`;
    if (route === "GET /status") {
      const c = await loadCampaign(env).catch((e) => ({ error: e.message }));
      const entries = await s.entries();
      const states = [...stateByKey(entries).values()].map(({ run, state, attempts, permalink }) => ({ run, state, attempts, permalink }));
      return json(200, { campaign: c.campaign_id ?? c, live_blockers: c.error ? [c.error] : liveBlockers(c, env, await s.killReason()), ledger_chain: verifyChain(entries), events: entries.length, published: states.filter((x) => x.state === "published").length, reels: states });
    }
    if (route === "GET /dry-run") {
      const c = await loadCampaign(env);
      const t = new Date(url.searchParams.get("at") ?? at), slot = currentSlot(c, t), { date } = localParts(t, c.utc_offset_minutes);
      return json(200, { at: t.toISOString(), slot: slot === null ? null : c.slots[slot], live_blockers: liveBlockers(c, env, await s.killReason()), result: slot === null ? { action: "no_slot" } : await plan({ state: s, campaign: c, media: r2Media(env, now), keys: keysOf(env), slot, date }) });
    }
    if (route === "GET /report") return json(200, await s.slotReports(url.searchParams.get("date") ?? at.slice(0, 10)));
    if (route === "GET /ledger") return new Response(await s.exportLedger(), { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
    if (route === "POST /kill") { const b = await body(); return json(200, { kill: await s.kill(b?.reason ?? "owner stop", at) }); }
    if (route === "POST /kill/clear") { const b = await body(); if (!b?.reason) return json(400, { error: "reason required" }); return json(200, await s.clearKill(b.reason, at)); }
    if (route === "POST /campaign") return json(200, await s.putCampaign(await body(), at));
    if (route === "POST /approvals") return json(200, await s.putApproval(await body(), at));
    if (route === "POST /reset") { const b = await body(); return json(200, await s.reset({ run: b?.run, reason: b?.reason, at, campaign: await loadCampaign(env) })); }
    if (route === "POST /import-ledger") return json(200, await s.importLedger(await request.text()));
    // ---- Phase 2: shadow mode (read-only replay against a mirror of the Windows ledger) ----
    if (route === "POST /shadow/ledger") return json(200, await s.importShadow(await request.text()));
    if (route === "GET /shadow/replay") {
      const c = await loadCampaign(env), date = url.searchParams.get("date") ?? at.slice(0, 10);
      return json(200, { date, slots: await replay({ state: s, campaign: c, media: r2Media(env, now), date }) });
    }
    // ---- Phase 2: container-only probe. Creates a Reels container that Meta fills from the private R2 link and
    // reports its processing status. This code path has NO publish call; the container expires unpublished.
    if (route === "POST /probe/container") {
      if (env.PROBE_ENABLED !== "true") return json(403, { error: 'probe disabled (set PROBE_ENABLED="true" for the test, then back to "false")' });
      const b = await body(), c = await loadCampaign(env), signed = b?.run ? await s.getApproval(b.run) : null;
      if (!signed) return json(400, { error: "no signed approval record for that run" });
      const media = r2Media(env, now);
      const reasons = [...recordReasons(signed, { campaign: c, keys: keysOf(env), entry: null }), ...storageReasons(signed.record, await media.head(signed.record.video.r2_key))];
      if (reasons.length) return json(400, { error: "record or stored video not valid", reasons });
      const full = deps.meta ?? createMetaClient({ token: env.IG_ACCESS_TOKEN, igUserId: env.IG_USER_ID, version: c.api?.version });
      const probe = { createReelContainer: full.createReelContainer, containerStatus: full.containerStatus }; // nothing else is reachable
      const cnt = await probe.createReelContainer({ caption: signed.record.caption.text, videoUrl: await media.link(signed.record.video.r2_key), thumbOffsetMs: signed.record.cover.thumb_offset_ms });
      await s.recordProbe(cnt.id, { run: b.run, created_at: at, published: false });
      return json(200, { container_id: cnt.id, note: "container only; it is never published and expires" });
    }
    if (route === "GET /probe/status") {
      const id = url.searchParams.get("id") ?? "", rec = await s.getProbe(id);
      if (!rec) return json(404, { error: "not a probe container" });
      const full = deps.meta ?? createMetaClient({ token: env.IG_ACCESS_TOKEN, igUserId: env.IG_USER_ID });
      return json(200, { container_id: id, ...rec, status: await full.containerStatus(id) });
    }
    return json(404, { error: "no such route" });
  } catch (e) { return json(400, { error: String(e.message).split(env.IG_ACCESS_TOKEN || "\u0000").join("[REDACTED]") }); }
}

export default {
  async scheduled(controller, env, ctx) { ctx.waitUntil(scheduled(controller, env)); },
  fetch: (request, env) => admin(request, env),
  _scheduled: scheduled, // exported for tests
};
