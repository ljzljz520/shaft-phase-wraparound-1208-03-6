import { test } from "node:test";
import assert from "node:assert/strict";
import { compliantRuns, RehearsalBoard, MIN_HOLD_MS } from "../src/rehearsal.js";

// 造一对序列：默认偏置 90°（远超容差），segments 为 [开始, 长度, 偏置]
function synth(n, segments) {
  const a = new Float64Array(n);
  const b = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    a[i] = (i * 7.3) % 360;
    b[i] = a[i] + 90;
  }
  for (const [start, len, off] of segments) {
    for (let i = start; i < start + len; i++) b[i] = a[i] + off;
  }
  return [a, b];
}

test("共同达标 ≥200ms 才预留，擦边段仅预览", () => {
  // 50 采样/秒 → 200ms = 10 采样
  const [a, b] = synth(1000, [
    [100, 10, 2], // 恰 200ms → 预留
    [300, 9, 2], // 180ms 擦边 → 预览
    [500, 40, -3], // 800ms → 预留
  ]);
  const { reserved, preview, minSamples } = compliantRuns(a, b, {
    toleranceDeg: 5,
    sampleRate: 50,
  });
  assert.equal(MIN_HOLD_MS, 200);
  assert.equal(minSamples, 10);
  assert.deepEqual(reserved, [
    [100, 110],
    [500, 540],
  ]);
  assert.deepEqual(preview, [[300, 309]]);
});

test("跨零附近也算达标：359.5° 与 0.5° 只差 1°", () => {
  const a = new Float64Array(300).fill(359.5);
  const b = new Float64Array(300).fill(0.5);
  const { reserved, preview } = compliantRuns(a, b, { toleranceDeg: 5, sampleRate: 1000 });
  assert.deepEqual(reserved, [[0, 300]]);
  assert.deepEqual(preview, []);
});

test("恰差半圈（约定 +180）永不落入容差", () => {
  const a = new Float64Array(300).fill(10);
  const b = new Float64Array(300).fill(190);
  const { reserved, preview } = compliantRuns(a, b, { toleranceDeg: 179, sampleRate: 50 });
  assert.deepEqual(reserved, []);
  assert.deepEqual(preview, []);
});

test("两轴换号：达标段完全相同", () => {
  let s = 2024;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const n = 20_000;
  const a = new Float64Array(n);
  const b = new Float64Array(n);
  let pa = 0;
  let pb = 3;
  for (let i = 0; i < n; i++) {
    pa += (rnd() - 0.5) * 3;
    pb += (rnd() - 0.5) * 3;
    a[i] = pa;
    b[i] = pb;
  }
  const opts = { toleranceDeg: 6, sampleRate: 1000 };
  const ab = compliantRuns(a, b, opts);
  const ba = compliantRuns(b, a, opts);
  assert.deepEqual(ba.reserved, ab.reserved);
  assert.deepEqual(ba.preview, ab.preview);
});

test("换号重送同段：通告仍落到实测达标的组，不多占灯位", () => {
  const board = new RehearsalBoard();
  assert.equal(board.reserve(2, 7, [100, 200]), true);
  assert.equal(board.reserve(7, 2, [100, 200]), false); // 换号重送同一段
  assert.equal(board.size, 1);
  const ann = board.announcements();
  assert.deepEqual([...ann.keys()], ["2:7"]);
  assert.deepEqual(ann.get("2:7"), [[100, 200]]);
});

test("同段重送不多占，异段另占且通告按开始时刻排序", () => {
  const board = new RehearsalBoard();
  board.reserve(2, 7, [300, 400]);
  board.reserve(2, 7, [100, 200]);
  assert.equal(board.reserve(2, 7, [100, 200]), false);
  assert.equal(board.size, 2);
  assert.deepEqual(board.announcements().get("2:7"), [
    [100, 200],
    [300, 400],
  ]);
  // 别的轴组互不影响
  board.reserve(9, 4, [100, 200]);
  assert.deepEqual([...board.announcements().keys()].sort(), ["2:7", "4:9"]);
});

test("自定义 minHoldMs 与采样率换算", () => {
  const [a, b] = synth(1000, [[100, 25, 2]]); // 25 采样
  const opts = { toleranceDeg: 5, sampleRate: 50, minHoldMs: 500 }; // 500ms = 25 采样
  const { reserved, minSamples } = compliantRuns(a, b, opts);
  assert.equal(minSamples, 25);
  assert.deepEqual(reserved, [[100, 125]]);
});

test("空序列与不等长序列", () => {
  const opts = { toleranceDeg: 5, sampleRate: 50 };
  assert.deepEqual(compliantRuns([], [], opts), { reserved: [], preview: [], minSamples: 10 });
  const a = new Float64Array(100); // 全 0
  const b = new Float64Array(60); // 全 0，只有 60 点
  const { reserved } = compliantRuns(a, b, opts);
  assert.deepEqual(reserved, [[0, 60]]); // 按较短序列截断
});
