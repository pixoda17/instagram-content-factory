// Phase 3: AI Brain structure, fact parsing and citation enforcement.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { checkMemory } from "../tools/check-memory.mjs";
import { loadFacts, checkCitations, citedFactIds } from "../tools/lib/memory.mjs";
import { PROJECT_ROOT, readJson } from "../tools/lib/schemas.mjs";

const tempMemory = () => {
  const dir = mkdtempSync(join(tmpdir(), "icf-mem-"));
  cpSync(join(PROJECT_ROOT, "memory"), join(dir, "memory"), { recursive: true });
  return dir;
};
const productFile = (root) => join(root, "memory/products/creamstack.md");

test("check-memory passes on the real Brain", () => {
  const r = checkMemory(PROJECT_ROOT);
  assert.deepEqual(r.problems, []);
  assert.ok(r.facts >= 30 && r.verified >= 20, `facts=${r.facts} verified=${r.verified}`);
});

test("Creamstack facts parse with ids, status and sources", () => {
  const { facts, problems } = loadFacts(PROJECT_ROOT);
  assert.deepEqual(problems, []);
  assert.equal(facts.get("F-CS-005").status, "verified");
  assert.match(facts.get("F-CS-005").source, /Video\.jsx/);
  assert.equal(facts.get("F-CS-027").status, "needs_evidence"); // direct phone numbers: not evidenced
  assert.equal(facts.get("F-CS-021").status, "needs_evidence"); // 95% accuracy claim
});

test("check-memory rejects malformed and duplicate fact lines and a missing file", () => {
  const root = tempMemory();
  try {
    const p = productFile(root);
    writeFileSync(p, readFileSync(p, "utf8")
      .replace("- **F-CS-002** · description · verified ·", "- **F-CS-002** · description · probably ·")
      .replace("- **F-CS-004** ·", "- **F-CS-003** ·"));
    rmSync(join(root, "memory/brand/brand-voice.md"));
    const { problems } = checkMemory(root);
    assert.ok(problems.some((x) => x.includes("does not match the format")), problems.join("\n"));
    assert.ok(problems.some((x) => x.includes("duplicate fact id F-CS-003")), problems.join("\n"));
    assert.ok(problems.some((x) => x.includes("brand-voice.md: missing")), problems.join("\n"));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("check-memory rejects a fact using another product's code and superseded facts without a pointer", () => {
  const root = tempMemory();
  try {
    const p = productFile(root);
    writeFileSync(p, readFileSync(p, "utf8")
      .replace("- **F-CS-006** ·", "- **F-XY-006** ·")
      .replace("- **F-CS-019** · other · verified ·", "- **F-CS-019** · other · superseded ·"));
    const { problems } = checkMemory(root);
    assert.ok(problems.some((x) => x.includes("does not use product code CS")), problems.join("\n"));
    assert.ok(problems.some((x) => x.includes('must say "superseded by F-')), problems.join("\n"));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("citations: verified facts pass, needs_evidence and unknown facts fail; claims-guard may cite any existing fact", () => {
  const { facts } = loadFacts(PROJECT_ROOT);
  const out = (ids) => ({ result: { claims: [{ text: "x", fact_ids: ids }] } });
  assert.deepEqual(checkCitations("reel-scripter", out(["F-CS-005", "F-CS-007"]), facts), []);
  assert.match(checkCitations("reel-scripter", out(["F-CS-027"]), facts)[0], /needs_evidence/);
  assert.match(checkCitations("caption-hashtags", out(["F-CS-999"]), facts)[0], /does not exist/);
  assert.deepEqual(checkCitations("claims-guard", out(["F-CS-027"]), facts), []);
  assert.match(checkCitations("claims-guard", out(["F-CS-999"]), facts)[0], /does not exist/);
  assert.deepEqual(checkCitations("product-intelligence", out(["F-NEW-001"]), facts), []);
});

test("citedFactIds finds ids at any depth", () => {
  const ids = citedFactIds({ a: [{ fact_ids: ["F-CS-001"] }, { b: { fact_ids: ["F-CS-002"] } }] });
  assert.deepEqual([...ids].sort(), ["F-CS-001", "F-CS-002"]);
});

test("validate CLI blocks a hook that cites an unverified Creamstack claim", () => {
  const dir = mkdtempSync(join(tmpdir(), "icf-val-"));
  try {
    const fx = readJson(join(PROJECT_ROOT, ".claude/skills/viral-hook-writer/evaluations/fixtures/valid-output.json"));
    const run = (ids) => {
      fx.result.hooks[0].claims = [{ text: "find direct dials", fact_ids: ids }];
      const f = join(dir, "hooks.json");
      writeFileSync(f, JSON.stringify(fx));
      return spawnSync(process.execPath, [join(PROJECT_ROOT, "tools/validate.mjs"), "viral-hook-writer", f], { encoding: "utf8" });
    };
    assert.equal(run(["F-CS-005"]).status, 0);
    const bad = run(["F-CS-027"]);
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /F-CS-027.*needs_evidence/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
