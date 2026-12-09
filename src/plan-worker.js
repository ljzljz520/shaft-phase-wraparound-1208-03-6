// 排练排期 worker：在共享轴数据上扫自己分到的轴对，回传达标段。
import { parentPort, workerData } from "node:worker_threads";
import { compliantRuns } from "./rehearsal.js";

const { sab, points, pairs, opts } = workerData;
const data = new Float64Array(sab);
const out = [];
for (const [i, j] of pairs) {
  const a = data.subarray(i * points, (i + 1) * points);
  const b = data.subarray(j * points, (j + 1) * points);
  const { reserved, preview } = compliantRuns(a, b, opts);
  if (reserved.length || preview.length) out.push([i, j, reserved, preview]);
}
parentPort.postMessage(out);
