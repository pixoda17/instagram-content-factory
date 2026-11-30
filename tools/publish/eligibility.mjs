// Which campaign Reels may be published, and which one is next. No network. Every rule must pass; any failure is
// reported with its reason so the owner can see why a Reel was skipped.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { PROJECT_ROOT, readJson } from "../lib/schemas.mjs";
import { checkPackage as realCheckPackage, captionText } from "../check-package.mjs";
import { readLedger, stateByKey, idempotencyKey } from "./ledger.mjs";

const fileSha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const LETTERS = ["A", "B", "C", "D", "E"];

/** Calendar entries with their package folder (matched by the script's hook_id CAL-<date>-<letter>). */
export function campaignEntries(cfg, root = PROJECT_ROOT) {
  const cal = readJson(join(root, cfg.calendar)).result.entries;
  const byHook = new Map();
  for (const d of readdirSync(join(root, "content"))) {
    const f = join(root, "content", d, "06-script.json");
    if (existsSync(f)) { try { byHook.set(readJson(f).result.hook_id, d); } catch { /* not a script */ } }
  }
  return cal.filter((e) => e.date >= cfg.start_date && e.date <= cfg.end_date)
    .sort((a, b) => (a.date === b.date ? a.slot - b.slot : a.date < b.date ? -1 : 1))
    .map((e) => { const letter = LETTERS[e.slot - 1]; const hook = `CAL-${cfg.content_date_map?.[e.date] ?? e.date}-${letter}`; return { date: e.date, slot: e.slot, letter, title: e.title, run: byHook.get(hook) ?? null }; });
}

/** Caption text to post: the owner-approved variant if approval.md names one, else the campaign default; hashtags on a new line. */
export function postCaption(pkgDir, cfg, approvalVariant) {
  const cap = readJson(join(pkgDir, "10-caption.json"));
  const variant = approvalVariant ?? cfg.default_caption_variant;
  const tags = Object.values(cap.result.hashtags).flat();
  const text = `${captionText(cap, variant)}${tags.length ? `\n\n${tags.join(" ")}` : ""}`;
  if (text.length > 2200) throw new Error(`caption is ${text.length} characters (Instagram maximum 2,200)`);
  return { variant, text, alt_text: cap.result.alt_text ?? null };
}

/** Evaluate one entry against every rule. */
export function evaluate(entry, cfg, { root = PROJECT_ROOT, checkPackage = realCheckPackage, ledgerStates = null } = {}) {
  const reasons = [];
  if (!entry.run) return { ...entry, eligible: false, reasons: ["no content package for this calendar slot yet"] };
  const pkg = join(root, "content", entry.run);
  const reel = join(pkg, "output", "reel.mp4");
  let r;
  try { r = checkPackage(pkg); } catch (e) { return { ...entry, eligible: false, reasons: [`check-package error: ${e.message}`] }; }
  if (!r.production_complete) reasons.push(`package incomplete: ${r.items.filter((i) => i.status !== "pass").map((i) => `${i.name} (${i.detail})`).join("; ")}`);
  if (cfg.require_owner_approval && r.status !== "approved") reasons.push(`owner approval required (status ${r.status})`);
  if (!r.commercial_voice?.ok) reasons.push(`voice not cleared for commercial use: ${r.commercial_voice?.detail ?? "unknown"}`);
  let videoSha = null, key = null, caption = null;
  if (existsSync(reel)) {
    videoSha = fileSha(reel);
    key = idempotencyKey(cfg.campaign_id, entry.run, videoSha);
    const st = (ledgerStates ?? stateByKey(readLedger(join(root, cfg.files.ledger)))).get(key);
    if (st?.state === "published") reasons.push(`already published (${st.permalink ?? st.media_id})`);
    else if (st?.state === "publish_uncertain") reasons.push("an earlier publish request is unconfirmed; run `publisher.mjs verify` first");
    else if (st?.state === "in_progress") reasons.push(`an attempt started at ${st.started_at} has not finished (interrupted or still running)`);
    else if (st?.state === "failed_needs_owner") reasons.push(`failed (${st.attempts} attempt${st.attempts === 1 ? "" : "s"}); needs the owner (check Instagram, then: node tools/publish/publisher.mjs reset --run ${entry.run} --reason "...")`);
    else if (st && st.attempts >= cfg.max_attempts_per_reel) reasons.push(`attempt limit reached (${st.attempts})`);
  }
  // Instagram Reels API limits: ≤ 300 MB and ≤ 25 Mbps video bitrate (average checked here; renders cap peaks at 20 Mbps).
  if (existsSync(reel)) {
    const size = readFileSync(reel).length;
    const rep = ["output/reel-motion-report.json", "output/reel-studio-report.json", "output/reel-render-report.json"].map((f) => join(pkg, f)).find((f) => existsSync(f));
    const dur = rep ? Number(readJson(rep).duration_s ?? readJson(rep).total_duration_s) : NaN;
    if (size > 300 * 1024 * 1024) reasons.push(`video is ${(size / 1048576).toFixed(0)} MB (Instagram maximum 300 MB)`);
    if (Number.isFinite(dur) && dur > 0 && (size * 8) / dur / 1e6 > 25) reasons.push(`video averages ${((size * 8) / dur / 1e6).toFixed(1)} Mbps (Instagram maximum 25 Mbps); re-render`);
  }
  if (!reasons.length) {
    try { caption = postCaption(pkg, cfg, r.approval?.caption_variant); } catch (e) { reasons.push(`caption: ${e.message}`); }
  }
  // Cover: the frame time recorded when output/reel-cover.jpg was cut from this video (Instagram thumb_offset, in ms).
  const coverRec = join(pkg, "output", "reel-cover.json");
  let thumb_offset_ms = 0;
  if (existsSync(coverRec)) { const t = Number(readJson(coverRec).time_s); if (Number.isFinite(t) && t >= 0) thumb_offset_ms = Math.round(t * 1000); }
  return { ...entry, eligible: reasons.length === 0, reasons, thumb_offset_ms, video: existsSync(reel) ? reel : null, video_sha256: videoSha, key, caption, size_bytes: existsSync(reel) ? readFileSync(reel).length : null };
}

/** The next eligible Reel due on or before `date`, in calendar order (backlog first, one per slot, never a burst). */
export function nextEligible(cfg, date, opts = {}) {
  const entries = campaignEntries(cfg, opts.root ?? PROJECT_ROOT).filter((e) => e.date <= date);
  const evaluated = [];
  for (const e of entries) {
    const ev = evaluate(e, cfg, opts);
    evaluated.push(ev);
    if (ev.eligible) return { next: ev, evaluated };
  }
  return { next: null, evaluated };
}
