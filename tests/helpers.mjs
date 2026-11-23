// Test temp dirs live inside the project (git-ignored .tmp/) on D:, not the system temp dir on C:, which is full.
import { mkdirSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { PROJECT_ROOT } from "../tools/lib/schemas.mjs";

export function makeTemp(prefix) {
  const base = join(PROJECT_ROOT, ".tmp");
  mkdirSync(base, { recursive: true });
  return mkdtempSync(join(base, prefix));
}
