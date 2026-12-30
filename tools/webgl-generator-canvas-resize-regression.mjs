#!/usr/bin/env node
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

import {resizeCanvasToDisplaySize, visibleLocateArea} from "../app/webgl-generator/src/renderer/canvas-display-size.js";

const rendererSource = await readFile(new URL("../app/webgl-generator/src/renderer/placeholder-renderer.js", import.meta.url), "utf8");
const viewport = {width: 800, height: 600};
const view = {devicePixelRatio: 1.25};
const stage = {
  clientWidth: viewport.width,
  clientHeight: viewport.height,
  getBoundingClientRect: () => ({width: viewport.width, height: viewport.height})
};
const canvas = {
  style: {},
  width: 0,
  height: 0,
  clientWidth: viewport.width,
  clientHeight: viewport.height,
  parentElement: stage,
  ownerDocument: {defaultView: view}
};
const overlay = {style: {}};
const locate = boxes => visibleLocateArea({
  getBoundingClientRect: () => ({left: 10, top: 20, width: 1200, height: 800}),
  ownerDocument: {querySelectorAll: () => boxes.map(([left, top, right, bottom]) => ({
    getBoundingClientRect: () => ({left: left + 10, top: top + 20, right: right + 10, bottom: bottom + 20})
  }))}
});
assert.deepEqual(locate([[0, 0, 640, 48]]), {offsetX: 0, offsetY: 0, width: 1, height: 1});
assert.deepEqual(locate([[0, 24, 600, 780], [10, 100, 900, 810]]), {offsetX: 0.75, offsetY: 0, width: 0.25, height: 1});
assert.deepEqual(locate([[0, 0, 1200, 200], [0, 600, 1200, 820]]), {offsetX: 0, offsetY: 0, width: 1, height: 0.5});
assert.deepEqual(locate([[600, 0, 1240, 850]]), {offsetX: -0.5, offsetY: 0, width: 0.5, height: 1});

const initial = resizeCanvasToDisplaySize(canvas, overlay, stage);
assert.equal(initial.changed, true);
assert.deepEqual(initial.size, {cssWidth: 800, cssHeight: 600, width: 1000, height: 750, pixelRatio: 1.25});
assert.equal(canvas.style.width, "800px");
assert.equal(canvas.style.height, "600px");
assert.equal(overlay.style.width, "800px");
assert.equal(overlay.style.height, "600px");
assert.equal(resizeCanvasToDisplaySize(canvas, overlay, stage).changed, false, "尺寸未变时不应重复触发重绘");

viewport.width = 1200;
viewport.height = 700;
view.devicePixelRatio = 2;
const resized = resizeCanvasToDisplaySize(canvas, overlay, stage);
assert.equal(resized.changed, true);
assert.deepEqual(resized.size, {cssWidth: 1200, cssHeight: 700, width: 1800, height: 1050, pixelRatio: 1.5});
assert.equal(canvas.style.width, "1200px");
assert.equal(canvas.style.height, "700px");
assert.equal(overlay.style.width, "1200px");
assert.equal(overlay.style.height, "700px");

assert.doesNotMatch(rendererSource, /lockCanvasToInitialDisplaySize/, "renderer 仍把画布永久锁定在首次显示尺寸");
assert.match(rendererSource, /this\.resizeObserver\.observe\(this\.stage\)/, "renderer 没有观察地图容器尺寸变化");
assert.match(rendererSource, /view\.addEventListener\("resize", this\.handleDisplayResize/, "renderer 没有监听窗口或浏览器缩放变化");
assert.match(rendererSource, /view\.requestAnimationFrame\(\(\) => \{[\s\S]*?this\.resizeToDisplaySize\(\);/, "连续 resize 没有按动画帧收敛");
const resizeBody = rendererSource.slice(rendererSource.indexOf("  resizeToDisplaySize({draw"), rendererSource.indexOf("  resizeCityMovePreviewCanvas()"));
assert.match(resizeBody, /this\.markViewportBuffersDirty\(\);[\s\S]*?this\.draw\(\{updateDynamicBuffers: false, checkGlError: false\}\);[\s\S]*?this\.onViewChange\(\);[\s\S]*?this\.scheduleViewportCommit\(/, "尺寸变化后应立即重绘、对齐标签并分帧提交道路和河流");
console.log(JSON.stringify({
  ok: true,
  initial: initial.size,
  resized: resized.size,
  observer: "ResizeObserver + window.resize",
  scheduling: "requestAnimationFrame"
}, null, 2));
