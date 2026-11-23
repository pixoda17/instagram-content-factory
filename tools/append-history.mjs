#!/usr/bin/env node
// Append-only, tamper-evident history files.
//   node tools/append-history.mjs <file> "<one-line entry>"
//   node tools/append-history.mjs --verify <file>
// Each entry line ends with a hash-chain marker: <!-- chain:<12 hex> -->, where the hash covers the previous
// entry's hash + this entry's text. Editing, reordering or deleting an earlier entry breaks the chain, and the
// tool then refuses to append until the owner resolves it (restore from Git or approve a reset).
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, appendFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import { PROJECT_ROOT } from "./lib/schemas.mjs";

export const APPEND_ONLY = [
  "memory/content/production-history.md",
  "memory/skills/skill-improvement-history.md",
  "memory/experiments/experiment-history.md",
];
const MARK = /^- (.*) <!-- chain:([0-9a-f]{12}) -->$/;
const GENESIS = "genesis";
const MAX_LEN = 2000;

const hash = (prev, text) => createHash("sha256").update(`${prev}\n${text}`).digest("hex").slice(0, 12);

function relPath(file, root) {
  return relative(root, resolve(root, file)).split(sep).join("/");
}

/** Verify the chain. Returns { ok, entries, lastHash, error? }. */
export function verify(path) {
  if (!existsSync(path)) return { ok: true, entries: 0, lastHash: GENESIS };
  let prev = GENESIS;
  let entries = 0;
  const lines = readFileSync(path, "utf8").split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.startsWith("- ")) continue; // headers / blank lines are not entries
    const m = line.match(MARK);
    if (!m) return { ok: false, entries, lastHash: prev, error: `line ${i + 1}: entry without a valid chain marker` };
    if (hash(prev, m[1]) !== m[2]) return { ok: false, entries, lastHash: prev, error: `line ${i + 1}: chain broken (entry edited, removed or reordered)` };
    prev = m[2];
    entries++;
  }
  return { ok: true, entries, lastHash: prev };
}

/** Append one entry. Throws on any refusal. */
export function append(file, entry, { root = PROJECT_ROOT, now = new Date() } = {}) {
  const rel = relPath(file, root);
  if (!APPEND_ONLY.includes(rel)) throw new Error(`"${rel}" is not an append-only history file (allowed: ${APPEND_ONLY.join(", ")})`);
  const text = String(entry ?? "").trim();
  if (!text) throw new Error("entry is empty");
  if (/[\r\n]/.test(text)) throw new Error("entry must be a single line");
  if (text.length > MAX_LEN) throw new Error(`entry longer than ${MAX_LEN} characters`);
  if (text.includes("<!--")) throw new Error("entry must not contain HTML comments");

  const path = resolve(root, rel);
  const v = verify(path);
  if (!v.ok) throw new Error(`refusing to append: ${v.error} in ${rel}`);
  if (!existsSync(path)) {
    mkdirSync(dirname(path), { recursive: true });
    const title = rel.split("/").pop().replace(/\.md$/, "").replace(/-/g, " ");
    writeFileSync(path, `# ${title[0].toUpperCase()}${title.slice(1)}\n\nAppend-only. Written only by \`node tools/append-history.mjs\`. Each line is chained to the previous one.\n\n`);
  }
  const body = `${now.toISOString()} | ${text}`;
  const line = `- ${body} <!-- chain:${hash(v.lastHash, body)} -->\n`;
  const current = readFileSync(path, "utf8");
  appendFileSync(path, current.endsWith("\n") ? line : `\n${line}`);
  return { file: rel, entries: v.entries + 1 };
}

// CLI
const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  const args = process.argv.slice(2);
  try {
    if (args[0] === "--verify") {
      if (!args[1]) throw new Error("usage: node tools/append-history.mjs --verify <file>");
      const v = verify(resolve(PROJECT_ROOT, args[1]));
      if (!v.ok) { console.error(`BROKEN ${args[1]}: ${v.error}`); process.exit(1); }
      console.log(`OK ${args[1]}: ${v.entries} entries, chain intact`);
    } else {
      if (args.length !== 2) throw new Error('usage: node tools/append-history.mjs <file> "<entry>"');
      const r = append(args[0], args[1]);
      console.log(`APPENDED ${r.file} (${r.entries} entries)`);
    }
  } catch (e) {
    console.error(`ERROR: ${e.message}`);
    process.exit(1);
  }
}
