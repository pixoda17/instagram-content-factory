// Genuine 3D components (React Three Fiber via @remotion/three). Everything is a pure function of the frame.
// Text on 3D surfaces is drawn into canvas textures with the brand fonts (useFontsReady holds the frame until loaded).
import React, { useMemo } from "react";
import * as THREE from "three";
import { useThree } from "@react-three/fiber";
import { ThreeCanvas } from "@remotion/three";
import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BRAND, C, F } from "../lib/brand";
import { easeInOut, easeOut, prog, rand, sp, SPRING } from "../lib/time";
import { canvasTexture, cardFace, Chip, rr } from "../lib/texture";
import { useFontsReady } from "../lib/fontsReady";

export type CamKey = [number, [number, number, number], [number, number, number]]; // [sec, position, lookAt]
/** Camera that follows keyframes (eased between keys). */
export const CameraRig: React.FC<{ keys: CamKey[]; fov?: number }> = ({ keys, fov = 35 }) => {
  const frame = useCurrentFrame(); const { fps } = useVideoConfig(); const { camera } = useThree();
  const t = frame / fps;
  let pos = keys[0][1], look = keys[0][2];
  for (let i = 0; i < keys.length - 1; i++) {
    const [ta, pa, la] = keys[i], [tb, pb, lb] = keys[i + 1];
    if (t >= ta) { const q = easeInOut(Math.min(1, Math.max(0, (t - ta) / (tb - ta)))); pos = pa.map((v, k) => v + (pb[k] - v) * q) as any; look = la.map((v, k) => v + (lb[k] - v) * q) as any; }
  }
  camera.position.set(...pos); (camera as THREE.PerspectiveCamera).fov = fov; camera.lookAt(...look); camera.updateProjectionMatrix();
  return null;
};

/** 3D stage: paper-toned background, soft key/fill light, optional ground shadow plane. */
export const Scene3D: React.FC<{ children: React.ReactNode; cam: CamKey[]; fov?: number; ground?: boolean }> = ({ children, cam, fov, ground = true }) => {
  const { width, height } = useVideoConfig();
  return (
    <ThreeCanvas width={width} height={height} shadows camera={{ position: cam[0][1], fov: fov ?? 35 }} gl={{ antialias: true, preserveDrawingBuffer: true, alpha: true }} style={{ background: "transparent" }}>
      <ambientLight intensity={0.85} />
      <directionalLight position={[3, 6, 5]} intensity={1.5} castShadow shadow-mapSize-width={1024} shadow-mapSize-height={1024} />
      <directionalLight position={[-4, 2, 3]} intensity={0.35} />
      {ground && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.6, 0]} receiveShadow><planeGeometry args={[30, 30]} /><shadowMaterial opacity={0.12} /></mesh>}
      <CameraRig keys={cam} fov={fov} />
      {children}
    </ThreeCanvas>
  );
};

/** A rounded 3D card with a canvas-texture face; springs in, floats, can tilt toward the viewer. */
export const Card3D: React.FC<{ face: THREE.Texture; position: [number, number, number]; t0: number; rotY?: number; tone?: number; float?: number; scale?: number; exit?: number }> = ({ face, position, t0, rotY = 0, tone = 0, float = 0.06, scale = 1, exit }) => {
  const frame = useCurrentFrame(); const { fps } = useVideoConfig();
  const geo = useMemo(() => new RoundedBoxGeometry(2.0, 1.25, 0.08, 4, 0.09), []);
  const s = sp(frame, fps, t0, SPRING.heavy), out = exit !== undefined ? prog(frame, fps, exit, exit + 0.45) : 0;
  const y = position[1] + (1 - s) * -2.2 + Math.sin((frame / fps + tone) * 1.6) * float - out * 0.5;
  const k = Math.max(0.001, scale * (0.6 + 0.4 * s) * (1 - out));
  return (
    <group position={[position[0], y, position[2]]} rotation={[0.08 * (1 - s), rotY * s + Math.sin(frame / fps * 0.9 + tone) * 0.03, 0]} scale={k}>
      <mesh geometry={geo} castShadow><meshStandardMaterial color={C.card} roughness={0.55} /></mesh>
      <mesh position={[0, 0, 0.0415]}><planeGeometry args={[1.95, 1.21]} /><meshBasicMaterial map={face} transparent toneMapped={false} /></mesh>
    </group>
  );
};

/** 1 · 3D floating cards: a fan of profile cards drifting in depth. */
export const FloatingCards3D: React.FC<{ cards: { title: string; chips: Chip[]; badge?: string }[]; t0?: number; cam?: CamKey[] }> = ({ cards, t0 = 0, cam }) => {
  const ready = useFontsReady();
  const faces = useMemo(() => (ready ? cards.map((c, i) => cardFace({ title: c.title, chips: c.chips, tone: i, badge: c.badge })) : []), [ready]);
  if (!ready) return null;
  return (
    <Scene3D cam={cam ?? [[0, [0.4, 0.2, 10.5], [0, -0.2, 0]], [4, [-0.9, 0.5, 9.2], [0, -0.2, 0]]]}>
      {faces.map((f, i) => <Card3D key={i} face={f} position={[(i % 2 ? 0.35 : -0.35), ((faces.length - 1) / 2 - i) * 1.5, -i * 0.5]} rotY={(i % 2 ? -0.28 : 0.28)} tone={i} t0={t0 + i * 0.22} />)}
    </Scene3D>
  );
};

/** 4 · 3D dashboard panels at different depths (inbox list, pipeline bars, sequence steps). Labels are generic UI words. */
export const Dashboard3D: React.FC<{ t0?: number; titles?: string[]; cam?: CamKey[] }> = ({ t0 = 0, titles = ["Inbox", "Pipeline", "Sequence"], cam }) => {
  const ready = useFontsReady(); const frame = useCurrentFrame(); const { fps } = useVideoConfig();
  const faces = useMemo(() => !ready ? [] : titles.map((title, i) => canvasTexture(1024, 1280, (x) => {
    rr(x, 8, 8, 1008, 1264, 60); x.fillStyle = C.card; x.fill(); x.lineWidth = 10; x.strokeStyle = C.ink; x.stroke();
    rr(x, 8, 8, 1008, 150, 60); x.fillStyle = C.ink; x.fill(); x.fillStyle = "#FFFFFF"; x.font = `64px "${F.ui}"`; x.fillText(title, 70, 105);
    for (let r = 0; r < 6; r++) {
      if (i === 1) { x.fillStyle = BRAND[r % 3]; rr(x, 80 + r * 150, 1150 - (260 + rand(r + 3) * 600), 110, 260 + rand(r + 3) * 600, 18); x.fill(); x.lineWidth = 6; x.stroke(); }
      else { x.fillStyle = r === 1 ? "#EAF4FF" : "#FFFFFF"; rr(x, 60, 210 + r * 170, 904, 140, 30); x.fill(); x.lineWidth = 5; x.strokeStyle = C.ink; x.stroke();
        x.fillStyle = BRAND[r % 3]; x.beginPath(); x.arc(140, 280 + r * 170, 40, 0, Math.PI * 2); x.fill(); x.stroke();
        x.fillStyle = C.skeleton; rr(x, 210, 255 + r * 170, 420 - (r % 3) * 80, 24, 12); x.fill(); rr(x, 210, 295 + r * 170, 260, 20, 10); x.fill(); }
    }
  })), [ready]);
  const geo = useMemo(() => new RoundedBoxGeometry(2.0, 2.5, 0.06, 4, 0.1), []);
  if (!ready) return null;
  return (
    <Scene3D cam={cam ?? [[0, [0, 0.2, 11], [0, -0.1, 0]], [4, [-1.4, 0.4, 9.6], [0, -0.1, -0.4]]]}>
      {faces.map((f, i) => {
        const s = sp(frame, fps, t0 + i * 0.25, SPRING.heavy);
        if (s <= 0.001) return null;
        return (
          <group key={i} scale={0.4 + 0.6 * s} position={[(i - 1) * 0.55, (1 - s) * -1.2 + (1 - i) * 1.25, -Math.abs(i - 1) * 1.1 + (i === 1 ? 0.4 : 0)]} rotation={[0, (1 - i) * 0.3, 0]}>
            <mesh geometry={geo} castShadow><meshStandardMaterial color={C.card} roughness={0.6} /></mesh>
            <mesh position={[0, 0, 0.031]}><planeGeometry args={[1.96, 2.45]} /><meshBasicMaterial map={f} transparent toneMapped={false} /></mesh>
          </group>
        );
      })}
    </Scene3D>
  );
};

/** 9 · 3D data bars from VERIFIED values (labels + values passed in, source shown by the caller). */
export const DataBars3D: React.FC<{ data: { label: string; value: number; display: string }[]; t0?: number; cam?: CamKey[] }> = ({ data, t0 = 0, cam }) => {
  const ready = useFontsReady(); const frame = useCurrentFrame(); const { fps } = useVideoConfig();
  const max = Math.max(...data.map((d) => d.value));
  const labels = useMemo(() => !ready ? [] : data.map((d) => canvasTexture(1024, 400, (x) => {
    x.fillStyle = C.ink; x.font = `150px "${F.head}"`; x.textAlign = "center"; x.fillText(d.display, 512, 170);
    x.font = `70px "${F.ui}"`; x.fillStyle = C.grey; x.fillText(d.label, 512, 300);
  })), [ready]);
  if (!ready) return null;
  return (
    <Scene3D cam={cam ?? [[0, [0, 1.0, 12.5], [0, 0.1, 0]], [4, [2.4, 1.8, 11], [0, 0.2, 0]]]}>
      {data.map((d, i) => {
        const g = prog(frame, fps, t0 + i * 0.35, t0 + i * 0.35 + 1.1, easeOut);
        const h = Math.max(0.02, (d.value / max) * 3.4 * g), x = (i - (data.length - 1) / 2) * 1.7;
        return (
          <group key={i} position={[x, -1.6, 0]}>
            <mesh position={[0, h / 2, 0]} castShadow><boxGeometry args={[1.0, h, 1.0]} /><meshStandardMaterial color={BRAND[i % 3]} roughness={0.45} /></mesh>
            <mesh position={[0, h + 0.6, 0.7]} scale={0.3 + 0.7 * g}><planeGeometry args={[1.6, 0.62]} /><meshBasicMaterial map={labels[i]} transparent toneMapped={false} /></mesh>
          </group>
        );
      })}
    </Scene3D>
  );
};

/** 13 · Product-style 3D scene: a laptop whose screen shows an (illustrative) app card; cards orbit it. */
export const ProductScene3D: React.FC<{ t0?: number; screenTitle?: string; cam?: CamKey[]; cards?: { title: string; chips: Chip[] }[]; cardY?: number }> = ({ t0 = 0, screenTitle = "Creamstack", cam, cards = [], cardY = 2.7 }) => {
  const ready = useFontsReady(); const frame = useCurrentFrame(); const { fps } = useVideoConfig();
  const screen = useMemo(() => !ready ? null : canvasTexture(1600, 1000, (x) => {
    x.fillStyle = "#FFFFFF"; x.fillRect(0, 0, 1600, 1000); x.fillStyle = C.ink; x.fillRect(0, 0, 1600, 120);
    x.fillStyle = "#FFFFFF"; x.font = `60px "${F.ui}"`; x.fillText(screenTitle, 70, 82);
    for (let r = 0; r < 5; r++) { x.fillStyle = r === 1 ? "#EAF4FF" : "#FFFFFF"; rr(x, 60, 170 + r * 160, 1480, 130, 28); x.fill(); x.lineWidth = 5; x.strokeStyle = C.ink; x.stroke();
      x.fillStyle = BRAND[r % 3]; x.beginPath(); x.arc(140, 235 + r * 160, 40, 0, Math.PI * 2); x.fill(); x.stroke();
      x.fillStyle = C.skeleton; rr(x, 220, 212 + r * 160, 380, 22, 11); x.fill(); rr(x, 220, 250 + r * 160, 240, 18, 9); x.fill(); rr(x, 900, 222 + r * 160, 300, 26, 13); x.fill(); }
  }), [ready]);
  const faces = useMemo(() => (ready ? cards.map((c, i) => cardFace({ title: c.title, chips: c.chips, tone: i })) : []), [ready]);
  const lid = interpolate(prog(frame, fps, t0, t0 + 1.2, easeOut), [0, 1], [Math.PI / 2 - 0.05, -0.18]);
  if (!ready || !screen) return null;
  return (
    <Scene3D cam={cam ?? [[0, [2.6, 3.2, 13.5], [0, 0.4, 0]], [5, [4.2, 2.2, 11], [0, 0.6, 0]]]}>
      <group position={[0, -1.1, 0]}>
        <mesh castShadow position={[0, 0.06, 0]}><boxGeometry args={[4.2, 0.12, 2.8]} /><meshStandardMaterial color="#D9D3CA" roughness={0.5} /></mesh>
        <group position={[0, 0.12, -1.4]} rotation={[lid, 0, 0]}>
          <mesh castShadow position={[0, 1.35, 0]}><boxGeometry args={[4.2, 2.7, 0.1]} /><meshStandardMaterial color={C.ink} roughness={0.4} /></mesh>
          <mesh position={[0, 1.35, 0.056]}><planeGeometry args={[3.95, 2.47]} /><meshBasicMaterial map={screen} toneMapped={false} /></mesh>
        </group>
      </group>
      {faces.map((f, i) => {
        // cards float in FRONT of the device (never orbit behind it, so their backs never face the camera)
        const side = i % 2 ? 1 : -1, sway = Math.sin(frame / fps * 0.7 + i) * 0.25;
        return <Card3D key={i} face={f} position={[side * 1.75 + sway, cardY + (i % 2) * 0.9, 1.3]} rotY={side * -0.22} tone={i} t0={t0 + 0.9 + i * 0.25} scale={0.85} />;
      })}
    </Scene3D>
  );
};
