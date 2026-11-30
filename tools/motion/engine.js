// Editorial motion-graphics engine (runs inside a headless browser, Canvas 2D; no dependencies).
// A Reel is a pure function of time: MOTION.frame(i) draws frame i. Scenes hold components; every component takes
// t0 / dur (scene-relative seconds), x / y / scale, ease and style, and may declare a sound event (sfx).
// Text drawn by components comes from the spec, which Node validates against the approved script before rendering.
(function () {
  "use strict";
  const TAU = Math.PI * 2;
  // ------------------------------------------------------------------------------------------------------- easing
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const E = {
    linear: (p) => p,
    inCubic: (p) => p * p * p,
    outCubic: (p) => 1 - Math.pow(1 - p, 3),
    inOutCubic: (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
    outQuint: (p) => 1 - Math.pow(1 - p, 5),
    outBack: (p) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2); },
    outBackSoft: (p) => { const c1 = 1.1, c3 = c1 + 1; return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2); },
    outElastic: (p) => (p === 0 || p === 1 ? p : Math.pow(2, -10 * p) * Math.sin((p * 10 - 0.75) * (TAU / 3)) + 1),
  };
  const ease = (name) => E[name] ?? E.outCubic;
  /** Progress of a component: 0 before t0, eased 0..1 during dur, 1 after. */
  const prog = (t, t0, dur, e = "outCubic") => ease(e)(clamp((t - t0) / Math.max(dur, 1e-6)));
  /** Damped oscillation for swinging / settling things (pendulums, springs). */
  const damped = (t, amp, freq = 1.6, damp = 3.2) => (t < 0 ? 0 : amp * Math.exp(-damp * t) * Math.cos(TAU * freq * t));
  // Deterministic noise (same frame → same pixels).
  const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const rng = (seed) => { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };

  let S = null, ctx = null, canvas = null, env = null;
  const events = [];

  // ------------------------------------------------------------------------------------------------- drawing kit
  /** Hand-drawn closed path: points around a rounded rectangle, gently jittered ("boil" at 8 fps). */
  function roughRect(x, y, w, h, r, seed, t, amp) {
    const pts = [];
    const step = 26, boil = Math.floor(t * 8);
    const corner = (cx, cy, a0) => { for (let k = 0; k <= 4; k++) { const a = a0 + (k / 4) * (Math.PI / 2); pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } };
    const edge = (x0, y0, x1, y1) => { const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / step)); for (let k = 1; k < n; k++) pts.push([x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n]); };
    corner(x + w - r, y + r, -Math.PI / 2); edge(x + w, y + r, x + w, y + h - r);
    corner(x + w - r, y + h - r, 0); edge(x + w - r, y + h, x + r, y + h);
    corner(x + r, y + h - r, Math.PI / 2); edge(x, y + h - r, x, y + r);
    corner(x + r, y + r, Math.PI); edge(x + r, y, x + w - r, y);
    return pts.map(([px, py], i) => [px + (hash(seed * 31 + i * 7 + boil * 101) - 0.5) * amp, py + (hash(seed * 17 + i * 13 + boil * 103) - 0.5) * amp]);
  }
  function roughCircle(cx, cy, r, seed, t, amp) {
    const n = Math.max(12, Math.round((TAU * r) / 22)), boil = Math.floor(t * 8), pts = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU; const j = (hash(seed * 29 + i * 11 + boil * 97) - 0.5) * amp; pts.push([cx + Math.cos(a) * (r + j), cy + Math.sin(a) * (r + j)]); }
    return pts;
  }
  function tracePts(pts, closed = true) {
    ctx.beginPath();
    const n = pts.length;
    if (!closed) { ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < n; i++) ctx.lineTo(pts[i][0], pts[i][1]); return; }
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let m = mid(pts[n - 1], pts[0]);
    ctx.moveTo(m[0], m[1]);
    for (let i = 0; i < n; i++) { const nx = mid(pts[i], pts[(i + 1) % n]); ctx.quadraticCurveTo(pts[i][0], pts[i][1], nx[0], nx[1]); }
    ctx.closePath();
  }
  const pathLen = (pts, closed) => { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (closed) L += Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]); return L; };
  let halftone = null;
  function halftonePattern() {
    if (halftone) return halftone;
    const c = new OffscreenCanvas(9, 9), x = c.getContext("2d");
    x.fillStyle = S.theme.ink; x.globalAlpha = 0.62; x.beginPath(); x.arc(4.5, 4.5, 1.7, 0, TAU); x.fill();
    halftone = ctx.createPattern(c, "repeat");
    return halftone;
  }
  /**
   * Ink object: halftone shadow + fill + hand-drawn outline. draw = 0..1 draws the outline on (stroke reveal),
   * fill fades in after half of the stroke.
   */
  function inkShape(pts, { fill, stroke, lw = 5, shadow = 12, draw = 1, alpha = 1, dashed = false } = {}) {
    const th = S.theme;
    ctx.save(); ctx.globalAlpha *= alpha;
    if (shadow && draw >= 1) { ctx.save(); ctx.translate(shadow, shadow); tracePts(pts); ctx.fillStyle = halftonePattern(); ctx.fill(); ctx.restore(); }
    if (fill && draw > 0.4) { ctx.save(); ctx.globalAlpha *= clamp((draw - 0.4) / 0.6); tracePts(pts); ctx.fillStyle = fill; ctx.fill(); ctx.restore(); }
    if (lw) {
      tracePts(pts); ctx.lineWidth = lw; ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.strokeStyle = stroke ?? th.ink;
      if (draw < 1) { const L = pathLen(pts, true); ctx.setLineDash([L * draw, L + 10]); } else if (dashed) ctx.setLineDash([18, 14]);
      ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.restore();
  }
  const font = (role, size) => `${size}px "${S.theme.fonts[role] ?? S.theme.fonts.ui}"`;
  function text(str, x, y, { role = "ui", size = 34, colour, align = "left", alpha = 1, baseline = "alphabetic" } = {}) {
    ctx.save(); ctx.globalAlpha *= alpha; ctx.font = font(role, size); ctx.fillStyle = colour ?? S.theme.ink; ctx.textAlign = align; ctx.textBaseline = baseline; ctx.fillText(str, x, y); ctx.restore();
  }
  const measure = (str, role, size) => { ctx.save(); ctx.font = font(role, size); const w = ctx.measureText(str).width; ctx.restore(); return w; };
  const colour = (c) => (c && S.theme.named?.[c]) ?? c;
  /** Common transform: position, scale (with optional pop-in), rotation, alpha. */
  function withT(c, tl, fn) {
    const enter = c.enter ?? "pop";
    const d = c.dur ?? 0.5;
    let sc = c.scale ?? 1, dx = 0, dy = 0, a = 1, rot = (c.rotate ?? 0) * (Math.PI / 180);
    const p = clamp(tl / d);
    if (enter === "pop") { sc *= ease(c.ease ?? "outBack")(p); a = clamp(p * 3); }
    else if (enter === "drop") { dy = -(c.from ?? 260) * (1 - ease(c.ease ?? "outBack")(p)); a = clamp(p * 4); }
    else if (enter === "rise") { dy = (c.from ?? 120) * (1 - ease(c.ease ?? "outCubic")(p)); a = clamp(p * 2.5); }
    else if (enter === "slideLeft") { dx = (c.from ?? 700) * (1 - ease(c.ease ?? "outCubic")(p)); }
    else if (enter === "slideRight") { dx = -(c.from ?? 700) * (1 - ease(c.ease ?? "outCubic")(p)); }
    else if (enter === "fade") { a = ease(c.ease ?? "outCubic")(p); }
    if (c.move) { // keyframes [scene time, dx, dy]: position over time, eased between keys
      const st = tl + (c.t0 ?? 0); let mx = 0, my = 0;
      for (let k = 0; k < c.move.length; k++) {
        const [ta, xa, ya] = c.move[k], nx = c.move[k + 1];
        if (st >= ta) { if (nx && st < nx[0]) { const q = E.inOutCubic((st - ta) / (nx[0] - ta)); mx = xa + (nx[1] - xa) * q; my = ya + (nx[2] - ya) * q; } else { mx = xa; my = ya; } }
      }
      dx += mx; dy += my;
    }
    if (c.swing) rot += damped(tl, (c.swing * Math.PI) / 180, c.swingFreq ?? 1.3, c.swingDamp ?? 2.2);
    if (c.float) dy += Math.sin((TAU * (tl + (c.phase ?? 0))) / (c.floatPeriod ?? 3)) * c.float;
    if (c.react) for (const r of [].concat(c.react)) { // reactions after entrance: hop / nod / shake / pulse
      const rt = tl - (r.t - (c.t0 ?? 0));
      if (rt > 0 && rt < (r.dur ?? 0.5)) {
        const q = rt / (r.dur ?? 0.5);
        if (r.type === "hop") dy -= Math.sin(q * Math.PI) * (r.amp ?? 30);
        if (r.type === "nod") rot += Math.sin(q * TAU) * 0.08;
        if (r.type === "shake") dx += Math.sin(q * TAU * 3) * (r.amp ?? 10) * (1 - q);
        if (r.type === "pulse") sc *= 1 + Math.sin(q * Math.PI) * (r.amp ?? 0.08);
        if (r.type === "tilt") rot += Math.sin(q * Math.PI) * ((r.deg ?? 8) * Math.PI / 180);
      } else if (rt >= (r.dur ?? 0.5) && r.type === "drop") { dy += Math.min(1, (rt - (r.dur ?? 0.5)) / 0.4) ** 2 * 900; rot += 0.3 * Math.min(1, rt); }
    }
    let exitA = 1;
    if (c.out !== undefined) { const q = clamp((tl - (c.out - (c.t0 ?? 0))) / 0.3); exitA = 1 - E.inCubic(q); if (c.exit === "shrink") sc *= 1 - 0.6 * E.inCubic(q); if (c.exit === "slideOut") dx -= 900 * E.inCubic(q); }
    if (exitA <= 0) return;
    const [px, py] = c.pivot ?? [0, 0];
    ctx.save();
    ctx.translate(c.x + dx, c.y + dy); ctx.translate(px, py); ctx.rotate(rot); ctx.scale(sc, sc); ctx.translate(-px, -py);
    ctx.globalAlpha *= a * exitA * (c.alpha ?? 1);
    fn(tl);
    ctx.restore();
  }

  // ---------------------------------------------------------------------------------------------------- icons
  const ICONS = {
    heart(s, col) { ctx.beginPath(); ctx.moveTo(0, s * 0.35); ctx.bezierCurveTo(-s * 0.9, -s * 0.25, -s * 0.35, -s * 0.85, 0, -s * 0.3); ctx.bezierCurveTo(s * 0.35, -s * 0.85, s * 0.9, -s * 0.25, 0, s * 0.35); ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = S.theme.ink; ctx.stroke(); },
    flame(s, col) { ctx.beginPath(); ctx.moveTo(0, -s * 0.6); ctx.bezierCurveTo(s * 0.55, -s * 0.1, s * 0.45, s * 0.5, 0, s * 0.5); ctx.bezierCurveTo(-s * 0.45, s * 0.5, -s * 0.55, 0, -s * 0.1, -s * 0.25); ctx.bezierCurveTo(-s * 0.05, -s * 0.05, s * 0.05, -s * 0.3, 0, -s * 0.6); ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = S.theme.ink; ctx.stroke(); },
    bulb(s, col) { ctx.beginPath(); ctx.arc(0, -s * 0.12, s * 0.38, 0, TAU); ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = S.theme.ink; ctx.stroke(); ctx.fillStyle = S.theme.ink; ctx.fillRect(-s * 0.16, s * 0.28, s * 0.32, s * 0.16); },
    chart(s, col) { ctx.lineWidth = 5; ctx.strokeStyle = S.theme.ink; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(-s * 0.45, s * 0.35); ctx.lineTo(-s * 0.1, -s * 0.05); ctx.lineTo(s * 0.12, s * 0.15); ctx.lineTo(s * 0.45, -s * 0.35); ctx.stroke(); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(s * 0.45, -s * 0.35, s * 0.1, 0, TAU); ctx.fill(); },
    question(s, col) { text("?", 0, s * 0.32, { role: "head", size: s * 0.95, colour: col, align: "center" }); },
    check(s, col) { ctx.lineWidth = 6; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = col; ctx.beginPath(); ctx.moveTo(-s * 0.3, 0); ctx.lineTo(-s * 0.08, s * 0.22); ctx.lineTo(s * 0.32, -s * 0.22); ctx.stroke(); },
    link(s, col) { ctx.lineWidth = 6; ctx.strokeStyle = col; for (const k of [-1, 1]) { ctx.save(); ctx.translate(k * s * 0.17, -k * s * 0.17); ctx.rotate(-Math.PI / 4); ctx.beginPath(); ctx.roundRect(-s * 0.3, -s * 0.13, s * 0.6, s * 0.26, s * 0.13); ctx.stroke(); ctx.restore(); } },
    magnifier(s, col) { ctx.lineWidth = 6; ctx.strokeStyle = col; ctx.lineCap = "round"; ctx.beginPath(); ctx.arc(-s * 0.08, -s * 0.08, s * 0.3, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.moveTo(s * 0.14, s * 0.14); ctx.lineTo(s * 0.42, s * 0.42); ctx.stroke(); },
    cursor(s) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, s * 0.9); ctx.lineTo(s * 0.24, s * 0.68); ctx.lineTo(s * 0.4, s * 1.0); ctx.lineTo(s * 0.52, s * 0.94); ctx.lineTo(s * 0.37, s * 0.63); ctx.lineTo(s * 0.68, s * 0.63); ctx.closePath(); ctx.fillStyle = "#FFFFFF"; ctx.fill(); ctx.lineWidth = 4; ctx.lineJoin = "round"; ctx.strokeStyle = S.theme.ink; ctx.stroke(); },
  };
  Object.assign(ICONS, {
    building(s, col) { ctx.lineWidth = 4; ctx.strokeStyle = S.theme.ink; ctx.fillStyle = col; ctx.beginPath(); ctx.rect(-s * 0.3, -s * 0.4, s * 0.6, s * 0.8); ctx.fill(); ctx.stroke(); ctx.fillStyle = "#FFFFFF"; for (let r = 0; r < 3; r++) for (let k = 0; k < 2; k++) { ctx.beginPath(); ctx.rect(-s * 0.2 + k * s * 0.24, -s * 0.3 + r * s * 0.22, s * 0.14, s * 0.12); ctx.fill(); ctx.lineWidth = 2; ctx.stroke(); } },
    person(s, col) { ctx.lineWidth = 4; ctx.strokeStyle = S.theme.ink; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, -s * 0.18, s * 0.2, 0, TAU); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.ellipse(0, s * 0.32, s * 0.34, s * 0.24, 0, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); },
    people(s, col) { for (const [dx, k] of [[-s * 0.26, 0.8], [s * 0.26, 0.8], [0, 1]]) { ctx.save(); ctx.translate(dx, k === 1 ? s * 0.05 : -s * 0.02); ICONS.person(s * 0.6 * k, col); ctx.restore(); } },
    target(s, col) { for (const [r, c] of [[0.45, "#FFFFFF"], [0.3, col], [0.14, "#FFFFFF"]]) { ctx.beginPath(); ctx.arc(0, 0, s * r, 0, TAU); ctx.fillStyle = c; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = S.theme.ink; ctx.stroke(); } },
    cluster(s, col) { for (const [x, y] of [[-0.2, -0.12], [0.2, -0.12], [0, 0.2]]) { ctx.beginPath(); ctx.arc(x * s, y * s, s * 0.16, 0, TAU); ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = S.theme.ink; ctx.stroke(); } },
    flag(s, col) { ctx.lineWidth = 5; ctx.strokeStyle = S.theme.ink; ctx.beginPath(); ctx.moveTo(-s * 0.25, s * 0.45); ctx.lineTo(-s * 0.25, -s * 0.45); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-s * 0.25, -s * 0.45); ctx.lineTo(s * 0.35, -s * 0.3); ctx.lineTo(-s * 0.25, -s * 0.12); ctx.closePath(); ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 4; ctx.stroke(); },
  });
  Object.assign(ICONS, { // contact-method icons (generic shapes; no third-party logos)
    mail(s, col) { ctx.lineWidth = 4; ctx.lineJoin = "round"; ctx.strokeStyle = S.theme.ink; ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(-s * 0.42, -s * 0.3, s * 0.84, s * 0.6, s * 0.08); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-s * 0.4, -s * 0.26); ctx.lineTo(0, s * 0.06); ctx.lineTo(s * 0.4, -s * 0.26); ctx.stroke(); },
    phone(s, col) { ctx.lineWidth = 4; ctx.lineJoin = "round"; ctx.strokeStyle = S.theme.ink; ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(-s * 0.24, -s * 0.44, s * 0.48, s * 0.88, s * 0.1); ctx.fill(); ctx.stroke(); ctx.fillStyle = "#FFFFFF"; ctx.beginPath(); ctx.roundRect(-s * 0.16, -s * 0.32, s * 0.32, s * 0.52, s * 0.04); ctx.fill(); ctx.lineWidth = 3; ctx.stroke(); ctx.fillStyle = S.theme.ink; ctx.beginPath(); ctx.arc(0, s * 0.32, s * 0.05, 0, TAU); ctx.fill(); },
  });
  Object.assign(ICONS, { // campaign 2026-12 icons and shapes (generic; no third-party logos)
    shield(s, col) { ctx.lineWidth = 4; ctx.lineJoin = "round"; ctx.strokeStyle = S.theme.ink; ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, -s * 0.45); ctx.lineTo(s * 0.38, -s * 0.3); ctx.bezierCurveTo(s * 0.38, s * 0.12, s * 0.2, s * 0.34, 0, s * 0.46); ctx.bezierCurveTo(-s * 0.2, s * 0.34, -s * 0.38, s * 0.12, -s * 0.38, -s * 0.3); ctx.closePath(); ctx.fill(); ctx.stroke(); ICONS.check(s * 0.7, "#FFFFFF"); },
    coin(s, col) { ctx.lineWidth = 4; ctx.strokeStyle = S.theme.ink; for (let k = 3; k >= 0; k--) { const y = s * 0.3 - k * s * 0.16; ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(0, y, s * 0.4, s * 0.14, 0, 0, Math.PI); ctx.lineTo(-s * 0.4, y - s * 0.08); ctx.ellipse(0, y - s * 0.08, s * 0.4, s * 0.14, 0, Math.PI, 0, true); ctx.closePath(); ctx.fill(); ctx.stroke(); } ctx.fillStyle = "#FFFFFF"; ctx.beginPath(); ctx.ellipse(0, s * 0.3 - 3 * s * 0.16 - s * 0.08, s * 0.4, s * 0.14, 0, 0, TAU); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.ellipse(0, s * 0.3 - 3 * s * 0.16 - s * 0.08, s * 0.26, s * 0.08, 0, 0, TAU); ctx.lineWidth = 3; ctx.stroke(); },
    warning(s, col) { ctx.lineWidth = 4; ctx.lineJoin = "round"; ctx.strokeStyle = S.theme.ink; ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, -s * 0.42); ctx.lineTo(s * 0.46, s * 0.38); ctx.lineTo(-s * 0.46, s * 0.38); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.fillStyle = S.theme.ink; ctx.beginPath(); ctx.roundRect(-s * 0.04, -s * 0.16, s * 0.08, s * 0.32, s * 0.03); ctx.fill(); ctx.beginPath(); ctx.arc(0, s * 0.26, s * 0.05, 0, TAU); ctx.fill(); },
    pen(s, col) { ctx.save(); ctx.rotate(-Math.PI / 4); ctx.lineWidth = 4; ctx.lineJoin = "round"; ctx.strokeStyle = S.theme.ink; ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(-s * 0.1, -s * 0.46, s * 0.2, s * 0.66, s * 0.04); ctx.fill(); ctx.stroke(); ctx.fillStyle = "#FFFFFF"; ctx.beginPath(); ctx.moveTo(-s * 0.1, s * 0.2); ctx.lineTo(s * 0.1, s * 0.2); ctx.lineTo(0, s * 0.46); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); },
    clock(s, col) { ctx.lineWidth = 4; ctx.strokeStyle = S.theme.ink; ctx.fillStyle = "#FFFFFF"; ctx.beginPath(); ctx.arc(0, 0, s * 0.42, 0, TAU); ctx.fill(); ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = 6; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -s * 0.28); ctx.moveTo(0, 0); ctx.lineTo(s * 0.2, s * 0.08); ctx.stroke(); ctx.fillStyle = S.theme.ink; ctx.beginPath(); ctx.arc(0, 0, s * 0.05, 0, TAU); ctx.fill(); },
    calendar(s, col) { ctx.lineWidth = 4; ctx.lineJoin = "round"; ctx.strokeStyle = S.theme.ink; ctx.fillStyle = "#FFFFFF"; ctx.beginPath(); ctx.roundRect(-s * 0.4, -s * 0.34, s * 0.8, s * 0.74, s * 0.08); ctx.fill(); ctx.stroke(); ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(-s * 0.4, -s * 0.34, s * 0.8, s * 0.2, [s * 0.08, s * 0.08, 0, 0]); ctx.fill(); ctx.stroke(); ctx.fillStyle = S.theme.ink; for (let r = 0; r < 2; r++) for (let k = 0; k < 3; k++) ctx.fillRect(-s * 0.26 + k * s * 0.2, -s * 0.02 + r * s * 0.18, s * 0.12, s * 0.1); ctx.lineWidth = 5; ctx.lineCap = "round"; for (const x of [-0.2, 0.2]) { ctx.beginPath(); ctx.moveTo(x * s, -s * 0.44); ctx.lineTo(x * s, -s * 0.26); ctx.stroke(); } },
    network(s, col) { const pts = [[0, -s * 0.3], [-s * 0.32, s * 0.22], [s * 0.32, s * 0.22]]; ctx.lineWidth = 4; ctx.strokeStyle = S.theme.ink; ctx.beginPath(); ctx.moveTo(...pts[0]); ctx.lineTo(...pts[1]); ctx.lineTo(...pts[2]); ctx.closePath(); ctx.stroke(); for (const [x, y] of pts) { ctx.beginPath(); ctx.arc(x, y, s * 0.13, 0, TAU); ctx.fillStyle = col; ctx.fill(); ctx.stroke(); } },
    composer(s, col) { ctx.lineWidth = 4; ctx.lineJoin = "round"; ctx.strokeStyle = S.theme.ink; ctx.fillStyle = "#FFFFFF"; ctx.beginPath(); ctx.roundRect(-s * 0.46, -s * 0.34, s * 0.92, s * 0.68, s * 0.08); ctx.fill(); ctx.stroke(); ctx.fillStyle = "#D9DEE7"; for (const [y, w] of [[-0.2, 0.62], [-0.06, 0.74], [0.08, 0.5]]) { ctx.beginPath(); ctx.roundRect(-s * 0.36, y * s, w * s, s * 0.07, s * 0.035); ctx.fill(); } ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(s * 0.1, s * 0.18, s * 0.28, s * 0.1, s * 0.05); ctx.fill(); ctx.lineWidth = 3; ctx.stroke(); },
    funnel(s, col) { ctx.lineWidth = 4; ctx.lineJoin = "round"; ctx.strokeStyle = S.theme.ink; ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(-s * 0.46, -s * 0.36); ctx.lineTo(s * 0.46, -s * 0.36); ctx.lineTo(s * 0.1, s * 0.06); ctx.lineTo(s * 0.1, s * 0.42); ctx.lineTo(-s * 0.1, s * 0.34); ctx.lineTo(-s * 0.1, s * 0.06); ctx.closePath(); ctx.fill(); ctx.stroke(); },
    ladder(s, col) { ctx.lineWidth = 5; ctx.lineCap = "round"; ctx.strokeStyle = S.theme.ink; for (const x of [-0.24, 0.24]) { ctx.beginPath(); ctx.moveTo(x * s, -s * 0.46); ctx.lineTo(x * s, s * 0.46); ctx.stroke(); } ctx.strokeStyle = col; ctx.lineWidth = 6; for (let k = 0; k < 4; k++) { const y = -s * 0.32 + k * s * 0.22; ctx.beginPath(); ctx.moveTo(-s * 0.24, y); ctx.lineTo(s * 0.24, y); ctx.stroke(); } },
    table(s, col) { ctx.lineWidth = 4; ctx.strokeStyle = S.theme.ink; ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(0, 0, s * 0.3, s * 0.17, 0, 0, TAU); ctx.fill(); ctx.stroke(); for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU + 0.3; ctx.beginPath(); ctx.arc(Math.cos(a) * s * 0.42, Math.sin(a) * s * 0.27, s * 0.07, 0, TAU); ctx.fillStyle = "#FFFFFF"; ctx.fill(); ctx.stroke(); } },
    gate(s, col) { ctx.lineWidth = 4; ctx.lineJoin = "round"; ctx.strokeStyle = S.theme.ink; ctx.fillStyle = col; for (const x of [-0.42, 0.3]) { ctx.beginPath(); ctx.rect(x * s, -s * 0.42, s * 0.12, s * 0.84); ctx.fill(); ctx.stroke(); } ctx.lineWidth = 5; for (let k = 0; k < 5; k++) { const x = -s * 0.24 + k * s * 0.12; ctx.beginPath(); ctx.moveTo(x, -s * 0.26); ctx.lineTo(x, s * 0.4); ctx.stroke(); } ctx.beginPath(); ctx.moveTo(-s * 0.3, -s * 0.2); ctx.lineTo(s * 0.3, -s * 0.2); ctx.moveTo(-s * 0.3, s * 0.2); ctx.lineTo(s * 0.3, s * 0.2); ctx.stroke(); },
  });
  function icon(name, x, y, s, col) { ctx.save(); ctx.translate(x, y); (ICONS[name] ?? ICONS.question)(s, colour(col) ?? S.theme.accent); ctx.restore(); }

  // ----------------------------------------------------------------------------------------------- components
  const C = {};
  /** Character: round head, hair, blinking eyes, smile; optional shoulders. Faces only, no real people. */
  C.character = (c, tl) => withT({ enter: "pop", ...c }, tl, (t) => {
    const th = S.theme, r = c.r ?? 46, seed = c.seed ?? 1;
    const skin = c.skin ?? th.skins[seed % th.skins.length], hair = c.hair ?? th.ink;
    if (c.body !== false) inkShape(roughRect(-r * 1.05, r * 0.9, r * 2.1, r * 1.5, r * 0.7, seed + 3, t, 2.2), { fill: c.stranger ? th.skeleton : colour(c.shirt) ?? th.brand[seed % th.brand.length], lw: 5, shadow: 10 });
    inkShape(roughCircle(0, 0, r, seed, t, 2), { fill: c.stranger ? th.stranger : skin, lw: 5, shadow: 10 });
    if (!c.stranger) {
      ctx.save(); tracePts(roughCircle(0, 0, r - 2, seed, t, 0)); ctx.clip();
      ctx.fillStyle = hair; const style = c.style ?? seed % 4;
      if (style === 0) { ctx.beginPath(); ctx.ellipse(0, -r * 0.75, r * 1.05, r * 0.6, 0, 0, TAU); ctx.fill(); }
      if (style === 1) { ctx.fillRect(-r, -r, r * 2, r * 0.62); ctx.fillRect(-r, -r, r * 0.32, r * 1.5); ctx.fillRect(r * 0.68, -r, r * 0.32, r * 1.5); }
      if (style === 2) { for (let k = -3; k <= 3; k++) { ctx.beginPath(); ctx.moveTo(k * r * 0.3 - r * 0.2, -r * 0.45); ctx.lineTo(k * r * 0.3, -r * 1.05); ctx.lineTo(k * r * 0.3 + r * 0.2, -r * 0.45); ctx.fill(); } ctx.fillRect(-r, -r, r * 2, r * 0.5); }
      if (style === 3) { ctx.beginPath(); ctx.ellipse(-r * 0.2, -r * 0.7, r * 0.95, r * 0.55, -0.3, 0, TAU); ctx.fill(); }
      ctx.restore();
      const blink = (t + seed * 0.37) % 2.9 < 0.12 ? 0.15 : 1;
      ctx.fillStyle = th.ink;
      for (const ex of [-0.33, 0.33]) { ctx.beginPath(); ctx.ellipse(ex * r, r * 0.05, r * 0.09, r * 0.11 * blink, 0, 0, TAU); ctx.fill(); }
      ctx.lineWidth = 4; ctx.lineCap = "round"; ctx.strokeStyle = th.ink; ctx.beginPath(); ctx.arc(0, r * 0.22, r * 0.28, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke();
    } else { // strangers: no face, just a muted head (anonymous search results)
      text("?", 0, r * 0.36, { role: "head", size: r * 1.05, colour: th.grey, align: "center" });
    }
  });
  /** Card / panel with hand-drawn outline, halftone shadow and optional content rows, title and hanging string. */
  C.card = (c, tl) => {
    if (c.hang) { // string from the top edge of the frame to the card's pivot
      const a = c.swing ? damped(tl, (c.swing * Math.PI) / 180, c.swingFreq ?? 1.3, c.swingDamp ?? 2.2) : 0;
      const dropP = c.enter === "drop" ? ease("outBack")(clamp(tl / (c.dur ?? 0.5))) : 1;
      const py = c.y - (c.from ?? 260) * (1 - dropP);
      ctx.save(); ctx.strokeStyle = S.theme.ink; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(c.x + c.w / 2 + Math.sin(a) * (py - c.hang), c.hang); ctx.lineTo(c.x + c.w / 2, py); if (tl >= 0) ctx.stroke(); ctx.restore();
    }
    withT({ pivot: [c.w / 2, 0], ...c }, tl, (t) => {
      const th = S.theme;
      const draw = c.drawOn ? clamp(t / c.drawOn) : 1;
      inkShape(roughRect(0, 0, c.w, c.h, c.r ?? 26, c.seed ?? 5, t, c.rough ?? 2.4), { fill: c.fill === "none" ? null : colour(c.fill) ?? th.card, lw: c.lw ?? 5, shadow: c.shadow ?? 14, draw, dashed: c.dashed });
      if (draw < 1) return;
      if (c.header) { ctx.save(); tracePts(roughRect(0, 0, c.w, c.h, c.r ?? 26, c.seed ?? 5, t, 0)); ctx.clip(); ctx.fillStyle = colour(c.header); ctx.fillRect(0, 0, c.w, c.headerH ?? 76); ctx.restore(); ctx.strokeStyle = th.ink; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(0, c.headerH ?? 76); ctx.lineTo(c.w, c.headerH ?? 76); ctx.stroke(); }
      if (c.dots) [th.brand[1], th.brand[2], th.brand[0]].forEach((col, i) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(32 + i * 30, 38, 10, 0, TAU); ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = th.ink; ctx.stroke(); });
      if (c.image) { const im = env.images[c.image]; if (im) { const w = c.imageW ?? 60, h = (w * im.height) / im.width; ctx.drawImage(im, c.imageX ?? 26, c.imageY ?? (38 - h / 2), w, h); } }
      if (c.title) text(c.title, c.titleX ?? 26, c.titleY ?? 50, { role: c.titleRole ?? "ui", size: c.titleSize ?? 34, colour: colour(c.titleColour) });
      for (const k of c.lines ?? []) { // skeleton text lines (no invented words)
        const lp = clamp((t - (k.t ?? 0)) / 0.35);
        if (lp <= 0) continue;
        ctx.fillStyle = colour(k.colour) ?? th.skeleton; ctx.beginPath(); ctx.roundRect(k.x, k.y, k.w * E.outCubic(lp), k.h ?? 18, k.r ?? Math.min(14, (k.h ?? 18) / 2)); ctx.fill();
      }
      for (const ch of c.children ?? []) drawComponent(ch, t + (c.t0 ?? 0)); // children use the card's coordinate space
    });
  };
  /** Pill tag / chip, optionally hanging on a string (pendulum) — text must be approved. */
  C.tag = (c, tl) => {
    const size = c.size ?? 34, pad = c.pad ?? 26, w = measure(c.text, c.role ?? "ui", size) + pad * 2 + (c.icon ? size * 1.1 : 0), h = size * 1.75;
    C.card({ ...c, w, h, r: h / 2, fill: c.fill ?? S.theme.ink, shadow: c.shadow ?? 8, lw: 4, children: [] }, tl);
    withT({ pivot: [w / 2, 0], ...c }, tl, () => {
      if (c.icon) icon(c.icon, pad + size * 0.45, h / 2, size * 0.9, c.iconColour ?? c.colour ?? "#FFFFFF");
      text(c.text, pad + (c.icon ? size * 1.1 : 0), h / 2 + size * 0.35, { role: c.role ?? "ui", size, colour: colour(c.colour) ?? "#FFFFFF" });
    });
  };
  /** Stamp: rotated double-border word that slams in. */
  C.stamp = (c, tl) => {
    if (tl < 0) return;
    const size = c.size ?? 76, w = measure(c.text, "ui", size) + 70, h = size * 1.55;
    const p = clamp(tl / 0.22), sc = 2.4 - 1.4 * E.outCubic(p), shake = tl > 0.22 && tl < 0.45 ? Math.sin(tl * 90) * 4 : 0;
    ctx.save(); ctx.translate(c.x + shake, c.y); ctx.rotate(((c.rotate ?? -8) * Math.PI) / 180); ctx.scale(sc, sc); ctx.globalAlpha *= clamp(p * 2) * 0.95;
    const col = colour(c.colour) ?? S.theme.accent;
    ctx.strokeStyle = col; ctx.lineWidth = 7; ctx.strokeRect(-w / 2, -h / 2, w, h); ctx.lineWidth = 3; ctx.strokeRect(-w / 2 + 12, -h / 2 + 12, w - 24, h - 24);
    text(c.text, 0, size * 0.36, { role: "ui", size, colour: col, align: "center" });
    ctx.restore();
  };
  /** Bezier connector that draws on (optionally dashed / marching). */
  C.connector = (c, tl) => {
    if (tl < 0) return;
    const p = prog(tl, 0, c.dur ?? 0.5, c.ease ?? "inOutCubic");
    const [x1, y1] = c.from, [x2, y2] = c.to, bend = c.bend ?? 0.5;
    const cx1 = x1, cy1 = y1 + (y2 - y1) * bend, cx2 = x2, cy2 = y2 - (y2 - y1) * bend;
    const pts = []; for (let i = 0; i <= 40; i++) { const u = i / 40, v = 1 - u; pts.push([v * v * v * x1 + 3 * v * v * u * cx1 + 3 * v * u * u * cx2 + u * u * u * x2, v * v * v * y1 + 3 * v * v * u * cy1 + 3 * v * u * u * cy2 + u * u * u * y2]); }
    const L = pathLen(pts, false);
    ctx.save(); tracePts(pts, false); ctx.lineWidth = c.lw ?? 5; ctx.lineCap = "round"; ctx.strokeStyle = colour(c.colour) ?? S.theme.ink;
    if (c.dashed) { ctx.setLineDash([14, 14]); ctx.lineDashOffset = -tl * 40; ctx.save(); ctx.beginPath(); ctx.rect(0, 0, S.width, S.height); ctx.restore(); }
    else ctx.setLineDash([L * p, L + 10]);
    if (c.dashed) { ctx.save(); const cut = Math.floor(40 * p); tracePts(pts.slice(0, Math.max(2, cut + 1)), false); ctx.stroke(); ctx.restore(); } else ctx.stroke();
    if (c.dot && p >= 1) { ctx.fillStyle = colour(c.colour) ?? S.theme.ink; ctx.beginPath(); ctx.arc(x2, y2, 9, 0, TAU); ctx.fill(); }
    ctx.restore();
  };
  /** Speech/comment bubble with a tail and an icon or skeleton lines. */
  C.bubble = (c, tl) => withT({ enter: "pop", pivot: [0, c.h ?? 110], ...c }, tl, (t) => {
    const w = c.w ?? 260, h = c.h ?? 110, th = S.theme;
    const pts = roughRect(0, 0, w, h, 28, c.seed ?? 9, t, 2);
    inkShape(pts, { fill: colour(c.fill) ?? th.card, lw: 5, shadow: 10 });
    ctx.fillStyle = colour(c.fill) ?? th.card; ctx.strokeStyle = th.ink; ctx.lineWidth = 5; ctx.lineJoin = "round";
    ctx.beginPath(); ctx.moveTo(30, h - 3); ctx.lineTo(18, h + 30); ctx.lineTo(62, h - 3); ctx.fill(); ctx.beginPath(); ctx.moveTo(30, h - 1); ctx.lineTo(18, h + 30); ctx.lineTo(62, h - 1); ctx.stroke();
    if (c.icon) icon(c.icon, c.iconX ?? 52, h / 2, c.iconSize ?? 56, c.iconColour);
    const x0 = c.icon ? 96 : 28;
    for (const [i, lw] of (c.lineWidths ?? [0.75, 0.5]).entries()) { ctx.fillStyle = th.skeleton; ctx.beginPath(); ctx.roundRect(x0, h / 2 - 22 + i * 30, (w - x0 - 28) * lw, 16, 8); ctx.fill(); }
  });
  /** Big expressive word or number (pops, with halftone shadow text). */
  C.bigText = (c, tl) => withT({ enter: "pop", ...c }, tl, () => {
    const size = c.size ?? 260, role = c.role ?? "head";
    ctx.save(); ctx.font = font(role, size); ctx.textAlign = c.align ?? "center";
    ctx.fillStyle = halftonePattern(); ctx.fillText(c.text, 10, 12);
    ctx.fillStyle = colour(c.colour) ?? S.theme.accent; ctx.fillText(c.text, 0, 0);
    ctx.restore();
  });
  /** Search field: rounded field, magnifier, typed text with caret. */
  C.search = (c, tl) => withT({ enter: "drop", pivot: [c.w / 2, 0], ...c }, tl, (t) => {
    const w = c.w, h = c.h ?? 120, th = S.theme;
    inkShape(roughRect(0, 0, w, h, h / 2, c.seed ?? 21, t, 2), { fill: th.card, lw: 5, shadow: 12 });
    icon("magnifier", 62, h / 2, 58, th.ink);
    const n = Math.floor(clamp((t - (c.typeAt ?? 0.3)) / (c.typeDur ?? 0.8)) * (c.text ?? "").length);
    const shown = (c.text ?? "").slice(0, n);
    text(shown, 112, h / 2 + 14, { role: "body", size: c.size ?? 40, colour: th.ink });
    if (Math.floor(t * 2.2) % 2 === 0) { const cx = 116 + measure(shown, "body", c.size ?? 40); ctx.fillStyle = th.accent; ctx.fillRect(cx, h / 2 - 24, 4, 46); }
  });
  /** Progress bar with optional label; fills between t0+delay and +fill. */
  C.progress = (c, tl) => withT({ enter: "fade", ...c }, tl, (t) => {
    const w = c.w, h = c.h ?? 26, th = S.theme, p = prog(t, c.delay ?? 0.1, c.fill ?? 1, "inOutCubic");
    ctx.fillStyle = th.skeleton; ctx.beginPath(); ctx.roundRect(0, 0, w, h, h / 2); ctx.fill();
    ctx.fillStyle = colour(c.colour) ?? th.accent; ctx.beginPath(); ctx.roundRect(0, 0, Math.max(h, w * p), h, h / 2); ctx.fill();
    if (p >= 1 && c.done) icon("check", w + 36, h / 2, 44, th.accent);
  });
  /** Pointer that moves along keyframes and clicks. */
  C.cursor = (c, tl) => {
    if (tl < 0 || (c.out !== undefined && tl > c.out - (c.t0 ?? 0))) return;
    const ks = c.path; let x = ks[0][1], y = ks[0][2];
    for (let i = 1; i < ks.length; i++) { const [ta, xa, ya] = ks[i - 1], [tb, xb, yb] = ks[i]; if (tl >= ta) { const p = E.inOutCubic(clamp((tl - ta) / (tb - ta))); x = xa + (xb - xa) * p; y = ya + (yb - ya) * p; } }
    for (const ct of c.clicks ?? []) { const q = (tl - ct) / 0.4; if (q > 0 && q < 1) { ctx.save(); ctx.strokeStyle = S.theme.accent; ctx.lineWidth = 4; ctx.globalAlpha = 1 - q; ctx.beginPath(); ctx.arc(x, y, 18 + q * 40, 0, TAU); ctx.stroke(); ctx.restore(); } }
    const press = (c.clicks ?? []).some((ct) => tl - ct > 0 && tl - ct < 0.15) ? 0.88 : 1;
    ctx.save(); ctx.translate(x, y); ctx.scale(press, press); icon("cursor", 0, 0, c.size ?? 70); ctx.restore();
  };
  /** Official logo: uniform scale only, revealed with a soft left-to-right wipe. */
  C.logo = (c, tl) => {
    const im = env.images[c.image ?? "logo"]; if (!im || tl < 0) return;
    const w = c.w, h = (w * im.height) / im.width, p = prog(tl, 0, c.dur ?? 0.5, "outCubic");
    ctx.save(); ctx.beginPath(); ctx.rect(c.x - 4, c.y - 4, (w + 8) * p, h + 8); ctx.clip();
    ctx.globalAlpha *= clamp(p * 2); ctx.drawImage(im, c.x, c.y + (1 - p) * 10, w, h); ctx.restore();
    env.logoUses.add(`${c.image ?? "logo"}:${w}x${h.toFixed(2)}`);
  };
  /** CTA button: pill, optional icon, press + ripple at pressAt. */
  C.button = (c, tl) => withT({ enter: "pop", ...c }, tl, (t) => {
    const size = c.size ?? 50, w = c.w ?? measure(c.text, "ui", size) + 120, h = size * 2.2;
    const pr = c.pressAt !== undefined ? t - (c.pressAt - (c.t0 ?? 0)) : -1;
    const sc = pr > 0 && pr < 0.25 ? 1 - Math.sin((pr / 0.25) * Math.PI) * 0.07 : 1;
    ctx.save(); ctx.scale(sc, sc);
    inkShape(roughRect(-w / 2, -h / 2, w, h, h / 2, c.seed ?? 41, t, 1.6), { fill: colour(c.fill) ?? S.theme.accent, lw: 5, shadow: 12 });
    text(c.text, 0, size * 0.36, { role: "ui", size, colour: colour(c.colour) ?? S.theme.ink, align: "center" });
    ctx.restore();
  });
  /** Strike line drawn across a region (e.g. "not here"). */
  C.strike = (c, tl) => {
    if (tl < 0) return;
    const p = prog(tl, 0, c.dur ?? 0.3, "outCubic");
    ctx.save(); ctx.strokeStyle = colour(c.colour) ?? S.theme.accent; ctx.lineWidth = c.lw ?? 12; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(c.x1, c.y1); ctx.lineTo(c.x1 + (c.x2 - c.x1) * p, c.y1 + (c.y2 - c.y1) * p); ctx.stroke(); ctx.restore();
  };
  /** Free label text (UI or head font), fades/rises in. */
  C.label = (c, tl) => withT({ enter: "rise", from: 30, ...c }, tl, () => text(c.text, 0, 0, { role: c.role ?? "ui", size: c.size ?? 34, colour: colour(c.colour), align: c.align ?? "left" }));
  /** Group: children share an offset/scale/entrance. */
  /** Single icon (heart, flame, bulb, chart, question, check, link, magnifier, cursor) with pop entrance. */
  C.icon = (c, tl) => withT({ enter: "pop", ...c }, tl, () => icon(c.name, 0, 0, c.size ?? 60, c.colour));
  C.group = (c, tl) => withT({ enter: "fade", dur: 0.01, ...c }, tl, (t) => { for (const ch of c.children ?? []) drawComponent(ch, t + (c.t0 ?? 0)); });

  // ------------------------------------------------------------------------- map / diagram components (v2)
  /** Hand-drawn map: roads, a river and district blocks that draw on (dur), deterministic by seed. */
  C.map = (c, tl) => withT({ enter: "fade", dur: 0.01, ...c }, tl, (t) => {
    const th = S.theme, w = c.w, h = c.h, r = rng(c.seed ?? 3), drawDur = c.draw ?? 1.6;
    const p = (k, n) => clamp((t / drawDur) * (n + 2) - k); // staggered progress for stroke k of n
    if (c.panel !== false) inkShape(roughRect(0, 0, w, h, 34, (c.seed ?? 3) + 7, t, 1.8), { fill: colour(c.fill) ?? "#FFFDF8", lw: 5, shadow: 14 });
    ctx.save(); tracePts(roughRect(0, 0, w, h, 34, (c.seed ?? 3) + 7, t, 0)); ctx.clip();
    // district blocks (tinted) appear after the roads
    const cols = th.brand, bp = clamp((t - drawDur * 0.55) / 0.6);
    const hs = [0.2, 0.42, 0.64, 0.84].map((f) => f * h + (r() - 0.5) * 30), vs = [0.22, 0.5, 0.78].map((f) => f * w + (r() - 0.5) * 30);
    if (bp > 0) for (let i = 0; i < hs.length - 1; i++) for (let j = 0; j < vs.length - 1; j++) {
      if (r() < 0.35) continue;
      ctx.save(); ctx.globalAlpha *= 0.22 * E.outCubic(bp); ctx.fillStyle = cols[(i + j) % cols.length];
      ctx.beginPath(); ctx.roundRect(vs[j] + 18, hs[i] + 18, vs[j + 1] - vs[j] - 36, hs[i + 1] - hs[i] - 36, 14); ctx.fill(); ctx.restore();
    }
    // river
    const rv = []; for (let i = 0; i <= 30; i++) { const u = i / 30; rv.push([u * w, h * (c.riverY ?? 0.55) + Math.sin(u * 5 + 1) * h * 0.08]); }
    const rL = pathLen(rv, false);
    ctx.save(); tracePts(rv, false); ctx.strokeStyle = colour(c.river) ?? cols[0]; ctx.globalAlpha *= 0.55; ctx.lineWidth = 30; ctx.lineCap = "round"; ctx.setLineDash([rL * p(0, 9), rL + 10]); ctx.stroke(); ctx.restore();
    // roads: horizontal and vertical wobbly lines
    const road = (pts, k, lw) => { const L = pathLen(pts, false); ctx.save(); tracePts(pts, false); ctx.strokeStyle = th.ink; ctx.globalAlpha *= 0.85; ctx.lineWidth = lw; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.setLineDash([L * p(k, 9), L + 10]); ctx.stroke(); ctx.restore(); };
    hs.forEach((y, i) => { const pts = []; for (let k = 0; k <= 12; k++) pts.push([(k / 12) * w, y + Math.sin(k * 0.9 + i) * 10 + (hash(i * 13 + k + Math.floor(t * 8) * 7) - 0.5) * 2]); road(pts, i + 1, i % 2 ? 4 : 6); });
    vs.forEach((x, i) => { const pts = []; for (let k = 0; k <= 16; k++) pts.push([x + Math.sin(k * 0.7 + i * 2) * 12 + (hash(i * 17 + k + Math.floor(t * 8) * 5) - 0.5) * 2, (k / 16) * h]); road(pts, i + 5, i === 1 ? 6 : 4); });
    ctx.restore();
  });
  /** Location pin (teardrop) with drop-in, ground shadow and optional pulse rings from pulseAt. */
  C.pin = (c, tl) => {
    const th = S.theme, s = c.size ?? 56;
    if (c.pulseAt !== undefined && tl > c.pulseAt - (c.t0 ?? 0)) {
      const pt = tl - (c.pulseAt - (c.t0 ?? 0));
      for (let k = 0; k < 3; k++) { const q = ((pt + k * 0.45) % 1.35) / 1.35; ctx.save(); ctx.strokeStyle = colour(c.pulseColour) ?? th.accent; ctx.lineWidth = 5; ctx.globalAlpha = (1 - q) * 0.8; ctx.beginPath(); ctx.ellipse(c.x, c.y, s * (0.5 + q * 1.6), s * (0.25 + q * 0.8), 0, 0, TAU); ctx.stroke(); ctx.restore(); }
    }
    withT({ enter: "drop", from: 160, dur: 0.45, ...c }, tl, () => {
      ctx.save(); ctx.globalAlpha *= 0.25; ctx.fillStyle = th.ink; ctx.beginPath(); ctx.ellipse(0, 0, s * 0.35, s * 0.12, 0, 0, TAU); ctx.fill(); ctx.restore();
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(-s * 0.15, -s * 0.35, -s * 0.5, -s * 0.6, -s * 0.5, -s); ctx.arc(0, -s, s * 0.5, Math.PI, 0); ctx.bezierCurveTo(s * 0.5, -s * 0.6, s * 0.15, -s * 0.35, 0, 0); ctx.closePath();
      ctx.fillStyle = colour(c.colour) ?? th.accent; ctx.fill(); ctx.lineWidth = 5; ctx.strokeStyle = th.ink; ctx.lineJoin = "round"; ctx.stroke();
      ctx.fillStyle = "#FFFFFF"; ctx.beginPath(); ctx.arc(0, -s, s * 0.2, 0, TAU); ctx.fill(); ctx.lineWidth = 3; ctx.stroke();
    });
  };
  /** Circle outline (optionally dashed / filled) whose radius follows keyframes [[sceneT, r], ...]; draws on. */
  const keyed = (keys, st, fallback) => { if (!keys?.length) return fallback; let v = keys[0][1]; for (let k = 0; k < keys.length; k++) { const [ta, va] = keys[k], nx = keys[k + 1]; if (st >= ta) v = nx && st < nx[0] ? va + (nx[1] - va) * E.inOutCubic((st - ta) / (nx[0] - ta)) : va; } return v; };
  C.ring = (c, tl) => {
    if (tl < 0) return;
    const st = tl + (c.t0 ?? 0), r = keyed(c.rk, st, c.r ?? 200), p = prog(tl, 0, c.dur ?? 0.6, "inOutCubic");
    ctx.save(); ctx.globalAlpha *= c.alpha ?? 1;
    if (c.fill) { ctx.save(); ctx.globalAlpha *= (c.fillAlpha ?? 0.18) * p; ctx.fillStyle = colour(c.fill); ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, TAU); ctx.fill(); ctx.restore(); }
    ctx.strokeStyle = colour(c.colour) ?? S.theme.ink; ctx.lineWidth = c.lw ?? 5; ctx.lineCap = "round";
    if (c.dashed) ctx.setLineDash([16, 12]), (ctx.lineDashOffset = -tl * 30);
    ctx.beginPath(); ctx.arc(c.x, c.y, r, -Math.PI / 2, -Math.PI / 2 + TAU * p); ctx.stroke(); ctx.restore();
  };
  /** Field of tiny faceless people/dots inside a circle; those outside the current radius (keyframes) fade out. */
  C.dots = (c, tl) => {
    if (tl < 0) return;
    const st = tl + (c.t0 ?? 0), R = c.r ?? 300, cur = keyed(c.rk, st, R), q = rng(c.seed ?? 11), n = c.n ?? 120, th = S.theme;
    for (let i = 0; i < n; i++) {
      const a = q() * TAU, d = Math.sqrt(q()) * R * 0.94, x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d * (c.squash ?? 1);
      const appear = clamp((tl - (d / R) * 0.5) / 0.3), inside = d <= cur, col = th.brand[i % th.brand.length];
      ctx.save(); ctx.globalAlpha *= appear * (inside ? 1 : 0.18);
      ctx.fillStyle = inside ? col : th.skeleton; ctx.beginPath(); ctx.arc(x, y - 7, 7, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(x, y + 7, 10, 7, 0, Math.PI, 0); ctx.fill(); ctx.restore();
    }
  };
  /** Generic ink shape: rect / ellipse / polygon with fill, hand-drawn outline and halftone shadow. */
  C.shape = (c, tl) => withT({ enter: "pop", ...c }, tl, (t) => {
    let pts;
    if (c.kind === "ellipse") { pts = roughCircle(0, 0, 1, c.seed ?? 5, t, 0).map(([x, y]) => [x * c.w / 2, y * c.h / 2]); }
    else if (c.kind === "poly") pts = c.points;
    else pts = roughRect(-c.w / 2, -c.h / 2, c.w, c.h, c.r ?? 14, c.seed ?? 5, t, c.rough ?? 1.8);
    inkShape(pts, { fill: colour(c.fill) ?? S.theme.card, lw: c.lw ?? 5, shadow: c.shadow ?? 10, dashed: c.dashed });
  });
  /** Isometric building: grows from the ground (outBack), windows, roof in a brand colour; folds away at foldAt. */
  C.iso = (c, tl) => withT({ enter: "fade", dur: 0.01, ...c }, tl, () => {
    const th = S.theme, w = c.w ?? 120, d = c.d ?? 90, H = c.h ?? 180, cs = Math.cos(Math.PI / 6), sn = Math.sin(Math.PI / 6);
    let grow = E.outBack(clamp(tl / (c.dur ?? 0.6))), a = 1;
    if (c.foldAt !== undefined) { const f = clamp((tl - (c.foldAt - (c.t0 ?? 0))) / 0.4); grow *= 1 - E.inCubic(f); a = 1 - f; }
    if (a <= 0) return;
    const h = H * Math.max(0, grow);
    const P = (x, y, z) => [(x - y) * cs, (x + y) * sn - z];
    const face = (pts, fill) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 4; ctx.lineJoin = "round"; ctx.strokeStyle = th.ink; ctx.stroke(); };
    ctx.save(); ctx.globalAlpha *= a;
    ctx.save(); ctx.globalAlpha *= 0.5; ctx.translate(14, 10); face([P(0, 0, 0), P(w, 0, 0), P(w, d, 0), P(0, d, 0)], halftonePattern()); ctx.restore();
    face([P(w, 0, 0), P(w, d, 0), P(w, d, h), P(w, 0, h)], "#FFFFFF");
    face([P(0, d, 0), P(w, d, 0), P(w, d, h), P(0, d, h)], colour(c.side) ?? "#EFE7DC");
    face([P(0, 0, h), P(w, 0, h), P(w, d, h), P(0, d, h)], colour(c.roof) ?? th.brand[(c.seed ?? 0) % th.brand.length]);
    // windows (front and right faces), only once tall enough
    const rows = Math.floor(h / 46);
    for (let rI = 0; rI < rows; rI++) for (let k = 0; k < 3; k++) {
      const z0 = 22 + rI * 46, x0 = 14 + k * ((w - 28) / 3), x1 = x0 + (w - 28) / 3 - 12;
      face([P(x0, d, z0), P(x1, d, z0), P(x1, d, z0 + 24), P(x0, d, z0 + 24)], (rI + k + (c.seed ?? 0)) % 4 === 0 ? colour("yellow") : "#FFFFFF");
      const y0 = 12 + k * ((d - 24) / 3), y1 = y0 + (d - 24) / 3 - 10;
      face([P(w, y0, z0), P(w, y1, z0), P(w, y1, z0 + 24), P(w, y0, z0 + 24)], "#F4F7FF");
    }
    ctx.restore();
  });

  function drawComponent(c, sceneT) {
    const fn = C[c.type];
    if (!fn) throw new Error(`unknown component ${c.type}`);
    const tl = sceneT - (c.t0 ?? 0);
    if (tl < 0 && !c.hang) return;
    if (c.until !== undefined && sceneT > c.until) return;
    fn(c, tl);
  }

  // ------------------------------------------------------------------------------------------- paper and header
  let grain = null, dots = null;
  function paper(scene, t) {
    const th = S.theme, W = S.width, H = S.height, P = { ...S.paper, ...(scene.paper ?? {}) };
    ctx.fillStyle = P.colour ?? th.paper; ctx.fillRect(0, 0, W, H);
    if (!dots) { const c = new OffscreenCanvas(16, 16), x = c.getContext("2d"); x.fillStyle = th.ink; x.globalAlpha = 0.09; x.beginPath(); x.arc(8, 8, 1.3, 0, TAU); x.fill(); dots = ctx.createPattern(c, "repeat"); }
    ctx.fillStyle = dots; ctx.fillRect(0, 0, W, H);
    const r = rng(P.seed ?? 7);
    const n = P.marks ?? 34;
    for (let i = 0; i < n; i++) { // tiny crosses, drifting slowly
      const x = r() * W, y = r() * H, s = 9 + r() * 7, col = r() < 0.65 ? th.accent : th.brand[Math.floor(r() * th.brand.length)];
      const dx = Math.sin(t * 0.25 + i) * 8, dy = Math.cos(t * 0.2 + i * 1.7) * 8, rot = r() * 0.6;
      ctx.save(); ctx.translate(x + dx, y + dy); ctx.rotate(rot); ctx.strokeStyle = col; ctx.globalAlpha = 0.28; ctx.lineWidth = 3; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(-s, -s); ctx.lineTo(s, s); ctx.moveTo(s, -s); ctx.lineTo(-s, s); ctx.stroke(); ctx.restore();
    }
    if (!grain) { const c = new OffscreenCanvas(256, 256), x = c.getContext("2d"), img = x.createImageData(256, 256), q = rng(99); for (let i = 0; i < img.data.length; i += 4) { const v = q() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 14; } x.putImageData(img, 0, 0); grain = ctx.createPattern(c, "repeat"); }
    const g = Math.floor(t * 12); ctx.save(); ctx.translate((g * 37) % 256, (g * 91) % 256); ctx.fillStyle = grain; ctx.fillRect(-256, -256, W + 512, H + 512); ctx.restore();
  }
  function header(scene, t) {
    const hd = scene.header; if (!hd) return;
    const th = S.theme, y = S.layout.headerY, size = S.layout.labelSize;
    if (hd.left) text(hd.left, S.layout.marginX, y, { role: "label", size, colour: th.grey, alpha: clamp(t / 0.3) });
    if (hd.right) { // right label with a value that changes at given times (flip up)
      let v = hd.right.values?.[0]?.v ?? "", prev = null, tv = -9;
      for (const k of hd.right.values ?? []) if (t >= k.t) { prev = v; v = k.v; tv = k.t <= 0 ? -9 : k.t; } // initial value: no flip
      const xR = S.width - S.layout.marginX, vw = measure(v, "label", size);
      text(hd.right.text ?? "", xR - vw - 12, y, { role: "label", size, colour: th.grey, align: "right", alpha: clamp(t / 0.3) });
      const q = clamp((t - tv) / 0.25);
      ctx.save(); ctx.beginPath(); ctx.rect(xR - vw - 4, y - size, vw + 8, size * 1.4); ctx.clip();
      text(v, xR, y + (1 - E.outCubic(q)) * size, { role: "label", size, colour: th.accentText, align: "right" });
      if (prev !== null && q < 1) text(prev, xR, y - E.outCubic(q) * size, { role: "label", size, colour: th.grey, align: "right" });
      ctx.restore();
    }
  }

  // ------------------------------------------------------------------------------------------- headline captions
  // The narration itself, word by word on the voice timings, top-left; emphasis words switch to the emphasis font in
  // the accent colour; "mute" words get a strike line. Pages break at sentence ends or when two lines are full.
  let pages = null;
  function buildPages() {
    const cap = S.captions, words = cap.words.map((w) => ({ ...w })), maxW = S.width - 2 * S.layout.marginX;
    const norm = (s) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9']+/g, "");
    const mark = (phrases, key) => { // "phrase" or { text, nth } (only the nth occurrence, 1-based)
      for (const entry of phrases ?? []) {
        const ph = typeof entry === "string" ? entry : entry.text, nth = typeof entry === "string" ? 0 : entry.nth ?? 0;
        const toks = ph.split(/\s+/).map(norm); let seen = 0;
        for (let i = 0; i + toks.length <= words.length; i++) if (toks.every((tk, k) => norm(words[i + k].text) === tk)) { seen++; if (!nth || seen === nth) for (let k = 0; k < toks.length; k++) words[i + k][key] = true; }
      }
    };
    mark(cap.emphasis, "em"); mark(cap.mute, "mu");
    const sizeOf = (w) => (w.em ? cap.size * (cap.emphasisScale ?? 1.08) : cap.size);
    const roleOf = (w) => (w.em ? "emph" : "caption");
    pages = []; let page = { lines: [[]] }, lineW = 0;
    const space = measure(" ", "caption", cap.size);
    words.forEach((w, i) => {
      const ww = measure(w.text, roleOf(w), sizeOf(w));
      if (lineW > 0 && lineW + space + ww > maxW) {
        if (page.lines.length >= (cap.maxLines ?? 2)) { pages.push(page); page = { lines: [[]] }; } else page.lines.push([]);
        lineW = 0;
      }
      page.lines.at(-1).push({ ...w, x: lineW + (lineW ? space : 0), wpx: ww });
      lineW += (lineW ? space : 0) + ww;
      if (/[.!?]$/.test(w.text) && i < words.length - 1) { pages.push(page); page = { lines: [[]] }; lineW = 0; }
    });
    if (page.lines[0].length) pages.push(page);
    pages.forEach((p, i) => { p.start = p.lines[0][0].start - 0.05; p.end = i < pages.length - 1 ? pages[i + 1].lines[0][0].start - 0.06 : S.duration; });
  }
  function captions(t) {
    if (!S.captions) return;
    if (!pages) buildPages();
    const cap = S.captions, th = S.theme, x0 = S.layout.marginX, lh = cap.size * (cap.lineHeight ?? 1.12);
    const p = pages.find((pg) => t >= pg.start && t < pg.end); if (!p) return;
    p.lines.forEach((line, li) => line.forEach((w) => {
      const q = clamp((t - (w.start - 0.04)) / 0.2); if (q <= 0) return;
      const y = S.layout.captionY + li * lh + (1 - E.outCubic(q)) * 22;
      text(w.text, x0 + w.x, y, { role: w.em ? "emph" : "caption", size: w.em ? cap.size * (cap.emphasisScale ?? 1.08) : cap.size, colour: w.em ? th.accentText : w.mu ? th.grey : th.ink, alpha: E.outCubic(q) });
      if (w.mu) { const sp = clamp((t - (w.end ?? w.start + 0.3)) / 0.25); if (sp > 0) { ctx.save(); ctx.strokeStyle = th.accent; ctx.lineWidth = 7; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(x0 + w.x - 4, y - cap.size * 0.3); ctx.lineTo(x0 + w.x - 4 + (w.wpx + 8) * E.outCubic(sp), y - cap.size * 0.3); ctx.stroke(); ctx.restore(); } }
    }));
  }

  // --------------------------------------------------------------------------------------------------- scenes
  function drawScene(scene, t) {
    const st = t - scene.start;
    paper(scene, t);
    header(scene, st);
    // Stage: scale/offset the illustration layer (not paper/header/captions) around a pivot, e.g. to fill the frame.
    const sg = scene.stage;
    if (sg) { // camera: static values or keyframes [[sceneT, scale, x, y], ...] eased between keys
      ctx.save(); const [px, py] = sg.pivot ?? [S.width / 2, 560];
      let sc = sg.scale ?? 1, ox = sg.x ?? 0, oy = sg.y ?? 0;
      if (sg.keys?.length) { sc = keyed(sg.keys.map((k) => [k[0], k[1]]), st, sc); ox = keyed(sg.keys.map((k) => [k[0], k[2] ?? 0]), st, ox); oy = keyed(sg.keys.map((k) => [k[0], k[3] ?? 0]), st, oy); }
      ctx.translate(px + ox, py + oy); ctx.scale(sc, sc); ctx.translate(-px, -py);
    }
    for (const c of scene.components ?? []) if (!c.fixed) drawComponent(c, st);
    if (sg) ctx.restore();
    for (const c of scene.components ?? []) if (c.fixed) drawComponent(c, st); // e.g. logo: not moved by the camera
  }
  function transition(tr, a, b, t, boundary) {
    const d = tr.dur ?? 0.45, p = clamp((t - (boundary - d / 2)) / d), th = S.theme, W = S.width, H = S.height;
    if (tr.type === "push") { // both scenes slide left with an ink gutter
      const q = E.inOutCubic(p);
      ctx.save(); ctx.translate(-W * q - 40 * q, 0); drawScene(a, t); ctx.restore();
      ctx.fillStyle = th.ink; ctx.fillRect(W * (1 - q) - 40, 0, 40, H);
      ctx.save(); ctx.translate(W * (1 - q), 0); drawScene(b, t); ctx.restore();
      return;
    }
    if (tr.type === "fade") { drawScene(a, t); ctx.save(); ctx.globalAlpha = E.inOutCubic(p); drawScene(b, t); ctx.restore(); return; }
    if (tr.type === "lens") { // circle opens from (x, y) revealing the next scene, with an ink rim
      drawScene(a, t);
      const r = E.inOutCubic(p) * Math.hypot(W, H) * 1.05 + 1;
      ctx.save(); ctx.beginPath(); ctx.arc(tr.x ?? W / 2, tr.y ?? H / 2, r, 0, TAU); ctx.clip(); drawScene(b, t); ctx.restore();
      ctx.save(); ctx.strokeStyle = th.ink; ctx.lineWidth = 14 * (1 - p) + 2; ctx.beginPath(); ctx.arc(tr.x ?? W / 2, tr.y ?? H / 2, r, 0, TAU); ctx.stroke(); ctx.restore();
      return;
    }
    drawScene(p < 0.5 ? a : b, t);
    if (tr.type === "blinds") { // staggered bars; never fully closed (max cover) so no frame is blank
      const n = tr.bars ?? 12, bh = H / n, cover = tr.cover ?? 0.86; ctx.fillStyle = colour(tr.colour) ?? th.ink;
      for (let i = 0; i < n; i++) { const pi = clamp(p * 1.25 - (i / n) * 0.25), q = (pi < 0.5 ? E.inOutCubic(pi * 2) : 1 - E.inOutCubic((pi - 0.5) * 2)) * cover; ctx.fillRect(0, i * bh + (bh * (1 - q)) / 2, W, bh * q + 0.5); }
    }
    if (tr.type === "wipe") { // diagonal band in a brand colour sweeps across
      const q = E.inOutCubic(p), x = -W * 0.9 + q * W * 2.6, sk = H * 0.45;
      ctx.fillStyle = colour(tr.colour) ?? th.accent; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + W * 0.95, 0); ctx.lineTo(x + W * 0.95 - sk, H); ctx.lineTo(x - sk, H); ctx.closePath(); ctx.fill();
    }
    if (tr.type === "dip") { ctx.fillStyle = colour(tr.colour) ?? th.ink; ctx.globalAlpha = Math.sin(p * Math.PI) * (tr.cover ?? 0.85); ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; } // never a solid frame
  }

  function frameAt(t) {
    const scs = S.scenes;
    let i = scs.findIndex((s) => t >= s.start && t < s.end); if (i < 0) i = scs.length - 1;
    const cur = scs[i];
    const prev = scs[i - 1], next = scs[i + 1];
    const trIn = prev?.transitionOut, trOut = cur.transitionOut;
    if (trOut && next && t > cur.end - (trOut.dur ?? 0.45) / 2) transition(trOut, cur, next, t, cur.end);
    else if (trIn && t < cur.start + (trIn.dur ?? 0.45) / 2) transition(trIn, prev, cur, t, cur.start);
    else drawScene(cur, t);
    captions(t);
  }

  // -------------------------------------------------------------------------------------------------- public api
  function collectEvents() {
    const walk = (list, base, scene) => {
      for (const c of list ?? []) {
        const t = base + (c.t0 ?? 0);
        const kind = c.sfx === false ? null : (c.sfx ?? { character: "pop", bubble: "pop", tag: "pop", stamp: "slam", card: c.hang ? "swing" : "pop", button: "pop", search: "pop", bigText: "slam", logo: "reveal", connector: "draw", progress: "tick", cursor: null, label: null, strike: "draw", group: null }[c.type]);
        if (kind) events.push({ t: +t.toFixed(3), kind, scene: scene.n ?? null, component: c.type });
        if (c.type === "cursor") for (const ck of c.clicks ?? []) events.push({ t: +(t + ck).toFixed(3), kind: "click", scene: scene.n ?? null, component: "cursor" });
        if (c.type === "button" && c.pressAt !== undefined) events.push({ t: +(base + c.pressAt).toFixed(3), kind: "click", scene: scene.n ?? null, component: "button" });
        if (c.children) walk(c.children, t, scene);
      }
    };
    for (const s of S.scenes) { walk(s.components, s.start, s); if (s.transitionOut) events.push({ t: +(s.end - (s.transitionOut.dur ?? 0.45) / 2).toFixed(3), kind: "whoosh", scene: s.n ?? null, component: `transition:${s.transitionOut.type}` }); }
    events.sort((a, b) => a.t - b.t);
  }
  window.MOTION = {
    async init(spec, fontsB64, imagesB64) {
      S = spec;
      canvas = new OffscreenCanvas(S.width, S.height);
      ctx = canvas.getContext("2d");
      const fonts = {};
      for (const [family, b64] of Object.entries(fontsB64)) {
        const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        const f = new FontFace(family, u.buffer); await f.load(); document.fonts.add(f);
        fonts[family] = { status: f.status, check: document.fonts.check(`40px "${family}"`) };
      }
      env = { images: {}, logoUses: new Set() };
      for (const [k, b64] of Object.entries(imagesB64)) { const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob(); env.images[k] = await createImageBitmap(blob); }
      collectEvents();
      // Proof that text is drawn with the loaded faces: width with the brand face vs a generic fallback must differ.
      const proof = {};
      for (const family of Object.keys(fontsB64)) { ctx.font = `80px "${family}"`; const a = ctx.measureText("Warm leads in the comments").width; ctx.font = "80px monospace"; const b = ctx.measureText("Warm leads in the comments").width; proof[family] = { width: +a.toFixed(2), fallback_width: +b.toFixed(2), differs: Math.abs(a - b) > 1 }; }
      return { fonts, proof, events, frames: Math.round(S.duration * S.fps) };
    },
    async frame(i, type = "image/png") {
      frameAt(i / S.fps);
      const bl = await canvas.convertToBlob({ type });
      const ab = new Uint8Array(await bl.arrayBuffer()); let s = "";
      for (let k = 0; k < ab.length; k += 32768) s += String.fromCharCode.apply(null, ab.subarray(k, k + 32768));
      return btoa(s);
    },
    usage() { return { logos: [...env.logoUses] }; },
  };
})();
