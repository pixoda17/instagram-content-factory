#!/usr/bin/env node
// Structural check of the AI Brain (memory/).
//   node tools/check-memory.mjs [--root <dir>]
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { PROJECT_ROOT } from "./lib/schemas.mjs";
import { loadFacts } from "./lib/memory.mjs";
import { verify, APPEND_ONLY } from "./append-history.mjs";

export const REQUIRED = [
  "memory/INDEX.md",
  "memory/brand/brand-profile.md",
  "memory/brand/brand-voice.md",
  "memory/brand/target-audience.md",
  "memory/brand/marketing-guidelines.md",
  "memory/products/product-index.md",
  "memory/competitors/competitor-index.md",
  "memory/hooks/hook-library.md",
  "memory/hooks/hook-playbook.md",
  "memory/scripts/script-library.md",
  "memory/strategies/strategy-history.md",
  "memory/analytics/account-baselines.md",
  "memory/analytics/performance-insights.md",
];

export function checkMemory(root = PROJECT_ROOT) {
  const problems = [];
  for (const rel of REQUIRED) {
    const p = join(root, rel);
    if (!existsSync(p)) { problems.push(`${rel}: missing`); continue; }
    if (rel !== "memory/INDEX.md" && !/^---\r?\n[\s\S]*?updated:\s*\d{4}-\d{2}-\d{2}[\s\S]*?\r?\n---/.test(readFileSync(p, "utf8")))
      problems.push(`${rel}: front matter with "updated: YYYY-MM-DD" missing`);
  }
  // Every product listed in the index has a file.
  const indexPath = join(root, "memory/products/product-index.md");
  if (existsSync(indexPath)) {
    for (const [, file] of readFileSync(indexPath, "utf8").matchAll(/\]\(([a-z0-9-]+\.md)\)/g))
      if (!existsSync(join(root, "memory/products", file))) problems.push(`product-index lists ${file}, which does not exist`);
  }
  const { facts, problems: factProblems } = loadFacts(root);
  problems.push(...factProblems.map((x) => `memory/products/${x}`));
  for (const rel of APPEND_ONLY) {
    const v = verify(join(root, rel));
    if (!v.ok) problems.push(`${rel}: ${v.error}`);
  }
  return { facts: facts.size, verified: [...facts.values()].filter((f) => f.status === "verified").length, problems };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const i = process.argv.indexOf("--root");
  const { facts, verified, problems } = checkMemory(i > -1 ? resolve(process.argv[i + 1]) : PROJECT_ROOT);
  if (problems.length) {
    console.error(`check-memory: FAILED (${problems.length} problem(s))`);
    for (const x of problems) console.error(`  - ${x}`);
    process.exit(1);
  }
  console.log(`check-memory: OK — required files present, ${facts} product facts (${verified} verified), history chains intact`);
}
