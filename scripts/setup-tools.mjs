// Downloads the free, local-only infrastructure tools into ./.tools (git-ignored).
//  - Garnet (Microsoft, MIT): Redis-compatible server used by BullMQ in local development.
//  - .NET 10 runtime (Microsoft, MIT): portable zip required by GarnetServer.exe. No installer, no admin.
// Every download is verified against the SHA-512 pinned in scripts/tools.lock.json before extraction.
// (.NET hash: published by Microsoft in its release metadata. Garnet hash: recorded from the official
//  GitHub release asset on 2026-11-23, trust-on-first-use.) Nothing here costs money.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const tools = join(root, ".tools");

const TOOLS = [
  {
    name: "dotnet-runtime-10.0.15",
    url: "https://builds.dotnet.microsoft.com/dotnet/Runtime/10.0.15/dotnet-runtime-10.0.15-win-x64.zip",
    dest: join(tools, "dotnet"),
    marker: join(tools, "dotnet", "dotnet.exe"),
  },
  {
    name: "garnet-2.2.13",
    url: "https://github.com/microsoft/garnet/releases/download/v2.2.13/win-x64-based-readytorun.zip",
    dest: join(tools, "garnet"),
    marker: join(tools, "garnet", "net10.0", "GarnetServer.exe"),
  },
];

if (process.platform !== "win32") {
  console.log("setup-tools: non-Windows host. Install Redis/Valkey with your package manager and set REDIS_URL.");
  process.exit(0);
}

mkdirSync(tools, { recursive: true });
const pinned = JSON.parse(readFileSync(join(root, "scripts", "tools.lock.json"), "utf8"));

for (const tool of TOOLS) {
  if (existsSync(tool.marker)) {
    console.log(`✓ ${tool.name} already present`);
    continue;
  }
  const expected = pinned[tool.name];
  if (!expected) throw new Error(`No pinned SHA-512 for ${tool.name} in scripts/tools.lock.json`);
  console.log(`↓ ${tool.name}`);
  const res = await fetch(tool.url);
  if (!res.ok) throw new Error(`Download failed (${res.status}) for ${tool.url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const actual = createHash("sha512").update(buf).digest("hex");
  if (actual !== expected) throw new Error(`SHA-512 mismatch for ${tool.name}; refusing to extract.`);
  const zipPath = join(tools, `${tool.name}.zip`);
  writeFileSync(zipPath, buf);
  rmSync(tool.dest, { recursive: true, force: true });
  mkdirSync(tool.dest, { recursive: true });
  // Windows 10+ ships bsdtar as tar.exe, which extracts zip archives.
  execFileSync("tar", ["-xf", zipPath, "-C", tool.dest], { stdio: "inherit" });
  rmSync(zipPath);
  console.log(`✓ ${tool.name} → ${tool.dest}`);
}
