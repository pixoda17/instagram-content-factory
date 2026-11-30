// Editorial motion system: text rules, sizes, template, SFX planning, and (when a local Edge/Chrome exists) the
// engine itself — every component renders, fonts really load, frames are deterministic, transitions never blank.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { PROJECT_ROOT, readJson } from "../tools/lib/schemas.mjs";
import { requireBin, run } from "../tools/lib/ffmpeg.mjs";
import { specTexts, validateSpecText, validateSpecSizes, loadMotionTemplate } from "../tools/motion/render-motion.mjs";
import { thinEvents, SFX_MAP } from "../tools/motion/sfx-mix.mjs";
import { findBrowser, launch } from "../tools/motion/browser.mjs";
import { makeTemp } from "./helpers.mjs";

const corpus = ["the warmest leads on linkedin aren't in search they're in the comments", "paste the post link into creamstack to see who engaged with role and company"];
const scene = (components, header) => ({ scenes: [{ n: 1, start: 0, end: 2, header, components }] });

test("engine source parses", () => {
  assert.doesNotThrow(() => new Function(readFileSync(join(PROJECT_ROOT, "tools/motion/engine.js"), "utf8")));
});

test("spec text: approved script words, generic UI words and counters pass; invented text fails (nested too)", () => {
  const ok = scene([{ type: "tag", text: "post link" }, { type: "card", title: "Creamstack", children: [{ type: "tag", text: "Role" }, { type: "label", text: "Illustrative" }] }],
    { left: "// warmest leads", right: { text: "COMMENTS", values: [{ t: 0, v: "0" }, { t: 1, v: "3" }] } });
  assert.deepEqual(validateSpecText(ok, corpus), []);
  const bad = scene([{ type: "card", children: [{ type: "stamp", text: "10x more replies" }] }], { left: "// growth hacks" });
  const p = validateSpecText(bad, corpus);
  assert.equal(p.length, 2);
  assert.match(p.join(" "), /10x more replies/);
  assert.equal(specTexts(ok).length, 8);
});

test("no tiny decorative text: sizes below the template minimum fail", () => {
  assert.deepEqual(validateSpecSizes(scene([{ type: "tag", text: "Role", size: 30 }]), 28), []);
  assert.equal(validateSpecSizes(scene([{ type: "card", children: [{ type: "label", text: "Illustrative", size: 18 }] }]), 28).length, 1);
});

test("motion template: brand colours exact, accent text readable on paper, fonts locked", () => {
  const t = loadMotionTemplate("creamstack-editorial");
  const kit = readJson(join(PROJECT_ROOT, t.brand_kit_source));
  assert.deepEqual(t.theme.brand, [kit.colours.blue.hex, kit.colours.pink.hex, kit.colours.yellow.hex]);
  const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  assert.ok(ratio(t.theme.accentText, t.theme.paper) >= 4.5, "emphasis text contrast");
  assert.ok(ratio(t.theme.ink, t.theme.paper) >= 12, "ink contrast");
  assert.ok(t.min_text_px >= 28);
  const lock = readJson(join(PROJECT_ROOT, "tools/fonts.lock.json"));
  const locked = Object.values(lock).filter((v) => v?.files).flatMap((v) => Object.entries(v.files));
  for (const f of Object.values(t.fonts)) {
    const e = locked.find(([n]) => f.endsWith(n));
    assert.ok(e, `${f} in fonts.lock.json`);
    const abs = join(PROJECT_ROOT, f);
    if (existsSync(abs)) assert.equal(createHash("sha256").update(readFileSync(abs)).digest("hex"), e[1], f);
  }
});

test("sfx planning: known kinds only, same-kind hits thinned, pops capped per second", () => {
  const ev = [{ t: 0, kind: "pop" }, { t: 0.05, kind: "pop" }, { t: 0.2, kind: "pop" }, { t: 0.3, kind: "pop" }, { t: 0.4, kind: "pop" }, { t: 0.5, kind: "pop" }, { t: 0.5, kind: "slam" }, { t: 0.6, kind: "nonsense" }];
  const out = thinEvents(ev);
  assert.equal(out.filter((e) => e.kind === "pop").length, 4);
  assert.ok(out.every((e) => SFX_MAP[e.kind]));
  assert.ok(out.some((e) => e.kind === "slam"));
});

// ---------------------------------------------------------------------------------------------- live engine tests
const browser = findBrowser();
test("engine renders every component, loads the real fonts, is deterministic and never blanks on transitions", { skip: !browser && "no local Edge/Chrome", timeout: 120000 }, async () => {
  const t = loadMotionTemplate("creamstack-editorial");
  const fonts = {}, fam = {};
  for (const [role, f] of Object.entries(t.fonts)) { if (!existsSync(join(PROJECT_ROOT, f))) return; fonts[`icf-${role}`] = readFileSync(join(PROJECT_ROOT, f)).toString("base64"); fam[role] = `icf-${role}`; }
  const images = { logo: readFileSync(join(PROJECT_ROOT, t.logo.logo)).toString("base64") };
  const all = [
    { type: "logo", x: 90, y: 140, w: 300, t0: 0 }, { type: "search", x: 100, y: 600, w: 800, text: "warmest leads", t0: 0.05, swing: 4 },
    { type: "card", x: 100, y: 800, w: 800, h: 300, t0: 0.1, header: "ink", dots: true, title: "Creamstack", titleColour: "#FFFFFF", lines: [{ x: 40, y: 120, w: 300 }],
      children: [{ type: "progress", x: 40, y: 200, w: 500, t0: 0.2, fill: 0.3, done: true }, { type: "character", x: 700, y: 220, r: 40, t0: 0.1, body: false }] },
    { type: "character", x: 200, y: 1300, r: 50, t0: 0.1, react: [{ t: 0.5, type: "hop" }] }, { type: "character", stranger: true, x: 400, y: 1300, r: 50, t0: 0.1 },
    { type: "bubble", x: 500, y: 1200, w: 400, t0: 0.15, icon: "heart" }, { type: "connector", from: [200, 1250], to: [600, 1300], t0: 0.1 },
    { type: "tag", text: "Role", x: 100, y: 1500, size: 30, t0: 0.2, hang: 1400, swing: 8 }, { type: "stamp", text: "strangers", x: 540, y: 1000, t0: 0.3 },
    { type: "bigText", text: "3", x: 540, y: 500, size: 200, t0: 0.1 }, { type: "button", text: "Save", x: 540, y: 1600, t0: 0.2, pressAt: 0.6 },
    { type: "cursor", t0: 0, path: [[0, 100, 100], [0.5, 500, 500]], clicks: [0.5] }, { type: "strike", x1: 100, y1: 100, x2: 500, y2: 500, t0: 0.4 },
    { type: "label", text: "Illustrative", x: 90, y: 1700, size: 28, t0: 0 }, { type: "icon", name: "bulb", x: 900, y: 300, t0: 0.1 },
    { type: "group", x: 0, y: 0, t0: 0, children: [{ type: "icon", name: "check", x: 950, y: 400, t0: 0.1 }] },
    // v2 components (map Reel): map, pins with pulse, rings with radius keyframes, dot field, shapes, isometric building with fold, new icons, fixed layer
    { type: "map", x: 70, y: 520, w: 900, h: 700, t0: -0.5, draw: 0.8, seed: 5 }, { type: "pin", x: 300, y: 800, t0: 0.1, pulseAt: 0.4 },
    { type: "ring", x: 540, y: 1000, rk: [[0, 300], [0.5, 150]], dashed: true, fill: "blue", t0: 0 }, { type: "dots", x: 540, y: 1000, r: 280, rk: [[0, 280], [0.6, 120]], n: 60, t0: 0 },
    { type: "shape", kind: "ellipse", w: 120, h: 120, x: 200, y: 400, t0: 0.1 }, { type: "shape", kind: "rect", w: 200, h: 60, x: 600, y: 400, t0: 0.1 },
    { type: "iso", x: 700, y: 700, w: 110, d: 85, h: 220, t0: 0, foldAt: 0.8 }, { type: "logo", x: 600, y: 120, w: 300, t0: 0, fixed: true },
    ...["building", "person", "people", "target", "cluster", "flag"].map((name, i) => ({ type: "icon", name, x: 100 + i * 120, y: 1800, size: 60, t0: 0 })),
    // campaign 2026-12 icons and shapes
    ...["shield", "coin", "warning", "pen", "clock", "calendar", "network", "composer", "funnel", "ladder", "table", "gate"].map((name, i) => ({ type: "icon", name, x: 80 + (i % 6) * 160, y: 1560 + Math.floor(i / 6) * 120, size: 60, t0: 0 })),
  ];
  const spec = {
    width: 1080, height: 1920, fps: 30, duration: 3.5, theme: { ...t.theme, fonts: fam }, layout: t.layout, paper: t.paper,
    captions: { ...t.captions, words: [{ text: "The", start: 0.1, end: 0.2 }, { text: "warmest", start: 0.2, end: 0.6 }, { text: "leads.", start: 0.6, end: 0.9 }, { text: "Search", start: 1.1, end: 1.4 }], emphasis: ["warmest"], mute: [{ text: "search", nth: 1 }] },
    scenes: [{ n: 1, start: 0, end: 1, components: all, stage: { pivot: [540, 900], keys: [[0, 1, 0, 0], [1, 1.1, 20, -30]] }, header: { left: "// test", right: { text: "N", values: [{ t: 0, v: "0" }, { t: 0.5, v: "1" }] } }, transitionOut: { type: "blinds", dur: 0.5 } },
      { n: 2, start: 1, end: 2, components: [{ type: "character", x: 540, y: 1000, r: 60, t0: 0 }], transitionOut: { type: "lens", dur: 0.5, x: 400, y: 900 } },
      { n: 3, start: 2, end: 3, components: [{ type: "character", x: 300, y: 900, r: 60, t0: 0 }], transitionOut: { type: "fade", dur: 0.5 } },
      { n: 4, start: 3, end: 3.5, components: [] }],
  };
  const b = await launch({ profileDir: join(makeTemp("motion"), "profile") });
  try {
    await b.evaluate(readFileSync(join(PROJECT_ROOT, "tools/motion/engine.js"), "utf8"));
    const init = await b.evaluate(`MOTION.init(${JSON.stringify(spec)}, ${JSON.stringify(fonts)}, ${JSON.stringify(images)})`);
    for (const [f, st] of Object.entries(init.fonts)) { assert.equal(st.status, "loaded", f); assert.equal(st.check, true, f); }
    for (const [f, pr] of Object.entries(init.proof)) assert.ok(pr.differs, `${f} renders differently from a fallback font`);
    assert.equal(init.frames, 105);
    for (const k of ["slam", "whoosh", "pop", "click", "reveal"]) assert.ok(init.events.some((e) => e.kind === k), `event ${k}`);
    const f20a = await b.evaluate("MOTION.frame(20)"), f20b = await b.evaluate("MOTION.frame(20)");
    assert.equal(f20a, f20b, "deterministic frames");
    const png = Buffer.from(f20a, "base64");
    assert.equal(png.readUInt32BE(16), 1080); assert.equal(png.readUInt32BE(20), 1920);
    // The darkest moment of the blinds transition must not be a blank frame.
    const dir = makeTemp("motionframe"); mkdirSync(dir, { recursive: true });
    const ff = requireBin("ffmpeg");
    for (const i of [0, 30, 31, 60, 90]) { // first frame, blinds peak, lens and fade midpoints
      const f = join(dir, `f${i}.png`); writeFileSync(f, Buffer.from(await b.evaluate(`MOTION.frame(${i})`), "base64"));
      const raw = run(ff, ["-v", "error", "-i", f, "-f", "rawvideo", "-pix_fmt", "gray", "-"], { encoding: "buffer" }).stdout;
      let dark = 0; for (let k = 0; k < raw.length; k += 7) if (raw[k] < 40) dark++;
      assert.ok(dark / (raw.length / 7) < 0.95, `frame ${i} is ${(100 * dark / (raw.length / 7)).toFixed(0)}% ink`);
    }
    const usage = await b.evaluate("MOTION.usage()");
    assert.ok(usage.logos.length >= 1, "logo use recorded");
  } finally { await b.close(); }
});

test("final render is refused for sandbox voices, partial frames or missing audio (before any rendering)", async () => {
  const { renderMotion } = await import("../tools/motion/render-motion.mjs");
  const spec = join(PROJECT_ROOT, "content/2026-11-24-five-ways-b2b-prospects/motion/reel.json");
  if (!existsSync(spec)) return;
  const out = makeTemp("final-refuse");
  await assert.rejects(renderMotion(spec, { outDir: out, final: true, frames: "0:10" }), /final render refused[\s\S]*sandbox[\s\S]*mixed audio[\s\S]*every frame/);
  assert.equal(existsSync(join(out, "reel.mp4")), false);
  // A silent preview spec (no captions) can never be rendered as final.
  const silent = join(out, "silent.json");
  writeFileSync(silent, JSON.stringify({ ...JSON.parse(readFileSync(spec, "utf8")), subtitles: null }));
  await assert.rejects(renderMotion(silent, { outDir: out, final: true }), /final render refused[\s\S]*voice-aligned subtitles/);
  assert.equal(existsSync(join(out, "reel.mp4")), false);
});
