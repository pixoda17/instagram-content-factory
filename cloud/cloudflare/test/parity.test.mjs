// The Cloudflare port against the working Windows publisher (its code is imported read-only, never changed).
// Real project files are only READ: the live ledger is copied into memory / a temp folder, never written.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, existsSync, mkdtempSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { PROJECT_ROOT } from "../../../tools/lib/schemas.mjs";
import * as W from "../../../tools/publish/ledger.mjs";
import { loadCampaign, currentSlot as wSlot } from "../../../tools/publish/campaign.mjs";
import { evaluate as wEvaluate, postCaption } from "../../../tools/publish/eligibility.mjs";
import { runSlot } from "../../../tools/publish/publisher.mjs";
import { createClient } from "../../../tools/publish/meta-client.mjs";
import { captionText } from "../../../tools/check-package.mjs";
import { startMockGraph } from "../../../tools/publish/mock-graph.mjs";
import * as C from "../src/ledger.js";
import { currentSlot as cSlot } from "../src/campaign.js";
import { buildCampaign, buildApproval } from "../tools/records.mjs";
import { durableObject, KEYS } from "./harness.mjs";
import { fixture, cloudWorld, AT_0900, AT_1330, AT_1930, AT_D2_0900 } from "./fixture.mjs";

const LIVE_CFG = "config/campaign-2026-11-27.json";
const REAL_LEDGER = join(PROJECT_ROOT, "content/campaign-2026-11-27/publish-ledger.jsonl");
const DAY1 = ["2026-12-01-no-decision-is-the-rival", "2026-12-01-three-questions-who-signs", "2026-12-01-know-the-company-not-the-person"];
const plain = (m) => [...m.values()].map((s) => JSON.stringify(s));

test("ledger compatibility: the real Windows ledger imports byte-for-byte and both sides verify each other", { skip: !existsSync(REAL_LEDGER) && "no real ledger" }, () => {
  const text = readFileSync(REAL_LEDGER, "utf8"); // read once; never written
  const wEntries = W.readLedger(REAL_LEDGER);
  assert.equal(W.verifyChain(wEntries).ok, true, "Windows: chain ok");
  const { instance } = durableObject({ SIGNING_KEYS: JSON.stringify(KEYS) });
  const imp = instance.importLedger(text);
  assert.equal(imp.imported, wEntries.length); assert.equal(imp.head, wEntries.at(-1).hash);
  assert.equal(instance.exportLedger(), text.replace(/\r\n/g, "\n"), "export is byte-identical");
  const cEntries = instance.entries();
  assert.deepEqual(C.verifyChain(cEntries), W.verifyChain(wEntries));
  assert.deepEqual(plain(C.stateByKey(cEntries)), plain(W.stateByKey(wEntries)), "same derived state for every Reel");
  for (const d of ["2026-11-27", "2026-11-28", "2026-11-29"]) assert.equal(C.countedOnDate(cEntries, d, 330), W.countedOnDate(wEntries, d, 330), d);
  // Cross-writing: an entry appended by the cloud verifies with the Windows code, and the other way round.
  const dir = mkdtempSync(join(tmpdir(), "ledger-parity-")), copy = join(dir, "ledger.jsonl");
  copyFileSync(REAL_LEDGER, copy);
  const e = instance.append({ key: "k".repeat(24), run: "parity-test", event: "owner_reset", data: { reason: "parity test" } }, "2026-11-28T12:00:00.000Z");
  writeFileSync(copy, `${readFileSync(copy, "utf8")}${JSON.stringify(e)}\n`);
  assert.equal(W.verifyChain(W.readLedger(copy)).ok, true, "Windows verifies a cloud-written entry");
  W.appendEvent(copy, { key: "k".repeat(24), run: "parity-test", event: "owner_reset", data: { reason: "windows side" } }, new Date("2026-11-28T12:01:00Z"));
  assert.equal(C.verifyChain(C.parseLines(readFileSync(copy, "utf8"))).ok, true, "cloud verifies a Windows-written entry");
  // Idempotency keys are identical.
  assert.equal(C.idempotencyKey("campaign-2026-11-27", "r", "a".repeat(64)), W.idempotencyKey("campaign-2026-11-27", "r", "a".repeat(64)));
  assert.equal(readFileSync(REAL_LEDGER, "utf8"), text, "the real ledger was not modified");
});

test("tampered or reordered ledgers are refused on import, with the Windows messages", () => {
  const f = fixture(); const ledger = join(f.root, "l.jsonl");
  for (let i = 0; i < 3; i++) W.appendEvent(ledger, { key: "k", run: "r1", event: "attempt_started" }, new Date(Date.UTC(2026, 11, 1, 3, i)));
  const lines = readFileSync(ledger, "utf8").trim().split("\n");
  const edited = [lines[0], lines[1].replace("attempt_started", "published"), lines[2]].join("\n");
  const swapped = [lines[1], lines[0], lines[2]].join("\n");
  for (const bad of [edited, swapped]) {
    const { instance } = durableObject({});
    assert.throws(() => instance.importLedger(bad), new RegExp(W.verifyChain(W.readLedger(writeTmp(bad))).problem.replace(/[()]/g, ".")));
  }
});
test("fast chain check gives exactly the Windows verdict on valid, edited, reordered, gapped and re-serialised ledgers", () => {
  const base = existsSync(REAL_LEDGER) ? readFileSync(REAL_LEDGER, "utf8").trim().split(/\r?\n/) : [];
  const f = fixture(); const p = join(f.root, "l.jsonl");
  for (let i = 0; i < 6; i++) W.appendEvent(p, { key: `k${i % 2}`, run: "r1", event: ["attempt_started", "published"][i % 2], data: { n: i, text: "→ ünïcode “quotes”" } }, new Date(Date.UTC(2026, 11, 1, 3, i)));
  const own = readFileSync(p, "utf8").trim().split("\n");
  const reorder = (l) => { const e = JSON.parse(l); const { hash, ...b } = e; return JSON.stringify({ hash, ...b }); }; // same content, hash first
  const variants = [];
  for (const lines of [own, base].filter((x) => x.length > 2)) {
    variants.push(lines, lines.slice(0, -1), [lines[1], lines[0], ...lines.slice(2)], [lines[0], ...lines.slice(2)],
      lines.map((l, i) => (i === 1 ? l.replace(/"run":"[^"]+"/, '"run":"tampered"') : l)), lines.map((l, i) => (i === 2 ? reorder(l) : l)),
      lines.map((l, i) => (i === 1 ? l.replace(/"seq":2/, '"seq":7') : l)));
  }
  for (const v of variants) assert.deepEqual(C.verifyLines(v), W.verifyChain(v.map((l) => JSON.parse(l))), v.slice(0, 2).join("\n").slice(0, 120));
});

const writeTmp = (s) => { const p = join(mkdtempSync(join(tmpdir(), "t-")), "l.jsonl"); writeFileSync(p, `${s}\n`); return p; };

test("slot windows: identical decisions to Windows for every 5 minutes of a whole campaign day", () => {
  const cfg = loadCampaign(LIVE_CFG);
  const camp = buildCampaign(cfg);
  for (let m = 0; m < 2 * 24 * 60; m += 5) {
    const t = new Date(Date.parse("2026-11-28T18:30:00Z") + m * 60000);
    assert.equal(cSlot(camp, t), wSlot(cfg, t), t.toISOString());
  }
  assert.deepEqual(camp.slots, cfg.slots); assert.equal(camp.slot_window_minutes, cfg.slot_window_minutes);
  assert.equal(camp.max_per_day, cfg.max_per_day); assert.equal(camp.max_attempts_per_reel, cfg.max_attempts_per_reel);
  assert.equal(camp.dry_run, true, "bundles are created as dry runs"); assert.equal(camp.publisher_host, "windows");
});

test("real Day 1 packages: the signed record carries exactly what Windows would post (caption, cover frame, video)", { timeout: 120000 }, () => {
  const cfg = loadCampaign(LIVE_CFG);
  for (const run of DAY1) {
    const pkg = join(PROJECT_ROOT, "content", run);
    const rec = buildApproval(cfg, run);
    const w = wEvaluate({ run, date: rec.calendar.date, letter: rec.calendar.letter }, cfg, { ledgerStates: new Map() });
    assert.equal(rec.caption.text, postCaption(pkg, cfg, rec.approval.caption_variant).text, `${run}: caption`);
    assert.equal(rec.cover.thumb_offset_ms, w.thumb_offset_ms, `${run}: cover frame`);
    assert.equal(rec.video.sha256, w.video_sha256, `${run}: video fingerprint`);
    const md = readFileSync(join(pkg, "approval.md"), "utf8");
    assert.ok(md.includes(rec.video.sha256) && md.includes(rec.cover.sha256), `${run}: matches the owner's approval.md hashes`);
    assert.ok(md.includes(`sha256 caption ${rec.caption.variant}: ${rec.caption.approved_sha256}`), `${run}: approved caption hash = approval.md`);
    assert.ok(rec.caption.text.startsWith(captionText(JSON.parse(readFileSync(join(pkg, "10-caption.json"), "utf8")), rec.caption.variant)), `${run}: posted text starts with the approved caption`);
    assert.equal(rec.checks.commercial_voice.ok, true);
  }
});

// ---- Same scenario through both publishers ----------------------------------------------------------------------
async function windowsRun(f, times, scenario) {
  const mock = await startMockGraph({ scenario });
  try {
    const client = createClient({ token: mock.token, igUserId: mock.igUserId, graphHost: mock.base, uploadHost: mock.base, version: f.cfg.api.version, timeoutMs: f.cfg.api.timeout_ms });
    const out = [];
    for (const t of times) {
      const r = await runSlot({ cfg: f.cfg, factoryCfg: { publishing: { mode: "scheduled", live_enabled: true } }, root: f.root, client, now: new Date(t), evalOpts: { checkPackage: f.checkPackage } });
      out.push(`${r.action}${r.run ? `:${r.run}` : ""}`);
    }
    return { out, events: W.readLedger(join(f.root, f.cfg.files.ledger)).map((e) => e.event).filter((e) => e !== "uploaded"), publishes: mock.state.calls.filter((c) => c.path.endsWith("/media_publish")).length };
  } finally { await mock.close(); }
}
async function cloudRun(f, times, scenario) {
  const w = await cloudWorld(f, { scenario });
  const out = [];
  for (const t of times) { const r = await w.run({ at: t }); out.push(`${r.action}${r.run ? `:${r.run}` : ""}`); }
  return { out, events: (await w.d.stub.entries()).map((e) => e.event), publishes: w.meta.calls.filter((c) => c.path.endsWith("/media_publish")).length };
}

for (const [name, times, wScenario, cScenario, opts] of [
  ["three slots then the next day", [AT_0900, AT_0900, AT_1330, AT_1930, AT_D2_0900], {}, {}, {}],
  ["missed slots: one Reel, no burst", [AT_1930, AT_1930, AT_1930], {}, {}, {}],
  ["container error: owner, no retry", [AT_0900, AT_1330], { containerError: true }, { containerError: true }, {}],
  ["lost publish response: confirmed once", [AT_0900, AT_0900], { publishTimeoutOnce: true }, { publishLostOnce: true }, {}],
  ["only some Reels approved", [AT_0900, AT_1330, AT_1930], {}, {}, { approved: ["r2", "r3"] }],
  ["voice not cleared", [AT_0900, AT_1330], {}, {}, { badVoice: ["r1"] }],
]) {
  test(`same decisions as Windows: ${name}`, { timeout: 60000 }, async () => {
    const win = await windowsRun(fixture(opts), times, wScenario);
    const cf = await cloudRun(fixture(opts), times, cScenario);
    assert.deepEqual(cf.out, win.out, "actions and Reels per run");
    assert.deepEqual(cf.events, win.events, "ledger event sequence (Windows 'uploaded' excluded: Meta fetches the video)");
    assert.equal(cf.publishes, win.publishes, "media_publish calls");
  });
}
