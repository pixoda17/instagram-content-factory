// Read-only token verification (tools/publish/check-token.mjs) against the local fake Graph API.
// The mock behaves like graph.facebook.com: asking an IG User for account_type fails with (#100).
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkToken, PUBLISH_SCOPES, INSIGHTS_SCOPES } from "../tools/publish/check-token.mjs";
import { startMockGraph } from "../tools/publish/mock-graph.mjs";
import { createClient } from "../tools/publish/meta-client.mjs";

const APP = { appId: "4321", appSecret: "app-secret-for-tests-777" };
const TOKEN = "EAA-test-token-555";
const IG = "17841400000000002";
const run = async (scenario, extra = {}) => {
  const mock = await startMockGraph({ token: TOKEN, igUserId: IG, scenario: { oauth: APP, ...scenario } });
  try { return await checkToken({ token: TOKEN, ...APP, graphHost: mock.base, now: Date.parse("2026-11-27T06:00:00Z"), ...extra }); }
  finally { await mock.close(); }
};

test("valid Unified Login token with all permissions: publishing and insights ready; no account_type requested", async () => {
  const r = await run({}, { igUserId: IG });
  assert.equal(r.publishing_ready, true); assert.equal(r.insights_ready, true); assert.equal(r.ok, true);
  assert.deepEqual(r.token, { type: "SYSTEM_USER", app_id_matches: true, is_valid: true, expires: "never", expires_in_days: null, data_access_expires: null });
  for (const s of [...PUBLISH_SCOPES, ...INSIGHTS_SCOPES]) assert.ok(r.permissions.granted.includes(s));
  assert.equal(r.instagram_account.id, IG); assert.equal(r.instagram_account.username, "creamstack.io"); assert.equal(r.instagram_account.media_count, 0);
  assert.equal("account_type" in r.instagram_account, false);
  assert.deepEqual(r.publishing_limit, { quota_usage: 0, quota_total: 100, quota_duration_s: 86400 });
  assert.deepEqual(r.problems, []);
});

test("missing instagram_manage_insights is a warning: publishing stays ready, insights not ready", async () => {
  const r = await run({ scopes: ["instagram_basic", "instagram_manage_comments", "instagram_content_publish", "instagram_manage_messages"] }, { igUserId: IG });
  assert.equal(r.publishing_ready, true); assert.equal(r.ok, true);
  assert.equal(r.insights_ready, false);
  assert.deepEqual(r.permissions.missing_for_insights, ["instagram_manage_insights"]);
  assert.match(r.warnings.join(" "), /insights unavailable: add instagram_manage_insights/);
  assert.match(r.warnings.join(" "), /not needed by the publisher.*instagram_manage_comments, instagram_manage_messages/);
  assert.deepEqual(r.problems, []);
});

test("missing a publishing permission, an invalid token or near expiry block publishing", async () => {
  const r1 = await run({ scopes: ["instagram_basic", "instagram_manage_insights"] }, { igUserId: IG });
  assert.equal(r1.publishing_ready, false); assert.deepEqual(r1.permissions.missing_for_publishing, ["instagram_content_publish"]);
  const r2 = await run({ tokenInvalid: true }, { igUserId: IG });
  assert.equal(r2.publishing_ready, false); assert.match(r2.problems.join(" "), /not valid/);
  const r3 = await run({ expiresAt: Math.floor(Date.parse("2026-11-30T00:00:00Z") / 1000) }, { igUserId: IG });
  assert.equal(r3.token.expires_in_days, 2); assert.match(r3.problems.join(" "), /expires in 2 day/);
});

test("IG_USER_ID: missing → prints the right ID and is not ready; wrong → not ready", async () => {
  const none = await run({});
  assert.equal(none.publishing_ready, false); assert.match(none.problems.join(" "), new RegExp(`set IG_USER_ID=${IG}`));
  const wrong = await run({}, { igUserId: "29465501486406576" });
  assert.equal(wrong.ig_user_id_matches, false); assert.equal(wrong.publishing_ready, false);
});

test("wrong account and missing app credentials are reported; nothing secret is ever in the output", async () => {
  const r1 = await run({ assigned: [{ id: "9", username: "someone.else" }] }, { igUserId: IG });
  assert.equal(r1.ok, false); assert.match(r1.problems.join(" "), /creamstack\.io is not among/);
  const mock = await startMockGraph({ token: TOKEN, igUserId: IG, scenario: { oauth: APP } });
  try {
    const r2 = await checkToken({ token: TOKEN, igUserId: IG, graphHost: mock.base });
    assert.match(r2.problems.join(" "), /META_APP_ID \/ META_APP_SECRET not in \.env/);
    assert.equal(r2.publishing_ready, false, "permissions unverified → not ready");
    const r3 = await checkToken({ token: "WRONG-TOKEN", ...APP, graphHost: mock.base });
    const all = JSON.stringify([r1, r2, r3]);
    for (const secret of [TOKEN, "WRONG-TOKEN", APP.appSecret, `${APP.appId}|${APP.appSecret}`]) assert.ok(!all.includes(secret), `leaked ${secret.slice(0, 4)}…`);
    // The publisher's own client asks only for supported IG User fields.
    const c = createClient({ token: TOKEN, igUserId: IG, graphHost: mock.base, uploadHost: mock.base, version: "v27.0" });
    assert.equal((await c.account()).username, "creamstack.io");
  } finally { await mock.close(); }
  await assert.rejects(checkToken({ token: "" }), /IG_ACCESS_TOKEN is not set/);
});
