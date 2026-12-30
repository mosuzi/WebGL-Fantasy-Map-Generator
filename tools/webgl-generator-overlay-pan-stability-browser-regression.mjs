#!/usr/bin/env node
import assert from "node:assert/strict";
import {createReadStream, existsSync, statSync} from "node:fs";
import {createServer} from "node:http";
import {createRequire} from "node:module";
import {dirname, extname, join, normalize, resolve, sep} from "node:path";
import {fileURLToPath} from "node:url";
import {closeTask350BrowserResource, createTask350BrowserArtifact} from "./task-350-browser-artifact.mjs";
import {waitForApiReady} from "./webgl-generator-api-browser-ready.mjs";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sourceDir = join(rootDir, "source", "Fantasy-Map-Generator");
const distDir = join(rootDir, "dist", "webgl-generator");
const host = "127.0.0.1";
const port = 5411;
const evidence = createTask350BrowserArtifact("overlay-pan-stability", {mode: "browser-presentation"});
let server;
let browser;
let context;
let thrownError = null;
const consoleErrors = [];
const pageErrors = [];
const setupPerformanceSignals = [];

try {
  assert.ok(existsSync(distDir), `构建产物不存在：${distDir}`);
  evidence.mark("server-start", {active: "overlay-pan-stability"});
  const playwright = createRequire(join(sourceDir, "package.json"))("playwright");
  server = await startStaticServer();
  evidence.mark("browser-start", {active: "overlay-pan-stability", complete: "server-start"});
  browser = await playwright.chromium.launch({headless: true, channel: "chrome"});
  context = await browser.newContext({viewport: {width: 1440, height: 900}, deviceScaleFactor: 1.5});
  await context.addInitScript(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(120_000);
  page.on("console", message => message.type() === "error" && consoleErrors.push(message.text()));
  page.on("pageerror", error => pageErrors.push(error.message));
  const response = await page.goto(`http://${host}:${port}?healthClear=1`, {waitUntil: "domcontentloaded"});
  assert.equal(response?.status(), 200, "正式应用入口无法访问");
  await waitForApiReady(page, 120_000);
  evidence.mark("browser-evaluation", {active: "overlay-pan-stability", complete: "browser-start"});
  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");

  await page.evaluate(() => {
    const app = window.__webglGeneratorApp;
    const renderer = app.renderer;
    const width = app.map.metadata.graphWidth;
    const height = app.map.metadata.graphHeight;
    app.map.measurements = {
      version: 1,
      items: [{id: "pan-stability-measurement", type: "polyline", name: "平移稳定性", points: [{x: width * 0.35, y: height * 0.45}, {x: width * 0.65, y: height * 0.55}], closed: false, routeFit: "none", cellStops: [], summary: {pointCount: 2}}],
      metadata: {measurements: 1, nextId: 2}
    };
    window.webglGeneratorApi.layers.setVisible("measurements", true);
    renderer.camera.scale = 2.5;
    renderer.overlayCommittedCamera = {...renderer.camera};
    renderer.setLayersVisible([
      ["stateLabels", true],
      ["provinceLabels", true],
      ["cities", true],
      ["zones", true],
      ["zoneLabels", true],
      ["markers", true],
      ["resources", true],
      ["military", true]
    ]);
    renderer.draw();
  });
  await page.waitForTimeout(300);
  const activeConsoleErrors = consoleErrors.filter(message => !/^\[FMG health\] (operation-stall|main-thread-long-task|render-frame-gap|input-handler-stall)\b/u.test(message));
  setupPerformanceSignals.push(...consoleErrors.filter(message => !activeConsoleErrors.includes(message)));
  consoleErrors.length = 0;
  consoleErrors.push(...activeConsoleErrors);

  const canvas = page.locator("#map-canvas");
  const box = await canvas.boundingBox();
  assert.ok(box?.width > 0 && box?.height > 0, "地图画布不可见");
  const center = {x: box.x + box.width * 0.5, y: box.y + box.height * 0.5};
  const beforeMetrics = await cdp.send("Performance.getMetrics");
  const before = await page.evaluate(() => {
    const renderer = window.__webglGeneratorApp.renderer;
    const rect = renderer.canvas.getBoundingClientRect();
    const initialItems = snapshotOverlay(renderer);
    const bufferedPolitical = initialItems
      .filter(item => (item.kind === "state" || item.kind === "province") && item.buffered)
      .sort((left, right) => Math.min(Math.abs(left.rect.right), Math.abs(left.rect.left - rect.width)) - Math.min(Math.abs(right.rect.right), Math.abs(right.rect.left - rect.width)));
    const left = bufferedPolitical.find(item => item.rect.right <= 12);
    const right = bufferedPolitical.find(item => item.rect.left >= rect.width - 12);
    const target = left || right || bufferedPolitical[0];
    if (!target) return null;
    const direction = target.rect.right <= 12 ? 1 : -1;
    const distance = Math.min(rect.width * 0.42, Math.max(280, direction > 0 ? 48 - target.rect.left : target.rect.right - rect.width + 48));
    const forcedExitItems = [
      renderer.labelItems.find(item => item.targetKind === "city"),
      renderer.markerIconItems.find(item => item.category === "resource"),
      renderer.markerIconItems.find(item => item.category !== "resource"),
      renderer.militaryIconItems[0]
    ];
    if (forcedExitItems.some(item => !item)) throw new Error("四类离场夹具缺少 city/resource/marker/military overlay item");
    const prewarm = Math.min(720, Math.max(192, Math.max(rect.width, rect.height) * 0.5));
    const exitX = direction > 0 ? rect.width + prewarm - 64 : -prewarm + 64;
    for (let index = 0; index < forcedExitItems.length; index++) {
      const world = renderer.screenToWorld(rect.left + exitX, rect.top + rect.height * (0.32 + index * 0.14));
      forcedExitItems[index].x = world.x;
      forcedExitItems[index].y = world.y;
    }
    renderer.updateLabels();
    const items = snapshotOverlay(renderer);
    const forcedExitKeys = forcedExitItems.map(item => item.node.dataset.markerId
      ? `${item.category === "resource" ? "resource" : "marker"}:${item.id}`
      : item.node.dataset.militaryId
        ? `military:${item.id}`
        : `city:${item.targetId}`);
    const forcedExitPrepared = forcedExitKeys.every(key => items.some(item => item.key === key && (item.visible || item.buffered)));
    const events = renderer.getPerformanceEvents({includeRecent: true});
    window.__overlayPanAudit = {items, direction, distance, forcedExitKeys, previewSequence: events.viewportPreview?.sequence || 0};
    window.__overlayPanCommit = new Promise(resolve => {
      let suspended = false;
      const poll = () => {
        if (renderer.overlayInteractionSuspended) suspended = true;
        if (suspended && !renderer.overlayInteractionSuspended) {
          resolve({items: snapshotOverlay(renderer), events: renderer.getPerformanceEvents({includeRecent: true}), stats: renderer.getStats()});
          return;
        }
        requestAnimationFrame(poll);
      };
      requestAnimationFrame(poll);
    });
    return {items, direction, distance, target, forcedExitKeys, forcedExitPrepared, stats: renderer.getStats(), measurementPaths: document.querySelectorAll(".measurement-object-path").length};

    function snapshotOverlay(renderer) {
      const read = (item, kind) => {
        const style = getComputedStyle(item.node);
        const nodeRect = item.node.getBoundingClientRect();
        const base = renderer.worldToScreen(item.x, item.y, renderer.canvas.getBoundingClientRect());
        return {
          key: `${kind}:${item.id ?? item.targetId}`,
          kind,
          visible: Boolean(item.visible),
          buffered: Boolean(item.buffered),
          candidate: item.politicalCandidateIndex ?? null,
          obstacleKeys: item.politicalObstacleSource?.slice(0, item.politicalObstacleLength).map(obstacle => `${obstacle.targetKind}:${obstacle.targetId}`) || [],
          opacity: Number(style.opacity),
          visibility: style.visibility,
          x: Number.parseFloat(item.node.style.getPropertyValue("--overlay-x")) || 0,
          y: Number.parseFloat(item.node.style.getPropertyValue("--overlay-y")) || 0,
          base,
          rect: {left: nodeRect.left, right: nodeRect.right, top: nodeRect.top, bottom: nodeRect.bottom}
        };
      };
      return [
        ...renderer.labelItems.map(item => read(item, item.targetKind)),
        ...renderer.markerIconItems.map(item => read(item, item.category === "resource" ? "resource" : "marker")),
        ...renderer.militaryIconItems.map(item => read(item, "military"))
      ];
    }
  });
  assert(before, "没有找到可从边缘移入的政治标签缓冲样本");

  const start = {x: center.x - before.direction * box.width * 0.12, y: center.y};
  const previewFrames = [];
  await page.mouse.move(start.x, start.y);
  await page.mouse.down({button: "middle"});
  for (let step = 1; step <= 8; step++) {
    await page.mouse.move(start.x + before.direction * before.distance * step / 8, start.y, {steps: 1});
    previewFrames.push(await page.evaluate(async () => {
      await new Promise(requestAnimationFrame);
      const renderer = window.__webglGeneratorApp.renderer;
      const overlayTransform = getComputedStyle(renderer.overlay).transform;
      const matrix = overlayTransform.match(/^matrix\(([^)]+)\)$/)?.[1]?.split(",").map(Number) || [];
      return {
        overlayTransform,
        inheritedPanStyles: ["--map-interaction-transform", "--map-interaction-inverse-scale", "--state-label-preview-opacity"]
          .filter(name => renderer.stage.style.getPropertyValue(name)),
        x: matrix[4] || 0,
        y: matrix[5] || 0,
        drawCalls: renderer.getStats().cityIconWebgl.drawCalls,
        measurementSvgTransform: getComputedStyle(document.getElementById("measurement-svg")).transform,
        measurementReadoutTransform: getComputedStyle(document.getElementById("measurement-readout")).transform
      };
    }));
  }
  // DOM 字框即使被父级裁掉也会随矩阵移动。松手以前核对实际参与绘制的部分。
  const enteringInk = await page.evaluate(async () => {
    const renderer = window.__webglGeneratorApp.renderer;
    const viewport = renderer.canvas.getBoundingClientRect();
    const glyphs = renderer.labelItems.filter(item => item.buffered && ["state", "province"].includes(item.targetKind))
      .flatMap(item => item.glyphNodes).filter(glyph => {
        const b = glyph.getBoundingClientRect();
        return b.left > viewport.left + 1 && b.right < viewport.right - 1
          && b.top > viewport.top + 1 && b.bottom < viewport.bottom - 1;
      });
    if (!glyphs.length) return [];
    return new Promise(resolve => {
      const observer = new IntersectionObserver(entries => {
        observer.disconnect();
        resolve(entries.map(e => ({character: e.target.textContent, ratio: e.intersectionRatio})));
      });
      glyphs.forEach(glyph => observer.observe(glyph));
    });
  });
  await page.mouse.up({button: "middle"});
  const firstCommit = await page.evaluate(() => window.__overlayPanCommit);
  await page.waitForTimeout(280);
  const settled = await page.evaluate(() => {
    const renderer = window.__webglGeneratorApp.renderer;
    const read = item => {
      const rect = item.node.getBoundingClientRect();
      return {
        key: `${item.targetKind}:${item.targetId}`,
        opacity: Number(getComputedStyle(item.node).opacity),
        candidate: item.politicalCandidateIndex ?? null,
        rect: {left: rect.left, top: rect.top}
      };
    };
    return {
      political: renderer.labelItems.filter(item => item.targetKind === "state" || item.targetKind === "province").map(read),
      stats: renderer.getStats(),
      glError: renderer.gl.getError(),
      healthErrors: (window.__webglGeneratorHealth?.getEvents?.(200) || []).filter(event => event.level === "error").length
    };
  });
  const afterMetrics = await cdp.send("Performance.getMetrics");

  const beforeByKey = new Map(before.items.map(item => [item.key, item]));
  const firstByKey = new Map(firstCommit.items.map(item => [item.key, item]));
  const settledByKey = new Map(settled.political.map(item => [item.key, item]));
  const translation = previewFrames.at(-1);
  const enteringPolitical = firstCommit.items.filter(item => {
    const previous = beforeByKey.get(item.key);
    return (item.kind === "state" || item.kind === "province") && previous?.buffered && item.visible;
  });
  const exiting = before.items.filter(item => {
    const current = firstByKey.get(item.key);
    return (item.visible || item.buffered) && current && !current.visible && !current.buffered;
  });
  const previewEvents = (firstCommit.events.viewportPreview?.recent || []).filter(event => event.sequence > windowSequence(before));
  const previewDurations = previewEvents.map(event => Number(event.ms || 0)).sort((a, b) => a - b);
  const previewP95 = percentile(previewDurations, 0.95);
  const overlayMs = Number(firstCommit.stats.overlay?.update?.totalMs || 0);
  const finalReport = {
    ok: false,
    pan: {direction: before.direction, distance: before.distance, previewFrames: previewFrames.length},
    enteringPolitical,
    enteringInk,
    exitingKinds: Object.fromEntries([...new Set(exiting.map(item => item.kind))].map(kind => [kind, exiting.filter(item => item.kind === kind).length])),
    performance: {previewP95, overlayMs, cdpMetricCount: afterMetrics.metrics.length - beforeMetrics.metrics.length},
    previewEvents,
    forcedExitKeys: before.forcedExitKeys,
    forcedExitPrepared: before.forcedExitPrepared,
    setupPerformanceSignals,
    modelUploads: settled.stats.cityIconWebgl.modelUploads,
    glError: settled.glError,
    consoleErrors,
    pageErrors
  };
  const enteringPoliticalChecks = enteringPolitical.map(item => {
    const previous = beforeByKey.get(item.key);
    const final = settledByKey.get(item.key);
    return {
      key: item.key,
      candidate: item.candidate,
      previousCandidate: previous.candidate,
      obstacleChanged: JSON.stringify(item.obstacleKeys) !== JSON.stringify(previous.obstacleKeys),
      xError: Math.abs(item.rect.left - (previous.rect.left + translation.x)),
      yError: Math.abs(item.rect.top - (previous.rect.top + translation.y)),
      opacityError: Math.abs(item.opacity - final.opacity),
      positionTolerance: 1,
      opacityTolerance: 0.02
    };
  });
  const exitingChecks = exiting.map(item => {
    const current = firstByKey.get(item.key);
    return {
      key: item.key,
      kind: item.kind,
      xError: Math.abs((current.x - item.x) - (current.base.x - item.base.x)),
      yError: Math.abs((current.y - item.y) - (current.base.y - item.base.y)),
      tolerance: item.kind === "military" ? 4 : 1
    };
  });
  const compactReport = {
    pan: finalReport.pan,
    politicalCandidateFound: Boolean(before),
    enteringPoliticalCount: enteringPolitical.length,
    enteringPoliticalChecks,
    exitingCount: exiting.length,
    exitingKinds: finalReport.exitingKinds,
    exitingChecks,
    previewFrames: previewFrames.map(frame => ({
      drawCalls: frame.drawCalls,
      measurementSvgTransform: frame.measurementSvgTransform,
      measurementReadoutTransform: frame.measurementReadoutTransform
    })),
    measurementPaths: before.measurementPaths,
    performance: finalReport.performance,
    previewEvents,
    forcedExitKeys: before.forcedExitKeys,
    forcedExitPrepared: before.forcedExitPrepared,
    setupPerformanceSignals,
    modelUploadsBefore: before.stats.cityIconWebgl.modelUploads,
    modelUploadsAfter: settled.stats.cityIconWebgl.modelUploads,
    glError: settled.glError,
    healthErrors: settled.healthErrors,
    consoleErrors,
    pageErrors
  };
  evidence.setResult(finalReport, compactReport);
  assert.ok(enteringInk.length > 0, "拖动期间必须实际移入至少一个预热字形");
  assert.ok(enteringInk.every(g => g.ratio >= 0.99), "进入画布的文字不应被先前的视口裁剪");
  assert(before.forcedExitPrepared, "确定性离场样本在平移前未进入 visible/buffered 集");
  assert(enteringPolitical.length > 0, "平移没有产生政治标签缓冲移入样本");
  for (const item of enteringPolitical) {
    const previous = beforeByKey.get(item.key);
    const final = settledByKey.get(item.key);
    const obstacleChanged = JSON.stringify(item.obstacleKeys) !== JSON.stringify(previous.obstacleKeys);
    if (!obstacleChanged) {
      assert.equal(item.candidate, previous.candidate, `${item.key} 障碍未变却切换布局候选`);
      assert(Math.abs(item.rect.left - (previous.rect.left + translation.x)) <= 1, `${item.key} 障碍未变却横向跳位`);
      assert(Math.abs(item.rect.top - (previous.rect.top + translation.y)) <= 1, `${item.key} 障碍未变却纵向跳位`);
    }
    assert.equal(item.candidate, final.candidate, `${item.key} 提交后的避让候选仍在变化`);
    assert(Math.abs(item.rect.left - final.rect.left) <= 1, `${item.key} 提交后的横坐标仍在变化`);
    assert(Math.abs(item.rect.top - final.rect.top) <= 1, `${item.key} 提交后的纵坐标仍在变化`);
    if (!obstacleChanged) assert(Math.abs(item.opacity - final.opacity) <= 0.02, `${item.key} 障碍未变却发生 opacity 跳变`);
    else assert(item.opacity > 0 && final.opacity > 0, `${item.key} 避让后意外变成透明标签`);
  }
  assert(exiting.length > 0, "平移没有产生离开暖区的 overlay 样本");
  for (const item of exiting) {
    const current = firstByKey.get(item.key);
    const xError = Math.abs((current.x - item.x) - (current.base.x - item.base.x));
    const yError = Math.abs((current.y - item.y) - (current.base.y - item.base.y));
    const tolerance = item.kind === "military" ? 4 : 1;
    assert(xError <= tolerance, `${item.key} 隐藏时仍停留在旧横坐标（误差 ${xError}px）`);
    assert(yError <= tolerance, `${item.key} 隐藏时仍停留在旧纵坐标（误差 ${yError}px）`);
  }
  assert(previewFrames.every((frame, index) => !index || frame.drawCalls > previewFrames[index - 1].drawCalls), "平移预览没有逐帧绘制 WebGL 城镇层");
  assert(before.measurementPaths > 0, "测量世界层夹具没有建立");
  assert(previewFrames.every(frame => frame.measurementSvgTransform !== "none"), "平移预览没有变换测量 SVG 世界层");
  assert(previewFrames.every(frame => frame.overlayTransform === frame.measurementSvgTransform), "测量线与地图标签的位移不一致");
  assert(previewFrames.every(frame => !frame.inheritedPanStyles.length), "纯平移向地图子树写入了继承样式");
  assert(previewFrames.every(frame => frame.measurementReadoutTransform === "none"), "测量 HUD 读数被错误地随世界层变换");
  for (const kind of ["city", "resource", "marker", "military"]) {
    assert(exiting.some(item => item.kind === kind), `平移没有命中 ${kind} 离场稳定性样本`);
  }
  for (const key of before.forcedExitKeys) assert(exiting.some(item => item.key === key), `确定性离场样本未离场：${key}`);
  assert(previewP95 <= 8, `平移预览 P95 超出预算：${previewP95}ms`);
  assert(overlayMs <= 35, `overlay commit 超出预算：${overlayMs}ms`);
  assert.equal(firstCommit.stats.cityIconWebgl.modelUploads, before.stats.cityIconWebgl.modelUploads, "平移重建了城镇实例模型");
  assert.equal(settled.glError, 0, "平移稳定性专项出现 WebGL error");
  assert.equal(settled.healthErrors, 0, "平移稳定性专项出现 health error");
  assert.deepEqual(consoleErrors, [], `浏览器 console error：${consoleErrors.join(" | ")}`);
  assert.deepEqual(pageErrors, [], `浏览器 page error：${pageErrors.join(" | ")}`);
  finalReport.ok = true;
  evidence.succeed();
  console.log(JSON.stringify(finalReport, null, 2));
} catch (error) {
  evidence.fail(error);
  thrownError = error;
} finally {
  for (const [label, close] of [
    ["overlay-pan-context", context ? () => context.close() : null],
    ["overlay-pan-browser", browser ? () => browser.close() : null],
    ["overlay-pan-server", server ? () => new Promise((resolveClose, rejectClose) => server.close(error => error ? rejectClose(error) : resolveClose())) : null]
  ]) {
    if (!close) continue;
    try {
      await closeTask350BrowserResource(label, close);
    } catch (error) {
      evidence.failTeardown(error);
      if (!thrownError) thrownError = error;
    }
  }
  evidence.persist();
}
if (thrownError) throw thrownError;

async function startStaticServer() {
  return new Promise((resolveServer, reject) => {
    const serverInstance = createServer((request, response) => {
      const url = new URL(request.url || "/", `http://${host}:${port}`);
      const pathname = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
      const requested = normalize(join(distDir, pathname));
      const fallback = join(distDir, "index.html");
      const insideDist = requested === distDir || requested.startsWith(`${distDir}${sep}`);
      const filePath = insideDist && existsSync(requested) && statSync(requested).isFile() ? requested : fallback;
      response.writeHead(200, {"Content-Type": contentType(filePath), "Cache-Control": "no-store"});
      createReadStream(filePath).pipe(response);
    });
    serverInstance.once("error", reject);
    serverInstance.listen(port, host, () => resolveServer(serverInstance));
  });
}

function contentType(filePath) {
  return {
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".svg": "image/svg+xml"
  }[extname(filePath)] || "application/octet-stream";
}

function percentile(values, ratio) {
  if (!values.length) return 0;
  return values[Math.min(values.length - 1, Math.floor(values.length * ratio))];
}

function windowSequence(before) {
  return Number(before?.stats?.performanceEvents?.viewportPreview?.sequence || 0);
}
