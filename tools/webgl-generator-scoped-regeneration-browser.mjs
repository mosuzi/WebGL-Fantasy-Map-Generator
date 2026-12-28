#!/usr/bin/env node
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {isDeepStrictEqual} from "node:util";
import {gzipSync} from "node:zlib";
import {preview} from "vite";
import {generatePlaceholderMap} from "../app/webgl-generator/src/generator/index.js";
import {createMapDocument} from "../app/webgl-generator/src/runtime/map-file-io.js";
import {encodeWebfmgV3Document} from "../app/webgl-generator/src/runtime/webfmg-v3-container.js";
import {waitForApiReady, partitionApiBrowserDiagnostics} from "./webgl-generator-api-browser-ready.mjs";

const {chromium} = createRequire(resolve(process.env.FMG_PLAYWRIGHT_ROOT || "source/Fantasy-Map-Generator", "package.json"))("playwright");
const server = await preview({configFile: false, build: {outDir: "dist/webgl-generator"},
  preview: {host: "127.0.0.1", port: 0}, logLevel: "error"});
const browser = await chromium.launch({channel: "chrome", headless: true});
try {
  console.log("Chrome", browser.version());
  const cases = ["state", "state-lock", "province", "province-lock", "provinces", "legacy-lock"];
  for (const name of process.argv[2] ? process.argv.slice(2) : cases) {
    assert(cases.includes(name), "未知场景 " + name);
    await check(name);
  }
} finally {
  await browser.close();
  await server.close();
}

async function check(name) {
  console.log("开始", name);
  const kind = name === "provinces" ? "provinces" : "cities";
  const scope = name.startsWith("province-") || name === "province" ? "province" : "state";
  const locked = name.endsWith("-lock");
  const legacy = name === "legacy-lock";
  const context = await browser.newContext({viewport: {width: 1600, height: 1000}});
  const page = await context.newPage();
  const errors = [];
  page.on("dialog", dialog => dialog.accept());
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  await page.goto(server.resolvedUrls.local[0], {waitUntil: "domcontentloaded"});
  await waitForApiReady(page, 90000);
  let file = resolve("tools/fixtures/webgl-map-v2-playable-legacy-notes.webfmg");
  const seed = legacy ? "task-420-old-binary-playable" : "scoped-regeneration-regression:" + scope;
  if (!legacy) {
    const map = generatePlaceholderMap({seed, cellsTarget: 6000, graphWidth: 1200, graphHeight: 760, heightmapTemplate: "continents"});
    file = {name: "scoped.webfmg", mimeType: "application/gzip",
      buffer: gzipSync(encodeWebfmgV3Document(createMapDocument(map, map.options)))};
  }
  await page.locator("#import-map-file").setInputFiles(file);
  await page.waitForFunction(() => window.__webglGeneratorApp.runtimeOperation.getSnapshot().last?.name === "data.importMap");
  await waitForApiReady(page, 90000);
  const config = await page.evaluate(({scope, seed, locked, kind}) => {
    const app = window.__webglGeneratorApp;
    const api = window.webglGeneratorApi;
    const map = app.map;
    if (map.metadata.seed !== seed) throw Error("导入地图不符");
    const cities = map.settlements.cities.filter(c => c && !c.removed);
    const inside = cities.filter(c => c[scope] === 1);
    const seats = inside.filter(c => c.capital || c.provincial);
    const town = inside.find(c => !c.capital && !c.provincial);
    const external = cities.find(c => c[scope] !== 1 && c.capital);
    if (!town || !seats.length || !external) throw Error("缺少行政中心、普通城镇或范围外首都");
    const ids = locked ? [...seats, town, external].map(c => c.id) : [];
    if (locked) {
      const result = api.regenerationLocks.setMany(ids.map(id => ({kind: "city", id})), true);
      if (!result.ok) throw Error(JSON.stringify(result.error));
    }
    return {kind, scope, ids};
  }, {scope, seed, locked, kind});
  await waitForApiReady(page, 90000);
  const snapshot = () => page.evaluate(readFacts, config);
  const before = await snapshot();
  await page.locator("#open-generation-panel").click();
  await page.getByRole("tab", {name: "管理", exact: true}).click();
  for (const [field, value] of [["kind", kind], ["scope", scope], [scope, "1"]]) {
    await page.locator("#regeneration-" + field).selectOption(value, {force: true});
  }
  const button = page.locator(`[data-regenerate-kind="${kind}"][data-regeneration-scope="${scope}"][data-regeneration-${scope}-id="1"]`);
  const previous = await page.evaluate(() => window.__webglGeneratorApp.runtimeOperation.getSnapshot().last?.id);
  await button.click();
  await page.waitForFunction(previous => {
    const {last} = window.__webglGeneratorApp.runtimeOperation.getSnapshot();
    return last?.id !== previous && last?.name === "generate.regenerate";
  }, previous);
  await waitForApiReady(page, 90000);
  const after = await snapshot();
  assert.equal(after.undo, before.undo + 1, await page.locator("#regeneration-status").innerText());
  assert.equal(after.salt, before.salt + 1);
  assert.ok(after.outside === before.outside, "范围外城镇或 burg 改变");
  assert.ok(after.locked === before.locked, "锁城或 burg 被改写");
  assert.ok(after.locks === before.locks, "显式锁列表改变");
  assert.ok(after.inside !== before.inside, "目标范围没有变化");
  assert.deepEqual(JSON.parse(after.issues), []);
  for (const [action, expected] of [["undo", before], ["redo", after]]) {
    const result = await page.evaluate(action => window.webglGeneratorApi.history[action](), action);
    assert.ok(result.ok, JSON.stringify(result.error));
    await waitForApiReady(page, 90000);
    const actual = await snapshot();
    for (const key of Object.keys(expected)) assert.ok(actual[key] === expected[key], action + " 未逐项还原 " + key);
  }
  if (legacy) {
    const saved = await page.evaluate(() => window.webglGeneratorApi.data.saveBrowserMap());
    assert.ok(saved.ok, JSON.stringify(saved.error));
    const reopened = await context.newPage();
    reopened.on("pageerror", error => errors.push(error.message));
    await reopened.goto(server.resolvedUrls.local[0], {waitUntil: "domcontentloaded"});
    await waitForApiReady(reopened, 90000);
    const restored = await reopened.evaluate(readFacts, config);
    assert.equal(restored.salt, after.salt);
    for (const field of ["issues", "locks", "inside", "outside", "grid", "pack"]) {
      assert.ok(isDeepStrictEqual(JSON.parse(restored[field]), JSON.parse(after[field])), "旧档保存后未恢复 " + field);
    }
    await reopened.close();
    console.log("已从同源新标签回读旧档");
  }
  const diagnostics = partitionApiBrowserDiagnostics({}, errors);
  assert.deepEqual(diagnostics.consoleErrors, []);
  console.log("通过", name, {locks: config.ids, before: before.count, after: after.count, outside: after.preserved,
    history: [before.undo, after.undo, before.undo, after.undo], gl: after.gl});
  await context.close();
}

function readFacts({kind, scope, ids}) {
  const app = window.__webglGeneratorApp;
  const {map: m} = app;
  const cities = m.settlements.cities.filter(c => c && !c.removed);
  const inside = cities.filter(c => c[scope] === 1);
  const outside = cities.filter(c => c[scope] !== 1);
  const pairs = rows => JSON.stringify(rows.map(c => [c, m.pack.burgs[c.burgId]]));
  const issues = [];
  const pack = new Array(m.pack.cells.i.length).fill(0);
  const grid = new Array(m.grid.cells.i.length).fill(-1);
  for (const c of cities) {
    const b = m.pack.burgs[c.burgId];
    if (b?.cityId !== c.id || b?.cell !== c.packCell || m.pack.cells.g[c.packCell] !== c.cell) issues.push(["身份", c.id]);
    if (pack[c.packCell] || grid[c.cell] !== -1) issues.push(["重复落点", c.id]);
    pack[c.packCell] = c.burgId;
    grid[c.cell] = c.id;
    if (c[scope] !== 1) continue;
    if (m.pack.cells.h[c.packCell] < 20) issues.push(["水域", c.id]);
    for (const rows of [m.politics, m.pack]) {
      if (!!c.capital !== (rows.states[c.state]?.capital === c.burgId) || !!c.capital !== !!b.capital) issues.push(["首都", c.id]);
      if (!!c.provincial !== (rows.provinces[c.province]?.burg === c.burgId) || !!c.provincial !== !!b.provincial) issues.push(["省会", c.id]);
    }
  }
  if (m.pack.burgs.filter(b => b?.i && !b.removed).length !== cities.length) issues.push("孤立 burg");
  if (grid.some((id, cell) => id !== m.grid.cells.burg[cell])) issues.push("Grid 索引");
  if (pack.some((id, cell) => id !== m.pack.cells.burg[cell])) issues.push("Pack 索引");
  const gl = app.renderer.canvas.getContext("webgl2").getError();
  if (gl) throw Error("WebGL " + gl);
  return {
    gl, issues: JSON.stringify(issues), count: inside.length, preserved: outside.length, undo: app.editHistory.getStats().undo,
    salt: Number(m.metadata.regeneration?.[kind] || 0), inside: pairs(inside), outside: pairs(outside),
    locked: pairs(ids.map(id => m.settlements.cities[id])), locks: JSON.stringify(m.regenerationLocks),
    grid: JSON.stringify([m.grid.cells.burg, m.grid.cells.state, m.grid.cells.province]),
    pack: JSON.stringify([m.pack.cells.burg, m.pack.cells.state, m.pack.cells.province]),
    politics: JSON.stringify([m.politics.states, m.politics.provinces, m.pack.states, m.pack.provinces]),
    routes: JSON.stringify([m.pack.routes, m.settlements.routes, m.pack.cells.routes])
  };
}
