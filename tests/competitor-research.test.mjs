// Competitor research data integrity: every record has a public source and a date, engagement is either an observed
// number or null (never invented), no personal contact data is stored, labels use the agreed taxonomy, and the
// summary matches the records.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PROJECT_ROOT } from "../tools/lib/schemas.mjs";

const dir = join(PROJECT_ROOT, "research", "competitors");
const files = readdirSync(dir).filter((f) => /^\d{4}-\d\d-\d\d-instagram-sample\.json$/.test(f));
const STORY = ["educational", "business", "problem_solution", "case_study", "personal", "tutorial", "promotional", "motivational", "myth_fact"];

test("competitor datasets exist", () => assert.ok(files.length >= 1));

for (const f of files) {
  const raw = readFileSync(join(dir, f), "utf8");
  const d = JSON.parse(raw);
  test(`${f}: no personal contact data (emails, phone numbers) is stored`, () => {
    assert.doesNotMatch(raw, /[\w.+-]+@[\w-]+\.[\w.]+/, "email address found");
    assert.doesNotMatch(raw, /\+?\d[\d\s-]{9,}\d/, "phone-like number found");
  });
  test(`${f}: every account and Reel has a public source and a date`, () => {
    for (const a of d.accounts) {
      assert.equal(a.url, `https://www.instagram.com/${a.handle}/`);
      assert.match(a.observed_at, /^\d{4}-\d\d-\d\d$/);
      assert.ok(a.source);
    }
    const handles = new Set(d.accounts.map((a) => a.handle));
    for (const r of d.reels) {
      assert.ok(handles.has(r.account), `${r.code}: unknown account`);
      assert.equal(r.url, `https://www.instagram.com/${r.account}/reel/${r.code}/`);
      assert.match(r.engagement_observed_at, /^\d{4}-\d\d-\d\d$/);
      assert.equal(r.engagement_label, "observed");
    }
  });
  test(`${f}: metrics are observed numbers or null (unavailable), never guessed`, () => {
    for (const r of d.reels) for (const k of ["likes", "comments", "duration_s"]) {
      assert.ok(r[k] === null || (typeof r[k] === "number" && r[k] >= 0), `${r.code}.${k}`);
    }
    for (const r of d.reels) if (r.visual_sample === "not sampled") { assert.equal(r.duration_s, null, `${r.code}: duration without sampling`); }
  });
  test(`${f}: storytelling labels use the taxonomy; summary matches records`, () => {
    for (const r of d.reels) for (const s of r.storytelling) assert.ok(STORY.includes(s), `${r.code}: ${s}`);
    const durs = d.reels.map((r) => r.duration_s).filter((x) => x !== null).sort((a, b) => a - b);
    assert.equal(d.summary.reels_accessible, d.reels.length);
    assert.equal(d.summary.duration_measured_n, durs.length);
    assert.equal(d.summary.duration_median_s, durs[Math.floor(durs.length / 2)]);
    assert.equal(d.summary.reels_visually_sampled, d.reels.filter((r) => r.visual_sample !== "not sampled").length);
  });
}
