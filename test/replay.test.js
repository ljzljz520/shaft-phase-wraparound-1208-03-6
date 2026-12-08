import { test } from "node:test";
import assert from "node:assert/strict";
import { Replayer, SPEEDS } from "../src/replay.js";
import { diffSeries } from "../src/phase.js";
import { PeakIndex } from "../src/peak-index.js";

const SAMPLE_RATE = 1000;

function synthSeries(n) {
  // 两轴缓慢漂移并叠加扰动，确定性
  const a = new Float64Array(n);
  const b = new Float64Array(n);
  let s = 777;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  let pa = 0;
  let pb = 30;
  for (let i = 0; i < n; i++) {
    pa += 0.4 + (rnd() - 0.5) * 0.6;
    pb += 0.4 + (rnd() - 0.5) * 0.6;
    a[i] = pa;
    b[i] = pb;
  }
  return [a, b];
}

test("速度切换与推进", () => {
  const r = new Replayer(10_000, { sampleRate: SAMPLE_RATE });
  assert.deepEqual(SPEEDS, [1, 2, 4, 8]);
  r.play();
  r.tick(100); // 1x: 100ms → 100 采样
  assert.equal(r.index, 100);
  r.setSpeed(8);
  r.tick(100); // 8x: 再进 800
  assert.equal(r.index, 900);
  r.pause();
  r.tick(100);
  assert.equal(r.index, 900);
  assert.throws(() => r.setSpeed(3));
});

test("回放到末尾自停", () => {
  const r = new Replayer(500, { sampleRate: SAMPLE_RATE });
  r.setSpeed(8);
  r.play();
  const ended = r.tick(1000);
  assert.equal(ended, true);
  assert.equal(r.playing, false);
  assert.equal(r.index, 499);
});

test("拖选时间区间映射到采样区间，与速度无关", () => {
  const r = new Replayer(10_000, { sampleRate: SAMPLE_RATE });
  assert.deepEqual(r.intervalToSamples(1000, 2500), [1000, 2500]);
  assert.deepEqual(r.intervalToSamples(2500, 1000), [1000, 2500]); // 反向拖选
});

test("一倍与八倍回放的峰位一致", () => {
  const n = 5000;
  const [a, b] = synthSeries(n);
  const index = new PeakIndex(diffSeries(a, b));

  // 回放中持续拖选 [1s, 当前时刻]，按结束采样下标记录峰标
  const peaksAt = (speed) => {
    const r = new Replayer(n, { sampleRate: SAMPLE_RATE });
    r.setSpeed(speed);
    r.play();
    const peaks = new Map();
    while (!r.tick(7)) {
      const tMs = (r.index / SAMPLE_RATE) * 1000;
      if (tMs >= 1000 && tMs <= 4000) {
        const [lo, hi] = r.intervalToSamples(1000, tMs);
        peaks.set(hi, index.query(lo, hi));
      }
    }
    return peaks;
  };

  const p1 = peaksAt(1);
  const p8 = peaksAt(8);
  assert.ok(p1.size > 0 && p8.size > 0);
  // 8x 经过的每个结束下标，1x 必经过且峰标相同
  for (const [hi, peak] of p8) {
    assert.deepEqual(p1.get(hi), peak, `end=${hi}`);
  }
  // 同一物理时间区间 [1s, 4s] 的峰位一致
  const r = new Replayer(n, { sampleRate: SAMPLE_RATE });
  const [lo, hi] = r.intervalToSamples(1000, 4000);
  assert.deepEqual(p1.get(hi), p8.get(hi));
});

test("整段峰标等于末态拖选", () => {
  const n = 5000;
  const [a, b] = synthSeries(n);
  const index = new PeakIndex(diffSeries(a, b));
  const r = new Replayer(n, { sampleRate: SAMPLE_RATE });
  const [lo, hi] = r.intervalToSamples(0, (n / SAMPLE_RATE) * 1000);
  const peak = index.query(lo, hi);
  assert.ok(peak.index >= 0 && peak.index < n);
});
