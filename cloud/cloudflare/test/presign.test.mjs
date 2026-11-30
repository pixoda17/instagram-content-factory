import { test } from "node:test";
import assert from "node:assert/strict";
import { presignGet, presignR2, signHeaders } from "../src/presign.js";

test("SigV4 header signing matches the AWS documentation GET-object example exactly", () => {
  const h = signHeaders({ method: "GET", host: "examplebucket.s3.amazonaws.com", path: "/test.txt", headers: { Range: "bytes=0-9" }, payloadSha256Hex: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", region: "us-east-1", now: new Date("2013-05-24T00:00:00Z") });
  assert.match(h.authorization, /SignedHeaders=host;range;x-amz-content-sha256;x-amz-date,Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41$/);
  assert.equal(h.host, undefined);
});
import { FakeR2, clock } from "./harness.mjs";

test("SigV4 presigned GET matches the AWS documentation example exactly", () => {
  // AWS S3 docs, "Authenticating Requests: Using Query Parameters" example (public example credentials).
  const url = presignGet({ host: "examplebucket.s3.amazonaws.com", path: "/test.txt", accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", region: "us-east-1", expires: 86400, now: new Date("2013-05-24T00:00:00Z") });
  assert.equal(url, "https://examplebucket.s3.amazonaws.com/test.txt?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request&X-Amz-Date=20130524T000000Z&X-Amz-Expires=86400&X-Amz-SignedHeaders=host&X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404");
});

test("R2 private links: work for one object until they expire; tampering or other objects fail", () => {
  const clk = clock("2026-12-01T03:30:00Z"), r2 = new FakeR2({ clk });
  r2.put("campaign/r1/abc.mp4", Buffer.from("video"));
  const link = presignR2({ accountId: r2.accountId, bucket: r2.bucket, key: "campaign/r1/abc.mp4", accessKeyId: r2.accessKeyId, secretAccessKey: r2.secretAccessKey, expires: 3600, now: clk.now() });
  assert.match(link, /^https:\/\/acct123\.r2\.cloudflarestorage\.com\/creamstack-reels\/campaign\/r1\/abc\.mp4\?/);
  assert.equal(r2.serve(link).status, 200);
  assert.equal(r2.serve(link.replace("abc.mp4", "xyz.mp4")).status, 403, "another object with the same signature");
  assert.equal(r2.serve(link.replace(/X-Amz-Expires=3600/, "X-Amz-Expires=86400")).status, 403, "longer validity forged");
  clk.advance(3601 * 1000);
  assert.equal(r2.serve(link).reason, "expired");
  assert.throws(() => presignR2({ accountId: "a", bucket: "b", key: "k", accessKeyId: "", secretAccessKey: "" }), /access keys/);
  assert.throws(() => presignR2({ accountId: "a", bucket: "b", key: "k", accessKeyId: "x", secretAccessKey: "y", expires: 999999 }), /expires/);
});
