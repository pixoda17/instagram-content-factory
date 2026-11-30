// Read-only verification of the publisher's Meta token. Reports only non-secret facts:
// token type, validity, expiry, granted permissions (vs the three required), the Instagram account the token can
// publish to (ID + username), whether IG_USER_ID matches it, and the publishing quota. The token and the App Secret
// are never printed: every error is redacted.
// Unified Login permissions (Meta docs, read 2026-11-27): publishing needs instagram_basic + instagram_content_publish;
// insights need instagram_manage_insights (not in Meta's default configuration). Insights are optional for publishing.
export const PUBLISH_SCOPES = ["instagram_basic", "instagram_content_publish"];
export const INSIGHTS_SCOPES = ["instagram_manage_insights"];
export const REQUIRED_SCOPES = [...PUBLISH_SCOPES, ...INSIGHTS_SCOPES];
const NOT_NEEDED = ["instagram_manage_comments", "instagram_manage_messages", "instagram_manage_events", "instagram_shopping_tag_products", "ads_management", "ads_read"];

export async function checkToken({ token, igUserId = null, appId = null, appSecret = null, expectUsername = "creamstack.io", graphHost = "https://graph.facebook.com", version = "v27.0", fetchImpl = globalThis.fetch, now = Date.now() }) {
  if (!token) throw new Error("IG_ACCESS_TOKEN is not set in .env");
  const secrets = [token, appSecret, appId && appSecret ? `${appId}|${appSecret}` : null].filter(Boolean);
  const redact = (s) => secrets.reduce((t, x) => t.split(x).join("[REDACTED]"), String(s));
  const get = async (path, params, bearer = token) => {
    const u = new URL(`${graphHost}/${version}/${path}`);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    let res;
    try { res = await fetchImpl(u.toString(), { headers: bearer ? { Authorization: `Bearer ${bearer}` } : {} }); } catch (e) { throw new Error(redact(`${path}: ${e.message}`)); }
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.error) throw new Error(redact(`${path}: HTTP ${res.status} ${j.error?.message ?? ""}`.trim()));
    return j;
  };
  const report = { token: {}, permissions: {}, publishing_ready: false, insights_ready: false, warnings: [], instagram_account: null, ig_user_id_in_env: igUserId ? "set" : "missing", ig_user_id_matches: null, publishing_limit: null, problems: [] };

  // 1. Token type, validity, expiry, scopes: debug_token with the app access token (needs META_APP_ID + META_APP_SECRET).
  if (appId && appSecret) {
    try {
      const d = (await get("debug_token", { input_token: token, access_token: `${appId}|${appSecret}` }, null)).data ?? {};
      const exp = Number(d.expires_at ?? 0);
      report.token = { type: d.type ?? null, app_id_matches: d.app_id ? String(d.app_id) === String(appId) : null, is_valid: d.is_valid === true,
        expires: exp === 0 ? "never" : new Date(exp * 1000).toISOString(), expires_in_days: exp === 0 ? null : Math.floor((exp * 1000 - now) / 86400000),
        data_access_expires: d.data_access_expires_at ? new Date(d.data_access_expires_at * 1000).toISOString() : null };
      const scopes = d.scopes ?? [];
      report.permissions = { granted: scopes.filter((s) => s.startsWith("instagram_") || s.startsWith("pages_") || s.startsWith("ads_") || s === "business_management"),
        missing_for_publishing: PUBLISH_SCOPES.filter((s) => !scopes.includes(s)), missing_for_insights: INSIGHTS_SCOPES.filter((s) => !scopes.includes(s)),
        not_needed_by_publisher: NOT_NEEDED.filter((s) => scopes.includes(s)) };
      report.permissions.missing = [...report.permissions.missing_for_publishing, ...report.permissions.missing_for_insights];
      report.scopes_checked = true;
      if (!report.token.is_valid) report.problems.push("token is not valid (expired, revoked or for another app)");
      if (report.token.app_id_matches === false) report.problems.push("token belongs to a different app than META_APP_ID");
      if (report.permissions.missing_for_publishing.length) report.problems.push(`missing publishing permissions: ${report.permissions.missing_for_publishing.join(", ")}`);
      if (report.permissions.missing_for_insights.length) report.warnings.push(`insights unavailable: add ${report.permissions.missing_for_insights.join(", ")} to the Unified Login configuration (publishing is not affected)`);
      if (report.permissions.not_needed_by_publisher.length) report.warnings.push(`granted but not needed by the publisher (least privilege): ${report.permissions.not_needed_by_publisher.join(", ")}`);
      if (report.token.expires_in_days !== null && report.token.expires_in_days < 7) report.problems.push(`token expires in ${report.token.expires_in_days} day(s)`);
    } catch (e) { report.problems.push(`debug_token failed: ${e.message}`); }
  } else report.problems.push("META_APP_ID / META_APP_SECRET not in .env: token type, expiry and permissions not checked");

  // 2. The Instagram account this token can use: Unified Login (system-user) tokens list assigned accounts;
  //    Page-based tokens expose it through the Page's instagram_business_account.
  let accounts = [];
  try { accounts = ((await get("me/assigned_instagram_accounts", { fields: "id,username" })).data ?? []).map((a) => ({ id: String(a.id), username: a.username ?? null, via: "assigned_instagram_accounts" })); }
  catch (e1) {
    try { accounts = ((await get("me/accounts", { fields: "instagram_business_account{id,username}" })).data ?? []).filter((p) => p.instagram_business_account).map((p) => ({ id: String(p.instagram_business_account.id), username: p.instagram_business_account.username ?? null, via: "page instagram_business_account" })); }
    catch (e2) { report.problems.push(`could not list Instagram accounts: ${e1.message}`); }
  }
  const match = accounts.filter((a) => a.username === expectUsername);
  report.instagram_accounts_seen = accounts.map(({ id, username, via }) => ({ id, username, via }));
  if (match.length === 1) report.instagram_account = match[0];
  else report.problems.push(accounts.length ? `${expectUsername} is not among the token's Instagram accounts` : "the token has no Instagram account");
  if (report.instagram_account) {
    report.ig_user_id_matches = igUserId ? String(igUserId) === report.instagram_account.id : null;
    if (!igUserId) report.problems.push(`set IG_USER_ID=${report.instagram_account.id} in .env`);
    else if (!report.ig_user_id_matches) report.problems.push(`IG_USER_ID in .env does not match ${expectUsername} (${report.instagram_account.id})`);
    // 3. Read-only: confirm the account and the rolling 24 h publishing quota.
    try {
      // IG User fields on graph.facebook.com (no account_type there; that field belongs to graph.instagram.com).
      const acc = await get(report.instagram_account.id, { fields: "id,username,name,media_count" });
      report.instagram_account = { ...report.instagram_account, name: acc.name ?? null, media_count: acc.media_count ?? null };
    } catch (e) { report.problems.push(`account read failed: ${e.message}`); }
    try {
      const lim = (await get(`${report.instagram_account.id}/content_publishing_limit`, { fields: "config,quota_usage" })).data?.[0] ?? null;
      report.publishing_limit = lim ? { quota_usage: lim.quota_usage ?? null, quota_total: lim.config?.quota_total ?? null, quota_duration_s: lim.config?.quota_duration ?? null } : null;
      if (!lim) report.warnings.push("content_publishing_limit returned no data");
    } catch (e) { report.problems.push(`publishing limit read failed: ${e.message}`); }
  }
  const blocking = report.problems.filter((p) => !/^set IG_USER_ID/.test(p));
  report.publishing_ready = blocking.length === 0 && Boolean(report.instagram_account) && report.scopes_checked === true && report.ig_user_id_matches === true;
  report.insights_ready = report.publishing_ready && report.permissions.missing_for_insights?.length === 0;
  delete report.scopes_checked;
  report.ok = report.publishing_ready;
  return report;
}
