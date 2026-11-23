#!/usr/bin/env node
// Per-scene asset manifest for a Reel package.
//   node tools/assets.mjs init  <content/<run>>           create assets.json (never overwrites an existing one)
//   node tools/assets.mjs check <content/<run>> [--write] report exactly which scene needs which recording;
//                                                         --write saves assets-checklist.md + .json
//   node tools/assets.mjs apply <content/<run>>           copy file paths from assets.json into storyboard.json
//                                                         (only when every scene and the voice are ready)
import { existsSync, writeFileSync } from "node:fs";
import { join, resolve, relative, sep, basename } from "node:path";
import { pathToFileURL } from "node:url";
import { PROJECT_ROOT, readJson, createAjv, validateData } from "./lib/schemas.mjs";
import { loadManifest, emptyManifest, checkAssets, checklistMarkdown } from "./lib/assets.mjs";

const rel = (p) => relative(PROJECT_ROOT, p).split(sep).join("/");

export function init(pkgDir) {
  const pkg = resolve(pkgDir);
  const p = join(pkg, "assets.json");
  if (existsSync(p)) return { created: false, path: rel(p) };
  const sb = readJson(join(pkg, "storyboard.json"));
  writeFileSync(p, JSON.stringify(emptyManifest(sb, basename(pkg)), null, 2) + "\n");
  return { created: true, path: rel(p) };
}

export function check(pkgDir, { write = false } = {}) {
  const pkg = resolve(pkgDir);
  const sb = readJson(join(pkg, "storyboard.json"));
  const report = checkAssets(pkg, sb);
  if (write) {
    writeFileSync(join(pkg, "assets-checklist.json"), JSON.stringify({ checked_at: new Date().toISOString(), ...report }, null, 2) + "\n");
    writeFileSync(join(pkg, "assets-checklist.md"), checklistMarkdown(report, sb, rel(pkg)));
  }
  return report;
}

export function apply(pkgDir) {
  const pkg = resolve(pkgDir);
  const sb = readJson(join(pkg, "storyboard.json"));
  const report = checkAssets(pkg, sb);
  if (!report.ready) {
    const missing = report.scenes.filter((s) => s.status !== "ok").map((s) => `scene ${s.n}: ${s.problems.join("; ")}`);
    if (report.voiceover.status !== "ok") missing.push(`voice: ${report.voiceover.detail}`);
    throw new Error(`not ready, nothing changed:\n  ${missing.join("\n  ")}`);
  }
  const m = loadManifest(pkg);
  for (const sc of sb.result.scenes) {
    const e = m.scenes.find((x) => x.n === sc.n);
    if (sc.visual_type !== "text_card") sc.asset = e.file;
  }
  if (m.voiceover.file) sb.result.audio.voiceover = { ...sb.result.audio.voiceover, mode: "owner_recorded", file: m.voiceover.file };
  const v = validateData(createAjv(), PROJECT_ROOT, "reel-builder", sb);
  if (!v.valid) throw new Error(`storyboard would become invalid: ${v.errors.join("; ")}`);
  writeFileSync(join(pkg, "storyboard.json"), JSON.stringify(sb, null, 2) + "\n");
  return sb;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [cmd, pkg] = process.argv.slice(2);
  try {
    if (!pkg || !["init", "check", "apply"].includes(cmd)) throw new Error("usage: node tools/assets.mjs <init|check|apply> <content/<run>> [--write]");
    if (cmd === "init") { const r = init(pkg); console.log(r.created ? `CREATED ${r.path}` : `EXISTS ${r.path} (not overwritten)`); }
    if (cmd === "check") {
      const r = check(pkg, { write: process.argv.includes("--write") });
      for (const s of r.scenes) console.log(`  scene ${String(s.n).padStart(2)}  ${s.status.toUpperCase().padEnd(8)} ${s.file ?? ""} ${[...s.problems, ...s.warnings.map((w) => `(warning) ${w}`)].join("; ")}`);
      console.log(`  voice     ${r.voiceover.status.toUpperCase().padEnd(8)} ${r.voiceover.detail}`);
      console.log(`  brand kit ${r.brand_kit.status.toUpperCase().padEnd(8)} ${r.brand_kit.detail}`);
      console.log(r.ready ? "READY for the final render" : "NOT READY: final render will refuse until the items above are fixed");
      process.exit(r.ready ? 0 : 1);
    }
    if (cmd === "apply") { apply(pkg); console.log("APPLIED asset paths and voiceover to storyboard.json"); }
  } catch (e) {
    console.error(`ERROR: ${e.message}`);
    process.exit(2);
  }
}
