// Hashing and signing primitives (Workers: needs compatibility flag "nodejs_compat" for node:crypto).
// Synchronous on purpose: Durable Object writes happen inside transactionSync(), which cannot await.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const sha256Hex = (data) => createHash("sha256").update(data).digest("hex");
export const hmacHex = (key, data) => createHmac("sha256", key).update(data).digest("hex");
export const hmacRaw = (key, data) => createHmac("sha256", key).update(data).digest();

/** Constant-time string comparison (both sides hashed first, so length differences leak nothing). */
export function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  return timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest()) && a.length === b.length;
}
