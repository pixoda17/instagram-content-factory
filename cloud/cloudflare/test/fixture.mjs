// A throwaway campaign (temp folder) used by both publishers: the Windows one (unchanged code, its own mock Graph
// server) and the Cloudflare port (fake Meta + fake R2), so their decisions can be compared step by step.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { tmpdir } from "node:os";
import { randomBytes } from "node:crypto";
import { loadCampaign } from "../../../tools/publish/campaign.mjs";
import { buildCampaign, buildApproval } from "../tools/records.mjs";
import { runSlotWorkflow } from "../src/workflow.js";
import { createMetaClient } from "../src/meta.js";
import { r2Media } from "../src/worker.js";
import { clock, FakeR2, FakeMeta, Steps, makeEnv, signed, KEYS } from "./harness.mjs";

export const AT_0900 = "2026-12-01T03:31:00Z"; // 09:01 IST
export const AT_1330 = "2026-12-01T08:02:00Z"; // 13:32 IST
export const AT_1930 = "2026-12-01T14:02:00Z"; // 19:32 IST
export const AT_D2_0900 = "2026-12-02T03:31:00Z";

export function fixture({ approved = ["r1", "r2", "r3", "r4"], badVoice = [] } = {}) {
  const root = mkdtempSync(join(tmpdir(), "cf-publisher-"));
  const cal = [["2026-12-01", 1], ["2026-12-01", 2], ["2026-12-01", 3], ["2026-12-02", 1]];
  mkdirSync(join(root, "content"), { recursive: true });
  writeFileSync(join(root, "content", "cal.json"), JSON.stringify({ result: { entries: cal.map(([date, slot], i) => ({ date, slot, title: `T${i + 1}` })) } }));
  cal.forEach(([date, slot], i) => {
    const run = `r${i + 1}`, d = join(root, "content", run);
    mkdirSync(join(d, "output"), { recursive: true });
    writeFileSync(join(d, "06-script.json"), JSON.stringify({ result: { hook_id: `CAL-${date}-${"ABC"[slot - 1]}` } }));
    writeFileSync(join(d, "output", "reel.mp4"), randomBytes(4096));
    writeFileSync(join(d, "output", "reel-cover.jpg"), randomBytes(512));
    writeFileSync(join(d, "output", "reel-cover.json"), JSON.stringify({ time_s: 3.5 + i / 10 }));
    writeFileSync(join(d, "output", "reel-motion-report.json"), JSON.stringify({ duration_s: 30 }));
    writeFileSync(join(d, "approval.md"), "decision: approved\n");
    writeFileSync(join(d, "10-caption.json"), JSON.stringify({ result: { captions: ["A", "B", "C"].map((v) => ({ variant: v, text: `Caption ${v} for ${run}: a useful idea.`, cta: "Save" })), hashtags: { broad: ["#b2bsales"], niche: [], brand: ["#creamstack"] }, alt_text: "alt" } }));
  });
  const checkPackage = (pkg) => {
    const run = basename(pkg), ok = approved.includes(run);
    return { production_complete: ok, status: ok ? "approved" : "incomplete", items: ok ? [{ name: "reel.mp4", status: "pass" }] : [{ name: "reel.mp4", status: "fail", detail: "not rendered" }],
      approval: ok ? { status: "approved", caption_variant: "C", owner_quote: "Publish it" } : { status: "not_ready" },
      commercial_voice: badVoice.includes(run) ? { ok: false, detail: "plan tier free (a paid plan is required)" } : { ok: true, detail: "paid" } };
  };
  const base = loadCampaign();
  const cfg = { ...base, calendar: "content/cal.json", dry_run: false, max_attempts_per_reel: 1, api: { ...base.api, status_poll_seconds: 0, timeout_ms: 800 },
    files: { ledger: "content/campaign/publish-ledger.jsonl", metrics: "content/campaign/metrics.jsonl", kill_switch: "content/campaign/KILL", slot_report: "content/campaign/slot-report.jsonl" } };
  return { root, cfg, checkPackage, approved, badVoice, video: (run) => readFileSync(join(root, "content", run, "output", "reel.mp4")) };
}

/** The Cloudflare side for a fixture: signed campaign + approval records in the Durable Object, videos in R2. */
export async function cloudWorld(f, { live = true, scenario = {}, at = AT_0900, notUploaded = [], records = null } = {}) {
  const clk = clock(at), r2 = new FakeR2({ clk });
  const { env, do: d } = makeEnv({ r2, live });
  const camp = { ...buildCampaign(f.cfg, f.root), dry_run: false, publisher_host: "cloudflare" };
  await d.stub.putCampaign(signed(camp), at);
  const recs = records ?? f.approved.filter((r) => !f.badVoice.includes(r)).map((run) => buildApproval(f.cfg, run, { root: f.root, checkPackage: f.checkPackage }));
  for (const rec of recs) {
    await d.stub.putApproval(signed(rec), at);
    if (!notUploaded.includes(rec.run)) r2.put(rec.video.r2_key, f.video(rec.run));
  }
  const meta = new FakeMeta({ r2, clk, scenario });
  const run = async ({ at: t, crash = null, memo = new Map() } = {}) => {
    if (t) clk.set(t);
    const steps = new Steps({ clk, crash, memo });
    const r = await runSlotWorkflow({ step: steps, clock: clk.now, env, campaign: camp, state: d.stub, meta: meta.client(createMetaClient), media: r2Media(env, clk.now), keys: KEYS });
    return { ...r, steps, memo };
  };
  return { clk, r2, env, d, camp, meta, recs, run };
}
