import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {join, resolve} from "node:path";
import {preview} from "vite";
import {waitForApiReady} from "./webgl-generator-api-browser-ready.mjs";
import {saveBrowserArchive} from "./webgl-generator-browser-storage-check.mjs";

const root = resolve(import.meta.dirname, "..");
const {chromium} = createRequire(join(root, "source/Fantasy-Map-Generator/package.json"))("playwright");
const server = await preview({configFile: join(root, "vite.config.mjs"), preview: {host: "127.0.0.1", port: 5749, strictPort: true}, logLevel: "error"});
const browser = await chromium.launch({channel: "chrome", headless: true});
try {
  const context = await browser.newContext({viewport: {width: 1440, height: 900}});
  const errors = [];
  context.on("weberror", event => errors.push(event.error().message));
  const page = await context.newPage();
  page.on("dialog", async dialog => {errors.push(dialog.message()); await dialog.dismiss();});
  await page.goto("http://127.0.0.1:5749");
  await waitForApiReady(page, 90000);
  await importArchive(page);
  await page.locator("#open-generation-panel").click();
  await page.getByRole("tab", {name: "管理", exact: true}).click();
  await page.locator("#open-state-panel").click();
  const panel = page.locator('[data-panel-id="state-panel"]:visible');
  const rows = panel.locator("tr[data-row-key]").filter({has: page.locator(".object-table-lock-action")});
  const target = rows.first();
  const stateId = Number((await target.getAttribute("data-row-key")).slice(2));
  const namedCell = row => row.locator('td[data-column-key="name"]');
  const button = panel.locator('[data-action-id="StatePanel:delete-selected"]');
  await namedCell(target).click();
  await namedCell(rows.nth(1)).click({modifiers: ["Control"]});
  assert.ok(await button.isDisabled());
  await namedCell(target).click();
  assert.ok((await button.getAttribute("title")).includes((await namedCell(target).innerText()).trim()));
  const snapshot = () => page.evaluate(id => {
    const app = window.__webglGeneratorApp, map = app.map;
    const active = states => states.filter(s => s?.i && !s.removed).map(s => s.i);
    return {
      states: active(map.politics.states), packStates: active(map.pack.states),
      cells: map.grid.cells.state.reduce((n, owner) => n + (owner === id), 0),
      packCells: map.pack.cells.state.reduce((n, owner) => n + (owner === id), 0),
      cities: map.settlements.cities.filter(c => c && !c.removed && c.state === id).map(c => c.id),
      label: app.renderer.labelItems.some(item => item.targetKind === "state" && Number(item.targetId) === id),
      mode: app.canvasToolModes.getActive()?.id ?? null
    };
  }, stateId);
  const history = () => page.evaluate(() => window.__webglGeneratorApp.editHistory.getStats().undo);
  const rememberBorders = () => page.evaluate(() => {
    const {grid, pack} = window.__webglGeneratorApp.map;
    window.originalCountryBorders = [grid.cells, pack.cells].map(cells => ({
      state: cells.state.slice(), province: cells.province.slice()
    }));
  });
  const verifyBorders = async deleted => {
    const intact = await page.evaluate(({deleted, stateId}) => {
      const {grid, pack} = window.__webglGeneratorApp.map;
      return [grid.cells, pack.cells].every((cells, index) => {
        const original = window.originalCountryBorders[index];
        return cells.state.length === original.state.length && cells.state.every((owner, cell) => {
          const cleared = deleted && original.state[cell] === stateId;
          return owner === (cleared ? 0 : original.state[cell]) && cells.province[cell] === (cleared ? 0 : original.province[cell]);
        });
      });
    }, {deleted, stateId});
    assert.ok(intact, "两层地块的国家及省份归属须逐格一致");
  };
  const before = await snapshot(), undo = await history();
  const original = await readOwnership(page);
  assert.ok(before.states.includes(stateId) && before.cells > 0 && before.packCells > 0);
  await rememberBorders();
  await button.click();
  const after = await snapshot();
  assert.deepEqual(after, {...before, states: before.states.filter(id => id !== stateId), packStates: before.packStates.filter(id => id !== stateId),
    cells: 0, packCells: 0, cities: [], label: false, mode: null});
  assert.equal(await panel.locator(`tr[data-row-key="n:${stateId}"]`).count(), 0);
  assert.equal(await history(), undo + 1);
  await verifyBorders(true);
  const removed = await readOwnership(page);
  verifyCounts(removed);
  checkDeletedRoles(original, removed, before.cities);
  await panel.getByRole("button", {name: "撤销", exact: true}).click();
  assert.deepEqual(await snapshot(), before);
  assert.deepEqual(await readOwnership(page), original);
  await verifyBorders(false);
  await panel.getByRole("button", {name: "重做", exact: true}).click();
  assert.deepEqual(await snapshot(), after);
  assert.deepEqual(await readOwnership(page), removed);
  await verifyBorders(true);
  const file = await page.evaluate(async () => {
    const result = await window.webglGeneratorApi.data.exportCompressedAll({download: false, includeBase64: true});
    if (!result.ok) throw new Error(result.error.message);
    window.previousDeleteMap = window.__webglGeneratorApp.map;
    return result.data.base64;
  });
  await page.locator("#import-map-file").setInputFiles({name: "国家删除.webfmg", mimeType: "application/octet-stream", buffer: Buffer.from(file, "base64")});
  await page.waitForFunction(() => window.previousDeleteMap !== window.__webglGeneratorApp.map, null, {timeout: 120000});
  await waitForApiReady(page, 90000);
  assert.deepEqual(await snapshot(), after);
  await verifyBorders(true);
  assert.deepEqual(await readOwnership(page), removed);
  await verifyCreation(page);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({stateId, states: before.states.length, cells: before.cells, cities: before.cities.length, historyDelta: 1}));
} finally {
  await browser.close();
  await new Promise(done => server.httpServer.close(done));
}

async function importArchive(page) {
  if (process.env.FMG_REAL_ARCHIVE) {
    await page.evaluate(() => {window.previousDeleteMap = window.__webglGeneratorApp.map;});
    await page.locator("#import-map-file").setInputFiles(process.env.FMG_REAL_ARCHIVE);
    await page.waitForFunction(() => window.previousDeleteMap !== window.__webglGeneratorApp.map, null, {timeout: 120000});
    await waitForApiReady(page, 120000);
  }
}

async function readOwnership(page) {
  return page.evaluate(() => {
    const {map, renderer} = window.__webglGeneratorApp;
    const {politics, settlements, pack, summary} = map;
    const active = table => table.filter(row => row?.i && !row.removed).length;
    const cities = settlements.cities.filter(c => c && !c.removed);
    const roles = cities.map(c => {
      const b = pack.burgs[c.burgId];
      return [c.id, c.state, c.province, !!c.capital, !!c.provincial, b.state, b.province, !!b.capital, !!b.provincial];
    });
    const roads = [settlements.routes, pack.routes].map(routes => routes.filter(r => r && !r.removed)
      .map(r => [r.from, r.to, r.fromProvincial, r.toProvincial, r.administrativePriority]));
    return {
      roles, roads, gl: renderer.gl.getError(),
      counts: [active(politics.states), active(politics.provinces), cities.length],
      metadata: [politics.metadata.states, politics.metadata.provinces, settlements.metadata.cities],
      summary: [summary.politics.stateCount, summary.politics.provinceCount, summary.settlements.cityCount],
      checksum: summary.checksum, stored: map.metadata.checksum
    };
  });
}

function verifyCounts(data) {
  assert.deepEqual(data.metadata, data.counts);
  assert.deepEqual(data.summary, data.counts);
  assert.equal(data.checksum, data.stored);
  assert.equal(data.gl, 0);
}

function checkDeletedRoles(before, after, affected) {
  const lost = new Set(affected);
  const expected = before.roles.map(row => lost.has(row[0]) ? [row[0], 0, 0, false, false, 0, 0, false, false] : row);
  assert.deepEqual(after.roles, expected);
  const cities = new Map(expected.map(row => [row[0], row]));
  const changed = new Set(before.roles.filter(([id, , , national, seat]) => lost.has(id) && (national || seat)).map(row => row[0]));
  for (const [i, routes] of before.roads.entries()) {
    assert.deepEqual(after.roads[i], routes.map(row => {
      const [from, to] = row;
      if (!changed.has(from) && !changed.has(to)) return row;
      const a = cities.get(from), b = cities.get(to);
      const role = a?.[3] || b?.[3] ? "national" : a?.[4] || b?.[4] ? "provincial" : "ordinary";
      return [from, to, changed.has(from) ? false : row[2], changed.has(to) ? false : row[3], role];
    }));
  }
}

async function verifyCreation(page) {
  await page.setViewportSize({width: 1536, height: 960});
  await page.goto("http://127.0.0.1:5749");
  await waitForApiReady(page, 90000);
  await importArchive(page);
  await page.locator("#open-generation-panel").click();
  await page.getByRole("tab", {name: "管理", exact: true}).click();
  await page.locator("#open-state-panel").click();
  await page.locator('[data-panel-id="generation-panel"] .floating-panel-close').click();
  await page.getByRole("button", {name: /^新增国家/}).click();
  await page.waitForFunction(() => window.__webglGeneratorApp.stateEdit.addMode);
  const target = await page.evaluate(() => {
    const {map, renderer} = window.__webglGeneratorApp;
    const {grid, pack} = map;
    const rect = renderer.canvas.getBoundingClientRect();
    const pinned = map.metadata.seed === "stage-2-1" && grid.cells.i.length === 100000 && pack.cells.g[566] === 1770;
    for (const id of pinned ? [1770] : grid.cells.i) {
      const ref = grid.cells.pack[id];
      if (grid.cells.h[id] < 20 || pack.cells.g[ref] !== id || pack.cells.h[ref] < 20 || pack.cells.burg[ref]) continue;
      const point = renderer.worldToScreen(...grid.points[grid.cells.p[id]], rect);
      const x = point.x + rect.left, y = point.y + rect.top;
      if (document.elementFromPoint(x, y) !== renderer.canvas || renderer.pickCellClientPoint(x, y)?.gridCell !== id) continue;
      if (pack.cells.g.indexOf(id) !== pack.cells.g.lastIndexOf(id)) continue;
      return {x, y, id, ref, pinned};
    }
  });
  assert.ok(target, "没有可点击的单一陆地锚点");
  if (target.pinned) assert.equal(target.ref, 566);
  const before = await readOwnership(page);
  const history = async (undo, redo) => page.waitForFunction(([a, b]) => {
    const stats = window.__webglGeneratorApp.editHistory.getStats();
    return stats.undo === a && stats.redo === b;
  }, [undo, redo]);
  await page.mouse.click(target.x, target.y);
  await history(1, 0);
  const after = await readOwnership(page);
  verifyCounts(after);
  await page.keyboard.press("Control+z");
  await history(0, 1);
  assert.deepEqual(await readOwnership(page), before);
  await page.keyboard.press("Control+y");
  await history(1, 0);
  assert.deepEqual(await readOwnership(page), after);
  const saved = await saveBrowserArchive(page);
  const state = saved.politics.states.at(-1);
  const burg = saved.pack.burgs[state.capital], city = saved.settlements.cities[burg.cityId];
  assert.deepEqual([state.gridCenter, state.center, city.cell, city.packCell, burg.cell],
    [target.id, target.ref, target.id, target.ref, target.ref]);
  assert.ok(city.provincial && burg.provincial && city.capital && burg.capital);
  assert.equal(saved.politics.provinces[city.province].burg, burg.i);
  assert.equal(saved.summary.checksum, after.checksum);
  const reopened = await page.context().newPage();
  await reopened.goto(page.url());
  await waitForApiReady(reopened, 120000);
  assert.deepEqual(await readOwnership(reopened), after);
  console.log(JSON.stringify({created: state.i, grid: target.id, pack: target.ref, counts: after.counts, restored: true}));
}
