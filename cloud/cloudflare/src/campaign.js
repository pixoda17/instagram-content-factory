// Port of tools/publish/campaign.mjs time helpers, plus the Cloudflare live switches. No network, no file system.
export function localParts(now, offsetMinutes) {
  const t = new Date(now.getTime() + offsetMinutes * 60000);
  return { date: t.toISOString().slice(0, 10), minutes: t.getUTCHours() * 60 + t.getUTCMinutes() };
}
export const toMin = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };

/** The slot (0-based) whose window contains `now`, or null. Same rule as Windows: |minutes - slot| <= window. */
export function currentSlot(c, now) {
  const { minutes } = localParts(now, c.utc_offset_minutes);
  const i = c.slots.findIndex((s) => Math.abs(minutes - toMin(s)) <= c.slot_window_minutes);
  return i < 0 ? null : i;
}

export function slotInstant(c, date, slotIndex) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + (toMin(c.slots[slotIndex]) - c.utc_offset_minutes) * 60000);
}

/**
 * Why live publishing is off (empty = live). ALL of these must hold: the Worker variable PUBLISHING_LIVE is "true",
 * the owner-signed campaign bundle says dry_run false AND publisher_host "cloudflare", and no kill switch is set.
 * (The Windows publisher refuses unless its own config names it, so only one host can ever publish.)
 */
export function liveBlockers(c, env, killReason) {
  const b = [];
  if (env?.PUBLISHING_LIVE !== "true") b.push('Worker variable PUBLISHING_LIVE is not "true"');
  if (c.dry_run !== false) b.push("campaign dry_run is true");
  if (c.publisher_host !== "cloudflare") b.push(`campaign publisher_host is "${c.publisher_host}" (needs "cloudflare")`);
  if (killReason) b.push(`kill switch set (${String(killReason).split("\n")[0]})`);
  return b;
}
