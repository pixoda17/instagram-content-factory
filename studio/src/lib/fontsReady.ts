// Brand fonts must be loaded before anything is drawn into a canvas texture. loadBrandFonts() sets
// window.__csFontsReady; this hook holds the frame (delayRender) until then so textures use the real faces.
import { useEffect, useState } from "react";
import { continueRender, delayRender } from "remotion";
declare global { interface Window { __csFontsReady?: boolean } }
export const useFontsReady = () => {
  const [ready, setReady] = useState(() => typeof window !== "undefined" && !!window.__csFontsReady);
  const [handle] = useState(() => (ready ? null : delayRender("brand fonts for textures")));
  useEffect(() => {
    if (ready) return;
    let alive = true;
    const tick = () => { if (window.__csFontsReady) { if (alive) { setReady(true); if (handle !== null) continueRender(handle); } } else setTimeout(tick, 25); };
    tick();
    return () => { alive = false; };
  }, []);
  return ready;
};
