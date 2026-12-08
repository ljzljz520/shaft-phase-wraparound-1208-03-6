// 生成确定性编码盘读数夹具：跨零、半圈、反转各 32 份。
// 读数按 16384 线/圈编码盘量化；expectedDiff 由真值计算，允差 0.05°。

import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { nearestPhaseDiff, wrapToNearest } from "../src/phase.js";
import { COUNTS_PER_REV, countsToDegrees, quantize } from "../src/encoder.js";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, "..", "fixtures");
mkdirSync(outDir, { recursive: true });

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

const TOLERANCE = 0.05;
const round6 = (x) => Math.round(x * 1e6) / 1e6;
// 量化读数并归一到 [0, 360)
const reading = (deg) => {
  const q = quantize(deg) % 360;
  return round6(q < 0 ? q + 360 : q);
};

function emit(name, readings) {
  if (readings.length !== 32) throw new Error(`${name}: need 32, got ${readings.length}`);
  const file = join(outDir, `${name}.json`);
  writeFileSync(
    file,
    JSON.stringify(
      { case: name, countsPerRev: COUNTS_PER_REV, toleranceDeg: TOLERANCE, readings },
      null,
      2
    ) + "\n"
  );
  console.log(`wrote ${file} (${readings.length} readings)`);
}

// ---- 跨零：两轴相隔约 0.1°~3° 且横跨 0° ----
{
  const rnd = prng(0x5eed0001);
  const readings = [];
  for (let i = 0; i < 32; i++) {
    const r1 = 0.05 + rnd() * 1.45; // a 距 360° 的缺口
    const r2 = 0.05 + rnd() * 1.45; // b 过 0° 的余量
    const forward = i % 2 === 0; // 交替两种跨零方向
    const trueA = forward ? 360 - r1 : r1;
    const trueB = forward ? r2 : 360 - r2;
    readings.push({
      a: reading(trueA),
      b: reading(trueB),
      expectedDiff: round6(nearestPhaseDiff(trueA, trueB)),
      note: forward ? "b 正向跨过 0°" : "b 反向跨过 0°",
    });
  }
  emit("zero-crossing", readings);
}

// ---- 半圈：恰差 180°，约定取正向 +180 ----
// 直接按计数生成：8192 计数 = 半圈；countsToDegrees 对 16384 线盘是精确值，
// 两份读数之差在浮点下恰为 ±180，保证约定正向可判定。
{
  const rnd = prng(0x5eed0002);
  const readings = [];
  for (let i = 0; i < 32; i++) {
    const countsA = Math.floor(rnd() * COUNTS_PER_REV);
    const plus = i % 2 === 0; // 交替 +180 / -180，二者均约定为 +180
    const countsB =
      (countsA + (plus ? 8192 : -8192) + COUNTS_PER_REV) % COUNTS_PER_REV;
    readings.push({
      a: countsToDegrees(countsA),
      b: countsToDegrees(countsB),
      expectedDiff: 180,
      note: plus ? "恰差 +180°" : "恰差 -180°，约定取正",
    });
  }
  emit("half-turn", readings);
}

// ---- 反转：朴素差值走了长路，最近相位差方向与其相反 ----
{
  const rnd = prng(0x5eed0003);
  const readings = [];
  for (let i = 0; i < 32; i++) {
    const trueA = rnd() * 360;
    // 朴素差值落在 (-360,-180)∪(180,360)，最近差方向必然与其相反
    const mag = 180.5 + rnd() * 179; // |rawDelta| ∈ (180.5, 359.5)
    const rawDelta = (i % 2 === 0 ? 1 : -1) * mag;
    const trueB = trueA + rawDelta;
    readings.push({
      a: reading(trueA),
      b: reading(trueB),
      naiveDelta: round6(rawDelta),
      expectedDiff: round6(wrapToNearest(rawDelta)),
      note: `朴素差 ${round6(rawDelta)}°，反转取短路`,
    });
  }
  emit("reversal", readings);
}
