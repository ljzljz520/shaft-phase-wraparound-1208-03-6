import { test } from "node:test";
import assert from "node:assert/strict";
import { nearestPhaseDiff, wrapToNearest, diffSeries } from "../src/phase.js";

test("跨零：相隔两度仍显示两度", () => {
  assert.equal(nearestPhaseDiff(359, 1), 2);
  assert.equal(nearestPhaseDiff(1, 359), -2);
  assert.equal(nearestPhaseDiff(359.5, 0.5), 1);
  assert.equal(nearestPhaseDiff(0.5, 359.5), -1);
});

test("跨零：恰在边界的一度", () => {
  assert.equal(nearestPhaseDiff(360, 1), 1);
  assert.equal(nearestPhaseDiff(-0.5, 0.5), 1);
});

test("恰差半圈取试验约定的正向 +180", () => {
  assert.equal(nearestPhaseDiff(10, 190), 180);
  assert.equal(nearestPhaseDiff(190, 10), 180); // -180 约定为 +180
  assert.equal(nearestPhaseDiff(0, 180), 180);
  assert.equal(nearestPhaseDiff(0, -180), 180);
  assert.equal(nearestPhaseDiff(270, 90), 180);
});

test("反转：朴素差走长路时取短路", () => {
  assert.equal(nearestPhaseDiff(10, 350), -20);
  assert.equal(nearestPhaseDiff(350, 10), 20);
  assert.equal(nearestPhaseDiff(0, 181), -179);
  assert.equal(nearestPhaseDiff(0, -181), 179);
});

test("多圈输入先取模", () => {
  assert.equal(nearestPhaseDiff(0, 540), 180);
  assert.equal(nearestPhaseDiff(0, 722), 2);
  assert.equal(nearestPhaseDiff(-720, 2), 2);
  assert.equal(nearestPhaseDiff(725, 1082), -3);
});

test("零差不返回 -0", () => {
  const d = nearestPhaseDiff(5, 5);
  assert.equal(d, 0);
  assert.ok(!Object.is(d, -0));
  assert.ok(!Object.is(nearestPhaseDiff(360, 0), -0));
});

test("非有限输入返回 NaN", () => {
  assert.ok(Number.isNaN(wrapToNearest(NaN)));
  assert.ok(Number.isNaN(wrapToNearest(Infinity)));
});

test("diffSeries 与逐点一致", () => {
  const a = [359, 10, 0, 190, 720.25];
  const b = [1, 350, 180, 10, 720.75];
  const d = diffSeries(a, b);
  assert.deepEqual(
    [...d],
    a.map((ai, i) => nearestPhaseDiff(ai, b[i]))
  );
});
