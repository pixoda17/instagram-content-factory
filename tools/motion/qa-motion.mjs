#!/usr/bin/env node
// QA for a motion render: technical probe + brand (logo colours in opening/CTA frames, uniform logo scaling) +
// fonts (locked files, loaded in the renderer, proven distinct from fallback) + captions (voice-aligned source) +
// audio mix checks. Measured, never assumed.
//   node tools/motion/qa-motion.mjs <render-report.json> [--mix-plan <plan.json>] [--out <qa.json>]
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { PROJECT_ROOT, readJson } from "../lib/schemas.mjs";
import { frameAt, countColour } from "../brand-check.mjs";
import { pngSize } from "../lib/animations.mjs";

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

export function qaMotion(reportPath, { mixPlan = null, at = {} } = {}) {
  const r = readJson(resolve(reportPath)), checks = [];
  const add = (area, check, result, value) => checks.push({ area, check, result, value });
  const video = resolve(PROJECT_ROOT, r.output);
  const probe = spawnSync(process.execPath, [resolve(PROJECT_ROOT, "tools/probe-video.mjs"), video], { encoding: "utf8" });
  for (const line of probe.stdout.split(/\r?\n/)) { const m = /^(PASS|WARN|FAIL)\s+(\S+)\s+(.*)$/.exec(line.trim()); if (m) add("video", m[2], m[1].toLowerCase(), m[3]); }
  // Fonts
  for (const [role, f] of Object.entries(r.fonts)) add("fonts", `font_${role}`, f.browser_status === "loaded" && f.document_fonts_check && f.proof?.differs ? "pass" : "fail", `${f.file.split("/").pop()} sha256 ${f.sha256.slice(0, 12)}… loaded=${f.browser_status} distinct_from_fallback=${f.proof?.differs}`);
  // Brand
  const kit = readJson(resolve(PROJECT_ROOT, "products/creamstack/brand/brand-kit.json"));
  const [lw, lh] = pngSize(resolve(PROJECT_ROOT, kit.logo.file));
  const worst = Math.max(0, ...r.logos.uses.map((u) => { const [, wh] = u.split(":"); const [w, h] = wh.split("x").map(Number); return Math.abs(w / h - lw / lh) / (lw / lh); }));
  add("brand", "logo_uniform_scaling", worst <= 0.005 ? "pass" : "fail", `max aspect deviation ${(worst * 100).toFixed(3)} % over ${r.logos.uses.length} size(s)`);
  for (const k of ["logo", "symbol"]) add("brand", `${k}_file_unchanged`, r.logos.files[k]?.sha256 === kit[k].sha256 ? "pass" : "fail", kit[k].file);
  // Logo colours. The opening uses the small header logo, so it is measured inside the top-left header band with a
  // minimum scaled to that logo's area (150 px at the 620 px end-card size). The CTA frame is measured over the whole frame.
  const widths = r.logos.uses.map((u) => Number(u.split(":")[1].split("x")[0])).filter(Boolean);
  const small = widths.length ? Math.min(...widths) : 620;
  for (const [label, t] of Object.entries({ opening: at.opening ?? 1.2, cta: at.cta ?? r.duration_s - 1.0 })) {
    const box = label === "opening" && small < 620 ? { x0: 40, y0: 60, x1: 560, y1: 260 } : undefined;
    const min = box ? Math.round(150 * (small / 620) ** 2) : 150;
    const f = frameAt(video, t), counts = ["blue", "pink", "yellow"].map((k) => [k, countColour(f, hex(kit.colours[k].hex), 14, box)]);
    add("brand", `logo_colours_${label}`, counts.every(([, n]) => n >= min) ? "pass" : "fail", `${counts.map(([k, n]) => `${k} ${n} px`).join(", ")} at ${t.toFixed(2)} s${box ? ` (logo band, min ${min} px for a ${small} px logo)` : ""}`);
  }
  // Captions
  add("captions", "source", r.captions?.source === "voice-aligned" ? "pass" : "fail", `${r.captions?.words ?? 0} words from ${r.captions?.subtitles}`);
  // Audio mix
  if (mixPlan) { const m = readJson(resolve(mixPlan)); add("audio", "loudness", m.checks.loudness, `${m.loudness_lufs} LUFS`); add("audio", "true_peak", m.checks.true_peak, `${m.true_peak_dbfs} dBFS`); add("audio", "sfx_on_events", m.events.length ? "pass" : "warn", `${m.events.length} SFX on animation events`); }
  add("content", "text_check", r.text_check === "pass" ? "pass" : "fail", "all drawn text from the approved script / generic UI words; min 28 px");
  const verdict = checks.some((c) => c.result === "fail") ? "fail" : checks.some((c) => c.result === "warn") ? "pass_with_warnings" : "pass";
  return { video: r.output, verdict, checks, checked_at: new Date().toISOString() };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const a = process.argv.slice(2), get = (f) => { const i = a.indexOf(f); return i > -1 ? a[i + 1] : null; };
  const q = qaMotion(a[0], { mixPlan: get("--mix-plan") });
  for (const c of q.checks) console.log(`  ${c.result.toUpperCase().padEnd(5)} ${c.area.padEnd(9)} ${c.check.padEnd(22)} ${c.value}`);
  console.log(`${q.verdict.toUpperCase()} motion QA`);
  if (get("--out")) writeFileSync(resolve(get("--out")), JSON.stringify(q, null, 2) + "\n");
  process.exit(q.verdict === "fail" ? 1 : 0);
}
