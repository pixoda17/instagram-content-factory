// Local fake of the Instagram Graph API publishing endpoints, for tests only (127.0.0.1, random port, no network).
// Scenarios let tests reproduce failures: container ERROR, publish timeout after Meta applied it, 401, 429.
import { createServer } from "node:http";

export async function startMockGraph({ token = "test-token", igUserId = "1789", scenario = {} } = {}) {
  const state = { containers: new Map(), media: new Map(), calls: [], published: 0, n: 0 };
  const server = createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    const chunks = []; req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      state.calls.push({ method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), bytes: Buffer.concat(chunks).length });
      const send = (code, body) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
      const p = url.pathname.replace(/^\/v[\d.]+\//, "/");
      // OAuth code exchange (Unified Login): no bearer token; checks app id, secret, redirect URI and code.
      if (p === "/oauth/access_token") {
        const o = scenario.oauth ?? {};
        const ok = url.searchParams.get("client_id") === o.appId && url.searchParams.get("client_secret") === o.appSecret && url.searchParams.get("redirect_uri") === o.redirectUri && url.searchParams.get("code") === o.code;
        return ok ? send(200, { access_token: token, token_type: "bearer" }) : send(400, { error: { message: "Error validating verification code", code: 100 } });
      }
      // Token introspection with an app access token "<app id>|<secret>" (no bearer).
      if (p === "/debug_token") {
        const o = scenario.oauth ?? {};
        if (url.searchParams.get("access_token") !== `${o.appId}|${o.appSecret}`) return send(400, { error: { message: "Invalid app access token", code: 190 } });
        const valid = url.searchParams.get("input_token") === token;
        return send(200, { data: { app_id: o.appId, type: scenario.tokenType ?? "SYSTEM_USER", is_valid: valid && !scenario.tokenInvalid, expires_at: scenario.expiresAt ?? 0, scopes: scenario.scopes ?? ["instagram_basic", "instagram_content_publish", "instagram_manage_insights"] } });
      }
      const isUpload = /^\/ig-api-upload\//.test(url.pathname);
      const expected = isUpload ? `OAuth ${token}` : `Bearer ${token}`; // Meta documents "OAuth <token>" for rupload
      if (req.headers.authorization !== expected) return send(401, { error: { message: "Invalid OAuth access token", code: 190 } });
      if (scenario.unauthorized) return send(401, { error: { message: "Error validating access token", code: 190 } });
      if (p === "/me/assigned_instagram_accounts") return send(200, { data: scenario.assigned ?? [{ id: igUserId, username: "creamstack.io" }] });
      // upload host: /ig-api-upload/<version>/<container>
      const up = url.pathname.match(/^\/ig-api-upload\/[^/]+\/(\w+)$/);
      if (up && req.method === "POST") {
        const c = state.containers.get(up[1]);
        if (!c) return send(404, { error: { message: "unknown container" } });
        c.uploaded = Number(req.headers.file_size); c.status = scenario.containerError ? "ERROR" : "FINISHED";
        return send(200, { success: true });
      }
      if (p === `/${igUserId}` && req.method === "GET") {
        // Like the real graph.facebook.com IG User node: account_type is not a field there.
        if ((url.searchParams.get("fields") ?? "").split(",").includes("account_type")) return send(400, { error: { message: "(#100) Tried accessing nonexisting field (account_type)", code: 100 } });
        return send(200, { id: igUserId, username: "creamstack.io", name: "Creamstack", media_count: state.media.size });
      }
      if (p === `/${igUserId}/content_publishing_limit`) return send(200, { data: [{ quota_usage: state.published, config: { quota_total: 100, quota_duration: 86400 } }] });
      if (p === `/${igUserId}/media` && req.method === "POST") {
        if (scenario.rateLimited) return send(429, { error: { message: "Application request limit reached", code: 4, is_transient: true } });
        const id = `C${++state.n}`;
        state.containers.set(id, { id, caption: url.searchParams.get("caption"), status: "IN_PROGRESS", uploaded: 0 });
        return send(200, { id, uri: `${scenario.uploadBase}/ig-api-upload/v27.0/${id}` });
      }
      if (p === `/${igUserId}/media` && req.method === "GET") return send(200, { data: [...state.media.values()].reverse() });
      if (p === `/${igUserId}/media_publish` && req.method === "POST") {
        const c = state.containers.get(url.searchParams.get("creation_id"));
        if (!c || c.status !== "FINISHED") return send(400, { error: { message: "Media ID is not available", code: 9007 } });
        const mid = `M${++state.n}`;
        state.media.set(mid, { id: mid, permalink: `https://www.instagram.com/reel/${mid}/`, timestamp: "2026-12-01T03:30:05+0000", caption: c.caption, media_type: "VIDEO" });
        c.status = "PUBLISHED"; state.published++;
        if (scenario.publishTimeoutOnce && !state.timedOut) { state.timedOut = true; return; } // applied, but no answer (client times out)
        return send(200, { id: mid });
      }
      const one = p.match(/^\/(\w+)$/);
      if (one && state.containers.has(one[1])) { const c = state.containers.get(one[1]); return send(200, { id: c.id, status_code: c.status, status: c.status }); }
      if (one && state.media.has(one[1])) return send(200, state.media.get(one[1]));
      const ins = p.match(/^\/(\w+)\/insights$/);
      if (ins && state.media.has(ins[1])) return send(200, { data: [{ name: "reach", values: [{ value: 42 }] }, { name: "views", values: [{ value: 100 }] }] });
      send(404, { error: { message: `mock: no route ${req.method} ${url.pathname}` } });
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  scenario.uploadBase = base;
  return { base, state, token, igUserId, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }) };
}
