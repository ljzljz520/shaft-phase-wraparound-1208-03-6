// 有方向的最近相位差核心运算。
// 约定：差值落在 (-180, 180]；恰差半圈时取试验约定的正向 +180。

export const FULL_TURN = 360;
export const HALF_TURN = 180;

export function wrapToNearest(deg) {
  if (!Number.isFinite(deg)) return NaN;
  let d = deg % FULL_TURN;
  if (d <= -HALF_TURN) d += FULL_TURN;
  else if (d > HALF_TURN) d -= FULL_TURN;
  // 归一化 -0，避免显示 "-0.000"
  return d === 0 ? 0 : d;
}

// b 相对 a 的有方向最近相位差（度）。正值表示 b 沿正向领先 a。
export function nearestPhaseDiff(a, b) {
  return wrapToNearest(b - a);
}

// 批量计算两轴角度序列的有方向最近相位差，返回 Float64Array。
export function diffSeries(seriesA, seriesB) {
  const n = Math.min(seriesA.length, seriesB.length);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let d = (seriesB[i] - seriesA[i]) % FULL_TURN;
    if (d <= -HALF_TURN) d += FULL_TURN;
    else if (d > HALF_TURN) d -= FULL_TURN;
    out[i] = d === 0 ? 0 : d;
  }
  return out;
}
