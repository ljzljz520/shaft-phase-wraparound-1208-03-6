// 区间峰标索引：迭代式线段树，节点只存“峰位下标”。
// 峰 = 区间内 |diff| 最大者；并列时取先入（下标最小）者，保证 1x 与 8x 回放峰位一致。

export class PeakIndex {
  constructor(diffs) {
    const n = diffs.length;
    if (n === 0) throw new Error("PeakIndex: empty series");
    this.diffs = diffs;
    this.n = n;
    let size = 1;
    while (size < n) size <<= 1;
    this.size = size;
    // tree[i] = 该节点覆盖区间内峰位下标；空叶子用 -1
    // 内部节点稍后全部覆写，只需把 [size+n, 2*size) 的填充叶子置 -1
    const tree = new Int32Array(size << 1);
    tree.fill(-1, size + n);
    for (let i = 0; i < n; i++) tree[size + i] = i;
    for (let i = size - 1; i >= 1; i--) {
      tree[i] = better(tree[i << 1], tree[(i << 1) | 1], diffs);
    }
    this.tree = tree;
  }

  // 查询 [lo, hi) 区间峰标，返回 { index, value }；value 为有符号差值（度）。
  query(lo, hi) {
    const n = this.n;
    if (lo < 0) lo = 0;
    if (hi > n) hi = n;
    if (lo >= hi) return null;
    const { tree, diffs, size } = this;
    let bestL = -1;
    let bestR = -1;
    for (let l = lo + size, r = hi + size; l < r; l >>= 1, r >>= 1) {
      if (l & 1) bestL = better(bestL, tree[l++], diffs);
      if (r & 1) bestR = better(tree[--r], bestR, diffs);
    }
    const idx = better(bestL, bestR, diffs);
    return idx < 0 ? null : { index: idx, value: diffs[idx] };
  }
}

function better(x, y, diffs) {
  if (x < 0) return y;
  if (y < 0) return x;
  const ax = Math.abs(diffs[x]);
  const ay = Math.abs(diffs[y]);
  // 并列取较小下标：x 恒来自比 y 更靠左的区间时用 >=
  if (ax !== ay) return ax > ay ? x : y;
  return x < y ? x : y;
}
