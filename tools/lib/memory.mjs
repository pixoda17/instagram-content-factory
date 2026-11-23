// Read the AI Brain's product facts (memory/products/<slug>.md).
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

export const FACT_LINE = /^- \*\*(F-[A-Z0-9]{2,12}-[0-9]{3,})\*\* · ([a-z_]+) · (verified|needs_evidence|rejected|superseded) · (.+?) — source: (.+)$/;
export const FACT_ID = /^F-[A-Z0-9]{2,12}-[0-9]{3,}$/;
export const FIELDS = ["name", "description", "feature", "benefit", "specification", "price", "audience", "restriction", "claim_evidence", "other"];

/** Parse every product file. Returns { facts: Map<id, fact>, problems: string[] }. */
export function loadFacts(root) {
  const dir = join(root, "memory", "products");
  const facts = new Map();
  const problems = [];
  if (!existsSync(dir)) return { facts, problems };
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".md") && x !== "product-index.md")) {
    const text = readFileSync(join(dir, f), "utf8");
    const code = text.match(/^code:\s*([A-Z0-9]{2,12})\s*$/m)?.[1];
    if (!code) problems.push(`${f}: front matter has no "code:"`);
    text.split(/\r?\n/).forEach((line, i) => {
      if (!line.startsWith("- **F-")) return;
      const m = line.match(FACT_LINE);
      if (!m) { problems.push(`${f}:${i + 1}: fact line does not match the format`); return; }
      const [, id, field, status, statement, source] = m;
      if (code && !id.startsWith(`F-${code}-`)) problems.push(`${f}:${i + 1}: ${id} does not use product code ${code}`);
      if (!FIELDS.includes(field)) problems.push(`${f}:${i + 1}: unknown field "${field}"`);
      if (status === "superseded" && !/superseded by F-[A-Z0-9]+-[0-9]{3,}/.test(statement)) problems.push(`${f}:${i + 1}: superseded fact must say "superseded by F-…"`);
      if (facts.has(id)) problems.push(`${f}:${i + 1}: duplicate fact id ${id}`);
      facts.set(id, { id, field, status, statement, source, file: f, line: i + 1 });
    });
  }
  return { facts, problems };
}

/** Collect every fact id cited under a "fact_ids" key anywhere in a JSON value. */
export function citedFactIds(value, out = new Set()) {
  if (Array.isArray(value)) value.forEach((v) => citedFactIds(v, out));
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      if (k === "fact_ids" && Array.isArray(v)) v.forEach((id) => typeof id === "string" && out.add(id));
      else citedFactIds(v, out);
    }
  }
  return out;
}

/**
 * Check cited facts against memory. product-intelligence defines facts (skipped); claims-guard may cite any
 * existing fact (it reports on unsupported ones); every other skill may cite only verified facts.
 */
export function checkCitations(skill, data, facts) {
  if (skill === "product-intelligence") return [];
  const errors = [];
  for (const id of citedFactIds(data)) {
    const f = facts.get(id);
    if (!f) errors.push(`fact ${id} is cited but does not exist in memory/products/`);
    else if (skill !== "claims-guard" && f.status !== "verified") errors.push(`fact ${id} is "${f.status}"; only verified facts may be cited (${f.file}:${f.line})`);
  }
  return errors;
}
