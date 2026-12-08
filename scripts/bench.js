// 性能基准：单核对 800 万对角度完成 20 万次拖选（区间峰标查询），
// 计时区段 = 差值序列计算 + 峰标索引构建 + 20 万次查询，门槛 850ms。

import { performance } from "node:perf_hooks";
import { diffSeries } from "../src/phase.js";
import { PeakIndex } from "../src/peak-index.js";

export const BENCH = {
  pairs: 8_000_000,
  queries: 200_000,
  budgetMs: 850,
};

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

// 生成确定性角度序列（数据准备在计时区外）
export function makeSeries(n, seed) {
  const rnd = prng(seed);
  const a = new Float64Array(n);
  const b = new Float64Array(n);
  let pa = rnd() * 360;
  let pb = rnd() * 360;
  for (let i = 0; i < n; i++) {
    pa += (rnd() - 0.5) * 4;
    pb += (rnd() - 0.5) * 4;
    a[i] = pa;
    b[i] = pb;
  }
  return [a, b];
}

export function runBench({ pairs, queries } = BENCH) {
  const [a, b] = makeSeries(pairs, 0xbeef);

  // 拖选区间在计时区外预生成，避免把随机数开销算进查询
  const rnd = prng(0xcafe);
  const los = new Int32Array(queries);
  const his = new Int32Array(queries);
  for (let i = 0; i < queries; i++) {
    const lo = Math.floor(rnd() * (pairs - 2));
    const len = 1 + Math.floor(rnd() * Math.min(pairs - lo, 1_000_000));
    los[i] = lo;
    his[i] = lo + len;
  }

  const t0 = performance.now();
  const diffs = diffSeries(a, b);
  const index = new PeakIndex(diffs);
  let checksum = 0;
  for (let i = 0; i < queries; i++) {
    const peak = index.query(los[i], his[i]);
    checksum += peak.value;
  }
  const elapsedMs = performance.now() - t0;
  return { elapsedMs, checksum, pairs, queries };
}

import { pathToFileURL } from "node:url";

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = runBench();
  console.log(
    `pairs=${r.pairs} queries=${r.queries} elapsed=${r.elapsedMs.toFixed(1)}ms ` +
      `budget=${BENCH.budgetMs}ms checksum=${r.checksum.toFixed(6)}`
  );
  if (r.elapsedMs > BENCH.budgetMs) {
    console.error(`SLOW: ${r.elapsedMs.toFixed(1)}ms exceeds ${BENCH.budgetMs}ms budget`);
    process.exit(1);
  }
  console.log("OK: within budget");
}
