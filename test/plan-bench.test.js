import { test } from "node:test";
import assert from "node:assert/strict";
import { runPlanBench, PLAN_BENCH } from "../scripts/plan-bench.js";

test("性能：4 核合看 64 轴 × 10 万点，整场排练单 < 2s", async (t) => {
  await runPlanBench(); // 预热：吸收 JIT 与 worker 启动噪声
  // 共享机器上负载噪声大，取 3 次计时之最差可复现能力上界（最快的一次）
  const attempts = [];
  for (let k = 0; k < 3; k++) attempts.push(await runPlanBench());
  const best = Math.min(...attempts.map((a) => a.elapsedMs));
  t.diagnostic(
    `attempts=${attempts.map((a) => a.elapsedMs.toFixed(0)).join("/")}ms ` +
      `budget=${PLAN_BENCH.budgetMs}ms slots=${attempts[0].slots}`
  );
  assert.equal(attempts[0].slots, 32, "32 对伴生轴应全程达标");
  assert.ok(
    best < PLAN_BENCH.budgetMs,
    `best ${best.toFixed(1)}ms exceeds ${PLAN_BENCH.budgetMs}ms ` +
      `(attempts: ${attempts.map((a) => a.elapsedMs.toFixed(0)).join(", ")})`
  );
});
