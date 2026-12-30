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
const {PNG} = createRequire(resolve("source/Fantasy-Map-Generator/package.json"))("pngjs");
const errors = [];
try {
  browser = await chromium.launch({channel: "chrome", headless: true});
  const page = await browser.newPage({viewport: {width: 1536, height: 960}, acceptDownloads: true});
  page.on("pageerror", error => errors.push(error.message));
  const panel = page.locator(".heightmap-import-workbench:visible");
  const io = panel.locator(".heightmap-workbench-io-actions");
  const button = (name, parent = panel) => parent.getByRole("button", {name, exact: true});
  const apply = button("应用到地图");
  const open = async (width = 1440) => {
    await page.goto(server.resolvedUrls.local[0], {waitUntil: "domcontentloaded"});
    await waitForApiReady(page, 90000);
    if (!await page.locator("#tab-management").isVisible()) await page.locator("#open-generation-panel").click();
    if (width !== 1440) {
      await page.locator("#tab-generation").click();
      await page.locator("#width-input").fill(String(width));
    }
    await page.locator("#tab-management").click();
    await page.locator("#open-height-panel").click();
    await button("关闭面板", page.locator('[data-panel-id="generation-panel"]:visible')).first().click();
    await page.locator(".heightmap-workbench-open").click();
    await panel.waitFor();
  };
  const choose = async (file, profile = false) => {
    await button("导入", io).click();
    const [picker] = await Promise.all([
      page.waitForEvent("filechooser"),
      page.getByRole("menuitem", {name: profile ? "导入配置" : "选择图片", exact: true}).first().click()
    ]);
    await picker.setFiles(file);
    await panel.locator(".heightmap-preview-status").filter({hasText: profile ? "已导入配置" : "预览已更新"}).waitFor();
  };
  const select = async (index, name) => {
    await panel.locator(".el-select__wrapper").nth(index).click();
    await page.getByRole("option", {name, exact: true}).first().click();
  };
  const download = async () => {
    await button("导出", io).click();
    const [result] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("menuitem", {name: "导出配置", exact: true}).click()
    ]);
    return JSON.parse(await readFile(await result.path(), "utf8"));
  };
  const importProfile = profile => choose({
    name: "sample.heightmap-import-profile.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(profile))
  }, true);
  const commit = async () => {
    const last = await page.evaluate(() => window.__webglGeneratorApp.runtimeOperation.getSnapshot().last?.id);
    await apply.click();
    await page.waitForFunction(id => {
      const op = window.__webglGeneratorApp.runtimeOperation.getSnapshot().last;
      return op?.id !== id && op?.name === "data.importHeightmap";
    }, last, {timeout: 90000});
    await waitForApiReady(page, 90000);
    const data = await page.evaluate(() => {
      const {map, renderer, runtimeOperation, editHistory} = window.__webglGeneratorApp;
      const {undo, redo} = editHistory.getStats();
      return {
        op: runtimeOperation.getSnapshot().last.status, source: map.heightmap.source,
        grid: [...map.grid.cells.h], pack: [...map.pack.cells.h], stats: [undo, redo, renderer.gl.getError()]
      };
    });
    assert.equal(data.op, "success");
    assert.deepEqual(data.stats, [0, 0, 0]);
    return data;
  };

  await open();
  const [exported] = await Promise.all([
    page.waitForEvent("download"),
    page.evaluate(() => window.webglGeneratorApi.data.exportHeightmapPNG({download: true, pixelScale: 1}))
  ]);
  const original = {name: "terrain.png", mimeType: "image/png", buffer: await readFile(await exported.path())};
  await choose(original);
  const automatic = await download();
  assert.equal(automatic.version, 2);
  assert.ok(automatic.assignments.length > 1 && automatic.assignments.every(entry => !entry.manual));
  const plain = await commit();
  assert.equal(plain.source.kind, "image-grayscale");
  await open();
  await importProfile(automatic);
  await choose(original);
  const roundtrip = await download();
  assert.deepEqual(roundtrip.assignments, automatic.assignments);
  const replay = await commit();
  assert.deepEqual(replay, plain);

  await open();
  const first = {...automatic.assignments[0], manual: false, height: 0};
  await importProfile({...automatic, version: 1, assignments: [first]});
  await choose(original);
  const legacy = await download();
  assert.equal(legacy.assignments.length, 1);
  assert.equal(legacy.assignments[0].manual, true);
  assert.equal(legacy.assignments[0].height, 0);
  await panel.locator(".heightmap-palette-swatch").filter({hasText: first.color}).first().click();
  await button("从配置移除").click();
  assert.deepEqual((await download()).assignments, []);
  const extras = panel.locator(".heightmap-profile-extra-entry");
  await extras.first().scrollIntoViewIfNeeded();
  const blocked = await extras.evaluateAll(items => items.flatMap(item => [...item.querySelectorAll("button")]).filter(button => {
    const {x, y, width, height} = button.getBoundingClientRect();
    return !button.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  }).map(button => button.innerText));
  assert.deepEqual(blocked, []);
  await button("加入", extras.first()).click();
  assert.equal((await download()).assignments.length, 1);

  // 只有首行包含这 31 个颜色。按缩略图统计会漏掉第 33 色及其 46 个像素。
  await open();
  const png = new PNG({width: 1440, height: 960});
  for (let y = 0; y < png.height; y++) {
    for (let x = 0; x < png.width; x++) {
      const offset = (y * png.width + x) * 4;
      const gray = x >= 320 && x < 1180 && y > 137 && y < 830 ? 160 : 0;
      png.data[offset] = y === 0 ? (1 + x % 31) * 8 : gray;
      png.data[offset + 1] = y === 0 ? 72 : gray;
      png.data[offset + 2] = y === 0 ? 245 : gray;
      png.data[offset + 3] = 255;
    }
  }
  const strip = {name: "strip.png", mimeType: "image/png", buffer: PNG.sync.write(png)};
  await choose(strip);
  await select(2, "亮度");
  await panel.locator(".el-switch").first().click();
  await select(3, "标记待处理");
  assert.equal(await apply.isEnabled(), false);
  assert.match(await panel.locator(".heightmap-pending-warning").innerText(), /46 个像素、1 种颜色/);
  const pending = await download();
  assert.equal(pending.assignments.length, 32);
  assert.deepEqual(pending.assignments.slice(0, 2).map(a => [a.color, a.height]), [["#000000", 100], ["#a0a0a0", 0]]);
  const failure = await page.evaluate(async ({file, settings}) => {
    const app = window.__webglGeneratorApp;
    const {map} = app, history = app.editHistory.getStats();
    const bytes = Uint8Array.from(atob(file), c => c.charCodeAt(0));
    const result = await window.webglGeneratorApi.data.importHeightmap({
      file: new File([bytes], "strip.png", {type: "image/png"}), settings
    }, {confirm: true});
    return {ok: result.ok, message: result.error?.message, same: map === app.map, history, after: app.editHistory.getStats()};
  }, {file: strip.buffer.toString("base64"), settings: {...pending.settings, kind: "image-palette", assignments: pending.assignments}});
  assert.equal(failure.ok, false);
  assert.match(failure.message, /46 个像素/);
  assert.equal(failure.same, true);
  assert.deepEqual(failure.history, failure.after);
  await waitForApiReady(page, 90000);
  await button("扩大色板").click();
  const resolved = await download();
  assert.equal(resolved.assignments.length, 33);
  assert.equal(await apply.isEnabled(), true);
  const palette = await commit();
  assert.equal(palette.source.unassignedPixels, 0);
  assert.deepEqual(palette.source.assignments, resolved.assignments);
  assert.equal(palette.grid.filter(h => h < 20).length, 4321);

  await open(2400);
  await choose(strip);
  await select(0, "保持比例裁剪");
  await panel.locator(".heightmap-palette-swatch").first().waitFor();
  assert.match((await panel.innerText()).replace(/\s+/g, " "), /目标图幅 2400 x 960/);
  const cropped = await download();
  assert.equal(cropped.settings.fitMode, "crop");
  assert.equal(cropped.assignments.reduce((n, e) => n + e.pixels, 0), 2400 * 960);
  await button("全选").click();
  const batch = panel.locator('[aria-label="批量色块高度赋值"]');
  await button("丘陵", batch).click();
  assert.ok((await download()).assignments.every(e => e.manual && e.height === 45));
  await button("恢复自动", batch).click();
  assert.deepEqual((await download()).assignments, cropped.assignments);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({chrome: browser.version(), grid: plain.grid.length, pack: plain.pack.length, pending: 46, resolved: resolved.assignments.length}));
} finally {
  await browser?.close();
  await server.close();
}
