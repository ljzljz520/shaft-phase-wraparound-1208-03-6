// 多核整场排练单：轴数据放共享缓冲，worker 分片扫配对，主线程归并进灯位板。
import { Worker } from "node:worker_threads";
import { RehearsalBoard } from "./rehearsal.js";

export const CREW = 4; // 四核合看

export function allPairs(axes) {
  const pairs = [];
  for (let i = 0; i < axes; i++)
    for (let j = i + 1; j < axes; j++) pairs.push([i, j]);
  return pairs;
}

function runWorker(workerData) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./plan-worker.js", import.meta.url), { workerData });
    worker.once("message", resolve);
    worker.once("error", reject);
    worker.once("exit", (code) => {
      if (code !== 0) reject(new Error(`plan-worker exited ${code}`));
    });
  });
}

// buffer：axes × points 的 Float64 数据（SharedArrayBuffer 零拷贝；
// 普通 ArrayBuffer 先拷入共享缓冲）。返回 { entries, board }，
// entries 按轴对有序，board 已归并全部预留槽位（换号/重送不重复占位）。
export async function buildRehearsalList(
  buffer,
  { axes, points, pairs = allPairs(axes), workerCount = CREW },
  opts
) {
  let sab = buffer;
  if (!(buffer instanceof SharedArrayBuffer)) {
    sab = new SharedArrayBuffer(buffer.byteLength);
    new Uint8Array(sab).set(new Uint8Array(buffer));
  }
  const per = Math.ceil(pairs.length / workerCount) || 1;
  const jobs = [];
  for (let w = 0; w < workerCount; w++) {
    const slice = pairs.slice(w * per, (w + 1) * per);
    if (slice.length) jobs.push(runWorker({ sab, points, pairs: slice, opts }));
  }
  const board = new RehearsalBoard();
  const entries = [];
  for (const chunk of await Promise.all(jobs)) {
    for (const [i, j, reserved, preview] of chunk) {
      for (const run of reserved) board.reserve(i, j, run);
      entries.push({ axes: [i, j], reserved, preview });
    }
  }
  return { entries, board };
}
