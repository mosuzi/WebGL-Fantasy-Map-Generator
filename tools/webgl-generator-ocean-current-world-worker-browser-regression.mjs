#!/usr/bin/env node
import assert from "node:assert/strict";
import {createReadStream, existsSync, statSync} from "node:fs";
import {createServer} from "node:http";
import {createRequire} from "node:module";
import {dirname, extname, join, normalize, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {waitForApiReady} from "./webgl-generator-api-browser-ready.mjs";
import {allReferences, sampleReferences} from "./webgl-generator-world-lock-fixture.mjs";
import {captureRegenerationConstraintBundle} from "../app/webgl-generator/src/runtime/regeneration-constraint-bundle.js";
import {assertOceanCurrentWorldIdentity, snapshotOceanCurrentWorldIdentity} from "../app/webgl-generator/src/generator/ocean-current-world.js";
import {OCEAN_CURRENT_WORLD_REBUILD_ORDER} from "../app/webgl-generator/src/runtime/ocean-current-world-rebuild.js";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sourceDir = join(rootDir, "source", "Fantasy-Map-Generator");
const distDir = join(rootDir, "dist", "webgl-generator");
const host = "127.0.0.1";
const port = 5553;
const timeoutMs = 180000;
const technicalCopy = /\bWorker\b|\bworker\b|线程|任务会话|消息包|结构化克隆|\bbuffer\b|LocalStorage|sessionStorage|IndexedDB|\bBlob\b|缓存后端/;
assert.ok(existsSync(distDir), `构建产物不存在：${distDir}`);

const playwright = createRequire(join(sourceDir, "package.json"))("playwright");
const server = await startStaticServer();
let browser;
let context;

try {
  browser = await playwright.chromium.launch({headless: true, channel: "chrome"});
  context = await browser.newContext({viewport: {width: 1280, height: 820}, deviceScaleFactor: 1});
  const page = await context.newPage();
  page.setDefaultTimeout(timeoutMs);
  const consoleErrors = [];
  const pageErrors = [];
  const dialogs = [];
  page.on("console", message => message.type() === "error" && consoleErrors.push(message.text()));
  page.on("pageerror", error => pageErrors.push(error.message));
  page.on("dialog", dialog => { dialogs.push(dialog.message()); void dialog.dismiss(); });
  await page.goto(`http://${host}:${port}?healthClear=1`, {waitUntil: "domcontentloaded"});
  await waitForApiReady(page, timeoutMs);

  const setup = await page.evaluate(async () => {
    const response = await window.webglGeneratorApi.generate.newMap({
      confirm: true,
      seed: "ocean-current-world-worker-browser",
      cellsTarget: 2000,
      heightmapTemplate: "continents"
    });
    if (!response?.ok) throw new Error(response?.error?.message || "固定图生成失败");
    return {targetStartedAt: performance.now()};
  });
  const consoleStart = consoleErrors.length;

  const report = await page.evaluate(async forbiddenSource => {
    const api = window.webglGeneratorApi;
    const app = window.__webglGeneratorApp;
    const forbidden = new RegExp(forbiddenSource, "i");
    async function surfacePixels() {
      const renderer = app.renderer, gl = renderer.gl, initial = renderer.colorMode;
      const hashes = {};
      const frame = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      for (const mode of new Set([initial, "height", "states", "provinces"])) {
        if (renderer.colorMode !== mode) unwrap(await api.layers.setViewMode(mode), mode);
        await frame();
        // 小图重建可能在城镇淡入结束前返回。保留图标，按实际动画结束时刻比较整个画布。
        const deadline = performance.now() + 5000;
        while (renderer.cityIconAnimationFrame || performance.now() < renderer.cityIconAnimationUntil) {
          if (performance.now() >= deadline) throw new Error(`${mode} 城镇图标动画未结束`);
          await frame();
        }
        if (!renderer.canPresentGpuResidentColorMode(mode) || !renderer.surfaceCompactGeometry?.length
          || renderer.surfaceCellRanges.size !== app.map.grid.cells.i.length) throw new Error(`${mode} 缺少完整的常驻地表`);
        renderer.draw({updateOverlay: false});
        const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
        gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        if (gl.getError() || !pixels.some(Boolean)) throw new Error(`${mode} 地表读回失败`);
        hashes[mode] = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", pixels)));
      }
      if (renderer.colorMode !== initial) unwrap(await api.layers.setViewMode(initial), initial);
      await frame();
      return hashes;
    }
    const firstFrame = await surfacePixels();
    const mapReference = app.map;
    const optionsBefore = app.map.options;
    const before = JSON.stringify(app.map);
    const historyBefore = app.editHistory.getStats();
    const visibleMessages = [];
    const bubble = document.getElementById("operation-loading");
    const text = document.getElementById("operation-loading-text");
    const observer = new MutationObserver(() => {
      if (!bubble?.hidden && bubble?.classList.contains("operation-loading-active")) visibleMessages.push(text?.textContent?.trim() || "");
    });
    if (text) observer.observe(text, {subtree: true, childList: true, characterData: true});
    let data;
    try {
      const response = await api.oceanCurrents.rebuildWorld({confirm: true, seed: "ocean-current-world-worker-browser:next"});
      if (!response?.ok) throw new Error(`${response?.error?.code || "operation_failed"} ${response?.error?.message || "洋流世界重算失败"}`);
      data = response.data;
    } finally {
      observer.disconnect();
    }
    if (!data?.executed) throw new Error("洋流世界 Worker 正式入口未执行");
    if (data.worker?.session?.committed !== true || data.worker?.session?.pending === true) throw new Error("洋流世界 Worker 会话未提交");
    if (app.map !== mapReference) throw new Error("洋流世界重算替换了正式 map 对象");
    const after = JSON.stringify(app.map);
    const secondFrame = await surfacePixels();
    const optionsAfter = app.map.options;
    const historyAfter = app.editHistory.getStats();
    if (historyAfter.undo !== historyBefore.undo + 1 || historyAfter.redo !== 0) throw new Error("洋流世界重算没有恰好形成一条历史");
    unwrap(await api.history.undo(), "撤销洋流世界重算");
    if (app.map !== mapReference || app.map.options !== optionsBefore || JSON.stringify(app.map) !== before) throw new Error("洋流世界撤销未精确恢复原图");
    const undoneFrame = await surfacePixels();
    unwrap(await api.history.redo(), "重做洋流世界重算");
    if (app.map !== mapReference || app.map.options !== optionsAfter || JSON.stringify(app.map) !== after) throw new Error("洋流世界重做未精确恢复结果");
    const redoneFrame = await surfacePixels();
    const loadingText = text?.textContent?.trim() || "";
    const loadingVisible = Boolean(bubble && !bubble.hidden && bubble.classList.contains("operation-loading-active"));
    const forbiddenMessages = visibleMessages.filter(message => forbidden.test(message));
    return {
      frames: {firstFrame, secondFrame, undoneFrame, redoneFrame},
      steps: data.executionOrder?.length || data.steps?.length || 0,
      worker: {
        inputPackets: data.worker?.telemetry?.inputPackets || 0,
        outputPackets: data.worker?.telemetry?.outputPackets || 0,
        session: data.worker?.session || null
      },
      historyDelta: historyAfter.undo - historyBefore.undo,
      loadingVisible,
      loadingText,
      visibleMessages: [...new Set(visibleMessages.filter(Boolean))],
      forbiddenMessages,
      coordinator: app.workerTaskCoordinator?.getSessionSnapshot?.() || null,
      glError: app.renderer?.getStats?.().draw?.glError ?? 0
    };

    function unwrap(response, label) {
      if (!response?.ok) throw new Error(`${label}失败：${response?.error?.code || "operation_failed"} ${response?.error?.message || ""}`);
      return response.data;
    }
  }, technicalCopy.source);

  const uiHistoryBefore = await page.evaluate(() => window.__webglGeneratorApp.editHistory.getStats().undo);
  await page.evaluate(() => document.getElementById("open-ocean-current-panel")?.click());
  await page.getByRole("button", {name: "重算气候与世界", exact: true}).click();
  await page.waitForFunction(before => {
    const app = window.__webglGeneratorApp;
    return !app.runtimeOperation?.getSnapshot?.().busy && app.editHistory.getStats().undo === before + 1;
  }, uiHistoryBefore);
  assert.deepEqual(dialogs, [], "可撤销的洋流整链重算不应再次弹出确认");
  const lockedRuns = [];
  for (const mode of ["partial", "full"]) lockedRuns.push(await verifyLockedRebuild(page, mode));
  assert.deepEqual(dialogs, []);

  const targetConsoleErrors = consoleErrors.slice(consoleStart);
  const performanceSignals = targetConsoleErrors.filter(message => /^\[FMG health\] (operation-stall|main-thread-long-task|render-frame-gap|input-handler-stall)\b/.test(message));
  const applicationConsoleErrors = targetConsoleErrors.filter(message => !performanceSignals.includes(message));
  assert.equal(report.steps, 11);
  assert.deepEqual(report.frames.undoneFrame, report.frames.firstFrame, "撤销后地表像素未恢复");
  assert.deepEqual(report.frames.redoneFrame, report.frames.secondFrame, "重做后地表像素未恢复");
  assert.notDeepEqual(report.frames.firstFrame.states, report.frames.secondFrame.states, "夹具没有改变国家视图");
  assert.ok(report.worker.inputPackets > 0 && report.worker.outputPackets > 0, "洋流世界 Worker 没有流式输入输出证据");
  assert.equal(report.historyDelta, 1);
  assert.equal(report.loadingVisible, false);
  assert.deepEqual(report.forbiddenMessages, []);
  assert.equal(report.glError, 0);
  assert.deepEqual(applicationConsoleErrors, []);
  assert.deepEqual(pageErrors, []);
  assert.deepEqual(lockedRuns.flatMap(run => run.longTasks.filter(task => task.duration > 200)), []);
  // 正常操作验收后再破坏一次实际返回的重建结果，避免把预期拒绝算入正常回放。
  const fault = await page.evaluate(async () => {
    const api = window.webglGeneratorApi, app = window.__webglGeneratorApp;
    const coordinator = app.workerTaskCoordinator, r = app.renderer;
    const snapshot = JSON.stringify(app.map), history = app.editHistory.getStats();
    const oldStore = r.cellAttributeStore, oldSurface = r.surfaceBaseBufferSet;
    let injected = false, response;
    app.workerTaskCoordinator = {
      ...coordinator,
      run: async (...args) => {
        const result = await coordinator.run(...args);
        const layers = result.preparedRender?.layers;
        if (layers?.surface?.mode === "gpu-resident-compact" && layers.provincePaths) {
          delete layers.provincePaths;
          injected = true;
        }
        return result;
      }
    };
    try { response = await api.history.undo(); }
    finally { app.workerTaskCoordinator = coordinator; }
    const current = app.editHistory.getStats();
    const rejected = {injected, ok: response?.ok, message: response?.error?.message,
      unchanged: snapshot === JSON.stringify(app.map), history: history.undo === current.undo && history.redo === current.redo,
      surface: r.cellAttributeStore === oldStore && r.surfaceBaseBufferSet === oldSurface};
    const undo = await api.history.undo();
    const redo = await api.history.redo();
    return {...rejected, recovered: undo.ok && redo.ok && snapshot === JSON.stringify(app.map), gl: r.gl.getError()};
  });
  assert.deepEqual(fault, {injected: true, ok: false, message: "重建后的地表或边界不完整",
    unchanged: true, history: true, surface: true, recovered: true, gl: 0});
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ok: true, setup, ...report, fault, lockedRuns, performanceSignals, applicationConsoleErrors, pageErrors}, null, 2));
} finally {
  if (context) await Promise.race([context.close(), delay(5000)]);
  if (browser) await Promise.race([browser.close(), delay(5000)]);
  await new Promise(done => server.close(done));
}

async function verifyLockedRebuild(page, mode) {
  const mapSnapshot = async () => JSON.parse(await page.evaluate(() => JSON.stringify(window.__webglGeneratorApp.map)));
  const created = await page.evaluate(() => window.webglGeneratorApi.generate.newMap({
    confirm: true, seed: "ocean-current-world-worker-browser", cellsTarget: 1000, heightmapTemplate: "continents"
  }));
  assert.ok(created.ok, JSON.stringify(created.error));
  await waitForApiReady(page, timeoutMs);
  const source = await mapSnapshot();
  const locks = mode === "full" ? allReferences(source) : sampleReferences(source);
  assert.equal(new Set(locks.map(ref => ref.kind)).size, 15);
  const locked = await page.evaluate(refs => {
    const response = window.webglGeneratorApi.regenerationLocks.setMany(refs, true);
    return {ok: response.ok, error: response.error};
  }, locks);
  assert.ok(locked.ok, JSON.stringify(locked.error));
  await waitForApiReady(page, timeoutMs);
  const before = await mapSnapshot();
  const preserved = captureRegenerationConstraintBundle(before, {closure: ["world"]});
  assert.equal(before.regenerationLocks.entries.length, locks.length);
  assert.equal(preserved.isDomainFullyLocked("world"), mode === "full");
  const result = await page.evaluate(async () => {
    const api = window.webglGeneratorApi;
    const app = window.__webglGeneratorApp;
    const owner = app.map;
    const history = () => app.editHistory.getStats();
    const start = history().undo;
    const revision = () => app.mapRevision.getCoreSnapshot().mapRevision;
    const initialRevision = revision();
    const before = JSON.stringify(owner);
    const beforeOptions = owner.options;
    const longTasks = [];
    const phases = [];
    const mark = phase => phases.push({phase, start: performance.now()});
    const observe = entries => {
      for (const entry of entries) {
        const phase = phases.findLast(item => item.start <= entry.startTime + 1)?.phase;
        longTasks.push({phase, duration: entry.duration});
      }
    };
    const observer = new PerformanceObserver(list => observe(list.getEntries()));
    const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await frame();
    observer.observe({type: "longtask"});
    mark("rebuild");
    const response = await api.oceanCurrents.rebuildWorld({confirm: true, seed: "different-seed"});
    if (!response.ok) throw Error(JSON.stringify(response.error));
    const data = response.data;
    if (data.executed !== true || app.map !== owner || history().undo !== start + 1 || history().redo !== 0
      || revision() !== initialRevision + 1 || data.worker?.session?.committed !== true || data.worker.session.pending) {
      throw Error("重建没有按单历史、单修订和同一地图提交");
    }
    await frame();
    mark("compare");
    const after = JSON.stringify(owner);
    const afterOptions = owner.options;
    if (before === after) throw Error("洋流世界重建没有改变地图");
    for (const [action, expected, options, undo, redo] of [
      ["undo", before, beforeOptions, start, 1], ["redo", after, afterOptions, start + 1, 0]
    ]) {
      await frame();
      mark(action);
      const result = await api.history[action]();
      if (!result.ok) throw Error(JSON.stringify(result.error));
      await frame();
      mark(action + "-compare");
      if (app.map !== owner || owner.options !== options || JSON.stringify(owner) !== expected
        || history().undo !== undo || history().redo !== redo) throw Error(action + " 未精确还原地图和历史");
    }
    await frame();
    observe(observer.takeRecords());
    observer.disconnect();
    return {order: data.steps.map(step => step.system), executed: data.steps.every(step => step.executed),
      history: [start, start + 1, start, history().undo], longTasks, gl: app.renderer.canvas.getContext("webgl2").getError()};
  });
  await waitForApiReady(page, timeoutMs);
  assert.equal(result.executed, true);
  assert.deepEqual(result.order, OCEAN_CURRENT_WORLD_REBUILD_ORDER);
  assert.equal(result.gl, 0);
  const after = await mapSnapshot();
  assert.deepEqual(after.regenerationLocks, before.regenerationLocks);
  preserved.assertDomain(after, "world", "after");
  assertOceanCurrentWorldIdentity(after, snapshotOceanCurrentWorldIdentity(before));
  assert.notDeepEqual(after.grid.cells.temp, before.grid.cells.temp);
  assert.equal(after.summary.settlements.cityCount, after.settlements.cities.filter(c => c && !c.removed).length);
  return {mode, locks: locks.length, ...result};
}

async function startStaticServer() {
  const instance = createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, `http://${host}:${port}`).pathname);
    let target = resolve(distDir, `.${normalize(pathname)}`);
    if (pathname === "/" || !existsSync(target) || statSync(target).isDirectory()) target = join(distDir, "index.html");
    if (!target.startsWith(distDir) || !existsSync(target)) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }
    response.writeHead(200, {"content-type": contentType(target), "cache-control": "no-store"});
    createReadStream(target).pipe(response);
  });
  await new Promise((done, fail) => {
    instance.once("error", fail);
    instance.listen(port, host, done);
  });
  return instance;
}

function contentType(file) {
  return ({".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml"})[extname(file).toLowerCase()] || "application/octet-stream";
}

function delay(ms) {
  return new Promise(resolveDelay => setTimeout(resolveDelay, ms));
}
