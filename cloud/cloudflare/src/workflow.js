// One publishing slot as a resumable Cloudflare Workflow (port of runSlot + verifyUncertain on Windows).
// Each step's result is persisted by the Workflows engine; after an interruption the run resumes after the last
// completed step. Steps that change anything at Meta never retry automatically (retries.limit 0), and they record a
// marker first, so a step that is re-entered after an interruption is treated as "may have happened" and verified
// instead of repeated. The ledger event sequence is the Windows one ("uploaded" is absent: Meta fetches the video).
//
// deps: { step, clock() -> Date, env, campaign, state (Durable Object stub or PublisherState), meta, media, keys }
//   media: { head(r2Key) -> {size, sha256}|null, link(r2Key) -> short-lived URL }
import { currentSlot, localParts, liveBlockers, slotInstant } from "./campaign.js";
import { candidate, storageReasons } from "./eligibility.js";
import { STALE_ATTEMPT_MS } from "./state.js";

export const NO_RETRY = { retries: { limit: 0, delay: "1 second" }, timeout: "15 minutes" };
export const READ_RETRY = { retries: { limit: 2, delay: "10 seconds", backoff: "constant" }, timeout: "2 minutes" };
const isoTs = (t) => (t ? new Date(String(t).replace(/([+-]\d\d)(\d\d)$/, "$1:$2")).toISOString() : null);

/** Resolve stale attempts and unconfirmed publishes. Never publishes. */
export async function verifyUncertain({ state, meta, at }) {
  const out = { resolved: [], still_uncertain: [] };
  const now = Date.parse(at);
  for (const s of await state.pending()) {
    if (s.state === "in_progress" && now - Date.parse(s.started_at) > STALE_ATTEMPT_MS) {
      const reason = `interrupted before publish (started ${s.started_at}; no publish request was sent)`;
      await state.append({ key: s.key, run: s.run, event: "attempt_failed", data: { safe_to_retry: true, reason } }, at);
      await state.append({ key: s.key, run: s.run, event: "failed_needs_owner", data: { reason } }, at);
      out.resolved.push(s.key); continue;
    }
    if (s.state !== "publish_uncertain") continue;
    if (!s.container_id) { await state.append({ key: s.key, run: s.run, event: "attempt_failed", data: { safe_to_retry: true, reason: "no container was created" } }, at); out.resolved.push(s.key); continue; }
    const st = await meta.containerStatus(s.container_id);
    if (st.status_code === "PUBLISHED") {
      const caption = s.caption_start;
      const hit = ((await meta.recentMedia(25)).data ?? []).find((m) => caption && (m.caption ?? "").startsWith(caption));
      if (hit) { await confirm({ state, meta, key: s.key, run: s.run, mediaId: hit.id, how: "verify: container PUBLISHED + caption match", at }); out.resolved.push(s.key); }
      else out.still_uncertain.push({ key: s.key, reason: "container PUBLISHED but the media was not found in recent posts" });
    } else if (["FINISHED", "ERROR", "EXPIRED"].includes(st.status_code)) {
      await state.append({ key: s.key, run: s.run, event: "attempt_failed", data: { safe_to_retry: true, reason: `container ${st.status_code}: publish was not applied` } }, at);
      out.resolved.push(s.key);
    } else out.still_uncertain.push({ key: s.key, reason: `container ${st.status_code}` });
  }
  return out;
}

async function confirm({ state, meta, key, run, mediaId, how, at }) {
  const m = await meta.media(mediaId);
  await state.append({ key, run, event: "published", data: { media_id: m.id, permalink: m.permalink ?? null, timestamp: isoTs(m.timestamp), confirmed_by: how } }, at);
  return m;
}

/** Which Reel would go now, without changing anything (dry run / status). */
export async function plan({ state, campaign: c, media, slot, date, source = "ledger", before = null }) {
  const skipped = [];
  for (let from = 0; from !== null;) {
    const p = await state.planCandidates({ campaign: c, slot, date, from, source, before });
    if (p.gate) return p.gate;
    skipped.push(...p.skipped);
    for (const { entry, signed, key } of p.candidates) {
      const reasons = storageReasons(signed.record, await media.head(signed.record.video.r2_key));
      if (!reasons.length) return { action: "candidate", next: candidate(entry, signed, key) };
      skipped.push({ run: entry.run, date: entry.date, letter: entry.letter, reasons });
    }
    from = p.next_from;
  }
  return { action: "nothing_eligible", date, slot, skipped };
}

/**
 * Shadow replay (Phase 2): for each slot of a date, what the cloud would have decided given the mirrored Windows
 * ledger as it stood when that slot's window opened. Read-only; compared with the Windows slot report.
 */
export async function replay({ state, campaign: c, media, date }) {
  const out = [];
  for (let s = 0; s < c.slots.length; s++) {
    const before = new Date(slotInstant(c, date, s).getTime() - c.slot_window_minutes * 60000).toISOString();
    out.push({ slot: c.slots[s], ledger_as_of: before, would: await plan({ state, campaign: c, media, slot: s, date, source: "shadow", before }) });
  }
  return out;
}

export async function runSlotWorkflow({ step, clock, env, campaign: c, state, meta, media, keys, scheduledTime = null }) {
  const t0 = await step.do("clock", async () => clock().toISOString());
  const at = () => t0; // every ledger time in this run = the run's start (deterministic across replays)
  const slot = currentSlot(c, new Date(t0));
  const { date } = localParts(new Date(t0), c.utc_offset_minutes);
  // Every report carries the cron's scheduled time and how late the run really started (cron punctuality).
  const timing = scheduledTime ? { scheduled_time: scheduledTime, start_delay_s: Math.round((Date.parse(t0) - Date.parse(scheduledTime)) / 1000) } : {};
  const finish = (r) => step.do("report", NO_RETRY, () => state.recordSlot({ ...r, ...timing }, { at: t0, localDate: date, slot: slot === null ? null : c.slots[slot] }));

  const pre = await step.do("preconditions", READ_RETRY, async () => {
    const blockers = liveBlockers(c, env, await state.killReason());
    if (blockers.length) return { action: "refused", blockers };
    if (slot === null) return { action: "no_slot", detail: `not within ${c.slot_window_minutes} min of ${c.slots.join(", ")} (${c.timezone})` };
    if (date < c.start_date || date > c.end_date) return { action: "outside_campaign", date };
    const chain = await state.verify();
    if (!chain.ok) return { action: "refused", blockers: [`ledger integrity: ${chain.problem}`] };
    if (!meta) return { action: "error", reason: "no Meta client (secrets missing)" };
    return { action: "continue" };
  });
  if (pre.action !== "continue") return finish(pre);

  const v = await step.do("verify-uncertain", NO_RETRY, () => verifyUncertain({ state, meta, at: t0 }));
  if (v.still_uncertain.length) return finish({ action: "blocked_uncertain", detail: v.still_uncertain });

  const p = await step.do("plan", READ_RETRY, () => plan({ state, campaign: c, media, keys, slot, date }));
  if (p.action !== "candidate") return finish(p);
  const next = p.next, { key, run } = next;

  const begun = await step.do("begin-attempt", NO_RETRY, () => state.beginAttempt({ at: t0, campaign: c, slot, date, next }));
  if (begun.action !== "started") return finish(begun);

  const fail = (name, reason, safe) => step.do(`fail-${name}`, NO_RETRY, () => state.fail({ key, run, reason, safe, max: c.max_attempts_per_reel, at: at() }));
  try {
    // Independent duplicate guard: the Reel must not already be on Instagram (ledger out of step = halt for the owner).
    const dup = await step.do("preflight-duplicate", READ_RETRY, async () => {
      const hit = ((await meta.recentMedia(25)).data ?? []).find((m) => (m.caption ?? "").startsWith(next.caption.text.slice(0, 60)));
      return hit ? { id: hit.id, permalink: hit.permalink ?? null } : null;
    });
    if (dup) {
      await step.do("duplicate-halt", NO_RETRY, async () => {
        const reason = `already on Instagram (${dup.permalink ?? dup.id}) but not recorded in the ledger`;
        await state.append({ key, run, event: "attempt_failed", data: { safe_to_retry: true, reason } }, at());
        await state.append({ key, run, event: "failed_needs_owner", data: { reason } }, at());
      });
      return finish({ action: "duplicate_found", run, reason: `already on Instagram: ${dup.permalink ?? dup.id}` });
    }

    const lim = await step.do("quota", READ_RETRY, async () => (await meta.publishingLimit()).data?.[0] ?? null);
    if (lim && lim.config?.quota_total && lim.quota_usage >= lim.config.quota_total) return finish(await fail("quota", `publishing quota used (${lim.quota_usage}/${lim.config.quota_total})`, true));

    const created = await step.do("create-container", NO_RETRY, async () => {
      if (!(await state.markOnce(`container:${key}:${t0}`, at()))) return { error: "interrupted while creating the container (nothing was published)" };
      try {
        const cnt = await meta.createReelContainer({ caption: next.caption.text, videoUrl: await media.link(next.r2_key), thumbOffsetMs: next.thumb_offset_ms ?? 0 });
        await state.append({ key, run, event: "container_created", data: { container_id: cnt.id } }, at());
        return { id: cnt.id };
      } catch (e) { return { error: e.message }; }
    });
    if (created.error) return finish(await fail("container", created.error, true));

    let status = null;
    for (let i = 0; i < c.api.status_poll_max; i++) {
      status = await step.do(`status-${i}`, READ_RETRY, async () => (await meta.containerStatus(created.id)).status_code);
      if (status !== "IN_PROGRESS") break;
      if (i < c.api.status_poll_max - 1) await step.sleep(`wait-${i}`, `${c.api.status_poll_seconds} seconds`);
    }
    await step.do("container-status", NO_RETRY, () => state.append({ key, run, event: "container_status", data: { status_code: status } }, at()));
    if (status !== "FINISHED") return finish(await fail("status", `container ${status ?? "unknown"} (not published)`, true));

    // Written BEFORE media_publish: if anything is lost after this point, the Reel is "uncertain" and is verified,
    // never published again.
    await step.do("publish-requested", NO_RETRY, () => state.append({ key, run, event: "publish_requested", data: { container_id: created.id } }, at()));
    const pub = await step.do("publish", NO_RETRY, async () => {
      if (!(await state.markOnce(`publish:${key}:${created.id}`, at()))) return { error: "interrupted during publish", maybeApplied: true };
      try { return { id: (await meta.publish(created.id)).id }; } catch (e) { return { error: e.message, maybeApplied: e.name !== "MetaError" || e.maybeApplied === true }; }
    });
    if (pub.error && pub.maybeApplied) {
      const out = await step.do("verify-lost-response", NO_RETRY, async () => {
        await state.append({ key, run, event: "attempt_failed", data: { safe_to_retry: false, reason: `publish response lost: ${pub.error}` } }, at());
        const vv = await verifyUncertain({ state, meta, at: at() });
        const s = await state.stateOf(key);
        return vv.resolved.includes(key) && s.state === "published" ? { action: "published", run, media_id: s.media_id, permalink: s.permalink, published_at: s.published_at, note: "confirmed after a lost response" } : { action: "publish_uncertain", run, reason: pub.error };
      });
      return finish(out);
    }
    if (pub.error) return finish(await fail("publish", pub.error, true));
    const done = await step.do("confirm", READ_RETRY, async () => {
      const m = await confirm({ state, meta, key, run, mediaId: pub.id, how: "media_publish + read-back", at: at() });
      return { action: "published", run, media_id: m.id, permalink: m.permalink ?? null, published_at: isoTs(m.timestamp) };
    });
    return finish(done);
  } catch (e) {
    const out = await step.do("unexpected", NO_RETRY, async () => {
      const s = await state.stateOf(key);
      if (s?.state === "publish_uncertain") return { action: "publish_uncertain", run, reason: e.message };
      return state.fail({ key, run, reason: e.message, safe: true, max: c.max_attempts_per_reel, at: at() });
    });
    return finish(out);
  }
}
