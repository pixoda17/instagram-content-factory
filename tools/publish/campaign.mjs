// Campaign config loading and time helpers (IST slots). No network.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { PROJECT_ROOT, readJson, createAjv, formatErrors } from "../lib/schemas.mjs";

export function loadCampaign(file = "config/campaign-2026-12.json", root = PROJECT_ROOT) {
  const cfg = readJson(join(root, file));
  const ajv = createAjv(root);
  const schema = readJson(join(root, "config", "campaign.schema.json"));
  const validate = ajv.getSchema(schema.$id) ?? ajv.compile(schema);
  if (!validate(cfg)) throw new Error(`campaign config invalid: ${formatErrors(validate.errors).join("; ")}`);
  return cfg;
}

/** Local (campaign offset) date and minutes-since-midnight for an instant. */
export function localParts(now, offsetMinutes) {
  const t = new Date(now.getTime() + offsetMinutes * 60000);
  return { date: t.toISOString().slice(0, 10), minutes: t.getUTCHours() * 60 + t.getUTCMinutes() };
}

const toMin = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };

/** The slot (0-based index) whose window contains `now`, or null. */
export function currentSlot(cfg, now) {
  const { minutes } = localParts(now, cfg.utc_offset_minutes);
  const i = cfg.slots.findIndex((s) => Math.abs(minutes - toMin(s)) <= cfg.slot_window_minutes);
  return i < 0 ? null : i;
}

/** UTC instant of a slot on a local date. */
export function slotInstant(cfg, date, slotIndex) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + (toMin(cfg.slots[slotIndex]) - cfg.utc_offset_minutes) * 60000);
}

/** Why live publishing is off (empty list = all switches on). Token presence is checked separately. */
export function liveBlockers(cfg, factoryCfg, root = PROJECT_ROOT) {
  const b = [];
  if (!factoryCfg.publishing?.live_enabled) b.push("factory.config.json publishing.live_enabled is false");
  if (factoryCfg.publishing?.mode !== "scheduled" && factoryCfg.publishing?.mode !== "live") b.push(`factory.config.json publishing.mode is "${factoryCfg.publishing?.mode}" (needs "scheduled")`);
  if (cfg.dry_run) b.push("campaign dry_run is true");
  if (existsSync(join(root, cfg.files.kill_switch))) b.push(`kill switch present (${cfg.files.kill_switch})`);
  return b;
}
