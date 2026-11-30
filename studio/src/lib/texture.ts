// Canvas-drawn textures for 3D surfaces (card faces, screens, labels) using the loaded brand fonts.
import * as THREE from "three";
import { BRAND, C, F } from "./brand";
export const canvasTexture = (w: number, h: number, draw: (x: CanvasRenderingContext2D) => void) => {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const x = c.getContext("2d")!; draw(x);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true;
  return t;
};
export const rr = (x: CanvasRenderingContext2D, X: number, Y: number, w: number, h: number, r: number) => { x.beginPath(); x.roundRect(X, Y, w, h, r); };
export type Chip = { text: string; colour?: string };
/** A card face: white rounded card, avatar disc, title, skeleton lines, chips. Text comes from props (approved). */
export const cardFace = ({ title = "", chips = [] as Chip[], tone = 0, lines = 2, badge = "" }) =>
  canvasTexture(1024, 640, (x) => {
    rr(x, 8, 8, 1008, 624, 56); x.fillStyle = C.card; x.fill(); x.lineWidth = 10; x.strokeStyle = C.ink; x.stroke();
    x.fillStyle = BRAND[tone % 3]; x.beginPath(); x.arc(140, 150, 72, 0, Math.PI * 2); x.fill(); x.lineWidth = 8; x.stroke();
    x.fillStyle = C.ink; x.font = `64px "${F.ui}"`; x.fillText(title, 250, 138);
    for (let i = 0; i < lines; i++) { x.fillStyle = C.skeleton; rr(x, 250, 170 + i * 46, 520 - i * 140, 26, 13); x.fill(); }
    let cx = 70;
    for (const ch of chips) {
      x.font = `46px "${F.ui}"`; const w = x.measureText(ch.text).width + 70;
      rr(x, cx, 470, w, 92, 46); x.fillStyle = ch.colour ?? C.blue; x.fill(); x.lineWidth = 7; x.strokeStyle = C.ink; x.stroke();
      x.fillStyle = C.ink; x.fillText(ch.text, cx + 35, 532); cx += w + 26;
    }
    if (badge) { x.font = `44px "${F.ui}"`; const w = x.measureText(badge).width + 60; rr(x, 1000 - w - 50, 60, w, 80, 40); x.fillStyle = C.ink; x.fill(); x.fillStyle = "#FFFFFF"; x.fillText(badge, 1000 - w - 20, 115); }
  });
