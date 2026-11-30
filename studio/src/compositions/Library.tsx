// Component gallery: one 3 s sequence per component, used for per-component render tests (stills at mid-sequence).
import React from "react";
import { AbsoluteFill, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import { loadBrandFonts } from "../brand/fonts";
import { C, F } from "../lib/brand";
import { Paper, Header, CrmCard, LeadProfileCard, CardStack, CardFlip, BarChart, Workflow, Notifications, Cta, KineticHeadline, DiagonalWipe, Blinds, zoomThrough, Chip, Illustrative } from "../library/two";
import { FloatingCards3D, Dashboard3D, DataBars3D, ProductScene3D } from "../library/three";

loadBrandFonts();
export const LIB_SECONDS = 3;
const VERIFIED_CREDITS = [{ label: "5-day trial", value: 150, display: "150" }, { label: "Full plan / month", value: 2000, display: "2,000" }];
const SOURCE = "Source: verified product info (F-CS-014, F-CS-015)";
const words = "Better targeting. Better conversations.".split(" ").map((t, i) => ({ text: t, start: 0.2 + i * 0.35, end: 0.5 + i * 0.35 }));

export const LIBRARY: [string, React.FC][] = [
  ["floating-cards-3d", () => <FloatingCards3D cards={[{ title: "Lead", chips: [{ text: "Role" }, { text: "Company", colour: C.yellow }] }, { title: "Lead", chips: [{ text: "Role", colour: C.pink }] }, { title: "Lead", chips: [{ text: "Company", colour: C.yellow }] }]} />],
  ["crm-card", () => <CrmCard t0={0.1} />],
  ["lead-profile-card", () => <LeadProfileCard t0={0.1} checkLabel="Relevant" checkAt={1.2} />],
  ["dashboard-3d", () => <Dashboard3D />],
  ["bar-chart", () => <BarChart t0={0.1} data={VERIFIED_CREDITS} source={SOURCE} />],
  ["card-stack", () => <CardStack t0={0.1} fanAt={1.0} />],
  ["card-flip", () => <CardFlip t0={0.1} flipAt={1.0} front={<div style={{ fontFamily: F.head, fontSize: 80, color: C.ink }}>Before</div>} back={<div style={{ fontFamily: F.emph, fontSize: 80, color: C.accentText }}>After</div>} />],
  ["kinetic-headline", () => <KineticHeadline words={words} emphasis={["Better conversations."]} top={700} size={96} />],
  ["data-bars-3d", () => <DataBars3D data={VERIFIED_CREDITS} />],
  ["workflow", () => <Workflow t0={0.1} steps={[{ label: "LinkedIn connect" }, { label: "Wait 2 days if accepted" }, { label: "Personalized email" }]} />],
  ["transitions", () => { const f = useCurrentFrame(); const { fps } = useVideoConfig(); const z = zoomThrough(f, fps, 1.5); return <><AbsoluteFill style={{ ...z.out, background: C.blush }} /><AbsoluteFill style={{ ...z.in, background: "#EAF4FF" }} /><Blinds at={0.6} /><DiagonalWipe at={2.4} colour={C.pink} /></>; }],
  ["notifications", () => <Notifications items={[{ t: 0.2, text: "New reply" }, { t: 0.8, text: "Meeting booked" }, { t: 1.4, text: "Sequence step sent" }]} />],
  ["product-scene-3d", () => <ProductScene3D cards={[{ title: "Lead", chips: [{ text: "Role" }] }, { title: "Lead", chips: [{ text: "Company", colour: C.yellow }] }]} />],
  ["cta", () => <Cta t0={0.1} label="Save" pressAt={1.6} />],
];

export const Library: React.FC = () => {
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill>
      {LIBRARY.map(([name, Comp], i) => (
        <Sequence key={name} from={i * LIB_SECONDS * fps} durationInFrames={LIB_SECONDS * fps} name={name}>
          <Paper seed={i + 1} /><Comp /><Header left={`// ${name}`} right={`${i + 1} / ${LIBRARY.length}`} /><Illustrative />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
