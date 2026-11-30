// Signed records. The owner's laptop runs the full check-package (QA, audit, claims, voice licence, approval.md
// hashes) and signs the result with a key that only the laptop and the Worker hold. The Worker cannot re-run QA
// (no ffprobe, no files), so it publishes only what carries a valid signature AND whose stored video still matches
// the approved fingerprint. Two record kinds share this format:
//   creamstack.approval-record/1   one approved Reel
//   creamstack.campaign-bundle/1   slots, windows, limits, calendar -> package mapping, dry_run, publisher_host
import { hmacHex, safeEqual, sha256Hex } from "./hash.js";

export const APPROVAL_SCHEMA = "creamstack.approval-record/1";
export const CAMPAIGN_SCHEMA = "creamstack.campaign-bundle/1";
export const MAX_BYTES = 300 * 1024 * 1024;
export const MAX_MBPS = 25;
export const MAX_CAPTION = 2200;

/** Deterministic JSON (sorted keys, recursively): what gets signed. */
export function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}`;
  return JSON.stringify(v);
}

export function sign(record, key, keyId) {
  if (!key || String(key).length < 32) throw new Error("signing key must be at least 32 characters");
  if (!keyId) throw new Error("key id is required");
  return { record, signature: { alg: "HMAC-SHA256", key_id: keyId, value: hmacHex(key, canonical(record)) } };
}

// Verified results, keyed by the exact bytes of the signed record AND of the key set: a record whose bytes changed
// in any way (or a rotated key) is verified again. Bounded; lives as long as the isolate.
const verifiedCache = new Map();

/** keys: { [keyId]: secret }. Returns { ok, reason }. */
export function verifySignature(signed, keys) {
  if (!signed || typeof signed !== "object" || !signed.record || !signed.signature) return { ok: false, reason: "not a signed record" };
  const ck = `${sha256Hex(JSON.stringify(signed))}|${sha256Hex(JSON.stringify(keys ?? {}))}`;
  if (verifiedCache.has(ck)) return verifiedCache.get(ck);
  const result = verifyUncached(signed, keys);
  if (verifiedCache.size > 1000) verifiedCache.clear();
  verifiedCache.set(ck, result);
  return result;
}

function verifyUncached(signed, keys) {
  const { alg, key_id, value } = signed.signature;
  if (alg !== "HMAC-SHA256") return { ok: false, reason: `unsupported signature algorithm ${alg}` };
  const key = keys?.[key_id];
  if (!key) return { ok: false, reason: `unknown signing key ${key_id}` };
  return safeEqual(hmacHex(key, canonical(signed.record)), String(value)) ? { ok: true, reason: null } : { ok: false, reason: "signature does not match (record changed or wrong key)" };
}

/**
 * Every reason an approval record must not be published (empty = OK). `videoHead` is the R2 object metadata:
 * { size, sha256 } (sha256 = hex of the SHA-256 checksum R2 stored at upload, or null if none was supplied).
 */
export function checkApproval(signed, { campaign, keys, entry, videoHead }) {
  const r = recordReasons(signed, { campaign, keys, entry });
  return r.length && /^approval record rejected/.test(r[0]) ? r : [...r, ...storageReasons(signed.record, videoHead)];
}

/** Stored-video checks only (R2 object metadata vs the signed fingerprint). */
export function storageReasons(r, videoHead) {
  const reasons = [];
  if (!videoHead) reasons.push(`video not found in storage (${r.video?.r2_key})`);
  else {
    if (!videoHead.sha256) reasons.push("stored video has no SHA-256 checksum; re-upload it with a checksum");
    else if (videoHead.sha256 !== r.video.sha256) reasons.push("stored video does not match the approved fingerprint");
    if (videoHead.size !== r.video.bytes) reasons.push(`stored video is ${videoHead.size} bytes, approved file was ${r.video.bytes}`);
  }
  return reasons;
}

/** Everything except the stored video (signature, approval, QA, voice, caption, limits). */
export function recordReasons(signed, { campaign, keys, entry }) {
  const sig = verifySignature(signed, keys);
  if (!sig.ok) return [`approval record rejected: ${sig.reason}`];
  const r = signed.record, reasons = [];
  if (r.schema !== APPROVAL_SCHEMA) reasons.push(`approval record schema ${r.schema} is not ${APPROVAL_SCHEMA}`);
  if (r.campaign_id !== campaign.campaign_id) reasons.push(`approval record is for campaign ${r.campaign_id}`);
  if (entry && r.run !== entry.run) reasons.push(`approval record is for ${r.run}, not ${entry.run}`);
  if (!r.checks?.production_complete) reasons.push(`package incomplete: ${(r.checks?.items ?? []).filter((i) => i.status !== "pass").map((i) => i.name).join("; ") || "unknown"}`);
  if (campaign.require_owner_approval !== false && r.approval?.status !== "approved") reasons.push(`owner approval required (status ${r.approval?.status ?? "missing"})`);
  if (!r.approval?.owner_quote) reasons.push("approval record has no owner quote");
  if (!r.checks?.commercial_voice?.ok) reasons.push(`voice not cleared for commercial use: ${r.checks?.commercial_voice?.detail ?? "unknown"}`);
  const text = r.caption?.text ?? "";
  if (!text || sha256Hex(text) !== r.caption?.sha256) reasons.push("caption text does not match its signed fingerprint");
  if (text.length > MAX_CAPTION) reasons.push(`caption is ${text.length} characters (Instagram maximum 2,200)`);
  if (!/^[a-f0-9]{64}$/.test(r.cover?.sha256 ?? "")) reasons.push("cover fingerprint missing");
  if (!/^[a-f0-9]{64}$/.test(r.video?.sha256 ?? "")) reasons.push("video fingerprint missing");
  if (r.video?.bytes > MAX_BYTES) reasons.push(`video is ${(r.video.bytes / 1048576).toFixed(0)} MB (Instagram maximum 300 MB)`);
  if (r.video?.duration_s > 0 && (r.video.bytes * 8) / r.video.duration_s / 1e6 > MAX_MBPS) reasons.push(`video averages ${((r.video.bytes * 8) / r.video.duration_s / 1e6).toFixed(1)} Mbps (Instagram maximum 25 Mbps); re-render`);
  return reasons;
}

/** Validate a signed campaign bundle; returns the campaign object or throws. */
export function openCampaign(signed, keys) {
  const sig = verifySignature(signed, keys);
  if (!sig.ok) throw new Error(`campaign bundle rejected: ${sig.reason}`);
  const c = signed.record;
  if (c.schema !== CAMPAIGN_SCHEMA) throw new Error(`campaign bundle schema ${c.schema} is not ${CAMPAIGN_SCHEMA}`);
  for (const f of ["campaign_id", "start_date", "end_date", "slots", "utc_offset_minutes", "slot_window_minutes", "max_per_day", "max_attempts_per_reel", "entries"]) if (c[f] === undefined) throw new Error(`campaign bundle missing ${f}`);
  if (c.max_per_day > c.slots.length) throw new Error("max_per_day exceeds the number of slots");
  return c;
}
