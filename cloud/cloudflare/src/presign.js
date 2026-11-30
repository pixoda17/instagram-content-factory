// Short-lived private download links for R2 (S3-compatible, AWS Signature Version 4, query-string auth).
// The bucket stays private; Meta receives a link that works for `expires` seconds (default 1 hour) for one object.
import { hmacHex, hmacRaw, sha256Hex } from "./hash.js";

const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

export function presignGet({ host, path, accessKeyId, secretAccessKey, region = "auto", service = "s3", expires = 3600, now = new Date() }) {
  if (!accessKeyId || !secretAccessKey) throw new Error("R2 access keys are not set (Worker secrets)");
  if (!(expires >= 1 && expires <= 604800)) throw new Error("expires must be 1..604800 seconds");
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const day = amzDate.slice(0, 8);
  const scope = `${day}/${region}/${service}/aws4_request`;
  const canonicalUri = path.split("/").map(enc).join("/");
  const q = { "X-Amz-Algorithm": "AWS4-HMAC-SHA256", "X-Amz-Credential": `${accessKeyId}/${scope}`, "X-Amz-Date": amzDate, "X-Amz-Expires": String(expires), "X-Amz-SignedHeaders": "host" };
  const cq = Object.keys(q).sort().map((k) => `${enc(k)}=${enc(q[k])}`).join("&");
  const creq = ["GET", canonicalUri, cq, `host:${host}\n`, "host", "UNSIGNED-PAYLOAD"].join("\n");
  const sts = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(creq)].join("\n");
  let k = hmacRaw(`AWS4${secretAccessKey}`, day);
  for (const part of [region, service, "aws4_request"]) k = hmacRaw(k, part);
  return `https://${host}${canonicalUri}?${cq}&X-Amz-Signature=${hmacHex(k, sts)}`;
}

/**
 * Header-signed request (SigV4), used by the owner's upload tool: returns the headers to send (host excluded, the
 * HTTP client sets it). payloadSha256Hex is the hex SHA-256 of the body (it is also what R2 verifies).
 */
export function signHeaders({ method, host, path, query = "", headers = {}, payloadSha256Hex, accessKeyId, secretAccessKey, region = "auto", service = "s3", now = new Date() }) {
  if (!accessKeyId || !secretAccessKey) throw new Error("R2 access keys are not set");
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, ""), day = amzDate.slice(0, 8), scope = `${day}/${region}/${service}/aws4_request`;
  const h = { ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v).trim()])), host, "x-amz-content-sha256": payloadSha256Hex, "x-amz-date": amzDate };
  const names = Object.keys(h).sort(), signed = names.join(";");
  const creq = [method, path.split("/").map(enc).join("/"), query, names.map((n) => `${n}:${h[n]}\n`).join(""), signed, payloadSha256Hex].join("\n");
  const sts = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(creq)].join("\n");
  let k = hmacRaw(`AWS4${secretAccessKey}`, day);
  for (const part of [region, service, "aws4_request"]) k = hmacRaw(k, part);
  const { host: _, ...send } = h;
  return { ...send, authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope},SignedHeaders=${signed},Signature=${hmacHex(k, sts)}` };
}

/** R2 link for one object: https://<account>.r2.cloudflarestorage.com/<bucket>/<key>. */
export const presignR2 = ({ accountId, bucket, key, ...rest }) => presignGet({ host: `${accountId}.r2.cloudflarestorage.com`, path: `/${bucket}/${key}`, ...rest });
