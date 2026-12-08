import { test } from "node:test";
import assert from "node:assert/strict";
import { get } from "node:http";
import { createStaticServer } from "../server.js";

const rawGet = (port, path) =>
  new Promise((resolve, reject) => {
    get({ host: "localhost", port, path }, (res) => {
      res.resume();
      res.on("end", () => resolve(res.statusCode));
    }).on("error", reject);
  });

test("静态服务器：页面与核心模块可访问，路径穿越被拒", async () => {
  const server = createStaticServer();
  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;
  const base = `http://localhost:${port}`;
  try {
    const index = await fetch(`${base}/`);
    assert.equal(index.status, 200);
    assert.match(index.headers.get("content-type"), /text\/html/);
    assert.match(await index.text(), /双转轴相位比较仪/);

    const app = await fetch(`${base}/app.js`);
    assert.equal(app.status, 200);
    assert.match(app.headers.get("content-type"), /text\/javascript/);

    const phase = await fetch(`${base}/src/phase.js`);
    assert.equal(phase.status, 200);
    assert.match(await phase.text(), /nearestPhaseDiff/);

    // 原始路径（不经客户端 URL 规范化）验证服务端防护：
    // 普通 ../ 被 URL 解析器规范化后落到 root 内 → 404；
    // %2f 解码出的 ../ 逃过规范化 → 被 startsWith 守卫拦下 → 403
    assert.equal(await rawGet(port, "/../../etc/passwd"), 404);
    assert.equal(await rawGet(port, "/..%2f..%2fetc/passwd"), 403);
    assert.equal((await fetch(`${base}/nope.js`)).status, 404);
  } finally {
    server.close();
  }
});
