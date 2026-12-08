// 回放游标：按速度倍率推进采样下标。峰标查询始终落在原始采样序列上，
// 与回放速度无关，因此 1x 与 8x 的峰位一致。

export const SPEEDS = [1, 2, 4, 8];

export class Replayer {
  constructor(sampleCount, { sampleRate = 1000 } = {}) {
    if (sampleCount <= 0) throw new Error("Replayer: empty series");
    this.sampleCount = sampleCount;
    this.sampleRate = sampleRate;
    this.speed = 1;
    this.cursor = 0; // 浮点采样下标
    this.playing = false;
  }

  setSpeed(mult) {
    if (!SPEEDS.includes(mult)) throw new Error(`unsupported speed: ${mult}`);
    this.speed = mult;
  }

  play() { this.playing = true; }
  pause() { this.playing = false; }

  // dtMs 毫秒推进；返回是否到达末尾
  tick(dtMs) {
    if (!this.playing) return false;
    this.cursor += (this.sampleRate * this.speed * dtMs) / 1000;
    if (this.cursor >= this.sampleCount) {
      this.cursor = this.sampleCount - 1;
      this.playing = false;
      return true;
    }
    return false;
  }

  seek(sampleIndex) {
    this.cursor = Math.min(Math.max(sampleIndex, 0), this.sampleCount - 1);
  }

  get index() {
    return Math.min(Math.floor(this.cursor), this.sampleCount - 1);
  }

  // 拖选时间区间 [t0Ms, t1Ms] → 采样区间 [lo, hi)，与速度无关
  intervalToSamples(t0Ms, t1Ms) {
    const lo = Math.max(0, Math.floor((Math.min(t0Ms, t1Ms) / 1000) * this.sampleRate));
    const hi = Math.min(this.sampleCount, Math.ceil((Math.max(t0Ms, t1Ms) / 1000) * this.sampleRate));
    return [lo, hi];
  }
}
