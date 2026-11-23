// Tests for check-skills, config locks, the validate CLI and the append-only history tool.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { checkSkills, parseFrontmatter } from "../tools/check-skills.mjs";
import { append, verify } from "../tools/append-history.mjs";
import { createAjv, validateConfig, PROJECT_ROOT } from "../tools/lib/schemas.mjs";

function tempProject() {
  const dir = mkdtempSync(join(tmpdir(), "icf-test-"));
  for (const p of [".claude/skills", "shared", "config"]) cpSync(join(PROJECT_ROOT, p), join(dir, p), { recursive: true });
  return dir;
}
const skillMd = (root, s) => join(root, ".claude", "skills", s, "SKILL.md");

test("check-skills passes on the real project with 22 skills", () => {
  const { count, problems } = checkSkills(PROJECT_ROOT);
  assert.equal(count, 22);
  assert.deepEqual(problems, []);
});

test("check-skills rejects malformed frontmatter", () => {
  const root = tempProject();
  try {
    writeFileSync(skillMd(root, "humanizer"), "no frontmatter here\n# Humanizer\n");
    const { problems } = checkSkills(root);
    assert.ok(problems.some((p) => p.startsWith("humanizer: frontmatter")), problems.join("\n"));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("check-skills rejects name mismatch, bad version and registry drift", () => {
  const root = tempProject();
  try {
    const f = skillMd(root, "trend-spotter");
    writeFileSync(f, readFileSync(f, "utf8").replace("name: trend-spotter", "name: trends").replace('version: "0.1.0"', 'version: "1.0"'));
    const { problems } = checkSkills(root);
    assert.ok(problems.some((p) => p.includes("does not match folder")), problems.join("\n"));
    assert.ok(problems.some((p) => p.includes("is not semver")), problems.join("\n"));
    assert.ok(problems.some((p) => p.includes("registry version")), problems.join("\n"));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("check-skills rejects a missing schema, a valid fixture that fails and a draft inside .claude/skills", () => {
  const root = tempProject();
  try {
    rmSync(join(root, ".claude/skills/claims-guard/output.schema.json"));
    writeFileSync(join(root, ".claude/skills/humanizer/evaluations/fixtures/valid-output.json"), "{}");
    mkdirSync(join(root, ".claude/skills/viral-hook-writer/proposed"));
    const { problems } = checkSkills(root);
    assert.ok(problems.some((p) => p.startsWith("claims-guard: output.schema.json")), problems.join("\n"));
    assert.ok(problems.some((p) => p.startsWith("humanizer: fixture valid-output.json should be valid")), problems.join("\n"));
    assert.ok(problems.some((p) => p.startsWith("viral-hook-writer: contains a proposed/")), problems.join("\n"));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("check-skills rejects a missing skill folder (count ≠ 22)", () => {
  const root = tempProject();
  try {
    rmSync(join(root, ".claude/skills/comment-responder"), { recursive: true });
    const { problems } = checkSkills(root);
    assert.ok(problems.some((p) => p.includes("expected 22 skill folders, found 21")), problems.join("\n"));
    assert.ok(problems.some((p) => p.includes('"comment-responder" has no skill folder')), problems.join("\n"));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("frontmatter parser reads metadata", () => {
  const fm = parseFrontmatter('---\nname: x\ndescription: "a: b"\nmetadata:\n  version: "1.2.3"\n  status: draft\n---\nbody');
  assert.deepEqual(fm, { name: "x", description: "a: b", metadata: { version: "1.2.3", status: "draft" } });
});

test("config: zero budget locks paid services and live publishing", () => {
  const root = tempProject();
  try {
    const ajv = createAjv(root);
    assert.equal(validateConfig(ajv, root).valid, true);
    const cfgPath = join(root, "config/factory.config.json");
    const base = JSON.parse(readFileSync(cfgPath, "utf8"));
    const tryCfg = (mut) => { const c = structuredClone(base); mut(c); writeFileSync(cfgPath, JSON.stringify(c)); return validateConfig(createAjv(root), root).valid; };
    assert.equal(tryCfg((c) => { c.budget.paid_services_enabled = true; }), false, "paid at ₹0");
    assert.equal(tryCfg((c) => { c.publishing.mode = "live"; }), false, "live mode without live_enabled");
    assert.equal(tryCfg((c) => { c.providers.ai_video_generation = "runway"; }), false, "paid video provider");
    assert.equal(tryCfg((c) => { c.production.max_reels_per_day = 9; }), false, "over 5/day");
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("validate CLI: exit 0 for valid, 1 for invalid, 2 for usage", () => {
  const fx = join(PROJECT_ROOT, ".claude/skills/claims-guard/evaluations/fixtures");
  const run = (...a) => spawnSync(process.execPath, [join(PROJECT_ROOT, "tools/validate.mjs"), ...a], { encoding: "utf8" });
  assert.equal(run("claims-guard", join(fx, "valid-output.json"), "--no-facts").status, 0);
  const bad = run("claims-guard", join(fx, "invalid-output-unsupported-but-pass.json"), "--no-facts");
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /INVALID/);
  assert.equal(run("claims-guard", join(fx, "valid-input.json"), "--input").status, 0);
  assert.equal(run("--config").status, 0);
  assert.equal(run().status, 2);
  assert.equal(run("no-such-skill", join(fx, "valid-output.json")).status, 2);
});

test("append-history: appends with an intact chain and refuses other files", () => {
  const root = mkdtempSync(join(tmpdir(), "icf-hist-"));
  try {
    const file = "memory/content/production-history.md";
    append(file, "2026-11-24-travel-mug-commute | full | approved", { root });
    append(file, "2026-11-25-travel-mug-bike | full | draft", { root });
    const v = verify(join(root, file));
    assert.equal(v.ok, true);
    assert.equal(v.entries, 2);
    assert.throws(() => append("memory/brand/brand-voice.md", "x", { root }), /not an append-only/);
    assert.throws(() => append(file, "two\nlines", { root }), /single line/);
    assert.throws(() => append(file, "", { root }), /empty/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("append-history: an edited earlier entry breaks the chain and blocks appends", () => {
  const root = mkdtempSync(join(tmpdir(), "icf-hist-"));
  try {
    const file = "memory/skills/skill-improvement-history.md";
    append(file, "viral-hook-writer 0.1.0 → 0.2.0 proposed", { root });
    append(file, "viral-hook-writer 0.2.0 approved", { root });
    const p = join(root, file);
    writeFileSync(p, readFileSync(p, "utf8").replace("0.2.0 approved", "0.3.0 approved"));
    assert.equal(verify(p).ok, false);
    assert.throws(() => append(file, "next entry", { root }), /chain broken/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("append-history: a deleted earlier entry is detected", () => {
  const root = mkdtempSync(join(tmpdir(), "icf-hist-"));
  try {
    const file = "memory/experiments/experiment-history.md";
    for (const x of ["a", "b", "c"]) append(file, `entry ${x}`, { root });
    const p = join(root, file);
    writeFileSync(p, readFileSync(p, "utf8").split("\n").filter((l) => !l.includes("entry a")).join("\n"));
    assert.equal(verify(p).ok, false);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
