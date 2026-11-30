// Editorial animation style (template animation.style = "editorial").
// Same scene types and the same text rules as animations.mjs (text only from the approved script / verified facts,
// conceptual UI labelled "Illustrative", official logo only scaled uniformly) — different presentation:
//   - DM Sans headlines, left-aligned, measured and auto-fitted to a 900 px column, revealed word by word on the
//     voice's own word timings, all words on one shared baseline (y = baseline - ascent);
//   - emphasis words get a highlighter bar in a brand colour that sweeps in when the word is spoken; muted words are
//     slate with a thin strike line;
//   - Satoshi for UI, labels and body text (Bold for labels/buttons, Medium for body);
//   - soft brand-colour light on the background, elevated cards with blurred shadows, layered depth, lines that grow.
import { writeFileSync, existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { run, runOrThrow } from "./ffmpeg.mjs";
import { PROJECT_ROOT } from "./schemas.mjs";

const W = 1080, H = 1920, FPS = 30;
const M = 90, COL = W - 2 * M; // left margin and text column width
const normText = (s) => String(s).toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{M}\p{N}%₹+]+/gu, " ").trim();
const ease = (t0, d) => `min(1,max(0,(t-${t0.toFixed(3)})/${d}))`;
const smooth = (t0, d) => `(${ease(t0, d)}*${ease(t0, d)}*(3-2*${ease(t0, d)}))`;
// Ease-out cubic for entrances (fast start, gentle landing).
const out3 = (t0, d) => `(1-pow(1-${ease(t0, d)},3))`;
const pngSize = (f) => { const b = readFileSync(f); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
const hex = (c) => String(c).replace(/^0x/i, "").replace(/^#/, "").slice(0, 6);
const rgb = (c) => [0, 2, 4].map((i) => parseInt(hex(c).slice(i, i + 2), 16));

function roundedMask(w, h, r, a = 255, ox = 0, oy = 0) {
  const X = `(X-${ox})`, Y = `(Y-${oy})`;
  const inside = `between(${X},0,${w - 1})*between(${Y},0,${h - 1})`;
  return `${inside}*if(gt(abs(${X}-${w}/2),${w}/2-${r})*gt(abs(${Y}-${h}/2),${h}/2-${r}),if(lte(hypot(abs(${X}-${w}/2)-(${w}/2-${r}),abs(${Y}-${h}/2)-(${h}/2-${r})),${r}),${a},0),${a})`;
}

// ------------------------------------------------------------------------------------------------ text measurement
const measureCache = new Map();
/** Ink extent of `text` drawn at x=0 with this font file (in `work`): { l, r } in px. */
export function measure(ffmpeg, work, font, size, text) {
  const key = `${font}|${size}|${text}`;
  if (measureCache.has(key)) return measureCache.get(key);
  const cw = Math.max(400, Math.ceil(text.length * size * 0.9) + 40), ch = Math.ceil(size * 1.8);
  const tf = `measure_${measureCache.size}.txt`;
  writeFileSync(join(work, tf), text);
  const r = run(ffmpeg, ["-v", "error", "-f", "lavfi", "-i", `color=black:s=${cw}x${ch}`, "-vf", `drawtext=fontfile=${font}:textfile=${tf}:fontsize=${size}:fontcolor=white:x=0:y=${Math.round(size * 0.2)}`,
    "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", "-"], { cwd: work, encoding: "buffer" });
  if (r.status !== 0 || r.stdout.length < cw * ch) throw new Error(`could not measure text with ${font}`);
  let l = cw, rr = -1;
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) if (r.stdout[y * cw + x] > 60) { if (x < l) l = x; if (x > rr) rr = x; }
  const m = rr < 0 ? { l: 0, r: 0 } : { l, r: rr + 1 };
  measureCache.set(key, m);
  return m;
}

/** Split text into balanced lines of at most `max` characters. */
export function wrapBalanced(text, max) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const n = Math.max(1, Math.ceil(String(text).length / max));
  let best = null;
  const tryK = (k) => {
    // greedy fill with a target width, then score by raggedness
    const target = String(text).length / k;
    const lines = []; let line = "";
    for (const w of words) {
      if (line && (line + " " + w).length > Math.max(target * 1.15, Math.min(max, target + 6))) { lines.push(line); line = w; } else line = line ? `${line} ${w}` : w;
    }
    if (line) lines.push(line);
    if (lines.some((l) => l.length > max)) return;
    // never leave a single short word alone on the last line
    const cost = Math.max(...lines.map((l) => l.length)) - Math.min(...lines.map((l) => l.length)) + (lines.at(-1).split(" ").length === 1 && lines.length > 1 ? 20 : 0);
    if (!best || lines.length < best.lines.length || (lines.length === best.lines.length && cost < best.cost)) best = { lines, cost };
  };
  for (let k = n; k <= n + 2; k++) tryK(k);
  return best ? best.lines : [String(text)];
}

// ------------------------------------------------------------------------------------------------------- the scene
/**
 * Build FFmpeg inputs + graph lines for one editorial animation scene; the graph ends in [base].
 * words: [{text, start}] spoken in this scene (times relative to the scene start).
 */
export function editorialScene(ffmpeg, work, { sceneN, anim, tpl, len, words = [] }) {
  const P = tpl.animation;
  const FH = tpl.runtime?.fontHead ?? "font.ttf", FB = tpl.runtime?.fontUi ?? "font.ttf", FM = tpl.runtime?.fontBody ?? FB;
  const id = (s) => `s${sceneN}_${s}`;
  const inputs = [], g = [], post = [];
  const nIn = () => inputs.filter((v) => v === "-i").length;
  const accents = P.accents?.length ? P.accents : [P.accent];
  const marker = P.marker ?? accents;

  // Background: light gradient + three soft brand-colour lights drifting very slowly.
  inputs.push("-f", "lavfi", "-i", `gradients=s=${W}x${H}:c0=${P.background.c0}:c1=${P.background.c1}:x0=0:y0=0:x1=${W}:y1=${H}:speed=0.004:d=${len}:r=${FPS}`);
  g.push(`[0:v]format=yuv420p[bg0]`);
  let cur = "bg0", li = 0;
  const push = (label, x, y, extra = "") => { li++; g.push(`[${cur}][${label}]overlay=x='${x}':y='${y}':eval=frame:shortest=1${extra}[c${li}]`); cur = `c${li}`; };
  const orb = (colour, size, opacity) => {
    const f = `orb_${hex(colour)}_${size}_${Math.round(opacity * 100)}.png`;
    if (!existsSync(join(work, f))) {
      const [r, gg, b] = rgb(colour), s2 = size / 2, sig = size / 5.2;
      runOrThrow(ffmpeg, ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=black:s=${size}x${size}`, "-vf",
        `format=rgba,geq=r=${r}:g=${gg}:b=${b}:a='${Math.round(255 * opacity)}*exp(-(pow(X-${s2},2)+pow(Y-${s2},2))/(2*pow(${sig.toFixed(1)},2)))'`, "-frames:v", "1", f], { cwd: work });
    }
    return f;
  };
  const still = (png) => { inputs.push("-loop", "1", "-t", String(len), "-i", png); return nIn() - 1; };
  const layout = [[accents[0], 1000, 0.34, 620, -260], [accents[1], 900, 0.24, -380, 1180], [accents[2 % accents.length], 760, 0.30, 640, 1380]];
  layout.forEach(([c, s, o, x, y], i) => {
    const k = still(orb(c, s, o));
    const dx = (sceneN * 37 + i * 53) % 90 - 45;
    g.push(`[${k}:v]format=rgba[o${i}]`);
    push(`o${i}`, `${x + dx}+28*sin(2*PI*t/${(7 + i * 2).toFixed(1)})`, `${y}+22*cos(2*PI*t/${(8 + i).toFixed(1)})`);
  });

  // Elevated card: blurred soft shadow + rounded card, entering together.
  const cardPng = (name, { w, h, r = 28, fill = P.card, opacity = 1, bars = [], texts = [] }) => {
    const file = `${name}.png`;
    const vf = ["format=rgba", `geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='${roundedMask(w, h, r, Math.round(255 * opacity))}'`];
    for (const b of bars) {
      if (b.round) { // circle / pill drawn with geq on top of the card
        const [cr, cg, cb] = rgb(b.colour);
        vf.push(`geq=r='if(${roundedMask(b.w, b.h, b.round, 1, b.x, b.y)},${cr},r(X,Y))':g='if(${roundedMask(b.w, b.h, b.round, 1, b.x, b.y)},${cg},g(X,Y))':b='if(${roundedMask(b.w, b.h, b.round, 1, b.x, b.y)},${cb},b(X,Y))':a='alpha(X,Y)'`);
      } else vf.push(`drawbox=x=${b.x}:y=${b.y}:w=${b.w}:h=${b.h}:color=${b.colour}:t=fill`);
    }
    texts.forEach((t, i) => {
      writeFileSync(join(work, `${name}_t${i}.txt`), t.text);
      if (tpl.runtime?.fontUses) tpl.runtime.fontUses[t.font ?? FB] = (tpl.runtime.fontUses[t.font ?? FB] ?? 0) + 1; // card text baked into PNGs
      const y = t.baseline !== undefined ? `${t.baseline}-ascent` : (t.y ?? "(h-text_h)/2");
      vf.push(`drawtext=fontfile=${t.font ?? FB}:textfile=${name}_t${i}.txt:fontsize=${t.size}:fontcolor=${t.colour}:line_spacing=${t.ls ?? 8}:x=${t.x ?? "(w-text_w)/2"}:y=${y}${t.center ? ":text_align=C" : ""}`);
    });
    runOrThrow(ffmpeg, ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=${fill}:s=${w}x${h}`, "-vf", vf.join(","), "-frames:v", "1", file], { cwd: work });
    return file;
  };
  const shadowPng = (w, h, r, strength = 0.16, blur = 22) => {
    const p = blur * 2, f = `shadow_${w}x${h}_${r}_${Math.round(strength * 100)}_${blur}.png`;
    if (!existsSync(join(work, f))) {
      runOrThrow(ffmpeg, ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=0x0F172A:s=${w + 2 * p}x${h + 2 * p}`, "-vf",
        `format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='${roundedMask(w, h, r, Math.round(255 * strength), p, p)}',gblur=sigma=${blur}:planes=8`, "-frames:v", "1", f], { cwd: work });
    }
    return { f, p };
  };
  /** Animated layer: fade + rise (+ optional slide and float). */
  const layer = (png, { x, y, t0, rise = 50, fromX = 0, float = 0, period = 3.6, d = 0.55, fade = 0.3 }) => {
    const k = still(png);
    g.push(`[${k}:v]format=rgba,fade=t=in:st=${t0.toFixed(3)}:d=${fade}:alpha=1[L${li + 1}]`);
    const e = out3(t0, d);
    push(`L${li + 1}`, `${x}+${fromX}*(1-${e})`, `${y}+${rise}*(1-${e})${float ? `+${float}*sin(2*PI*(t-${t0.toFixed(3)})/${period})` : ""}`);
  };
  const elevated = (name, opts, pos) => {
    const sh = shadowPng(opts.w, opts.h, opts.r ?? 28, opts.shadow ?? 0.16, opts.blur ?? 22);
    layer(sh.f, { ...pos, x: pos.x - sh.p, y: pos.y - sh.p + (opts.drop ?? 16) });
    layer(cardPng(name, opts), pos);
  };
  /** Bar that grows from 0 to full length along x (or y) between t0 and t0+d (geq with time T). */
  const growBar = (name, { w, h, colour, x, y, t0, d = 0.35, axis = "x", r = 0, opacity = 1 }) => {
    const [cr, cg, cb] = rgb(colour);
    const prog = `min(1,max(0,(T-${t0.toFixed(3)})/${d}))`;
    const p3 = `(1-pow(1-${prog},3))`;
    const reveal = axis === "x" ? `lt(X,W*${p3})` : `lt(Y,H*${p3})`; // lt: nothing visible before t0
    const shape = r ? `${roundedMask(w, h, r, 1)}` : "1";
    inputs.push("-f", "lavfi", "-i", `color=c=black:s=${w}x${h}:r=${FPS}:d=${len}`);
    const k = nIn() - 1;
    g.push(`[${k}:v]format=rgba,geq=r=${cr}:g=${cg}:b=${cb}:a='${Math.round(255 * opacity)}*${shape}*${reveal}'[${name}]`);
    push(name, String(x), String(y));
  };
  // Official brand artwork: only scaled uniformly; every use recorded for the brand check.
  const logos = [];
  const brandImage = (key, width) => {
    const src = tpl.end_card?.[key];
    if (!src) return null;
    const abs = resolve(PROJECT_ROOT, src);
    if (!existsSync(abs)) return null;
    const out = `${id(key)}_${width}.png`;
    runOrThrow(ffmpeg, ["-v", "error", "-y", "-i", abs, "-vf", `scale=${width}:-1:flags=lanczos`, out], { cwd: work });
    const [sw, sh] = pngSize(abs), [w, h] = pngSize(join(work, out));
    logos.push({ kind: key, source: src, source_size: [sw, sh], size: [w, h], aspect_error: Math.abs(w / h - sw / sh) / (sw / sh) });
    return { file: out, w, h };
  };
  const illustrative = (x, y) => {
    const label = "Illustrative";
    const m = measure(ffmpeg, work, FB, 24, label);
    const w = m.r - m.l + 36, h = 44;
    layer(cardPng(id("illus"), { w, h, r: 22, fill: "white", opacity: 0.92, texts: [{ text: label, size: 24, colour: P.muted, font: FB, x: 18 - m.l, baseline: 30 }] }), { x, y, t0: 0.25, rise: 0 });
  };

  // --- kinetic headline: word-by-word on a shared baseline, measured and fitted -------------------------------
  let wordCursor = 0, uid = 0; // uid keeps file/label names unique across headline blocks
  const timeOfNextWords = (count) => { const t = words[wordCursor]?.start; wordCursor += count; return t; };
  /**
   * lines: string[]; returns the block height. Options: y (top), maxSize, align ("left"|"center"), emphasis[], mute[],
   * dimAt (time when the block dims), stagger (fallback when no voice timings).
   */
  const fitSize = (lines, maxSize, minSize = 72) => {
    const wv = Math.max(...lines.map((l) => { const m = measure(ffmpeg, work, FH, maxSize, l); return m.r - m.l; }));
    return wv > COL ? Math.max(minSize, Math.floor(maxSize * COL / wv)) : maxSize;
  };
  const headline = (lines, { y, maxSize = 128, minSize = 72, align = "left", emphasis = [], mute = [], dimAt = null, startAt = 0.08, stagger = 0.16, colour = P.text, markerIndex = 0 }) => {
    let size = maxSize;
    const widest = () => Math.max(...lines.map((l) => { const m = measure(ffmpeg, work, FH, size, l); return m.r - m.l; }));
    let wv = widest();
    if (wv > COL) { size = Math.max(minSize, Math.floor(size * COL / wv)); wv = widest(); }
    const lineH = Math.round(size * 1.08);
    const emph = emphasis.map(normText), muted = mute.map(normText);
    let mi = markerIndex, fallbackT = startAt;
    lines.forEach((ln, li2) => {
      const baseline = y + Math.round(size * 0.95) + li2 * lineH;
      const lm = measure(ffmpeg, work, FH, size, ln);
      const x0 = align === "center" ? Math.round((W - (lm.r - lm.l)) / 2) - lm.l : M - lm.l;
      const ws = ln.split(/\s+/);
      // group consecutive emphasised words so the marker covers the phrase
      const isEm = (i) => emph.some((e) => e.split(" ").includes(normText(ws[i])) && normText(ln).includes(e));
      const isMu = (i) => muted.some((e) => e.split(" ").includes(normText(ws[i])) && normText(ln).includes(e));
      let i = 0;
      while (i < ws.length) {
        const kind = isEm(i) ? "em" : isMu(i) ? "mu" : null;
        let j = i + 1;
        if (kind) while (j < ws.length && (kind === "em" ? isEm(j) : isMu(j))) j++;
        const phraseEnd = measure(ffmpeg, work, FH, size, ws.slice(0, j).join(" ")).r;
        const phraseStartM = measure(ffmpeg, work, FH, size, ws.slice(i, j).join(" "));
        const px0 = x0 + phraseEnd - (phraseStartM.r - phraseStartM.l);
        const tWord0 = timeOfNextWords(0) ?? fallbackT;
        if (kind === "em") {
          const pad = Math.round(size * 0.12);
          growBar(id(`mk${uid++}`), { w: phraseStartM.r - phraseStartM.l + pad * 2, h: Math.round(size * 0.46), colour: marker[mi++ % marker.length], x: px0 - pad, y: baseline - Math.round(size * 0.36), t0: tWord0 + 0.12, d: 0.4, r: 8 });
        }
        for (let k = i; k < j; k++) {
          const t0 = (timeOfNextWords(1) ?? fallbackT) - 0.06;
          fallbackT = Math.max(fallbackT, t0 + 0.06) + stagger;
          const mEnd = measure(ffmpeg, work, FH, size, ws.slice(0, k + 1).join(" ")).r;
          const mw = measure(ffmpeg, work, FH, size, ws[k]);
          const x = x0 + mEnd - mw.r;
          const file = `${id(`w${uid++}`)}.txt`;
          writeFileSync(join(work, file), ws[k]);
          const a = `${out3(Math.max(0, t0), 0.28)}${dimAt !== null ? `*(1-0.62*${smooth(dimAt, 0.35)})` : ""}`;
          post.push(`drawtext=fontfile=${FH}:textfile=${file}:fontsize=${size}:fontcolor=${kind === "mu" ? P.muted : colour}:x=${x}:y='${baseline}-ascent+${Math.round(size * 0.32)}*(1-${out3(Math.max(0, t0), 0.42)})':alpha='${a}'`);
        }
        if (kind === "mu") {
          const tS = (words[wordCursor - 1]?.start ?? fallbackT) + 0.25;
          growBar(id(`st${uid++}`), { w: phraseStartM.r - phraseStartM.l + 12, h: Math.max(6, Math.round(size * 0.07)), colour: accents[1 % accents.length], x: px0 - 6, y: baseline - Math.round(size * 0.3), t0: tS, d: 0.3, r: 3 });
        }
        i = j;
      }
    });
    return { height: lines.length * lineH, size, lineH };
  };
  const linesOf = (fallbackText, maxChars) => (anim.lines?.length ? anim.lines : wrapBalanced(fallbackText, maxChars));
  const spoken = words.map((w) => w.text).join(" ");
  // Find when a phrase starts being spoken in this scene (first word match, in order); null if not spoken here.
  const spokenAt = (phrase) => {
    const first = normText(phrase).split(" ")[0], second = normText(phrase).split(" ")[1];
    for (let i = 0; i < words.length; i++) if (normText(words[i].text) === first && (!second || normText(words[i + 1]?.text ?? "") === second)) return words[i].start;
    return null;
  };

  switch (anim.type) {
    case "kinetic_text": {
      let top = 470;
      if (anim.brand) {
        const img = brandImage(anim.brand === "symbol" ? "symbol" : "logo", anim.brand === "symbol" ? 130 : 400);
        if (img) { layer(img.file, { x: M, y: 300, t0: 0, rise: 12, d: 0.4, fade: 0.08 }); top = 300 + img.h + 110; } // logo visible from the first frame
        growBar(id("rule"), { w: 120, h: 8, colour: accents[0], x: M, y: top - 56, t0: 0.02, d: 0.5, r: 4 });
      }
      const lines = linesOf(spoken || anim.text || "", 15);
      // Two sentences: the first dims when the second starts (keeps the eye on what is being said).
      const sentences = [];
      let curS = [];
      lines.forEach((l) => { curS.push(l); if (/[.!?]$/.test(l)) { sentences.push(curS); curS = []; } });
      if (curS.length) sentences.push(curS);
      const total = lines.length;
      const maxSize = total <= 2 ? 150 : total <= 3 ? 136 : 122;
      if (!anim.brand) top = Math.max(420, Math.round((1380 - total * maxSize * 1.08) / 2));
      { // centre the whole block in the space between the logo (or top) and the content floor
        const sz = fitSize(lines, maxSize);
        const blockH = total * Math.round(sz * 1.08) + (sentences.length - 1) * Math.round(sz * 0.28);
        top += Math.max(0, Math.round((1330 - top - blockH) / 2) - 30);
      }
      let y = top, mk = sceneN - 1;
      sentences.forEach((s, si) => {
        const wordsBefore = sentences.slice(0, si + 1).flat().join(" ").split(/\s+/).length;
        const dimAt = si < sentences.length - 1 ? (words[wordsBefore]?.start ?? null) : null;
        const r = headline(s, { y, maxSize, emphasis: anim.emphasis ?? [], mute: anim.mute ?? [], dimAt, markerIndex: mk });
        mk += (anim.emphasis ?? []).length;
        y += r.height + (si < sentences.length - 1 ? Math.round(r.size * 0.28) : 0);
      });
      break;
    }
    case "dashboard_cards": {
      // Headline (the spoken sentence) + a layered stack of conceptual comment cards (no invented names or text).
      const lines = linesOf((anim.items ?? []).join(" "), 17);
      const h = headline(lines, { y: 300, maxSize: 112, emphasis: anim.emphasis ?? [], markerIndex: sceneN - 1 });
      const top = 300 + h.height + 90;
      const cw = 820, chh = 150;
      const stack = [
        { x: M + 80, y: top + 330, w: cw - 80, op: 0.75, t: 0.75, c: accents[2 % accents.length] },
        { x: M + 40, y: top + 165, w: cw - 40, op: 0.9, t: 0.5, c: accents[1 % accents.length] },
        { x: M, y: top, w: cw, op: 1, t: 0.25, c: accents[0] },
      ];
      const tCare = spokenAt("what they care") ?? len * 0.5;
      stack.forEach((s, i) => {
        elevated(id(`cm${i}`), {
          w: s.w, h: chh, r: 30, opacity: s.op, shadow: 0.12 + i * 0.03,
          bars: [{ x: 32, y: 35, w: 80, h: 80, round: 40, colour: s.c }, { x: 140, y: 44, w: Math.round(s.w * 0.36), h: 22, colour: P.skeleton }, { x: 140, y: 86, w: Math.round(s.w * 0.58), h: 18, colour: P.row === "0xF8FAFC" ? "0xEEF2F7" : P.row }],
        }, { x: s.x, y: s.y, t0: s.t, rise: 70, float: 5, period: 3 + i * 0.5 });
      });
      // the front card "lights up" when "what they care about" is spoken: brand-blue edge grows along its top
      growBar(id("care"), { w: cw - 60, h: 8, colour: accents[0], x: M + 30, y: top + chh - 4, t0: tCare + 0.1, d: 0.5, r: 4 });
      illustrative(W - M - 170, top + 330 + chh + 40);
      break;
    }
    case "ui_mockup": {
      // Headline from the scene's on-screen text, then a layered conceptual window: link field, column headers,
      // skeleton rows that appear when "see who engaged" is spoken, one row highlighted. No invented data.
      const hl = anim.lines?.length ? anim.lines : ["Paste the post link", "into Creamstack"].filter((l) => normText(spoken).includes(normText(l)));
      const h = hl.length ? headline(hl, { y: 270, maxSize: 104, emphasis: anim.emphasis ?? ["Creamstack"], markerIndex: sceneN - 1 }) : { height: 0 };
      const cw = 900, ch = 760, x0 = M, y0 = Math.max(560, 270 + h.height + 70);
      const cols = (anim.columns?.length ? anim.columns : ["Name", "Role", "Company"]).slice(0, 3);
      // depth: a tinted back plate offset behind the window
      elevated(id("plate"), { w: cw - 60, h: ch, r: 36, fill: P.accent_soft, opacity: 1, shadow: 0.06 }, { x: x0 + 30, y: y0 + 34, t0: 0.02, rise: 90 });
      const colX = [150, 430, 660];
      elevated(id("win"), {
        w: cw, h: ch, r: 32, shadow: 0.18, blur: 26, drop: 22,
        bars: [{ x: 0, y: 0, w: cw, h: 84, colour: P.card_header }, { x: 30, y: 33, w: 18, h: 18, round: 9, colour: "0xFF9AA3" }, { x: 58, y: 33, w: 18, h: 18, round: 9, colour: "0xFFD971" }, { x: 86, y: 33, w: 18, h: 18, round: 9, colour: "0x74B7FF" },
          { x: 30, y: 110, w: cw - 60, h: 84, colour: P.row }, { x: 50, y: 130, w: 44, h: 44, round: 12, colour: P.accent_soft }, { x: 116, y: 142, w: 360, h: 20, colour: P.skeleton }, { x: 0, y: 84, w: cw, h: 2, colour: P.skeleton }],
        texts: [{ text: anim.title ?? "Creamstack", size: 30, colour: P.card_text, font: FB, x: 130, baseline: 54 },
          ...cols.map((c, i) => ({ text: c, size: 28, colour: P.muted, font: FB, x: colX[i], baseline: 248 }))],
      }, { x: x0, y: y0, t0: 0.1, rise: 80 });
      // cursor blink in the link field, then the field fills (link pasted) when "Paste" is spoken
      const tPaste = spokenAt("paste the") ?? 0.3;
      growBar(id("link"), { w: 360, h: 20, colour: accents[0], x: x0 + 116, y: y0 + 142, t0: tPaste + 0.2, d: 0.6, r: 6 });
      const tSee = spokenAt("see who") ?? len * 0.45;
      const rows = Math.min(anim.rows ?? 5, 5), hl2 = anim.highlight_row ?? -1;
      for (let r = 0; r < rows; r++) {
        const on = r === hl2;
        const row = cardPng(id(`row${r}`), {
          w: cw - 60, h: 78, r: 18, fill: on ? P.accent_soft : "white",
          bars: [{ x: 18, y: 15, w: 48, h: 48, round: 24, colour: accents[r % accents.length] },
            { x: colX[0] - 30, y: 30, w: 200, h: 18, colour: P.skeleton }, { x: colX[1] - 30, y: 30, w: 170, h: 18, colour: P.skeleton }, { x: colX[2] - 30, y: 30, w: 170, h: 18, colour: P.skeleton },
            ...(on ? [{ x: 0, y: 0, w: 8, h: 78, colour: accents[0] }] : [])],
        });
        layer(row, { x: x0 + 30, y: y0 + 280 + r * 92, t0: tSee + r * 0.12, rise: 0, fromX: 60, d: 0.45, fade: 0.25 });
      }
      // a thin scan line passes once over the rows as they arrive
      inputs.push("-f", "lavfi", "-i", `color=c=${P.accent}:s=${cw - 60}x3:r=${FPS}:d=${len}`);
      const k = nIn() - 1;
      g.push(`[${k}:v]format=rgba,colorchannelmixer=aa=0.7[scan]`);
      push("scan", String(x0 + 30), `if(between(t,${tSee.toFixed(3)},${(tSee + 1.1).toFixed(3)}),${y0 + 280}+${rows * 92}*(t-${tSee.toFixed(3)})/1.1,-20)`);
      illustrative(x0 + cw - 190, y0 + 22);
      break;
    }
    case "workflow": {
      // Steps as elevated cards on a vertical line that grows from badge to badge; each step appears when it is
      // spoken (steps that recap the previous scene are on screen from the start).
      const items = anim.items.slice(0, 4);
      const n = items.length;
      const bh = n >= 4 ? 204 : 220, gap = n >= 4 ? 52 : 64;
      const top = Math.max(300, Math.round((1360 - n * bh - (n - 1) * gap) / 2) + 20);
      const cw = 900, badge = 76, bx = M + 34, lineX = bx + badge / 2 - 4;
      const times = items.map((it) => spokenAt(it));
      items.forEach((it, i) => {
        const t0 = Math.max(0.05, (times[i] ?? (i === 0 ? 0.1 : (times[i - 1] ?? 0.1) + 0.5)) - 0.15);
        const y = top + i * (bh + gap);
        const lines = wrapBalanced(it, 26);
        const sz = 46;
        const ls = Math.round(sz * 1.22);
        const textTop = Math.round((bh - lines.length * ls) / 2) + Math.round(sz * 0.92);
        elevated(id(`step${i}`), {
          w: cw, h: bh, r: 30, shadow: 0.14,
          bars: [{ x: 34, y: Math.round((bh - badge) / 2), w: badge, h: badge, round: badge / 2, colour: accents[i % accents.length] }],
          texts: [{ text: String(i + 1), size: 40, colour: P.badge_text ?? P.text, font: FH, x: `34+${badge / 2}-text_w/2`, baseline: Math.round(bh / 2 + 14) },
            ...lines.map((l, j) => ({ text: l, size: sz, colour: P.card_text, font: FB, x: 34 + badge + 34, baseline: textTop + j * ls }))],
        }, { x: M, y, t0, rise: 60, fromX: 40, d: 0.5 });
        if (i < n - 1) {
          const tNext = Math.max(t0 + 0.3, (times[i + 1] ?? t0 + 0.6) - 0.35);
          growBar(id(`con${i}`), { w: 8, h: gap + 4, colour: accents[(i + 1) % accents.length], x: lineX, y: y + bh - 2, t0: tNext, d: 0.35, axis: "y", r: 4 });
        }
      });
      illustrative(W - M - 170, top + n * (bh + gap) - gap + 26);
      break;
    }
    case "cta": {
      const lines = anim.lines?.length ? anim.lines : wrapBalanced(anim.text, 18);
      let y = 520;
      if (anim.title) {
        const logo = brandImage("logo", 560);
        if (logo) { layer(logo.file, { x: Math.round((W - logo.w) / 2), y: 470, t0: 0.05, rise: 30 }); y = 470 + logo.h + 120; }
      }
      const h = headline(lines, { y, maxSize: 108, align: "center", emphasis: anim.emphasis ?? [], markerIndex: 0, stagger: 0.12 });
      const label = anim.button ?? "Save";
      const bm = measure(ffmpeg, work, FB, 52, label);
      const pw = Math.max(380, bm.r - bm.l + 160), ph = 118;
      const tBtn = Math.min(len - 0.8, (words.at(-1)?.start ?? 1.2) + 0.2);
      elevated(id("pill"), { w: pw, h: ph, r: ph / 2, fill: P.button ?? P.accent, shadow: 0.2, blur: 20, drop: 14, texts: [{ text: label, size: 52, colour: P.button_text ?? "white", font: FB, x: Math.round((pw - (bm.r - bm.l)) / 2) - bm.l, baseline: 78 }] },
        { x: Math.round((W - pw) / 2), y: y + h.height + 90, t0: Math.max(0.4, tBtn - 0.6), rise: 70, d: 0.6 });
      break;
    }
    default:
      throw new Error(`editorial style does not support animation type "${anim.type}" yet`);
  }
  g.push(`[${cur}]${post.length ? post.join(",") + "," : ""}format=yuv420p[base]`);
  return { inputs, graph: g, logos };
}

