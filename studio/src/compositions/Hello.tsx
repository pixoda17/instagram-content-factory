// Verification composition: brand fonts + a real WebGL 3D object (React Three Fiber via @remotion/three).
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { loadBrandFonts } from "../brand/fonts";

loadBrandFonts();

export const Hello: React.FC = () => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const rot = interpolate(frame, [0, 59], [0, Math.PI]);
  return (
    <AbsoluteFill style={{ background: "#FAF7F1" }}>
      <ThreeCanvas width={width} height={height} camera={{ position: [0, 0, 6], fov: 40 }}>
        <ambientLight intensity={0.8} />
        <directionalLight position={[3, 4, 5]} intensity={1.6} />
        <mesh rotation={[0.5, rot, 0.2]}>
          <boxGeometry args={[1.8, 1.1, 0.12]} />
          <meshStandardMaterial color="#74B7FF" roughness={0.4} />
        </mesh>
      </ThreeCanvas>
      <div style={{ position: "absolute", left: 90, top: 300, fontFamily: "cs-head", fontSize: 96, color: "#1A1814" }}>Warm leads</div>
      <div style={{ position: "absolute", left: 90, top: 420, fontFamily: "cs-emph", fontSize: 72, color: "#0062CC" }}>in the comments.</div>
    </AbsoluteFill>
  );
};
