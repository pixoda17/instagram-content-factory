// Remotion studio module: brand tokens match the template/kit; every library component renders a non-blank,
// deterministic frame at 1080x1920 with the real brand fonts loaded. Skipped when studio/node_modules is absent.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PROJECT_ROOT, readJson } from "../tools/lib/schemas.mjs";
import { requireBin, run } from "../tools/lib/ffmpeg.mjs";
import { makeTemp } from "./helpers.mjs";

const STUDIO = join(PROJECT_ROOT, "studio");
const installed = existsSync(join(STUDIO, "node_modules", "remotion"));

test("studio brand tokens equal the motion template and the logo colours", () => {
  const src = readFileSync(join(STUDIO, "src/lib/brand.ts"), "utf8");
  const tok = (k) => (src.match(new RegExp(`${k}: "(#[0-9A-F]{6})"`)) ?? [])[1];
  const tpl = readJson(join(PROJECT_ROOT, "templates/motion/creamstack-editorial.json")).theme;
  const kit = readJson(join(PROJECT_ROOT, "products/creamstack/brand/brand-kit.json")).colours;
  assert.equal(tok("paper"), tpl.paper); assert.equal(tok("ink"), tpl.ink);
  assert.equal(tok("blue"), kit.blue.hex); assert.equal(tok("pink"), kit.pink.hex); assert.equal(tok("yellow"), kit.yellow.hex);
  assert.equal(tok("accentText"), "#0062CC");
});

test("studio dependencies are pinned and install scripts stay disabled", () => {
  const pkg = readJson(join(STUDIO, "package.json"));
  for (const [n, v] of Object.entries(pkg.dependencies)) assert.match(v, /^\d+\.\d+\.\d+$/, `${n} not pinned`);
  assert.match(readFileSync(join(STUDIO, ".npmrc"), "utf8"), /ignore-scripts=true/);
  assert.ok(existsSync(join(STUDIO, "LICENSE-DECISION.md")));
});

test("every library component renders non-blank, deterministic frames with brand fonts", { skip: !installed && "studio not installed", timeout: 600000 }, async () => {
  const { render } = await import("../studio/scripts/render.mjs");
  const { LIBRARY_NAMES } = { LIBRARY_NAMES: ["floating-cards-3d","crm-card","lead-profile-card","dashboard-3d","bar-chart","card-stack","card-flip","kinetic-headline","data-bars-3d","workflow","transitions","notifications","product-scene-3d","cta"] };
  const dir = makeTemp("studio");
  const stills = LIBRARY_NAMES.map((n, i) => ({ frame: i * 90 + 75, out: join(dir, `${n}.png`) }));
  const { report } = await render({ composition: "Library", stills, determinism: 3 * 90 + 75 });
  assert.equal(report.width, 1080); assert.equal(report.height, 1920); assert.equal(report.fps, 30);
  assert.equal(report.determinism.identical, true, "3D frame differs between renders");
  for (const [fam, p] of Object.entries(report.font_proof)) { assert.equal(p.status, "loaded", fam); assert.ok(p.differs, fam); }
  const ff = requireBin("ffmpeg");
  for (const s of report.stills) { // non-blank: luma spread across the frame
    const raw = run(ff, ["-v", "error", "-i", s.file, "-vf", "scale=108:192", "-f", "rawvideo", "-pix_fmt", "gray", "-"], { encoding: "buffer" }).stdout;
    let mn = 255, mx = 0; for (const v of raw) { if (v < mn) mn = v; if (v > mx) mx = v; }
    assert.ok(mx - mn > 80, `${s.file}: looks blank (luma range ${mx - mn})`);
  }
});
