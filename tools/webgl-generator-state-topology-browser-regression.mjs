#!/usr/bin/env node
import {saveBrowserArchive} from "./webgl-generator-browser-storage-check.mjs";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {preview} from "vite";
import {waitForApiReady} from "./webgl-generator-api-browser-ready.mjs";

const {chromium} = createRequire(resolve("source/Fantasy-Map-Generator/package.json"))("playwright");
const server = await preview({
  configFile: false, build: {outDir: resolve("dist/webgl-generator")},
  preview: {host: "127.0.0.1", port: 0}, logLevel: "error"
});
let browser;

const errors = [];
try {
  browser = await chromium.launch({channel: "chrome", headless: true});
  for (const split of [false, true]) {
    const context = await browser.newContext({viewport: {width: 1536, height: 960}});
    try {
      const page = await context.newPage();
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(server.resolvedUrls.local[0], {waitUntil: "domcontentloaded"});
      await waitForApiReady(page, 90000);
      const before = await check(page);
      const button = (root, name) => root.getByRole("button", {name, exact: true});
      const action = split ? "按完整省份拆分国家" : "合并相邻国家";
      if (!await page.locator("#tab-management").isVisible()) await page.locator("#open-generation-panel").click();
      await page.locator("#tab-management").click();
      await page.locator("#open-state-panel").click();
      await button(page.locator('[data-panel-id="generation-panel"]:visible'), "关闭面板").first().click();
      const panel = page.locator('[data-panel-id="state-panel"]:visible');
      await panel.getByPlaceholder("筛选名称 / 编号 / 首都").fill(split ? "白麓" : "石门");
      await panel.locator("tr.object-table-row:visible").filter({hasText: split ? "白麓" : "石门"}).first().click();
      await button(panel, action).click();
      const dialog = page.getByRole("dialog", {name: action, exact: true});
      const verb = split ? "拆分" : "合并";
      const confirm = button(dialog, "确认" + verb);
      assert.equal(await confirm.isEnabled(), false);
      await page.waitForFunction(() => window.__webglGeneratorApp.renderer.politicalBrushWorkerReady);
      await button(dialog, "关闭二级编辑面板").click();
      await dialog.waitFor({state: "hidden"});
      assert.deepEqual((await check(page)).facts, before.facts);
      await button(panel, action).click();
      assert.equal(await confirm.isEnabled(), false);
      if (split) {
        await dialog.locator(".state-topology-provinces label").filter({hasText: "白峰"}).locator("input").check();
        await dialog.locator(".state-topology-name input").fill("和海测试国");
      } else {
        const select = async (index, name) => {
          await dialog.locator(".el-select__wrapper:visible").nth(index).click();
          const option = page.getByRole("option", {name, exact: true}).first();
          await option.click();
          await option.waitFor({state: "hidden"});
        };
        await select(0, "凉国");
        await select(1, "石门帝国");
      }
      await button(dialog, "查看" + verb + "影响").click();
      assert.equal(await confirm.isEnabled(), true);
      const preview = (await dialog.locator(".state-topology-preview").innerText()).replace(/\s+/g, " ");
      assert.match(preview, /经济、外交、军事、区域、国家中心标记/);
      assert.ok(preview.includes(split ? "54 / 45" : "28 / 28"));
      if (!split) assert.ok(preview.includes("16 / 1"), "同一场战争不能按双方重复计数");
      assert.deepEqual((await check(page)).facts, before.facts);
      await confirm.click();
      await dialog.waitFor({state: "hidden"});
      const after = await check(page, 1, 0);
      if (split) {
        assert.equal(after.facts.name, "和海测试国");
        assert.deepEqual(after.facts.counts, [21, 208, 2, 1, 4]);
        assert.equal(after.facts.seats.length, 208);
      } else {
        assert.deepEqual(before.facts.outside, [1, 196]);
        assert.deepEqual(after.facts.outside, [1, 0]);
        assert.deepEqual(after.facts.counts, [19, 217, 0, 0, 3]);
        assert.deepEqual(after.facts.war, [true, 0, 0, 0]);
      }
      await button(panel, "关闭面板").first().click();
      await page.keyboard.press("Control+z");
      const undo = await check(page, 0, 1);
      assert.deepEqual(undo.facts, before.facts);
      assert.deepEqual(undo.lines, before.lines);
      await page.keyboard.press("Control+y");
      const redo = await check(page, 1, 0);
      assert.deepEqual(redo.facts, after.facts);
      assert.equal(redo.lines, after.lines);
      const saved = await saveBrowserArchive(page);
      assert.deepEqual(facts(saved), after.facts);
      const other = await context.newPage();
      other.on("pageerror", error => errors.push(error.message));
      await other.goto(server.resolvedUrls.local[0], {waitUntil: "domcontentloaded"});
      await waitForApiReady(other, 90000);
      const restored = await check(other);
      assert.deepEqual(restored.facts, after.facts);
      assert.equal(restored.lines, after.lines);
      console.log(JSON.stringify({chrome: browser.version(), action, counts: after.facts.counts, readback: true}));
    } finally {
      await context.close();
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}


function facts(map) {
  const m = map || window.__webglGeneratorApp.map;
  const summary = m.summary;
  const cells = c => [[...c.state], [...c.province]];
  const seats = m.settlements.cities.filter(city => city?.provincial).map(c => [c.id, c.burgId, c.province]);
  return {
    grid: cells(m.grid.cells), pack: cells(m.pack.cells), seats,
    name: m.politics.states[21]?.name, outside: [m.grid.cells.state[4219], m.grid.cells.province[4219]],
    counts: [summary.politics.stateCount, summary.politics.provinceCount, summary.military.fronts, summary.diplomacy.enemies, summary.zones.zones],
    war: [m.politics.states[12].campaigns.some(c => c.ended && c.defender === 18), m.military.campaigns.length,
      m.military.fronts.length, m.pack.zones.filter(z => z.type === "Warzone").length]
  };
}

async function check(page, undo = 0, redo = 0) {
  await page.waitForFunction(([undo, redo]) => {
    const {renderer: r, editHistory, map} = window.__webglGeneratorApp;
    const h = editHistory.getStats();
    return h.undo === undo && h.redo === redo && (!r.politicalBrushRequest || r.politicalBrushAppliedRequest === r.politicalBrushRequest)
      && r.labelItems.filter(l => l.targetKind === "state" && l.node.isConnected).length === map.summary.politics.stateCount;
  }, [undo, redo]);
  const integrity = await page.evaluate(async () => {
    const {map: m, renderer: r} = window.__webglGeneratorApp;
    const ids = r.cellAttributeStore.snapshot.identities;
    const bad = [];
    for (const cell of m.grid.cells.i) {
      if (ids[cell * 4] !== m.grid.cells.state[cell] + 1 || ids[cell * 4 + 1] !== m.grid.cells.province[cell] + 1) bad.push(cell);
    }
    const dangling = [...m.grid.cells.province, ...m.pack.cells.province].filter(id => m.politics.provinces[id]?.removed);
    const inconsistent = m.settlements.cities.filter(c => {
      if (!c?.burgId) return false;
      const b = m.pack.burgs[c.burgId];
      return b.state !== c.state || b.province !== c.province || Boolean(b.provincial) !== Boolean(c.provincial)
        || Boolean(c.provincial) !== (m.politics.provinces[c.province]?.burg === b.i);
    }).map(c => c.id);
    const zoneLabels = r.labelItems.filter(l => l.targetKind === "zone" && l.node.isConnected).map(l => l.targetId);
    const states = m.politics.states.filter(s => s?.i && !s.removed);
    const provinces = m.politics.provinces.filter(s => s?.i && !s.removed);
    const lines = new Uint8Array(await crypto.subtle.digest("SHA-256", r.lineVertices)).join(",");
    return {
      bad, dangling, inconsistent, zoneLabels, zones: m.pack.zones.map(z => z.i), lines, gl: r.gl.getError(),
      counts: [states.length, provinces.length, m.military.fronts.length, m.diplomacy.metadata.enemies, m.zones.zones.length],
      governments: Object.values(m.summary.politics.stateGovernments).reduce((sum, count) => sum + count, 0)
    };
  });
  assert.deepEqual(integrity.bad, []);
  assert.deepEqual(integrity.dangling, []);
  assert.deepEqual(integrity.inconsistent, []);
  assert.deepEqual(integrity.zoneLabels, integrity.zones);
  assert.equal(integrity.gl, 0);
  const result = await page.evaluate(facts);
  assert.deepEqual(integrity.counts, result.counts);
  assert.equal(integrity.governments, result.counts[0]);
  return {facts: result, lines: integrity.lines};
}
