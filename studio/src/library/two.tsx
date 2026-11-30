// 2D / 2.5D components (DOM + SVG + CSS 3D transforms driven by the frame — no CSS transitions, no timers).
import React from "react";
import { AbsoluteFill, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { BRAND, C, F, SAFE } from "../lib/brand";
import { easeIn, easeInOut, easeOut, overshoot, prog, rand, sp, SPRING } from "../lib/time";

const ink = `5px solid ${C.ink}`;
const shadow = "10px 12px 0 rgba(26,24,20,0.10)";

/** Paper background: warm paper, drifting dot grid, small brand marks, grain (nothing is dead-still). */
export const Paper: React.FC<{ marks?: number; seed?: number }> = ({ marks = 26, seed = 3 }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: C.paper, overflow: "hidden" }}>
      <AbsoluteFill style={{ backgroundImage: `radial-gradient(${C.ink}17 1.4px, transparent 1.6px)`, backgroundSize: "18px 18px", backgroundPosition: `${(f * 0.12) % 18}px ${(f * 0.08) % 18}px` }} />
      {Array.from({ length: marks }, (_, i) => {
        const x = rand(seed * 31 + i) * 1080, y = rand(seed * 17 + i * 3) * 1920, s = 10 + rand(i + 9) * 8, c = [C.accent, ...BRAND][i % 4];
        return <div key={i} style={{ position: "absolute", left: x + Math.sin(f / 60 + i) * 6, top: y + Math.cos(f / 70 + i) * 6, width: s * 2, height: s * 2, opacity: 0.28, transform: `rotate(${rand(i) * 40}deg)` }}>
          <div style={{ position: "absolute", left: 0, top: s - 1.5, width: s * 2, height: 3, background: c, borderRadius: 2, transform: "rotate(45deg)" }} />
          <div style={{ position: "absolute", left: 0, top: s - 1.5, width: s * 2, height: 3, background: c, borderRadius: 2, transform: "rotate(-45deg)" }} />
        </div>;
      })}
      <AbsoluteFill style={{ opacity: 0.06, backgroundImage: "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence baseFrequency='0.9' numOctaves='2' seed='" + (Math.floor(f / 2) % 7) + "'/></filter><rect width='160' height='160' filter='url(%23n)'/></svg>\")" }} />
    </AbsoluteFill>
  );
};

/** Header row: // section label + live value (top, inside the safe area). */
export const Header: React.FC<{ left?: string; right?: string }> = ({ left, right }) => (
  <>
    {left && <div style={{ position: "absolute", left: SAFE, top: 140, fontFamily: F.ui, fontSize: 30, color: C.grey }}>{left}</div>}
    {right && <div style={{ position: "absolute", right: SAFE, top: 140, fontFamily: F.ui, fontSize: 30, color: C.accentText }}>{right}</div>}
  </>
);

export const Illustrative: React.FC = () => <div style={{ position: "absolute", left: SAFE, top: 1585, fontFamily: F.ui, fontSize: 28, color: C.grey }}>Illustrative</div>;

/** 8 · Kinetic headline captions: the narration's own words, revealed on their voice timings (mask slide-up),
 *  emphasis words in Satoshi Bold Italic accent; pages of ≤ 2 lines, measured by the browser (flex wrap). */
export type Word = { text: string; start: number; end: number };
export const KineticHeadline: React.FC<{ words: Word[]; emphasis?: string[]; top?: number; size?: number; from?: number }> = ({ words, emphasis = [], top = 300, size = 74, from = 0 }) => {
  const frame = useCurrentFrame(); const { fps } = useVideoConfig(); const t = frame / fps + from;
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9']/g, "");
  const em = new Set(emphasis.flatMap((e) => e.split(/\s+/).map(norm)));
  const pages: Word[][] = []; let cur: Word[] = []; let chars = 0;
  for (const w of words) { if (cur.length && (chars + w.text.length > 38)) { pages.push(cur); cur = []; chars = 0; } cur.push(w); chars += w.text.length + 1; if (/[.!?]$/.test(w.text)) { pages.push(cur); cur = []; chars = 0; } }
  if (cur.length) pages.push(cur);
  const page = pages.findLast((p) => t >= p[0].start - 0.05) ?? null;
  if (!page) return null;
  return (
    <div style={{ position: "absolute", left: SAFE, right: SAFE, top, display: "flex", flexWrap: "wrap", columnGap: size * 0.26, rowGap: size * 0.1, alignItems: "baseline" }}>
      {page.map((w, i) => {
        const p = prog(frame, fps, w.start - from - 0.04, w.start - from + 0.3, easeOut), e = em.has(norm(w.text));
        return <span key={i} style={{ display: "inline-block", overflow: "hidden", lineHeight: 1.12, paddingBottom: 6 }}>
          <span style={{ display: "inline-block", transform: `translateY(${(1 - p) * 100}%) rotate(${(1 - p) * 4}deg)`, fontFamily: e ? F.emph : F.caption, fontSize: e ? size * 1.08 : size, color: e ? C.accentText : C.ink }}>{w.text}</span>
        </span>;
      })}
    </div>
  );
};

/** Generic springy entrance wrapper (rise + scale + fade; optional exit). */
export const Enter: React.FC<{ t0: number; exit?: number; children: React.ReactNode; style?: React.CSSProperties; from?: number }> = ({ t0, exit, children, style, from = 90 }) => {
  const frame = useCurrentFrame(); const { fps } = useVideoConfig();
  const s = sp(frame, fps, t0), out = exit !== undefined ? prog(frame, fps, exit, exit + 0.4, easeIn) : 0;
  return <div style={{ position: "absolute", ...style, opacity: Math.min(1, s * 2) * (1 - out), transform: `translateY(${(1 - s) * from - out * 40}px) scale(${0.92 + 0.08 * s})` }}>{children}</div>;
};

const Skel: React.FC<{ w: number; h?: number; c?: string }> = ({ w, h = 18, c = C.skeleton }) => <div style={{ width: w, height: h, borderRadius: h / 2, background: c }} />;
export const Avatar: React.FC<{ tone: number; size?: number }> = ({ tone, size = 72 }) => <div style={{ width: size, height: size, borderRadius: size, background: BRAND[tone % 3], border: ink, flex: "none" }} />;
export const Chip: React.FC<{ text: string; colour?: string; size?: number }> = ({ text, colour = C.blue, size = 30 }) => <div style={{ fontFamily: F.ui, fontSize: size, padding: `${size * 0.25}px ${size * 0.7}px`, borderRadius: size, background: colour, border: `4px solid ${C.ink}`, color: C.ink, whiteSpace: "nowrap" }}>{text}</div>;

/** 2 · Animated CRM card: window with column headers and rows sliding in; one row highlighted. Generic labels only. */
export const CrmCard: React.FC<{ t0: number; title?: string; columns?: string[]; rows?: number; highlight?: number; x?: number; y?: number; w?: number }> = ({ t0, title = "Creamstack", columns = ["Name", "Role", "Company"], rows = 4, highlight = 1, x = SAFE, y = 600, w = 900 }) => {
  const frame = useCurrentFrame(); const { fps } = useVideoConfig();
  return (
    <Enter t0={t0} style={{ left: x, top: y, width: w }}>
      <div style={{ background: C.card, border: ink, borderRadius: 34, boxShadow: shadow, overflow: "hidden" }}>
        <div style={{ background: C.ink, color: "#fff", fontFamily: F.ui, fontSize: 34, padding: "22px 34px", display: "flex", gap: 14, alignItems: "center" }}>
          {[C.pink, C.yellow, C.blue].map((c, i) => <div key={i} style={{ width: 18, height: 18, borderRadius: 9, background: c }} />)}<span style={{ marginLeft: 16 }}>{title}</span>
        </div>
        <div style={{ display: "flex", padding: "18px 34px 6px 130px", gap: 0, fontFamily: F.ui, fontSize: 28, color: C.grey }}>{columns.map((c) => <div key={c} style={{ flex: 1 }}>{c}</div>)}</div>
        {Array.from({ length: rows }, (_, r) => {
          const p = prog(frame, fps, t0 + 0.45 + r * 0.2, t0 + 0.95 + r * 0.2, easeOut);
          return <div key={r} style={{ display: "flex", alignItems: "center", gap: 0, margin: "10px 24px", padding: "16px 10px", borderRadius: 22, border: `3px solid ${r === highlight && p > 0.9 ? C.accent : "#00000010"}`, background: r === highlight && p > 0.9 ? "#EAF4FF" : "#fff", opacity: p, transform: `translateX(${(1 - p) * 60}px)` }}>
            <div style={{ width: 96, display: "flex", justifyContent: "center" }}><Avatar tone={r} size={58} /></div>
            {columns.map((_, k) => <div key={k} style={{ flex: 1 }}><Skel w={[190, 150, 170][k % 3] - (r * 13) % 50} /></div>)}
          </div>;
        })}
      </div>
    </Enter>
  );
};

/** 3 · Lead profile card: avatar, skeleton name, labelled chips; a check stamp lands when `checkAt` is reached. */
export const LeadProfileCard: React.FC<{ t0: number; tone?: number; chips?: { text: string; colour?: string }[]; checkLabel?: string; checkAt?: number; x?: number; y?: number; w?: number; rot?: number }> = ({ t0, tone = 0, chips = [{ text: "Role", colour: C.blue }, { text: "Company", colour: C.yellow }], checkLabel, checkAt, x = SAFE, y = 700, w = 900, rot = 0 }) => {
  const frame = useCurrentFrame(); const { fps } = useVideoConfig();
  const c = checkAt !== undefined ? sp(frame, fps, checkAt, SPRING.pop) : 0;
  return (
    <Enter t0={t0} style={{ left: x, top: y, width: w }}>
      <div style={{ transform: `rotate(${rot}deg)`, background: C.card, border: ink, borderRadius: 34, boxShadow: shadow, padding: 34, display: "flex", gap: 30, alignItems: "center", position: "relative" }}>
        <Avatar tone={tone} size={120} />
        <div style={{ display: "flex", flexDirection: "column", gap: 16, flex: 1 }}>
          <Skel w={320} h={24} /><Skel w={220} />
          <div style={{ display: "flex", gap: 14, marginTop: 8 }}>{chips.map((ch, i) => { const p = sp(frame, fps, t0 + 0.4 + i * 0.2, SPRING.pop); return <div key={i} style={{ transform: `scale(${p})`, opacity: Math.min(1, p * 2) }}><Chip text={ch.text} colour={ch.colour} /></div>; })}</div>
        </div>
        {checkLabel && <div style={{ position: "absolute", right: -18, top: -26, transform: `scale(${c}) rotate(-8deg)`, background: C.ink, color: "#fff", fontFamily: F.ui, fontSize: 30, padding: "10px 22px", borderRadius: 30 }}>✓ {checkLabel}</div>}
      </div>
    </Enter>
  );
};

/** 6 · Card stacking / unstacking: N cards start as a neat stack and fan out into a column (or back). */
export const CardStack: React.FC<{ t0: number; fanAt: number; restackAt?: number; n?: number; x?: number; y?: number; w?: number }> = ({ t0, fanAt, restackAt, n = 4, x = SAFE + 40, y = 620, w = 820 }) => {
  const frame = useCurrentFrame(); const { fps } = useVideoConfig();
  const fan = prog(frame, fps, fanAt, fanAt + 0.8, easeInOut) * (1 - (restackAt !== undefined ? prog(frame, fps, restackAt, restackAt + 0.6, easeInOut) : 0));
  return (
    <>{Array.from({ length: n }, (_, i) => {
      const s = sp(frame, fps, t0 + i * 0.12, SPRING.heavy), k = n - 1 - i;
      const stackY = y + k * 14, fanY = y + i * 190 - 40;
      return <div key={i} style={{ position: "absolute", left: x + k * 10 * (1 - fan), top: stackY + (fanY - stackY) * fan + (1 - s) * 260, width: w, opacity: Math.min(1, s * 2), zIndex: i, transform: `rotate(${(k - 1.5) * 2.2 * (1 - fan)}deg)` }}>
        <div style={{ background: C.card, border: ink, borderRadius: 30, boxShadow: shadow, padding: "26px 30px", display: "flex", gap: 24, alignItems: "center" }}>
          <Avatar tone={i} size={84} /><div style={{ display: "flex", flexDirection: "column", gap: 14 }}><Skel w={300 - i * 20} h={22} /><Skel w={200} /></div>
        </div>
      </div>;
    })}</>
  );
};

/** 7 · Card flip with perspective: front face → back face at flipAt (rotateY 180° with a slight lift). */
export const CardFlip: React.FC<{ t0: number; flipAt: number; front: React.ReactNode; back: React.ReactNode; x?: number; y?: number; w?: number; h?: number }> = ({ t0, flipAt, front, back, x = SAFE + 60, y = 640, w = 780, h = 520 }) => {
  const frame = useCurrentFrame(); const { fps } = useVideoConfig();
  const s = sp(frame, fps, t0, SPRING.heavy), f = prog(frame, fps, flipAt, flipAt + 0.9, easeInOut);
  const face: React.CSSProperties = { position: "absolute", inset: 0, backfaceVisibility: "hidden", background: C.card, border: ink, borderRadius: 36, boxShadow: shadow, display: "flex", alignItems: "center", justifyContent: "center", padding: 40 };
  return (
    <div style={{ position: "absolute", left: x, top: y + (1 - s) * 200, width: w, height: h, perspective: 1600, opacity: Math.min(1, s * 2) }}>
      <div style={{ position: "absolute", inset: 0, transformStyle: "preserve-3d", transform: `translateZ(${Math.sin(f * Math.PI) * 120}px) rotateY(${f * 180}deg) rotateX(${Math.sin(f * Math.PI) * 6}deg)` }}>
        <div style={face}>{front}</div>
        <div style={{ ...face, transform: "rotateY(180deg)", background: "#EAF4FF" }}>{back}</div>
      </div>
    </div>
  );
};

/** 5 · Animated bar chart from VERIFIED data: bars grow with overshoot, values count up, source line shown. */
export const BarChart: React.FC<{ t0: number; data: { label: string; value: number; display?: string }[]; source: string; unit?: string; x?: number; y?: number; w?: number; h?: number }> = ({ t0, data, source, unit = "", x = SAFE, y = 620, w = 900, h = 760 }) => {
  const frame = useCurrentFrame(); const { fps } = useVideoConfig();
  const max = Math.max(...data.map((d) => d.value)), bw = (w - 120) / data.length;
  return (
    <Enter t0={t0} style={{ left: x, top: y, width: w, height: h }}>
      <div style={{ position: "relative", width: w, height: h, background: C.card, border: ink, borderRadius: 34, boxShadow: shadow }}>
        <div style={{ position: "absolute", left: 60, right: 60, bottom: 150, height: 4, background: C.ink, borderRadius: 2 }} />
        {data.map((d, i) => {
          const g = prog(frame, fps, t0 + 0.4 + i * 0.3, t0 + 1.4 + i * 0.3, overshoot), bh = (d.value / max) * (h - 330) * g;
          const shown = Math.round(d.value * Math.min(1, g));
          return <div key={i}>
            <div style={{ position: "absolute", left: 60 + i * bw + bw * 0.2, bottom: 152, width: bw * 0.6, height: Math.max(0, bh), background: BRAND[i % 3], border: ink, borderBottom: "none", borderRadius: "18px 18px 0 0" }} />
            <div style={{ position: "absolute", left: 60 + i * bw, width: bw, bottom: 170 + Math.max(0, bh), textAlign: "center", fontFamily: F.head, fontSize: 72, color: C.ink, opacity: Math.min(1, g * 3) }}>{d.display && g >= 0.999 ? d.display : shown.toLocaleString("en-IN")}{unit}</div>
            <div style={{ position: "absolute", left: 60 + i * bw, width: bw, bottom: 80, textAlign: "center", fontFamily: F.ui, fontSize: 32, color: C.ink }}>{d.label}</div>
          </div>;
        })}
        <div style={{ position: "absolute", left: 40, bottom: 26, fontFamily: F.body, fontSize: 28, color: C.grey }}>{source}</div>
      </div>
    </Enter>
  );
};

/** 10 · Automation workflow: nodes on a path; the connector draws on, a pulse travels, nodes light up in turn. */
export const Workflow: React.FC<{ t0: number; steps: { label: string; icon?: string }[]; x?: number; y?: number; gap?: number }> = ({ t0, steps, x = SAFE, y = 600, gap = 230 }) => {
  const frame = useCurrentFrame(); const { fps } = useVideoConfig();
  const L = (steps.length - 1) * gap, draw = prog(frame, fps, t0 + 0.3, t0 + 0.3 + steps.length * 0.45, easeInOut);
  const pulse = ((frame / fps - t0) % 2.2) / 2.2;
  return (
    <div style={{ position: "absolute", left: x, top: y, width: 900, height: L + 160 }}>
      <svg width={900} height={L + 160} style={{ position: "absolute", left: 0, top: 0 }}>
        <path d={`M 80 70 L 80 ${70 + L}`} stroke={C.accent} strokeWidth={8} strokeLinecap="round" fill="none" strokeDasharray={`${L} ${L}`} strokeDashoffset={L * (1 - draw)} />
        {draw >= 1 && <circle cx={80} cy={70 + L * pulse} r={14} fill={C.yellow} stroke={C.ink} strokeWidth={4} />}
      </svg>
      {steps.map((s, i) => {
        const on = prog(frame, fps, t0 + 0.3 + i * 0.45, t0 + 0.6 + i * 0.45, easeOut), p = sp(frame, fps, t0 + 0.2 + i * 0.45, SPRING.pop);
        return <div key={i} style={{ position: "absolute", left: 0, top: i * gap, display: "flex", alignItems: "center", gap: 34, opacity: Math.min(1, p * 2), transform: `translateX(${(1 - p) * 50}px)` }}>
          <div style={{ width: 140, height: 140, borderRadius: 70, background: on > 0.5 ? BRAND[i % 3] : C.card, border: ink, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: F.head, fontSize: 58, color: C.ink, boxShadow: shadow, flex: "none" }}>{s.icon ?? i + 1}</div>
          <div style={{ background: C.card, border: ink, borderRadius: 28, padding: "24px 32px", fontFamily: F.ui, fontSize: 40, color: C.ink, boxShadow: shadow, maxWidth: 640 }}>{s.label}</div>
        </div>;
      })}
    </div>
  );
};

/** 12 · Notification toasts sliding down from the top and stacking (generic UI text only). */
export const Notifications: React.FC<{ items: { t: number; text: string; tone?: number }[]; y?: number }> = ({ items, y = 520 }) => {
  const frame = useCurrentFrame(); const { fps } = useVideoConfig();
  return (<>{items.map((n, i) => {
    const s = sp(frame, fps, n.t, SPRING.pop), later = items.filter((m) => frame / fps >= m.t && m.t > n.t).length;
    return <div key={i} style={{ position: "absolute", left: SAFE, right: SAFE, top: y + later * 150 + (1 - s) * -220, opacity: Math.min(1, s * 2), transform: `scale(${1 - later * 0.03})` }}>
      <div style={{ background: C.card, border: ink, borderRadius: 32, boxShadow: shadow, padding: "26px 30px", display: "flex", gap: 24, alignItems: "center" }}>
        <div style={{ width: 70, height: 70, borderRadius: 20, background: BRAND[(n.tone ?? i) % 3], border: `4px solid ${C.ink}`, flex: "none" }} />
        <div style={{ fontFamily: F.ui, fontSize: 36, color: C.ink }}>{n.text}</div>
      </div>
    </div>;
  })}</>);
};

/** 14 · CTA: official logo (uniform scale) reveal, a button pressed by a cursor, gentle pulse. */
export const Cta: React.FC<{ t0: number; label: string; pressAt: number; logoW?: number; y?: number }> = ({ t0, label, pressAt, logoW = 620, y = 1180 }) => {
  const frame = useCurrentFrame(); const { fps } = useVideoConfig();
  const lp = prog(frame, fps, t0, t0 + 0.6, easeOut), b = sp(frame, fps, t0 + 0.35, SPRING.pop);
  const press = frame / fps > pressAt && frame / fps < pressAt + 0.25 ? 0.93 : 1;
  const cur = prog(frame, fps, t0 + 0.4, pressAt, easeInOut);
  return (
    <>
      <div style={{ position: "absolute", left: (1080 - logoW) / 2, top: y, width: logoW * lp, overflow: "hidden" }}>
        <Img src={staticFile("brand/logo.png")} style={{ width: logoW, height: "auto", display: "block" }} />
      </div>
      <div style={{ position: "absolute", left: 540 - 180, top: y + 150, width: 360, transform: `scale(${b * press})`, opacity: Math.min(1, b * 2) }}>
        <div style={{ background: C.yellow, border: ink, borderRadius: 60, boxShadow: shadow, padding: "26px 0", textAlign: "center", fontFamily: F.ui, fontSize: 52, color: C.ink }}>{label}</div>
      </div>
      <svg width={70} height={90} style={{ position: "absolute", left: interpolate(cur, [0, 1], [900, 590]), top: interpolate(cur, [0, 1], [y + 420, y + 205]), opacity: cur > 0 ? 1 : 0 }}>
        <path d="M5 5 L5 70 L22 55 L34 82 L46 76 L34 50 L58 50 Z" fill="#fff" stroke={C.ink} strokeWidth={4} strokeLinejoin="round" />
      </svg>
    </>
  );
};

/** 11 · Cinematic transitions (overlays drawn at a scene boundary). */
export const DiagonalWipe: React.FC<{ at: number; dur?: number; colour?: string }> = ({ at, dur = 0.55, colour = C.blue }) => {
  const frame = useCurrentFrame(); const { fps } = useVideoConfig(); const p = prog(frame, fps, at - dur / 2, at + dur / 2, easeInOut);
  if (p <= 0 || p >= 1) return null;
  const x = -1300 + p * 3100;
  return <div style={{ position: "absolute", left: x, top: -200, width: 1100, height: 2400, background: colour, transform: "rotate(18deg)" }} />;
};
export const Blinds: React.FC<{ at: number; dur?: number; bars?: number }> = ({ at, dur = 0.5, bars = 10 }) => {
  const frame = useCurrentFrame(); const { fps } = useVideoConfig(); const t = frame / fps;
  if (t < at - dur / 2 || t > at + dur / 2) return null;
  return <>{Array.from({ length: bars }, (_, i) => { const p = Math.min(1, Math.max(0, ((t - (at - dur / 2)) / dur) * 1.25 - (i / bars) * 0.25)); const q = (p < 0.5 ? easeInOut(p * 2) : 1 - easeInOut((p - 0.5) * 2)) * 0.86; const bh = 1920 / bars; return <div key={i} style={{ position: "absolute", left: 0, width: 1080, top: i * bh + (bh * (1 - q)) / 2, height: bh * q, background: C.ink }} />; })}</>;
};
/** Zoom-through: the outgoing scene scales up and fades as the incoming scene settles from 1.08 → 1. */
export const zoomThrough = (frame: number, fps: number, at: number, dur = 0.6) => {
  const p = prog(frame, fps, at - dur / 2, at + dur / 2, easeInOut);
  return { out: { transform: `scale(${1 + p * 0.25})`, opacity: 1 - p }, in: { transform: `scale(${1.08 - 0.08 * p})`, opacity: p } };
};
