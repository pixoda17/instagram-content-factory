// Studio demonstration Reel: 3D floating lead cards → 3D laptop + card flip → automation workflow →
// channel notifications + 3D inbox panels → 3D data bars (verified credits) → logo + Save CTA.
// All timing comes from props (voice-aligned words and scene times); all text from the approved script / verified facts.
import React from "react";
import { AbsoluteFill, Img, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { loadBrandFonts } from "../brand/fonts";
import { C, F, SAFE } from "../lib/brand";
import { easeOut, prog } from "../lib/time";
import { Paper, Header, KineticHeadline, CardFlip, Workflow, Notifications, Cta, DiagonalWipe, Blinds, zoomThrough, Chip, Avatar, Illustrative, Word } from "../library/two";
import { FloatingCards3D, ProductScene3D, Dashboard3D, DataBars3D } from "../library/three";

loadBrandFonts();

export type DemoProps = { words: Word[]; scenes: { n: number; start: number; end: number }[]; keys: Record<string, number>; duration: number };

// A scene layer. Times stay ABSOLUTE (no Sequence re-basing) so every component shares one clock with the voice.
const SceneBox: React.FC<{ s: { start: number; end: number }; style?: React.CSSProperties; children: React.ReactNode }> = ({ style, children }) => <AbsoluteFill style={style}>{children}</AbsoluteFill>;

export const DemoReel: React.FC<DemoProps> = ({ words, scenes, keys }) => {
  const frame = useCurrentFrame(); const { fps } = useVideoConfig(); const t = frame / fps;
  const S = (n: number) => scenes.find((s) => s.n === n)!;
  const z12 = zoomThrough(frame, fps, S(2).start), z45 = zoomThrough(frame, fps, S(5).start);
  // Visibility: zoom boundaries (1→2, 4→5) overlap ±0.3 s for the zoom-through; wipe/blinds boundaries switch exactly
  // at the boundary (the overlay covers the cut), so no two scenes stack up.
  const ZOOM_IN = new Set([2, 5]), ZOOM_OUT = new Set([1, 4]);
  const vis = (n: number) => t >= S(n).start - (ZOOM_IN.has(n) ? 0.3 : 0) && t < S(n).end + (ZOOM_OUT.has(n) ? 0.3 : 0) + (n === scenes.length ? 1 : 0);
  return (
    <AbsoluteFill>
      <Paper seed={5} />
      {vis(1) && <SceneBox s={S(1)} style={t > S(2).start - 0.3 ? z12.out : undefined}>
        <AbsoluteFill style={{ transform: "translateY(230px)" }}><FloatingCards3D t0={-0.35} cards={[{ title: "Lead", chips: [{ text: "Role" }, { text: "Company", colour: C.yellow }] }, { title: "Lead", chips: [{ text: "Role", colour: C.pink }] }, { title: "Lead", chips: [{ text: "Company", colour: C.yellow }] }]}
          cam={[[0, [0.6, 0.2, 12.5], [0, -0.4, 0]], [S(1).end + 0.6, [-0.6, 0.3, 10.8], [0, -0.4, 0]]]} /></AbsoluteFill>
      </SceneBox>}
      {vis(2) && <SceneBox s={S(2)} style={t < S(2).start + 0.3 ? z12.in : undefined}>
        <AbsoluteFill style={{ transform: "translateY(-60px)" }}>
          <ProductScene3D t0={S(2).start + 0.1} cam={[[S(2).start - 0.6, [2.6, 3.2, 17], [0, 0.9, 0]], [S(2).end + 0.6, [3.8, 2.4, 14.5], [0, 1.1, 0]]]} />
        </AbsoluteFill>
        <CardFlip t0={keys.flipIn} flipAt={keys.flip} y={1090} h={400}
          front={<div style={{ display: "flex", gap: 30, alignItems: "center" }}><Avatar tone={1} size={130} /><div style={{ display: "flex", flexDirection: "column", gap: 18 }}>{[320, 220, 260].map((w, i) => <div key={i} style={{ width: w, height: 24, borderRadius: 12, background: C.skeleton }} />)}</div></div>}
          back={<div style={{ display: "flex", flexWrap: "wrap", gap: 18, justifyContent: "center" }}>{[["Name", C.blue], ["Role", C.yellow], ["Company", C.pink], ["Contact details", "#FFFFFF"]].map(([tx, c]) => <Chip key={tx} text={tx} colour={c} size={40} />)}</div>} />
      </SceneBox>}
      {vis(3) && <SceneBox s={S(3)}>
        <Workflow t0={S(3).start - 0.2} y={640} steps={[{ label: "LinkedIn connect" }, { label: "Wait 2 days if accepted" }, { label: "Personalized email" }]} />
      </SceneBox>}
      {vis(4) && <SceneBox s={S(4)} style={t > S(5).start - 0.3 ? z45.out : undefined}>
        <AbsoluteFill style={{ transform: "translateY(240px)" }}>
          <Dashboard3D t0={S(4).start + 0.15} titles={["LinkedIn", "Inbox", "Email"]} cam={[[S(4).start - 0.6, [0, 0.2, 17], [0, -0.5, 0]], [S(4).end + 0.6, [-1.2, 0.4, 15.8], [0, -0.5, -0.4]]]} />
        </AbsoluteFill>
        <Notifications y={600} items={[{ t: keys.channels, text: "LinkedIn", tone: 0 }, { t: keys.channels + 0.35, text: "Email", tone: 1 }]} />
      </SceneBox>}
      {vis(5) && <SceneBox s={S(5)} style={t < S(5).start + 0.3 ? z45.in : undefined}>
        <DataBars3D t0={keys.credits - 0.3} data={[{ label: "5-day trial", value: 150, display: "150" }, { label: "Full subscription", value: 2000, display: "2,000 / month" }]} cam={[[S(5).start - 0.6, [0, 1.6, 15.5], [0, 1.1, 0]], [S(5).end + 0.6, [2.2, 2.0, 14], [0, 1.2, 0]]]} />
        <div style={{ position: "absolute", left: SAFE, top: 1575, fontFamily: F.body, fontSize: 30, color: C.grey, opacity: prog(frame, fps, keys.credits, keys.credits + 0.5, easeOut) }}>Source: verified product info (F-CS-014, F-CS-015) · credits</div>
      </SceneBox>}
      {vis(6) && <SceneBox s={S(6)}>
        <Cta t0={S(6).start - 0.1} label="Save" pressAt={keys.save + 0.3} y={1060} />
      </SceneBox>}
      {/* transitions motivated at scene boundaries */}
      <DiagonalWipe at={S(3).start} colour={C.blue} />
      <Blinds at={S(4).start} />
      <DiagonalWipe at={S(6).start} colour={C.pink} />
      {/* frame grammar on top: logo (opening), headline captions, illustrative label */}
      {t < S(2).start && <div style={{ position: "absolute", left: SAFE, top: 128, width: 360, opacity: prog(frame, fps, -0.2, 0.3, easeOut) }}><Img src={staticFile("brand/logo.png")} style={{ width: 360, height: "auto" }} /></div>}
      {t >= S(2).start && <Header left={["", "// one place", "// find and enrich", "// one sequence", "// one inbox", "// five-day trial", "// save this"][scenes.find((s) => t >= s.start && t < s.end + 0.01)?.n ?? 6]} />}
      <KineticHeadline words={words} emphasis={["one place.", "enriches", "one sequence.", "one inbox.", "one hundred fifty", "Save"]} />
      {t >= S(2).start && t < S(5).start - 0.3 && <Illustrative />}
    </AbsoluteFill>
  );
};
