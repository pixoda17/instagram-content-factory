// Meta Graph API client for the Worker (port of tools/publish/meta-client.mjs, fetch-based). The token travels only
// in the Authorization header and is redacted from every error. Parameters go in a form body, never the URL.
// Video delivery: Meta fetches the Reel itself from a short-lived private R2 link (video_url), so the Worker never
// streams the ~80 MB file (Workers Free allows 10 ms CPU per invocation).
export class MetaError extends Error {
  constructor(message, { status = null, code = null, transient = false, maybeApplied = false } = {}) {
    super(message); this.name = "MetaError"; this.status = status; this.code = code; this.transient = transient; this.maybeApplied = maybeApplied;
  }
}

export function createMetaClient({ token, igUserId, graphHost = "https://graph.facebook.com", version = "v27.0", timeoutMs = 30000, fetchImpl = globalThis.fetch }) {
  if (!token) throw new MetaError("IG_ACCESS_TOKEN is not set (Worker secret)");
  if (!igUserId) throw new MetaError("IG_USER_ID is not set (Worker secret)");
  const redact = (s) => String(s).split(token).join("[REDACTED]");
  const url = (path, params) => { const u = new URL(`${graphHost}/${version}/${path}`); for (const [k, v] of Object.entries(params ?? {})) if (v !== undefined && v !== null) u.searchParams.set(k, String(v)); return u.toString(); };
  const call = async (method, path, { query = null, form = null, mutating = false } = {}) => {
    const target = url(path, query);
    let res;
    try {
      res = await fetchImpl(target, {
        method, headers: { Authorization: `Bearer ${token}`, ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
        body: form ? new URLSearchParams(Object.entries(form).filter(([, v]) => v !== undefined && v !== null).map(([k, v]) => [k, String(v)])).toString() : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      // A mutating request that timed out or lost its connection MAY have been applied by Meta.
      throw new MetaError(redact(`${method} /${version}/${path}: ${e.name === "TimeoutError" || e.name === "AbortError" ? "timed out" : e.message}`), { transient: true, maybeApplied: mutating });
    }
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
    if (!res.ok || json?.error) {
      const err = json?.error ?? {};
      const transient = res.status === 429 || res.status >= 500 || err.is_transient === true || [1, 2, 4, 17, 32, 613].includes(err.code);
      throw new MetaError(redact(`${method} /${version}/${path}: HTTP ${res.status} ${err.message ?? text.slice(0, 200)}`), { status: res.status, code: err.code ?? null, transient, maybeApplied: mutating && res.status >= 500 });
    }
    return json ?? text;
  };
  return {
    redact,
    publishingLimit: () => call("GET", `${igUserId}/content_publishing_limit`, { query: { fields: "config,quota_usage" } }),
    /** Step 1: a REELS container that Meta fills by downloading videoUrl itself. Returns { id }. */
    createReelContainer: ({ caption, videoUrl, thumbOffsetMs = 0, shareToFeed = true }) =>
      call("POST", `${igUserId}/media`, { form: { media_type: "REELS", video_url: videoUrl, caption, share_to_feed: shareToFeed, thumb_offset: thumbOffsetMs }, mutating: true }),
    containerStatus: (id) => call("GET", id, { query: { fields: "status_code,status" } }),
    publish: (creationId) => call("POST", `${igUserId}/media_publish`, { form: { creation_id: creationId }, mutating: true }),
    media: (id) => call("GET", id, { query: { fields: "id,permalink,timestamp,media_type,caption" } }),
    recentMedia: (limit = 25) => call("GET", `${igUserId}/media`, { query: { fields: "id,caption,timestamp,permalink", limit } }),
  };
}
