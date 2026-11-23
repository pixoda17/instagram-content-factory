#!/usr/bin/env node
// Downloads free, open-source media tools into ./.tools (git-ignored, on D:). No installer, no admin rights.
//   node tools/setup-tools.mjs ffmpeg
// Each download is checked against a SHA-256: the value pinned in tools/tools.lock.json if present, otherwise
// the hash the publisher posts next to the file (then pinned for next time). Owner approval is required before
// adding a tool here (shared/rules/budget-policy.md; all tools listed are free).
import { createHash } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync, rmSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const tools = join(root, ".tools");
const downloads = join(tools, "downloads");
const lockPath = join(root, "tools", "tools.lock.json");

const TOOLS = {
  ffmpeg: {
    version: "9.1",
    // Windows builds linked from ffmpeg.org's download page (gyan.dev, GPL "essentials" build).
    url: "https://www.gyan.dev/ffmpeg/builds/packages/ffmpeg-9.1-essentials_build.zip",
    sha256Url: "https://www.gyan.dev/ffmpeg/builds/packages/ffmpeg-9.1-essentials_build.zip.sha256",
    dest: join(tools, "ffmpeg"),
  },
};

const name = process.argv[2];
const tool = TOOLS[name];
if (!tool) {
  console.error(`usage: node tools/setup-tools.mjs <${Object.keys(TOOLS).join("|")}>`);
  process.exit(2);
}
const key = `${name}-${tool.version}`;
const lock = existsSync(lockPath) ? JSON.parse(readFileSync(lockPath, "utf8")) : {};

if (existsSync(tool.dest) && readdirSync(tool.dest).length) {
  console.log(`✓ ${key} already present in ${tool.dest}`);
  process.exit(0);
}

mkdirSync(downloads, { recursive: true });
let expected = lock[key];
if (!expected) {
  const res = await fetch(tool.sha256Url);
  if (!res.ok) throw new Error(`Could not fetch published hash (${res.status})`);
  expected = (await res.text()).trim().split(/\s+/)[0].toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(expected)) throw new Error("Published hash is not a SHA-256");
  console.log(`  using publisher's SHA-256 (will be pinned): ${expected}`);
}

const zip = join(downloads, `${key}.zip`);
const fileHash = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
let actual;
if (existsSync(zip) && fileHash(zip) === expected) {
  console.log(`  reusing verified download ${zip}`);
  actual = expected;
} else {
  console.log(`↓ ${tool.url}`);
  const res = await fetch(tool.url);
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  const hash = createHash("sha256");
  await pipeline(Readable.fromWeb(res.body), async function* (src) {
    for await (const chunk of src) { hash.update(chunk); yield chunk; }
  }, createWriteStream(zip));
  actual = hash.digest("hex");
}
if (actual !== expected) {
  rmSync(zip, { force: true });
  throw new Error(`SHA-256 mismatch for ${key}: expected ${expected}, got ${actual}. File deleted; nothing extracted.`);
}
console.log(`✓ SHA-256 verified`);

rmSync(tool.dest, { recursive: true, force: true });
mkdirSync(tool.dest, { recursive: true });
// Windows 10+ ships bsdtar, which extracts zip. Call it by full path: Git's GNU tar on PATH can't read "D:" paths.
const tar = process.platform === "win32" ? join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar";
execFileSync(tar, ["-xf", zip, "-C", tool.dest], { stdio: "inherit" });
rmSync(zip);
lock[key] = actual;
writeFileSync(lockPath, JSON.stringify(lock, null, 2) + "\n");
console.log(`✓ ${key} → ${tool.dest} (hash pinned in tools/tools.lock.json)`);
