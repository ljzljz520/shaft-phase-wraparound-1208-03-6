// 同步灯排练排期：两轴共同达标（|Δ| ≤ 容差）的连续时段里，
// 至少持续 MIN_HOLD_MS 的才预留灯位；更短的擦边段仅供预览。
// 判定只看 |Δ|，两轴换号（入参互换）结果不变。

import { FULL_TURN, HALF_TURN } from "./phase.js";

export const MIN_HOLD_MS = 200;

// 单趟扫描达标段，返回 { reserved, preview, minSamples }。
// 区间为采样下标 [start, end)；reserved 持续 ≥ minHoldMs，preview 为擦边段。
export function compliantRuns(seriesA, seriesB, { toleranceDeg, sampleRate, minHoldMs = MIN_HOLD_MS }) {
  const n = Math.min(seriesA.length, seriesB.length);
  const minSamples = Math.max(1, Math.ceil((minHoldMs * sampleRate) / 1000));
  const reserved = [];
  const preview = [];
  let runStart = -1;
  const flush = (end) => {
    if (runStart < 0) return;
    (end - runStart >= minSamples ? reserved : preview).push([runStart, end]);
    runStart = -1;
  };
  for (let i = 0; i < n; i++) {
    let d = (seriesB[i] - seriesA[i]) % FULL_TURN;
    if (d <= -HALF_TURN) d += FULL_TURN;
    else if (d > HALF_TURN) d -= FULL_TURN;
    if (d >= -toleranceDeg && d <= toleranceDeg) {
      if (runStart < 0) runStart = i;
    } else {
      flush(i);
    }
  }
  flush(n);
  return { reserved, preview, minSamples };
}

// 灯位板：登记预留槽位并按轴组归并通告。
// 轴对按小编号在前规范化——两轴换号、同段重送都落到同一槽，不多占灯位。
export class RehearsalBoard {
  #slots = new Map();

  static pairKey(axisI, axisJ) {
    return axisI < axisJ ? `${axisI}:${axisJ}` : `${axisJ}:${axisI}`;
  }

  // 预留 [start, end)；返回 true 表示新占灯位，同组同段重送返回 false
  reserve(axisI, axisJ, run) {
    const pair = RehearsalBoard.pairKey(axisI, axisJ);
    const key = `${pair}@${run[0]}:${run[1]}`;
    if (this.#slots.has(key)) return false;
    this.#slots.set(key, { pair, start: run[0], end: run[1] });
    return true;
  }

  get size() {
    return this.#slots.size;
  }

  // 通告按轴组归并：Map<"i:j", [[start, end], ...]>，组内按开始时刻排序
  announcements() {
    const byPair = new Map();
    for (const { pair, start, end } of this.#slots.values()) {
      let list = byPair.get(pair);
      if (!list) byPair.set(pair, (list = []));
      list.push([start, end]);
    }
    for (const list of byPair.values()) list.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    return byPair;
  }
}
