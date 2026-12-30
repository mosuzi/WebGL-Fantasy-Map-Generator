import assert from "node:assert/strict";
import {mkdtemp, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {preview} from "vite";
import {waitForApiReady} from "./webgl-generator-api-browser-ready.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const file = resolve(process.argv.slice(2).find(arg => !arg.startsWith("--")) || join(root, "tools/fixtures/webgl-map-v4-coastal-cities-0.5.173.webfmg"));
const {chromium} = createRequire(new URL("../source/Fantasy-Map-Generator/package.json", import.meta.url))("playwright");
const profile = await mkdtemp(join(tmpdir(), "fmg-load-"));
const server = await preview({configFile: false, root, build: {outDir: "dist/webgl-generator"}, preview: {host: "127.0.0.1", port: 0}, logLevel: "error"});
let context;
const profiles = new WeakMap();
try {
  const importedPage = await openPage("data.importMap");
  await waitForApiReady(importedPage, 60000);
  await importedPage.locator("#import-map-file").setInputFiles(file);
  const imported = await result(importedPage);
  const local = process.argv.includes("--local-edits") ? await exerciseLocalEdits(importedPage) : null;
  if (local) await exerciseMeasurementImport(importedPage, local);
  const saved = await importedPage.evaluate(() => window.webglGeneratorApi.data.saveBrowserMap());
  assert.ok(saved.ok, saved.error?.message);
  await context.close();

  const restoredPage = await openPage("data.restoreBrowserMap");
  const restored = await result(restoredPage);
  if (local) {
    const fields = await restoredPage.evaluate(({cell, id, measurement, packCell}) => {
      const {map} = window.__webglGeneratorApp;
      return [map.grid.cells.h[cell], map.politics.states[id].name, Array.isArray(map.pack.cells.h), map.measurements.items.some(item => item.id === measurement), map.pack.cells.suitabilityOverride[packCell]];
    }, local);
    assert.deepEqual(fields, [local.height, local.name, true, true, local.suitability]);
  }
  assert.deepEqual(restored.identity, imported.identity);
  assert.equal(restored.cell, imported.cell);
  for (const [operation, entry] of Object.entries({imported, restored})) {
    const detail = JSON.stringify({operation, ...entry});
    assert.ok(entry.ms < 7000, detail);
    assert.ok(entry.maxLongTaskMs <= 200, detail);
  }
  console.log(JSON.stringify({imported, restored, local}, null, 2));
} finally {
  await context?.close();
  await new Promise(resolveClose => server.httpServer.close(resolveClose));
  await rm(profile, {recursive: true, force: true, maxRetries: 3});
}

async function exerciseLocalEdits(page) {
  return page.evaluate(async () => {
    const app = window.__webglGeneratorApp;
    const api = window.webglGeneratorApi;
    const {map, renderer} = app;
    const {states} = map.politics;
    const populations = map.pack.cells.pop, gridPopulation = map.grid.cells.pop;
    const gridHeights = map.grid.cells.h, packHeights = map.pack.cells.h;
    if (![gridHeights, packHeights, map.pack.cells.g, map.pack.cells.pop, map.pack.cells.suitabilityBase].every(Array.isArray)) throw Error("编辑列仍使用传输格式");
    const cell = map.pack.cells.g.find(gridCell => gridHeights[gridCell] > 24 && gridHeights[gridCell] < 90);
    const state = states.find(row => row?.i && !row.removed);
    const id = state.i, oldName = state.name, name = oldName + "·局部核对";
    const oldHeight = gridHeights[cell], height = oldHeight + 1;
    const session = () => app.mapWorkerCoordinator?.getSessionSnapshot?.()?.id;
    const owner = session();
    const initial = app.mapRevision.getSnapshot();
    function checkRevision(delta) {
      const binding = app.mapWorkerCoordinator.getSessionSnapshot()?.binding;
      const current = app.mapRevision.getSnapshot();
      if (session() !== owner || binding?.mapIdentity !== initial.mapIdentity || current.mapIdentity !== initial.mapIdentity
        || binding.mapRevision !== current.mapRevision || current.mapRevision !== initial.mapRevision + delta) {
        throw Error(`连续修改未按顺序同步：${JSON.stringify({initial, current, binding, delta})}`);
      }
    }
    const refreshes = () => renderer.getStats().performanceEvents?.surfaceRefresh?.completed || 0;
    const startingRefreshes = refreshes();
    const check = response => { if (!response?.ok) throw Error(response?.error?.message || "编辑失败"); };
    check(await api.edit.height.applyChanges([{gridCell: cell, after: height}]));
    check(await api.edit.states.rename(id, name));
    check(await api.history.undo());
    if (states[id].name !== oldName || gridHeights[cell] !== height) throw Error("撤销越过本次写集");
    check(await api.history.undo());
    if (gridHeights[cell] !== oldHeight) throw Error("高度撤销失败");
    check(await api.history.redo());
    check(await api.history.redo());
    const packCell = map.pack.cells.g.indexOf(cell);
    const originalOverride = map.pack.cells.suitabilityOverride[packCell];
    const suitability = originalOverride === 63 ? 64 : 63;
    const other = map.pack.cells.g.findIndex(gridCell => gridCell !== cell);
    const otherPopulation = populations[other];
    check(await api.edit.biomes.applySuitability([cell], {mode: "set", scope: "all", value: suitability}));
    check(await api.history.undo());
    if (map.pack.cells.suitabilityOverride[packCell] !== originalOverride) throw Error("适居度撤销失败");
    check(await api.history.redo());
    if (map.pack.cells.pop !== populations || map.grid.cells.pop !== gridPopulation || otherPopulation !== populations[other]
      || map.pack.cells.suitabilityOverride[packCell] !== suitability) throw Error("适居度改写了范围外的人口");
    await app.mapReplicaPatchQueue;
    if (app.map !== map || states[id] !== state || map.grid.cells.h !== gridHeights || map.pack.cells.h !== packHeights
      || state.name !== name || gridHeights[cell] !== height || refreshes() !== startingRefreshes) throw Error("局部编辑替换了地图、对象表或底图");
    if (!owner || session() !== owner) throw Error("局部连续修改丢失了后台地图副本");
    checkRevision(9);
    // 国名按字段同步，城名同时写入城市和城镇两行。两者都必须能紧跟一次撤销。
    const city = map.settlements.cities.find(row => row && !row.removed && map.pack.burgs[row.burgId]);
    const burg = map.pack.burgs[city.burgId];
    const cityName = city.name, burgName = burg.name, renamed = cityName + "·回放";
    check(await api.edit.cities.rename(city.id ?? city.i, renamed));
    if (city.name !== renamed || burg.name !== renamed) throw Error("城市和城镇没有同时改名");
    check(await api.history.undo());
    await app.mapReplicaPatchQueue;
    checkRevision(11);
    if (city.name !== cityName || burg.name !== burgName || refreshes() !== startingRefreshes) throw Error("城名撤销未局部恢复两行");
    return {cell, id, height, name, packCell, suitability, revisions: 11, fullSurfaceRefreshes: refreshes() - startingRefreshes};
  });
}

async function exerciseMeasurementImport(page, local) {
  const before = await page.evaluate(() => {
    const {map, renderer, mapWorkerCoordinator} = window.__webglGeneratorApp;
    window.measurementProbe = {items: map.measurements.items, grid: map.grid, states: map.politics.states, first: map.measurements.items[0]};
    return {count: map.measurements.items.length, owner: mapWorkerCoordinator.getSessionSnapshot().id,
      draws: renderer.getStats().performanceEvents?.surfaceRefresh?.completed || 0};
  });
  const data = {type: "FeatureCollection", features: [{type: "Feature", properties: {name: "测量局部核对"},
    geometry: {type: "LineString", coordinates: [[0, 0], [1, 1], [2, 1]]}}]};
  await page.locator("#import-geo-file").setInputFiles({name: "local.geojson", mimeType: "application/geo+json", buffer: Buffer.from(JSON.stringify(data))});
  await page.waitForFunction(count => window.__webglGeneratorApp.map.measurements.items.length === count + 1, before.count);
  local.measurement = await page.evaluate(async ({count, owner, draws}) => {
    const app = window.__webglGeneratorApp;
    const {map, renderer} = app;
    const {items, first, grid, states} = window.measurementProbe;
    const imported = structuredClone(map.measurements.items.at(-1));
    const api = window.webglGeneratorApi;
    if (!(await api.history.undo()).ok || map.measurements.items.length !== count) throw Error("GEO 撤销失败");
    if (!(await api.history.redo()).ok || JSON.stringify(map.measurements.items.at(-1)) !== JSON.stringify(imported)) throw Error("GEO 重做失败");
    await app.mapReplicaPatchQueue;
    if (map.grid !== grid || map.politics.states !== states || map.measurements.items !== items || (count && items[0] !== first)) throw Error("导入一条测量重建了既有数据");
    if ((renderer.getStats().performanceEvents?.surfaceRefresh?.completed || 0) !== draws || app.mapWorkerCoordinator.getSessionSnapshot()?.id !== owner) throw Error("测量导入触发全图重建");
    return imported.id;
  }, before);
}

async function openPage(operation) {
  context = await chromium.launchPersistentContext(profile, {channel: "chrome", viewport: {width: 1460, height: 900}});
  await context.addInitScript(name => {
    let start = name === "data.restoreBrowserMap" ? 0 : null;
    const tasks = [];
    const stages = [];
    window.addEventListener("webgl-generator-load-stage", event => stages.push({id: event.detail.id, phase: event.detail.phase, at: Math.round(performance.now())}));
    const observer = new PerformanceObserver(list => tasks.push(...list.getEntries()));
    observer.observe({type: "longtask"});
    document.addEventListener("change", event => {
      if (event.target.id === "import-map-file") start = performance.now();
    }, true);
    function frame() {
      const app = window.__webglGeneratorApp;
      const state = app?.runtimeOperation?.getSnapshot();
      if (start !== null && app?.map && app.renderer?.map === app.map && !state?.busy
        && state?.last?.name === name && state.last.status === "success"
        && window.webglGeneratorApi?.info.runtimeStats().data.loading.visible === false) {
        const {map, renderer} = app;
        const box = renderer.canvas.getBoundingClientRect();
        const cell = renderer.pickClientPoint(box.x + box.width / 2, box.y + box.height / 2)?.gridCell;
        const end = performance.now();
        tasks.push(...observer.takeRecords());
        observer.disconnect();
        const longTasks = tasks.filter(task => task.startTime >= start && task.startTime < end).map(task => {
          const phase = stages.findLast(stage => stage.at <= task.startTime);
          return {at: Math.round(task.startTime - start), pageTime: task.startTime, duration: task.duration, phase: phase ? `${phase.phase}:${phase.id}` : null};
        });
        window.loadResult = {ms: Math.round(end - start), maxLongTaskMs: Math.max(0, ...longTasks.map(task => task.duration)), longTasks, cell, identity: {
          seed: map.metadata.seed, checksum: map.summary.checksum, grid: map.grid.cells.i.length,
          pack: map.pack.cells.i.length, cities: map.settlements.cities.length, routes: map.settlements.routes.length
        }};
        return;
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }, operation);
  const page = await context.newPage();
  if (process.env.FMG_LOAD_CPU_PROFILE) {
    const cdp = await context.newCDPSession(page);
    await cdp.send("Performance.enable");
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.start");
    profiles.set(page, {cdp, operation});
  }
  const url = new URL(server.resolvedUrls.local[0]);
  if (process.argv.includes("--trace-load")) url.searchParams.set("loadTrace", "1");
  await page.goto(url.href, {waitUntil: "commit"});
  return page;
}

async function result(page) {
  await page.waitForFunction(() => window.loadResult, null, {timeout: 60000});
  const value = await page.evaluate(() => window.loadResult);
  const capture = profiles.get(page);
  if (capture) {
    const {cdp, operation} = capture;
    const {profile} = await cdp.send("Profiler.stop");
    const {metrics} = await cdp.send("Performance.getMetrics");
    await writeFile(`${process.env.FMG_LOAD_CPU_PROFILE}-${operation}.json`, JSON.stringify({value, metrics, profile}));
  }
  assert.ok(Number.isInteger(value.cell));
  return value;
}
