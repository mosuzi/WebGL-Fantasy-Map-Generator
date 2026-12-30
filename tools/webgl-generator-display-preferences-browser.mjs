import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {preview} from "vite";
import {waitForApiReady} from "./webgl-generator-api-browser-ready.mjs";
import {prepareTask350LongTaskObserver, resetTask350LongTaskWindow, collectTask350LongTaskWindow} from "./task-350-browser-long-task.mjs";

const {chromium} = createRequire(resolve("source/Fantasy-Map-Generator/package.json"))("playwright");
const cellsTarget = process.argv.includes("--100k") ? 100_000 : 3000;
const server = await preview({configFile: false, build: {outDir: resolve("dist/webgl-generator")}, preview: {host: "127.0.0.1", port: 0}});
let browser;
try {
  browser = await chromium.launch({channel: "chrome", headless: true});
  const page = await browser.newPage({viewport: {width: 1280, height: 820}});
  const longTasks = [];
  await prepareTask350LongTaskObserver(page);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error" && !message.text().startsWith("[FMG health]")) errors.push(message.text());
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`, {waitUntil: "domcontentloaded"});
  await waitForApiReady(page, 90_000);
  const generated = await page.evaluate(async cellsTarget => {
    const result = await window.webglGeneratorApi.generate.newMap({
      confirm: true, seed: "display-preferences", cellsTarget, heightmapTemplate: "continents"
    });
    if (!result.ok) throw new Error(result.error.message);
    return window.__webglGeneratorApp.map.grid.cells.i.length;
  }, cellsTarget);
  assert.ok(generated >= cellsTarget * 0.95);
  await waitForApiReady(page, 90_000);
  if (!await page.locator('[data-control-tab="about"]').isVisible()) await page.locator("#open-generation-panel").click();
  await page.getByRole("tab", {name: "视图", exact: true}).click();
  const display = () => page.evaluate(() => window.webglGeneratorApi.layers.get().data.display);
  const set = async (name, value) => {
    await resetTask350LongTaskWindow(page);
    const updated = await page.evaluate(async ({name, value}) => {
      const result = await window.webglGeneratorApi.layers[name](value);
      if (!result.ok) throw new Error(result.error.message);
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      return result.data.display;
    }, {name, value});
    longTasks.push(...await collectTask350LongTaskWindow(page, `${name}(${JSON.stringify(value)})`));
    assert.deepEqual(updated, await display(), name);
    return updated;
  };
  const facts = () => page.evaluate(() => {
    const app = window.__webglGeneratorApp;
    return {revision: app.mapRevision.getSnapshot(), history: app.editHistory.getStats(), checksum: app.map.metadata.checksum};
  });
  // 只读取正式画布，像素留在隔离页面中比较，避免传回整帧。
  const pixels = (reset = false, stable = false) => page.evaluate(({reset, stable}) => {
    const renderer = window.__webglGeneratorApp.renderer;
    const {gl, canvas} = renderer;
    const data = new Uint8Array(canvas.width * canvas.height * 4);
    renderer.draw({updateDynamicBuffers: false, updateOverlay: false});
    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, data);
    if (gl.getError() !== gl.NO_ERROR) throw new Error("画布像素读取失败");
    const current = new Uint32Array(data.buffer);
    if (reset) window.baseline = current;
    if (stable) {
      const prior = window.lastFrame;
      for (let i = 0; i < current.length; i++) {
        if (prior[i] !== current[i]) throw new Error(`静止视图像素发生变化（${i % canvas.width}, ${Math.floor(i / canvas.width)}）`);
      }
    }
    window.lastFrame = current;
    let different = 0;
    for (let i = 0; i < current.length; i++) if (window.baseline[i] !== current[i]) different++;
    return different;
  }, {reset, stable});

  const before = await facts();
  const coverage = await page.evaluate(() => window.webglGeneratorApi.info.capabilities().data.methodMetadataCoverage);
  assert.ok(coverage.complete && coverage.methods === 331 && coverage.runtime === 331);
  await set("setViewMode", "states");
  await set("setMapEdgeFade", false);
  await set("setStateBorderBlend", {enabled: false, widthWorld: 14, strength: 0.65});
  await pixels(true);
  await set("setMapEdgeFade", true);
  assert.equal(await page.locator("#map-edge-fade").isChecked(), true);
  const edge = await pixels();
  assert.ok(edge > 0, "整图外框柔化未改变画布");
  await page.locator("#map-edge-fade ~ .ui-switch-label").click();
  await page.waitForFunction(() => !window.webglGeneratorApi.layers.get().data.display.mapEdgeFade && !window.__webglGeneratorApp.runtimeOperationSnapshot?.busy);
  assert.equal(await pixels(), 0, "外框未恢复");

  await page.getByRole("tab", {name: "样式", exact: true}).click();
  await page.locator(".style-scope-segmented .ui-segmented-el").getByText("国界效果", {exact: true}).click();
  await page.evaluate(() => {
    const renderer = window.__webglGeneratorApp.renderer;
    const compositor = renderer.stateBorderHazeCompositor;
    const calls = window.__blendCalls = [];
    renderer.stateBorderHazeCompositor = {
      ...compositor,
      prepare() {
        const created = compositor.prepare();
        calls.push(["prepare", created]);
        return created;
      },
      render(options) {
        const result = compositor.render(options);
        if (result.enabled) calls.push(["render", result.segmentCount]);
        return result;
      }
    };
    window.__restoreBlend = () => { renderer.stateBorderHazeCompositor = compositor; };
  });
  const enabled = await set("setStateBorderBlend", {enabled: true});
  const calls = await page.evaluate(() => {
    window.__restoreBlend();
    delete window.__restoreBlend;
    return window.__blendCalls;
  });
  assert.deepEqual(calls[0], ["prepare", true], "冷启国界晕染应先准备所需尺寸的合成表面");
  assert.ok(calls[1]?.[0] === "render" && calls[1][1] > 0, "准备完成后应绘出实际国界");
  assert.equal(await page.evaluate(() => window.__webglGeneratorApp.renderer.stateBorderHazeCompositor.prepare()), false,
    "相同画幅不应重设晕染表面");
  assert.deepEqual(enabled.stateBorderBlend, {enabled: true, widthWorld: 14, strength: 0.65});
  assert.equal(await page.locator("#state-border-blend-enabled").isChecked(), true);
  assert.equal(await page.locator("#state-border-blend-width").inputValue(), "14");
  assert.equal(await page.locator("#state-border-blend-strength").inputValue(), "0.65");
  const blend = await pixels();
  assert.ok(blend > 0, "国家视图未显示晕染");
  for (let i = 0; i < 12; i++) {
    await page.evaluate(() => new Promise(requestAnimationFrame));
    assert.equal(await pixels(false, true), blend);
  }
  const invalid = await page.evaluate(async () => Promise.all([
    window.webglGeneratorApi.layers.setMapEdgeFade("false"),
    window.webglGeneratorApi.layers.setStateBorderBlend({enabled: false, strength: 2})
  ]));
  assert.deepEqual(invalid.map(result => result.error?.code), ["invalid_argument", "invalid_argument"]);
  assert.deepEqual(await display(), enabled);
  assert.equal(await pixels(false, true), blend);
  await page.locator("#state-border-blend-enabled ~ .ui-switch-label").click();
  await page.waitForFunction(() => !window.webglGeneratorApi.layers.get().data.display.stateBorderBlend.enabled && !window.__webglGeneratorApp.runtimeOperationSnapshot?.busy);
  assert.equal(await pixels(), 0, "国界颜色未恢复");
  await set("setViewMode", "provinces");
  await pixels(true);
  await set("setStateBorderBlend", {enabled: true});
  assert.equal(await pixels(), 0, "国界晕染影响省份视图");
  await set("setMapEdgeFade", true);
  assert.deepEqual(await facts(), before);
  const expected = await display();
  await page.reload({waitUntil: "domcontentloaded"});
  await waitForApiReady(page, 90_000);
  const restored = await display();
  assert.equal(restored.mapEdgeFade, true);
  assert.deepEqual(restored.stateBorderBlend, expected.stateBorderBlend);
  assert.deepEqual(errors, []);
  assert.deepEqual(longTasks.filter(item => item.duration > 200), []);
  console.log(JSON.stringify({ok: true, generated, edge, blend, restored, historyUnchanged: true, longTasks}));
} finally {
  await browser?.close();
  await server.close();
}
