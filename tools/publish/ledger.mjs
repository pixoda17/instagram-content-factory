// Append-only, hash-chained publish ledger (JSON Lines). Every publishing step is recorded before and after it
// happens; the chain makes edits or deletions detectable. A Reel's idempotency key is derived from the campaign,
// the package and the exact video hash, so the same file can never be published twice by the scheduler.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { createHash } from "node:crypto";

const h = (s) => createHash("sha256").update(s).digest("hex");
export const idempotencyKey = (campaignId, run, videoSha) => h(`${campaignId}|${run}|${videoSha}`).slice(0, 24);

/** Terminal and in-flight states, derived from the events of one key. */
export const TERMINAL = new Set(["published", "failed_needs_owner", "skipped_duplicate"]);

export function readLedger(file) {
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean).map((l, i) => {
    try { return JSON.parse(l); } catch { throw new Error(`ledger line ${i + 1} is not valid JSON`); }
  });
}

/** Verify the hash chain; returns { ok, problem }. */
export function verifyChain(entries) {
  let prev = "genesis";
  for (const [i, e] of entries.entries()) {
    const { hash, ...body } = e;
    if (body.prev !== prev) return { ok: false, problem: `entry ${i + 1}: broken chain (prev mismatch)` };
    if (h(JSON.stringify(body)) !== hash) return { ok: false, problem: `entry ${i + 1}: content changed` };
    if (body.seq !== i + 1) return { ok: false, problem: `entry ${i + 1}: sequence gap` };
    prev = hash;
  }
  return { ok: true, problem: null };
}

/** Append one event. Refuses to write to a ledger whose chain is broken. */
export function appendEvent(file, { key, run, event, data = {} }, at = new Date()) {
  const entries = readLedger(file);
  const chain = verifyChain(entries);
  if (!chain.ok) throw new Error(`ledger integrity check failed: ${chain.problem}`);
  const body = { seq: entries.length + 1, at: at.toISOString(), key, run, event, data, prev: entries.at(-1)?.hash ?? "genesis" };
  const entry = { ...body, hash: h(JSON.stringify(body)) };
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, JSON.stringify(entry) + "\n");
  return entry;
}

/** Current state per key: { state, attempts, container_id, media_id, permalink, published_at, events }. */
export function stateByKey(entries) {
  const out = new Map();
  for (const e of entries) {
    const s = out.get(e.key) ?? { key: e.key, run: e.run, state: "new", attempts: 0, container_id: null, media_id: null, permalink: null, published_at: null, started_at: null, events: [] };
    s.events.push(e.event);
    if (e.event === "attempt_started") { s.attempts += 1; s.state = "in_progress"; s.container_id = null; s.started_at = e.at; }
    if (e.event === "container_created") s.container_id = e.data.container_id;
    if (e.event === "publish_requested") s.state = "publish_uncertain"; // until confirmed either way
    if (e.event === "published") Object.assign(s, { state: "published", media_id: e.data.media_id, permalink: e.data.permalink ?? null, published_at: e.data.timestamp ?? e.at });
    if (e.event === "attempt_failed" && s.state !== "published") s.state = e.data.safe_to_retry ? "failed_retryable" : "publish_uncertain";
    if (e.event === "failed_needs_owner") s.state = "failed_needs_owner";
    // The owner's explicit reset (publisher.mjs reset) after checking that nothing was posted: the Reel may be tried
    // again. History stays in the ledger; only the derived state starts over.
    if (e.event === "owner_reset" && s.state !== "published") Object.assign(s, { state: "new", attempts: 0, container_id: null, started_at: null });
    out.set(e.key, s);
  }
  return out;
}

/**
 * Reels that count against the daily cap on a local date (YYYY-MM-DD in the campaign's UTC offset): published ones,
 * plus any whose publish request may have gone through (publish_uncertain), so a doubtful post is never followed by
 * an extra one.
 */
export function countedOnDate(entries, date, offsetMinutes) {
  const local = (iso) => new Date(Date.parse(iso) + offsetMinutes * 60000).toISOString().slice(0, 10);
  const lastAt = new Map();
  for (const e of entries) if (["publish_requested", "published"].includes(e.event)) lastAt.set(e.key, e.at);
  return [...stateByKey(entries).values()].filter((s) => (s.state === "published" || s.state === "publish_uncertain") && lastAt.has(s.key) && local(s.published_at ?? lastAt.get(s.key)) === date).length;
}
