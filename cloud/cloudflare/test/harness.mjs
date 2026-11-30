// Local, offline stand-ins for Cloudflare and Meta. No network, no Cloudflare account, no real Instagram.
import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes } from "node:crypto";
import { PublisherStateDO } from "../src/worker.js";
import { presignGet } from "../src/presign.js";
import { sign } from "../src/approval.js";

export const TEST_KEY_ID = "test-key";
export const TEST_KEY = randomBytes(32).toString("hex"); // random per test run; never a real key
export const KEYS = { [TEST_KEY_ID]: TEST_KEY };
export const sha = (b) => createHash("sha256").update(b).digest("hex");

/** Durable Object SQLite storage with the same API shape (sql.exec(...).toArray(), transactionSync). */
export function sqlStorage() {
  const db = new DatabaseSync(":memory:");
  const sql = { exec: (q, ...b) => { const rows = db.prepare(q).all(...b); return { toArray: () => rows, one: () => rows[0] }; } };
  let depth = 0;
  const transactionSync = (fn) => {
    if (depth) return fn();
    depth++; db.exec("BEGIN IMMEDIATE");
    try { const r = fn(); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; } finally { depth--; }
  };
  return { sql, transactionSync, db };
}

/** A Durable Object instance plus an RPC-like stub (async calls, structured-clone of arguments and results). */
export function durableObject(env) {
  const storage = sqlStorage();
  const instance = new PublisherStateDO({ storage }, env);
  const stub = new Proxy({}, { get: (_, name) => async (...args) => structuredClone(await instance[name](...args.map((a) => structuredClone(a)))) });
  return { instance, stub, storage };
}

export function clock(iso) {
  let t = Date.parse(iso);
  return { now: () => new Date(t), advance: (ms) => { t += ms; }, set: (s) => { t = Date.parse(s); } };
}

const ms = (d) => { const m = String(d).match(/^(\d+)\s*(second|minute|hour)s?$/); if (!m) throw new Error(`bad duration ${d}`); return Number(m[1]) * { second: 1000, minute: 60000, hour: 3600000 }[m[2]]; };
export class Crash extends Error { constructor(where) { super(`simulated crash ${where}`); this.name = "Crash"; } }

/**
 * Cloudflare Workflows step semantics: a completed step's (JSON-serialisable) result is persisted and replayed on
 * resume; a step that throws is retried up to retries.limit; sleep advances the fake clock. crash = { after: name }
 * or { before: name } simulates the machine dying (result NOT persisted).
 */
export class Steps {
  constructor({ clk, memo = new Map(), crash = null } = {}) { this.clk = clk; this.memo = memo; this.crash = crash; this.ran = []; this.configs = new Map(); }
  async do(name, opts, fn) {
    if (typeof opts === "function") { fn = opts; opts = {}; }
    if (this.dead) throw new Crash(`machine is down (${name} not run)`); // a real crash ends the instance: no step after it runs
    if (this.memo.has(name)) return structuredClone(this.memo.get(name));
    this.configs.set(name, opts);
    if (this.crash?.before === name) { this.dead = true; throw new Crash(`before ${name}`); }
    const limit = opts?.retries?.limit ?? 5;
    for (let attempt = 0; ; attempt++) {
      try {
        const v = await fn();
        if (this.crash?.after === name) { this.dead = true; throw new Crash(`after ${name}`); }
        const saved = v === undefined ? null : JSON.parse(JSON.stringify(v));
        this.memo.set(name, saved); this.ran.push(name);
        return structuredClone(saved);
      } catch (e) { if (e instanceof Crash || attempt >= limit) throw e; }
    }
  }
  async sleep(name, dur) { if (this.memo.has(name)) return; this.clk.advance(ms(dur)); this.memo.set(name, true); }
}

/** Private R2 bucket: objects with an optional SHA-256 checksum; serves only valid, unexpired presigned links. */
export class FakeR2 {
  constructor({ clk, accountId = "acct123", bucket = "creamstack-reels", accessKeyId = "AKTEST", secretAccessKey = randomBytes(20).toString("hex") } = {}) {
    Object.assign(this, { clk, accountId, bucket, accessKeyId, secretAccessKey }); this.objects = new Map(); this.downloads = [];
  }
  put(key, bytes, { checksum = true } = {}) { this.objects.set(key, { bytes: Buffer.from(bytes), sha256: checksum ? createHash("sha256").update(bytes).digest() : null }); }
  /** The R2 binding's head(): { size, checksums: { sha256: ArrayBuffer } }. */
  async head(key) { const o = this.objects.get(key); return o ? { size: o.bytes.length, checksums: o.sha256 ? { sha256: o.sha256.buffer.slice(o.sha256.byteOffset, o.sha256.byteOffset + 32) } : {} } : null; }
  env() { return { MEDIA: this, R2_ACCOUNT_ID: this.accountId, R2_BUCKET: this.bucket, R2_ACCESS_KEY_ID: this.accessKeyId, R2_SECRET_ACCESS_KEY: this.secretAccessKey }; }
  /** What a GET of a presigned link returns: 200 bytes, 403 bad signature, 403 expired, 404 missing. */
  serve(link) {
    const u = new URL(link);
    const [, bucket, ...rest] = u.pathname.split("/"); const key = rest.map(decodeURIComponent).join("/");
    const date = u.searchParams.get("X-Amz-Date"), expires = Number(u.searchParams.get("X-Amz-Expires"));
    const t = Date.parse(`${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}T${date.slice(9, 11)}:${date.slice(11, 13)}:${date.slice(13, 15)}Z`);
    const expect = presignGet({ host: u.host, path: `/${bucket}/${key}`, accessKeyId: this.accessKeyId, secretAccessKey: this.secretAccessKey, expires, now: new Date(t) });
    this.downloads.push({ key, at: this.clk.now().toISOString() });
    if (expect !== link) return { status: 403, reason: "SignatureDoesNotMatch" };
    if (this.clk.now().getTime() > t + expires * 1000) return { status: 403, reason: "expired" };
    const o = bucket === this.bucket && this.objects.get(key);
    return o ? { status: 200, bytes: o.bytes } : { status: 404 };
  }
}

/**
 * Fake Graph API (fetch implementation). Meta downloads video_url through FakeR2.serve(). Scenarios:
 *  statuses: list of status_code values returned in turn (default FINISHED); containerError; publishLostOnce
 *  (applied, then the connection drops); publish400; unauthorized; quotaFull; existing: [{caption}] already posted.
 */
export class FakeMeta {
  constructor({ r2, clk, scenario = {}, token = "fake-token-" + randomBytes(8).toString("hex"), igUserId = "1789" } = {}) {
    Object.assign(this, { r2, clk, scenario, token, igUserId });
    this.containers = new Map(); this.media = new Map(); this.calls = []; this.n = 0; this.published = 0;
    for (const m of scenario.existing ?? []) { const id = `M${++this.n}`; this.media.set(id, { id, caption: m.caption, permalink: `https://www.instagram.com/reel/${id}/`, timestamp: "2026-12-01T00:00:00+0000" }); }
    this.fetch = this.fetch.bind(this);
  }
  client(createMetaClient) { return createMetaClient({ token: this.token, igUserId: this.igUserId, graphHost: "https://graph.fake", fetchImpl: this.fetch }); }
  async fetch(url, init = {}) {
    const u = new URL(url), method = init.method ?? "GET", p = u.pathname.replace(/^\/v\d+\.\d+/, "");
    const form = init.body ? Object.fromEntries(new URLSearchParams(init.body)) : {};
    this.calls.push({ method, path: p, form, auth: init.headers?.Authorization === `Bearer ${this.token}` });
    const res = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    if (this.scenario.unauthorized || init.headers?.Authorization !== `Bearer ${this.token}`) return res(401, { error: { message: "Error validating access token", code: 190 } });
    const me = `/${this.igUserId}`;
    if (p === `${me}/content_publishing_limit`) return res(200, { data: [{ quota_usage: this.scenario.quotaFull ? 100 : this.published, config: { quota_total: 100 } }] });
    if (p === `${me}/media` && method === "POST") {
      const id = `C${++this.n}`;
      const got = this.r2.serve(form.video_url);
      const statuses = got.status === 200 ? [...(this.scenario.containerError ? ["ERROR"] : this.scenario.statuses ?? ["FINISHED"])] : ["ERROR"];
      this.containers.set(id, { id, caption: form.caption, thumb_offset: form.thumb_offset, statuses, status: "IN_PROGRESS", fetched: got.status, bytes: got.bytes?.length ?? 0 });
      return res(200, { id });
    }
    if (p === `${me}/media` && method === "GET") return res(200, { data: [...this.media.values()].reverse() });
    if (p === `${me}/media_publish` && method === "POST") {
      const c = this.containers.get(form.creation_id);
      if (this.scenario.publish400) return res(400, { error: { message: "(#9007) Media ID is not available", code: 9007 } });
      if (!c || c.status !== "FINISHED") return res(400, { error: { message: "Media ID is not available", code: 9007 } });
      const id = `M${++this.n}`;
      this.media.set(id, { id, caption: c.caption, permalink: `https://www.instagram.com/reel/${id}/`, timestamp: "2026-12-01T03:30:05+0000", media_type: "VIDEO" });
      c.status = "PUBLISHED"; this.published++;
      if (this.scenario.publishLostOnce && !this.lost) { this.lost = true; throw new TypeError("Network connection lost"); }
      return res(200, { id });
    }
    const one = p.match(/^\/(\w+)$/);
    if (one && this.containers.has(one[1])) {
      const c = this.containers.get(one[1]);
      if (c.status !== "PUBLISHED") c.status = c.statuses.length > 1 ? c.statuses.shift() : c.statuses[0];
      return res(200, { id: c.id, status_code: c.status, status: c.status });
    }
    if (one && this.media.has(one[1])) return res(200, this.media.get(one[1]));
    return res(404, { error: { message: `fake: no route ${method} ${p}` } });
  }
}

/** Env for the Worker under test, with a Workflow binding that refuses duplicate instance ids. */
export function makeEnv({ r2, live = false, adminToken = randomBytes(24).toString("hex"), extra = {} } = {}) {
  const env = { PUBLISHING_LIVE: live ? "true" : "false", SIGNING_KEYS: JSON.stringify(KEYS), ADMIN_TOKEN: adminToken, ...(r2 ? r2.env() : {}), ...extra };
  const d = durableObject(env);
  env.STATE = { getByName: () => d.stub };
  const instances = new Map();
  env.SLOT_WORKFLOW = { create: async ({ id, params }) => { if (instances.has(id)) throw new Error(`instance ${id} already exists`); instances.set(id, params); return { id }; }, instances };
  return { env, do: d };
}

export const signed = (record) => sign(record, TEST_KEY, TEST_KEY_ID);
