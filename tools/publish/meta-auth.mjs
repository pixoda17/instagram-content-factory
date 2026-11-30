// One-time Meta login for the publisher: Instagram API with Unified Login (built on Facebook Login for Business).
// The OWNER runs it on this Windows PC with the app's values in .env; Claude is denied running it.
//
//   node --env-file=.env tools/publish/meta-auth.mjs login-url              print the login link (no secrets in it)
//   node --env-file=.env tools/publish/meta-auth.mjs listen                 wait on this PC for Meta's redirect
//                                                                           (only when META_REDIRECT_URI is a localhost URL)
//   node --env-file=.env tools/publish/meta-auth.mjs exchange --url "<the full address Meta redirected your browser to>"
//
// .env must contain (you set them; nothing is invented here):
//   META_APP_ID, META_APP_SECRET, META_CONFIG_ID (your existing Unified Login configuration ID),
//   META_REDIRECT_URI (exactly the Redirect URL saved in the App Dashboard), optional META_IG_USERNAME (default creamstack.io)
// Result: IG_ACCESS_TOKEN (system-user access token) and IG_USER_ID written into .env. The app secret and the token are
// never printed, logged or placed in any file other than .env.
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { pathToFileURL } from "node:url";
import { PROJECT_ROOT } from "../lib/schemas.mjs";

export const STATE_FILE = join(PROJECT_ROOT, ".tmp", "meta-oauth-state.json");
const STATE_MAX_AGE_MS = 15 * 60 * 1000;
const REQUIRED = ["META_APP_ID", "META_CONFIG_ID", "META_REDIRECT_URI"];

export function readSettings(env = process.env) {
  const missing = REQUIRED.filter((k) => !env[k]);
  if (missing.length) throw new Error(`missing in .env: ${missing.join(", ")}`);
  const redirect = new URL(env.META_REDIRECT_URI); // throws on a malformed value
  return { appId: env.META_APP_ID, configId: env.META_CONFIG_ID, redirectUri: redirect.toString(), igUsername: env.META_IG_USERNAME || "creamstack.io", graphVersion: env.META_GRAPH_VERSION || "v27.0" };
}

/** Login URL for the Unified Login configuration. Contains no secret. Saves a one-time state value (CSRF check). */
export function buildLoginUrl(settings, { stateFile = STATE_FILE, now = Date.now(), dialogHost = "https://www.facebook.com" } = {}) {
  const state = randomBytes(24).toString("hex");
  mkdirSync(dirname(stateFile), { recursive: true });
  writeFileSync(stateFile, JSON.stringify({ state, created_at: now, redirect_uri: settings.redirectUri }));
  const u = new URL(`${dialogHost}/dialog/oauth`);
  u.searchParams.set("client_id", settings.appId);
  u.searchParams.set("config_id", settings.configId);
  u.searchParams.set("redirect_uri", settings.redirectUri);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("state", state);
  return u.toString();
}

/** Check the state returned by Meta against the saved one (single use, 15-minute lifetime). */
export function checkState(returned, { stateFile = STATE_FILE, now = Date.now() } = {}) {
  if (!existsSync(stateFile)) throw new Error("no login in progress: run login-url first");
  const saved = JSON.parse(readFileSync(stateFile, "utf8"));
  rmSync(stateFile, { force: true }); // single use, whatever the outcome
  const a = Buffer.from(String(returned ?? "")), b = Buffer.from(saved.state);
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new Error("state mismatch: this redirect did not come from the login link you just opened");
  if (now - saved.created_at > STATE_MAX_AGE_MS) throw new Error("login link expired (older than 15 minutes): run login-url again");
  return saved;
}

/** Parse Meta's redirect (full URL or query string): returns { code, state } or throws with Meta's error. */
export function parseRedirect(urlOrQuery) {
  const s = String(urlOrQuery).trim();
  const q = new URLSearchParams(s.includes("?") ? s.slice(s.indexOf("?") + 1).split("#")[0] : s);
  if (q.get("error")) throw new Error(`Meta returned an error: ${q.get("error")}${q.get("error_description") ? ` (${q.get("error_description")})` : ""}`);
  if (!q.get("code")) throw new Error("no code in the redirect address");
  return { code: q.get("code"), state: q.get("state") };
}

/** Update or add KEY=value lines in an env file, keeping every other line. Values are never printed. */
export function writeEnv(file, updates) {
  const lines = existsSync(file) ? readFileSync(file, "utf8").split(/\r?\n/) : [];
  for (const [k, v] of Object.entries(updates)) {
    if (/[\r\n]/.test(v)) throw new Error(`refusing to write a multi-line value for ${k}`);
    const i = lines.findIndex((l) => l.startsWith(`${k}=`));
    if (i >= 0) lines[i] = `${k}=${v}`; else { if (lines.length && lines.at(-1) === "") lines.pop(); lines.push(`${k}=${v}`, ""); }
  }
  writeFileSync(file, lines.join("\n"));
}

/**
 * Exchange the code for a system-user access token (server to server), find the Instagram account assigned to it,
 * and save both to .env. Returns only non-secret facts.
 */
export async function exchangeAndSave({ settings, appSecret, code, envFile, graphHost = "https://graph.facebook.com", fetchImpl = globalThis.fetch }) {
  if (!appSecret) throw new Error("META_APP_SECRET is missing in .env");
  const redact = (s) => [appSecret, code].reduce((t, x) => (x ? t.split(x).join("[REDACTED]") : t), String(s));
  const get = async (path, params, token = null) => {
    const u = new URL(`${graphHost}/${settings.graphVersion}/${path}`);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    let res;
    try { res = await fetchImpl(u.toString(), { headers: token ? { Authorization: `Bearer ${token}` } : {} }); }
    catch (e) { throw new Error(redact(`${path}: ${e.message}`)); }
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.error) throw new Error(redact(`${path}: HTTP ${res.status} ${j.error?.message ?? ""}`.trim()));
    return j;
  };
  const tok = await get("oauth/access_token", { client_id: settings.appId, client_secret: appSecret, redirect_uri: settings.redirectUri, code });
  if (!tok.access_token) throw new Error("Meta returned no access token");
  const redactAll = (s) => redact(s).split(tok.access_token).join("[REDACTED]");
  let accounts;
  try { accounts = (await get("me/assigned_instagram_accounts", { fields: "id,username" }, tok.access_token)).data ?? []; }
  catch (e) { throw new Error(redactAll(e.message)); }
  if (!accounts.length) throw new Error("the token has no Instagram account assigned: check the configuration's assets in Meta");
  const match = accounts.filter((a) => a.username === settings.igUsername);
  const chosen = match.length === 1 ? match[0] : accounts.length === 1 && !accounts[0].username ? accounts[0] : null;
  if (!chosen) throw new Error(`could not pick the Instagram account: assigned ${accounts.map((a) => a.username ?? a.id).join(", ")}; set META_IG_USERNAME`);
  writeEnv(envFile, { IG_ACCESS_TOKEN: tok.access_token, IG_USER_ID: String(chosen.id) });
  return { ig_user_id: String(chosen.id), username: chosen.username ?? null, token_type: tok.token_type ?? "bearer", expires_in_s: tok.expires_in ?? null, saved_to: envFile };
}

/** Local callback for a localhost Redirect URL: waits for one redirect, then exchanges and saves. */
export function listenOnce({ settings, onRedirect, host = "127.0.0.1" }) {
  const u = new URL(settings.redirectUri);
  if (!["localhost", "127.0.0.1"].includes(u.hostname)) throw new Error(`listen only works when META_REDIRECT_URI points to this PC (localhost); yours is ${u.origin}. Use: exchange --url "<redirected address>"`);
  if (u.protocol !== "http:") throw new Error("listen serves plain http on localhost only; for an https Redirect URL use: exchange --url \"<redirected address>\"");
  const port = Number(u.port || 80);
  return new Promise((resolveP, rejectP) => {
    const server = createServer(async (req, res) => {
      const r = new URL(req.url, `http://${req.headers.host}`);
      if (r.pathname !== u.pathname) { res.writeHead(404); return res.end("not found"); }
      const done = (code, msg) => { res.writeHead(code, { "Content-Type": "text/plain; charset=utf-8" }); res.end(msg); server.close(); };
      try { const out = await onRedirect(r.search); done(200, "Instagram connection saved. You can close this tab."); resolveP(out); }
      catch (e) { done(400, `Login failed: ${e.message}`); rejectP(e); }
    });
    server.on("error", rejectP);
    server.listen(port, host);
  });
}

async function handleRedirect(query, { env = process.env, envFile, fetchImpl, graphHost, stateFile = STATE_FILE } = {}) {
  const settings = readSettings(env);
  const { code, state } = parseRedirect(query);
  const saved = checkState(state, { stateFile });
  if (saved.redirect_uri !== settings.redirectUri) throw new Error("META_REDIRECT_URI changed since the login link was made: run login-url again");
  return exchangeAndSave({ settings, appSecret: env.META_APP_SECRET, code, envFile, fetchImpl, graphHost });
}
export { handleRedirect };

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const a = process.argv.slice(2), cmd = a[0], get = (f) => { const i = a.indexOf(f); return i > -1 ? a[i + 1] : null; };
  const envFile = resolve(get("--env-file") ?? join(PROJECT_ROOT, ".env"));
  const say = (o) => console.log(JSON.stringify(o, null, 2));
  try {
    if (cmd === "login-url") { const url = buildLoginUrl(readSettings()); console.log(`Open this link in your browser, log in and choose creamstack.io (valid 15 minutes):\n${url}`); }
    else if (cmd === "listen") { const settings = readSettings(); console.log(`Waiting for Meta's redirect on ${settings.redirectUri} ... (run login-url in another window and open the link)`); say(await listenOnce({ settings, onRedirect: (q) => handleRedirect(q, { envFile }) })); }
    else if (cmd === "exchange") { if (!get("--url")) throw new Error('usage: exchange --url "<redirected address>"'); say(await handleRedirect(get("--url"), { envFile })); }
    else { console.error("usage: meta-auth.mjs <login-url|listen|exchange --url ...> [--env-file .env]"); process.exit(1); }
  } catch (e) { console.error(`ERROR: ${e.message}`); process.exit(1); }
}
