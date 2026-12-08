// 编码盘读数换算：脉冲计数 → 角度（度）。
// 16384 线/圈 → 分辨率 0.0219...°，量化误差 ≤ 0.011°，满足 0.05° 允差。

export const COUNTS_PER_REV = 16384;

export function countsToDegrees(counts) {
  return (counts / COUNTS_PER_REV) * 360;
}

// 由真值角度生成量化后的编码盘读数（度），模拟真实编码盘量化。
export function quantize(deg) {
  const counts = Math.round((deg / 360) * COUNTS_PER_REV);
  return countsToDegrees(counts);
}
