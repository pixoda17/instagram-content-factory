// Timing helpers: everything is a pure function of the frame (deterministic renders).
import { Easing, interpolate, spring } from "remotion";
export const easeOut = Easing.bezier(0.16, 1, 0.3, 1);
export const easeIn = Easing.bezier(0.6, 0, 0.9, 0.35);
export const easeInOut = Easing.bezier(0.65, 0, 0.35, 1);
export const overshoot = Easing.bezier(0.55, 0, 0.2, 1.12);
/** 0..1 progress between t0 and t1 seconds. */
export const prog = (frame: number, fps: number, t0: number, t1: number, easing = easeOut) =>
  interpolate(frame / fps, [t0, t1], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing });
export type Spring = { damping: number; stiffness: number; mass: number };
export const SPRING = { settle: { damping: 14, stiffness: 140, mass: 0.8 }, heavy: { damping: 18, stiffness: 180, mass: 0.9 }, pop: { damping: 10, stiffness: 215, mass: 0.7 } };
/** Spring that starts at t0 seconds (0 before). */
export const sp = (frame: number, fps: number, t0: number, config: Spring = SPRING.settle) => spring({ frame: frame - Math.round(t0 * fps), fps, config });
/** Deterministic pseudo-random in [0,1). */
export const rand = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
