import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { compliantRuns, RehearsalBoard } from "../src/rehearsal.js";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "clips");
const clips = readdirSync(dir)
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")));

const planOf = (clip, swap = false) => {
  const [x, y] = swap ? [clip.seriesB, clip.seriesA] : [clip.seriesA, clip.seriesB];
  return compliantRuns(x, y, {
    toleranceDeg: clip.toleranceDeg,
    sampleRate: clip.fps,
    minHoldMs: clip.minHoldMs,
  });
};

test("夹具为 12 段独立拍摄的灯效，持续段与擦边段俱全", () => {
  assert.equal(clips.length, 12);
  for (const clip of clips) {
    assert.ok(clip.truth.sustained.length >= 1, `${clip.case} 缺持续段`);
    assert.ok(clip.truth.blips.length >= 1, `${clip.case} 缺擦边段`);
    assert.equal(clip.seriesA.length, clip.frames);
    assert.equal(clip.seriesB.length, clip.frames);
  }
});

for (const clip of clips) {
  test(`${clip.case}: 亮灯与熄灯时刻偏差 ≤ 一帧`, () => {
    const { reserved, preview } = planOf(clip);
    assert.equal(
      reserved.length,
      clip.truth.sustained.length,
      `持续亮灯段数不符：${JSON.stringify(reserved)} vs ${JSON.stringify(clip.truth.sustained)}`
    );
    for (const [k, run] of reserved.entries()) {
      const want = clip.truth.sustained[k];
      assert.ok(Math.abs(run[0] - want[0]) <= 1, `亮灯帧 ${run[0]} vs 拍摄 ${want[0]}`);
      assert.ok(Math.abs(run[1] - want[1]) <= 1, `熄灯帧 ${run[1]} vs 拍摄 ${want[1]}`);
    }
    assert.equal(
      preview.length,
      clip.truth.blips.length,
      `擦边段数不符：${JSON.stringify(preview)} vs ${JSON.stringify(clip.truth.blips)}`
    );
    for (const [k, run] of preview.entries()) {
      const want = clip.truth.blips[k];
      assert.ok(Math.abs(run[0] - want[0]) <= 1, `擦边亮灯帧 ${run[0]} vs 拍摄 ${want[0]}`);
      assert.ok(Math.abs(run[1] - want[1]) <= 1, `擦边熄灯帧 ${run[1]} vs 拍摄 ${want[1]}`);
    }
  });

  test(`${clip.case}: 两轴换号达标段不变`, () => {
    const ab = planOf(clip);
    const ba = planOf(clip, true);
    assert.deepEqual(ba.reserved, ab.reserved);
    assert.deepEqual(ba.preview, ab.preview);
  });
}

test("12 段登记后重送不多占灯位，通告按实测达标的组归并", () => {
  const board = new RehearsalBoard();
  const feed = () => {
    for (const clip of clips) {
      for (const run of planOf(clip).reserved) board.reserve(clip.axes[0], clip.axes[1], run);
    }
  };
  feed();
  const total = clips.reduce((n, c) => n + c.truth.sustained.length, 0);
  assert.equal(board.size, total);
  feed(); // 整场重送
  assert.equal(board.size, total);

  const ann = board.announcements();
  for (const clip of clips) {
    const key = RehearsalBoard.pairKey(clip.axes[0], clip.axes[1]);
    assert.ok(ann.has(key), `${clip.case} 的通告未落到轴组 ${key}`);
  }
  // clip-10 与 clip-11 绑定同一轴组、两轴换号：通告落同一组
  const k10 = RehearsalBoard.pairKey(...clips[9].axes);
  const k11 = RehearsalBoard.pairKey(...clips[10].axes);
  assert.equal(k10, k11);
  assert.equal(
    ann.get(k10).length,
    clips[9].truth.sustained.length + clips[10].truth.sustained.length
  );
});
