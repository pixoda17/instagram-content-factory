// 3D components for the "shortlist before you arrive" story: timeline, extruded numerals, glass shortlist card,
// flying message card with scan line. Pure functions of the frame; text drawn with the brand fonts into textures.
import React, { useMemo } from "react";
import * as THREE from "three";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BRAND, C, F } from "../lib/brand";
import { easeInOut, easeOut, prog, sp, SPRING } from "../lib/time";
import { canvasTexture, rr } from "../lib/texture";
import { useFontsReady } from "../lib/fontsReady";

/** Month marker texture (number on a disc face). */
const monthTex = (m: number) => canvasTexture(256, 256, (x) => {
  x.fillStyle = "#FFFFFF"; x.beginPath(); x.arc(128, 128, 120, 0, Math.PI * 2); x.fill();
  x.fillStyle = C.ink; x.font = `120px "${F.head}"`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(String(m), 128, 138);
});

/** 10-month timeline: track + discs; months light up to `litUntil(t)`; seller marker drops on `sellerAt`. */
export const Timeline3D: React.FC<{ t0: number; litFrom: number; litTo: number; sellerAt: number; months?: number; y?: number }> = ({ t0, litFrom, litTo, sellerAt, months = 10, y = -1.1 }) => {
  const ready = useFontsReady(); const frame = useCurrentFrame(); const { fps } = useVideoConfig(); const t = frame / fps;
  const tex = useMemo(() => (ready ? Array.from({ length: months }, (_, i) => monthTex(i + 1)) : []), [ready]);
  const track = useMemo(() => new RoundedBoxGeometry(months * 1.2 + 0.6, 0.18, 0.7, 4, 0.08), [months]);
  if (!ready) return null;
  const grow = prog(frame, fps, t0, t0 + 1.0, easeOut);
  const lit = Math.floor(5 * prog(frame, fps, litFrom, litTo, easeInOut) + 0.0001);
  const s = sp(frame, fps, sellerAt, SPRING.pop);
  const x0 = -((months - 1) * 1.2) / 2;
  return (
    <group position={[0, y, 0]} scale={[Math.max(0.001, grow), 1, 1]}>
      <mesh geometry={track} receiveShadow castShadow><meshStandardMaterial color={C.skeleton} roughness={0.7} /></mesh>
      {tex.map((m, i) => {
        const on = i < lit, six = i === 5, h = six ? 0.25 + 0.35 * s : on ? 0.3 : 0.18;
        return (
          <group key={i} position={[x0 + i * 1.2, 0.09 + h / 2, 0]}>
            <mesh castShadow><cylinderGeometry args={[0.42, 0.42, h, 40]} /><meshStandardMaterial color={six && s > 0.05 ? C.accent : on ? BRAND[i % 3] : "#FFFFFF"} roughness={0.5} /></mesh>
            <mesh position={[0, h / 2 + 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.36, 40]} /><meshBasicMaterial map={m} toneMapped={false} /></mesh>
          </group>
        );
      })}
      {/* seller marker: a pin-like capsule that drops onto month six */}
      <group position={[x0 + 5 * 1.2, 0.9 + (1 - s) * 1.1, 0]} scale={Math.max(0.001, s)}>
        <mesh castShadow><capsuleGeometry args={[0.22, 0.5, 8, 24]} /><meshStandardMaterial color={C.ink} roughness={0.4} /></mesh>
        <mesh position={[0, 0.62, 0]} castShadow><sphereGeometry args={[0.24, 32, 16]} /><meshStandardMaterial color={C.yellow} roughness={0.4} /></mesh>
      </group>
    </group>
  );
};

/** Real 3D extruded text: stacked layers of the same glyph texture (front in colour, sides in a darker tone). */
export const Extruded3DText: React.FC<{ text: string; t0: number; position?: [number, number, number]; size?: number; colour?: string; side?: string; depth?: number; exit?: number }> = ({ text, t0, position = [0, 0, 0], size = 2.2, colour = C.accent, side = "#1F5FA8", depth = 0.35, exit }) => {
  const ready = useFontsReady(); const frame = useCurrentFrame(); const { fps } = useVideoConfig();
  const [front, back] = useMemo(() => !ready ? [null, null] : [colour, side].map((col) => canvasTexture(1024, 512, (x) => {
    x.fillStyle = col; x.font = `400px "${F.head}"`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(text, 512, 280);
  })), [ready, text]);
  if (!ready || !front || !back) return null;
  const s = sp(frame, fps, t0, SPRING.heavy), out = exit !== undefined ? prog(frame, fps, exit, exit + 0.4) : 0;
  const k = Math.max(0.001, s * (1 - out)), layers = 16;
  return (
    <group position={position} rotation={[0.18 * (1 - s) - 0.08, -0.35 + 0.25 * s + Math.sin(frame / fps * 0.8) * 0.04, 0]} scale={k}>
      {Array.from({ length: layers }, (_, i) => (
        <mesh key={i} position={[0, 0, -depth * (i / (layers - 1))]}>
          <planeGeometry args={[size * 2, size]} />
          <meshBasicMaterial map={i === 0 ? front : back} transparent alphaTest={0.4} toneMapped={false} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  );
};

/** Glass shortlist card: physical transmission material (frosted), list rows, optional stamped favourite. */
export const ShortlistCard3D: React.FC<{ t0: number; stampAt?: number; highlightAt?: number; position?: [number, number, number]; scale?: number; rows?: number; title?: string; exit?: number }> = ({ t0, stampAt, highlightAt, position = [0, 0.8, 0], scale = 1, rows = 3, title = "Shortlist", exit }) => {
  const ready = useFontsReady(); const frame = useCurrentFrame(); const { fps } = useVideoConfig();
  const geo = useMemo(() => new RoundedBoxGeometry(2.6, 3.2, 0.14, 6, 0.16), []);
  const hl = highlightAt !== undefined ? prog(frame, fps, highlightAt, highlightAt + 0.4) : 0;
  const face = useMemo(() => !ready ? null : canvasTexture(1040, 1280, (x) => {
    x.fillStyle = C.ink; x.font = `84px "${F.ui}"`; x.fillText(title, 80, 150);
    for (let r = 0; r < rows; r++) {
      const y = 260 + r * 300;
      rr(x, 60, y, 920, 240, 40); x.fillStyle = r === 0 ? "rgba(255,217,113,0.92)" : "rgba(255,255,255,0.9)"; x.fill(); x.lineWidth = 8; x.strokeStyle = C.ink; x.stroke();
      x.fillStyle = BRAND[r % 3]; x.beginPath(); x.arc(170, y + 120, 66, 0, Math.PI * 2); x.fill(); x.stroke();
      x.fillStyle = "rgba(26,24,20,0.18)"; rr(x, 280, y + 80, 420 - r * 60, 34, 17); x.fill(); rr(x, 280, y + 140, 280, 26, 13); x.fill();
    }
  }), [ready]);
  const stampTex = useMemo(() => !ready ? null : canvasTexture(900, 300, (x) => {
    x.strokeStyle = C.accentText; x.lineWidth = 18; rr(x, 20, 20, 860, 260, 30); x.stroke(); x.lineWidth = 6; rr(x, 50, 50, 800, 200, 20); x.stroke();
    x.fillStyle = C.accentText; x.font = `150px "${F.ui}"`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("favourite", 450, 160);
  }), [ready]);
  if (!ready || !face || !stampTex) return null;
  if (frame / fps < t0 - 0.02) return null; // not on screen before its entrance (no ghost)
  const s = sp(frame, fps, t0, SPRING.heavy), out = exit !== undefined ? prog(frame, fps, exit, exit + 0.45) : 0;
  const st = stampAt !== undefined ? Math.min(1, Math.max(0, (frame / fps - stampAt) / 0.22)) : 0;
  return (
    <group position={[position[0], position[1] + (1 - s) * -1.5 + Math.sin(frame / fps * 1.2) * 0.04 - out * 0.8, position[2]]} rotation={[0.05, -0.18 + 0.1 * s, 0.02]} scale={Math.max(0.001, scale * (0.7 + 0.3 * s) * (1 - out))}>
      <mesh geometry={geo} castShadow>
        <meshPhysicalMaterial color="#FFFFFF" emissive="#FFFFFF" emissiveIntensity={0.32} roughness={0.35} clearcoat={1} clearcoatRoughness={0.12} />
      </mesh>
      <mesh position={[0, 0, 0.0725]}><planeGeometry args={[2.5, 3.08]} /><meshBasicMaterial map={face} transparent toneMapped={false} /></mesh>
      {hl > 0 && <mesh position={[0, 0.66, 0.08]}><planeGeometry args={[2.36, 0.62]} /><meshBasicMaterial color={C.accent} transparent opacity={0.22 * hl} /></mesh>}
      {st > 0 && <mesh position={[0.45, 1.05, 0.1]} rotation={[0, 0, -0.18]} scale={2.2 - 1.2 * easeOut(st)}><planeGeometry args={[1.5, 0.5]} /><meshBasicMaterial map={stampTex} transparent opacity={Math.min(1, st * 2)} toneMapped={false} /></mesh>}
    </group>
  );
};

/** Message card flying along keyframes toward a target, with a scan line passing over the target after arrival. */
export const MessageFlight3D: React.FC<{ t0: number; arriveAt: number; from: [number, number, number]; to: [number, number, number]; scanAt: number }> = ({ t0, arriveAt, from, to, scanAt }) => {
  const ready = useFontsReady(); const frame = useCurrentFrame(); const { fps } = useVideoConfig();
  const geo = useMemo(() => new RoundedBoxGeometry(1.6, 1.0, 0.06, 4, 0.08), []);
  const face = useMemo(() => !ready ? null : canvasTexture(800, 500, (x) => {
    rr(x, 6, 6, 788, 488, 40); x.fillStyle = "#FFFFFF"; x.fill(); x.lineWidth = 8; x.strokeStyle = C.ink; x.stroke();
    x.strokeStyle = C.ink; x.lineWidth = 10; x.beginPath(); x.moveTo(90, 120); x.lineTo(400, 300); x.lineTo(710, 120); x.stroke(); // envelope flap
    x.fillStyle = C.skeleton; rr(x, 90, 340, 520, 30, 15); x.fill(); rr(x, 90, 400, 360, 26, 13); x.fill();
  }), [ready]);
  if (!ready || !face) return null;
  const p = prog(frame, fps, t0, arriveAt, easeInOut), vis = frame / fps >= t0;
  const pos = from.map((v, i) => v + (to[i] - v) * p + (i === 1 ? Math.sin(p * Math.PI) * 0.8 : 0)) as [number, number, number];
  const scan = prog(frame, fps, scanAt, scanAt + 1.1, easeInOut);
  return (
    <>
      {vis && <group position={pos} rotation={[0, (1 - p) * 0.6, (1 - p) * -0.3]} scale={0.6 + 0.4 * (1 - p)}>
        <mesh geometry={geo} castShadow><meshStandardMaterial color="#FFFFFF" /></mesh>
        <mesh position={[0, 0, 0.031]}><planeGeometry args={[1.58, 0.98]} /><meshBasicMaterial map={face} transparent toneMapped={false} /></mesh>
      </group>}
      {scan > 0 && scan < 1 && <mesh position={[to[0], to[1] + 1.5 - scan * 3.2, to[2] + 0.2]}><planeGeometry args={[2.7, 0.06]} /><meshBasicMaterial color={C.accent} transparent opacity={0.85} /></mesh>}
    </>
  );
};
