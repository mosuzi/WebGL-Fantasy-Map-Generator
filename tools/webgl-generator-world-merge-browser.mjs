import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {gunzipSync} from "node:zlib";
import {preview} from "vite";
import {decodeWebfmgV3Document} from "../app/webgl-generator/src/runtime/webfmg-v3-container.js";
import {generatePlaceholderMap} from "../app/webgl-generator/src/generator/index.js";
import {createMapDocument, stringifyMapDocument} from "../app/webgl-generator/src/runtime/map-file-io.js";
import {waitForApiReady} from "./webgl-generator-api-browser-ready.mjs";
import {inspectUiLayout} from "./ui-layout-inspector.mjs";

const {chromium} = createRequire(resolve("source/Fantasy-Map-Generator/package.json"))("playwright");
const fixture = resolve("tools/fixtures/webgl-map-v2-playable-legacy-notes.webfmg");
const server = await preview({configFile: false, build: {outDir: process.env.FMG_TEST_DIST || "dist/webgl-generator"},
  preview: {host: "127.0.0.1", port: 0}, logLevel: "error"});
const browser = await chromium.launch({channel: "chrome", headless: true});
const errors = [];
try {
  console.log(browser.version());
  const modes = process.argv.length > 2 ? process.argv.slice(2) : ["none", "state", "states", "market", "cities", "sync", "province", "markets", "split", "legacy"];
  let generatedPage;
  for (const mode of modes) {
    const generated = ["none", "state", "states", "market"].includes(mode);
    if (!generated && generatedPage) {
      await generatedPage.context().close();
      generatedPage = null;
    }
    const context = generated && generatedPage ? generatedPage.context()
      : await browser.newContext({viewport: {width: 1600, height: 1000}, deviceScaleFactor: 1});
    try {
      const page = generated && generatedPage ? generatedPage : await openPage(context);
      if (generated) generatedPage = page;
      await prepare(page, mode);
      const {stages, ...result} = await page.evaluate(rebuild, mode);
      console.log(mode, JSON.stringify(result));
      if (stages) console.log("准备过程", JSON.stringify(stages));
      assert.deepEqual(result.changed, result.frozenDiscrepancies);
      assert.deepEqual(result.duplicateCenters, []);
      assert.equal(result.steps, 11);
      assert.equal(result.gl, 0);
      assert.ok(result.maxLongTask <= 200);
      if (["state", "states", "none", "legacy", "large", "large-original"].includes(mode)) {
        assert.equal(result.emptyChanges, 0);
        assert.equal(result.changes, 0);
        assert.equal(result.rejected, 0);
      }
      if (mode === "states") {
        assert.ok(result.provinces > 100);
        assert.equal(result.empty, 0);
      }
      if (mode === "cities") {
        assert.ok(result.differences > 0 && result.rejected > 0);
        assert.equal(result.reported, result.differences);
        await review(page, result.firstCity, "city");
        await syncOwner(page, true);
      }
      if (mode === "sync") await syncOwner(page, false);
      if (mode === "markets") {
        assert.ok(result.missingCenters > 0);
        await review(page, result.firstMarket, "economy-market");
        await checkLocations(page);
      }
      if (["legacy", "markets", "split", "cities", "sync", "province"].includes(mode)) {
        const expected = await page.evaluate(snapshot);
        if (mode === "legacy") assert.equal(expected.cities[0][1], "松渡测试城");
        if (mode === "province") {
          assert.equal(expected.provinces[1][4], 1);
          assert.deepEqual(expected.states[1].at(-1), [1, 2, 3, 4, 5, 6]);
          assert.deepEqual(expected.mirrorLists[1], expected.states[1].at(-1));
        }
        if (mode === "split") {
          assert.deepEqual([13, 14].map(i => {
            const [, , cell, id] = expected.markets[i];
            return [cell, id, expected.pack[3][cell], expected.burgs[id][8]];
          }), [[124, 285, 1, 13], [171, 416, 7, 14]]);
        }
        const raw = await save(page);
        assert.deepEqual(snapshot(raw), expected);
        await page.close();
        const reopened = await openPage(context);
        assert.deepEqual(await reopened.evaluate(snapshot), expected);
        console.log(mode, "压缩回读与重开一致");
      }
      assert.deepEqual(errors, []);
    } finally {
      if (!generated) await context.close();
    }
  }
} finally {
  await browser.close();
  await server.close();
}

async function prepare(page, mode) {
  if (mode.startsWith("large") || mode === "legacy") {
    const result = await operate(page, "data.importMap", () => page.locator("#import-map-file")
      .setInputFiles(mode.startsWith("large") ? resolve(process.env.LARGE_MAP) : fixture));
    assert.equal(result.status, "success");
    const ids = await page.evaluate(() => {
      const m = window.__webglGeneratorApp.map;
      return [m.grid.cells.i.length, m.pack.cells.i.length, m.metadata.seed];
    });
    if (mode === "legacy") {
      assert.deepEqual(ids, [10004, 5525, "task-420-old-binary-playable"]);
      assert.ok((await page.evaluate(() => window.webglGeneratorApi.edit.cities.rename(0, "松渡测试城"))).ok);
    } else assert.equal(ids[0], 100000);
  } else if (mode === "split") {
    const source = generatePlaceholderMap({seed: "regeneration-constraint-bundle", cellsTarget: 1500, heightmapTemplate: "continents"});
    const buffer = Buffer.from(stringifyMapDocument(createMapDocument(source, source.options)));
    const result = await operate(page, "data.importMap", () => page.locator("#import-map-file")
      .setInputFiles({name: "market-centers.json", mimeType: "application/json", buffer}));
    assert.equal(result.status, "success");
  } else {
    const generated = await page.evaluate(() => window.webglGeneratorApi.generate.newMap({
      seed: "regeneration-lock-stage-f-scale-valid-10000", cellsTarget: 10000, heightmapTemplate: "continents", confirm: true
    }));
    assert.ok(generated.ok, JSON.stringify(generated.error));
  }
  await waitForApiReady(page, 120000);
  await page.evaluate(mode => {
    const {map} = window.__webglGeneratorApp;
    const rows = arr => arr.filter(o => o && !o.removed);
    const states = rows(map.pack.states).filter(s => s.i).map(s => ({kind: "state", id: s.i}));
    const markets = rows(map.pack.markets).map(m => ({kind: "economy-market", id: m.i}));
    const cities = rows(map.settlements.cities).map(c => ({kind: "city", id: c.id}));
    const entries = {none: [], state: [states[0]], states, market: [markets[0]], markets, cities,
      province: [{kind: "province", id: 1}], sync: [...cities, states[0]], split: markets,
      legacy: [states[0], cities[0], markets[0]], large: [states[0]], "large-original": []}[mode];
    if (!mode.startsWith("large") && map.regenerationLocks?.entries?.length) throw Error("新样本意外继承了旧锁");
    if (entries.length) {
      const r = window.webglGeneratorApi.regenerationLocks.setMany(entries, true);
      if (!r.ok) throw Error(JSON.stringify(r.error));
    }
  }, mode);
  await waitForApiReady(page, 120000);
}

async function rebuild(mode) {
  const api = window.webglGeneratorApi, app = window.__webglGeneratorApp;
  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const unwrap = response => {
    if (!response.ok) throw Error(JSON.stringify(response.error).slice(0, 900));
    return response.data;
  };
  const map = app.map, options = map.options, depth = app.editHistory.getStats().undo;
  // 旧档显式锁的统计可能在输入时就与领土不符，同时保护原值和每一格的身份。
  const stateLocks = (map.regenerationLocks?.entries || []).filter(e => e.kind === "state").map(e => Number(e.id));
  const frozen = () => stateLocks.map(id => {
    const {states, cells} = map.pack;
    const owned = Array.from(cells.i).filter(i => cells.h[i] >= 20 && cells.state[i] === id);
    return [id, states[id].cells, owned.length, owned, JSON.stringify(states[id])];
  });
  const locked = frozen();
  const frozenDiscrepancies = locked.filter(([, stored, actual]) => stored !== actual).map(row => row.slice(0, 3));
  const before = JSON.stringify(map), tasks = [];
  await frame();
  await frame();
  const observer = new PerformanceObserver(list => tasks.push(...list.getEntries().map(e => e.duration)));
  observer.observe({type: "longtask"});
  const start = performance.now();
  const data = unwrap(await api.oceanCurrents.rebuildWorld({confirm: true, seed: "different-seed"}));
  const command = Math.round(performance.now() - start);
  await frame();
  const nextFrame = Math.round(performance.now() - start);
  await frame();
  observer.disconnect();
  const after = JSON.stringify(map), newOptions = map.options;
  if (app.editHistory.getStats().undo !== depth + 1 || app.editHistory.getStats().redo) throw Error("历史增量不是一条");
  unwrap(await api.history.undo());
  if (app.map !== map || map.options !== options || JSON.stringify(map) !== before) throw Error("未完整撤销");
  unwrap(await api.history.redo());
  if (app.map !== map || map.options !== newOptions || JSON.stringify(map) !== after) throw Error("未完整重做");
  if (JSON.stringify(frozen()) !== JSON.stringify(locked)) throw Error("锁国本体或领土被改写");
  const p = map.pack, c = p.cells, active = arr => arr.filter(o => o && !o.removed);
  const states = active(p.states).filter(s => s.i), provinces = active(p.provinces).filter(o => o.i);
  const markets = active(p.markets), cities = active(map.settlements.cities);
  const counts = {};
  for (const i of c.i) if (c.h[i] >= 20) counts[c.state[i]] = (counts[c.state[i]] || 0) + 1;
  const changed = states.filter(s => s.cells !== (counts[s.i] || 0)).map(s => [s.i, s.cells, counts[s.i] || 0]);
  const duplicateCenters = markets.filter((m, i) => markets.findIndex(x => x.centerBurgId === m.centerBurgId) !== i);
  const {cityConflicts, marketConflicts} = data.mergeDiagnostics;
  for (const m of markets) {
    const burg = p.burgs[m.centerBurgId];
    if (burg && burg.cell !== m.cell) throw Error("错指异地中心 #" + m.i);
    if (["markets", "market", "split"].includes(mode) && burg && (burg.market !== m.i || map.settlements.cities[burg.cityId]?.burgId !== burg.i)) {
      throw Error("中心反向归属错误 #" + m.i);
    }
    if (!burg && !marketConflicts.some(item => item.id === m.i)) throw Error("中心缺失未提示 #" + m.i);
  }
  const review = unwrap(api.edit.provinces.inspectCapitalReassessment({}));
  const differences = cities.filter(city => city.state !== c.state[city.packCell] || city.province !== c.province[city.packCell]);
  const reported = cityConflicts.filter(item => item.state !== item.cellState || item.province !== item.cellProvince);
  if (mode === "cities" && differences.some(city => !reported.some(item => item.id === city.id))) throw Error("遗漏锁城冲突");
  return {command, nextFrame, compute: data.worker.telemetry.computeMs, render: data.worker.telemetry.renderInstallPrepareMs,
    longTasks: tasks.length, maxLongTask: Math.max(0, ...tasks), steps: data.steps.length, changed, frozenDiscrepancies,
    duplicateCenters: duplicateCenters.map(m => m.i),
    provinces: provinces.length, empty: provinces.filter(p => !p.burg).length, changes: review.changes.length, rejected: review.rejected.length,
    emptyChanges: review.changes.filter(item => !p.provinces[item.provinceId].burg).length, differences: differences.length,
    reported: reported.length, firstCity: cityConflicts[0]?.id, firstMarket: marketConflicts[0]?.id, missingCenters: marketConflicts.length,
    stale: data.staleSystems, gl: app.renderer.canvas.getContext("webgl2").getError(),
    stages: mode.startsWith("large") ? data.worker.telemetry.renderInstallStages : undefined};
}

async function review(page, id, kind) {
  await page.evaluate(() => document.getElementById("open-ocean-current-panel").click());
  const box = page.locator(".ocean-current-world-conflicts");
  await box.locator("summary").click({timeout: 6000});
  const layout = await page.evaluate(inspectUiLayout, ".ocean-current-world-conflicts");
  assert.ok(layout.checked > 0);
  assert.deepEqual(layout.issues, []);
  const label = box.locator(".list-filter-toolbar span").first();
  const first = await label.innerText();
  await box.getByRole("button", {name: "下一页"}).click();
  assert.notEqual(await label.innerText(), first);
  await box.getByRole("button", {name: "上一页"}).click();
  assert.equal(await label.innerText(), first);
  await box.locator("input").fill("查无此名987654");
  await box.getByText("没有匹配的对象").waitFor({timeout: 3000});
  await box.locator("input").fill("");
  const depth = await page.evaluate(() => window.__webglGeneratorApp.editHistory.getStats().undo);
  const panel = kind === "city" ? '[data-panel-id="city-panel"]' : '[data-panel-id="economy-panel"]';
  await box.getByRole("button", {name: "定位查看"}).first().click({timeout: 6000});
  await page.locator(panel).waitFor({state: "visible", timeout: 6000});
  assert.deepEqual(await page.evaluate(() => {
    const {selection, editHistory} = window.__webglGeneratorApp;
    return [selection.object?.kind, selection.object?.id, editHistory.getStats().undo];
  }), [kind, id, depth]);
}

async function syncOwner(page, blocked) {
  const id = blocked ? 23 : 22;
  const box = page.locator(".ocean-current-world-conflicts");
  if (!await box.isVisible()) await page.evaluate(() => document.getElementById("open-ocean-current-panel").click());
  if (!await box.locator("input").isVisible()) await box.locator("summary").click();
  await box.locator("input").fill(blocked ? "阳曲" : "素川");
  await box.getByRole("button", {name: "定位查看"}).first().click();
  const button = page.locator('[data-panel-id="city-panel"] [data-action-id="CityPanel:owner"]');
  await button.waitFor({state: "visible"});
  const initial = await page.evaluate(id => {
    const {map, selection, editHistory} = window.__webglGeneratorApp;
    const city = map.settlements.cities[id];
    const inspection = window.webglGeneratorApi.edit.cities.inspectOwnerSync(id);
    window.beforeOwner = JSON.stringify(map);
    return {depth: editHistory.getStats().undo, code: inspection.data.code, target: [
      selection.object.id, city.burgId, city.province, map.pack.cells.province[city.packCell]
    ]};
  }, id);
  assert.deepEqual(initial.target, blocked ? [23, 24, 147, 145] : [22, 23, 133, 125]);
  assert.equal(initial.code, blocked ? "provincial-owner-conflict" : "ok");
  assert.equal(await button.isDisabled(), blocked);
  if (blocked) {
    assert.deepEqual(await page.evaluate(async id => {
      const {map, editHistory} = window.__webglGeneratorApp;
      const response = await window.webglGeneratorApi.edit.cities.syncOwner(id, {confirm: true});
      return [response.ok, response.error?.code, editHistory.getStats().undo, JSON.stringify(map) === window.beforeOwner,
        map.pack.provinces[145].burg, map.settlements.cities.filter(c => c?.provincial && c.province === 145).map(c => c.id)];
    }, id), [false, "provincial-owner-conflict", initial.depth, true, 390, [386]]);
  } else {
    await button.click();
    await page.getByRole("button", {name: "按所在区域更新归属", exact: true}).click();
    await waitForApiReady(page, 90000);
    await page.evaluate(async depth => {
      const {map, editHistory} = window.__webglGeneratorApp;
      const expected = JSON.parse(window.beforeOwner);
      expected.settlements.cities[22].province = expected.pack.burgs[23].province = 125;
      window.afterOwner = JSON.stringify(expected);
      if (editHistory.getStats().undo !== depth + 1 || JSON.stringify(map) !== window.afterOwner) throw Error("同步归属越界或未执行");
    }, initial.depth);
    if (!await box.isVisible()) await page.evaluate(() => document.getElementById("open-ocean-current-panel").click());
    if (!await box.locator("input").isVisible()) await box.locator("summary").click();
    await box.locator("input").fill("素川");
    await box.getByText("没有匹配的对象").waitFor({timeout: 5000});
    for (const action of ["undo", "redo"]) {
      assert.ok(await page.evaluate(async action => {
        const result = await window.webglGeneratorApi.history[action]();
        const expected = action === "undo" ? window.beforeOwner : window.afterOwner;
        return result.ok && JSON.stringify(window.__webglGeneratorApp.map) === expected;
      }, action), "同步归属历史不完整 " + action);
      await box.getByText(action === "undo" ? /素川 · 原属/ : "没有匹配的对象").waitFor({timeout: 5000});
    }
    const cross = await page.evaluate(async () => {
      const {map, editHistory} = window.__webglGeneratorApp;
      const {edit, history} = window.webglGeneratorApi;
      const {cells, burgs} = map.pack;
      const city = map.settlements.cities.find(c => c && !c.removed && !c.capital && !c.provincial
        && c.state && cells.state[c.packCell] && c.state !== cells.state[c.packCell] && edit.cities.inspectOwnerSync(c.id).data.allowed);
      if (!city) throw Error("缺少跨国同步场景");
      const {inspectionToken, expectedRevision, requiresConfirm} = edit.cities.inspectOwnerSync(city.id).data;
      const options = {inspectionToken, expectedRevision};
      const depth = editHistory.getStats().undo, before = JSON.stringify(map);
      const rejected = await edit.cities.syncOwner(city.id, options);
      if (!requiresConfirm || rejected.error?.code !== "confirmation_required" || editHistory.getStats().undo !== depth
        || JSON.stringify(map) !== before) throw Error("跨国同步未确认时必须无写入");
      const expected = JSON.parse(before);
      for (const key of ["state", "province"]) {
        expected.settlements.cities[city.id][key] = cells[key][city.packCell];
        if (Object.hasOwn(burgs[city.burgId], key)) expected.pack.burgs[city.burgId][key] = cells[key][city.packCell];
      }
      const result = await edit.cities.syncOwner(city.id, {...options, confirm: true});
      const after = JSON.stringify(expected);
      if (!result.data?.executed || JSON.stringify(map) !== after || editHistory.getStats().undo !== depth + 1) throw Error("跨国同步越界");
      if (!(await history.undo()).ok || JSON.stringify(map) !== before) throw Error("跨国撤销不完整");
      if (!(await history.redo()).ok || JSON.stringify(map) !== after) throw Error("跨国重做不完整");
      return city.id;
    });
    console.log("跨国同步确认与历史", cross);
  }
  await page.evaluate(() => { delete window.beforeOwner; delete window.afterOwner; });
  console.log("同步归属", initial.target, initial.code, blocked ? "面板与旧 API 均拒绝" : "只更新一对归属，完整撤销重做");
}

async function checkLocations(page) {
  const panel = page.locator('[data-panel-id="economy-panel"]');
  for (const [id, expected] of [[2, ["economy-market", 2, 3944]], [1, ["city", 20, 1987]]]) {
    const name = await page.evaluate(i => window.__webglGeneratorApp.map.pack.markets[i].name, id);
    await panel.locator(".economy-panel-controls input[type=search]").fill(name);
    const row = panel.locator('tr[data-row-key="n:' + id + '"]');
    await row.getByRole("button", {name: "定位", exact: true}).first().click();
    const actual = await page.evaluate(() => {
      const {map, selection} = window.__webglGeneratorApp;
      const {kind, id} = selection.object;
      return [kind, id, kind === "city" ? map.settlements.cities[id].packCell : map.pack.markets[id].cell];
    });
    assert.deepEqual(actual, expected);
    console.log("市场定位", id, actual);
  }
  await panel.locator(".economy-panel-controls input[type=search]").fill("");
  await panel.locator(".el-segmented").getByText("商品", {exact: true}).click();
  const row = panel.locator("tr.object-table-row").first();
  const good = Number((await row.getAttribute("data-row-key")).split(":")[1]);
  const expected = await page.evaluate(good => {
    const {pack} = window.__webglGeneratorApp.map;
    const market = pack.markets.filter(m => m?.goods?.[good]).sort((a, b) => b.goods[good].stock - a.goods[good].stock)[0];
    const burg = pack.burgs[market.centerBurgId];
    return burg ? ["city", burg.cityId] : ["economy-market", market.i];
  }, good);
  await row.getByRole("button", {name: "定位", exact: true}).first().click();
  assert.deepEqual(await page.evaluate(() => {
    const {kind, id} = window.__webglGeneratorApp.selection.object;
    return [kind, id];
  }), expected);
  console.log("商品定位", good, expected);
}

function snapshot(map = window.__webglGeneratorApp.map) {
  const {pack, settlements, regenerationLocks} = map;
  const owners = cells => ["state", "province", "burg", "market"].map(k => Array.from(cells[k] || []));
  return JSON.parse(JSON.stringify({
    seed: map.metadata.seed, regenerationLocks, grid: owners(map.grid.cells), pack: owners(pack.cells),
    states: pack.states.map(s => s && [s.i, s.name, s.capital, s.cells, s.area, s.burgs, s.urban, s.rural, s.powerScore, s.treasury, s.neighbors, s.provinces]),
    mirrorLists: map.politics.states.map(s => s?.provinces),
    provinces: pack.provinces.map(p => p && [p.i, p.name, p.burg, p.center, p.state, p.cells, p.neighbors, p.rural, p.urban]),
    cities: settlements.cities.map(c => c && [c.id, c.name, c.burgId, c.state, c.province, c.provincial, c.capital, c.market]),
    burgs: pack.burgs.map(b => b && [b.i, b.cityId, b.cell, b.name, b.state, b.province, b.provincial, b.capital, b.market]),
    markets: pack.markets.map(m => m && [m.i, m.name, m.cell, m.centerBurgId]),
    deals: pack.deals.map(d => d && [d.i, d.sellerType, d.seller, d.buyerType, d.buyer])
  }));
}

async function openPage(context) {
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on("dialog", dialog => dialog.accept());
  page.on("pageerror", error => errors.push(error.message));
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
