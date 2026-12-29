import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {gunzipSync} from "node:zlib";
import {preview} from "vite";
import {decodeWebfmgV3Document} from "../app/webgl-generator/src/runtime/webfmg-v3-container.js";
import {waitForApiReady} from "./webgl-generator-api-browser-ready.mjs";

const {chromium} = createRequire(resolve("source/Fantasy-Map-Generator/package.json"))("playwright");
const fixture = resolve("tools/fixtures/webgl-map-v2-playable-legacy-notes.webfmg");
const server = await preview({configFile: false, build: {outDir: process.env.FMG_TEST_DIST || "dist/webgl-generator"},
  preview: {host: "127.0.0.1", port: 0}, logLevel: "error"});
const browser = await chromium.launch({channel: "chrome", headless: true});
const errors = [];
const mode = process.argv[2] || "market";
try {
  console.log(browser.version(), mode);
  const context = await browser.newContext({viewport: {width: 1600, height: 1000}, deviceScaleFactor: 1});
  const page = await openPage(context);
  await page.locator("#import-map-file").setInputFiles(mode === "large" ? resolve(process.argv[3]) : fixture);
  await page.waitForFunction(() => window.__webglGeneratorApp.runtimeOperation.getSnapshot().last?.name === "data.importMap");
  await waitForApiReady(page, 90000);
  assert.deepEqual(await page.evaluate(() => {
    const m = window.__webglGeneratorApp.map;
    return [m.grid.cells.i.length, m.pack.cells.i.length, m.metadata.seed];
  }).then(ids => mode === "large" ? ids.slice(0, 1) : ids),
  mode === "large" ? [100000] : [10004, 5525, "task-420-old-binary-playable"]);
  if (mode === "market") await checkMarket(page);
  else if (mode === "province") await checkProvince(page);
  else if (mode === "large") await measureLarge(page);
  else if (mode === "pack") await checkPack(page);
  else throw Error(mode);
  assert.deepEqual(errors, []);
  console.log("通过", mode);
} finally {
  await browser.close();
  await server.close();
}

async function openPage(context) {
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on("dialog", dialog => dialog.accept());
  page.on("pageerror", error => {
    if (!error.message.includes("故障注入：economy/after-render")) errors.push(error.message);
  });
  page.on("console", msg => {
    if (msg.type() === "error" && !/\[FMG health\] (main-thread-long-task|render-frame-gap)|故障注入：economy\/after-render/.test(msg.text())) errors.push(msg.text());
  });
  await page.goto(server.resolvedUrls.local[0], {waitUntil: "domcontentloaded"});
  await waitForApiReady(page, 90000);
  return page;
}

async function operate(page, name, action) {
  const previous = await page.evaluate(() => window.__webglGeneratorApp.runtimeOperation.getSnapshot().last?.id);
  await action();
  await page.waitForFunction(({name, previous}) => {
    const {last} = window.__webglGeneratorApp.runtimeOperation.getSnapshot();
    return last?.name === name && last.id !== previous;
  }, {name, previous});
  await waitForApiReady(page, 90000);
  return page.evaluate(() => window.__webglGeneratorApp.runtimeOperation.getSnapshot().last);
}

function decode(base64) {
  return decodeWebfmgV3Document(gunzipSync(Buffer.from(base64, "base64"))).map;
}

async function save(page) {
  const result = await operate(page, "data.saveBrowserMap", async () => {
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press("Control+s");
  });
  assert.equal(result.status, "success", JSON.stringify(result.error));
  return decode(await page.evaluate(async () => {
    const read = req => new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const db = await read(indexedDB.open("webgl-generator-map-storage-v1"));
    const {raw} = await read(db.transaction("maps").objectStore("maps").get("current"));
    db.close();
    return new Uint8Array(raw.data).toBase64();
  }));
}

async function history(page, action) {
  const result = await page.evaluate(action => window.webglGeneratorApi.history[action](), action);
  assert.ok(result.ok, JSON.stringify(result.error));
  await waitForApiReady(page, 90000);
}

function market(m) {
  return [m.pack.cells.market[4267], m.pack.burgs[110].market, m.settlements.cities[106].market ?? null, m.settlements.cities[0].name];
}

async function checkMarket(page) {
  const original = [1, 1, null, "松渡测试城"];
  const draft = [26, 1, null, original[3]];
  const committed = [26, 26, 26, original[3]];
  const live = p => p.evaluate(() => {
    const {map, economyEdit, editHistory, saveState} = window.__webglGeneratorApp;
    return {values: [map.pack.cells.market[4267], map.pack.burgs[110].market, map.settlements.cities[106].market ?? null,
      map.settlements.cities[0].name], originals: [...economyEdit.originals], stroke: economyEdit.activeStroke,
      depth: editHistory.getStats().undo, dirty: saveState.getStatus().dirty};
  });
  async function roundtrip(label, expected) {
    const raw = market(await save(page));
    const reopened = await openPage(page.context());
    const restored = await live(reopened);
    await reopened.close();
    console.log(label, {raw, restored});
    assert.deepEqual(raw, expected);
    assert.deepEqual(restored.values, expected);
    assert.deepEqual(restored.originals, []);
    assert.equal((await live(page)).dirty, false);
  }
  async function exports(expected) {
    const values = await page.evaluate(async () => {
      const api = window.webglGeneratorApi;
      const json = api.data.exportAll({download: false});
      if (!json.ok) throw Error(JSON.stringify(json.error));
      const m = JSON.parse(json.data.text).map;
      const local = await api.data.exportCompressedAll({download: false});
      const cloud = await window.__webglGeneratorApp.runtimeActions.data.exportCompressedAll({download: false, includeBase64: false, includeBlob: true});
      return {json: [(m.pack.cells.market.data ?? m.pack.cells.market)[4267], m.pack.burgs[110].market,
        m.settlements.cities[106].market ?? null, m.settlements.cities[0].name],
        local: local.data.base64, cloud: new Uint8Array(await cloud.blob.arrayBuffer()).toBase64()};
    });
    for (const entry of [values.json, market(decode(values.local)), market(decode(values.cloud))]) assert.deepEqual(entry, expected);
    console.log("JSON / 压缩文件 / 云端 Blob", expected);
  }
  await roundtrip("正常", (await live(page)).values);
  assert.ok((await page.evaluate(() => window.webglGeneratorApi.edit.cities.rename(0, "松渡测试城"))).ok);
  assert.equal((await live(page)).dirty, true);
  await page.evaluate(() => {
    const a = window.__webglGeneratorApp;
    a.panels.economy.open(a.map, a.selection, a.editHistory.getStats());
    a.panels.economy.setSelectedMarketId(26);
    a.panels.economy.setBrushRadius(1);
  });
  const panel = page.locator(".economy-market-assignment");
  const click = name => panel.getByRole("button", {name, exact: true}).click();
  async function brush(target = 26, base = original, depth = 1) {
    await page.evaluate(id => window.__webglGeneratorApp.panels.economy.setSelectedMarketId(id), target);
    await click("编辑市场归属");
    const point = await page.evaluate(() => {
      const {renderer, map} = window.__webglGeneratorApp;
      const rect = renderer.canvas.getBoundingClientRect();
      const p = renderer.worldToScreen(...map.pack.cells.p[4267], rect);
      return {x: rect.left + p.x, y: rect.top + p.y};
    });
    await page.mouse.click(point.x, point.y);
    const current = await live(page);
    console.log("松手", current);
    assert.deepEqual(current.values, [target, ...base.slice(1)]);
    assert.deepEqual(current.originals, [[4267, base[0]]]);
    assert.equal(current.stroke, null);
    assert.equal(current.depth, depth);
  }
  await brush();
  assert.equal((await live(page)).dirty, true);
  await roundtrip("松手后", original);
  await exports(original);
  assert.deepEqual((await live(page)).values, draft);
  await click("取消预览");
  assert.deepEqual((await live(page)).values, original);
  await roundtrip("取消后", original);
  await brush();
  await page.evaluate(() => {
    window.__webglGeneratorWorkerRefreshFault = {kind: "economy", stage: "after-render", mode: "once"};
    const a = window.__webglGeneratorApp;
    const execute = a.editHistory.execute.bind(a.editHistory);
    window.probes = [];
    a.editHistory.execute = (...args) => {
      const result = execute(...args);
      const json = window.webglGeneratorApi.data.exportMap({download: false});
      window.probes.push([a.workerAtomicCommitGuard, a.map.pack.cells.market[4267], a.map.pack.burgs[110].market,
        a.map.settlements.cities[106].market, json.error?.code]);
      return result;
    };
  });
  const apply = () => operate(page, "edit.economy.assignCells", () => click("应用并更新"));
  const failed = await apply();
  console.log("失败回滚", failed.error, await live(page));
  assert.equal(failed.error?.code, "worker_regeneration_refresh_fault");
  assert.deepEqual(await live(page), {values: draft, originals: [[4267, 1]], stroke: null, depth: 1, dirty: false});
  await roundtrip("失败回滚后", original);
  const success = await apply();
  assert.equal(success.status, "success", JSON.stringify(success.error));
  const probe = [true, 26, 26, 26, "operation_busy"];
  assert.deepEqual(await page.evaluate(() => window.probes), [probe, probe]);
  assert.deepEqual(await live(page), {values: committed, originals: [], stroke: null, depth: 2, dirty: true});
  await roundtrip("应用后", committed);
  await exports(committed);
  await history(page, "undo");
  assert.deepEqual((await live(page)).values, original);
  await history(page, "redo");
  assert.deepEqual((await live(page)).values, committed);
  async function checkDraft(target, base, depth) {
    const current = await live(page);
    assert.deepEqual(current.values, [target, ...base.slice(1)]);
    assert.deepEqual(current.originals, [[4267, base[0]]]);
    assert.equal(current.depth, depth);
  }
  await brush(2, committed, 2);
  await history(page, "undo");
  await checkDraft(2, original, 1);
  await roundtrip("带草稿撤销", original);
  await history(page, "redo");
  await checkDraft(2, committed, 2);
  await roundtrip("带草稿重做", committed);
  await click("取消预览");
  assert.deepEqual((await live(page)).values, committed);
  await history(page, "undo");
  await brush();
  const assign = id => page.evaluate(target => window.webglGeneratorApi.edit.economy.assignCells(target, [4267], {confirm: true}), id);
  const assigned = await assign(2);
  assert.ok(assigned.ok && assigned.data.executed, JSON.stringify(assigned.error));
  const second = [2, 2, 2, original[3]];
  await checkDraft(26, second, 2);
  await roundtrip("草稿交叉 API 提交", second);
  await exports(second);
  await history(page, "undo");
  await checkDraft(26, original, 1);
  await history(page, "redo");
  await checkDraft(26, second, 2);
  const same = await assign(26);
  assert.ok(same.ok && same.data.executed, JSON.stringify(same.error));
  assert.deepEqual((await live(page)).originals, []);
  await roundtrip("API 提交与草稿同值", committed);
}

function provinceSnapshot(m) {
  const provinces = list => list?.map(p => p && [p.removed, p.burg, p.neighbors]);
  const routes = list => list.map(r => r && [r.province, r.fromProvincial, r.toProvincial, r.administrativePriority]);
  const markers = list => list.map(r => r?.data?.province);
  return {grid: Array.from(m.grid.cells.province), pack: Array.from(m.pack.cells.province),
    routes: routes(m.settlements.routes), packRoutes: routes(m.pack.routes),
    markers: markers(m.markers.markers), packMarkers: markers(m.pack.markers),
    checksums: [m.metadata.checksum, m.summary.checksum],
    cities: m.settlements.cities.map(c => c && [c.province, c.provincial]),
    burgs: m.pack.burgs.map(b => b && [b.province, b.provincial]),
    provinces: provinces(m.politics.provinces), mirror: provinces(m.pack.provinces),
    states: m.politics.states.map(s => s?.provinces), packStates: m.pack.states?.map(s => s?.provinces),
    count: m.politics.metadata.provinces, summary: m.summary?.politics?.provinceCount};
}

async function checkProvince(page) {
  await page.evaluate(async () => {
    const a = window.__webglGeneratorApp;
    await window.webglGeneratorApi.layers.setViewMode("provinces");
    a.panels.province.open(a.map, a.selection, a.editHistory.getStats());
    const m = a.map, [x,y] = m.grid.points[m.grid.cells.p[1259]];
    Object.assign(a.renderer.camera, {scale: 6, offsetX: 0.25 - (2*x/m.metadata.graphWidth - 1)*6,
      offsetY: (2*y/m.metadata.graphHeight - 1)*6});
    a.renderer.draw();
  });
  const location = await page.evaluate(() => {
    const r = window.__webglGeneratorApp.renderer, rect = r.canvas.getBoundingClientRect();
    const x = rect.left + rect.width * 0.625, y = rect.top + rect.height / 2;
    return {x,y,id: r.pickCellClientPoint(x,y)?.gridCell, target: document.elementFromPoint(x,y)?.id};
  });
  console.log(location);
  assert.equal(location.id, 1259);
  const read = async p => {
    const map = await p.evaluateHandle(() => window.__webglGeneratorApp.map);
    return map.evaluate(provinceSnapshot);
  };
  const sample = async () => {
    await page.waitForFunction(() => {
      const r = window.__webglGeneratorApp.renderer;
      return (!r.politicalBrushRequest || r.politicalBrushRequest === r.politicalBrushAppliedRequest)
        && !r.politicalBrushLastError;
    });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
    return page.evaluate(({x,y}) => {
      const {renderer:r, editHistory} = window.__webglGeneratorApp, gl = r.gl;
      const bytes = new Uint8Array(4);
      r.draw({updateOverlay: false});
      gl.readPixels(x, r.canvas.height-1-y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      const world = r.map.grid.points[r.map.grid.cells.p[1259]];
      const pick = window.webglGeneratorApi.cells.getAtPoint({coordinateSpace: "world", x: world[0], y: world[1]});
      const ids = r.cellAttributeStore.snapshot.identities;
      const mismatch = r.map.grid.cells.province.findIndex((id,i) => ids[4*i+1] !== id+1);
      const label = r.labelItems.some(item => item.targetKind === "province" && item.targetId === 19);
      return {depth: editHistory.getStats().undo, color: [...bytes], gl: gl.getError(), pick: pick.data.cell.ownership.provinceId, mismatch, label};
    }, location);
  };
  const before = await read(page);
  const initial = await sample();
  await page.getByRole("button", {name: /^删除省份：/}).click();
  page.removeAllListeners("dialog");
  const confirm = async accept => {
    let message;
    page.once("dialog", d => { message = d.message(); return accept ? d.accept() : d.dismiss(); });
    await page.mouse.click(location.x, location.y);
    console.log(message);
    assert.match(message, /#19/);
    assert.match(message, /22.*23.*7/);
  };
  await confirm(false);
  assert.deepEqual(await read(page), before);
  assert.equal((await sample()).depth, 0);
  await confirm(true);
  const after = await read(page), deleted = await sample();
  console.log({initial,deleted});
  for (const key of ["pack","grid","cities","burgs"]) {
    const expected = before[key].flatMap((v,i) => (Array.isArray(v) ? v[0] : v) === 19 ? [i] : []);
    const actual = before[key].flatMap((v,i) => JSON.stringify(v) !== JSON.stringify(after[key][i]) ? [i] : []);
    console.log(key, JSON.stringify({expected,actual}));
    assert.deepEqual(actual, expected);
    for (const i of expected) assert.deepEqual(after[key][i], Array.isArray(before[key][i]) ? [0,false] : 0);
  }
  assert.equal(after.provinces[19][0], true);
  assert.equal(after.provinces[19][1], 0);
  assert.ok(!after.provinces.some(p => p?.[2]?.includes(19)));
  assert.ok(!after.states.some(s => s?.includes(19)));
  assert.equal(after.count, before.count - 1);
  assert.equal(after.summary, after.count);
  assert.equal(after.checksums[0], after.checksums[1]);
  assert.notEqual(after.checksums[0], before.checksums[0]);
  for (const key of ["routes", "packRoutes"]) {
    assert.deepEqual(after[key][84], [0, false, false, "ordinary"]);
    assert.equal(after[key][87][2], false);
    assert.ok(!after[key].some(row => row?.[0] === 19));
  }
  assert.equal(deleted.label, false);
  assert.equal(deleted.depth, 1);
  assert.deepEqual([initial.pick, deleted.pick, deleted.mismatch], [19, 0, -1]);
  assert.equal(deleted.gl, 0);
  assert.notDeepEqual(deleted.color, initial.color);
  await history(page,"undo");
  assert.deepEqual(await read(page), before);
  assert.deepEqual(await sample(), initial);
  await history(page,"redo");
  assert.deepEqual(await read(page), after);
  assert.deepEqual(await sample(), deleted);
  const raw = provinceSnapshot(await save(page));
  assert.deepEqual(JSON.parse(JSON.stringify(raw)), JSON.parse(JSON.stringify(after)));
  const reopened = await openPage(page.context());
  assert.deepEqual(await read(reopened), after);
  await reopened.close();
}

async function checkPack(page) {
  const read = async () => (await page.evaluateHandle(() => window.__webglGeneratorApp.map)).evaluate(provinceSnapshot);
  const before = await read();
  const result = await page.evaluate(() => window.webglGeneratorApi.edit.provinces.delete(132, {confirm: true}));
  assert.ok(result.ok && result.data.executed, JSON.stringify(result.error));
  const deleted = await read();
  assert.deepEqual(before.pack.flatMap((v,i) => v !== deleted.pack[i] ? [i] : []), [1138,1140,1238,1239,1240]);
  assert.deepEqual(deleted.grid, before.grid);
  for (const key of ["routes", "packRoutes"]) {
    assert.equal(deleted[key][72][1], false);
    assert.equal(deleted[key][235][2], false);
  }
  await history(page, "undo");
  assert.deepEqual(await read(), before);
  await history(page, "redo");
  assert.deepEqual(await read(), deleted);
  const markerDeletion = await page.evaluate(() => window.webglGeneratorApi.edit.provinces.delete(171, {confirm: true}));
  assert.ok(markerDeletion.ok && markerDeletion.data.executed);
  const both = await read();
  for (const key of ["markers", "packMarkers"]) {
    assert.equal(deleted[key][0], 171);
    assert.equal(both[key][0], 0);
  }
  assert.equal(both.checksums[0], both.checksums[1]);
  await history(page, "undo");
  assert.deepEqual(await read(), deleted);
  await history(page, "redo");
  assert.deepEqual(await read(), both);
  const raw = provinceSnapshot(await save(page));
  assert.deepEqual(JSON.parse(JSON.stringify(raw)), JSON.parse(JSON.stringify(both)));
  const reopened = await openPage(page.context());
  assert.deepEqual(await (await reopened.evaluateHandle(() => window.__webglGeneratorApp.map)).evaluate(provinceSnapshot), both);
  await reopened.close();
  const snapshot = () => page.evaluate(() => {
    const {pack, settlements, politics} = window.__webglGeneratorApp.map;
    const city = settlements.cities[206], burg = pack.burgs[210];
    return {pack: [1138,1140,1238,1239,1240].map(i => pack.cells.province[i]), city: [city.province, city.provincial],
      burg: [burg.province, burg.provincial], neighbors: politics.provinces.filter(p => p?.neighbors?.includes(132)).map(p => p.i)};
  });
  console.log("删除 #132", result.data.preview.dependencies, await snapshot());
  await page.evaluate(() => {
    const a = window.__webglGeneratorApp;
    a.panels.city.open(a.map, a.selection, a.editHistory.getStats());
    a.panels.city.setSelectedCityId(206);
  });
  const sync = page.getByRole("button", {name: "同步归属", exact: true});
  await sync.waitFor();
  assert.deepEqual(await snapshot(), {pack: [0,0,0,0,0], city: [0,false], burg: [0,false], neighbors: []});
  assert.ok(await sync.isDisabled());
  // 在合法落点打开二级操作，随后模拟旧档污染。即使弹框尚未刷新，执行也不能写回已删编号。
  await page.evaluate(() => {
    const a = window.__webglGeneratorApp;
    a.map.pack.cells.province[1238] = 138;
    a.panels.city.update(a.map, a.selection, a.editHistory.getStats());
  });
  await sync.click();
  const applyOwner = page.getByRole("button", {name: "按所在区域更新归属", exact: true});
  await applyOwner.waitFor();
  const depth = await page.evaluate(() => {
    const a = window.__webglGeneratorApp;
    a.map.pack.cells.province[1238] = 132;
    a.map.pack.burgs[210].provincial = true;
    return a.editHistory.getStats().undo;
  });
  const stale = await snapshot();
  await applyOwner.click();
  await page.evaluate(() => {
    const a = window.__webglGeneratorApp;
    a.panels.city.update(a.map, a.selection, a.editHistory.getStats());
  });
  assert.ok(await sync.isDisabled());
  assert.deepEqual(await snapshot(), stale);
  const api = await page.evaluate(() => {
    const result = window.webglGeneratorApi.edit.cities.syncOwner(206, {confirm: true});
    return {executed: result.data?.executed === true, depth: window.__webglGeneratorApp.editHistory.getStats().undo};
  });
  assert.deepEqual(api, {executed: false, depth});
  assert.deepEqual(await snapshot(), stale);
  const missing = await page.evaluate(async () => {
    const a = window.__webglGeneratorApp;
    a.map.pack.provinces[132] = a.map.politics.provinces[132] = null;
    a.map.pack.burgs[210].provincial = false;
    const result = await window.webglGeneratorApi.edit.cities.syncOwner(206, {confirm: true});
    return [result.data?.executed === true, a.editHistory.getStats().undo, a.map.settlements.cities[206].province, a.map.pack.burgs[210].province];
  });
  assert.deepEqual(missing, [false, depth, 0, 0]);
}

async function measureLarge(page) {
  const read = async p => (await p.evaluateHandle(() => window.__webglGeneratorApp.map)).evaluate(provinceSnapshot);
  const before = await read(page);
  await page.waitForTimeout(900);
  const data = await page.evaluate(async () => {
    const a = window.__webglGeneratorApp, m = a.map;
    const ids = col => Array.from(col).flatMap((id, i) => id === 107 ? [i] : []);
    const originalGrid = m.grid.cells.province.slice(), originalPack = m.pack.cells.province.slice();
    const grid = ids(originalGrid), pack = ids(originalPack);
    const stages = {}, tasks = [];
    const frame = () => new Promise(resolve => requestAnimationFrame(() => resolve(performance.now())));
    const observer = new PerformanceObserver(list => tasks.push(...list.getEntries().map(t => [t.startTime, t.duration])));
    observer.observe({type: "longtask"});
    function measure(obj, key, when = () => true) {
      const original = obj[key];
      if (!original) return;
      obj[key] = function(...args) {
        if (!when(...args)) return original.apply(this, args);
        const t = performance.now();
        try { return original.apply(this, args); }
        finally { stages[key] = Math.round((stages[key] || 0) + performance.now() - t); }
      };
    }
    measure(window, "structuredClone", value => value === m);
    measure(a.editHistory, "execute", command => { measure(command, "apply"); return true; });
    measure(a.editRefreshScheduler, "run");
    const labels = a.renderer.lastLabelRefreshProfile;
    for (const key of ["refreshPoliticalVisualCaches", "refreshLineLayers", "refreshCellSurface", "refreshPointLayers",
      "refreshObjectPickingIndex", "queuePoliticalBrushRefresh", "refreshLabels", "draw"]) measure(a.renderer, key);
    await frame();
    const start = await frame();
    const result = await window.webglGeneratorApi.edit.provinces.delete(107, {confirm: true});
    const end = performance.now();
    const next = await frame();
    const r = a.renderer;
    while (r.politicalBrushRequest && (r.politicalBrushAppliedRequest !== r.politicalBrushRequest
      || r.lastLabelRefreshProfile === labels) && performance.now() < end + 30000) await frame();
    const settled = await frame();
    await new Promise(resolve => setTimeout(resolve, 250));
    observer.disconnect();
    return {grid: grid.length, pack: pack.length, executed: result.data?.executed, error: result.error, stages,
      left: [ids(m.grid.cells.province).length, ids(m.pack.cells.province).length], view: a.renderer.colorMode,
      mismatch: [originalGrid.findIndex((v,i) => m.grid.cells.province[i] !== (v === 107 ? 0 : v)),
        originalPack.findIndex((v,i) => m.pack.cells.province[i] !== (v === 107 ? 0 : v))],
      command: Math.round(end - start), nextFrame: Math.round(next - start),
      settled: Math.round(settled - start), boundary: [r.politicalBrushRequest, r.politicalBrushAppliedRequest],
      labels: r.lastLabelRefreshProfile !== labels,
      tasks: tasks.filter(([t]) => t >= start - 1).map(([,ms]) => ms)};
  });
  console.log(JSON.stringify(data));
  assert.ok(data.executed && data.grid && data.pack);
  assert.ok(data.labels && data.boundary[0] && data.boundary[0] === data.boundary[1]);
  assert.deepEqual(data.left, [0,0]);
  assert.deepEqual(data.mismatch, [-1,-1]);
  assert.ok(data.tasks.every(ms => ms <= 200));
  // 存档和历史验证放在计时窗口外。
  const after = await read(page);
  assert.equal(after.checksums[0], after.checksums[1]);
  for (const key of ["routes", "packRoutes"]) assert.ok(!after[key].some(r => r?.[0] === 107));
  for (const key of ["markers", "packMarkers"]) assert.ok(!after[key].includes(107));
  await history(page, "undo");
  assert.deepEqual(await read(page), before);
  await history(page, "redo");
  assert.deepEqual(await read(page), after);
  const raw = provinceSnapshot(await save(page));
  assert.deepEqual(JSON.parse(JSON.stringify(raw)), JSON.parse(JSON.stringify(after)));
  const reopened = await openPage(page.context());
  assert.deepEqual(await read(reopened), after);
  await reopened.close();
}
