// 生成 12 段“独立拍摄”的同步灯效夹具。
// 每段给出两轴编码盘读数序列与拍摄记录的亮灯帧区间：
// truth.sustained 为持续 ≥200ms 的亮灯段（应预留灯位），
// truth.blips 为 <200ms 的短暂擦边（仅供预览）。
// 偏置在帧边界单帧内完成切换，检测到的亮/熄时刻与拍摄记录偏差应 ≤ 1 帧。
// clip-11 与 clip-10 绑定同一轴组但两轴换号，用于核对通告落组。

import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { COUNTS_PER_REV, quantize } from "../src/encoder.js";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, "..", "fixtures", "clips");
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

const FPS = 50; // 拍摄帧率 = 采样率，1 帧 = 20ms
const MIN_HOLD_MS = 200;
const MIN_HOLD_FRAMES = (MIN_HOLD_MS / 1000) * FPS; // 10 帧
const round6 = (x) => Math.round(x * 1e6) / 1e6;
// 量化读数并归一到 [0, 360)
const reading = (deg) => {
  const q = quantize(deg) % 360;
  return round6(q < 0 ? q + 360 : q);
};

const TOLS = [4, 5, 6, 8];
let prevAxes = null;

for (let c = 1; c <= 12; c++) {
  const rnd = prng(0xc11c0000 + c);
  const toleranceDeg = TOLS[c % TOLS.length];
  const frames = 600 + ((c * 137) % 300);
  const offset = new Float64Array(frames);
  const sustained = [];
  const blips = [];

  let sign = rnd() < 0.5 ? 1 : -1;
  const offLevel = () => (sign = -sign) * (1.5 + rnd()) * toleranceDeg;
  let level = offLevel();
  let f = 30 + Math.floor(rnd() * 20);
  offset.fill(level, 0, f);

  let wantSustained = 2 + (c % 3); // 2~4 段持续亮灯
  let wantBlips = 1 + (c % 2); // 1~2 段擦边
  while (wantSustained > 0 || wantBlips > 0) {
    const isSustained = wantSustained > 0 && (wantBlips === 0 || rnd() < 0.6);
    const len = isSustained
      ? MIN_HOLD_FRAMES + Math.floor(rnd() * 50) // 200ms ~ 1.18s
      : 2 + Math.floor(rnd() * (MIN_HOLD_FRAMES - 3)); // 40ms ~ 160ms，不足 200ms
    if (f + len >= frames - 20) break;
    level = (rnd() < 0.5 ? 1 : -1) * rnd() * 0.6 * toleranceDeg;
    offset.fill(level, f, f + len);
    (isSustained ? sustained : blips).push([f, f + len]);
    f += len;
    if (isSustained) wantSustained--;
    else wantBlips--;
    const gap = Math.max(0, Math.min(25 + Math.floor(rnd() * 60), frames - 20 - f));
    level = offLevel();
    offset.fill(level, f, f + gap);
    f += gap;
    if (f >= frames - 30) break;
  }
  offset.fill(level, f);

  // 轴序列：A 平滑运动，B = A + 偏置，均按编码盘量化
  const seriesA = new Array(frames);
  const seriesB = new Array(frames);
  let a = rnd() * 360;
  const vel = 0.2 + rnd() * 0.8;
  for (let k = 0; k < frames; k++) {
    a += vel + 0.3 * Math.sin(k * 0.05);
    seriesA[k] = reading(a);
    seriesB[k] = reading(a + offset[k]);
  }

  // 轴组编号：clip-11 与 clip-10 同组但两轴换号
  let axes;
  if (c === 11 && prevAxes) axes = [prevAxes[1], prevAxes[0]];
  else axes = [2 * (c - 1), 2 * (c - 1) + 1];
  prevAxes = axes;

  const name = `clip-${String(c).padStart(2, "0")}`;
  const file = join(outDir, `${name}.json`);
  writeFileSync(
    file,
    JSON.stringify({
      case: name,
      countsPerRev: COUNTS_PER_REV,
      fps: FPS,
      toleranceDeg,
      minHoldMs: MIN_HOLD_MS,
      axes,
      frames,
      truth: { sustained, blips },
      seriesA,
      seriesB,
    }) + "\n"
  );
  console.log(
    `wrote ${file} (${frames} frames, tol=${toleranceDeg}°, axes=${axes}, ` +
      `sustained=${sustained.length}, blips=${blips.length})`
  );
}
