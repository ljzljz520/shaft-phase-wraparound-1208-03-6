import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { nearestPhaseDiff } from "../src/phase.js";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures");
const load = (name) => JSON.parse(readFileSync(join(dir, `${name}.json`), "utf8"));

for (const name of ["zero-crossing", "half-turn", "reversal"]) {
  test(`夹具 ${name}: 32 份读数，误差 ≤ 0.05°`, () => {
    const fx = load(name);
    assert.equal(fx.readings.length, 32);
    assert.equal(fx.toleranceDeg, 0.05);
    for (const [i, r] of fx.readings.entries()) {
      const got = nearestPhaseDiff(r.a, r.b);
      const err = Math.abs(got - r.expectedDiff);
      assert.ok(
        err <= fx.toleranceDeg,
        `#${i} a=${r.a} b=${r.b}: got ${got}, expected ${r.expectedDiff}, err ${err}`
      );
    }
  });
}

test("跨零夹具确为跨零：真值差不超过 3°", () => {
  for (const r of load("zero-crossing").readings) {
    assert.ok(Math.abs(r.expectedDiff) <= 3, `expectedDiff=${r.expectedDiff}`);
  }
});

test("半圈夹具全部恰为 +180（约定正向）", () => {
  for (const r of load("half-turn").readings) {
    assert.equal(r.expectedDiff, 180);
    assert.equal(nearestPhaseDiff(r.a, r.b), 180);
  }
});

test("反转夹具：朴素差走长路，最近差方向相反", () => {
  for (const r of load("reversal").readings) {
    assert.ok(Math.abs(r.naiveDelta) > 180, `naiveDelta=${r.naiveDelta}`);
    assert.ok(Math.sign(r.expectedDiff) === -Math.sign(r.naiveDelta));
    const got = nearestPhaseDiff(r.a, r.b);
    assert.ok(Math.abs(got - r.expectedDiff) <= 0.05);
  }
});
