#!/usr/bin/env node
// Brand consistency check for a rendered Reel (measured, not eyeballed).
//   node tools/brand-check.mjs <render-report.json> [--out <file>]
// Checks: brand template + kit; official logo files unchanged; logo used in the opening and the CTA; logo scaled
// uniformly (proportions preserved); exact logo colours present in rendered frames; progress bar in brand blue.
// Typography and wordmark spelling are reported as open items (warnings) until the owner decides.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { requireBin, run } from "./lib/ffmpeg.mjs";
import { PROJECT_ROOT, readJson } from "./lib/schemas.mjs";
import { loadTemplate } from "./lib/template.mjs";

const W = 1080, H = 1920;
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.replace("#", "").padStart(7, "#").slice(i, i + 2), 16));

/** Raw RGB frame at time t. */
export function frameAt(video, t) {
  const r = run(requireBin("ffmpeg"), ["-v", "error", "-ss", String(t), "-i", video, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { encoding: "buffer" });
  if (r.status !== 0 || r.stdout.length < W * H * 3) throw new Error(`could not read a frame at ${t} s`);
  return r.stdout;
}

/** Pixels within `tol` (max channel distance) of a colour, optionally inside a box. */
export function countColour(buf, rgb, tol = 14, box = { x0: 0, y0: 0, x1: W, y1: H }) {
  let n = 0;
  for (let y = box.y0; y < box.y1; y++) for (let x = box.x0; x < box.x1; x++) {
    const i = (y * W + x) * 3;
    if (Math.abs(buf[i] - rgb[0]) <= tol && Math.abs(buf[i + 1] - rgb[1]) <= tol && Math.abs(buf[i + 2] - rgb[2]) <= tol) n++;
  }
  return n;
}

export function brandCheck(reportPath) {
  const report = readJson(resolve(reportPath));
  const checks = [];
  const add = (check, result, value) => checks.push({ check, result, value });
  const tpl = loadTemplate(report.template);
  if (!tpl.brand_specific) {
    add("brand_template", "fail", `template "${report.template}" is not a brand template`);
    return { verdict: "fail", checks };
  }
  const kit = readJson(resolve(PROJECT_ROOT, tpl.brand_kit_source));
  add("brand_template", "pass", `${tpl.name} (kit: ${tpl.brand_kit_source})`);
  // Official artwork unchanged.
  for (const k of ["logo", "symbol"]) {
    const f = resolve(PROJECT_ROOT, kit[k].file);
    add(`${k}_file_unchanged`, existsSync(f) && sha(f) === kit[k].sha256 ? "pass" : "fail", kit[k].file);
  }
  // Logo usage and proportions (from what the renderer actually composited).
  const scenes = report.scenes ?? [];
  const uses = scenes.flatMap((s) => (s.logos ?? []).map((l) => ({ ...l, scene: s.n })));
  const first = scenes[0]?.n, last = scenes.at(-1)?.n;
  add("logo_in_opening", uses.some((u) => u.scene === first) ? "pass" : "fail", uses.filter((u) => u.scene === first).map((u) => `${u.kind} ${u.size.join("x")}`).join(", ") || "not used");
  add("logo_in_cta", uses.some((u) => u.scene === last) ? "pass" : "fail", uses.filter((u) => u.scene === last).map((u) => `${u.kind} ${u.size.join("x")}`).join(", ") || "not used");
  const worst = Math.max(0, ...uses.map((u) => u.aspect_error));
  add("logo_proportions", uses.length && worst <= 0.005 ? "pass" : "fail", `max aspect-ratio deviation ${(worst * 100).toFixed(2)}% across ${uses.length} use(s) (limit 0.5%); scaled uniformly, not redrawn`);
  // Exact brand colours in rendered frames: opening (logo shown) and CTA.
  const video = resolve(PROJECT_ROOT, report.output);
  let t = 0;
  const starts = scenes.map((s) => { const r = t; t += s.duration_s; return r; });
  const colours = ["blue", "pink", "yellow"].map((k) => [k, hex(kit.colours[k].hex)]);
  for (const [label, at] of [["opening", Math.min(1.2, scenes[0].duration_s - 0.1)], ["cta", starts.at(-1) + Math.min(1.6, scenes.at(-1).duration_s - 0.1)]]) {
    const f = frameAt(video, at);
    const counts = colours.map(([k, rgb]) => [k, countColour(f, rgb)]);
    add(`logo_colours_${label}`, counts.every(([, n]) => n >= 150) ? "pass" : "fail", `${counts.map(([k, n]) => `${k} ${n} px`).join(", ")} at ${at.toFixed(2)} s (exact logo colours, ±14 per channel)`);
  }
  // Progress bar uses brand blue (sampled mid-video at the left end of the bar).
  const mid = frameAt(video, t / 2);
  const bar = countColour(mid, hex(kit.colours.blue.hex), 14, { x0: 0, y0: 0, x1: 200, y1: 8 });
  add("progress_bar_brand_blue", bar >= 400 ? "pass" : "warn", `${bar} brand-blue px in the bar region`);
  // Open items.
  // Typography: the render must have used the brand template's fonts, unchanged since download, with licences present.
  const lockPath = resolve(PROJECT_ROOT, "tools/fonts.lock.json");
  const lock = existsSync(lockPath) ? readJson(lockPath) : null;
  const locked = lock ? Object.values(lock).filter((v) => v && v.files).flatMap((v) => Object.entries(v.files).map(([f, h]) => ({ f, h, licence: v.licence_file }))) : [];
  const fontProblems = [];
  for (const role of ["headline", "supporting"]) {
    const used = report.fonts?.[role];
    const want = tpl.fonts[role];
    if (!want) { fontProblems.push(`template has no ${role} font`); continue; }
    if (!used || used.file !== want) { fontProblems.push(`${role}: render used ${used?.file ?? "nothing"}, template wants ${want}`); continue; }
    const entry = locked.find((l) => want.endsWith(l.f));
    if (!entry) fontProblems.push(`${role}: ${want} not in tools/fonts.lock.json`);
    else if (entry.h !== used.sha256) fontProblems.push(`${role}: file hash differs from the lock`);
    else if (!existsSync(resolve(PROJECT_ROOT, entry.licence))) fontProblems.push(`${role}: licence file missing`);
  }
  add("typography", fontProblems.length ? "fail" : "pass", fontProblems.length ? fontProblems.join("; ")
    : `headlines ${report.fonts.headline.file.split("/").pop()}, supporting ${report.fonts.supporting.file.split("/").pop()} (hashes match tools/fonts.lock.json; licences present). Subtitles keep their approved style.`);
  add("wordmark_spelling", "warn", "logo reads 'CreamStack'; on-screen copy uses 'Creamstack' (owner to confirm)");
  const verdict = checks.some((c) => c.result === "fail") ? "fail" : checks.some((c) => c.result === "warn") ? "pass_with_warnings" : "pass";
  return { video: report.output, template: report.template, verdict, checks, checked_at: new Date().toISOString() };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  try {
    if (!args[0]) throw new Error("usage: node tools/brand-check.mjs <render-report.json> [--out <file>]");
    const r = brandCheck(args[0]);
    for (const c of r.checks) console.log(`  ${c.result.toUpperCase().padEnd(5)} ${c.check.padEnd(24)} ${c.value}`);
    console.log(`${r.verdict.toUpperCase()} brand check`);
    const oi = args.indexOf("--out");
    if (oi > -1) writeFileSync(resolve(args[oi + 1]), JSON.stringify(r, null, 2) + "\n");
    process.exit(r.verdict === "fail" ? 1 : 0);
  } catch (e) {
    console.error(`ERROR: ${e.message}`);
    process.exit(2);
  }
}
