// Scheduled Instagram publisher for the campaign (run by the OWNER's scheduler, never by Claude).
//   node tools/publish/publisher.mjs status                 what is due, what is eligible and why not (no network)
//   node tools/publish/publisher.mjs dry-run [--at <ISO>]   the next slot's Reel and the exact calls it would make (no network)
//   node tools/publish/publisher.mjs report [--date D]      what happened in each slot of a day (incl. failed slots, halts)
//   node --env-file=.env tools/publish/publisher.mjs check-token   read-only: account + publishing quota
//   node --env-file=.env tools/publish/publisher.mjs run-slot      publish the Reel due in the current slot (LIVE)
//   node --env-file=.env tools/publish/publisher.mjs verify        resolve unconfirmed publishes against Instagram
//   node --env-file=.env tools/publish/publisher.mjs insights      collect due performance metrics (read-only)
//   node tools/publish/publisher.mjs reset --run <run> --reason "<why>"   OWNER ONLY, after checking Instagram: lets a
//       failed or interrupted Reel be tried again (appends an owner_reset event; refuses published/uncertain Reels)
// Live publishing needs ALL of: factory publishing.mode "scheduled" + live_enabled true, campaign dry_run false,
// no kill-switch file, and IG_ACCESS_TOKEN / IG_USER_ID in the environment.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { PROJECT_ROOT, readJson } from "../lib/schemas.mjs";
import { loadCampaign, currentSlot, localParts, liveBlockers, slotInstant } from "./campaign.mjs";
import { readLedger, verifyChain, appendEvent, stateByKey, countedOnDate, idempotencyKey } from "./ledger.mjs";
import { nextEligible, campaignEntries, evaluate } from "./eligibility.mjs";
import { createClient, MetaError } from "./meta-client.mjs";
import { checkToken } from "./check-token.mjs";

const fileSha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const isoTs = (t) => (t ? new Date(String(t).replace(/([+-]\d\d)(\d\d)$/, "$1:$2")).toISOString() : null);
const realSleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
/**
 * An attempt with no end event is either still running or was interrupted (Ctrl+C, crash, power loss). Older than
 * this, no run can still be alive (upload limit 20 min + status polling + publish), so it was interrupted.
 */
export const STALE_ATTEMPT_MS = 45 * 60000;

/** Record a confirmed publish (media read back from Instagram). */
async function confirm(client, ledgerFile, key, run, mediaId, how) {
  const m = await client.media(mediaId);
  appendEvent(ledgerFile, { key, run, event: "published", data: { media_id: m.id, permalink: m.permalink ?? null, timestamp: isoTs(m.timestamp), confirmed_by: how } });
  return m;
}

/** Resolve every unconfirmed publish. Returns { resolved, still_uncertain }. Never publishes. */
export async function verifyUncertain({ cfg, client, root = PROJECT_ROOT, now = new Date() }) {
  const ledgerFile = join(root, cfg.files.ledger);
  const out = { resolved: [], still_uncertain: [] };
  for (const s of stateByKey(readLedger(ledgerFile)).values()) {
    // Interrupted before "publish_requested": media_publish is only ever called after that event is written, so
    // this Reel was provably never published. Close the attempt and hand it to the owner (never retried automatically).
    if (s.state === "in_progress" && now - Date.parse(s.started_at) > STALE_ATTEMPT_MS) {
      const reason = `interrupted before publish (started ${s.started_at}; no publish request was sent)`;
      appendEvent(ledgerFile, { key: s.key, run: s.run, event: "attempt_failed", data: { safe_to_retry: true, reason } });
      appendEvent(ledgerFile, { key: s.key, run: s.run, event: "failed_needs_owner", data: { reason } });
      out.resolved.push(s.key); continue;
    }
    if (s.state !== "publish_uncertain") continue;
    if (!s.container_id) { appendEvent(ledgerFile, { key: s.key, run: s.run, event: "attempt_failed", data: { safe_to_retry: true, reason: "no container was created" } }); out.resolved.push(s.key); continue; }
    const st = await client.containerStatus(s.container_id);
    if (st.status_code === "PUBLISHED") {
      const caption = readLedger(ledgerFile).find((e) => e.key === s.key && e.event === "attempt_started")?.data.caption_start ?? "";
      const recent = (await client.recentMedia(25)).data ?? [];
      const hit = recent.find((m) => (m.caption ?? "").startsWith(caption));
      if (hit) { await confirm(client, ledgerFile, s.key, s.run, hit.id, "verify: container PUBLISHED + caption match"); out.resolved.push(s.key); }
      else out.still_uncertain.push({ key: s.key, reason: "container PUBLISHED but the media was not found in recent posts" });
    } else if (["FINISHED", "ERROR", "EXPIRED"].includes(st.status_code)) {
      appendEvent(ledgerFile, { key: s.key, run: s.run, event: "attempt_failed", data: { safe_to_retry: true, reason: `container ${st.status_code}: publish was not applied` } });
      out.resolved.push(s.key);
    } else out.still_uncertain.push({ key: s.key, reason: `container ${st.status_code}` });
  }
  return out;
}

/**
 * Owner-only reset after a failed or interrupted attempt, once the owner has checked Instagram. Appends an
 * owner_reset event (the ledger is never edited). Refuses anything that is or may be published, or still running.
 */
export function resetReel({ cfg, run, reason, root = PROJECT_ROOT, now = new Date() }) {
  if (!run) throw new Error("--run <package folder name> is required");
  if (!reason || reason.trim().length < 5) throw new Error('--reason "<why, e.g. checked Instagram: not posted>" is required');
  const video = join(root, "content", run, "output", "reel.mp4");
  if (!existsSync(video)) throw new Error(`no video for ${run}`);
  const ledgerFile = join(root, cfg.files.ledger);
  const entries = readLedger(ledgerFile);
  const chain = verifyChain(entries);
  if (!chain.ok) throw new Error(`ledger integrity: ${chain.problem}`);
  const key = idempotencyKey(cfg.campaign_id, run, fileSha(video));
  const st = stateByKey(entries).get(key);
  if (!st) throw new Error(`${run} has no attempts in the ledger; nothing to reset`);
  if (st.state === "published") throw new Error(`${run} is already published (${st.permalink ?? st.media_id}); never reset`);
  if (st.state === "publish_uncertain") throw new Error(`${run} may have been published; run verify first`);
  if (st.state === "in_progress" && now - Date.parse(st.started_at) <= STALE_ATTEMPT_MS) throw new Error(`${run}: an attempt started at ${st.started_at} may still be running; wait until ${new Date(Date.parse(st.started_at) + STALE_ATTEMPT_MS).toISOString()}`);
  if (st.state === "in_progress" && st.events.includes("publish_requested")) throw new Error(`${run}: a publish request was sent; run verify first`);
  if (st.state === "new") throw new Error(`${run} is not failed; nothing to reset`);
  appendEvent(ledgerFile, { key, run, event: "owner_reset", data: { reason: reason.trim(), previous_state: st.state, previous_attempts: st.attempts } }, now);
  return { action: "reset", run, previous_state: st.state, previous_attempts: st.attempts };
}

/** Publish the Reel due in the current slot, or explain why not. */
export async function runSlot({ cfg, factoryCfg, now = new Date(), root = PROJECT_ROOT, client = null, sleep = realSleep, pick = nextEligible, evalOpts = {} }) {
  const blockers = liveBlockers(cfg, factoryCfg, root);
  if (blockers.length) return { action: "refused", blockers };
  const slot = currentSlot(cfg, now);
  if (slot === null) return { action: "no_slot", detail: `not within ${cfg.slot_window_minutes} min of ${cfg.slots.join(", ")} (${cfg.timezone})` };
  const { date } = localParts(now, cfg.utc_offset_minutes);
  if (date < cfg.start_date || date > cfg.end_date) return { action: "outside_campaign", date };
  const ledgerFile = join(root, cfg.files.ledger);
  const chain = verifyChain(readLedger(ledgerFile));
  if (!chain.ok) return { action: "refused", blockers: [`ledger integrity: ${chain.problem}`] };
  if (!client) throw new Error("no Meta client");

  // Never start a new post while an earlier one is unconfirmed.
  const v = await verifyUncertain({ cfg, client, root, now });
  if (v.still_uncertain.length) return { action: "blocked_uncertain", detail: v.still_uncertain };
  // A recent attempt with no end event: another run may still be uploading, or one was just interrupted. Never move
  // on to the next Reel in that case (27 Nov: Ctrl+C on Reel A, and the re-run started Reel B).
  const open = [...stateByKey(readLedger(ledgerFile)).values()].filter((s) => s.state === "in_progress");
  if (open.length) return { action: "busy", detail: open.map((s) => ({ run: s.run, started_at: s.started_at, resolves_after: new Date(Date.parse(s.started_at) + STALE_ATTEMPT_MS).toISOString() })) };

  const counted = countedOnDate(readLedger(ledgerFile), date, cfg.utc_offset_minutes);
  if (counted >= cfg.max_per_day) return { action: "daily_cap", date, counted };
  if (counted > slot) return { action: "slot_done", date, slot, counted };
  // One Reel per slot window, never a catch-up burst: if a Reel started in this slot today was published (or may have
  // been), the slot is done, however many earlier slots were missed.
  {
    const all = readLedger(ledgerFile), states = stateByKey(all);
    const inSlot = all.filter((e) => e.event === "attempt_started" && e.data?.date === date && e.data?.slot === cfg.slots[slot]).map((e) => e.key);
    if (inSlot.some((k) => ["published", "publish_uncertain"].includes(states.get(k)?.state))) return { action: "slot_done", date, slot, counted };
  }

  const { next, evaluated } = pick(cfg, date, { root, ...evalOpts });
  if (!next) return { action: "nothing_eligible", date, slot, skipped: evaluated.filter((e) => !e.eligible).map((e) => ({ run: e.run, date: e.date, letter: e.letter, reasons: e.reasons })) };
  if (fileSha(next.video) !== next.video_sha256) return { action: "refused", blockers: ["video changed after the eligibility check"] };

  const { key, run } = next;
  appendEvent(ledgerFile, { key, run, event: "attempt_started", data: { date, slot: cfg.slots[slot], calendar: `${next.date} ${next.letter}`, video_sha256: next.video_sha256, caption_variant: next.caption.variant, caption_start: next.caption.text.slice(0, 60) } });
  const fail = (reason, safe) => {
    appendEvent(ledgerFile, { key, run, event: "attempt_failed", data: { safe_to_retry: safe, reason } });
    const st = stateByKey(readLedger(ledgerFile)).get(key);
    if (safe && st.attempts >= cfg.max_attempts_per_reel) appendEvent(ledgerFile, { key, run, event: "failed_needs_owner", data: { reason: `failed ${st.attempts} times; last: ${reason}` } });
    return { action: safe ? "failed_safe" : "publish_uncertain", run, reason };
  };
  try {
    const lim = (await client.publishingLimit()).data?.[0];
    if (lim && lim.config?.quota_total && lim.quota_usage >= lim.config.quota_total) return fail(`publishing quota used (${lim.quota_usage}/${lim.config.quota_total})`, true);
    const c = await client.createReelContainer({ caption: next.caption.text, thumbOffsetMs: next.thumb_offset_ms ?? 0 });
    appendEvent(ledgerFile, { key, run, event: "container_created", data: { container_id: c.id } });
    await client.upload(c.uri, next.video);
    appendEvent(ledgerFile, { key, run, event: "uploaded", data: { bytes: next.size_bytes } });
    let status = null;
    for (let i = 0; i < cfg.api.status_poll_max; i++) {
      status = (await client.containerStatus(c.id)).status_code;
      if (status !== "IN_PROGRESS") break;
      await sleep(cfg.api.status_poll_seconds);
    }
    appendEvent(ledgerFile, { key, run, event: "container_status", data: { status_code: status } });
    if (status !== "FINISHED") return fail(`container ${status ?? "unknown"} (not published)`, true);
    appendEvent(ledgerFile, { key, run, event: "publish_requested", data: { container_id: c.id } });
    let mediaId;
    try { mediaId = (await client.publish(c.id)).id; } catch (e) {
      if (!(e instanceof MetaError) || e.maybeApplied) {
        appendEvent(ledgerFile, { key, run, event: "attempt_failed", data: { safe_to_retry: false, reason: `publish response lost: ${e.message}` } });
        const vv = await verifyUncertain({ cfg, client, root });
        const ok = vv.resolved.includes(key) && stateByKey(readLedger(ledgerFile)).get(key).state === "published";
        return ok ? { action: "published", run, ...pick_(ledgerFile, key), note: "confirmed after a lost response" } : { action: "publish_uncertain", run, reason: e.message };
      }
      return fail(e.message, true);
    }
    await confirm(client, ledgerFile, key, run, mediaId, "media_publish + read-back");
    return { action: "published", run, ...pick_(ledgerFile, key) };
  } catch (e) {
    const st = stateByKey(readLedger(ledgerFile)).get(key);
    if (st.state === "publish_uncertain") return { action: "publish_uncertain", run, reason: e.message };
    return fail(e.message, true);
  }
}
const pick_ = (ledgerFile, key) => { const s = stateByKey(readLedger(ledgerFile)).get(key); return { media_id: s.media_id, permalink: s.permalink, published_at: s.published_at }; };

/**
 * run-slot as the scheduler calls it: every outcome is written to the slot report (failed slots are reported, never
 * skipped silently), and critical errors HALT the campaign by creating the kill-switch file with the reason. The
 * owner removes that file after fixing the cause.
 */
export const CRITICAL = (r) =>
  (r.action === "refused" && r.blockers?.some((b) => /ledger integrity|video changed/.test(b))) ||
  r.action === "blocked_uncertain" || r.action === "publish_uncertain" || r.action === "error" ||
  /HTTP 401|access token|OAuth/i.test(String(r.reason ?? ""));
const SLOT_STATUS = { published: "PUBLISHED", nothing_eligible: "FAILED_SLOT", failed_safe: "FAILED_SLOT", daily_cap: "OK_CAP_REACHED", busy: "SKIPPED_BUSY", slot_done: "OK_ALREADY_DONE", no_slot: "NOT_A_SLOT", outside_campaign: "OUTSIDE_CAMPAIGN", refused: "NOT_LIVE" };

export async function runSlotReported(args) {
  const { cfg, root = PROJECT_ROOT, now = new Date() } = args;
  let r;
  try { r = await runSlot(args); } catch (e) { r = { action: "error", reason: e.message }; }
  const critical = CRITICAL(r);
  const status = critical ? "HALTED" : SLOT_STATUS[r.action] ?? r.action.toUpperCase();
  if (critical) {
    const kill = join(root, cfg.files.kill_switch);
    mkdirSync(dirname(kill), { recursive: true });
    appendFileSync(kill, `AUTO-HALT ${now.toISOString()}: ${r.action}: ${r.reason ?? r.blockers?.join("; ") ?? JSON.stringify(r.detail ?? "")}\n`);
  }
  if (cfg.files.slot_report && r.action !== "no_slot") {
    const f = join(root, cfg.files.slot_report);
    mkdirSync(dirname(f), { recursive: true });
    const { date } = localParts(now, cfg.utc_offset_minutes);
    const slot = currentSlot(cfg, now);
    appendFileSync(f, JSON.stringify({ ...r, at: now.toISOString(), local_date: date, slot: slot === null ? null : cfg.slots[slot], status }) + "\n");
  }
  return { ...r, slot_status: status, halted: critical };
}

/** Collect due metrics for published Reels; missing metrics are null with status "unavailable", never 0. */
export async function collectInsights({ cfg, client, now = new Date(), root = PROJECT_ROOT }) {
  const metricsFile = join(root, cfg.files.metrics);
  const done = new Set(existsSync(metricsFile) ? readFileSync(metricsFile, "utf8").split(/\r?\n/).filter(Boolean).map((l) => { const j = JSON.parse(l); return `${j.key}|${j.after_hours}`; }) : []);
  const rows = [];
  for (const s of stateByKey(readLedger(join(root, cfg.files.ledger))).values()) {
    if (s.state !== "published" || !s.published_at) continue;
    for (const hrs of cfg.insights.after_hours) {
      if (done.has(`${s.key}|${hrs}`) || now - Date.parse(s.published_at) < hrs * 3600000) continue;
      const metrics = Object.fromEntries(cfg.insights.metrics.map((m) => [m, { value: null, status: "unavailable" }]));
      let error = null;
      try {
        for (const d of (await client.insights(s.media_id, cfg.insights.metrics)).data ?? []) metrics[d.name] = { value: d.values?.[0]?.value ?? d.total_value?.value ?? null, status: "verified" };
      } catch (e) { error = e.message; }
      const row = { key: s.key, run: s.run, media_id: s.media_id, permalink: s.permalink, after_hours: hrs, collected_at: now.toISOString(), metrics, source: "Instagram Graph API media insights", metric_names_verified: cfg.insights.metrics_verified, error };
      mkdirSync(dirname(metricsFile), { recursive: true });
      appendFileSync(metricsFile, JSON.stringify(row) + "\n");
      rows.push(row);
    }
  }
  return rows;
}

/** What would happen in the next slot (no network). */
export function dryRun({ cfg, factoryCfg, now = new Date(), root = PROJECT_ROOT, evalOpts = {} }) {
  const slot = currentSlot(cfg, now);
  const { date } = localParts(now, cfg.utc_offset_minutes);
  const next = nextEligible(cfg, date, { root, ...evalOpts });
  const counted = countedOnDate(readLedger(join(root, cfg.files.ledger)), date, cfg.utc_offset_minutes);
  return {
    now: now.toISOString(), local_date: date, slot: slot === null ? null : cfg.slots[slot], counted_today: counted,
    live_blockers: liveBlockers(cfg, factoryCfg, root),
    would_publish: next.next ? { run: next.next.run, calendar: `${next.next.date} ${next.next.letter}`, caption_variant: next.next.caption.variant, video_sha256: next.next.video_sha256,
      calls: ["GET content_publishing_limit", "POST /{ig}/media media_type=REELS upload_type=resumable", "POST rupload upload (bytes)", "GET /{container}?fields=status_code (≤5×)", "POST /{ig}/media_publish", "GET /{media}?fields=permalink,timestamp"] } : null,
    not_eligible: next.evaluated.filter((e) => !e.eligible).map((e) => ({ calendar: `${e.date} ${e.letter}`, run: e.run, reasons: e.reasons })),
  };
}

/** Status overview of the whole campaign (no network). */
export function status({ cfg, factoryCfg, root = PROJECT_ROOT, evalOpts = {} }) {
  const entries = readLedger(join(root, cfg.files.ledger));
  const states = stateByKey(entries);
  const list = campaignEntries(cfg, root).map((e) => { const ev = evaluate(e, cfg, { root, ledgerStates: states, ...evalOpts }); return { calendar: `${e.date} ${e.letter}`, slot_time_ist: cfg.slots[e.slot - 1], run: e.run, eligible: ev.eligible, reasons: ev.reasons }; });
  return { campaign: cfg.campaign_id, live_blockers: liveBlockers(cfg, factoryCfg, root), ledger_chain: verifyChain(entries), published: [...states.values()].filter((s) => s.state === "published").length, eligible_now: list.filter((x) => x.eligible).length, total: list.length, entries: list };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const a = process.argv.slice(2), cmd = a[0], get = (f) => { const i = a.indexOf(f); return i > -1 ? a[i + 1] : null; };
  const cfg = loadCampaign(get("--campaign") ?? "config/campaign-2026-11-27.json");
  const factoryCfg = readJson(join(PROJECT_ROOT, "config", "factory.config.json"));
  const now = get("--at") ? new Date(get("--at")) : new Date();
  const mkClient = () => createClient({ token: process.env.IG_ACCESS_TOKEN, igUserId: process.env.IG_USER_ID, graphHost: cfg.api.graph_host, uploadHost: cfg.api.upload_host, version: cfg.api.version, timeoutMs: cfg.api.timeout_ms });
  const print = (o) => console.log(JSON.stringify(o, null, 2));
  try {
    if (cmd === "status") { const s = status({ cfg, factoryCfg }); print({ ...s, entries: a.includes("--all") ? s.entries : s.entries.slice(0, 9) }); }
    else if (cmd === "dry-run") print(dryRun({ cfg, factoryCfg, now }));
    else if (cmd === "check-token") { const r = await checkToken({ token: process.env.IG_ACCESS_TOKEN, igUserId: process.env.IG_USER_ID || null, appId: process.env.META_APP_ID || null, appSecret: process.env.META_APP_SECRET || null, expectUsername: process.env.META_IG_USERNAME || "creamstack.io", graphHost: cfg.api.graph_host, version: cfg.api.version }); print(r); if (!r.ok) process.exit(2); }
    else if (cmd === "run-slot") { const r = await runSlotReported({ cfg, factoryCfg, now, client: liveBlockers(cfg, factoryCfg).length ? null : mkClient() }); print(r); process.exit(r.halted ? 3 : ["published", "no_slot", "slot_done", "daily_cap", "outside_campaign"].includes(r.action) ? 0 : 2); }
    else if (cmd === "report") { const f = join(PROJECT_ROOT, cfg.files.slot_report ?? ""); const rows = cfg.files.slot_report && existsSync(f) ? readFileSync(f, "utf8").split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l)) : []; const day = get("--date") ?? localParts(now, cfg.utc_offset_minutes).date; print({ date: day, kill_switch: existsSync(join(PROJECT_ROOT, cfg.files.kill_switch)) ? readFileSync(join(PROJECT_ROOT, cfg.files.kill_switch), "utf8") : null, slots: rows.filter((x) => x.local_date === day).map(({ at, slot, status, run, permalink, reason, blockers, skipped }) => ({ at, slot, status, run, permalink, reason, blockers, skipped: skipped?.slice(0, 3) })) }); }
    else if (cmd === "reset") print(resetReel({ cfg, run: get("--run"), reason: get("--reason"), now }));
    else if (cmd === "verify") print(await verifyUncertain({ cfg, client: mkClient() }));
    else if (cmd === "insights") print(await collectInsights({ cfg, client: mkClient(), now }));
    else { console.error("usage: publisher.mjs <status|dry-run|report|check-token|run-slot|verify|insights> [--at ISO] [--date YYYY-MM-DD] [--all] [--campaign <config>]"); process.exit(1); }
  } catch (e) { console.error(`ERROR: ${e.message}`); process.exit(1); }
}
export { slotInstant };
