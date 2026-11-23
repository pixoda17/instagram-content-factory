// Load and validate a video template from templates/video/<name>.json.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { PROJECT_ROOT, readJson, createAjv, formatErrors } from "./schemas.mjs";

export function loadTemplate(name = "default", root = PROJECT_ROOT) {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error(`invalid template name "${name}"`);
  const file = join(root, "templates", "video", `${name}.json`);
  if (!existsSync(file)) throw new Error(`template not found: templates/video/${name}.json`);
  const tpl = readJson(file);
  const ajv = createAjv(root);
  const validate = ajv.compile(readJson(join(root, "templates", "video", "template.schema.json")));
  if (!validate(tpl)) throw new Error(`template ${name} is invalid: ${formatErrors(validate.errors).join("; ")}`);
  if (tpl.brand_specific && !existsSync(join(root, tpl.brand_kit_source))) throw new Error(`template ${name}: brand kit not found at ${tpl.brand_kit_source}`);
  return tpl;
}
