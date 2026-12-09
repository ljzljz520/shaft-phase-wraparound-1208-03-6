import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRehearsalList, allPairs, CREW } from "../src/parallel-plan.js";
import { compliantRuns, RehearsalBoard } from "../src/rehearsal.js";

const OPTS = { toleranceDeg: 5, sampleRate: 1000 };

// 小剧场：轴 2 与 5 全程同步（差 1.5°），轴 0 与 1 前半段同步（差 -2°），
// 其余轴独立游走
function makeTheater(axes, points) {
  const sab = new SharedArrayBuffer(axes * points * Float64Array.BYTES_PER_ELEMENT);
  const data = new Float64Array(sab);
  let s = 42;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let k = 0; k < axes; k++) {
    let p = rnd() * 360;
    for (let i = 0; i < points; i++) {
      p += (rnd() - 0.5) * 3;
      data[k * points + i] = p;
    }
  }
  if (axes > 5) {
    for (let i = 0; i < points; i++) data[5 * points + i] = data[2 * points + i] + 1.5;
  }
  if (axes > 1) {
    for (let i = 0; i < points / 2; i++) data[1 * points + i] = data[0 * points + i] - 2;
  }
  return { sab, data };
}

test("并行排练单与逐对串行一致", async () => {
  const axes = 8;
  const points = 4000;
  const { sab, data } = makeTheater(axes, points);
  const { entries, board } = await buildRehearsalList(
    sab,
    { axes, points, workerCount: CREW },
    OPTS
  );

  const series = (k) => data.subarray(k * points, (k + 1) * points);
  const serial = new RehearsalBoard();
  for (const [i, j] of allPairs(axes)) {
    const { reserved } = compliantRuns(series(i), series(j), OPTS);
    for (const run of reserved) serial.reserve(i, j, run);
  }
  assert.equal(board.size, serial.size);
  assert.deepEqual(board.announcements(), serial.announcements());

  // 实测达标的组确实收到通告
  const ann = board.announcements();
  assert.deepEqual(ann.get("2:5"), [[0, points]]);
  assert.deepEqual(ann.get("0:1"), [[0, points / 2]]);
  assert.ok(entries.length > 0);
});

test("配对子集、空配对与普通 ArrayBuffer", async () => {
  const axes = 4;
  const points = 1000;
  const { sab } = makeTheater(axes, points);
  const subset = await buildRehearsalList(sab, { axes, points, pairs: [[0, 1]], workerCount: 4 }, OPTS);
  assert.deepEqual([...subset.board.announcements().keys()], ["0:1"]);
  assert.deepEqual(subset.board.announcements().get("0:1"), [[0, points / 2]]);

  const empty = await buildRehearsalList(sab, { axes, points, pairs: [], workerCount: 4 }, OPTS);
  assert.equal(empty.board.size, 0);
  assert.deepEqual(empty.entries, []);

  // 普通 ArrayBuffer 也能算（内部拷入共享缓冲）
  const plain = new ArrayBuffer(sab.byteLength);
  new Uint8Array(plain).set(new Uint8Array(sab));
  const viaCopy = await buildRehearsalList(plain, { axes, points, pairs: [[0, 1]], workerCount: 2 }, OPTS);
  assert.deepEqual(viaCopy.board.announcements().get("0:1"), [[0, points / 2]]);
});

test("换号的两路提交归并到同一组，不多占灯位", async () => {
  const axes = 4;
  const points = 1000;
  const { sab } = makeTheater(axes, points);
  // 同一对轴以两种编号顺序各算一遍（模拟两轴换号后重送）
  const ab = await buildRehearsalList(sab, { axes, points, pairs: [[0, 1]], workerCount: 2 }, OPTS);
  const ba = await buildRehearsalList(sab, { axes, points, pairs: [[1, 0]], workerCount: 2 }, OPTS);
  const board = new RehearsalBoard();
  for (const { entries } of [ab, ba]) {
    for (const { axes: pair, reserved } of entries) {
      for (const run of reserved) board.reserve(pair[0], pair[1], run);
    }
  }
  assert.equal(board.size, 1);
  assert.deepEqual([...board.announcements().keys()], ["0:1"]);
});
