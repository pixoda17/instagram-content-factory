// Locate and run the portable FFmpeg in .tools/ffmpeg (falls back to PATH).
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { PROJECT_ROOT } from "./schemas.mjs";

export function findBin(name, root = PROJECT_ROOT) {
  const exe = process.platform === "win32" ? `${name}.exe` : name;
  const base = join(root, ".tools", "ffmpeg");
  if (existsSync(base)) {
    for (const d of readdirSync(base)) {
      const p = join(base, d, "bin", exe);
      if (existsSync(p)) return p;
    }
  }
  const which = spawnSync(process.platform === "win32" ? "where" : "which", [exe], { encoding: "utf8" });
  if (which.status === 0) return which.stdout.split(/\r?\n/)[0].trim();
  return null;
}

export function requireBin(name) {
  const p = findBin(name);
  if (!p) throw new Error(`${name} not found. Install it with: node tools/setup-tools.mjs ffmpeg`);
  return p;
}

/** Run a binary; returns { status, stdout, stderr }. Throws only when the binary cannot start. */
export function run(bin, args, opts = {}) {
  const r = spawnSync(bin, args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024, windowsHide: true, ...opts });
  if (r.error) throw r.error;
  return { status: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

export function runOrThrow(bin, args, opts = {}) {
  const r = run(bin, args, opts);
  if (r.status !== 0) {
    const tail = r.stderr.split(/\r?\n/).filter(Boolean).slice(-12).join("\n");
    throw new Error(`${bin.split(/[\\/]/).pop()} failed (exit ${r.status}):\n${tail}`);
  }
  return r;
}
