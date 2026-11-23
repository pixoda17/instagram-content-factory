// Shared JSON Schema helpers (Ajv, draft 2020-12). Deterministic, offline.
import { readFileSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

export const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

export const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));

/** Ajv instance with the shared common schema registered. */
export function createAjv(root = PROJECT_ROOT) {
  const ajv = new Ajv2020({ allErrors: true, strict: true, strictTypes: false, strictRequired: false, allowUnionTypes: true });
  addFormats(ajv);
  ajv.addSchema(readJson(join(root, "shared", "schemas", "common.schema.json")));
  return ajv;
}

export const skillDir = (root, skill) => join(root, ".claude", "skills", skill);

/** Compile a skill's input or output schema. Cached per Ajv instance by $id. */
export function skillValidator(ajv, root, skill, kind = "output") {
  const file = join(skillDir(root, skill), `${kind}.schema.json`);
  if (!existsSync(file)) throw new Error(`No ${kind} schema for skill "${skill}" (${file})`);
  const schema = readJson(file);
  return ajv.getSchema(schema.$id) ?? ajv.compile(schema);
}

/** Human-readable Ajv errors. */
export function formatErrors(errors = []) {
  return errors.map((e) => {
    const where = e.instancePath || "(root)";
    const extra = e.params && Object.keys(e.params).length ? ` ${JSON.stringify(e.params)}` : "";
    return `${where}: ${e.message}${extra}`;
  });
}

/** Validate a data object for a skill. Returns { valid, errors[] }. */
export function validateData(ajv, root, skill, data, kind = "output") {
  const validate = skillValidator(ajv, root, skill, kind);
  const valid = validate(data);
  return { valid, errors: valid ? [] : formatErrors(validate.errors) };
}

export function validateConfig(ajv, root = PROJECT_ROOT) {
  const schema = readJson(join(root, "config", "factory.config.schema.json"));
  const validate = ajv.getSchema(schema.$id) ?? ajv.compile(schema);
  const data = readJson(join(root, "config", "factory.config.json"));
  const valid = validate(data);
  return { valid, errors: valid ? [] : formatErrors(validate.errors) };
}
