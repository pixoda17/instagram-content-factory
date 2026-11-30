// Brand tokens (mirror templates/motion/creamstack-editorial.json + the Creamstack-blue palette approved 2026-11-24).
// A test asserts these match the template and the brand kit; do not introduce other hex values in components.
export const C = {
  paper: "#FAF7F1", ink: "#1A1814", grey: "#857E76", card: "#FFFFFF", skeleton: "#E9E2D8", blush: "#F6E1D8",
  blue: "#74B7FF", pink: "#FF9AA3", yellow: "#FFD971", accent: "#2F7FD8", accentText: "#0062CC",
};
export const BRAND = [C.blue, C.pink, C.yellow];
export const F = { head: "cs-head", caption: "cs-caption", ui: "cs-ui", body: "cs-body", emph: "cs-emph" };
export const SAFE = 90; // px side margin
export const W = 1080, H = 1920, FPS = 30;
