// Brand kit integrity: official logo files unchanged, colours documented with sources, brand template wired to the
// kit, logo used only by uniform scaling. (The full render brand check runs in tools/brand-check.mjs.)
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { PROJECT_ROOT, readJson } from "../tools/lib/schemas.mjs";
import { loadTemplate } from "../tools/lib/template.mjs";
import { pngSize } from "../tools/lib/animations.mjs";
import { countColour } from "../tools/brand-check.mjs";

const kit = readJson(join(PROJECT_ROOT, "products/creamstack/brand/brand-kit.json"));
const sha = (p) => createHash("sha256").update(readFileSync(join(PROJECT_ROOT, p))).digest("hex");

test("official logo and symbol are unchanged and match their documented sizes", () => {
  for (const k of ["logo", "symbol"]) {
    assert.equal(sha(kit[k].file), kit[k].sha256, k);
    assert.deepEqual(pngSize(join(PROJECT_ROOT, kit[k].file)), kit[k].size, k);
  }
});

test("brand colours are the exact logo colours; derived colours are labelled", () => {
  assert.equal(kit.colours.blue.hex, "#74B7FF");
  assert.equal(kit.colours.pink.hex, "#FF9AA3");
  assert.equal(kit.colours.yellow.hex, "#FFD971");
  for (const k of ["blue", "pink", "yellow"]) assert.match(kit.colours[k].source, /logo pixels/);
  assert.match(kit.colours.blue_text.source, /DERIVED/);
  assert.ok(kit.contrast_checks.blue_text_on_white >= 4.5 && kit.contrast_checks.ink_on_brand_blue >= 4.5);
});

test("creamstack template uses the kit, the official logo and the logo colours", () => {
  const t = loadTemplate("creamstack");
  assert.equal(t.brand_specific, true);
  assert.equal(t.brand_kit_source, "products/creamstack/brand/brand-kit.json");
  assert.equal(t.end_card.logo, kit.logo.file);
  assert.equal(t.end_card.symbol, kit.symbol.file);
  assert.deepEqual(t.animation.accents.map((c) => c.toUpperCase()), ["0X74B7FF", "0XFF9AA3", "0XFFD971"]);
});

test("colour counter finds exact colours only within tolerance", () => {
  const W = 1080, H = 1920, buf = Buffer.alloc(W * H * 3, 255);
  for (let i = 0; i < 500; i++) buf.set([0x74, 0xb7, 0xff], i * 3);
  assert.equal(countColour(buf, [0x74, 0xb7, 0xff]), 500);
  assert.equal(countColour(buf, [0xff, 0x9a, 0xa3]), 0);
});

test("brand fonts: locked hashes and licences; Satoshi never committed; template roles set", () => {
  const lock = readJson(join(PROJECT_ROOT, "tools/fonts.lock.json"));
  assert.match(lock["dm-sans"].licence, /SIL Open Font License 1\.1/);
  assert.match(lock.satoshi.licence, /ITF Free Font License/);
  const t = loadTemplate("creamstack");
  assert.match(t.fonts.headline, /DMSans-Bold\.ttf$/);
  assert.match(t.fonts.supporting, /Satoshi-Bold\.otf$/);
  for (const [fam, base] of [["dm-sans", ".tools/fonts/dm-sans/"], ["satoshi", ".tools/fonts/satoshi/Satoshi_Complete/Fonts/OTF/"]]) {
    for (const [f, h] of Object.entries(lock[fam].files)) {
      if (!/\.(ttf|otf)$/.test(f)) continue;
      const p = join(PROJECT_ROOT, base + f);
      if (existsSync(p)) assert.equal(sha(base + f), h, f); // fonts live in git-ignored .tools/; checked when present
    }
  }
  const tracked = spawnSync("git", ["ls-files", ".tools", "*.otf", "*.ttf"], { cwd: PROJECT_ROOT, encoding: "utf8" });
  assert.equal(tracked.stdout.trim(), "", "no font files may be committed (Satoshi licence forbids redistribution)");
});
