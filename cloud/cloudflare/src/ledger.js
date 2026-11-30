// Port of tools/publish/ledger.mjs: the SAME append-only, hash-chained ledger format (JSON Lines). An entry is
// { seq, at, key, run, event, data, prev, hash } with hash = sha256(JSON.stringify(entry without hash)), serialised
// with JSON.stringify(entry) exactly as the Windows publisher writes it, so either side can verify the other's lines.
import { sha256Hex } from "./hash.js";

export const idempotencyKey = (campaignId, run, videoSha) => sha256Hex(`${campaignId}|${run}|${videoSha}`).slice(0, 24);

export function parseLines(text) {
  return String(text).split(/\r?\n/).filter(Boolean).map((l, i) => {
    try { return JSON.parse(l); } catch { throw new Error(`ledger line ${i + 1} is not valid JSON`); }
  });
}

/** Verify the hash chain; returns { ok, problem }. Same checks and messages as the Windows publisher. */
export function verifyChain(entries) {
  let prev = "genesis";
  for (const [i, e] of entries.entries()) {
    const { hash, ...body } = e;
    if (body.prev !== prev) return { ok: false, problem: `entry ${i + 1}: broken chain (prev mismatch)` };
    if (sha256Hex(JSON.stringify(body)) !== hash) return { ok: false, problem: `entry ${i + 1}: content changed` };
    if (body.seq !== i + 1) return { ok: false, problem: `entry ${i + 1}: sequence gap` };
    prev = hash;
  }
  return { ok: true, problem: null };
}

/**
 * Same result as verifyChain(lines.map(JSON.parse)), cheaper: a line written by JSON.stringify(entry) (hash last)
 * hashes as `line without ,"hash":"..."` + "}", so the body is not re-serialised. If that fast path does not
 * match, the exact Windows method decides. Checks run in the Windows order (prev, content, sequence).
 */
export function verifyLines(lines) {
  let prev = "genesis";
  for (const [i, line] of lines.entries()) {
    const e = JSON.parse(line);
    const k = line.lastIndexOf(',"hash":"');
    let ok = k > 0 && line.endsWith('"}') && line.slice(k + 9, -2) === e.hash && sha256Hex(`${line.slice(0, k)}}`) === e.hash;
    if (!ok) { const { hash, ...body } = e; ok = sha256Hex(JSON.stringify(body)) === hash; }
    if (e.prev !== prev) return { ok: false, problem: `entry ${i + 1}: broken chain (prev mismatch)` };
    if (!ok) return { ok: false, problem: `entry ${i + 1}: content changed` };
    if (e.seq !== i + 1) return { ok: false, problem: `entry ${i + 1}: sequence gap` };
    prev = e.hash;
  }
  return { ok: true, problem: null };
}

/** Build the next entry exactly like the Windows appendEvent() does. */
export function makeEntry(entries, { key, run, event, data = {} }, at) {
  const body = { seq: entries.length + 1, at: at.toISOString(), key, run, event, data, prev: entries.at(-1)?.hash ?? "genesis" };
  return { ...body, hash: sha256Hex(JSON.stringify(body)) };
}

/** Current state per key (identical rules to the Windows stateByKey). */
export function stateByKey(entries) {
  const out = new Map();
  for (const e of entries) {
    const s = out.get(e.key) ?? { key: e.key, run: e.run, state: "new", attempts: 0, container_id: null, media_id: null, permalink: null, published_at: null, started_at: null, events: [] };
    s.events.push(e.event);
    if (e.event === "attempt_started") { s.attempts += 1; s.state = "in_progress"; s.container_id = null; s.started_at = e.at; }
    if (e.event === "container_created") s.container_id = e.data.container_id;
    if (e.event === "publish_requested") s.state = "publish_uncertain";
    if (e.event === "published") Object.assign(s, { state: "published", media_id: e.data.media_id, permalink: e.data.permalink ?? null, published_at: e.data.timestamp ?? e.at });
    if (e.event === "attempt_failed" && s.state !== "published") s.state = e.data.safe_to_retry ? "failed_retryable" : "publish_uncertain";
    if (e.event === "failed_needs_owner") s.state = "failed_needs_owner";
    if (e.event === "owner_reset" && s.state !== "published") Object.assign(s, { state: "new", attempts: 0, container_id: null, started_at: null });
    out.set(e.key, s);
  }
  return out;
}

/** Reels counted against the daily cap on a local date (published or possibly published). */
export function countedOnDate(entries, date, offsetMinutes) {
  const local = (iso) => new Date(Date.parse(iso) + offsetMinutes * 60000).toISOString().slice(0, 10);
  const lastAt = new Map();
  for (const e of entries) if (["publish_requested", "published"].includes(e.event)) lastAt.set(e.key, e.at);
  return [...stateByKey(entries).values()].filter((s) => (s.state === "published" || s.state === "publish_uncertain") && lastAt.has(s.key) && local(s.published_at ?? lastAt.get(s.key)) === date).length;
}
