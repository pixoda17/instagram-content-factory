#!/usr/bin/env node
// Downloads free, open-source media tools into ./.tools (git-ignored, on D:). No installer, no admin rights.
//   node tools/setup-tools.mjs <tool>
// Owner approval is required before running this for a tool that is not yet installed
// (shared/rules/budget-policy.md, docs/VIDEO-PRODUCTION.md). Every file is checked against a SHA-256: the value
// pinned below / in tools/tools.lock.json, or the publisher's posted hash, which is then pinned.
import { createHash } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync, rmSync, readdirSync, renameSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const tools = join(root, ".tools");
const downloads = join(tools, "downloads");
const lockPath = join(root, "tools", "tools.lock.json");

export const TOOLS = {
  ffmpeg: {
    version: "9.1",
    // Windows build linked from ffmpeg.org's download page (gyan.dev "essentials", GPL).
    url: "https://www.gyan.dev/ffmpeg/builds/packages/ffmpeg-9.1-essentials_build.zip",
    sha256Url: "https://www.gyan.dev/ffmpeg/builds/packages/ffmpeg-9.1-essentials_build.zip.sha256",
    kind: "zip",
    dest: join(tools, "ffmpeg"),
  },
  whisper: {
    version: "b5454",
    // whisper.cpp (MIT) CPU build for Windows x64, from the official GitHub release that matches v1.9.5.
    url: "https://github.com/ggml-org/whisper.cpp/releases/download/b5454/whisper-bin-x64.zip",
    sha256: "6ba69e3482d7826214f90a6a9c84ca07782aec1e1d0c6a7c30c994fd5d816ccb", // GitHub release asset digest
    kind: "zip",
    dest: join(tools, "whisper", "bin"),
  },
  "whisper-model-base.en": {
    version: "1",
    // OpenAI Whisper "base.en" weights (MIT) converted to ggml format by the whisper.cpp project.
    url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin",
    sha256: "a03779c86df3323075f5e796cb2ce5029f00ec8869eee3fdfb897afe36c6d002", // Hugging Face LFS SHA-256
    kind: "file",
    filename: "ggml-base.en.bin",
    dest: join(tools, "whisper", "models"),
  },
};

const sha256File = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");

async function install(name) {
  const tool = TOOLS[name];
  const key = `${name}-${tool.version}`;
  const lock = existsSync(lockPath) ? JSON.parse(readFileSync(lockPath, "utf8")) : {};
  const target = tool.kind === "file" ? join(tool.dest, tool.filename) : tool.dest;
  if (existsSync(target) && (tool.kind === "file" || readdirSync(target).length)) {
    console.log(`✓ ${key} already present in ${target}`);
    return;
  }
  mkdirSync(downloads, { recursive: true });
  let expected = tool.sha256 ?? lock[key];
  if (!expected) {
    const res = await fetch(tool.sha256Url);
    if (!res.ok) throw new Error(`Could not fetch published hash (${res.status})`);
    expected = (await res.text()).trim().split(/\s+/)[0].toLowerCase();
    console.log(`  using publisher's SHA-256 (will be pinned): ${expected}`);
  }
  if (!/^[0-9a-f]{64}$/.test(expected)) throw new Error("Expected hash is not a SHA-256");

  const file = join(downloads, tool.kind === "file" ? tool.filename : `${key}.zip`);
  let actual;
  if (existsSync(file) && sha256File(file) === expected) {
    console.log(`  reusing verified download ${file}`);
    actual = expected;
  } else {
    console.log(`↓ ${tool.url}`);
    const res = await fetch(tool.url);
    if (!res.ok) throw new Error(`Download failed (${res.status})`);
    const hash = createHash("sha256");
    await pipeline(Readable.fromWeb(res.body), async function* (src) {
      for await (const chunk of src) { hash.update(chunk); yield chunk; }
    }, createWriteStream(file));
    actual = hash.digest("hex");
  }
  if (actual !== expected) {
    rmSync(file, { force: true });
    throw new Error(`SHA-256 mismatch for ${key}: expected ${expected}, got ${actual}. File deleted; nothing installed.`);
  }
  console.log("✓ SHA-256 verified");

  if (tool.kind === "zip") {
    rmSync(tool.dest, { recursive: true, force: true });
    mkdirSync(tool.dest, { recursive: true });
    // Windows 10+ ships bsdtar, which extracts zip. Full path: Git's GNU tar on PATH can't read "D:" paths.
    const tar = process.platform === "win32" ? join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar";
    execFileSync(tar, ["-xf", file, "-C", tool.dest], { stdio: "inherit" });
    rmSync(file);
  } else {
    mkdirSync(tool.dest, { recursive: true });
    renameSync(file, target);
  }
  lock[key] = actual;
  writeFileSync(lockPath, JSON.stringify(lock, null, 2) + "\n");
  console.log(`✓ ${key} → ${target} (hash pinned in tools/tools.lock.json)`);
}

const name = process.argv[2];
if (!TOOLS[name]) {
  console.error(`usage: node tools/setup-tools.mjs <${Object.keys(TOOLS).join("|")}>`);
  process.exit(2);
}
await install(name);
