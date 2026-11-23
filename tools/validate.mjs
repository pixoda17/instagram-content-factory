#!/usr/bin/env node
// Validate a skill input/output JSON file against that skill's schema.
//   node tools/validate.mjs <skill> <file.json> [--input] [--no-facts]
//   Output files are also checked against memory/products: cited fact ids must exist and be verified
//   (--no-facts skips this, for schema-only fixture checks).
//   node tools/validate.mjs --config
// Exit codes: 0 valid, 1 invalid, 2 usage/setup error.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { createAjv, readJson, validateData, validateConfig, PROJECT_ROOT } from "./lib/schemas.mjs";
import { loadFacts, checkCitations } from "./lib/memory.mjs";

const args = process.argv.slice(2);
try {
  const ajv = createAjv(PROJECT_ROOT);
  if (args[0] === "--config") {
    const r = validateConfig(ajv);
    report("config/factory.config.json", r);
  } else {
    const [skill, file] = args.filter((a) => !a.startsWith("--"));
    const kind = args.includes("--input") ? "input" : "output";
    if (!skill || !file) {
      console.error("usage: node tools/validate.mjs <skill> <file.json> [--input] | --config");
      process.exit(2);
    }
    const path = resolve(file);
    if (!existsSync(path)) {
      console.error(`File not found: ${file}`);
      process.exit(2);
    }
    let data;
    try {
      data = readJson(path);
    } catch (e) {
      console.error(`INVALID ${file}: not valid JSON (${e.message})`);
      process.exit(1);
    }
    const result = validateData(ajv, PROJECT_ROOT, skill, data, kind);
    // Output files must cite real facts: verified ones, except claims-guard, which reports on any existing fact.
    if (result.valid && kind === "output" && !args.includes("--no-facts")) {
      const { facts } = loadFacts(PROJECT_ROOT);
      const errors = checkCitations(skill, data, facts);
      if (errors.length) Object.assign(result, { valid: false, errors });
    }
    report(`${file} (${skill} ${kind})`, result);
  }
} catch (e) {
  console.error(`ERROR: ${e.message}`);
  process.exit(2);
}

function report(label, { valid, errors }) {
  if (valid) {
    console.log(`VALID ${label}`);
    process.exit(0);
  }
  console.error(`INVALID ${label}`);
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}
