// "The shortlist is written before you arrive" — 3D story driven by voice-aligned props.
import React from "react";
import { AbsoluteFill, Img, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { loadBrandFonts } from "../brand/fonts";
import { C, F, SAFE } from "../lib/brand";
import { easeOut, prog } from "../lib/time";
import { Paper, Header, KineticHeadline, Workflow, LeadProfileCard, Cta, DiagonalWipe, Blinds, zoomThrough, Illustrative, Word } from "../library/two";
import { Scene3D, ProductScene3D } from "../library/three";
import { Timeline3D, Extruded3DText, ShortlistCard3D, MessageFlight3D } from "../library/shortlist";

loadBrandFonts();
export type ShortlistProps = { words: Word[]; scenes: { n: number; start: number; end: number }[]; keys: Record<string, number>; duration: number };

export const ShortlistReel: React.FC<ShortlistProps> = ({ words, scenes, keys }) => {
  const frame = useCurrentFrame(); const { fps } = useVideoConfig(); const t = frame / fps;
  const S = (n: number) => scenes.find((s) => s.n === n)!;
  const ZOOM_IN = new Set([2, 4, 7]), ZOOM_OUT = new Set([1, 3, 6]);
  const vis = (n: number) => t >= S(n).start - (ZOOM_IN.has(n) ? 0.3 : 0) && t < S(n).end + (ZOOM_OUT.has(n) ? 0.3 : 0) + (n === scenes.length ? 1 : 0);
  const z = (b: number) => zoomThrough(frame, fps, S(b).start);
  const styleFor = (n: number) => (ZOOM_OUT.has(n) && t > S(n + 1).start - 0.3 ? z(n + 1).out : ZOOM_IN.has(n) && t < S(n).start + 0.3 ? z(n).in : undefined);
  const labels = ["", "// favourite", "// ten-month journey", "// day-one shortlist", "// outreach", "// right people", "// creamstack", "// save this"];
  const cur = scenes.find((s) => t >= s.start && t < s.end + 0.01)?.n ?? scenes.length;
  return (
    <AbsoluteFill>
      <Paper seed={9} />
      {vis(1) && <AbsoluteFill style={styleFor(1)}>
        <AbsoluteFill style={{ transform: "translateY(250px)" }}>
          <Scene3D cam={[[0, [0.8, 0.6, 9.5], [0, 0.2, 0]], [S(1).end + 0.3, [-0.4, 0.4, 7.8], [0, 0.4, 0]]]}>
            <Timeline3D t0={-0.6} litFrom={99} litTo={100} sellerAt={99} y={-1.9} />
            <ShortlistCard3D t0={-0.45} stampAt={keys.favourite} position={[0, 0.6, 0]} />
          </Scene3D>
        </AbsoluteFill>
      </AbsoluteFill>}
      {vis(2) && <AbsoluteFill style={styleFor(2)}>
        <AbsoluteFill style={{ transform: "translateY(120px)" }}>
          <Scene3D cam={[[S(2).start - 0.3, [-5.6, 1.5, 6.4], [-4.8, -0.6, 0]], [keys.six, [0.6, 1.9, 7.2], [0.6, -0.4, 0]], [S(2).end + 0.3, [1.4, 2.4, 8.4], [1.0, -0.2, 0]]]} fov={38}>
            <Timeline3D t0={S(2).start - 0.4} litFrom={keys.journey} litTo={keys.month} sellerAt={keys.six} y={-1.1} />
            <Extruded3DText text="6" t0={keys.six + 0.05} position={[1.2, 0.55, -1.0]} size={2.2} />
          </Scene3D>
        </AbsoluteFill>
      </AbsoluteFill>}
      {vis(3) && <AbsoluteFill style={styleFor(3)}>
        <Scene3D cam={[[S(3).start - 0.3, [0, 0.4, 9.5], [0, 0.2, 0]], [S(3).end + 0.3, [1.2, 0.6, 8.2], [0, 0.2, 0]]]}>
          <Extruded3DText text="82%" t0={keys.p82 - 0.2} position={[0, 0.7, 0]} size={1.15} exit={keys.p92 - 0.6} />
          <Extruded3DText text="92%" t0={keys.p92 - 0.2} position={[0, 0.7, 0]} size={1.15} colour={C.ink} side="#5A544D" />
          <ShortlistCard3D t0={keys.p92 + 0.2} highlightAt={keys.dayone} position={[0, -0.85, 0]} scale={0.44} />
        </Scene3D>
        <div style={{ position: "absolute", left: SAFE, top: 1575, fontFamily: F.body, fontSize: 28, color: C.grey, opacity: prog(frame, fps, keys.p82, keys.p82 + 0.5, easeOut) }}>Source: 6sense, 2026 B2B Buyer Experience Report (Nov 2026)</div>
      </AbsoluteFill>}
      {vis(4) && <AbsoluteFill style={styleFor(4)}>
        <AbsoluteFill style={{ transform: "translateY(150px)" }}>
          <Scene3D cam={[[S(4).start - 0.3, [0, 0.4, 9], [0, 0.2, 0]], [S(4).end, [-0.8, 0.6, 8], [0, 0.3, 0]]]}>
            <ShortlistCard3D t0={S(4).start - 0.2} position={[0, 0.4, 0]} scale={0.9} />
            <MessageFlight3D t0={keys.outreach - 0.1} arriveAt={keys.outreach + 1.2} from={[-2.6, -3.2, 1.5]} to={[0, 0.5, 0.4]} scanAt={keys.tested - 0.6} />
          </Scene3D>
        </AbsoluteFill>
      </AbsoluteFill>}
      {vis(5) && <AbsoluteFill>
        <LeadProfileCard t0={keys.people - 0.4} tone={2} chips={[{ text: "Decision-makers", colour: C.yellow }]} checkLabel="right people" checkAt={keys.people + 0.3} y={620} />
        <Workflow t0={keys.people + 0.5} y={1000} gap={210} steps={[{ label: "What they've shared" }, { label: "First line" }]} />
      </AbsoluteFill>}
      {vis(6) && <AbsoluteFill style={styleFor(6)}>
        <AbsoluteFill style={{ transform: "translateY(-40px)" }}>
          <ProductScene3D cardY={1.9} t0={S(6).start + 0.05} cam={[[S(6).start - 0.3, [2.6, 3.2, 17], [0, 0.9, 0]], [S(6).end + 0.3, [2.2, 2.5, 16.0], [0, 1.1, 0]]]}
            cards={[{ title: "Lead", chips: [{ text: "Decision-makers", colour: C.yellow }] }, { title: "Lead", chips: [{ text: "First line" }] }]} />
        </AbsoluteFill>
      </AbsoluteFill>}
      {vis(7) && <AbsoluteFill style={styleFor(7)}>
        <AbsoluteFill style={{ transform: "translateY(520px)", opacity: 0.55 }}>
          <Scene3D cam={[[S(7).start - 0.3, [0, 3.5, 12], [0, -0.6, 0]], [S(7).end + 1, [1.5, 3.2, 11], [0, -0.6, 0]]]}>
            <Timeline3D t0={S(7).start - 0.3} litFrom={S(7).start} litTo={S(7).start + 0.8} sellerAt={S(7).start + 0.6} y={-1.1} />
          </Scene3D>
        </AbsoluteFill>
        <Cta t0={S(7).start - 0.05} label="Save" pressAt={keys.save + 0.35} y={860} />
      </AbsoluteFill>}
      <DiagonalWipe at={S(3).start} colour={C.blue} />
      <Blinds at={S(5).start} />
      <DiagonalWipe at={S(6).start} colour={C.pink} />
      {t < S(2).start && <div style={{ position: "absolute", left: SAFE, top: 128, width: 360, opacity: prog(frame, fps, -0.2, 0.3, easeOut) }}><Img src={staticFile("brand/logo.png")} style={{ width: 360, height: "auto" }} /></div>}
      {t >= S(2).start && <Header left={labels[cur]} right={cur >= 2 && cur <= 6 ? `${cur - 1} / 5` : undefined} />}
      <KineticHeadline words={words} emphasis={["favourite.", "month six.", "82%", "92%", "tested.", "right people", "decision-makers", "Save"]} />
      {(cur === 4 || cur === 5 || cur === 6) && <Illustrative />}
    </AbsoluteFill>
  );
};
