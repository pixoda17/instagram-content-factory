// Brand fonts are copied into public/fonts at render time by scripts/render.mjs (from .tools/fonts, hash-checked
// against tools/fonts.lock.json). They are loaded with FontFace before the first frame (delayRender), and the render
// logs a proof line: load status, document.fonts.check, and that text width differs from a generic fallback.
import { continueRender, delayRender, staticFile } from "remotion";

export const FONTS: Record<string, string> = {
  "cs-head": "fonts/DMSans-Bold.ttf",
  "cs-caption": "fonts/DMSans-Medium.ttf",
  "cs-ui": "fonts/Satoshi-Bold.otf",
  "cs-body": "fonts/Satoshi-Medium.otf",
  "cs-emph": "fonts/Satoshi-BoldItalic.otf",
};

let started = false;
export const loadBrandFonts = () => {
  if (started || typeof document === "undefined") return;
  started = true;
  const handle = delayRender("loading brand fonts");
  Promise.all(Object.entries(FONTS).map(async ([family, file]) => {
    const f = new FontFace(family, `url(${staticFile(file)})`);
    await f.load();
    document.fonts.add(f);
    const c = document.createElement("canvas").getContext("2d")!;
    c.font = `80px "${family}"`; const a = c.measureText("Warm leads in the comments").width;
    c.font = "80px monospace"; const b = c.measureText("Warm leads in the comments").width;
    return [family, { status: f.status, check: document.fonts.check(`40px "${family}"`), width: +a.toFixed(2), fallback_width: +b.toFixed(2), differs: Math.abs(a - b) > 1 }];
  }))
    .then((proof) => { (window as any).__csFontsReady = true; console.log("FONTPROOF:" + JSON.stringify(Object.fromEntries(proof))); continueRender(handle); })
    .catch((e) => { console.log("FONTPROOF-ERROR:" + String(e)); throw e; });
};
