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
  const cellsOnly = process.argv.includes("--cells");
  if (cellsOnly) await attributeActions(browser);
  for (const exercise of cellsOnly ? [] : [government, inline, population, transfer, economy]) {
    const context = await browser.newContext({viewport: {width: 1536, height: 960}});
    try {
      const open = async () => {
        const page = await context.newPage();
        page.on("pageerror", error => errors.push(error.message));
        await page.goto(server.resolvedUrls.local[0], {waitUntil: "domcontentloaded"});
        await waitForApiReady(page, 90000);
        return page;
      };
      const page = await open();
      if (exercise === population) await rejectPopulationInstall(page, "apply", 0);
      await exercise(page);
      if (exercise === population) await rejectPopulationInstall(page, "undo", 1);
      const after = await page.evaluate(facts);
      const summary = await page.evaluate(() => window.__webglGeneratorApp.map.summary);
      const archive = await saveBrowserArchive(page);
      assert.deepEqual(facts(archive), after);
      assert.deepEqual(archive.summary, summary);
      const restored = await open();
      assert.deepEqual(await restored.evaluate(facts), after);
      assert.deepEqual(await restored.evaluate(() => window.__webglGeneratorApp.map.summary), summary);
      console.log(JSON.stringify({chrome: browser.version(), edit: exercise.name, archive: true, restored: true}));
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
  const states = rows => rows.map(s => s && [s.name, s.fullName, s.governmentKey, s.formName, s.rural, s.urban,
    s.militaryPolicy?.unitRatios, s.military?.map(r => [r.i, r.cell, r.status, r.order?.kind, r.a, r.bx, r.by])]);
  const populations = rows => rows.map(r => r?.population);
  const display = section => [
    section.goods.map(g => g && [g.i, g.label, g.icon, g.color, g.visible]),
    section.markets.map(s => s && [s.i, s.name, s.color])
  ];
  return JSON.parse(JSON.stringify({
    states: states(m.politics.states), pack: states(m.pack.states), governments: m.politics.metadata.stateGovernments,
    pending: m.metadata.derivedStale, stale: [m.military, m.zones, m.markers, m.economy, m.diplomacy].map(s => s.metadata.stale),
    statuses: m.military.metadata.statuses, population: Array.from(m.pack.cells.pop),
    cities: populations(m.settlements.cities), burgs: populations(m.pack.burgs),
    packDisplay: display(m.pack), economyDisplay: display(m.economy)
  }));
}

async function check(page, undo, redo = 0) {
  await page.waitForFunction(([u, r]) => {
    const h = window.__webglGeneratorApp.editHistory.getStats();
    return h.undo === u && h.redo === r;
  }, [undo, redo]);
  await waitForApiReady(page, 90000);
  const result = await page.evaluate(facts);
  const projection = await page.evaluate(() => {
    const {map, renderer} = window.__webglGeneratorApp;
    return [renderer.gl.getError(), map.summary.politics.stateGovernments, map.summary.military.statuses, map.summary.checksum];
  });
  assert.deepEqual(result.states, result.pack);
  assert.deepEqual(projection.slice(0, 3), [0, result.governments, result.statuses]);
  const {colors} = await page.evaluate(renderedCells);
  return {result, checksum: projection[3], colors};
}

async function replay(page, count, before, after) {
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press("Control+z");
  assert.deepEqual(await check(page, count - 1, 1), before);
  await page.keyboard.press("Control+y");
  assert.deepEqual(await check(page, count), after);
}

// 在领域数据和历史已经移动后中断纹理创建，验证失败回滚也恢复原始摘要。
async function rejectPopulationInstall(page, action, depth) {
  const before = await check(page, depth);
  const snapshot = () => page.evaluate(() => window.__webglGeneratorApp.map.summary);
  const summary = await snapshot();
  const outcome = await page.evaluate(async ({action, depth}) => {
    const {renderer, editHistory} = window.__webglGeneratorApp;
    const api = window.webglGeneratorApi, gl = renderer.gl, create = gl.createTexture;
    let rejectedAt = null;
    gl.createTexture = function (...args) {
      if (rejectedAt == null && editHistory.getStats().undo !== depth) {
        rejectedAt = editHistory.getStats().undo;
        throw new Error("测试中断显示资源安装");
      }
      return create.apply(this, args);
    };
    try {
      const result = action === "undo" ? await api.history.undo()
        : await api.edit.population.applyAdjustment({scope: "state", id: 20}, {delta: 25});
      return {ok: result.ok, rejectedAt};
    } finally {
      gl.createTexture = create;
    }
  }, {action, depth});
  assert.deepEqual(outcome, {ok: false, rejectedAt: action === "undo" ? depth - 1 : depth + 1});
  assert.deepEqual(await check(page, depth), before);
  assert.deepEqual(await snapshot(), summary);
}

function button(root, name) {
  return root.getByRole("button", {name, exact: true}).first();
}

async function manage(page, key) {
  if (!await page.locator("#tab-management").isVisible()) await page.locator("#open-generation-panel").click();
  await page.locator("#tab-management").click();
  await page.locator("#open-" + key + "-panel").click();
  await button(page.locator('[data-panel-id="generation-panel"]:visible'), "关闭面板").click();
  const panel = page.locator('[data-panel-id="' + key + '-panel"]:visible');
  await panel.waitFor();
  return panel;
}

async function choose(page, dialog, name) {
  await dialog.locator(".el-select__wrapper:visible").first().click();
  await page.locator(".el-select-dropdown__item:visible").filter({hasText: name}).first().click();
}

async function government(page) {
  const view = await page.evaluate(() => window.webglGeneratorApi.layers.setViewMode("governments"));
  assert.equal(view.ok, true);
  const panel = await manage(page, "government");
  const groups = panel.locator("tr.object-table-row:visible");
  await groups.filter({hasText: "商业共和国"}).first().click();
  assert((await panel.boundingBox()).width >= 620);
  const before = await check(page, 0);
  const targets = before.result.states.flatMap((state, id) => state?.[2] === "merchant_republic" ? [id] : []);
  assert.equal(targets.length, 5);
  assert.deepEqual(before.colors.slice(40, 44), [145, 201, 210, 255]);
  await button(panel, "套用到当前分组").click();
  const changed = await check(page, 1);
  assert.equal(changed.result.governments["商业共和国"], undefined);
  assert.equal(changed.result.governments["君主制"], 7);
  assert.deepEqual(changed.colors.slice(40, 44), [217, 143, 134, 255]);
  assert.deepEqual(changed.result.states.flatMap((s, id) => s?.[2] !== before.result.states[id]?.[2] ? [id] : []), targets);
  assert.equal(await groups.filter({hasText: "商业共和国"}).count(), 0);
  await replay(page, 1, before, changed);
  await button(panel, "关闭面板").click();

  const military = await manage(page, "military");
  await military.locator("input[type=search]").first().fill("石门");
  await military.locator("tr.object-table-row:visible").filter({hasText: "朱明驿"}).first().click();
  await button(military, "批量态势").click();
  const batch = page.getByRole("dialog", {name: "批量态势", exact: true});
  await choose(page, batch, "行军中");
  await button(batch, "应用到筛选").click();
  const ordered = await check(page, 2);
  assert.equal(ordered.result.statuses.marching, 14);
  assert.deepEqual(ordered.result.states[12][7].map(r => r[2]), Array(14).fill("marching"));
  assert.deepEqual(ordered.result.states.filter((_, i) => i !== 12), changed.result.states.filter((_, i) => i !== 12));
  assert.deepEqual(ordered.result.pending, changed.result.pending);
  assert.deepEqual(ordered.result.stale, changed.result.stale);
  await replay(page, 2, changed, ordered);

  await button(military, "兵种比例").click();
  const ratio = page.getByRole("dialog", {name: "兵种比例", exact: true});
  const infantry = ratio.getByRole("spinbutton").first();
  await infantry.fill("24");
  await infantry.press("Tab");
  await button(ratio, "应用比例").click();
  const adjusted = await check(page, 3);
  assert.equal(adjusted.result.states[12][6].infantry, 0.3);
  assert.deepEqual(adjusted.result.pending, changed.result.pending);
  assert.deepEqual(adjusted.result.stale, changed.result.stale);
  await replay(page, 3, ordered, adjusted);
}

async function inline(page) {
  const panel = await manage(page, "state");
  await panel.locator("tr.object-table-row:visible").filter({hasText: "白麓"}).first().click();
  const government = panel.getByRole("combobox", {name: "编辑政体", exact: true});
  const suffix = panel.getByRole("combobox", {name: "编辑国号后缀", exact: true});
  await government.selectOption({label: "商业共和国 / 共和政体"});
  assert.equal((await check(page, 1)).result.states[20][2], "merchant_republic");
  for (const width of [1536, 390, 320]) {
    await page.setViewportSize({width, height: 880});
    for (const field of [government, suffix]) {
      await field.scrollIntoViewIfNeeded();
      const fit = await field.evaluate(select => {
        const box = select.parentElement, label = box.querySelector("span").getBoundingClientRect();
        const area = select.getBoundingClientRect();
        return label.width > 0 && label.x >= 0 && label.right <= innerWidth &&
          area.width >= label.width - 1 && box.scrollWidth <= box.clientWidth + 1 && area.height >= label.height - 1;
      });
      assert(fit, "详情选择框溢出或没有覆盖可见值，窗口宽度 " + width);
    }
  }
  await government.selectOption("monarchy");
  const king = await check(page, 2);
  assert.deepEqual(await suffix.locator("option").allTextContents(), ["王国", "帝国", "国"]);
  await suffix.selectOption("帝国");
  const emperor = await check(page, 3);
  assert.equal(emperor.result.states[20][1], "白麓帝国");
  await replay(page, 3, king, emperor);
}

async function economy(page) {
  const panel = await manage(page, "economy");
  const tab = async title => panel.locator(".el-segmented__item-label:visible").filter({hasText: new RegExp("^" + title + "$")}).first().click();
  const editor = panel.locator(".economy-display-editor");
  let snapshot = await check(page, 0);
  for (const [index, title] of ["商品", "市场"].entries()) {
    await tab(title);
    const row = panel.locator("tr.object-table-row:visible").nth(1);
    await row.click();
    const id = Number((await row.getAttribute("data-row-key")).slice(2));
    const good = index === 0;
    await editor.locator("input[type=text]").first().fill(good ? "湘米" : "云泽集");
    if (good) {
      await editor.locator("input[type=text]").nth(1).fill("米");
      await editor.locator(".el-switch").click();
    }
    await editor.locator("input[type=color]").fill(good ? "#234567" : "#71239a");
    await button(editor, "保存" + title + "展示属性").click();
    const edited = await check(page, index + 1);
    const expected = good ? [id, "湘米", "米", "#234567", false] : [id, "云泽集", "#71239a"];
    for (const section of ["packDisplay", "economyDisplay"]) {
      assert.deepEqual(edited.result[section][index].find(row => row?.[0] === id), expected);
    }
    await replay(page, index + 1, snapshot, edited);
    snapshot = edited;
  }
  await button(panel, "更新市场与贸易").click();
  const rebuilt = await check(page, 3);
  assert.deepEqual(rebuilt.result.packDisplay, snapshot.result.packDisplay);
  assert.deepEqual(rebuilt.result.economyDisplay, snapshot.result.economyDisplay);
  await replay(page, 3, snapshot, rebuilt);
}

async function transfer(page) {
  return population(page, true);
}

async function population(page, move = false) {
  const panel = await manage(page, "population");
  await panel.getByPlaceholder("筛选范围 / 名称 / 所属").fill("国家");
  await panel.locator("tr.object-table-row:visible").filter({hasText: "白麓"}).first().click();
  const action = move ? "区域人口转移" : "区域人口增减";
  await button(panel, action).click();
  const dialog = page.getByRole("dialog", {name: action, exact: true});
  if (move) await choose(page, dialog, "莒国");
  const value = dialog.getByRole("spinbutton").first();
  await value.fill("1234");
  await value.press("Tab");
  await button(dialog, move ? "查看转移影响" : "查看影响范围").click();
  assert.match(await dialog.innerText(), /×1,000 人/);
  const before = await check(page, 0);
  await button(dialog, move ? "确认转移" : "应用单次调整").click();
  await dialog.locator('[data-ui-state="success"]').waitFor();
  const message = await dialog.innerText();
  const after = await check(page, 1);
  const delta = id => [4, 5].reduce((sum, i) => sum + after.result.states[id][i] - before.result.states[id][i], 0);
  assert(Math.abs(delta(20) - (move ? -1234 : 1234)) < 0.02);
  if (move) {
    assert(Math.abs(delta(2) - 1234) < 0.02);
    assert.match(message, /人口转移已提交[\s\S]*已转移 123万 人/);
  } else {
    const changes = key => after.result[key].filter((v, i) => v !== before.result[key][i]).length;
    const counts = message.replaceAll(",", "").match(/已更新 (\d+) 个人口区域和 (\d+) 个城市/);
    assert.deepEqual(counts?.slice(1).map(Number), [changes("population"), changes("cities")]);
    assert(changes("population") > 0 && changes("cities") > 0);
  }
  await page.keyboard.press("Escape");
  await replay(page, 1, before, after);
}

// 从浮点和整数纹理直接回读。只检查 CPU 快照无法发现实际上传失败。
function renderedCells() {
  const {map: m, renderer: r} = window.__webglGeneratorApp;
  const gl = r.gl, {textures, layout, snapshot} = r.cellAttributeStore;
  if (!gl.getExtension("EXT_color_buffer_float")) throw new Error("缺少浮点纹理回读支持");
  if (r.surfaceResourceBinding.cellAttributeStore !== r.cellAttributeStore) throw new Error("地表仍引用旧纹理");
  function pixels(texture, format, type, ArrayType, {width, height} = layout) {
    const target = gl.createFramebuffer();
    const previous = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING);
    try {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, target);
      gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      if (gl.checkFramebufferStatus(gl.READ_FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("属性帧缓冲不完整");
      const values = new ArrayType(width * height * 4);
      gl.readPixels(0, 0, width, height, format, type, values);
      return values;
    } finally {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, previous);
      gl.deleteFramebuffer(target);
    }
  }
  const c = m.grid.cells;
  const cells = {};
  const fields = ["state", "province", "culture", "religion", "pop", "temp", "prec", "biome"];
  const raw = {
    identities: pixels(textures.identities, gl.RGBA_INTEGER, gl.UNSIGNED_INT, Uint32Array),
    terrain: pixels(textures.terrain, gl.RGBA_INTEGER, gl.UNSIGNED_INT, Uint32Array),
    numeric: pixels(textures.numeric, gl.RGBA, gl.FLOAT, Float32Array)
  };
  for (const [i, field] of fields.entries()) {
    const source = i < 4 ? "identities" : field === "biome" ? "terrain" : "numeric";
    const channel = field === "biome" ? 1 : i % 4;
    cells[field] = [];
    for (const cell of c.i) {
      let value = c[field]?.[cell] ?? 0;
      if ((field === "culture" || field === "religion") && value > 0) {
        const owner = m.society[field + "s"][value];
        if (!owner || owner.removed) value = 0;
      }
      const expected = i < 4 ? value + 1 : Math.fround(value);
      const index = cell * 4 + channel;
      if (raw[source][index] !== expected || snapshot[source][index] !== expected) {
        throw new Error(`${field} #${cell} 应为 ${expected}，纹理 ${raw[source][index]}，镜像 ${snapshot[source][index]}`);
      }
      cells[field].push(value);
    }
  }
  const palette = snapshot.palettes.governments;
  const colors = pixels(textures.palettes.governments, gl.RGBA, gl.UNSIGNED_BYTE, Uint8Array, {width: palette.length / 4, height: 1});
  if (!palette.every((v, i) => v === colors[i]) || gl.getError()) throw new Error("政体调色板和显存不一致");
  return {cells, colors: Array.from(colors)};
}

async function checkProvinceSurface(page) {
  const check = await page.evaluate(() => {
    const {renderer: r, mapRevision} = window.__webglGeneratorApp;
    const core = mapRevision.getCoreSnapshot(), owner = r.surfaceResourceOwner;
    const first = window.regeneratedProvinceSurface ??= {
      vertices: r.surfaceVertices, buffer: r.vertexBuffer, generation: owner.renderGeneration
    };
    return {
      source: owner.mapIdentity === core.mapIdentity && owner.sourceRevision === core.mapRevision,
      topology: owner.topologyRevision === core.topologyRevision,
      generation: owner.renderGeneration === first.generation && owner.renderGeneration === r.nextRenderGeneration,
      geometry: r.surfaceVertices === first.vertices && r.vertexBuffer === first.buffer,
      canRecolor: r.canPrepareSurfaceColorPatch("all")
    };
  });
  assert.deepEqual(check, {source: true, topology: true, generation: true, geometry: true, canRecolor: true});
}

async function checkClimateLegend(page, mode) {
  const {min, max, labels, samples, gl} = await page.evaluate(async mode => {
    const {map, renderer} = window.__webglGeneratorApp;
    const cells = map.grid.cells;
    const column = mode === "temperature" ? cells.temp : cells.prec;
    const legend = document.getElementById("map-legend");
    const bar = legend.querySelector(".legend-bar." + mode);
    const bounds = bar.getBoundingClientRect(), canvas = renderer.canvas.getBoundingClientRect();
    if (legend.hidden || !bounds.width || !bounds.height || renderer.colorMode !== mode) throw Error("气候图例不可见");
    const png = await window.webglGeneratorApi.data.exportPNG({
      download: false, includeDataUrl: true, outputWidth: Math.round(canvas.width), crop: {mode: "viewport"}
    });
    if (!png.ok) throw Error(png.error.message);
    const image = new Image();
    image.src = png.data.dataUrl;
    await image.decode();
    const out = document.createElement("canvas");
    out.width = image.width;
    out.height = image.height;
    const context = out.getContext("2d", {willReadFrequently: true});
    context.drawImage(image, 0, 0);
    const rgb = (ctx, x, y) => Array.from(ctx.getImageData(Math.floor(x), Math.floor(y), 1, 1).data).slice(0, 3);
    const samples = [0.1, 0.33, 0.5, 0.75, 0.9].map(t => ({
      t, screen: rgb(bar.getContext("2d"), bar.width * t, 0),
      png: rgb(context, (bounds.x - canvas.x + t * bounds.width) * image.width / canvas.width,
        (bounds.y - canvas.y + bounds.height / 2) * image.height / canvas.height)
    }));
    return {min: Math.min(...column), max: Math.max(...column), samples, gl: renderer.gl.getError(),
      labels: [...legend.querySelectorAll(".legend-ticks span")].map(el => el.textContent)};
  }, mode);
  assert.equal(gl, 0);
  assert.ok(max > min);
  const temperature = mode === "temperature";
  assert.deepEqual(labels, [min, (min + max) / 2, max].map(v => temperature ? v + "°C" : (v * 100).toLocaleString("zh-CN") + " mm"));
  // 按着色器的数值范围独立核对。PNG 缩放及像素中心取整可能带来两个色阶之差。
  const [start, end] = temperature ? [[0.2, 0.38, 0.72], [0.82, 0.32, 0.2]] : [[0.72, 0.62, 0.36], [0.16, 0.48, 0.68]];
  for (const {t, screen, png} of samples) {
    const value = min + t * (max - min);
    const ratio = Math.max(0, Math.min(1, temperature ? (value + 18) / 54 : value / 100));
    const expected = start.map((v, i) => Math.round(255 * (v + (end[i] - v) * ratio)));
    for (const actual of [screen, png]) assert.ok(expected.every((v, i) => Math.abs(v - actual[i]) <= 2), JSON.stringify({mode, t, actual, expected}));
  }
}

async function attributeActions(browser) {
  const actions = [
    ["states", "states", ["state", "province"]],
    ["provinces", "provinces", ["province"]],
    ["provinces", "height", ["province"]],
    ["religions", "religions", ["religion"]],
    ["rivers", "biomes", ["pop", "biome"]],
    ["culture-expansion", "cultures", ["culture", "religion"]],
    ["religion-expansion", "religions", ["religion"]],
    ["height-base", "height", ["state", "province", "pop", "biome"]],
    ["height-downstream", "height", ["religion"]],
    ["height-all", "height", ["state", "province", "religion", "pop", "biome"]],
    ["height-edited", "height", ["pop", "temp", "prec", "biome"]],
    ["height-shore", "height", ["pop", "temp", "prec", "biome"]],
    ["climate", "precipitation", ["temp", "prec", "biome", "pop"]]
  ];
  for (const [kind, mode, expected] of actions) {
    const page = await browser.newPage({viewport: {width: 1536, height: 960}});
    try {
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(server.resolvedUrls.local[0], {waitUntil: "domcontentloaded"});
      await waitForApiReady(page, 90000);
      const api = async (method, ...args) => {
        const response = await page.evaluate(async ({method, args}) => {
          const path = method.split(".");
          const key = path.pop();
          const group = path.reduce((obj, part) => obj[part], window.webglGeneratorApi);
          const {ok, error} = await group[key](...args);
          return {ok, error};
        }, {method, args});
        assert.equal(response.ok, true, JSON.stringify({kind, mode, method, error: response.error}));
        await waitForApiReady(page, 90000);
      };
      await api("layers.setViewMode", mode);
      if (kind.startsWith("height-")) {
        const change = await page.evaluate(shore => {
          const {i, h} = window.__webglGeneratorApp.map.grid.cells;
          const gridCell = i.find(id => h[id] >= 27 && h[id] < 80);
          return {gridCell, before: h[gridCell], after: shore ? 10 : h[gridCell] + 12};
        }, kind === "height-shore");
        await api("edit.height.applyChanges", [change]);
      }
      const before = await page.evaluate(renderedCells);
      if (kind === "climate") {
        await checkClimateLegend(page, mode);
        await page.evaluate(() => {
          const r = window.__webglGeneratorApp.renderer;
          if (!r.canPresentGpuResidentColorMode(r.colorMode)) throw new Error("降水视图未命中常驻地表");
          window.beforeClimate = {vertices: r.surfaceVertices, buffer: r.vertexBuffer};
        });
        await api("climate.setPrecipitation", 1.35);
        assert(await page.evaluate(() => {
          const r = window.__webglGeneratorApp.renderer;
          return r.vertexBuffer === window.beforeClimate.buffer && r.surfaceVertices === window.beforeClimate.vertices;
        }), "更新降水意外重建了整张几何");
      } else if (kind.startsWith("height-")) {
        const scope = ({"height-base": "Base", "height-downstream": "Downstream"})[kind] || "All";
        const local = kind === "height-edited" || kind === "height-shore";
        await api("edit.height.rebuild" + scope + "Derived", {confirm: true, ...(local ? {mode: "edited-height"} : {})});
      } else if (kind.includes("expansion")) {
        const culture = kind === "culture-expansion";
        const group = culture ? "cultures" : "religions";
        const id = await page.evaluate(key => window.__webglGeneratorApp.map.society[key].find(s => s?.i && !s.removed && s.type !== "Folk").i, group);
        await api("edit." + group + ".applyExpansion", id, {
          mode: "reexpand", expansionism: 9, confirm: true, ...(culture ? {includeReligions: true} : {expansion: "global"})
        });
      } else await api("generate.regenerate", kind, {confirm: true});
      const after = await page.evaluate(renderedCells);
      if (mode === "provinces") await checkProvinceSurface(page);
      const edits = Object.fromEntries(expected.map(key => [key, after.cells[key].filter((v, i) => before.cells[key][i] !== v).length]));
      for (const key of expected) assert(edits[key] > 0, kind + " 未命中 " + key);
      if (kind === "climate") {
        await checkClimateLegend(page, mode);
        await api("layers.setViewMode", "temperature");
        await checkClimateLegend(page, "temperature");
      }
      if (kind !== "climate") {
        await api("history.undo");
        assert.deepEqual(await page.evaluate(renderedCells), before);
        if (mode === "provinces") await checkProvinceSurface(page);
        await api("history.redo");
        assert.deepEqual(await page.evaluate(renderedCells), after);
        if (mode === "provinces") await checkProvinceSurface(page);
      }
      console.log(JSON.stringify({kind, mode, edits}));
    } finally {
      await page.close();
    }
  }
}
