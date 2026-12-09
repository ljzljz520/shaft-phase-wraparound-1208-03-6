// 盘面逻辑：回放两轴、速度切换、有方向最近相位差读数、拖选区间峰标。
// 峰标查询落在原始采样序列上，与回放速度无关。

import { nearestPhaseDiff, diffSeries } from "../src/phase.js";
import { PeakIndex } from "../src/peak-index.js";
import { Replayer, SPEEDS } from "../src/replay.js";
import { compliantRuns, MIN_HOLD_MS } from "../src/rehearsal.js";

const SAMPLE_RATE = 50; // 采样/秒
const DURATION_S = 120;
const N = SAMPLE_RATE * DURATION_S;

// 确定性演示数据：A 匀速 36°/s；B 分段制造跨零、半圈、反转事件
function synth() {
  const a = new Float64Array(N);
  const b = new Float64Array(N);
  const lerp = (x, y, t) => x + (y - x) * Math.min(Math.max(t, 0), 1);
  for (let i = 0; i < N; i++) {
    const t = i / SAMPLE_RATE;
    a[i] = (t * 36) % 360;
    let offset;
    if (t < 15) offset = 45;
    else if (t < 25) offset = lerp(45, 2, t - 15); // 跨零：两轴相隔 2° 一起过 0°
    else if (t < 45) offset = lerp(2, 150, (t - 25) / 20);
    else if (t < 55) offset = 180; // 恰差半圈
    else if (t < 70) offset = lerp(180, 90, (t - 55) / 15);
    else if (t < 85) offset = 90 - (t - 70) * 24; // 反转：B 反向旋转
    else offset = lerp(-270, 60, (t - 85) / 35);
    // 半圈段不加扰动，让盘面稳定显示约定正向 +180.00°
    const noise = offset === 180 ? 0 : Math.sin(i * 0.7) * 0.3;
    b[i] = a[i] + offset + noise;
  }
  return [a, b];
}

const [seriesA, seriesB] = synth();
const diffs = diffSeries(seriesA, seriesB);
const peakIndex = new PeakIndex(diffs);
const replayer = new Replayer(N, { sampleRate: SAMPLE_RATE });

// 排练排期：按容差扫描两轴共同达标段，≥200ms 预留灯位，擦边仅预览
let plan = compliantRuns(seriesA, seriesB, {
  toleranceDeg: 5,
  sampleRate: SAMPLE_RATE,
  minHoldMs: MIN_HOLD_MS,
});

const $ = (id) => document.getElementById(id);
const dial = $("dial").getContext("2d");
const timeline = $("timeline").getContext("2d");

const norm360 = (d) => ((d % 360) + 360) % 360;
const fmt = (d, digits = 2) => `${norm360(d).toFixed(digits)}°`;
const fmtSigned = (d) => `${d >= 0 ? "+" : "−"}${Math.abs(d).toFixed(2)}°`;

// ---------- 盘面 ----------
function drawDial() {
  const W = 360;
  const cx = W / 2;
  const cy = W / 2;
  const R = 150;
  dial.clearRect(0, 0, W, W);
  dial.save();
  dial.translate(cx, cy);

  dial.strokeStyle = "#3a424e";
  dial.lineWidth = 2;
  dial.beginPath();
  dial.arc(0, 0, R, 0, Math.PI * 2);
  dial.stroke();

  dial.fillStyle = "#8b94a3";
  dial.font = "11px monospace";
  dial.textAlign = "center";
  dial.textBaseline = "middle";
  for (let deg = 0; deg < 360; deg += 15) {
    const rad = ((deg - 90) * Math.PI) / 180;
    const major = deg % 90 === 0;
    const r0 = R - (major ? 14 : 8);
    dial.strokeStyle = major ? "#6b7484" : "#3a424e";
    dial.lineWidth = major ? 2 : 1;
    dial.beginPath();
    dial.moveTo(Math.cos(rad) * r0, Math.sin(rad) * r0);
    dial.lineTo(Math.cos(rad) * R, Math.sin(rad) * R);
    dial.stroke();
    if (major) {
      dial.fillText(String(deg), Math.cos(rad) * (R - 26), Math.sin(rad) * (R - 26));
    }
  }

  const i = replayer.index;
  drawHand(seriesA[i], R - 40, "#6ea8fe", 4);
  drawHand(seriesB[i], R - 64, "#f0a35e", 3);
  dial.restore();
}

function drawHand(deg, len, color, width) {
  const rad = ((norm360(deg) - 90) * Math.PI) / 180;
  dial.strokeStyle = color;
  dial.lineWidth = width;
  dial.lineCap = "round";
  dial.beginPath();
  dial.moveTo(0, 0);
  dial.lineTo(Math.cos(rad) * len, Math.sin(rad) * len);
  dial.stroke();
}

// ---------- 时间轴 ----------
let selection = null; // [t0s, t1s]
let dragging = false;

function drawTimeline() {
  const W = 720;
  const H = 180;
  const padL = 40;
  const padR = 10;
  const plotW = W - padL - padR;
  const yOf = (v) => (H / 2) * (1 - v / 180);
  const xOf = (t) => padL + (t / DURATION_S) * plotW;

  timeline.clearRect(0, 0, W, H);
  timeline.strokeStyle = "#3a424e";
  timeline.lineWidth = 1;
  for (const v of [-180, -90, 0, 90, 180]) {
    timeline.beginPath();
    timeline.moveTo(padL, yOf(v));
    timeline.lineTo(W - padR, yOf(v));
    timeline.stroke();
    timeline.fillStyle = "#8b94a3";
    timeline.font = "10px monospace";
    timeline.textAlign = "right";
    timeline.fillText(`${v}°`, padL - 4, yOf(v) + 3);
  }

  // 排练单：预留灯位（绿）与擦边预览（橙）
  for (const [s, e] of plan.reserved) {
    timeline.fillStyle = "rgba(126, 224, 163, 0.14)";
    timeline.fillRect(xOf(s / SAMPLE_RATE), 0, xOf(e / SAMPLE_RATE) - xOf(s / SAMPLE_RATE), H);
  }
  for (const [s, e] of plan.preview) {
    timeline.fillStyle = "rgba(240, 163, 94, 0.16)";
    timeline.fillRect(xOf(s / SAMPLE_RATE), 0, xOf(e / SAMPLE_RATE) - xOf(s / SAMPLE_RATE), H);
  }

  // 差值轨迹（抽稀到像素列）
  timeline.strokeStyle = "#6ea8fe";
  timeline.lineWidth = 1;
  timeline.beginPath();
  for (let x = 0; x < plotW; x++) {
    const i = Math.floor((x / plotW) * N);
    const y = yOf(diffs[i]);
    if (x === 0) timeline.moveTo(padL + x, y);
    else timeline.lineTo(padL + x, y);
  }
  timeline.stroke();

  // 选区与峰标
  if (selection) {
    const [t0, t1] = selection;
    timeline.fillStyle = "rgba(47, 95, 179, 0.25)";
    timeline.fillRect(xOf(Math.min(t0, t1)), 0, Math.abs(xOf(t1) - xOf(t0)), H);
    const peak = querySelection();
    if (peak) {
      const pt = peak.index / SAMPLE_RATE;
      timeline.strokeStyle = "#7ee0a3";
      timeline.lineWidth = 2;
      timeline.beginPath();
      timeline.moveTo(xOf(pt), 0);
      timeline.lineTo(xOf(pt), H);
      timeline.stroke();
      timeline.fillStyle = "#7ee0a3";
      timeline.beginPath();
      timeline.arc(xOf(pt), yOf(peak.value), 4, 0, Math.PI * 2);
      timeline.fill();
    }
  }

  // 回放游标
  const ct = replayer.index / SAMPLE_RATE;
  timeline.strokeStyle = "#d7dde6";
  timeline.lineWidth = 1;
  timeline.beginPath();
  timeline.moveTo(xOf(ct), 0);
  timeline.lineTo(xOf(ct), H);
  timeline.stroke();
}

function querySelection() {
  if (!selection) return null;
  const [lo, hi] = replayer.intervalToSamples(selection[0] * 1000, selection[1] * 1000);
  return peakIndex.query(lo, hi);
}

// ---------- 读数 ----------
function updateReadouts() {
  const i = replayer.index;
  $("angleA").textContent = fmt(seriesA[i]);
  $("angleB").textContent = fmt(seriesB[i]);
  $("diff").textContent = fmtSigned(nearestPhaseDiff(seriesA[i], seriesB[i]));
  const peak = querySelection();
  $("peak").textContent = peak
    ? `${fmtSigned(peak.value)} @ ${(peak.index / SAMPLE_RATE).toFixed(2)}s`
    : "—";
  $("selection").textContent = selection
    ? `${Math.min(...selection).toFixed(2)}s ~ ${Math.max(...selection).toFixed(2)}s`
    : "拖选时间轴";
  const fmtRun = ([s, e]) => `${(s / SAMPLE_RATE).toFixed(2)}–${(e / SAMPLE_RATE).toFixed(2)}s`;
  $("slots").textContent = plan.reserved.length ? plan.reserved.map(fmtRun).join("  ") : "—";
  $("previews").textContent = plan.preview.length ? plan.preview.map(fmtRun).join("  ") : "—";
}

// ---------- 交互 ----------
$("tolerance").addEventListener("input", (e) => {
  const v = Number(e.target.value);
  if (!Number.isFinite(v) || v <= 0) return;
  plan = compliantRuns(seriesA, seriesB, {
    toleranceDeg: v,
    sampleRate: SAMPLE_RATE,
    minHoldMs: MIN_HOLD_MS,
  });
});

$("playBtn").addEventListener("click", () => {
  if (replayer.playing) replayer.pause();
  else {
    if (replayer.index >= N - 1) replayer.seek(0);
    replayer.play();
  }
  $("playBtn").textContent = replayer.playing ? "⏸ 暂停" : "▶ 回放";
});

for (const btn of document.querySelectorAll(".speed")) {
  btn.addEventListener("click", () => {
    replayer.setSpeed(Number(btn.dataset.speed));
    for (const b of document.querySelectorAll(".speed")) b.classList.toggle("active", b === btn);
  });
}
document.querySelector('.speed[data-speed="1"]').classList.add("active");

const tlCanvas = $("timeline");
function eventTime(e) {
  const rect = tlCanvas.getBoundingClientRect();
  const padL = 40;
  const plotW = rect.width - padL - 10;
  const x = e.clientX - rect.left - padL;
  return Math.min(Math.max((x / plotW) * DURATION_S, 0), DURATION_S);
}
tlCanvas.addEventListener("mousedown", (e) => {
  dragging = true;
  selection = [eventTime(e), eventTime(e)];
});
tlCanvas.addEventListener("mousemove", (e) => {
  if (dragging) selection[1] = eventTime(e);
});
window.addEventListener("mouseup", () => {
  dragging = false;
});
tlCanvas.addEventListener("dblclick", () => {
  selection = null;
});

// ---------- 主循环 ----------
let last = performance.now();
function frame(now) {
  const dt = now - last;
  last = now;
  if (replayer.tick(dt)) $("playBtn").textContent = "▶ 回放";
  drawDial();
  drawTimeline();
  updateReadouts();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
