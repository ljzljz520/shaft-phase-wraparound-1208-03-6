// 无浏览器冒烟测试：以 DOM/Canvas 桩驱动 public/app.js，
// 验证回放、速度切换、拖选峰标读数的完整交互链路。
import { test } from "node:test";
import assert from "node:assert/strict";

function makeCtx() {
  return new Proxy(
    {},
    {
      get: (t, k) => (k in t ? t[k] : () => {}),
      set: (t, k, v) => ((t[k] = v), true),
    }
  );
}

function makeEl(tag = "div") {
  const listeners = new Map();
  return {
    tag,
    textContent: "",
    dataset: {},
    classList: {
      _set: new Set(),
      add(c) { this._set.add(c); },
      toggle(c, on) { on ? this._set.add(c) : this._set.delete(c); },
      contains: (c) => false,
    },
    addEventListener(type, fn) {
      (listeners.get(type) ?? listeners.set(type, []).get(type)).push(fn);
    },
    dispatch(type, ev = {}) {
      for (const fn of listeners.get(type) ?? []) fn(ev);
    },
    getContext: () => makeCtx(),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 720, height: 180 }),
  };
}

test("UI 冒烟：回放、8× 切换、拖选峰标", async () => {
  const els = new Map();
  const byId = (id) => (els.has(id) ? els.get(id) : els.set(id, makeEl()).get(id));
  const speedBtns = [1, 2, 4, 8].map((s) => {
    const b = makeEl("button");
    b.dataset.speed = String(s);
    return b;
  });

  const rafQueue = [];
  globalThis.document = {
    getElementById: byId,
    querySelectorAll: (sel) => (sel === ".speed" ? speedBtns : []),
    querySelector: () => speedBtns[0],
  };
  globalThis.window = { addEventListener: () => {} };
  globalThis.requestAnimationFrame = (cb) => rafQueue.push(cb);

  await import("../public/app.js");

  const frames = (n, t0, dt = 16) => {
    let t = t0;
    for (let i = 0; i < n; i++) {
      const cb = rafQueue.shift();
      if (!cb) break;
      cb((t += dt));
    }
    return t;
  };

  let t = frames(5, 1000);
  assert.match(byId("diff").textContent, /^[+−]\d+\.\d\d°$/);

  // 播放并切到 8×
  byId("playBtn").dispatch("click");
  speedBtns[3].dispatch("click");
  assert.ok(speedBtns[3].classList._set.has("active"));
  t = frames(60, t);
  assert.equal(byId("playBtn").textContent, "⏸ 暂停");

  // 拖选一段时间区间（覆盖反转段）
  const tl = byId("timeline");
  tl.dispatch("mousedown", { clientX: 300 });
  tl.dispatch("mousemove", { clientX: 420 });
  tl.dispatch("mouseup");
  t = frames(2, t);

  assert.match(byId("selection").textContent, /^[\d.]+s ~ [\d.]+s$/);
  assert.match(byId("peak").textContent, /^[+−]\d+\.\d\d° @ \d+\.\d\ds$/);
  assert.match(byId("angleA").textContent, /^\d+\.\d\d°$/);
  assert.match(byId("diff").textContent, /^[+−]\d+\.\d\d°$/);

  // 排练排期：默认容差 5° 有预留灯位；收窄到 0.5° 只剩擦边预览
  assert.match(byId("slots").textContent, /\d+\.\d\d–\d+\.\d\ds/);
  byId("tolerance").dispatch("input", { target: { value: "0.5" } });
  t = frames(2, t);
  assert.equal(byId("slots").textContent, "—");
  assert.match(byId("previews").textContent, /\d+\.\d\d–\d+\.\d\ds/);
  byId("tolerance").dispatch("input", { target: { value: "8" } });
  t = frames(2, t);
  assert.match(byId("slots").textContent, /\d+\.\d\d–\d+\.\d\ds/);
});
