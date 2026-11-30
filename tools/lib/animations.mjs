// Animation-first scenes rendered with FFmpeg only (no recordings needed).
// Types: kinetic_text, ui_mockup, dashboard_cards, workflow, counter, brand_reveal, cta.
// Rules: every visible text comes from the approved script/overlays or a verified product fact (validateAnimation);
// conceptual UI (mockups, cards, diagrams) always carries an "Illustrative" label; counters need a verified fact.
import { writeFileSync, existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { runOrThrow } from "./ffmpeg.mjs";
import { PROJECT_ROOT } from "./schemas.mjs";
import { editorialScene } from "./editorial.mjs";

/** Width/height from a PNG header. */
export function pngSize(file) {
  const b = readFileSync(file);
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

export const ANIMATION_TYPES = ["kinetic_text", "ui_mockup", "dashboard_cards", "workflow", "counter", "brand_reveal", "cta"];
export const ILLUSTRATIVE_TYPES = ["ui_mockup", "dashboard_cards", "workflow"];
const W = 1080, H = 1920, FPS = 30;
const GENERIC_UI = ["name", "role", "company", "designation", "email", "phone", "website", "linkedin", "creamstack", "step"];

const normText = (s) => String(s).toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{M}\p{N}%₹+]+/gu, " ").trim();

/** All text an animation is allowed to show: approved script/overlays + verified fact statements. */
export function approvedCorpus(storyboard, facts) {
  const parts = [];
  for (const s of storyboard.result.scenes) parts.push(s.voiceover ?? "", s.text_overlay?.text ?? "");
  for (const f of facts.values()) if (f.status === "verified") parts.push(f.statement);
  return parts.map(normText).filter(Boolean);
}

/** Text items shown by an animation spec. */
export function animationTexts(a) {
  return [a.title, a.text, a.button, ...(a.lines ?? []), ...(a.items ?? []), ...(a.columns ?? []), a.caption].filter((x) => typeof x === "string" && x.trim());
}

/**
 * Validate one scene's animation spec. Returns problems (strings). Text must appear in the approved corpus
 * (case/punctuation-insensitive), except generic UI column words; counters need a verified fact containing the value.
 */
export function validateAnimation(a, { corpus, facts }) {
  const problems = [];
  if (!ANIMATION_TYPES.includes(a.type)) return [`unknown animation type "${a.type}"`];
  for (const t of animationTexts(a)) {
    const n = normText(t);
    if (!n) continue;
    const ok = corpus.some((c) => c.includes(n)) || n.split(" ").every((w) => GENERIC_UI.includes(w));
    if (!ok) problems.push(`animation text "${t}" is not in the approved script, overlays or verified facts`);
  }
  if (a.type === "counter") {
    const f = facts.get(a.fact_id);
    if (!f) problems.push(`counter needs a fact_id from memory/products (got ${a.fact_id ?? "none"})`);
    else if (f.status !== "verified") problems.push(`counter fact ${a.fact_id} is "${f.status}"; only verified facts may be animated as numbers`);
    else if (!String(f.statement).replace(/,/g, "").includes(String(a.value))) problems.push(`counter value ${a.value} does not appear in fact ${a.fact_id} ("${f.statement}")`);
  }
  if (a.type === "cta" && !a.text && !(a.lines ?? []).length) problems.push("cta needs text (use the storyboard call to action)");
  if (a.type === "dashboard_cards" && !(a.items ?? []).length) problems.push("dashboard_cards needs items");
  if (a.type === "workflow" && (a.items ?? []).length < 2) problems.push("workflow needs at least 2 items");
  return problems;
}

// ------------------------------------------------------------------------------------------------- drawing helpers
const ease = (t0, d) => `min(1,max(0,(t-${t0})/${d}))`;
const smooth = (t0, d) => `(${ease(t0, d)}*${ease(t0, d)}*(3-2*${ease(t0, d)}))`;

function roundedAlpha(w, h, r, opacity = 1) {
  const a = Math.round(255 * opacity);
  return `if(gt(abs(X-${w}/2),${w}/2-${r})*gt(abs(Y-${h}/2),${h}/2-${r}),if(lte(hypot(abs(X-${w}/2)-(${w}/2-${r}),abs(Y-${h}/2)-(${h}/2-${r})),${r}),${a},0),${a})`;
}

/** Render a rounded card PNG (fill, optional bars, texts) once; returns its file name in the work dir. */
function cardPng(ffmpeg, work, name, { w, h, r = 28, fill, opacity = 1, bars = [], texts = [], font = "font.ttf" }) {
  const file = `${name}.png`;
  const vf = [`format=rgba`, `geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='${roundedAlpha(w, h, r, opacity)}'`];
  for (const b of bars) vf.push(`drawbox=x=${b.x}:y=${b.y}:w=${b.w}:h=${b.h}:color=${b.colour}:t=fill`);
  texts.forEach((t, i) => {
    writeFileSync(join(work, `${name}_t${i}.txt`), t.text);
    vf.push(`drawtext=fontfile=${t.font ?? font}:textfile=${name}_t${i}.txt:fontsize=${t.size}:fontcolor=${t.colour}:x=${t.x ?? "(w-text_w)/2"}:y=${t.y ?? "(h-text_h)/2"}${t.center ? ":text_align=C" : ""}`);
  });
  runOrThrow(ffmpeg, ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=${fill}:s=${w}x${h}`, "-vf", vf.join(","), "-frames:v", "1", file], { cwd: work });
  return file;
}

/** Wrap text at roughly `max` characters per line (balanced). */
function wrapLines(text, max) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const w of words) { if ((line + " " + w).trim().length > max && line) { lines.push(line); line = w; } else line = (line + " " + w).trim(); }
  if (line) lines.push(line);
  return lines;
}

/**
 * Build the FFmpeg inputs + graph lines for one animation scene. The graph ends in [base] (1080x1920, yuv420p).
 * words: [{text, start}] spoken in this scene, times relative to the scene start (for kinetic typography).
 */
export function animationScene(ffmpeg, work, { sceneN, anim, tpl, len, words = [] }) {
  if (tpl.animation.style === "editorial" && anim.type !== "counter" && anim.type !== "brand_reveal") {
    const e = editorialScene(ffmpeg, work, { sceneN, anim, tpl, len, words });
    return { ...e, illustrative: ILLUSTRATIVE_TYPES.includes(anim.type) };
  }
  const P = tpl.animation;
  const inputs = ["-f", "lavfi", "-i", `gradients=s=${W}x${H}:c0=${P.background.c0}:c1=${P.background.c1}:x0=0:y0=0:x1=${W}:y1=${H}:speed=0.006:d=${len}:r=${FPS}`];
  const g = [`[0:v]format=yuv420p[bg0]`];
  let cur = "bg0", li = 0;
  const id = (s) => `s${sceneN}_${s}`;
  const addLayer = (png, { x, y, t0, rise = 60, float = 0, period = 3.2, fromX = 0 }) => {
    li++;
    inputs.push("-loop", "1", "-t", String(len), "-i", png);
    const idx = inputs.filter((v) => v === "-i").length - 1;
    const e = smooth(t0, 0.45);
    g.push(`[${idx}:v]format=rgba,fade=t=in:st=${t0.toFixed(3)}:d=0.35:alpha=1[l${li}]`,
      `[${cur}][l${li}]overlay=x='${x}+${fromX}*(1-${e})':y='${y}+${rise}*(1-${e})${float ? `+${float}*sin(2*PI*t/${period})` : ""}':eval=frame:shortest=1[c${li}]`);
    cur = `c${li}`;
  };
  const texts = []; // drawtext filters applied at the end
  const FONT_HEAD = tpl.runtime?.fontHead ?? "font.ttf", FONT_UI = tpl.runtime?.fontUi ?? "font.ttf";
  const text = (file, content, { size, colour = P.text, y, t0 = 0.1, rise = 40, x = "(w-text_w)/2", box = null, font = FONT_UI }) => {
    writeFileSync(join(work, file), content);
    texts.push(`drawtext=fontfile=${font}:textfile=${file}:fontsize=${size}:fontcolor=${colour}:line_spacing=12:text_align=C:x=${x}:y='${y}+${rise}*(1-${smooth(t0, 0.4)})':alpha='${ease(t0, 0.3)}'` +
      (box ? `:box=1:boxcolor=${box}:boxborderw=22` : ""));
  };
  // Official brand artwork (template end_card.logo / .symbol): only ever scaled UNIFORMLY (height from the original
  // aspect ratio); never redrawn, recoloured or cropped. Every use is recorded for the brand check.
  const logos = [];
  const brandImage = (key, width) => {
    const src = tpl.end_card?.[key];
    if (!src) return null;
    const abs = resolve(PROJECT_ROOT, src);
    if (!existsSync(abs)) return null;
    const [sw, sh] = pngSize(abs);
    const out = `${id(key)}_${width}.png`;
    runOrThrow(ffmpeg, ["-v", "error", "-y", "-i", abs, "-vf", `scale=${width}:-1:flags=lanczos`, out], { cwd: work });
    const [w, h] = pngSize(join(work, out));
    logos.push({ kind: key, source: src, source_size: [sw, sh], size: [w, h], aspect_error: Math.abs(w / h - sw / sh) / (sw / sh) });
    return { file: out, w, h };
  };
  const card = (name, opts) => cardPng(ffmpeg, work, name, { font: FONT_UI, ...opts });
  const accent = (i) => (P.accents?.length ? P.accents[i % P.accents.length] : P.accent);
  // Placed below the animated content and above the subtitle area so it is never covered.
  const illustrative = () => text(`${id("illus")}.txt`, "Illustrative", { size: 30, colour: P.muted, y: 1262, t0: 0.3, rise: 0, box: P.label_box });

  switch (anim.type) {
    case "kinetic_text": {
      if (anim.brand) { // opening brand reveal: official logo/symbol fades in above the kinetic lines
        const img = brandImage(anim.brand === "symbol" ? "symbol" : "logo", anim.brand === "symbol" ? 170 : 520);
        if (img) addLayer(img.file, { x: Math.round((W - img.w) / 2), y: 300, t0: 0.12, rise: 24 });
      }
      // Lines appear when their first word is spoken (voice timings) or evenly if no timings exist.
      const source = (anim.lines?.length ? anim.lines : wrapLines(words.map((w) => w.text).join(" ") || anim.text || "", 16));
      const n = source.length;
      const lineH = 132, top = Math.max(480, Math.round((H - n * lineH) / 2) - 120);
      let wi = 0;
      source.forEach((ln, i) => {
        const count = ln.split(/\s+/).length;
        const t0 = words[wi]?.start ?? (len * i) / Math.max(n, 1) * 0.8;
        wi += count;
        const hot = (anim.emphasis ?? []).some((e) => normText(ln).includes(normText(e)));
        const dim = (anim.mute ?? []).some((e) => normText(ln).includes(normText(e)));
        text(`${id(`k${i}`)}.txt`, ln, { size: 104, colour: hot ? P.accent_text : dim ? P.muted : P.text, y: top + i * lineH, t0: Math.max(0, t0 - 0.05), rise: 50, font: FONT_HEAD });
      });
      break;
    }
    case "ui_mockup": {
      // Conceptual window: title bar + column headers + skeleton rows (no invented names or data).
      const cw = 940, ch = 700, x0 = (W - cw) / 2, y0 = 520;
      const cols = (anim.columns?.length ? anim.columns : ["Name", "Role", "Company"]).slice(0, 3);
      const win = card(id("win"), {
        w: cw, h: ch, fill: P.card, r: 30,
        bars: [{ x: 0, y: 0, w: cw, h: 74, colour: P.card_header }, { x: 28, y: 28, w: 18, h: 18, colour: "0xF87171" }, { x: 56, y: 28, w: 18, h: 18, colour: "0xFBBF24" }, { x: 84, y: 28, w: 18, h: 18, colour: "0x34D399" }],
        texts: [{ text: anim.title ?? "Creamstack", size: 34, colour: P.card_text, y: 18 },
          ...cols.map((c, i) => ({ text: c, size: 32, colour: P.muted, x: 40 + i * 300, y: 104 }))],
      });
      addLayer(win, { x: x0, y: y0, t0: 0.05, rise: 80, float: 4 });
      const rows = Math.min(anim.rows ?? 5, 6);
      for (let r = 0; r < rows; r++) {
        const row = card(id(`row${r}`), {
          w: cw - 60, h: 76, r: 16, fill: r === (anim.highlight_row ?? -1) ? P.accent_soft : P.row,
          bars: cols.map((_, i) => ({ x: 20 + i * 300, y: 28, w: i === 0 ? 210 : 170, h: 20, colour: P.skeleton })),
        });
        addLayer(row, { x: x0 + 30, y: y0 + 160 + r * 92, t0: 0.35 + r * 0.22, rise: 30, fromX: 0 });
      }
      illustrative();
      break;
    }
    case "dashboard_cards": {
      const items = anim.items.slice(0, 4);
      const ch = 170, gap = 40, top = Math.max(520, Math.round((H - items.length * (ch + gap)) / 2) - 60);
      items.forEach((it, i) => {
        const lines = wrapLines(it, 24).join("\n");
        const png = card(id(`card${i}`), { w: 820, h: ch, fill: P.card, r: 30, bars: [{ x: 0, y: 0, w: 14, h: ch, colour: accent(i) }], texts: [{ text: lines, size: 46, colour: P.card_text, center: true }] });
        addLayer(png, { x: (W - 820) / 2 + (i % 2 ? 40 : -40), y: top + i * (ch + gap), t0: 0.1 + i * 0.35, rise: 70, fromX: i % 2 ? 120 : -120, float: 6, period: 2.6 + i * 0.4 });
      });
      illustrative();
      break;
    }
    case "workflow": {
      const items = anim.items.slice(0, 5);
      const bh = 140, gap = 70, top = Math.max(480, Math.round((H - items.length * (bh + gap)) / 2) - 40);
      items.forEach((it, i) => {
        const png = card(id(`step${i}`), {
          w: 860, h: bh, fill: P.card, r: 26,
          bars: [{ x: 26, y: 35, w: 70, h: 70, colour: accent(i) }],
          texts: [{ text: String(i + 1), size: 44, colour: P.badge_text ?? "white", x: 61 - 12, y: 44 }, { text: wrapLines(it, 26).join("\n"), size: 40, colour: P.card_text, x: 130, y: "(h-text_h)/2" }],
        });
        const t0 = 0.1 + i * 0.5;
        addLayer(png, { x: (W - 860) / 2, y: top + i * (bh + gap), t0, rise: 50 });
        if (i < items.length - 1) {
          const con = card(id(`con${i}`), { w: 10, h: gap - 10, r: 4, fill: P.accent });
          addLayer(con, { x: (W - 860) / 2 + 26 + 30, y: top + i * (bh + gap) + bh + 5, t0: t0 + 0.3, rise: 0 });
        }
      });
      illustrative();
      break;
    }
    case "counter": {
      // Counts up to a VERIFIED value (validated before rendering). Shows the source.
      const v = Number(anim.value), d = Math.min(1.6, len * 0.5);
      writeFileSync(join(work, `${id("cnt")}.txt`), "");
      texts.push(`drawtext=fontfile=${FONT_HEAD}:text='${(anim.prefix ?? "").replace(/'/g, "")}%{eif\\:min(${v}\\,${v}*t/${d})\\:d}${(anim.suffix ?? "").replace(/'/g, "")}':fontsize=200:fontcolor=${P.accent_text}:x=(w-text_w)/2:y=720:alpha='${ease(0.05, 0.3)}'`);
      if (anim.caption) text(`${id("cap")}.txt`, wrapLines(anim.caption, 22).join("\n"), { size: 58, y: 980, t0: 0.3 });
      text(`${id("src")}.txt`, `Source: verified product info (${anim.fact_id})`, { size: 28, colour: P.muted, y: 1300, t0: 0.5, rise: 0 });
      break;
    }
    case "brand_reveal": {
      const logo = brandImage("logo", 760);
      if (logo) {
        addLayer(logo.file, { x: Math.round((W - logo.w) / 2), y: 800, t0: 0.1, rise: 50 });
        if (anim.caption) text(`${id("cap")}.txt`, wrapLines(anim.caption, 26).join("\n"), { size: 48, colour: P.muted, y: 980, t0: 0.6 });
        break;
      }
      const name = anim.text ?? "Creamstack";
      const bar = card(id("bar"), { w: 520, h: 14, r: 7, fill: P.accent });
      text(`${id("brand")}.txt`, name, { size: 130, y: 820, t0: 0.1, rise: 60, font: FONT_HEAD });
      addLayer(bar, { x: (W - 520) / 2, y: 1000, t0: 0.45, rise: 0, fromX: -300 });
      if (anim.caption) text(`${id("cap")}.txt`, wrapLines(anim.caption, 26).join("\n"), { size: 48, colour: P.muted, y: 1060, t0: 0.6 });
      if (tpl.end_card.logo && existsSync(tpl.end_card.logo)) addLayer(tpl.end_card.logo, { x: (W - 400) / 2, y: 560, t0: 0.05 });
      break;
    }
    case "cta": {
      const lines = anim.lines?.length ? anim.lines : wrapLines(anim.text, 16);
      if (anim.title) { // brand above the call to action: the official logo when available, never an invented wordmark
        const logo = brandImage("logo", 640);
        if (logo) addLayer(logo.file, { x: Math.round((W - logo.w) / 2), y: 520, t0: 0.05, rise: 30 });
        else {
          text(`${id("brandmark")}.txt`, anim.title, { size: 72, colour: P.text, y: 520, t0: 0.05, rise: 30 });
          addLayer(card(id("brandbar"), { w: 300, h: 10, r: 5, fill: P.accent }), { x: (W - 300) / 2, y: 622, t0: 0.3, rise: 0, fromX: -200 });
        }
      }
      lines.forEach((ln, i) => text(`${id(`cta${i}`)}.txt`, ln, { size: 96, y: 700 + i * 120, t0: 0.1 + i * 0.15, font: FONT_HEAD }));
      const pill = card(id("pill"), { w: 420, h: 110, r: 55, fill: P.button ?? P.accent, texts: [{ text: anim.button ?? "Save", size: 52, colour: P.button_text ?? "white" }] });
      addLayer(pill, { x: (W - 420) / 2, y: 760 + lines.length * 120, t0: 0.5 + lines.length * 0.15, rise: 60, float: 8, period: 1.4 });
      break;
    }
  }
  g.push(`[${cur}]${texts.length ? texts.join(",") + "," : ""}format=yuv420p[base]`);
  return { inputs, graph: g, illustrative: ILLUSTRATIVE_TYPES.includes(anim.type), logos };
}
