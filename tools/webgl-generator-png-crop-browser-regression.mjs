#!/usr/bin/env node
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {mkdirSync, readFileSync, statSync} from "node:fs";
import {createRequire} from "node:module";
import {dirname, join, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {closeTask350BrowserResource, createTask350BrowserArtifact} from "./task-350-browser-artifact.mjs";
import {waitForApiReady} from "./webgl-generator-api-browser-ready.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(root, "source", "Fantasy-Map-Generator");
const artifactRoot = resolve(process.env.TASK_350_CDP_ARTIFACT_DIR || join(root, "work", "task-350-cdp-artifacts"));
const port = 5571;
const evidence = createTask350BrowserArtifact("png-crop-browser");
const server = spawn(process.execPath, [join(root, "tools", "serve-prototype.mjs"), "--host", "127.0.0.1", "--port", String(port), "--dir", join(root, "dist", "webgl-generator")], {stdio: "ignore"});
const playwright = createRequire(join(source, "package.json"))("playwright");
let browser = null;
let context = null;
let primaryError = null;

try {
  evidence.mark("server", {active: "wait-server"});
  await waitServer();
  evidence.mark("browser", {active: "launch", complete: "server-ready"});
  browser = await playwright.chromium.launch({headless: true, channel: "chrome"});
  context = await browser.newContext({viewport: {width: 1440, height: 900}, deviceScaleFactor: 1, acceptDownloads: true});
  const page = await context.newPage();
  page.setDefaultTimeout(180_000);
  const consoleErrors = [];
  const pageErrors = [];
  page.on("console", message => message.type() === "error" && consoleErrors.push(message.text()));
  page.on("pageerror", error => pageErrors.push(error.message));
  evidence.mark("page", {active: "ready", complete: "browser-launched"});
  await page.goto(`http://127.0.0.1:${port}?debug=1&healthClear=1`, {waitUntil: "domcontentloaded"});
  await waitForApiReady(page, 180_000);
  const before = await page.evaluate(async () => {
    const api = window.webglGeneratorApi;
    const app = window.__webglGeneratorApp;
    const unwrap = (value, label) => {
      if (!value?.ok) throw new Error(`${label}: ${value?.error?.code || "api_error"} ${value?.error?.message || ""}`);
      return value.data;
    };
    unwrap(await api.generate.newMap({confirm: true, seed: "png-crop-browser-r4b", cellsTarget: 10_000, heightmapTemplate: "continents"}), "newMap");
    unwrap(await api.layers.setTheme("ancient"), "theme");
    unwrap(await api.layers.setViewMode("provinces"), "view mode");
    unwrap(await api.layers.setVisible("measurements", true), "measurements layer");
    unwrap(await api.edit.measurements.save([{x: 360, y: 240}, {x: 720, y: 480}, {x: 960, y: 280}], {name: "PNG 测量叠层"}), "measurement");
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    const snapshot = {
      map: unwrap(api.info.mapSummary(), "summary"),
      history: unwrap(api.history.get(), "history"),
      layers: unwrap(api.layers.get(), "layers"),
      camera: {...app.renderer.camera}
    };
    window.__task350R4bLongTasks = [];
    window.__task350R4bLongTaskObserver?.disconnect?.();
    window.__task350R4bLongTaskObserver = new PerformanceObserver(list => {
      window.__task350R4bLongTasks.push(...list.getEntries().map(({startTime, duration}) => ({startTime, duration, phase: "png-export"})));
    });
    window.__task350R4bLongTaskObserver.observe({type: "longtask", buffered: false});
    window.__webglGeneratorHealth?.clear?.();
    return snapshot;
  });
  assert(before.map.gridCells >= 9_000, "PNG crop fixture 未使用代表性 10k 地图");
  mkdirSync(artifactRoot, {recursive: true});

  evidence.mark("exports", {active: "default", complete: "page-ready"});
  const exports = {};
  for (const [name, options] of [
    ["default", {}],
    ["pixel", {pixelScale: 2, includeMapOverlays: false, crop: {mode: "pixel", rect: {x: 20, y: 30, width: 320, height: 180}}}],
    ["world", {includeMapOverlays: false, crop: {mode: "world", rect: {x: 360, y: 240, width: 720, height: 480}}}],
    ["no-overlays", {crop: {mode: "pixel", rect: {x: 0, y: 0, width: 640, height: 420}}, overlays: {labels: false, cityIcons: false, markers: false, military: false, measurements: false, legend: false, scaleBar: false}}],
    ["labels-only", {crop: {mode: "pixel", rect: {x: 0, y: 0, width: 640, height: 420}}, overlays: {labels: true, cityIcons: false, markers: false, military: false, measurements: false, legend: false, scaleBar: false}}],
    ["measurements-only", {crop: {mode: "pixel", rect: {x: 0, y: 0, width: 640, height: 420}}, overlays: {labels: false, cityIcons: false, markers: false, military: false, measurements: true, legend: false, scaleBar: false}}]
  ]) {
    evidence.mark("exports", {active: name});
    exports[name] = await exportPng(page, join(artifactRoot, `png-crop-${name}.png`), options);
  }

  const projected = await checkProjectedCrop(page);
  const rejection = await page.evaluate(async () => window.webglGeneratorApi.data.exportPNG({
    download: false,
    includeDataUrl: false,
    crop: {mode: "pixel", rect: {x: -1, y: 0, width: 20, height: 20}}
  }));
  evidence.mark("assertions", {active: "state-and-performance", complete: "exports"});
  const final = await page.evaluate(async () => {
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    await new Promise(done => setTimeout(done, 100));
    const api = window.webglGeneratorApi;
    const app = window.__webglGeneratorApp;
    const unwrap = value => value?.ok ? value.data : value;
    const observer = window.__task350R4bLongTaskObserver;
    window.__task350R4bLongTasks.push(...(observer?.takeRecords?.() || []).map(({startTime, duration}) => ({startTime, duration, phase: "png-export"})));
    observer?.disconnect?.();
    return {
      state: {map: unwrap(api.info.mapSummary()), history: unwrap(api.history.get()), layers: unwrap(api.layers.get()), camera: {...app.renderer.camera}},
      longTasks: window.__task350R4bLongTasks,
      health: unwrap(api.info.healthEvents({severity: "error", limit: 100})),
      loading: unwrap(api.info.runtimeStats()).loading,
      glError: app.renderer.getStats().draw?.glError ?? 0
    };
  });
  const performanceSignals = consoleErrors.filter(text => /\[FMG health\] (operation-stall|main-thread-long-task|render-frame-gap|input-handler-stall)/u.test(text));
  const applicationErrors = consoleErrors.filter(text => !performanceSignals.includes(text));
  const overBudget = final.longTasks.filter(task => task.duration > 200);
  const stateExact = JSON.stringify(final.state) === JSON.stringify(before);
  const compact = {
    cells: before.map.gridCells,
    exportCount: Object.keys(exports).length,
    pixelSize: [exports.pixel.file.width, exports.pixel.file.height],
    worldRectExact: JSON.stringify(exports.world.api.crop.rect) === JSON.stringify({x: 360, y: 240, width: 720, height: 480}),
    labelsDiffer: exports["no-overlays"].file.bytes !== exports["labels-only"].file.bytes,
    measurementsDiffer: exports["no-overlays"].file.bytes !== exports["measurements-only"].file.bytes,
    rejectionCode: rejection?.error?.code || "",
    stateExact,
    longTaskCount: final.longTasks.length,
    maxLongTaskMs: Math.max(0, ...final.longTasks.map(task => task.duration)),
    overBudget,
    applicationErrors: applicationErrors.length,
    pageErrors: pageErrors.length,
    healthErrors: final.health?.events?.length || 0,
    glError: final.glError,
    loadingVisible: final.loading?.visible === true
  };
  evidence.setResult({before, exports, rejection, projected, final, performanceSignals, applicationErrors, pageErrors}, compact);
  assert.deepEqual([exports.pixel.file.width, exports.pixel.file.height], [640, 360]);
  assert.equal(compact.worldRectExact, true);
  assert.equal(compact.labelsDiffer, true);
  assert.equal(compact.measurementsDiffer, true);
  assert.equal(rejection?.ok, false);
  assert.match(rejection?.error?.message || "", /超出有效范围/u);
  for (const item of Object.values(exports)) assert.deepEqual([item.file.width, item.file.height], [item.api.width, item.api.height]);
  assert.equal(stateExact, true, "PNG export 改变了 map/revision/history/camera/layers/theme");
  assert.deepEqual(overBudget, []);
  assert.deepEqual(applicationErrors, []);
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(final.health?.events || [], []);
  assert.equal(final.loading?.visible, false);
  assert.equal(final.glError, 0);
  const errorOffset = consoleErrors.length;
  await checkFailedDraw(page);
  const failureMessages = consoleErrors.slice(errorOffset).filter(text => !/\[FMG health\] (operation-stall|main-thread-long-task|render-frame-gap|input-handler-stall)/u.test(text));
  assert.equal(failureMessages.length, 1, JSON.stringify(failureMessages));
  assert.match(failureMessages[0], /^\[FMG health\] operation-failed /u);
  assert.deepEqual(pageErrors, []);
  evidence.mark("legacy", {active: "transitions"});
  compact.legacy = await checkLegacyTransitions(await context.newPage());
  evidence.artifact.result.legacy = compact.legacy;
  evidence.succeed();
  console.log(JSON.stringify({ok: true, ...compact, performanceSignals}, null, 2));
} catch (error) {
  primaryError = error;
  evidence.fail(error);
} finally {
  for (const [label, close] of [
    ["context", () => context?.close()],
    ["browser", () => browser?.close()],
    ["server", async () => {
      if (server.exitCode !== null) return;
      server.kill();
      await new Promise((resolve, reject) => {
        server.once("exit", resolve);
        server.once("error", reject);
      });
    }]
  ]) {
    try {
      await closeTask350BrowserResource(label, close);
    } catch (error) {
      if (label === "server") server.unref();
      evidence.failTeardown(error);
    }
  }
  evidence.persist();
}

if (primaryError) throw primaryError;
if (!evidence.artifact.ok) throw Object.assign(new Error(evidence.artifact.failure?.message || "PNG crop teardown failed"), {code: evidence.artifact.failure?.code || "png_crop_teardown_failed"});

async function checkLegacyTransitions(page) {
  const issues = [];
  page.on("pageerror", error => issues.push(error.message));
  page.on("console", message => { if (message.type() === "error") issues.push(message.text()); });
  await page.goto(`http://127.0.0.1:${port}/`, {waitUntil: "domcontentloaded"});
  await waitForApiReady(page, 180_000);
  const previous = await page.evaluate(() => window.__webglGeneratorApp.runtimeOperation.getSnapshot().last?.id);
  await page.locator("#import-map-file").setInputFiles(join(root, "tools/fixtures/webgl-map-v2-playable-legacy-notes.webfmg"));
  await page.waitForFunction(id => {
    const last = window.__webglGeneratorApp.runtimeOperation.getSnapshot().last;
    return last?.id !== id && last?.name === "data.importMap" && last.status === "success";
  }, previous);
  await waitForApiReady(page, 180_000);
  const report = await page.evaluate(async () => {
    const api = window.webglGeneratorApi;
    const {renderer, map, mapRevision} = window.__webglGeneratorApp;
    const unwrap = result => {
      if (!result?.ok) throw Error(JSON.stringify(result?.error || "同步调用未返回结果"));
      return result.data;
    };
    const png = async options => unwrap(await api.data.exportPNG({download: false, includeMapOverlays: true, ...options})).dataUrl;
    const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
    const activeIcons = () => renderer.cityIconLayer.instances.filter(item => item.visibilityFrom !== item.visibilityTarget
      && item.visibilityStartedMs + renderer.cityIconLayer.transitionMs > performance.now()).length;
    await pause(400);
    const item = renderer.labelItems.find(label => label.targetKind === "city" && label.visible);
    const city = map.settlements.cities.find(city => city?.id === item.targetId);
    const burg = map.pack.burgs[city.burgId];
    const expectName = name => {
      const label = renderer.labelItems.find(row => row.targetKind === "city" && row.targetId === city.id);
      const current = unwrap(api.objects.get({kind: "city", id: city.id}));
      if ([city.name, burg.name, current.name, label?.text].some(value => value !== name)) throw Error("同步改名后城镇、城市与标签不一致");
    };
    const initial = mapRevision.getSnapshot();
    const initialUploads = renderer.cityIconLayer.snapshot().modelUploads;
    unwrap(api.edit.cities.rename(city.id, "桥山"));
    expectName("桥山");
    unwrap(api.edit.cities.rename(city.id, "松渡"));
    expectName("松渡");
    unwrap(api.history.undo());
    expectName("桥山");
    const stats = unwrap(api.info.runtimeStats());
    if (stats.revision.mapRevision !== initial.mapRevision + 3 || stats.renderer.draw.sequence !== renderer.lastDraw.sequence) throw Error("同步状态读取滞后");
    unwrap(api.history.redo());
    unwrap(api.history.undo());
    unwrap(api.history.redo());
    expectName("松渡");
    const uploads = renderer.cityIconLayer.snapshot().modelUploads - initialUploads;
    const immediate = await png();
    await pause(400);
    const stable = await png();
    const camera = JSON.stringify(renderer.camera);
    const crop = {mode: "world", rect: {x: 435, y: 245, width: 380, height: 290}};
    const projected = await png({crop, overlays: {labels: false}});
    const animatingAfterCrop = activeIcons();
    const restored = await png();
    const noIcons = await png({crop, overlays: {labels: false, cityIcons: false}});
    unwrap(await api.layers.setVisible("provinceLabels", false));
    await pause(300);
    unwrap(await api.layers.setVisible("provinceLabels", true));
    await pause(40);
    const labels = renderer.labelItems.filter(row => row.visible && row.targetKind === "province");
    const early = await png({overlays: {cityIcons: false}});
    await pause(350);
    const late = await png({overlays: {cityIcons: false}});
    const hidden = await png({overlays: {cityIcons: false, labels: false}});
    return {
      grid: map.grid.cells.i.length, icons: renderer.visibleCityIconCount, labels: labels.length, uploads, animatingAfterCrop,
      sameEdit: immediate === stable, sameCamera: camera === JSON.stringify(renderer.camera), sameView: restored === stable,
      includesIcons: projected !== noIcons, sameLabels: early === late, includesLabels: late !== hidden,
      revisions: mapRevision.getSnapshot().mapRevision - initial.mapRevision, gl: renderer.gl.getError()
    };
  });
  assert.deepEqual(issues, []);
  assert.equal(report.grid, 10004);
  assert.equal(report.revisions, 6);
  assert(report.icons > 0 && report.labels > 0);
  assert.equal(report.uploads, 0, "修改城名不得重新上传所有城镇图标");
  assert.equal(report.animatingAfterCrop, 0, "还原相机时重新触发了图标淡入");
  assert.equal(report.gl, 0);
  for (const key of ["sameEdit", "sameCamera", "sameView", "includesIcons", "sameLabels", "includesLabels"]) assert.equal(report[key], true, key);
  return report;
}

async function checkProjectedCrop(page) {
  const report = await page.evaluate(async () => {
    const api = window.webglGeneratorApi, renderer = window.__webglGeneratorApp.renderer;
    const original = {camera: {...renderer.camera}, width: renderer.canvas.width, height: renderer.canvas.height};
    const {graphWidth, graphHeight} = renderer.map.metadata;
    const bar = document.getElementById("map-scale-bar");
    const caption = () => bar.querySelector(".map-scale-label").textContent;
    const before = caption(), routeBuffer = renderer.routeBuffer, riverBuffer = renderer.riverBuffer;
    const rect = {x: 260, y: 100, width: 800, height: 540};
    const snapshots = [];
    let frames = 0, wrongFrames = 0;
    const sample = () => {
      frames++;
      if (original.width !== renderer.canvas.width || original.height !== renderer.canvas.height ||
        JSON.stringify(original.camera) !== JSON.stringify(renderer.camera) || caption() !== before) wrongFrames++;
      frame = requestAnimationFrame(sample);
    };
    let frame = requestAnimationFrame(sample);
    let w, h, projected, projectedWidth, previousWidth;
    const draw = renderer.draw;
    try {
      previousWidth = bar.querySelector(".map-scale-line").getBoundingClientRect().width;
      renderer.draw = function(options) {
        if (this.camera.scale !== original.camera.scale) {
          projected = caption();
          projectedWidth = bar.querySelector(".map-scale-line").getBoundingClientRect().width;
        }
        return draw.call(this, options);
      };
      for (const measurements of [true, false]) {
        const result = await api.data.exportPNG({download: false, includeDataUrl: true, pixelScale: 1,
          crop: {mode: "world", rect}, overlays: {labels: false, cityIcons: false, markers: false, military: false, measurements, legend: false, scaleBar: true}});
        if (!result.ok) throw Error(result.error.message);
        const image = await createImageBitmap(await (await fetch(result.data.dataUrl)).blob());
        w = image.width;
        h = image.height;
        const ctx = new OffscreenCanvas(w, h).getContext("2d");
        ctx.drawImage(image, 0, 0);
        image.close();
        snapshots.push(ctx.getImageData(0, 0, w, h).data);
      }
      const options = {download: false, includeDataUrl: true, outputWidth: 1800, crop: {mode: "world", rect}};
      const resized = await api.data.exportPNG(options);
      if (!resized.ok) throw Error(resized.error.message);
      const png = await createImageBitmap(await (await fetch(resized.data.dataUrl)).blob());
      if (png.width !== 1800 || png.height !== 1215) throw Error("自定分辨率没有按裁剪范围输出");
      png.close();
      await new Promise(done => requestAnimationFrame(done));
    } finally {
      renderer.draw = draw;
      cancelAnimationFrame(frame);
    }
    let left = w, top = h, right = 0, bottom = 0;
    const [withLine, withoutLine] = snapshots;
    for (let i = 0; i < withLine.length; i += 4) {
      if (withLine[i] === withoutLine[i] && withLine[i + 1] === withoutLine[i + 1] && withLine[i + 2] === withoutLine[i + 2]) continue;
      const x = (i / 4) % w, y = Math.floor(i / 4 / w);
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
    const expected = [(360 - rect.x) * w / rect.width, (960 - rect.x) * w / rect.width,
      (240 - rect.y) * h / rect.height, (480 - rect.y) * h / rect.height];
    return {bounds: [left, right, top, bottom], expected, frames, wrongFrames, before, after: caption(), projected,
      previousWidth, projectedWidth, zoom: Math.min(graphWidth / rect.width, graphHeight / rect.height),
      buffersRestored: renderer.routeBuffer === routeBuffer && renderer.riverBuffer === riverBuffer};
  });
  assert.ok(report.frames > 0 && report.wrongFrames === 0, JSON.stringify(report));
  assert.ok(report.buffersRestored && report.before === report.after);
  assert.ok(report.bounds.every((n, i) => Math.abs(n - report.expected[i]) <= 3), JSON.stringify(report));
  const ratio = parseFloat(report.projected) / parseFloat(report.before);
  assert.ok(Math.abs(ratio * report.zoom * report.previousWidth - report.projectedWidth) < 2, JSON.stringify(report));
  return report;
}

async function checkFailedDraw(page) {
  const report = await page.evaluate(async () => {
    const api = window.webglGeneratorApi, renderer = window.__webglGeneratorApp.renderer;
    const {draw, canvas, canvasSize} = renderer;
    const state = () => JSON.stringify([canvas.width, canvas.height, renderer.camera, api.info.mapSummary().data, api.history.get().data, api.layers.get().data]);
    const before = state();
    let injected = 0;
    renderer.draw = function(settings) {
      if (settings?.lineLayers && canvas.width !== canvasSize.width) {
        injected++;
        throw Error("导出绘制故障");
      }
      return draw.call(this, settings);
    };
    try {
      const result = await api.data.exportPNG({download: false, outputWidth: 1800,
        crop: {mode: "world", rect: {x: 260, y: 100, width: 800, height: 540}}});
      await new Promise(resolve => requestAnimationFrame(resolve));
      return {injected, ok: result.ok, error: result.error?.message, unchanged: before === state() && renderer.canvasSize === canvasSize, gl: renderer.gl.getError()};
    } finally {
      renderer.draw = draw;
    }
  });
  assert.deepEqual(report, {injected: 1, ok: false, error: "导出绘制故障", unchanged: true, gl: 0});
}

async function exportPng(page, path, options) {
  const [download, result] = await Promise.all([
    page.waitForEvent("download", {timeout: 180_000}),
    page.evaluate(value => window.webglGeneratorApi.data.exportPNG({...value, download: true}), options)
  ]);
  if (!result?.ok) throw new Error(result?.error?.message || "PNG 导出失败");
  await download.saveAs(path);
  return {path, api: result.data, file: inspectPng(path)};
}

function inspectPng(path) {
  const bytes = readFileSync(path);
  assert(bytes.length >= 24 && bytes.toString("hex", 0, 8) === "89504e470d0a1a0a", `${path} 不是有效 PNG`);
  return {bytes: statSync(path).size, width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20)};
}

async function waitServer() {
  for (let attempt = 0; attempt < 120; attempt++) {
    if (server.exitCode !== null) throw new Error(`静态服务提前退出：${server.exitCode}`);
    try {
      if ((await fetch(`http://127.0.0.1:${port}`)).ok) return;
    } catch {}
    await new Promise(done => setTimeout(done, 50));
  }
  throw new Error("等待静态服务超时");
}
