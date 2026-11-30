// Headless browser canvas for the motion renderer: launches the locally installed Microsoft Edge (or Chrome) in
// headless mode and talks to it over the DevTools protocol with Node's built-in WebSocket. No npm packages, no
// downloads, no network: the page is about:blank and everything (engine, scene, fonts) is injected.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { PROJECT_ROOT } from "../lib/schemas.mjs";

const CANDIDATES = [
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/usr/bin/microsoft-edge", "/usr/bin/google-chrome", "/usr/bin/chromium",
];

export function findBrowser() {
  return process.env.ICF_BROWSER && existsSync(process.env.ICF_BROWSER) ? process.env.ICF_BROWSER : CANDIDATES.find((p) => existsSync(p)) ?? null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Launch a headless browser; returns { send(method, params), evaluate(expr), close(), browser }. */
export async function launch({ profileDir = join(PROJECT_ROOT, ".tmp", "motion-browser") } = {}) {
  const exe = findBrowser();
  if (!exe) throw new Error("No local Edge/Chrome found for the motion renderer (set ICF_BROWSER to its path).");
  rmSync(profileDir, { recursive: true, force: true });
  mkdirSync(profileDir, { recursive: true }); // profile on D: (project), never C:
  const proc = spawn(exe, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profileDir}`, "--no-first-run", "--no-default-browser-check",
    "--disable-extensions", "--disable-background-networking", "--disable-sync", "--disable-component-update", "--mute-audio", "--hide-scrollbars",
    "--disable-gpu", "--force-color-profile=srgb", "about:blank"], { stdio: "ignore", windowsHide: true });
  let port = null;
  for (let i = 0; i < 100 && !port; i++) {
    await sleep(100);
    const f = join(profileDir, "DevToolsActivePort");
    if (existsSync(f)) port = Number(readFileSync(f, "utf8").split(/\r?\n/)[0]);
  }
  if (!port) { proc.kill(); throw new Error("headless browser did not start"); }
  let page = null;
  for (let i = 0; i < 50 && !page; i++) {
    try { page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "page"); } catch { /* retry */ }
    if (!page) await sleep(100);
  }
  if (!page) { proc.kill(); throw new Error("no page target in headless browser"); }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error("DevTools connection failed")); });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); }
  };
  // A browser that stops answering (crash, replaced page) must fail the call, never leave it waiting forever.
  const failAll = (why) => { for (const { rej } of pending.values()) rej(new Error(why)); pending.clear(); };
  ws.onclose = () => failAll("DevTools connection closed");
  proc.once("exit", () => failAll("headless browser exited"));
  const send = (method, params = {}, timeoutMs = 120000) => new Promise((res, rej) => {
    const k = ++id;
    const timer = setTimeout(() => { if (pending.delete(k)) rej(new Error(`browser did not answer ${method} within ${timeoutMs / 1000} s`)); }, timeoutMs);
    pending.set(k, { res: (v) => { clearTimeout(timer); res(v); }, rej: (e) => { clearTimeout(timer); rej(e); } });
    ws.send(JSON.stringify({ id: k, method, params }));
  });
  const evaluate = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`browser: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  };
  // Close: wait for the browser to exit, then remove its throwaway profile. Windows can hold files for a moment after
  // exit, so cleanup is retried and never fails the render (a leftover profile in .tmp/ is harmless).
  const close = async () => {
    try { ws.close(); } catch { /* ignore */ }
    const exited = proc.exitCode !== null ? Promise.resolve() : new Promise((r) => proc.once("exit", r));
    proc.kill();
    await Promise.race([exited, sleep(5000)]);
    for (let i = 0; i < 10; i++) {
      try { rmSync(profileDir, { recursive: true, force: true }); return; } catch { await sleep(300); }
    }
  };
  return { send, evaluate, close, browser: exe };
}
