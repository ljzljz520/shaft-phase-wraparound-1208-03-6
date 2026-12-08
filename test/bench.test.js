import { test } from "node:test";
import assert from "node:assert/strict";
import { runBench, BENCH } from "../scripts/bench.js";

test("性能：800 万对角度、20 万次拖选，整批 < 850ms", (t) => {
  runBench(); // 预热：吸收 JIT 与缓冲分配噪声
  // 共享机器上负载噪声大，取 3 次计时之最差可复现能力上界（最快的一次）
  const attempts = [];
  for (let k = 0; k < 3; k++) attempts.push(runBench().elapsedMs);
  const best = Math.min(...attempts);
  t.diagnostic(`attempts=${attempts.map((x) => x.toFixed(0)).join("/")}ms budget=${BENCH.budgetMs}ms`);
  assert.ok(
    best < BENCH.budgetMs,
    `best ${best.toFixed(1)}ms exceeds ${BENCH.budgetMs}ms (attempts: ${attempts.join(", ")})`
  );
});
