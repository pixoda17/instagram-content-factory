#!/usr/bin/env node
// OWNER tool (laptop): upload one approved Reel to the PRIVATE R2 bucket with a SHA-256 checksum, so R2 verifies the
// bytes on arrival and the Worker can compare the stored checksum with the signed approval record.
//   node --env-file=.env cloud/cloudflare/tools/upload-video.mjs <run> [--dry-run]
// Needs: build/approvals/<run>.signed.json (from records.mjs) and, in the environment, R2_ACCOUNT_ID, R2_BUCKET,
// R2_UPLOAD_ACCESS_KEY_ID, R2_UPLOAD_SECRET_ACCESS_KEY (an R2 token with Object Write on this bucket only; keep it
// separate from the Worker's read-only token). Keys are never printed.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { PROJECT_ROOT } from "../../../tools/lib/schemas.mjs";
import { signHeaders } from "../src/presign.js";
import { BUILD } from "./records.mjs";

/** Build the signed PUT for a video; pure (no network), so it is testable. */
export function buildUpload({ run, root = PROJECT_ROOT, build = BUILD, env = process.env, now = new Date() }) {
  const recFile = join(build, "approvals", `${run}.signed.json`);
  if (!existsSync(recFile)) throw new Error(`no signed record ${recFile}; run records.mjs approval ${run} first`);
  const rec = JSON.parse(readFileSync(recFile, "utf8")).record;
  const bytes = readFileSync(join(root, "content", run, "output", "reel.mp4"));
  const digest = createHash("sha256").update(bytes).digest();
  if (digest.toString("hex") !== rec.video.sha256) throw new Error(`${run}: reel.mp4 does not match the signed fingerprint; not uploading`);
  for (const k of ["R2_ACCOUNT_ID", "R2_BUCKET", "R2_UPLOAD_ACCESS_KEY_ID", "R2_UPLOAD_SECRET_ACCESS_KEY"]) if (!env[k]) throw new Error(`${k} is not set`);
  const host = `${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`, path = `/${env.R2_BUCKET}/${rec.video.r2_key}`;
  const headers = signHeaders({ method: "PUT", host, path, headers: { "content-type": "video/mp4", "x-amz-checksum-sha256": digest.toString("base64") }, payloadSha256Hex: digest.toString("hex"), accessKeyId: env.R2_UPLOAD_ACCESS_KEY_ID, secretAccessKey: env.R2_UPLOAD_SECRET_ACCESS_KEY, now });
  return { url: `https://${host}${path.split("/").map((s) => encodeURIComponent(s)).join("/")}`, headers, body: bytes, key: rec.video.r2_key, sha256: rec.video.sha256, bytes: bytes.length, check: { host, path } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [run, flag] = process.argv.slice(2);
  try {
    if (!run) throw new Error("usage: upload-video.mjs <run> [--dry-run]");
    const u = buildUpload({ run });
    console.log(`${run}: ${(u.bytes / 1048576).toFixed(1)} MB -> r2://${process.env.R2_BUCKET}/${u.key} (sha256 ${u.sha256.slice(0, 12)}...)`);
    if (flag === "--dry-run") { console.log("dry run: nothing uploaded"); process.exit(0); }
    const res = await fetch(u.url, { method: "PUT", headers: u.headers, body: u.body });
    if (!res.ok) throw new Error(`upload failed: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
    // Read back the checksum R2 stored.
    const h = signHeaders({ method: "HEAD", host: u.check.host, path: u.check.path, headers: { "x-amz-checksum-mode": "ENABLED" }, payloadSha256Hex: createHash("sha256").update("").digest("hex"), accessKeyId: process.env.R2_UPLOAD_ACCESS_KEY_ID, secretAccessKey: process.env.R2_UPLOAD_SECRET_ACCESS_KEY });
    const head = await fetch(u.url, { method: "HEAD", headers: h });
    const stored = head.headers.get("x-amz-checksum-sha256");
    const ok = stored && Buffer.from(stored, "base64").toString("hex") === u.sha256;
    console.log(ok ? "UPLOADED, stored SHA-256 checksum matches the signed fingerprint" : `UPLOADED, but the stored checksum could not be confirmed (HEAD ${head.status}, checksum ${stored ?? "none"})`);
    process.exit(ok ? 0 : 2);
  } catch (e) { console.error(`ERROR: ${e.message}`); process.exit(1); }
}
