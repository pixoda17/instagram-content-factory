// Port of tools/publish/eligibility.mjs. The Windows version runs check-package on the files; here the signed
// approval record carries that result and the R2 checksum proves the stored video is the approved one.
// Split for CPU: preEvaluate() (ledger state + signed record) runs inside the Durable Object next to the data;
// storageReasons() (R2 metadata) runs in the Worker. Together they are the full check.
import { idempotencyKey } from "./ledger.js";
import { recordReasons, storageReasons } from "./approval.js";

/** Ledger-state reasons, same rules (and nearly the same words) as the Windows publisher. */
export function ledgerReasons(st, c, run) {
  if (!st) return [];
  if (st.state === "published") return [`already published (${st.permalink ?? st.media_id})`];
  if (st.state === "publish_uncertain") return ["an earlier publish request is unconfirmed; it is verified at the next run"];
  if (st.state === "in_progress") return [`an attempt started at ${st.started_at} has not finished (interrupted or still running)`];
  if (st.state === "failed_needs_owner") return [`failed (${st.attempts} attempt${st.attempts === 1 ? "" : "s"}); needs the owner (check Instagram, then POST /reset {"run":"${run}"})`];
  if (st.attempts >= c.max_attempts_per_reel) return [`attempt limit reached (${st.attempts})`];
  return [];
}

/** Everything except storage. deps: { states (Map from stateByKey), signed (record|null), keys }. */
export function preEvaluate(entry, c, { states, signed, keys }) {
  if (!entry.run) return { ok: false, key: null, reasons: ["no content package for this calendar slot yet"] };
  if (!signed) return { ok: false, key: null, reasons: ["no signed approval record for this Reel yet"] };
  const r = signed.record;
  const key = /^[a-f0-9]{64}$/.test(r?.video?.sha256 ?? "") ? idempotencyKey(c.campaign_id, entry.run, r.video.sha256) : null;
  const reasons = [...(key ? ledgerReasons(states.get(key), c, entry.run) : []), ...recordReasons(signed, { campaign: c, keys, entry })];
  return { ok: reasons.length === 0, key, reasons };
}

/** The publishing candidate passed from the plan step to the Durable Object's beginAttempt. */
export function candidate(entry, signed, key) {
  const r = signed.record;
  return { run: entry.run, key, date: entry.date, letter: entry.letter, video_sha256: r.video.sha256, r2_key: r.video.r2_key, size_bytes: r.video.bytes, thumb_offset_ms: r.cover?.thumb_offset_ms ?? 0, caption: { variant: r.caption.variant, text: r.caption.text } };
}

export { storageReasons };

/**
 * Reference implementation in one place (tests): the next eligible Reel due on or before `date`, in calendar order
 * (backlog first). deps: { states, getRecord(run), headVideo(key), keys }.
 */
export async function nextEligible(c, date, { states, getRecord, headVideo, keys }) {
  const evaluated = [];
  for (const e of c.entries.filter((x) => x.date <= date)) {
    const signed = e.run ? await getRecord(e.run) : null;
    const pre = preEvaluate(e, c, { states, signed, keys });
    const reasons = pre.ok ? storageReasons(signed.record, await headVideo(signed.record.video.r2_key)) : pre.reasons;
    evaluated.push({ ...e, eligible: reasons.length === 0, reasons });
    if (!reasons.length) return { next: candidate(e, signed, pre.key), evaluated };
  }
  return { next: null, evaluated };
}
