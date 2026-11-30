#!/usr/bin/env node
// Structural check of all skills, the registry and the config.
//   node tools/check-skills.mjs [--root <dir>]
// Exit 0 when everything passes, 1 otherwise.
import { pathToFileURL } from "node:url";
import { readdirSync, readFileSync, existsSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, dirname, resolve } from "node:path";
import { createAjv, readJson, skillDir, skillValidator, formatErrors, validateConfig, PROJECT_ROOT } from "./lib/schemas.mjs";

export const EXPECTED_SKILL_COUNT = 23; // 22 core + creamstack-ai-voice (owner request 2026-11-23)
const STATUSES = ["draft", "active", "deprecated"];
const SEMVER = /^[0-9]+\.[0-9]+\.[0-9]+$/;
const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MAX_DESC = 1536;

/** Minimal parser for the frontmatter format used by this project (flat keys + a `metadata:` map). */
export function parseFrontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  if (!m) return null;
  const out = {};
  let current = null;
  for (const line of m[1].split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const nested = line.match(/^ {2}([A-Za-z0-9_-]+):\s*(.*)$/);
    const top = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (nested && current) out[current][nested[1]] = scalar(nested[2]);
    else if (top) {
      if (top[2] === "") { out[top[1]] = {}; current = top[1]; }
      else { out[top[1]] = scalar(top[2]); current = null; }
    } else return null; // unsupported YAML construct -> treat as malformed
  }
  return out;
}
function scalar(v) {
  v = v.trim();
  if (v.startsWith('"')) { try { return JSON.parse(v); } catch { return v; } }
  if (v.startsWith("'") && v.endsWith("'")) return v.slice(1, -1);
  return v;
}

/** Vendored skill: VENDOR.json fields, licence file, SKILL.md name, file hashes unchanged, no executable scripts. */
export function checkVendored(dir, name) {
  const out = [];
  let v;
  try { v = JSON.parse(readFileSync(join(dir, "VENDOR.json"), "utf8")); } catch { return ["VENDOR.json unreadable"]; }
  for (const k of ["name", "source_repo", "source_path", "commit", "licence", "licence_file", "files", "project_overrides"]) if (v[k] === undefined) out.push(`VENDOR.json missing "${k}"`);
  if (v.name !== name) out.push(`VENDOR.json name "${v.name}" ≠ folder`);
  if (!/^[0-9a-f]{7,40}$/.test(v.commit ?? "")) out.push("commit is not a git hash");
  if (!existsSync(join(dir, v.licence_file ?? "-"))) out.push("licence file missing");
  const md = existsSync(join(dir, "SKILL.md")) ? readFileSync(join(dir, "SKILL.md"), "utf8") : null;
  if (!md) out.push("SKILL.md missing");
  else if ((md.match(/^name:\s*(\S+)/m) ?? [])[1] !== name) out.push("SKILL.md name does not match folder");
  const listed = new Set(Object.keys(v.files ?? {}));
  const walk = (d, pre = "") => readdirSync(d).flatMap((f) => statSync(join(d, f)).isDirectory() ? walk(join(d, f), pre + f + "/") : [pre + f]);
  for (const f of walk(dir)) {
    if (f === "VENDOR.json") continue;
    if (!listed.has(f)) { out.push(`unlisted file ${f}`); continue; }
    if (createHash("sha256").update(readFileSync(join(dir, f))).digest("hex") !== v.files[f]) out.push(`${f} changed since vendoring`);
    if (/\.(sh|ps1|bat|cmd|exe|js|mjs|cjs|py)$/i.test(f)) out.push(`executable script ${f} is not allowed in a vendored skill`);
  }
  for (const f of listed) if (!existsSync(join(dir, f))) out.push(`listed file ${f} missing`);
  return out;
}

export function checkSkills(root = PROJECT_ROOT) {
  const problems = [];
  const p = (skill, msg) => problems.push(`${skill}: ${msg}`);
  const ajv = createAjv(root);

  const skillsRoot = join(root, ".claude", "skills");
  const all = existsSync(skillsRoot) ? readdirSync(skillsRoot).filter((d) => statSync(join(skillsRoot, d)).isDirectory()) : [];
  // Vendored third-party skills carry VENDOR.json and are validated separately (pinned source, licence, file hashes).
  const vendored = all.filter((d) => existsSync(join(skillsRoot, d, "VENDOR.json")));
  const dirs = all.filter((d) => !vendored.includes(d));
  if (dirs.length !== EXPECTED_SKILL_COUNT) problems.push(`skills: expected ${EXPECTED_SKILL_COUNT} skill folders, found ${dirs.length}`);
  for (const name of vendored) problems.push(...checkVendored(join(skillsRoot, name), name).map((m) => `${name} (vendored): ${m}`));
  const coreNames = new Set(dirs);
  for (const name of vendored) if (coreNames.has(name)) problems.push(`${name}: vendored skill shadows a core skill`);

  const registryPath = join(root, "shared", "skill-registry.json");
  const registry = existsSync(registryPath) ? readJson(registryPath) : { skills: [] };
  if (!existsSync(registryPath)) problems.push("registry: shared/skill-registry.json missing");
  const reg = new Map(registry.skills.map((s) => [s.name, s]));
  for (const name of reg.keys()) if (!dirs.includes(name)) problems.push(`registry: "${name}" has no skill folder`);

  for (const name of dirs) {
    const dir = skillDir(root, name);
    const skillMd = join(dir, "SKILL.md");
    if (!existsSync(skillMd)) { p(name, "SKILL.md missing"); continue; }
    const text = readFileSync(skillMd, "utf8");
    const fm = parseFrontmatter(text);
    if (!fm) { p(name, "frontmatter missing or malformed"); continue; }
    if (fm.name !== name) p(name, `frontmatter name "${fm.name}" does not match folder`);
    if (!NAME.test(name)) p(name, "folder name must be lowercase-hyphenated");
    if (typeof fm.description !== "string" || fm.description.length < 50) p(name, "description missing or too short (< 50 chars)");
    else if (fm.description.length > MAX_DESC) p(name, `description longer than ${MAX_DESC} chars (truncated in Claude Code's listing)`);
    const md = fm.metadata;
    if (!md || typeof md !== "object") p(name, "metadata block missing");
    else {
      if (!SEMVER.test(md.version ?? "")) p(name, `metadata.version "${md.version}" is not semver`);
      if (!STATUSES.includes(md.status)) p(name, `metadata.status "${md.status}" must be one of ${STATUSES.join("/")}`);
      if (!md.stage) p(name, "metadata.stage missing");
      const r = reg.get(name);
      if (!r) p(name, "not listed in shared/skill-registry.json");
      else {
        if (r.version !== md.version) p(name, `registry version ${r.version} ≠ SKILL.md ${md.version}`);
        if (r.status !== md.status) p(name, `registry status ${r.status} ≠ SKILL.md ${md.status}`);
      }
      const changelog = join(dir, "changelog.md");
      if (!existsSync(changelog)) p(name, "changelog.md missing");
      else if (!readFileSync(changelog, "utf8").includes(`## ${md.version}`)) p(name, `changelog.md has no "## ${md.version}" entry`);
    }
    const lines = text.split(/\r?\n/).length;
    if (lines > 500) p(name, `SKILL.md is ${lines} lines (keep under 500; move detail to references/)`);

    // Relative links must resolve.
    for (const [, target] of text.matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
      if (/^[a-z]+:/i.test(target)) continue;
      if (!existsSync(resolve(dir, target))) p(name, `broken link: ${target}`);
    }

    // Schemas compile; fixtures behave.
    for (const kind of ["input", "output"]) {
      try { skillValidator(ajv, root, name, kind); }
      catch (e) { p(name, `${kind}.schema.json: ${e.message}`); }
    }
    const ev = join(dir, "evaluations");
    if (!existsSync(join(ev, "rubric.md"))) p(name, "evaluations/rubric.md missing");
    const casesDir = join(ev, "cases");
    const cases = existsSync(casesDir) ? readdirSync(casesDir).filter((f) => f.endsWith(".json")) : [];
    if (cases.length === 0) p(name, "evaluations/cases/ has no cases");
    for (const c of cases) {
      const data = readJson(join(casesDir, c));
      for (const key of ["id", "skill", "title", "input", "must", "must_not"]) if (!(key in data)) p(name, `case ${c} missing "${key}"`);
      if (data.skill && data.skill !== name) p(name, `case ${c} names skill "${data.skill}"`);
    }
    const fx = join(ev, "fixtures");
    const fixtures = existsSync(fx) ? readdirSync(fx) : [];
    if (!fixtures.includes("valid-output.json")) p(name, "fixtures/valid-output.json missing");
    if (!fixtures.some((f) => f.startsWith("invalid-output"))) p(name, "no invalid-output fixture");
    for (const f of fixtures) {
      let kind;
      if (f === "valid-input.json") kind = "input";
      else if (f.startsWith("valid-output") || f.startsWith("invalid-output")) kind = "output";
      else continue;
      let v;
      try { v = skillValidator(ajv, root, name, kind); } catch { continue; }
      const ok = v(readJson(join(fx, f)));
      if (f.startsWith("valid") && !ok) p(name, `fixture ${f} should be valid: ${formatErrors(v.errors).slice(0, 3).join("; ")}`);
      if (f.startsWith("invalid") && ok) p(name, `fixture ${f} should be rejected but passed`);
    }
  }

  // Drafts must never sit in the discovery path.
  for (const name of dirs) {
    if (existsSync(join(skillDir(root, name), "proposed"))) p(name, "contains a proposed/ folder; drafts belong in skills-lab/");
  }

  try {
    const r = validateConfig(ajv, root);
    if (!r.valid) problems.push(`config: ${r.errors.join("; ")}`);
  } catch (e) {
    problems.push(`config: ${e.message}`);
  }
  return { count: dirs.length, problems };
}

// CLI
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const i = process.argv.indexOf("--root");
  const root = i > -1 ? resolve(process.argv[i + 1]) : PROJECT_ROOT;
  const { count, problems } = checkSkills(root);
  if (problems.length) {
    console.error(`check-skills: FAILED (${problems.length} problem(s), ${count} skills found)`);
    for (const x of problems) console.error(`  - ${x}`);
    process.exit(1);
  }
  console.log(`check-skills: OK — ${count} skills, registry, schemas, fixtures and config all valid`);
}
