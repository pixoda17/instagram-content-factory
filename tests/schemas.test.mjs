// Safety-critical schema rules: each invalid fixture must fail for the intended reason.
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { createAjv, readJson, validateData, PROJECT_ROOT } from "../tools/lib/schemas.mjs";

const ajv = createAjv();
const fixture = (skill, name) => readJson(join(PROJECT_ROOT, ".claude", "skills", skill, "evaluations", "fixtures", name));
const valid = (skill) => fixture(skill, "valid-output.json");
const check = (skill, data) => validateData(ajv, PROJECT_ROOT, skill, data);
const clone = (x) => structuredClone(x);

test("content-factory: S11 passed without owner approval is rejected", () => {
  const r = check("content-factory", fixture("content-factory", "invalid-output-approval-bypass.json"));
  assert.equal(r.valid, false);
  assert.ok(r.errors.some((e) => e.includes("/result/approval")), r.errors.join("\n"));
});

test("content-factory: approved status requires owner quote and approval file", () => {
  const d = clone(valid("content-factory"));
  d.result.approval = { status: "approved" };
  assert.equal(check("content-factory", d).valid, false);
  d.result.approval = { status: "approved", approval_file: "content/x/approval.md", owner_quote: "Approved, post it" };
  assert.equal(check("content-factory", d).valid, true);
});

test("metrics: bare numbers and zero-for-missing are rejected", () => {
  for (const f of ["invalid-output-bare-number-metric.json", "invalid-output-zero-for-missing.json"]) {
    const r = check("analytics-readout", fixture("analytics-readout", f));
    assert.equal(r.valid, false, f);
    assert.ok(r.errors.some((e) => e.includes("/baseline/median")), `${f}: ${r.errors.join("\n")}`);
  }
});

test("metrics: available value without a source is rejected", () => {
  const d = clone(valid("analytics-readout"));
  d.result.baseline.median.views = { value: 1800, status: "available" };
  assert.equal(check("analytics-readout", d).valid, false);
});

test("labelled findings: observed without a source is rejected; interpretation without source is fine", () => {
  const d = clone(valid("agent-reach"));
  d.result.findings[0].finding = { text: "Customers complain about spills", label: "observed" };
  assert.equal(check("agent-reach", d).valid, false);
  d.result.findings[0].finding = { text: "Spills are probably the top pain", label: "ai_interpretation" };
  assert.equal(check("agent-reach", d).valid, true);
});

test("claims-guard: any non-supported claim forces verdict block", () => {
  const r = check("claims-guard", fixture("claims-guard", "invalid-output-unsupported-but-pass.json"));
  assert.equal(r.valid, false);
  const d = fixture("claims-guard", "invalid-output-unsupported-but-pass.json");
  d.result.verdict = "block";
  assert.equal(check("claims-guard", d).valid, true);
});

test("reel-scripter: benefits must cite at least one fact id", () => {
  const r = check("reel-scripter", fixture("reel-scripter", "invalid-output-uncited-claim.json"));
  assert.equal(r.valid, false);
  assert.ok(r.errors.some((e) => e.includes("/benefits/0/fact_ids")), r.errors.join("\n"));
});

test("fact ids must follow F-<CODE>-NNN", () => {
  const d = clone(valid("reel-scripter"));
  d.result.claims[0].fact_ids = ["mug-fact-3"];
  assert.equal(check("reel-scripter", d).valid, false);
});

test("video-qa: pass is impossible with a failed or unmeasured check", () => {
  assert.equal(check("video-qa", fixture("video-qa", "invalid-output-unmeasured-pass.json")).valid, false);
  const d = clone(valid("video-qa"));
  d.result.checks.push({ check: "aspect_ratio", result: "fail", value: "16:9", method: "probe" });
  assert.equal(check("video-qa", d).valid, false);
  d.result.verdict = "fail";
  assert.equal(check("video-qa", d).valid, true);
});

test("content-audit: a blocker issue forces verdict block", () => {
  assert.equal(check("content-audit", fixture("content-audit", "invalid-output-blocker-but-pass.json")).valid, false);
});

test("skill-evolution: approval requires the owner's quote", () => {
  assert.equal(check("skill-evolution", fixture("skill-evolution", "invalid-output-approved-without-owner.json")).valid, false);
  const d = fixture("skill-evolution", "invalid-output-approved-without-owner.json");
  d.result.owner_quote = "Yes, activate 0.2.0";
  assert.equal(check("skill-evolution", d).valid, true);
});

test("comment-responder: output can never be marked sent", () => {
  assert.equal(check("comment-responder", fixture("comment-responder", "invalid-output-marked-sent.json")).valid, false);
});

test("reel-builder: storyboards can never claim AI-generated footage", () => {
  const d = clone(valid("reel-builder"));
  d.result.ai_generated_footage = true;
  assert.equal(check("reel-builder", d).valid, false);
});

test("going-viral: the no-guarantee flag cannot be turned off", () => {
  const d = clone(valid("going-viral"));
  d.result.no_virality_guarantee = false;
  assert.equal(check("going-viral", d).valid, false);
});

test("meta envelope: output must name its own skill", () => {
  const r = check("humanizer", fixture("humanizer", "invalid-output-wrong-skill.json"));
  assert.equal(r.valid, false);
  assert.ok(r.errors.some((e) => e.includes("/meta/skill")), r.errors.join("\n"));
});
