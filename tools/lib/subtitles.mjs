// Build and check mobile-readable subtitles. Rules come from the video template (templates/video/*.json).

export const DEFAULT_RULES = {
  max_chars_per_line: 32, // fits 1080 px width at ~60 px bold with side margins
  max_lines: 2,
  min_duration_s: 0.8,
  max_cps_warn: 20,       // characters per second: readable on a phone
  max_cps_fail: 25,
  sync_tolerance_s: 0.15, // cue start vs first spoken word
  tail_s: 0.25,           // keep a cue on screen briefly after its last word
};

const ENDS_SENTENCE = /[.!?…]$/;
const ENDS_CLAUSE = /[,;:—–-]$/;

/**
 * Group timed words into cues: break at sentence ends, prefer clause breaks, never exceed the line budget.
 * @param {{text:string,start:number,end:number}[]} words
 */
export function buildCues(words, rules = DEFAULT_RULES) {
  const maxChars = rules.max_chars_per_line * rules.max_lines;
  const len = (ws) => ws.map((x) => x.text).join(" ").length;
  // A chunk fits if it can be laid out in max_lines lines of max_chars_per_line.
  const fits = (ws) => layout(ws.map((x) => x.text).join(" "), rules).split("\n").every((l) => l.length <= rules.max_chars_per_line);
  // Split a too-long run of words in two, preferring clause punctuation and balanced halves; recurse as needed.
  const split = (ws) => {
    if (len(ws) <= maxChars && fits(ws)) return [ws];
    let best = null;
    for (let k = 1; k < ws.length; k++) {
      const a = ws.slice(0, k), b = ws.slice(k);
      const cost = Math.max(len(a), len(b)) + (ENDS_CLAUSE.test(ws[k - 1].text) ? 0 : 12);
      if (!best || cost < best.cost) best = { cost, a, b };
    }
    return best ? [...split(best.a), ...split(best.b)] : [ws];
  };
  // One cue per sentence when it fits on two lines; otherwise split at the best clause break.
  const sentences = [];
  let cur = [];
  for (const w of words) {
    cur.push(w);
    if (ENDS_SENTENCE.test(w.text)) { sentences.push(cur); cur = []; }
  }
  if (cur.length) sentences.push(cur);
  const cues = sentences.flatMap(split);
  return cues.map((ws, i) => {
    const next = cues[i + 1];
    const start = ws[0].start;
    let end = Math.max(ws.at(-1).end + rules.tail_s, start + rules.min_duration_s);
    if (next) end = Math.min(end, next[0].start - 0.02);
    return { start: round(start), end: round(Math.max(end, start + 0.3)), text: layout(ws.map((x) => x.text).join(" "), rules) };
  });
}

const round = (t) => Math.round(t * 1000) / 1000;

/** Split a cue into at most max_lines balanced lines. */
export function layout(text, rules = DEFAULT_RULES) {
  if (text.length <= rules.max_chars_per_line) return text;
  const words = text.split(" ");
  let best = null;
  for (let k = 1; k < words.length; k++) {
    const a = words.slice(0, k).join(" "), b = words.slice(k).join(" ");
    const worst = Math.max(a.length, b.length);
    if (!best || worst < best.worst) best = { worst, text: `${a}\n${b}` };
  }
  return best.text;
}

const ts = (t, sep) => {
  const ms = Math.round(t * 1000);
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), s = Math.floor((ms % 60000) / 1000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}${sep}${String(ms % 1000).padStart(3, "0")}`;
};

export function toSrt(cues) {
  return cues.map((c, i) => `${i + 1}\n${ts(c.start, ",")} --> ${ts(c.end, ",")}\n${c.text}\n`).join("\n");
}

export function parseSrt(text) {
  const toSec = (s) => { const [h, m, rest] = s.split(":"); const [sec, ms] = rest.split(/[,.]/); return +h * 3600 + +m * 60 + +sec + +ms / 1000; };
  return text.replace(/\r/g, "").trim().split(/\n\s*\n/).filter(Boolean).map((block) => {
    const lines = block.split("\n");
    const tIdx = lines.findIndex((l) => l.includes("-->"));
    const [a, b] = lines[tIdx].split("-->").map((x) => x.trim());
    return { start: toSec(a), end: toSec(b), text: lines.slice(tIdx + 1).join("\n") };
  });
}

/**
 * Karaoke text for one cue: every word gets {\k<centiseconds>} so it changes from the secondary to the primary
 * colour exactly when it is spoken. Cue start/end times are unchanged. Returns null if the words don't line up.
 */
export function karaokeText(cue, words) {
  const tokens = cue.text.split(/(\s+)/);
  const ws = tokens.filter((x) => x.trim());
  const i0 = words.findIndex((w, i) => Math.abs(w.start - cue.start) < 0.002 && ws.every((x, k) => words[i + k]?.text === x));
  if (i0 < 0) return null;
  let at = cue.start, k = 0, out = "";
  for (const tok of tokens) {
    if (!tok.trim()) { out += tok.includes("\n") ? "\\N" : " "; continue; }
    const w = words[i0 + k++];
    const lead = Math.max(0, Math.round((w.start - at) * 100));
    const next = words[i0 + k]?.start ?? w.end;
    const dur = Math.max(1, Math.round((Math.min(next, cue.end) - w.start) * 100));
    out += (lead ? `{\\k${lead}}` : "") + `{\\k${dur}}` + tok.replace(/[{}]/g, "");
    at += (lead + dur) / 100;
  }
  return out;
}

/** ASS for burn-in, styled from the template's subtitle block (optional spoken-word highlight from word timings). */
export function toAss(cues, style, { width = 1080, height = 1920, words = null } = {}) {
  const s = { font: "Arial", size: 60, primary: "&H00FFFFFF", outline_colour: "&H00000000", back: "&H64000000", bold: 1, outline: 4, shadow: 1, margin_v: 480, margin_h: 80, border_style: 1, ...style };
  const kara = Boolean(s.karaoke && words?.length);
  const pre = s.blur ? `{\\blur${s.blur}}` : "";
  const body = (c) => (kara ? karaokeText(c, words) : null) ?? c.text.replace(/[{}]/g, "").replace(/\n/g, "\\N");
  const t = (x) => ts(x, ".").replace(/^0/, "").slice(0, -1); // H:MM:SS.cc
  return `[Script Info]\nScriptType: v4.00+\nPlayResX: ${width}\nPlayResY: ${height}\nWrapStyle: 2\n\n[V4+ Styles]\n` +
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n" +
    `Style: Sub,${s.font},${s.size},${s.primary},${kara ? (s.secondary ?? s.primary) : s.primary},${s.outline_colour},${s.back},${s.bold},0,0,0,100,100,0,0,${s.border_style},${s.outline},${s.shadow},2,${s.margin_h},${s.margin_h},${s.margin_v},1\n\n` +
    "[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n" +
    cues.map((c) => `Dialogue: 0,${t(c.start)},${t(c.end)},Sub,,0,0,0,,${pre}${body(c)}`).join("\n") + "\n";
}

/**
 * Check subtitles for mobile readability and (when word timings are given) sync with the voice.
 * Returns { result: pass|warn|fail, problems[], stats }.
 */
export function checkCues(cues, { rules = DEFAULT_RULES, videoDuration = null, words = null, source = null } = {}) {
  const problems = [];
  let worst = "pass";
  const flag = (level, msg) => { problems.push(`${level}: ${msg}`); if (level === "fail" || (level === "warn" && worst === "pass")) worst = level; };
  if (!cues.length) flag("fail", "no subtitle cues");
  if (source && source !== "voice-aligned") flag("fail", `subtitles are timed from "${source}", not from the recorded voice`);
  cues.forEach((c, i) => {
    const lines = c.text.split("\n");
    const dur = c.end - c.start;
    const chars = c.text.replace(/\n/g, " ").length;
    if (lines.length > rules.max_lines) flag("fail", `cue ${i + 1}: ${lines.length} lines (max ${rules.max_lines})`);
    lines.forEach((l) => { if (l.length > rules.max_chars_per_line) flag("fail", `cue ${i + 1}: line of ${l.length} chars (max ${rules.max_chars_per_line})`); });
    if (dur <= 0) flag("fail", `cue ${i + 1}: ends before it starts`);
    else if (dur < rules.min_duration_s) flag("warn", `cue ${i + 1}: on screen ${dur.toFixed(2)} s (min ${rules.min_duration_s})`);
    const cps = dur > 0 ? chars / dur : Infinity;
    if (cps > rules.max_cps_fail) flag("fail", `cue ${i + 1}: ${cps.toFixed(1)} chars/s (max ${rules.max_cps_fail})`);
    else if (cps > rules.max_cps_warn) flag("warn", `cue ${i + 1}: ${cps.toFixed(1)} chars/s (aim ≤ ${rules.max_cps_warn})`);
    if (i > 0 && c.start < cues[i - 1].end - 0.001) flag("fail", `cue ${i + 1}: overlaps cue ${i}`);
    if (videoDuration && c.end > videoDuration + 0.05) flag("fail", `cue ${i + 1}: ends after the video (${c.end.toFixed(2)} s > ${videoDuration} s)`);
  });
  let maxOffset = null;
  if (words?.length) {
    // Each cue should start when its first word is spoken.
    let wi = 0;
    maxOffset = 0;
    for (const c of cues) {
      const first = c.text.replace(/\n/g, " ").split(" ")[0];
      while (wi < words.length && words[wi].text !== first) wi++;
      if (wi >= words.length) { flag("fail", `cue text "${first}…" not found in aligned words`); break; }
      maxOffset = Math.max(maxOffset, Math.abs(c.start - words[wi].start));
      // Step past this cue's own words, so a common first word ("the", "you") in the next cue is matched to its own
      // occurrence, not an earlier one inside this cue.
      wi += Math.max(1, c.text.replace(/\n/g, " ").split(" ").filter(Boolean).length);
    }
    if (maxOffset > rules.sync_tolerance_s) flag("fail", `cue start up to ${maxOffset.toFixed(3)} s away from the spoken word (max ${rules.sync_tolerance_s})`);
  }
  return { result: worst, problems, stats: { cues: cues.length, max_sync_offset_s: maxOffset } };
}
