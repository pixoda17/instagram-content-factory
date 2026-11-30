// CPU budget regression check (Workers Free: 10 ms per invocation / Workflow step). Elapsed time with in-process
// fakes is an upper bound of CPU. Medians must stay under the limit for every Worker step, handler and Durable Object
// method; Worker steps must also stay under it at the 95th percentile. Cold (first-call) figures are reported, not
// asserted: they include Node's one-time module/JIT warm-up (see README, "CPU").
import { test } from "node:test";
import assert from "node:assert/strict";
import { measure } from "../tools/measure-cpu.mjs";

test("every operation fits the Workers Free CPU budget at end-of-campaign size (360 ledger lines, 30 Reels)", { timeout: 300000 }, async () => {
  const rep = await measure({ iterations: 12 });
  const over = rep.stats.filter((s) => s.warm_p50_ms >= rep.limit_ms || (/^step |handler/.test(s.operation) && s.warm_p95_ms >= rep.limit_ms));
  assert.deepEqual(over.map((s) => `${s.operation}: p50 ${s.warm_p50_ms} ms, p95 ${s.warm_p95_ms} ms`), []);
  assert.equal(rep.ledger_lines, 360);
});
