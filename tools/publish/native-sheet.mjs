#!/usr/bin/env node
// Scheduling sheet for Meta Business Suite native scheduling (owner schedules; Meta publishes with the laptop off).
// Read-only: it schedules nothing, publishes nothing and never touches the ledger, config or approval records.
// It lists ONLY Reels that pass every publisher check (the same evaluate() the Windows publisher uses: package
// complete, owner approval with matching fingerprints, commercial voice, not published / unconfirmed / failed in the
// ledger, size and bitrate), in calendar order (backlog first), on the next free 09:00 / 13:30 / 19:30 IST slots.
//   node tools/publish/native-sheet.mjs [--from 2026-11-29] [--days 7]
// Writes content/campaign-2026-11-27/native-schedule/<from>.html (copy buttons) and <from>.json (the plan, used to
// check the posts afterwards). Warns loudly while the Windows task is still enabled (both would publish = duplicates).
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { PROJECT_ROOT, readJson } from "../lib/schemas.mjs";
import { loadCampaign, localParts } from "./campaign.mjs";
import { campaignEntries, evaluate } from "./eligibility.mjs";
import { readLedger, stateByKey } from "./ledger.mjs";

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function windowsTaskState() {
  const r = spawnSync("powershell", ["-NoProfile", "-Command", "(Get-ScheduledTask -TaskPath '\\CreamStack\\' -TaskName 'CreamStack Publish Reel Slot' -ErrorAction SilentlyContinue).State"], { encoding: "utf8" });
  return (r.stdout ?? "").trim() || "not registered";
}

/** Slots from `from` (YYYY-MM-DD) for `days` days, skipping any already in the past at `now`. */
export function upcomingSlots(cfg, from, days, now = new Date()) {
  const out = [];
  for (let d = 0; d < days; d++) {
    const date = new Date(Date.parse(`${from}T00:00:00Z`) + d * 86400000).toISOString().slice(0, 10);
    if (date > cfg.end_date) break;
    for (const time of cfg.slots) {
      const [h, m] = time.split(":").map(Number);
      const utc = new Date(Date.parse(`${date}T00:00:00Z`) + (h * 60 + m - cfg.utc_offset_minutes) * 60000);
      if (utc.getTime() - now.getTime() > 25 * 60000) out.push({ date, time, utc: utc.toISOString() }); // Meta needs some lead time
    }
  }
  return out;
}

export function buildSheet({ cfg, root = PROJECT_ROOT, from, days = 7, now = new Date(), evalOpts = {} }) {
  const states = stateByKey(readLedger(join(root, cfg.files.ledger)));
  const evaluated = campaignEntries(cfg, root).map((e) => evaluate(e, cfg, { root, ledgerStates: states, ...evalOpts }));
  const ready = evaluated.filter((e) => e.eligible);
  const slots = upcomingSlots(cfg, from, days, now);
  const plan = ready.slice(0, slots.length).map((e, i) => {
    const pkg = join(root, "content", e.run), cap = readJson(join(pkg, "10-caption.json")).result;
    return {
      slot: slots[i], run: e.run, calendar: `${e.date} ${e.letter}`, title: e.title,
      video: join(pkg, "output", "reel.mp4"), cover_image: join(pkg, "output", "reel-cover.jpg"), cover_time_s: (e.thumb_offset_ms ?? 0) / 1000,
      video_sha256: e.video_sha256, caption_variant: e.caption.variant, caption: e.caption.text,
      alt_text: cap.alt_text ?? "", first_comment: cap.first_comment ?? "", cover_title: cap.cover_title ?? "",
    };
  });
  const notReady = evaluated.filter((e) => !e.eligible && !/already published/.test(e.reasons.join(" "))).map((e) => ({ run: e.run, calendar: `${e.date} ${e.letter}`, reasons: e.reasons }));
  return { generated_at: now.toISOString(), campaign: cfg.campaign_id, from, plan, unscheduled_slots: slots.slice(plan.length).map((s) => `${s.date} ${s.time}`), not_ready: notReady };
}

export function toHtml(sheet, taskState) {
  const warn = taskState === "Disabled" ? "" : `<div class="warn"><b>STOP: the Windows publishing task is ${esc(taskState)}.</b> Disable it before scheduling anything here, or the same Reels would also be posted by Windows (duplicates):<pre>Disable-ScheduledTask -TaskPath "\\CreamStack\\" -TaskName "CreamStack Publish Reel Slot"</pre></div>`;
  const copy = (id, text) => `<div class="field"><button onclick="navigator.clipboard.writeText(document.getElementById('${id}').innerText)">Copy</button><pre id="${id}">${esc(text)}</pre></div>`;
  const rows = sheet.plan.map((p, i) => `
<section><h2>${i + 1}. ${esc(p.slot.date)} at ${esc(p.slot.time)} IST <small>${esc(p.calendar)} · ${esc(p.run)}</small></h2>
<p><b>Video:</b> <code>${esc(p.video)}</code><br><b>Cover:</b> frame at ${p.cover_time_s.toFixed(2)} s, or upload <code>${esc(p.cover_image)}</code> (title: “${esc(p.cover_title)}”)<br>
<b>Fingerprint:</b> <code>${esc(p.video_sha256.slice(0, 16))}…</code> (must be this exact file)</p>
<h3>Caption (variant ${esc(p.caption_variant)}, with hashtags)</h3>${copy(`cap${i}`, p.caption)}
<h3>Alt text (Advanced settings)</h3>${copy(`alt${i}`, p.alt_text)}
<h3>First comment (post it right after the Reel goes live)</h3>${copy(`fc${i}`, p.first_comment)}
<ul class="check"><li>Turn ON the AI label (“AI info”) — the voice is AI-generated (ElevenLabs Dan).</li><li>Schedule: ${esc(p.slot.date)}, ${esc(p.slot.time)}, time zone India (IST).</li><li>Do not edit the video or caption after scheduling.</li></ul></section>`).join("\n");
  const notReady = sheet.not_ready.length ? `<h2>Not ready (not on this sheet)</h2><ul>${sheet.not_ready.map((n) => `<li><b>${esc(n.calendar)}</b> ${esc(n.run ?? "(no package)")}: ${esc(n.reasons[0])}</li>`).join("")}</ul>` : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CreamStack scheduling sheet</title>
<style>:root{--bg:#fff;--fg:#1a1a1a;--muted:#666;--line:#ddd;--warn:#fff3cd;--warnline:#e0a800}@media (prefers-color-scheme:dark){:root{--bg:#161616;--fg:#eee;--muted:#aaa;--line:#333;--warn:#3a2f00;--warnline:#e0a800}}
body{background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,sans-serif;max-width:860px;margin:0 auto;padding:16px}section{border-top:1px solid var(--line);padding:8px 0 16px}small{color:var(--muted);font-weight:400}
pre{white-space:pre-wrap;background:rgba(127,127,127,.12);padding:10px;border-radius:6px;margin:4px 0}.field{position:relative}.field button{position:absolute;right:6px;top:6px}
.warn{background:var(--warn);border-left:4px solid var(--warnline);padding:10px 14px;margin:12px 0}code{word-break:break-all}</style></head><body>
<h1>CreamStack — Business Suite scheduling sheet</h1><p>Generated ${esc(sheet.generated_at)} · campaign ${esc(sheet.campaign)} · ${sheet.plan.length} Reel(s). Only Reels that pass every publisher check and your approval are listed.</p>
${warn}${rows || "<p><b>No approved Reels are ready to schedule.</b></p>"}
${sheet.unscheduled_slots.length ? `<p><b>Open slots with nothing ready:</b> ${esc(sheet.unscheduled_slots.join(", "))}</p>` : ""}${notReady}
<p><small>After scheduling, tell Claude “scheduled”; after the slots, it checks Instagram read-only against this plan (${esc(sheet.from)}.json).</small></p></body></html>`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const a = process.argv.slice(2), get = (f) => { const i = a.indexOf(f); return i > -1 ? a[i + 1] : null; };
  const cfg = loadCampaign("config/campaign-2026-11-27.json");
  const from = get("--from") ?? localParts(new Date(Date.now() + 86400000), cfg.utc_offset_minutes).date;
  const sheet = buildSheet({ cfg, from, days: Number(get("--days") ?? 7) });
  const dir = join(PROJECT_ROOT, "content", cfg.campaign_id, "native-schedule");
  mkdirSync(dir, { recursive: true });
  const task = windowsTaskState();
  writeFileSync(join(dir, `${from}.json`), JSON.stringify({ ...sheet, windows_task: task }, null, 2) + "\n");
  writeFileSync(join(dir, `${from}.html`), toHtml(sheet, task));
  console.log(`${sheet.plan.length} Reel(s): ${sheet.plan.map((p) => `${p.slot.date} ${p.slot.time} ${p.run}`).join(" | ") || "none ready"}`);
  console.log(`not ready: ${sheet.not_ready.length}; open slots: ${sheet.unscheduled_slots.length}; Windows task: ${task}`);
  console.log(`sheet: ${join(dir, `${from}.html`)}`);
  if (existsSync(join(dir, `${from}.html`)) && task !== "Disabled") console.log("WARNING: disable the Windows task before scheduling natively.");
}
