#!/usr/bin/env node
// Generates the exact code that deploys the Worker through the Cloudflare API (Cloudflare MCP "execute"), so no
// Wrangler download is needed. It is only RUN after the owner approves it in chat. It creates/updates exactly:
//   1. Worker script "creamstack-publisher" (modules from src/, nodejs_compat), bindings: Durable Object STATE
//      (SQLite, migration v1), Workflow SLOT_WORKFLOW, private R2 bucket MEDIA, plain vars PUBLISHING_LIVE="false",
//      PROBE_ENABLED="false", R2_BUCKET, R2_ACCOUNT_ID. Secrets are NOT included (the owner sets them in the
//      dashboard); keep_bindings keeps them on later deploys.
//   2. Workflow "creamstack-slot" (class SlotWorkflow in that script).
//   3. Cron triggers 30 3 * * * and 0 8,14 * * * (09:00, 13:30, 19:30 IST).
//   4. The script's workers.dev URL (needed for the owner's admin API; preview URLs off).
//   node cloud/cloudflare/tools/build-deploy.mjs <account_id> -> build/deploy.execute.js
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const HERE = dirname(fileURLToPath(import.meta.url)), SRC = join(HERE, "..", "src"), BUILD = join(HERE, "..", "build");
export const NAMES = { script: "creamstack-publisher", workflow: "creamstack-slot", bucket: "creamstack-reels", crons: ["30 3 * * *", "0 8,14 * * *"] };

export function buildDeploy(accountId) {
  if (!/^[a-f0-9]{32}$/.test(accountId ?? "")) throw new Error("usage: build-deploy.mjs <32-hex account id>");
  const modules = Object.fromEntries(readdirSync(SRC).filter((f) => f.endsWith(".js")).sort().map((f) => [f, readFileSync(join(SRC, f), "utf8")]));
  const digest = createHash("sha256").update(JSON.stringify(modules)).digest("hex");
  const metadata = {
    main_module: "worker.js", compatibility_date: "2026-11-01", compatibility_flags: ["nodejs_compat"],
    bindings: [
      { type: "durable_object_namespace", name: "STATE", class_name: "PublisherStateDO" },
      { type: "workflow", name: "SLOT_WORKFLOW", workflow_name: NAMES.workflow, class_name: "SlotWorkflow" },
      { type: "r2_bucket", name: "MEDIA", bucket_name: NAMES.bucket },
      { type: "plain_text", name: "PUBLISHING_LIVE", text: "false" },
      { type: "plain_text", name: "PROBE_ENABLED", text: "false" },
      { type: "plain_text", name: "R2_BUCKET", text: NAMES.bucket },
      { type: "plain_text", name: "R2_ACCOUNT_ID", text: accountId },
    ],
    migrations: { new_tag: "v1", new_sqlite_classes: ["PublisherStateDO"] },
    keep_bindings: ["secret_text"],
  };
  const code = `async () => {
  // CreamStack publisher deployment (source sha256 ${digest}). Publishing stays OFF: PUBLISHING_LIVE="false".
  const S = ${JSON.stringify(NAMES.script)}, A = accountId;
  const modules = ${JSON.stringify(modules)};
  const metadata = ${JSON.stringify(metadata)};
  const form = new FormData();
  form.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
  for (const [name, src] of Object.entries(modules)) form.append(name, new Blob([src], { type: "application/javascript+module" }), name);
  const script = await cloudflare.request({ method: "PUT", path: \`/accounts/\${A}/workers/scripts/\${S}\`, body: form });
  const workflow = await cloudflare.request({ method: "PUT", path: \`/accounts/\${A}/workflows/${NAMES.workflow}\`, body: { class_name: "SlotWorkflow", script_name: S } });
  const crons = await cloudflare.request({ method: "PUT", path: \`/accounts/\${A}/workers/scripts/\${S}/schedules\`, body: ${JSON.stringify(NAMES.crons.map((cron) => ({ cron })))} });
  const url = await cloudflare.request({ method: "POST", path: \`/accounts/\${A}/workers/scripts/\${S}/subdomain\`, body: { enabled: true, previews_enabled: false } });
  return { script: script.success, workflow: workflow.success, crons: crons.result?.schedules?.map((x) => x.cron), workers_dev: url.result };
}`;
  return { code, digest, modules: Object.keys(modules), bytes: code.length, metadata };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1].replace(/\//g, "\\") || process.argv[1]?.endsWith("build-deploy.mjs")) {
  try {
    const d = buildDeploy(process.argv[2]);
    mkdirSync(BUILD, { recursive: true });
    writeFileSync(join(BUILD, "deploy.execute.js"), d.code);
    console.log(`build/deploy.execute.js: ${(d.bytes / 1024).toFixed(1)} KB, modules ${d.modules.join(", ")}, source sha256 ${d.digest.slice(0, 16)}...`);
    console.log(`bindings: ${d.metadata.bindings.map((b) => `${b.name} (${b.type}${b.text !== undefined ? `="${b.text}"` : ""})`).join(", ")}`);
  } catch (e) { console.error(`ERROR: ${e.message}`); process.exit(1); }
}
