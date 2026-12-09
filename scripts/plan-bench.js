// 整场排练单基准：64 轴 × 每轴 10 万点，全配对 2016 组，4 核 worker 合看，
// 计时区段 = 并行扫描 + 归并通告（轴数据准备在计时区外），门槛 2000ms。

import { performance } from "node:perf_hooks";
import { pathToFileURL } from "node:url";
import { buildRehearsalList, allPairs, CREW } from "../src/parallel-plan.js";
import { MIN_HOLD_MS } from "../src/rehearsal.js";

export const PLAN_BENCH = {
  axes: 64,
  points: 100_000,
  toleranceDeg: 5,
  sampleRate: 1000,
  minHoldMs: MIN_HOLD_MS,
  budgetMs: 2000,
};

// mulberry32 确定性伪随机
function prng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 确定性轴数据：64 轴同速旋转，32 条基准轴相位等间隔分布（相距 11.25°，
// 两两恒在 5° 容差带外），每条基准轴带一个 +1° 相位的伴生轴。
// 伴生对全程达标（32 个灯位），其余配对全程在带外，不产生擦边段。
export function makeAxes({ axes, points }, seed) {
  const sab = new SharedArrayBuffer(axes * points * Float64Array.BYTES_PER_ELEMENT);
  const data = new Float64Array(sab);
  const rnd = prng(seed);
  const halves = axes / 2;
  const vel = 0.3; // °/采样
  for (let k = 0; k < halves; k++) {
    const phase = k * 11.25 + rnd() * 0.5;
    const base = k * points;
    const companion = (k + halves) * points;
    let p = phase;
    for (let i = 0; i < points; i++) {
      p += vel;
      data[base + i] = p + (rnd() - 0.5) * 0.5;
      data[companion + i] = p + 1 + (rnd() - 0.5) * 1;
    }
  }
  return sab;
}

export async function runPlanBench(params = PLAN_BENCH) {
  const sab = makeAxes(params, 0xbeef);
  const t0 = performance.now();
  const { entries, board } = await buildRehearsalList(
    sab,
    { axes: params.axes, points: params.points, pairs: allPairs(params.axes), workerCount: CREW },
    {
      toleranceDeg: params.toleranceDeg,
      sampleRate: params.sampleRate,
      minHoldMs: params.minHoldMs,
    }
  );
  const elapsedMs = performance.now() - t0;
  return { elapsedMs, slots: board.size, entries: entries.length, ...params };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = await runPlanBench();
  console.log(
    `axes=${r.axes} points=${r.points} pairs=${(r.axes * (r.axes - 1)) / 2} ` +
      `slots=${r.slots} entries=${r.entries} elapsed=${r.elapsedMs.toFixed(1)}ms budget=${r.budgetMs}ms`
  );
  if (r.elapsedMs > r.budgetMs) {
    console.error(`SLOW: ${r.elapsedMs.toFixed(1)}ms exceeds ${r.budgetMs}ms budget`);
    process.exit(1);
  }
  console.log("OK: within budget");
}
