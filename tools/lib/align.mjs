// Align the approved script's words to word timestamps recognised from the owner's recorded voice.
// Subtitle TEXT always comes from the approved script; TIMING comes from the real voice.

/** Lower-case, strip punctuation and possessive/curly quotes for matching. */
export function norm(w) {
  // Unicode-aware: keeps letters, combining marks (e.g. Tamil vowel signs) and digits from any script.
  return String(w).toLowerCase().replace(/[’‘]/g, "'").replace(/'s$/, "").replace(/[^\p{L}\p{M}\p{N}']/gu, "").replace(/'/g, "");
}

function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** Similar enough to count as the same spoken word (handles small recognition slips, e.g. "creamstacks"). */
export function similar(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  const max = Math.max(a.length, b.length);
  return max >= 4 && editDistance(a, b) <= (max >= 8 ? 2 : 1);
}

/**
 * Global alignment (Needleman–Wunsch) of script tokens to recognised words.
 * @param {string[]} scriptWords  words as written in the approved script (punctuation kept)
 * @param {{word:string,start:number,end:number}[]} heard  recognised words with times in seconds
 * @returns {{ words: {text,start,end,matched:boolean}[], coverage:number, extra:string[] }}
 */
export function alignScript(scriptWords, heard) {
  // Script words may be strings or { text, beat }. Hyphenated words ("decision-makers") are matched part by part,
  // because recognisers usually return them as separate words.
  const items = scriptWords.map((w) => (typeof w === "string" ? { text: w } : w));
  const owner = [];
  const S = [];
  items.forEach((it, i) => {
    const parts = it.text.split(/[-–—]/).map(norm).filter(Boolean);
    for (const p of parts.length ? parts : [norm(it.text)]) { S.push(p); owner.push(i); }
  });
  // Recognisers may also return a hyphenated word joined ("decisionmakers"): split such tokens into the parts,
  // sharing the token's time in proportion to the parts' lengths.
  const joined = new Map();
  for (const it of items) {
    const parts = it.text.split(/[-–—]/).map(norm).filter(Boolean);
    if (parts.length > 1) joined.set(parts.join(""), parts);
  }
  heard = heard.flatMap((h) => {
    const parts = joined.get(norm(h.word));
    if (!parts) return [h];
    const total = parts.join("").length;
    let t = h.start;
    return parts.map((p) => { const d = ((h.end - h.start) * p.length) / total; const o = { word: p, start: t, end: t + d }; t += d; return o; });
  });
  // …and may split a compound brand word ("Creamstack" → "cream" "stack"): merge two consecutive heard words
  // when together they form a script word that neither forms alone.
  // (Hyphenated script words are matched part by part above, so they are excluded here.)
  const scriptNorms = new Set(items.filter((it) => !/[-–—]/.test(it.text)).map((it) => norm(it.text)));
  const merged = [];
  for (let j = 0; j < heard.length; j++) {
    const a = heard[j], b = heard[j + 1];
    if (b && !scriptNorms.has(norm(a.word)) && scriptNorms.has(norm(a.word) + norm(b.word))) {
      merged.push({ word: a.word + b.word, start: a.start, end: b.end });
      j++;
    } else merged.push(a);
  }
  heard = merged;
  const Hn = heard.map((h) => norm(h.word));
  const n = S.length, m = Hn.length;
  const score = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  const back = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1)); // 1 diag, 2 up (skip script), 3 left (skip heard)
  const GAP = -1;
  for (let i = 1; i <= n; i++) { score[i][0] = i * GAP; back[i][0] = 2; }
  for (let j = 1; j <= m; j++) { score[0][j] = j * GAP; back[0][j] = 3; }
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const diag = score[i - 1][j - 1] + (similar(S[i - 1], Hn[j - 1]) ? 2 : -1);
      const up = score[i - 1][j] + GAP, left = score[i][j - 1] + GAP;
      const best = Math.max(diag, up, left);
      score[i][j] = best;
      back[i][j] = best === diag ? 1 : best === up ? 2 : 3;
    }
  }
  const match = new Array(n).fill(-1);
  const extra = [];
  for (let i = n, j = m; i > 0 || j > 0;) {
    const b = i > 0 && j > 0 ? back[i][j] : i > 0 ? 2 : 3;
    if (b === 1) { if (similar(S[i - 1], Hn[j - 1])) match[i - 1] = j - 1; else extra.unshift(heard[j - 1].word); i--; j--; }
    else if (b === 2) i--;
    else { extra.unshift(heard[j - 1].word); j--; }
  }
  // Timing: matched words use the voice timestamps (first..last matched part); unmatched words are interpolated.
  const words = items.map((it) => ({ ...it, start: null, end: null, matched: false }));
  match.forEach((j, k) => {
    if (j < 0) return;
    const w = words[owner[k]];
    w.start = w.matched ? Math.min(w.start, heard[j].start) : heard[j].start;
    w.end = w.matched ? Math.max(w.end, heard[j].end) : heard[j].end;
    w.matched = true;
  });
  for (let i = 0; i < words.length; i++) {
    if (words[i].matched) continue;
    let p = i - 1; while (p >= 0 && !words[p].matched) p--;
    let q = i + 1; while (q < words.length && !words[q].matched) q++;
    const t0 = p >= 0 ? words[p].end : (q < words.length ? Math.max(0, words[q].start - 0.4) : 0);
    const t1 = q < words.length ? words[q].start : t0 + 0.4 * (q - p - 1);
    const slots = q - p - 1, k = i - p;
    words[i].start = t0 + ((t1 - t0) * (k - 1)) / slots;
    words[i].end = t0 + ((t1 - t0) * k) / slots;
  }
  const matched = words.filter((w) => w.matched).length;
  return { words, coverage: words.length ? matched / words.length : 0, extra };
}

/** Split the approved script into words, keeping punctuation attached (for display). */
export function scriptToWords(script) {
  return script.result.beats.flatMap((b) => String(b.voiceover ?? "").split(/\s+/).filter(Boolean));
}

/** Words from an AI-voice manifest (tools/ai_voice.py): display text per segment, scene number as the beat. */
export function voiceManifestToBeatWords(manifest) {
  return manifest.scenes.flatMap((sc) => sc.segments.flatMap((seg) => String(seg.text).split(/\s+/).filter(Boolean).map((text) => ({ text, beat: sc.n, lang: seg.lang }))));
}

/** Like scriptToWords, with the beat number of each word (used to re-time scenes to the voice). */
export function scriptToBeatWords(script) {
  return script.result.beats.flatMap((b, i) => String(b.voiceover ?? "").split(/\s+/).filter(Boolean).map((text) => ({ text, beat: b.n ?? i + 1 })));
}
