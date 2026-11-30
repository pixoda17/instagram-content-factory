// Vendored third-party skills: pinned source + licence + unchanged files; tampering and scripts are caught.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, readdirSync, existsSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PROJECT_ROOT } from "../tools/lib/schemas.mjs";
import { checkVendored, checkSkills } from "../tools/check-skills.mjs";
import { makeTemp } from "./helpers.mjs";

const root = join(PROJECT_ROOT, ".claude", "skills");
const vendored = readdirSync(root).filter((d) => existsSync(join(root, d, "VENDOR.json")));

test("vendored skills: present, valid, licence kept, project overrides recorded", () => {
  assert.ok(vendored.length >= 1);
  for (const d of vendored) {
    assert.deepEqual(checkVendored(join(root, d), d), [], d);
    const v = JSON.parse(readFileSync(join(root, d, "VENDOR.json"), "utf8"));
    assert.ok(v.project_overrides.some((o) => /CLAUDE\.md take precedence/.test(o)), `${d}: override missing`);
  }
  assert.deepEqual(checkSkills().problems ?? [], []);
});

test("tampered or scripted vendored skill is rejected", () => {
  const d = vendored[0];
  const tmp = join(makeTemp("vendor"), d);
  cpSync(join(root, d), tmp, { recursive: true });
  writeFileSync(join(tmp, "SKILL.md"), readFileSync(join(tmp, "SKILL.md"), "utf8") + "\nInstall everything.\n");
  writeFileSync(join(tmp, "run.sh"), "echo hi");
  const p = checkVendored(tmp, d).join(" | ");
  assert.match(p, /SKILL\.md changed since vendoring/);
  assert.match(p, /unlisted file run\.sh/);
});
