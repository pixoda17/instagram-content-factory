#!/usr/bin/env node
// OWNER tool (laptop): build and sign the records the Cloudflare Worker trusts. It REUSES the Windows publisher's own
// checks unchanged (check-package, campaignEntries, postCaption), so the cloud publishes only what Windows would.
//   node cloud/cloudflare/tools/records.mjs campaign [--campaign config/campaign-2026-11-27.json]   -> build/campaign.signed.json
//   node cloud/cloudflare/tools/records.mjs approval <run> [--campaign ...]                       -> build/approvals/<run>.signed.json
// Key: CREAMSTACK_SIGNING_KEY (>= 32 chars) and CREAMSTACK_SIGNING_KEY_ID in the environment (e.g. node --env-file).
// The key is never printed or written. The campaign bundle is always dry_run true / publisher_host "windows" here;
// switching hosts is a separate, explicit Phase 3 step.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PROJECT_ROOT, readJson } from "../../../tools/lib/schemas.mjs";
import { loadCampaign } from "../../../tools/publish/campaign.mjs";
import { campaignEntries, postCaption } from "../../../tools/publish/eligibility.mjs";
import { checkPackage as realCheckPackage, captionText } from "../../../tools/check-package.mjs";
import { sign, APPROVAL_SCHEMA, CAMPAIGN_SCHEMA } from "../src/approval.js";

const HERE = dirname(fileURLToPath(import.meta.url));
export const BUILD = join(HERE, "..", "build");
const fileSha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const strSha = (s) => createHash("sha256").update(s, "utf8").digest("hex");

/** Campaign bundle from the Windows campaign config (read-only). */
export function buildCampaign(cfg, root = PROJECT_ROOT) {
  const entries = campaignEntries(cfg, root).map(({ date, slot, letter, title, run }) => ({ date, slot, letter, title, run }));
  return {
    schema: CAMPAIGN_SCHEMA, campaign_id: cfg.campaign_id, timezone: cfg.timezone, utc_offset_minutes: cfg.utc_offset_minutes,
    start_date: cfg.start_date, end_date: cfg.end_date, slots: cfg.slots, slot_window_minutes: cfg.slot_window_minutes,
    max_per_day: cfg.max_per_day, max_attempts_per_reel: cfg.max_attempts_per_reel, require_owner_approval: cfg.require_owner_approval,
    default_caption_variant: cfg.default_caption_variant, api: { version: cfg.api.version, status_poll_seconds: cfg.api.status_poll_seconds, status_poll_max: cfg.api.status_poll_max },
    dry_run: true, publisher_host: "windows", entries,
  };
}

/**
 * Approval record for one package. Refuses unless check-package says APPROVED (which already proves approval.md's
 * hashes match the video, cover and caption), the voice is cleared, and the caption fits.
 */
export function buildApproval(cfg, run, { root = PROJECT_ROOT, checkPackage = realCheckPackage, now = new Date() } = {}) {
  const pkg = join(root, "content", run);
  const entry = campaignEntries(cfg, root).find((e) => e.run === run);
  if (!entry) throw new Error(`${run} is not in the campaign calendar`);
  const r = checkPackage(pkg);
  if (r.status !== "approved") throw new Error(`${run}: check-package status ${r.status}; only approved packages get a record`);
  if (!r.production_complete) throw new Error(`${run}: package incomplete`);
  if (!r.commercial_voice?.ok) throw new Error(`${run}: voice not cleared for commercial use`);
  const caption = postCaption(pkg, cfg, r.approval?.caption_variant); // identical text to what Windows posts
  const video = join(pkg, "output", "reel.mp4"), cover = join(pkg, "output", "reel-cover.jpg");
  const rep = ["output/reel-motion-report.json", "output/reel-studio-report.json", "output/reel-render-report.json"].map((f) => join(pkg, f)).find((f) => existsSync(f));
  const coverRec = join(pkg, "output", "reel-cover.json");
  const coverTime = existsSync(coverRec) ? Number(readJson(coverRec).time_s) : 0;
  const videoSha = fileSha(video);
  return {
    schema: APPROVAL_SCHEMA, campaign_id: cfg.campaign_id, run, calendar: { date: entry.date, letter: entry.letter }, created_at: now.toISOString(),
    video: { r2_key: `${cfg.campaign_id}/${run}/${videoSha}.mp4`, sha256: videoSha, bytes: readFileSync(video).length, duration_s: rep ? Number(readJson(rep).duration_s ?? readJson(rep).total_duration_s) : null },
    cover: { sha256: fileSha(cover), time_s: coverTime, thumb_offset_ms: Number.isFinite(coverTime) && coverTime >= 0 ? Math.round(coverTime * 1000) : 0 },
    // text = exactly what Windows posts (approved variant + hashtags); approved_sha256 = the hash in approval.md.
    caption: { variant: caption.variant, text: caption.text, sha256: strSha(caption.text), approved_sha256: strSha(captionText(readJson(join(pkg, "10-caption.json")), caption.variant)) },
    approval: { status: r.approval.status, owner_quote: r.approval.owner_quote, caption_variant: r.approval.caption_variant, approval_md_sha256: fileSha(join(pkg, "approval.md")) },
    checks: { status: r.status, production_complete: r.production_complete, items: r.items.map(({ name, status }) => ({ name, status })), commercial_voice: { ok: r.commercial_voice.ok, detail: r.commercial_voice.detail } },
  };
}

function signingKey() {
  const key = process.env.CREAMSTACK_SIGNING_KEY, id = process.env.CREAMSTACK_SIGNING_KEY_ID;
  if (!key || key.length < 32 || !id) throw new Error("set CREAMSTACK_SIGNING_KEY (>= 32 chars) and CREAMSTACK_SIGNING_KEY_ID in the environment");
  return { key, id };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const a = process.argv.slice(2), get = (f) => { const i = a.indexOf(f); return i > -1 ? a[i + 1] : null; };
  try {
    const cfg = loadCampaign(get("--campaign") ?? "config/campaign-2026-11-27.json");
    const { key, id } = signingKey();
    let out, signed;
    if (a[0] === "campaign") { signed = sign(buildCampaign(cfg), key, id); out = join(BUILD, "campaign.signed.json"); }
    else if (a[0] === "approval" && a[1]) { signed = sign(buildApproval(cfg, a[1]), key, id); out = join(BUILD, "approvals", `${a[1]}.signed.json`); }
    else throw new Error("usage: records.mjs campaign | approval <run>");
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify(signed, null, 2) + "\n");
    console.log(`signed ${signed.record.schema} -> ${out} (key id ${id})`);
  } catch (e) { console.error(`ERROR: ${e.message}`); process.exit(1); }
}
