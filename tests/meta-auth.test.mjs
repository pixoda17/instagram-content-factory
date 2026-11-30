// Unified Login helper (tools/publish/meta-auth.mjs): login link, CSRF state, code exchange, account selection,
// .env writing, local callback listener, and that secrets never leak. Uses the local fake Graph API only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createServer } from "node:net";
import { makeTemp } from "./helpers.mjs";
import { readSettings, buildLoginUrl, checkState, parseRedirect, writeEnv, exchangeAndSave, listenOnce, handleRedirect } from "../tools/publish/meta-auth.mjs";
import { startMockGraph } from "../tools/publish/mock-graph.mjs";
import { createClient } from "../tools/publish/meta-client.mjs";

const SECRET = "app-secret-XYZ-987";
const env = (o = {}) => ({ META_APP_ID: "1234", META_CONFIG_ID: "cfg-555", META_REDIRECT_URI: "https://example.invalid/meta/callback", META_APP_SECRET: SECRET, ...o });
const freePort = () => new Promise((r) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });

test("settings: required values come from .env; nothing is invented", () => {
  assert.throws(() => readSettings({}), /META_APP_ID, META_CONFIG_ID, META_REDIRECT_URI/);
  assert.throws(() => readSettings(env({ META_REDIRECT_URI: "not a url" })));
  const s = readSettings(env());
  assert.equal(s.configId, "cfg-555"); assert.equal(s.igUsername, "creamstack.io");
});

test("login link: Unified Login parameters, one-time state, no secret", () => {
  const dir = makeTemp("auth"), stateFile = join(dir, "state.json");
  const url = new URL(buildLoginUrl(readSettings(env()), { stateFile }));
  assert.equal(url.origin + url.pathname, "https://www.facebook.com/dialog/oauth");
  assert.equal(url.searchParams.get("client_id"), "1234");
  assert.equal(url.searchParams.get("config_id"), "cfg-555");
  assert.equal(url.searchParams.get("redirect_uri"), "https://example.invalid/meta/callback");
  assert.equal(url.searchParams.get("response_type"), "code");
  assert.equal(url.searchParams.get("state").length, 48);
  assert.ok(!url.toString().includes(SECRET));
  assert.ok(!url.searchParams.has("scope"), "permissions come from the Meta configuration, not the link");
  assert.ok(!readFileSync(stateFile, "utf8").includes(SECRET));
});

test("state check: wrong, reused or expired state is refused", () => {
  const dir = makeTemp("auth"), stateFile = join(dir, "state.json");
  const st = new URL(buildLoginUrl(readSettings(env()), { stateFile, now: 1000 })).searchParams.get("state");
  assert.throws(() => checkState("x".repeat(48), { stateFile }), /state mismatch/);
  assert.throws(() => checkState(st, { stateFile }), /no login in progress/, "single use even after a failure");
  const st2 = new URL(buildLoginUrl(readSettings(env()), { stateFile, now: 0 })).searchParams.get("state");
  assert.throws(() => checkState(st2, { stateFile, now: 16 * 60 * 1000 }), /expired/);
});

test("redirect parsing: code and state, or Meta's error", () => {
  assert.deepEqual(parseRedirect("https://x/cb?code=abc&state=s1#_=_"), { code: "abc", state: "s1" });
  assert.throws(() => parseRedirect("https://x/cb?error=access_denied&error_description=User+denied"), /access_denied \(User denied\)/);
  assert.throws(() => parseRedirect("https://x/cb?state=s1"), /no code/);
});

test("writeEnv: updates or adds keys and keeps every other line", () => {
  const f = join(makeTemp("env"), ".env");
  writeFileSync(f, "META_APP_ID=1234\nIG_ACCESS_TOKEN=old\n# comment\n");
  writeEnv(f, { IG_ACCESS_TOKEN: "new", IG_USER_ID: "1789" });
  assert.equal(readFileSync(f, "utf8"), "META_APP_ID=1234\nIG_ACCESS_TOKEN=new\n# comment\nIG_USER_ID=1789\n");
  assert.throws(() => writeEnv(f, { X: "a\nb" }), /multi-line/);
});

test("exchange: code → system-user token → assigned Instagram account, saved to .env; secrets never in output", async () => {
  const s = readSettings(env());
  const mock = await startMockGraph({ token: "SUAT-token-abc", igUserId: "17841400000000001", scenario: { oauth: { appId: "1234", appSecret: SECRET, redirectUri: s.redirectUri, code: "CODE1" } } });
  try {
    const f = join(makeTemp("env"), ".env"); writeFileSync(f, `META_APP_SECRET=${SECRET}\n`);
    const out = await exchangeAndSave({ settings: s, appSecret: SECRET, code: "CODE1", envFile: f, graphHost: mock.base });
    assert.deepEqual({ id: out.ig_user_id, user: out.username }, { id: "17841400000000001", user: "creamstack.io" });
    assert.ok(!JSON.stringify(out).includes("SUAT-token-abc") && !JSON.stringify(out).includes(SECRET), "result carries no secret");
    const text = readFileSync(f, "utf8");
    assert.match(text, /^IG_ACCESS_TOKEN=SUAT-token-abc$/m); assert.match(text, /^IG_USER_ID=17841400000000001$/m);
    const err = await exchangeAndSave({ settings: s, appSecret: SECRET, code: "WRONG", envFile: f, graphHost: mock.base }).catch((e) => e);
    assert.match(err.message, /verification code/); assert.ok(!err.message.includes(SECRET));
    await assert.rejects(exchangeAndSave({ settings: s, appSecret: "", code: "CODE1", envFile: f, graphHost: mock.base }), /META_APP_SECRET/);
  } finally { await mock.close(); }
});

test("exchange: refuses when the token has several accounts and none matches META_IG_USERNAME", async () => {
  const s = readSettings(env());
  const mock = await startMockGraph({ token: "T", scenario: { oauth: { appId: "1234", appSecret: SECRET, redirectUri: s.redirectUri, code: "C" }, assigned: [{ id: "1", username: "other1" }, { id: "2", username: "other2" }] } });
  try {
    const f = join(makeTemp("env"), ".env");
    await assert.rejects(exchangeAndSave({ settings: s, appSecret: SECRET, code: "C", envFile: f, graphHost: mock.base }), /could not pick the Instagram account: assigned other1, other2/);
    assert.equal(existsSync(f), false, "nothing written on failure");
  } finally { await mock.close(); }
});

test("local callback (localhost Redirect URL): one redirect is checked, exchanged and saved", async () => {
  const port = await freePort();
  const e = env({ META_REDIRECT_URI: `http://localhost:${port}/meta/callback` });
  const s = readSettings(e);
  const mock = await startMockGraph({ token: "LOCAL-TOKEN", scenario: { oauth: { appId: "1234", appSecret: SECRET, redirectUri: s.redirectUri, code: "LC" } } });
  const dir = makeTemp("auth"), stateFile = join(dir, "state.json"), f = join(dir, ".env");
  try {
    const st = new URL(buildLoginUrl(s, { stateFile })).searchParams.get("state");
    const waiting = listenOnce({ settings: s, onRedirect: (q) => handleRedirect(q, { env: e, envFile: f, graphHost: mock.base, stateFile }) });
    const res = await fetch(`http://127.0.0.1:${port}/meta/callback?code=LC&state=${st}`);
    assert.equal(res.status, 200);
    assert.ok(!(await res.text()).includes("LOCAL-TOKEN"), "browser page shows no token");
    const out = await waiting;
    assert.equal(out.username, "creamstack.io");
    assert.match(readFileSync(f, "utf8"), /^IG_ACCESS_TOKEN=LOCAL-TOKEN$/m);
  } finally { await mock.close(); }
  assert.throws(() => listenOnce({ settings: readSettings(env()), onRedirect: async () => {} }), /only works when META_REDIRECT_URI points to this PC/);
});

test("uploads use Meta's documented 'OAuth <token>' header; Graph calls use the bearer token", async () => {
  const mock = await startMockGraph({ token: "TOK" });
  try {
    const c = createClient({ token: "TOK", igUserId: mock.igUserId, graphHost: mock.base, uploadHost: mock.base, version: "v27.0" });
    const assigned = await c.assignedInstagramAccounts();
    assert.equal(assigned.data[0].username, "creamstack.io");
    const box = await c.createReelContainer({ caption: "x" });
    const f = join(makeTemp("up"), "v.mp4"); writeFileSync(f, Buffer.alloc(100));
    await c.upload(box.uri, f); // the mock rejects any other Authorization form on the upload host
    assert.equal((await c.containerStatus(box.id)).status_code, "FINISHED");
  } finally { await mock.close(); }
});
