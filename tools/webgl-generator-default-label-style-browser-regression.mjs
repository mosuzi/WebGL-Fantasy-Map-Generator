#!/usr/bin/env node
import assert from "node:assert/strict";
import {createReadStream, existsSync, statSync} from "node:fs";
import {createServer} from "node:http";
import {createRequire} from "node:module";
import {dirname, extname, join, normalize, resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {waitForApiReady} from "./webgl-generator-api-browser-ready.mjs";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sourceDir = join(rootDir, "source", "Fantasy-Map-Generator");
const distDir = join(rootDir, "dist", "webgl-generator");
const screenshotPath = join(rootDir, "docs", "generated", "screenshots", "default-label-style-modern-history-stage-2-1.png");
const host = "127.0.0.1";
const port = 5471;
assert.ok(existsSync(distDir), `构建产物不存在：${distDir}`);

const playwright = createRequire(join(sourceDir, "package.json"))("playwright");
const server = await startStaticServer();
let browser;

try {
  browser = await playwright.chromium.launch({headless: true, channel: "chrome"});
  const page = await browser.newPage({viewport: {width: 1440, height: 900}});
  page.setDefaultTimeout(30000);
  const consoleErrors = [];
  const performanceConsoleErrors = [];
  const pageErrors = [];
  page.on("console", message => {
    if (message.type() !== "error") return;
    const text = message.text();
    if (/\[FMG health\] (?:main-thread-long-task|render-frame-gap)/.test(text)) performanceConsoleErrors.push(text);
    else consoleErrors.push(text);
  });
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.goto(`http://${host}:${port}?healthClear=1`, {waitUntil: "domcontentloaded"});
  await waitForApiReady(page, 30000);

  await page.evaluate(async () => {
    const generated = await window.webglGeneratorApi.generate.newMap({confirm: true, seed: "stage-2-1", cellsTarget: 10000});
    if (!generated?.ok) throw new Error(generated?.error?.message || "默认地图生成失败");
    const provinces = await window.webglGeneratorApi.layers.setVisible("provinceLabels", true);
    if (!provinces?.ok) throw new Error(provinces?.error?.message || "省份标签图层开启失败");
    const map = window.__webglGeneratorApp.map;
    const custom = await window.webglGeneratorApi.edit.labels.addCustom({
      text: "海内舆记",
      x: map.metadata.graphWidth * 0.52,
      y: map.metadata.graphHeight * 0.48
    });
    if (!custom?.ok) throw new Error(custom?.error?.message || "手工标签创建失败");
    await window.webglGeneratorApi.selection.clear();
  });
  await page.waitForFunction(() => ["state", "province", "capital", "city", "custom"].every(type => document.querySelector(`[data-label-style-type="${type}"]`)));
  await page.waitForTimeout(500);

  const evidence = await page.evaluate(() => {
    const read = type => {
      const node = document.querySelector(`[data-label-style-type="${type}"]`);
      const style = getComputedStyle(node);
      const contentStyle = getComputedStyle(node.querySelector(".map-label-content") || node);
      return {
        text: node.textContent,
        fontFamily: style.fontFamily,
        fontSize: Number.parseFloat(style.fontSize),
        fontWeight: Number(style.fontWeight),
        letterSpacing: Number.parseFloat(style.letterSpacing) || 0,
        color: style.color,
        opacity: Number(style.opacity),
        strokeWidth: Number.parseFloat(style.webkitTextStrokeWidth),
        textShadow: style.textShadow,
        textRendering: style.textRendering,
        webkitFontSmoothing: style.getPropertyValue("-webkit-font-smoothing"),
        willChange: style.willChange,
        transform: style.transform,
        backgroundColor: contentStyle.backgroundColor,
        borderRadius: contentStyle.borderRadius
      };
    };
    const renderer = window.__webglGeneratorApp.renderer;
    const gl = document.getElementById("map-canvas")?.getContext?.("webgl2");
    const kinds = [...renderer.overlay.querySelectorAll("[data-label-target-kind]")].map(node => node.dataset.labelTargetKind);
    const layers = kinds.filter(kind => ["state", "province", "city"].includes(kind));
    return {
      layerOrder: layers.filter((kind, i) => kind !== layers[i - 1]),
      styles: Object.fromEntries(["state", "province", "capital", "city", "custom"].map(type => [type, read(type)])),
      visible: {
        states: document.querySelectorAll('.state-label.visible').length,
        provinces: document.querySelectorAll('.province-label.visible').length,
        cities: document.querySelectorAll('.city-label.visible').length,
        custom: document.querySelectorAll('.custom-label.visible').length
      },
      total: Object.fromEntries(["state", "province", "capital", "city", "custom"].map(type => [type, document.querySelectorAll(`[data-label-style-type="${type}"]`).length])),
      historicalSerifAvailable: ["Source Han Serif SC", "Noto Serif SC", "Noto Serif CJK SC", "Songti SC", "STSong", "SimSun"].some(font => document.fonts.check(`16px "${font}"`)),
      historicalDisplayAvailable: ["Source Han Sans SC", "Noto Sans SC", "Noto Sans CJK SC", "Microsoft YaHei", "PingFang SC", "Heiti SC"].some(font => document.fonts.check(`16px "${font}"`)),
      glError: renderer.getStats().draw?.glError ?? gl?.getError?.() ?? 0,
      healthErrors: (window.__webglGeneratorHealth?.getEvents?.(200) || []).filter(event => event.level === "error").length
    };
  });
  await page.screenshot({path: screenshotPath, fullPage: true});

  const {styles} = evidence;
  assert.deepEqual(evidence.layerOrder, ["state", "province", "city"], "默认全图的标签节点必须按国家、省份、城市依次分层");
  for (const [type, style] of Object.entries(styles)) {
    const expectedFamily = ["capital", "custom"].includes(type)
      ? /Source Han Sans SC|Noto Sans SC|Noto Sans CJK SC|Microsoft YaHei|PingFang SC|Heiti SC/
      : /Source Han Serif SC|Noto Serif SC|Noto Serif CJK SC|Songti SC|STSong|SimSun/;
    assert.match(style.fontFamily, expectedFamily, `${type} 没有使用现代历史图册分级字体栈`);
    assert.doesNotMatch(style.fontFamily, /KaiTi|Kaiti|STKaiti/, `${type} 仍在使用楷体`);
    assert.equal(style.textRendering.toLowerCase(), "optimizelegibility", `${type} 没有启用浏览器可读性优先渲染`);
    assert.equal(style.webkitFontSmoothing, "antialiased", `${type} 没有启用 WebKit 字体平滑回退`);
    assert.ok(!style.willChange.split(",").map(value => value.trim()).includes("transform"), `${type} 仍被长期预提升到 transform 合成层`);
    assert.notEqual(style.transform, "none", `${type} 的既有地图定位 transform 被误删`);
    if (["province", "capital", "city"].includes(type)) assert.equal(style.strokeWidth, 0, `${type} 默认标签仍有描边`);
    else assert.ok(style.strokeWidth > 0 && style.strokeWidth <= 0.8, `${type} 净空边超出范围`);
    assert.ok(style.textShadow === "none" || /rgba\(0, 0, 0, 0\)/.test(style.textShadow), `${type} 默认阴影仍可见`);
  }
  assert.equal(styles.state.color, "rgb(41, 48, 56)", "国家标签不是炭黑墨色");
  assert.equal(styles.province.color, "rgb(115, 71, 80)", "省份标签不是克制酒红色");
  assert.equal(styles.province.opacity, 0.82, "省份标签透明度没有收敛");
  assert.equal(styles.city.color, "rgb(32, 37, 42)", "城市标签不是深色中性墨色");
  assert.deepEqual(
    Object.fromEntries(Object.entries(styles).map(([type, style]) => [type, style.fontWeight])),
    {state: 500, province: 500, capital: 650, city: 600, custom: 600},
    "五类标签没有形成现代图册字重层级"
  );
  assert.ok(styles.state.fontSize > styles.province.fontSize && styles.province.fontSize > styles.city.fontSize, "区域到城市的字号层级不清");
  assert.ok(styles.state.letterSpacing > styles.province.letterSpacing && styles.province.letterSpacing > styles.city.letterSpacing, "区域到城市的疏密层级不清");
  assert.equal(styles.custom.borderRadius, "2px", "手工标签没有使用现代图册窄注记底板");
  assert.ok(Object.values(evidence.total).every(count => count > 0), "五类标签没有在真实地图中完整生成");
  assert.ok(evidence.visible.states + evidence.visible.provinces + evidence.visible.cities > 0, "默认视口没有显示任何地图标签");
  assert.equal(evidence.glError, 0, "默认标签样式验收出现 WebGL 错误");
  assert.equal(evidence.healthErrors, 0, "默认标签样式验收出现 health error");
  const legibility = await verifyLabelLegibility(page);
  await verifyStyleEditPanelState(page);
  assert.deepEqual(consoleErrors, []);
  assert.deepEqual(pageErrors, []);
  assert.ok(existsSync(screenshotPath) && statSync(screenshotPath).size > 0, "默认标签样式验收截图没有生成");

  console.log(JSON.stringify({ok: true, evidence, legibility, screenshotPath, consoleErrors, performanceConsoleErrors, pageErrors}, null, 2));
} finally {
  if (browser) await Promise.race([browser.close(), delay(5000)]);
  await new Promise(done => server.close(done));
}

async function verifyLabelLegibility(page) {
  const capital = page.locator('.city-label.capital.visible .map-label-content').first();
  const capitalSize = () => capital.evaluate(node => parseFloat(getComputedStyle(node).fontSize));
  const wheelTo = async (delta, target) => {
    await page.mouse.move(720, 450);
    await page.mouse.wheel(0, delta);
    await page.waitForFunction(scale => {
      const r = window.__webglGeneratorApp.renderer;
      return Math.abs(r.overlayCommittedCamera?.scale - scale) < 0.00001 && !r.viewportInteractionKind;
    }, target);
  };
  const overview = await capitalSize();
  assert.equal(overview, 13);
  await wheelTo(2000, 0.5);
  const far = await capitalSize();
  assert.equal(far, overview);
  await wheelTo(-1100, 0.5 * Math.exp(1.1));
  const close = await capitalSize();
  assert.equal(close, overview);
  await wheelTo(1100, 0.5);
  assert.equal(await capitalSize(), far);
  await page.locator("#open-generation-panel").click();
  await page.locator('[data-control-tab="styles"]').click();
  const fontSession = await page.context().newCDPSession(page);
  const origin = new URL(page.url()).origin;
  const {targetInfo: {browserContextId}} = await fontSession.send("Target.getTargetInfo");
  const loadFonts = async setting => {
    await fontSession.send("Browser.setPermission", {permission: {name: "local-fonts"}, setting, origin, browserContextId});
    assert.equal(await page.evaluate(async () => (await navigator.permissions.query({name: "local-fonts"})).state), setting);
    await page.locator("#load-local-label-fonts").click();
    await page.waitForFunction(() => !document.querySelector("#load-local-label-fonts").disabled
      && /已读取|未获得本机|浏览器没有返回|读取本机字体失败/.test(document.querySelector(".label-font-status").textContent));
    return page.locator(".label-font-status").innerText();
  };
  const fontHistory = () => page.evaluate(() => window.__webglGeneratorApp.editHistory.getStats());
  const beforeFonts = await fontHistory();
  assert.match(await loadFonts("denied"), /未获得本机字体访问权限/);
  assert.match(await loadFonts("granted"), /已读取 [1-9]\d* 个本机字体族/);
  assert.match(await loadFonts("denied"), /未获得本机字体访问权限/);
  await page.locator(".ui-select-field:has(#label-style-font) .el-select__wrapper").click();
  await page.getByRole("option").first().waitFor();
  assert.equal(await page.getByRole("option", {name: /^本机 · /}).count(), 0, "拒绝后不得继续列出上一次授权的字体目录");
  await page.keyboard.press("Escape");
  assert.deepEqual(await fontHistory(), beforeFonts);
  await fontSession.detach();
  const setNumber = async (id, value) => {
    const number = page.locator(`label:has(#${id}) .ui-slider-number input`);
    await number.fill(String(value));
    await number.press("Enter");
    await page.waitForFunction(({id, value}) => Number(document.getElementById(id)?.value) === value, {id, value});
  };
  const chooseType = async name => {
    await page.locator(".ui-select-field:has(#label-style-type) .el-select__wrapper").click();
    await page.getByRole("option", {name, exact: true}).click();
  };
  await chooseType("城市名称");
  await setNumber("label-style-font-size", 17);
  assert.equal(await capitalSize(), 19);
  await chooseType("首都名称");
  assert.equal(await page.locator("#label-style-font-size").count(), 0);
  const previewSize = () => page.locator(".label-style-preview").evaluate(node => parseFloat(getComputedStyle(node).fontSize));
  assert.equal(await previewSize(), 19);
  const history = action => page.evaluate(action => window.webglGeneratorApi.history[action](), action);
  assert.ok((await history("undo")).ok);
  assert.equal(await previewSize(), 13);
  assert.equal(await capitalSize(), 13);
  assert.ok((await history("redo")).ok);
  assert.equal(await capitalSize(), 19);
  await page.locator('[data-panel-id="generation-panel"] .floating-panel-close').click();
  await wheelTo(-1100, 0.5 * Math.exp(1.1));
  assert.equal(await capitalSize(), 19);
  const regularCity = page.locator('.city-label.visible[data-label-style-type="city"] .map-label-content').first();
  assert.equal(await regularCity.evaluate(node => parseFloat(getComputedStyle(node).fontSize)), 17);
  await wheelTo(1100, 0.5);
  assert.equal(await capitalSize(), 19);
  assert.ok((await history("undo")).ok);
  await page.locator("#open-generation-panel").click();
  await chooseType("国家名称");
  await setNumber("label-style-font-size", 33);
  await setNumber("label-style-stroke-width", 0);
  const preview = page.locator(".label-style-preview");
  const countInk = async () => {
    const png = (await preview.screenshot()).toString("base64");
    return page.evaluate(async data => {
      const image = await createImageBitmap(await (await fetch("data:image/png;base64," + data)).blob());
      const ctx = new OffscreenCanvas(image.width, image.height).getContext("2d");
      ctx.drawImage(image, 0, 0);
      const rgba = ctx.getImageData(2, 2, image.width - 4, image.height - 4).data;
      let dark = 0;
      for (let i = 0; i < rgba.length; i += 4) if (Math.max(rgba[i], rgba[i + 1], rgba[i + 2]) < 130) dark++;
      return dark;
    }, png);
  };
  const plainInk = await countInk();
  await setNumber("label-style-stroke-width", 3);
  const outlinedInk = await countInk();
  assert.deepEqual(await preview.evaluate(node => {
    const css = getComputedStyle(node);
    return [css.fontSize, css.webkitTextStrokeWidth, css.paintOrder.split(" ")[0]];
  }), ["33px", "3px", "stroke"]);
  // Use the old paint order as the control on this same font and rasterizer.
  await preview.evaluate(node => { node.style.paintOrder = "normal"; });
  const coveredInk = await countInk();
  await preview.evaluate(node => node.style.removeProperty("paint-order"));
  assert.ok(plainInk > 100 && outlinedInk > coveredInk && plainInk - outlinedInk < (plainInk - coveredInk) / 2,
    JSON.stringify({plainInk, outlinedInk, coveredInk}));
  await page.locator('[data-panel-id="generation-panel"] .floating-panel-close').click();
  const states = await page.locator(".state-label.visible").evaluateAll(nodes => nodes.map(node => {
    const style = getComputedStyle(node.querySelector(".political-label-glyph"));
    return {font: parseFloat(style.fontSize), stroke: parseFloat(style.webkitTextStrokeWidth),
      order: style.paintOrder, opacity: Number(getComputedStyle(node).opacity)};
  }));
  assert.ok(states.length > 1 && states.every(s => s.font < 33 && Math.abs(s.stroke / s.font - 3 / 33) < 0.0001 && s.order.startsWith("stroke")));
  const exportedStrokes = await page.evaluate(async () => {
    const style = getComputedStyle(document.querySelector(".state-label.visible"));
    const color = style.getPropertyValue("--label-stroke-color").trim().toLowerCase();
    const samples = [];
    const original = CanvasRenderingContext2D.prototype.strokeText;
    try {
      CanvasRenderingContext2D.prototype.strokeText = function(...args) {
        if (this.strokeStyle === color) samples.push({font: Number(this.font.match(/([\d.]+)px/)[1]), stroke: this.lineWidth});
        return original.apply(this, args);
      };
      const png = await window.webglGeneratorApi.data.exportPNG({download: false, includeMapOverlays: true, crop: {mode: "viewport"}});
      if (!png.ok) throw Error(JSON.stringify(png.error));
    } finally { CanvasRenderingContext2D.prototype.strokeText = original; }
    return samples;
  });
  assert.ok(exportedStrokes.length >= states.length && exportedStrokes.every(s => Math.abs(s.stroke / s.font - 3 / 33) < 0.0001),
    JSON.stringify(exportedStrokes));
  return {overview, far, close, plainInk, outlinedInk, coveredInk, states, exportedStrokes};
}

async function verifyStyleEditPanelState(page) {
  const details = page.locator('.floating-panel[data-panel-id="object-details"]');
  const panel = page.locator('.floating-panel[data-panel-id="generation-panel"]');
  const size = panel.locator('label:has(#label-style-font-size) .ui-slider-number input');
  const id = await page.evaluate(() => window.__webglGeneratorApp.renderer.labelItems.find(item => item.targetKind === "state" && item.visible).targetId);
  const selectState = () => page.evaluate(id => {
    const result = window.webglGeneratorApi.selection.select({kind: "state", id});
    if (!result.ok) throw Error(result.error.message);
  }, id);
  const check = async (fontSize, selectedId, open) => {
    assert.equal(await details.isVisible(), open, `字号 ${fontSize}，已选国家 ${selectedId} 的详情开关状态有误`);
    assert.ok(await size.isVisible(), "标签样式编辑页被其它面板替换");
    assert.equal(Number(await size.inputValue()), fontSize);
    const selection = await page.evaluate(() => window.webglGeneratorApi.selection.get().data.selection?.object);
    if (selectedId == null) assert.ok(!selection);
    else assert.deepEqual([selection?.kind, selection?.id], ["state", selectedId]);
  };
  const setSize = async value => {
    await size.fill(String(value));
    await size.press("Enter");
    await page.waitForFunction(value => window.__webglGeneratorApp.map.labels.styles.overrides.state?.fontSize === value, value);
  };
  await page.locator("#open-generation-panel").click();
  await panel.locator('[data-control-tab="styles"]').click();
  await setSize(31);
  await check(31, null, false);

  await selectState();
  await details.locator(".floating-panel-close").click();
  await check(31, id, false);
  const historySize = () => page.evaluate(() => window.__webglGeneratorApp.editHistory.getStats().undo);
  const before = await historySize();
  await setSize(34);
  await check(34, id, false);
  assert.equal(await historySize(), before + 1, "一次字号修改应只有一步历史");
  for (const [action, expected] of [["undo", 31], ["redo", 34]]) {
    const result = await page.evaluate(action => window.webglGeneratorApi.history[action](), action);
    assert.ok(result.ok);
    await check(expected, id, false);
  }
  await panel.locator("#reset-current-label-style").click();
  await check(22, id, false);
  await setSize(32);
  await panel.locator("#reset-all-label-styles").click();
  await check(22, id, false);

  await selectState();
  await details.waitFor({state: "visible"});
  await setSize(35);
  await check(35, id, true);
  await details.locator(".floating-panel-close").click();
  await page.setViewportSize({width: 640, height: 800});
  await setSize(36);
  await check(36, id, false);
}

async function startStaticServer() {
  const serverInstance = createServer((request, response) => {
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
    serverInstance.once("error", fail);
    serverInstance.listen(port, host, done);
  });
  return serverInstance;
}

function contentType(file) {
  return ({
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png"
  })[extname(file).toLowerCase()] || "application/octet-stream";
}

function delay(ms) {
  return new Promise(resolveDelay => setTimeout(resolveDelay, ms));
}
