import { test } from "node:test";
import assert from "node:assert/strict";
import { PeakIndex } from "../src/peak-index.js";

function bruteForce(diffs, lo, hi) {
  let best = -1;
  for (let i = lo; i < hi; i++) {
    if (best < 0 || Math.abs(diffs[i]) > Math.abs(diffs[best])) best = i;
  }
  return best < 0 ? null : { index: best, value: diffs[best] };
}

test("基本峰标：按绝对值取峰，保留符号", () => {
  const idx = new PeakIndex([1, -5, 3, -2, 4]);
  assert.deepEqual(idx.query(0, 5), { index: 1, value: -5 });
  assert.deepEqual(idx.query(2, 5), { index: 4, value: 4 });
  assert.deepEqual(idx.query(0, 1), { index: 0, value: 1 });
});

test("并列取先入（下标最小）", () => {
  const idx = new PeakIndex([3, -3, 0, 3]);
  assert.equal(idx.query(0, 4).index, 0);
  assert.equal(idx.query(1, 4).index, 1);
});

test("区间钳制与空区间", () => {
  const idx = new PeakIndex([2, -7, 5]);
  assert.deepEqual(idx.query(-10, 99), { index: 1, value: -7 });
  assert.equal(idx.query(2, 2), null);
  assert.equal(idx.query(3, 1), null);
});

test("单元素序列", () => {
  const idx = new PeakIndex([-42]);
  assert.deepEqual(idx.query(0, 1), { index: 0, value: -42 });
});

test("空序列抛错", () => {
  assert.throws(() => new PeakIndex([]));
});

test("随机序列与暴力扫描一致（含 2 的幂长度）", () => {
  let s = 12345;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (const n of [1, 2, 3, 64, 100, 256, 1000]) {
    const diffs = Array.from({ length: n }, () => (rnd() - 0.5) * 360);
    const idx = new PeakIndex(diffs);
    for (let q = 0; q < 200; q++) {
      const lo = Math.floor(rnd() * n);
      const hi = lo + 1 + Math.floor(rnd() * (n - lo));
      assert.deepEqual(idx.query(lo, hi), bruteForce(diffs, lo, hi), `n=${n} [${lo},${hi})`);
    }
  }
});
