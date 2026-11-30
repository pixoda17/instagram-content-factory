#!/usr/bin/env node
// OWNER tool (laptop): talk to the deployed Worker's admin API. Needs WORKER_URL and ADMIN_TOKEN in the environment
// (e.g. node --env-file=.env). The token is sent only in the Authorization header and never printed.
//   node --env-file=.env cloud/cloudflare/tools/owner.mjs status
//   node --env-file=.env cloud/cloudflare/tools/owner.mjs push-campaign            (build/campaign.signed.json)
//   node --env-file=.env cloud/cloudflare/tools/owner.mjs push-approval <run>      (build/approvals/<run>.signed.json)
//   node --env-file=.env cloud/cloudflare/tools/owner.mjs shadow-sync              (mirror of the Windows ledger)
//   node --env-file=.env cloud/cloudflare/tools/owner.mjs shadow-compare [date]    (cloud replay vs Windows attempts)
//   node --env-file=.env cloud/cloudflare/tools/owner.mjs report [date] | dry-run [ISO time]
//   node --env-file=.env cloud/cloudflare/tools/owner.mjs probe <run> | probe-status <container id>
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { PROJECT_ROOT } from "../../../tools/lib/schemas.mjs";
import { BUILD } from "./records.mjs";

const LEDGER = join(PROJECT_ROOT, "content/campaign-2026-11-27/publish-ledger.jsonl");

/**
 * Compare the cloud's replay for a date with what Windows actually attempted (attempt_started events per slot).
 * A slot matches when both chose the same Reel, or neither attempted one.
 */
export function compareShadow(replaySlots, windowsEntries, date) {
  const attempted = new Map(windowsEntries.filter((e) => e.event === "attempt_started" && e.data?.date === date).map((e) => [e.data.slot, e.run]));
  return replaySlots.map((s) => {
    const cloud = s.would.action === "candidate" ? s.would.next.run : null;
    const win = attempted.get(s.slot) ?? null;
    return { slot: s.slot, windows_attempted: win, cloud_would_attempt: cloud, cloud_action: s.would.action, match: cloud === win, note: cloud === win ? "" : (s.would.skipped ?? []).map((x) => `${x.run}: ${x.reasons.join("; ")}`).join(" | ").slice(0, 300) };
  });
}

async function call(method, path, body, type = "application/json") {
  const base = process.env.WORKER_URL, token = process.env.ADMIN_TOKEN;
  if (!base || !token) throw new Error("set WORKER_URL and ADMIN_TOKEN in the environment");
  // Optional Cloudflare Access service token (when the admin URL is protected by Access).
  const access = process.env.CF_ACCESS_CLIENT_ID && process.env.CF_ACCESS_CLIENT_SECRET ? { "CF-Access-Client-Id": process.env.CF_ACCESS_CLIENT_ID, "CF-Access-Client-Secret": process.env.CF_ACCESS_CLIENT_SECRET } : {};
  const res = await fetch(new URL(path, base), { method, headers: { authorization: `Bearer ${token}`, ...access, ...(body !== undefined ? { "content-type": type } : {}) }, body });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path}: HTTP ${res.status} ${text.slice(0, 400)}`);
  try { return JSON.parse(text); } catch { return text; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [cmd, arg] = process.argv.slice(2), today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const show = (x) => console.log(typeof x === "string" ? x : JSON.stringify(x, null, 2));
  try {
    if (cmd === "status") show(await call("GET", "/status"));
    else if (cmd === "push-campaign") show(await call("POST", "/campaign", readFileSync(join(BUILD, "campaign.signed.json"), "utf8")));
    else if (cmd === "push-approval" && arg) show(await call("POST", "/approvals", readFileSync(join(BUILD, "approvals", `${arg}.signed.json`), "utf8")));
    else if (cmd === "shadow-sync") show(await call("POST", "/shadow/ledger", readFileSync(LEDGER, "utf8"), "application/x-ndjson"));
    else if (cmd === "shadow-compare") {
      const date = arg ?? today, r = await call("GET", `/shadow/replay?date=${date}`);
      const rows = compareShadow(r.slots, readFileSync(LEDGER, "utf8").split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l)), date);
      for (const x of rows) console.log(`${x.match ? "MATCH   " : "MISMATCH"} ${date} ${x.slot}  windows=${x.windows_attempted ?? "-"}  cloud=${x.cloud_would_attempt ?? "-"} (${x.cloud_action})${x.note ? `  ${x.note}` : ""}`);
      process.exit(rows.every((x) => x.match) ? 0 : 2);
    }
    else if (cmd === "report") show(await call("GET", `/report?date=${arg ?? today}`));
    else if (cmd === "dry-run") show(await call("GET", `/dry-run${arg ? `?at=${encodeURIComponent(arg)}` : ""}`));
    else if (cmd === "probe" && arg) show(await call("POST", "/probe/container", JSON.stringify({ run: arg })));
    else if (cmd === "probe-status" && arg) show(await call("GET", `/probe/status?id=${encodeURIComponent(arg)}`));
    else throw new Error("usage: owner.mjs status | push-campaign | push-approval <run> | shadow-sync | shadow-compare [date] | report [date] | dry-run [ISO] | probe <run> | probe-status <id>");
  } catch (e) { console.error(`ERROR: ${e.message}`); process.exit(1); }
}
