#!/usr/bin/env node
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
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
const errors = [], counts = {}, timings = [];
try {
  browser = await chromium.launch({channel: "chrome", headless: true});
  const page = await browser.newPage({viewport: {width: 1536, height: 960}, acceptDownloads: true});
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => {
    window.exportTasks = [];
    new PerformanceObserver(list => {
      for (const t of list.getEntries()) window.exportTasks.push([t.startTime, t.duration]);
    }).observe({type: "longtask"});
  });
  await page.goto(server.resolvedUrls.local[0], {waitUntil: "domcontentloaded"});
  await waitForApiReady(page, 90000);
  const snapshot = () => page.evaluate(() => {
    const {map, editHistory, renderer} = window.__webglGeneratorApp;
    const states = map.politics.states.filter(s => s?.i && !s.removed);
    return {
      seed: map.metadata.seed,
      government: states.map(s => s.i),
      military: states.flatMap(s => (s.military || []).map(r => r.id ?? `${s.i}:${r.i}`)),
      goods: map.pack.goods.filter(g => g?.i).map(g => g.i),
      markets: map.pack.markets.filter(m => m?.i).map(m => m.i),
      deals: map.pack.deals.filter(d => Number.isInteger(d?.i)).map(d => d.i),
      history: editHistory.getStats(), gl: renderer.gl.getError()
    };
  });
  const initial = await snapshot();
  assert.ok(initial.deals.length > 10000, "测试地图必须命中长交易表");
  assert.equal(initial.gl, 0);
  let exportDeals, initialRows;
  for (const panel of ["government", "military", "diplomacy", "economy"]) {
    if (!await page.locator("#tab-management").isVisible()) await page.locator("#open-generation-panel").click();
    await page.locator("#tab-management").click();
    await page.locator("#open-" + panel + "-panel").click();
    const box = page.locator(`[data-panel-id="${panel}-panel"]:visible`);
    const tabs = panel === "economy" ? [["goods", "商品"], ["markets", "市场"], ["deals", "交易"]] : [[panel]];
    for (const [key, label] of tabs) {
      if (label) await box.locator(".el-segmented__item-label:visible").filter({hasText: new RegExp("^" + label + "$")}).click();
      if (key === "government") await box.locator("tr.object-table-row:visible").first().click();
      const rows = box.locator("tr.object-table-row[tabindex]:visible");
      await rows.first().click();
      await rows.nth(1).click({modifiers: ["Control"]});
      const selected = await rows.evaluateAll(nodes => nodes.filter(e => e.getAttribute("aria-selected") === "true")
        .map(e => e.dataset.rowKey.slice(2)));
      assert.equal(selected.length, 2, key);
      const save = async (extension, selectedOnly) => {
        await box.getByRole("button", {name: "导出", exact: true}).click();
        const prefix = selectedOnly ? "选中" + (key === "government" ? "国家" : "") : "";
        const title = "导出" + prefix + " " + extension + (selectedOnly ? " 2" : "");
        const item = page.getByRole("menuitem", {name: title, exact: true});
        await item.waitFor();
        const start = await page.evaluate(() => performance.now());
        const [file] = await Promise.all([page.waitForEvent("download"), item.click()]);
        assert.ok(file.suggestedFilename().endsWith("." + extension.toLowerCase()), title);
        const text = (await readFile(await file.path(), "utf8")).replace(/^\uFEFF/, "");
        await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
        const ms = await page.evaluate(start => Math.max(0, ...window.exportTasks.filter(t => t[0] >= start).map(t => t[1])), start);
        assert.ok(ms <= 200, `${key} ${title} 主线程连续阻塞 ${ms}ms`);
        if (key === "deals") timings.push([title, ms]);
        return text;
      };
      const readRows = data => data.rows ?? data.regiments ?? data.subjectRelations ?? data.states;
      const ids = rows => rows.map(row => String(row.objectId ?? row.id));
      const checkPair = async (only = false) => {
        const data = JSON.parse(await save("JSON", only));
        const lines = (await save("CSV", only)).trimEnd().split(/\r?\n/);
        const records = readRows(data);
        assert.equal(data.seed, initial.seed);
        assert.equal(data.exportMode.startsWith("selected-"), only);
        assert.ok(records.length);
        const header = {military: "对象ID,", diplomacy: "主体,对象ID,", government: "国家ID,"}[key];
        if (header) {
          const i = lines.findIndex(line => line.startsWith(header));
          assert.notEqual(i, -1, key);
          const section = lines.slice(i + 1);
          const end = section.indexOf("");
          if (end !== -1) section.length = end;
          assert.deepEqual(section.map(row => row.split(",")[key === "diplomacy" ? 1 : 0]), ids(records));
        } else {
          assert.equal(data.count, records.length);
          assert.equal(lines.length, data.count + 1);
          for (let i = 0; i < records.length; i++) {
            assert.equal(lines[i + 1], Object.values(records[i]).map(csvValue).join(","), key + " 行 " + i);
          }
        }
        return data;
      };
      const full = await checkPair();
      const allRows = readRows(full);
      const expected = key === "diplomacy" ? initial.government.filter(id => id !== full.subject.id) : initial[key];
      assert.deepEqual(ids(allRows).sort(), expected.map(String).sort(), key);
      const subset = readRows(await checkPair(true));
      assert.deepEqual(ids(subset), selected);
      assert.deepEqual(subset, allRows.filter(r => selected.includes(String(r.objectId ?? r.id))));
      counts[key] = allRows.length;
      if (key === "deals") {
        const term = allRows[0].goodName.split(" ").at(-1);
        const matches = allRows.filter(r => r.goodName.includes(term));
        assert.ok(matches.length > 0 && matches.length < allRows.length);
        await box.getByPlaceholder("筛选商品 / 市场 / 城镇 / 国家 / 来源").fill(term);
        await rows.first().filter({hasText: term}).waitFor();
        const filtered = await checkPair();
        assert.equal(filtered.filter, term);
        assert.deepEqual(filtered.rows, matches);
        counts.filtered = matches.length;
        await box.getByRole("button", {name: "清空全部筛选"}).click();
        await page.waitForFunction(() => !document.querySelector(".economy-panel-controls input[placeholder]")?.value);
        assert.deepEqual((await checkPair()).rows, allRows);
        exportDeals = checkPair;
        initialRows = allRows;
      }
    }
    await box.getByRole("button", {name: "关闭面板"}).first().click();
    await box.waitFor({state: "hidden"});
  }
  assert.deepEqual(await snapshot(), initial);
  // 在同一张地图上更新贸易后再次下载，不能沿用首次导出或可见页的行。
  await page.locator("#open-economy-panel").click();
  const economy = page.locator('[data-panel-id="economy-panel"]:visible');
  const tabs = economy.locator(".el-segmented__item-label:visible");
  await tabs.filter({hasText: /^市场$/}).click();
  await economy.getByRole("button", {name: "更新市场与贸易"}).click();
  await page.waitForFunction(depth => window.__webglGeneratorApp.editHistory.getStats().undo === depth, initial.history.undo + 1);
  await waitForApiReady(page, 90000);
  await tabs.filter({hasText: /^交易$/}).click();
  const rebuilt = (await exportDeals()).rows;
  const actual = await page.evaluate(() => window.__webglGeneratorApp.map.pack.deals
    .filter(d => Number.isInteger(d?.i)).map(d => [d.i, d.units, d.price, d.tax]));
  const round = value => Math.round((Number(value) || 0) * 10000) / 10000;
  const expected = new Map(actual.map(([id, ...numbers]) => [id, numbers.map(round)]));
  assert.deepEqual(rebuilt.map(row => row.id).sort((a, b) => a - b), actual.map(([id]) => id).sort((a, b) => a - b));
  for (const row of rebuilt) assert.deepEqual([row.units, row.price, row.tax], expected.get(row.id), "交易 #" + row.id);
  assert.notDeepEqual(rebuilt, initialRows);
  counts.rebuilt = rebuilt.length;
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({chrome: browser.version(), counts, timings}));
} finally {
  await browser?.close();
  await server.close();
}

function csvValue(value) {
  const text = String(value ?? "");
  return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
}
