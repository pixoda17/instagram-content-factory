// The only code that talks to Meta (Instagram API with Unified Login, built on Facebook Login for Business). The token comes from the
// environment (IG_ACCESS_TOKEN, loaded by the owner from .env); it is sent only in the Authorization header and is
// redacted from every error. No retries happen here except for network-level failures of idempotent GET calls;
// publishing decisions (retry or not) belong to publisher.mjs.
import { readFileSync, statSync } from "node:fs";

export class MetaError extends Error {
  constructor(message, { status = null, code = null, transient = false, maybeApplied = false } = {}) {
    super(message); this.status = status; this.code = code; this.transient = transient; this.maybeApplied = maybeApplied;
  }
}

/**
 * Time limit for the video upload: a 60 s request limit is far too short for an ~80 MB Reel on a home connection
 * (Day 1, 27 Nov 2026: the upload was cut off at 60 s). Allows 2 min plus 1 Mbit/s for the file, between the normal
 * request limit and 20 min.
 */
export const uploadTimeoutFor = (bytes, baseMs = 60000) => Math.min(20 * 60000, Math.max(baseMs, 120000 + Math.ceil((bytes * 8) / 1e6) * 1000));

export function createClient({ token, igUserId, graphHost, uploadHost, version, timeoutMs = 60000, uploadTimeoutMs = null, fetchImpl = globalThis.fetch }) {
  if (!token) throw new MetaError("IG_ACCESS_TOKEN is not set (load it from .env: node --env-file=.env …)");
  if (!igUserId) throw new MetaError("IG_USER_ID is not set");
  const redact = (s) => String(s).split(token).join("[REDACTED]");
  const call = async (method, url, { body = null, headers = {}, mutating = false, timeout = timeoutMs } = {}) => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeout);
    let res;
    try {
      res = await fetchImpl(url, { method, body, headers: { Authorization: `Bearer ${token}`, ...headers }, signal: ctl.signal });
    } catch (e) {
      // A mutating request that timed out or lost its connection MAY have been applied by Meta.
      throw new MetaError(redact(`${method} ${new URL(url).pathname}: ${e.name === "AbortError" ? `timed out after ${Math.round(timeout / 1000)} s` : e.message}`), { transient: true, maybeApplied: mutating });
    } finally { clearTimeout(timer); }
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
    if (!res.ok || json?.error) {
      const err = json?.error ?? {};
      const transient = res.status === 429 || res.status >= 500 || err.is_transient === true || [1, 2, 4, 17, 32, 613].includes(err.code);
      throw new MetaError(redact(`${method} ${new URL(url).pathname}: HTTP ${res.status} ${err.message ?? text.slice(0, 200)}`), { status: res.status, code: err.code ?? null, transient, maybeApplied: mutating && res.status >= 500 });
    }
    return json ?? text;
  };
  const g = (path, params = {}) => { const u = new URL(`${graphHost}/${version}/${path}`); for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) u.searchParams.set(k, String(v)); return u.toString(); };

  return {
    redact,
    /** Read-only: the account behind the token. */
    account: () => call("GET", g(igUserId, { fields: "id,username,name,media_count" })), // no account_type on graph.facebook.com
    /** Read-only: Instagram accounts assigned to a Unified Login (system-user) token. */
    assignedInstagramAccounts: () => call("GET", g("me/assigned_instagram_accounts", { fields: "id,username" })),
    /** Read-only: current publishing usage in the rolling 24 h window. */
    publishingLimit: () => call("GET", g(`${igUserId}/content_publishing_limit`, { fields: "config,quota_usage" })),
    /** Step 1: a REELS container for a resumable upload. Returns { id, uri }. */
    createReelContainer: ({ caption, thumbOffsetMs = 0, shareToFeed = true }) =>
      call("POST", g(`${igUserId}/media`, { media_type: "REELS", upload_type: "resumable", caption, share_to_feed: shareToFeed, thumb_offset: thumbOffsetMs }), { mutating: true }),
    /** Step 2: upload the local file to the container's upload URI (rupload host). */
    upload: async (uri, filePath) => {
      const size = statSync(filePath).size;
      const url = uri.startsWith("http") ? uri : `${uploadHost}/${uri.replace(/^\//, "")}`;
      // Meta documents "Authorization: OAuth <token>" for rupload.facebook.com.
      return call("POST", url, { body: readFileSync(filePath), headers: { Authorization: `OAuth ${token}`, offset: "0", file_size: String(size), "Content-Type": "application/octet-stream" }, mutating: true, timeout: uploadTimeoutMs ?? uploadTimeoutFor(size, timeoutMs) });
    },
    /** Read-only: container processing state: EXPIRED, ERROR, FINISHED, IN_PROGRESS, PUBLISHED. */
    containerStatus: (id) => call("GET", g(id, { fields: "status_code,status" })),
    /** Step 3: publish a FINISHED container. Returns { id } of the new media. */
    publish: (creationId) => call("POST", g(`${igUserId}/media_publish`, { creation_id: creationId }), { mutating: true }),
    /** Read-only: one published media object. */
    media: (id) => call("GET", g(id, { fields: "id,permalink,timestamp,media_type,caption" })),
    /** Read-only: recent media on the account (used to confirm a doubtful publish). */
    recentMedia: (limit = 10) => call("GET", g(`${igUserId}/media`, { fields: "id,permalink,timestamp,caption", limit })),
    /** Read-only: media insights; Meta omits metrics without data. */
    insights: (mediaId, metrics) => call("GET", g(`${mediaId}/insights`, { metric: metrics.join(",") })),
  };
}
