// Durable Object core: the ONE publish ledger (same JSON lines as the Windows file), the kill switch, signed records,
// the slot report and step markers. Runtime-neutral: it only needs a SQLite handle with the Durable Object API shape
//   sql.exec(query, ...bindings) -> cursor with .toArray()      storage.transactionSync(fn)
// A Durable Object runs one request's synchronous code at a time, and every decision + write below happens inside a
// single transactionSync() with no await, so it is atomic: two concurrent slot runs cannot both start an attempt.
import { parseLines, verifyLines, makeEntry, stateByKey, countedOnDate, idempotencyKey } from "./ledger.js";
import { verifySignature, openCampaign, APPROVAL_SCHEMA } from "./approval.js";
import { preEvaluate } from "./eligibility.js";

export const STALE_ATTEMPT_MS = 45 * 60000;
export const CRITICAL = (r) =>
  (r.action === "refused" && (r.blockers ?? []).some((b) => /ledger integrity/.test(b))) ||
  ["blocked_uncertain", "publish_uncertain", "error", "duplicate_found"].includes(r.action) ||
  /HTTP 401|access token|OAuth/i.test(String(r.reason ?? ""));
export const SLOT_STATUS = { published: "PUBLISHED", nothing_eligible: "FAILED_SLOT", failed_safe: "FAILED_SLOT", daily_cap: "OK_CAP_REACHED", slot_done: "OK_ALREADY_DONE", no_slot: "NOT_A_SLOT", outside_campaign: "OUTSIDE_CAMPAIGN", refused: "NOT_LIVE", busy: "SKIPPED_BUSY" };

export class PublisherState {
  constructor(sql, storage) { this.sql = sql; this.storage = storage; }

  init() {
    this.sql.exec("CREATE TABLE IF NOT EXISTS ledger (seq INTEGER PRIMARY KEY, line TEXT NOT NULL)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, signed TEXT NOT NULL, stored_at TEXT NOT NULL)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS slot_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, local_date TEXT NOT NULL, line TEXT NOT NULL)");
    // Shadow mode (Phase 2): a read-only MIRROR of the Windows ledger, used only to replay "what would the cloud have
    // decided". It is never written by a slot run and never used to publish.
    this.sql.exec("CREATE TABLE IF NOT EXISTS shadow_ledger (seq INTEGER PRIMARY KEY, line TEXT NOT NULL)");
    return this;
  }

  // ---- shadow mirror ---------------------------------------------------------------------------------------------
  /** Replace the mirror with the owner's current Windows ledger (chain must verify). */
  importShadow(text) {
    const lines = String(text).split(/\r?\n/).filter(Boolean);
    const chain = verifyLines(lines);
    if (!chain.ok) throw new Error(`shadow import refused: ${chain.problem}`);
    this.tx(() => { this.sql.exec("DELETE FROM shadow_ledger"); lines.forEach((l, i) => this.sql.exec("INSERT INTO shadow_ledger (seq, line) VALUES (?, ?)", i + 1, l)); });
    return { mirrored: lines.length, head: lines.length ? JSON.parse(lines.at(-1)).hash : "genesis" };
  }
  /** Mirror entries, optionally only those written before an instant (the state a slot run would have seen). */
  shadowEntries(before = null) {
    const all = parseLines(this.sql.exec("SELECT line FROM shadow_ledger ORDER BY seq").toArray().map((r) => r.line).join("\n"));
    return before ? all.filter((e) => e.at < before) : all;
  }
  tx(fn) { return this.storage.transactionSync(fn); }
  kvGet(k) { return this.sql.exec("SELECT v FROM kv WHERE k = ?", k).toArray()[0]?.v ?? null; }
  kvSet(k, v) { this.sql.exec("INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", k, v); }

  // ---- ledger ------------------------------------------------------------------------------------------------
  lines() { return this.sql.exec("SELECT line FROM ledger ORDER BY seq").toArray().map((r) => r.line); }
  entries() { return parseLines(this.lines().join("\n")); }
  /** Full chain check (every run starts with this); remembers the verified head. */
  verify() {
    const lines = this.lines(), r = verifyLines(lines);
    this.verified = r.ok ? { count: lines.length, line: lines.at(-1) ?? null } : null;
    return r;
  }
  /**
   * Cheap check for writes inside a run: if the newest stored entry is byte-for-byte the one this object last
   * verified or wrote, at the same position, the chain is unchanged; anything else falls back to the full check.
   * (Edits to OLDER rows are caught by the full check every run starts with.)
   */
  verifyCached() {
    const last = this.sql.exec("SELECT seq, line FROM ledger ORDER BY seq DESC LIMIT 1").toArray()[0];
    if (this.verified && this.verified.count === (last?.seq ?? 0) && this.verified.line === (last?.line ?? null)) return { ok: true, problem: null };
    return this.verify();
  }
  /** Append one event; refuses a broken chain. */
  appendIn(entries, ev, at, { verified = false } = {}) {
    if (!verified) { const chain = this.verifyCached(); if (!chain.ok) throw new Error(`ledger integrity check failed: ${chain.problem}`); }
    const e = makeEntry(entries, ev, new Date(at));
    const line = JSON.stringify(e);
    this.sql.exec("INSERT INTO ledger (seq, line) VALUES (?, ?)", e.seq, line);
    entries.push(e);
    this.verified = { count: e.seq, line };
    return e;
  }
  append(ev, at) { return this.tx(() => this.appendIn(this.entries(), ev, at)); }
  /** One-time migration: the Windows ledger, byte for byte, only into an empty store and only with a valid chain. */
  importLedger(text) {
    return this.tx(() => {
      if (this.sql.exec("SELECT COUNT(*) AS n FROM ledger").toArray()[0].n) throw new Error("ledger is not empty; import refused");
      const lines = String(text).split(/\r?\n/).filter(Boolean);
      const chain = verifyLines(lines);
      if (!chain.ok) throw new Error(`import refused: ${chain.problem}`);
      lines.forEach((l, i) => this.sql.exec("INSERT INTO ledger (seq, line) VALUES (?, ?)", i + 1, l));
      return { imported: lines.length, head: lines.length ? JSON.parse(lines.at(-1)).hash : "genesis" };
    });
  }
  exportLedger() { const l = this.lines(); return l.length ? `${l.join("\n")}\n` : ""; }

  // ---- kill switch, markers ------------------------------------------------------------------------------------
  killReason() { return this.kvGet("kill"); }
  kill(reason, at) { this.kvSet("kill", `${this.killReason() ? `${this.killReason()}\n` : ""}${at}: ${reason}`); return this.killReason(); }
  clearKill(reason, at) { const was = this.killReason(); this.tx(() => { this.sql.exec("DELETE FROM kv WHERE k = 'kill'"); this.kvSet(`kill_cleared:${at}`, JSON.stringify({ was, reason })); }); return { cleared: Boolean(was) }; }
  /** True the first time a name is marked, false ever after (detects a step re-run after an interruption). */
  markOnce(name, at) { return this.tx(() => { if (this.kvGet(`mark:${name}`)) return false; this.kvSet(`mark:${name}`, at); return true; }); }

  // ---- signed records ------------------------------------------------------------------------------------------
  putRecord(id, signed, keys, at) {
    const v = verifySignature(signed, keys);
    if (!v.ok) throw new Error(`record rejected: ${v.reason}`);
    this.sql.exec("INSERT INTO records (id, signed, stored_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET signed = excluded.signed, stored_at = excluded.stored_at", id, JSON.stringify(signed), at);
    return { stored: id };
  }
  getRecord(id) { const r = this.sql.exec("SELECT signed FROM records WHERE id = ?", id).toArray()[0]; return r ? JSON.parse(r.signed) : null; }
  putCampaign(signed, keys, at) { openCampaign(signed, keys); return this.putRecord("campaign", signed, keys, at); }
  putApproval(signed, keys, at) {
    if (signed?.record?.schema !== APPROVAL_SCHEMA || !signed.record.run) throw new Error("not an approval record");
    return this.putRecord(`approval:${signed.record.run}`, signed, keys, at);
  }
  getApproval(run) { return this.getRecord(`approval:${run}`); }

  // ---- slot decisions ------------------------------------------------------------------------------------------
  /** Busy / cap / slot-done checks shared by plan and beginAttempt (same order and rules as Windows runSlot). */
  gate(entries, c, slot, date) {
    const states = stateByKey(entries);
    const open = [...states.values()].filter((s) => s.state === "in_progress");
    if (open.length) return { action: "busy", detail: open.map((s) => ({ run: s.run, started_at: s.started_at, resolves_after: new Date(Date.parse(s.started_at) + STALE_ATTEMPT_MS).toISOString() })) };
    const counted = countedOnDate(entries, date, c.utc_offset_minutes);
    if (counted >= c.max_per_day) return { action: "daily_cap", date, counted };
    if (counted > slot) return { action: "slot_done", date, slot, counted };
    const inSlot = entries.filter((e) => e.event === "attempt_started" && e.data?.date === date && e.data?.slot === c.slots[slot]).map((e) => e.key);
    if (inSlot.some((k) => ["published", "publish_uncertain"].includes(states.get(k)?.state))) return { action: "slot_done", date, slot, counted };
    return null;
  }
  /**
   * Plan next to the data (CPU stays in the Durable Object): busy/cap/slot gates, then calendar entries in order,
   * checked against the ledger and their signed records. Returns up to `max` candidates from position `from`;
   * the Worker then checks each candidate's stored video (R2) and takes the first that passes.
   */
  planCandidates({ campaign: c, slot, date, keys, from = 0, max = 3, source = "ledger", before = null }) {
    const entries = source === "shadow" ? this.shadowEntries(before) : this.entries();
    const g = this.gate(entries, c, slot, date);
    if (g) return { gate: g };
    const states = stateByKey(entries), due = c.entries.filter((x) => x.date <= date), candidates = [], skipped = [];
    let i = from;
    for (; i < due.length && candidates.length < max; i++) {
      const e = due[i], signed = e.run ? this.getApproval(e.run) : null;
      const pre = preEvaluate(e, c, { states, signed, keys });
      if (pre.ok) candidates.push({ entry: e, signed, key: pre.key });
      else skipped.push({ run: e.run, date: e.date, letter: e.letter, reasons: pre.reasons });
    }
    return { candidates, skipped, next_from: i < due.length ? i : null };
  }
  /** Reels whose last attempt is unfinished or unconfirmed (what verifyUncertain needs), with their caption start. */
  pending() {
    const entries = this.entries();
    return [...stateByKey(entries).values()].filter((s) => s.state === "in_progress" || s.state === "publish_uncertain")
      .map(({ events, ...s }) => ({ ...s, caption_start: entries.find((e) => e.key === s.key && e.event === "attempt_started")?.data?.caption_start ?? "" }));
  }
  stateOf(key) { const s = stateByKey(this.entries()).get(key); if (!s) return null; const { events, ...rest } = s; return rest; }

  /** Atomically re-check everything for the chosen Reel and record attempt_started (the lock). */
  beginAttempt({ at, campaign: c, slot, date, next }) {
    return this.tx(() => {
      const chain = this.verifyCached(); // the run verified the full chain in its first step
      if (!chain.ok) return { action: "refused", blockers: [`ledger integrity: ${chain.problem}`] };
      const entries = this.entries();
      const g = this.gate(entries, c, slot, date);
      if (g) return g;
      const st = stateByKey(entries).get(next.key);
      if (st && (["published", "publish_uncertain", "in_progress", "failed_needs_owner"].includes(st.state) || st.attempts >= c.max_attempts_per_reel)) return { action: "changed", detail: `state is now ${st.state}` };
      if (next.key !== idempotencyKey(c.campaign_id, next.run, next.video_sha256)) return { action: "refused", blockers: ["idempotency key mismatch"] };
      this.appendIn(entries, { key: next.key, run: next.run, event: "attempt_started", data: { date, slot: c.slots[slot], calendar: `${next.date} ${next.letter}`, video_sha256: next.video_sha256, caption_variant: next.caption.variant, caption_start: next.caption.text.slice(0, 60) } }, at, { verified: true });
      return { action: "started" };
    });
  }
  /** Record a failure; a safe failure at the attempt limit goes to the owner (never retried automatically). */
  fail({ key, run, reason, safe, max, at }) {
    return this.tx(() => {
      const entries = this.entries();
      this.appendIn(entries, { key, run, event: "attempt_failed", data: { safe_to_retry: safe, reason } }, at);
      const st = stateByKey(entries).get(key);
      if (safe && st.attempts >= max) this.appendIn(entries, { key, run, event: "failed_needs_owner", data: { reason: `failed ${st.attempts} times; last: ${reason}` } }, at, { verified: true });
      return { action: safe ? "failed_safe" : "publish_uncertain", run, reason };
    });
  }
  /** Every outcome is reported; critical ones set the kill switch (like runSlotReported on Windows). */
  recordSlot(r, { at, localDate, slot }) {
    const critical = CRITICAL(r);
    const status = critical ? "HALTED" : SLOT_STATUS[r.action] ?? String(r.action).toUpperCase();
    this.tx(() => {
      if (critical) this.kill(`AUTO-HALT: ${r.action}: ${r.reason ?? (r.blockers ?? []).join("; ") ?? JSON.stringify(r.detail ?? "")}`, at);
      if (r.action !== "no_slot") this.sql.exec("INSERT INTO slot_reports (local_date, line) VALUES (?, ?)", localDate, JSON.stringify({ ...r, at, local_date: localDate, slot, status }));
    });
    return { ...r, slot_status: status, halted: critical };
  }
  slotReports(localDate) { return this.sql.exec("SELECT line FROM slot_reports WHERE local_date = ? ORDER BY id", localDate).toArray().map((r) => JSON.parse(r.line)); }

  /** Owner-only reset (port of publisher.mjs reset): refuses anything published, possibly published or running. */
  reset({ run, reason, at, campaign: c }) {
    if (!run) throw new Error("run is required");
    if (!reason || reason.trim().length < 5) throw new Error('reason is required (e.g. "checked Instagram: not posted")');
    const rec = this.getApproval(run);
    if (!rec) throw new Error(`no approval record for ${run}`);
    return this.tx(() => {
      const chain = verifyLines(this.lines());
      if (!chain.ok) throw new Error(`ledger integrity: ${chain.problem}`);
      const entries = this.entries();
      const key = idempotencyKey(c.campaign_id, run, rec.record.video.sha256);
      const st = stateByKey(entries).get(key);
      const now = Date.parse(at);
      if (!st) throw new Error(`${run} has no attempts in the ledger; nothing to reset`);
      if (st.state === "published") throw new Error(`${run} is already published (${st.permalink ?? st.media_id}); never reset`);
      if (st.state === "publish_uncertain") throw new Error(`${run} may have been published; it must be verified first`);
      if (st.state === "in_progress" && now - Date.parse(st.started_at) <= STALE_ATTEMPT_MS) throw new Error(`${run}: an attempt started at ${st.started_at} may still be running`);
      if (st.state === "in_progress" && st.events.includes("publish_requested")) throw new Error(`${run}: a publish request was sent; it must be verified first`);
      if (st.state === "new") throw new Error(`${run} is not failed; nothing to reset`);
      this.appendIn(entries, { key, run, event: "owner_reset", data: { reason: reason.trim(), previous_state: st.state, previous_attempts: st.attempts } }, at, { verified: true });
      return { action: "reset", run, previous_state: st.state, previous_attempts: st.attempts };
    });
  }
}
