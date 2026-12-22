import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import {gunzipSync} from "node:zlib";
import {resolve} from "node:path";
import {preview} from "vite";
import {waitForApiReady} from "./webgl-generator-api-browser-ready.mjs";

const {chromium} = createRequire(resolve(process.env.FMG_PLAYWRIGHT_ROOT || "source/Fantasy-Map-Generator", "package.json"))("playwright");
const server = await preview({configFile: false, build: {outDir: resolve("dist/webgl-generator")}, preview: {host: "127.0.0.1", port: 0}});
let browser;
try {
  browser = await chromium.launch({headless: true, channel: "chrome"});
  const page = await browser.newPage({viewport: {width: 1440, height: 900}});
  const errors = [], confirms = [];
  let allow = false;
  page.on("pageerror", error => errors.push(error.message));
  page.on("dialog", async dialog => {
    if (dialog.type() === "beforeunload") return dialog.accept();
    confirms.push(dialog.message());
    await (allow ? dialog.accept() : dialog.dismiss());
  });
  await page.addInitScript(() => {
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (name, ...args) {
      if (name !== "webgl-generator-map-storage-v1" || !sessionStorage.failOpen) return open.call(this, name, ...args);
      delete sessionStorage.failOpen;
      const request = {error: new DOMException("故障注入", "UnknownError")};
      setTimeout(() => request.onerror(), 0);
      return request;
    };
  });
  const ready = () => waitForApiReady(page, 60000);
  const reload = async (fault = false) => {
    if (fault) await page.evaluate(() => { sessionStorage.failOpen = "1"; });
    await page.reload({waitUntil: "domcontentloaded"});
    await ready();
  };
  const record = () => page.evaluate(async () => {
    const raw = await new Promise((resolve, reject) => {
      const req = indexedDB.open("webgl-generator-map-storage-v1", 1);
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction("maps");
        const item = tx.objectStore("maps").get("current");
        tx.oncomplete = () => { db.close(); resolve(item.result.raw); };
        tx.onabort = () => reject(tx.error);
      };
    });
    return {seed: raw.metadata.seed, hash: Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", raw.data)))};
  });
  const open = async () => {
    if (!await page.locator('[data-control-tab="about"]').isVisible()) await page.locator("#open-generation-panel").click();
  };
  const save = async message => {
    await open();
    await page.getByRole("tab", {name: "简介", exact: true}).click();
    await page.locator(".project-save-dropdown button").click();
    await page.locator("#save-browser-storage").click();
    await page.locator("#map-toast").filter({hasText: message}).waitFor();
  };
  const name = () => page.evaluate(() => window.__webglGeneratorApp.map.metadata.name);
  await page.goto("http://127.0.0.1:" + server.httpServer.address().port, {waitUntil: "domcontentloaded"});
  await ready();
  assert.equal(await page.evaluate(async () => (await window.webglGeneratorApi.generate.newMap({
    confirm: true, seed: "save-protection", cellsTarget: 3000
  })).ok), true);
  await open();
  await page.getByRole("tab", {name: "生成", exact: true}).click();
  await page.locator("#map-name-input").fill("留存山河");
  await page.locator("#map-name-input").blur();
  await save("保存成功");
  const original = await record();
  assert.equal(original.seed, "save-protection");
  assert.equal(confirms.length, 0);
  await reload(true);
  await page.locator("#map-toast").filter({hasText: "临时地图"}).waitFor();
  assert.deepEqual(await record(), original);
  const failure = await page.evaluate(async () => {
    sessionStorage.failOpen = "1";
    return window.webglGeneratorApi.data.restoreBrowserMap({confirm: true});
  });
  assert.equal(failure.ok, false);
  await page.evaluate(() => { sessionStorage.failOpen = "1"; });
  await save("无法核实原存档");
  assert.equal(confirms.length, 0);
  assert.equal(await page.evaluate(async () => (await window.webglGeneratorApi.data.saveBrowserMap()).ok), false);
  await save("已取消保存");
  assert.equal(confirms.length, 1);
  assert.match(confirms[0], /覆盖/);
  assert.deepEqual(await record(), original);
  await reload();
  assert.equal(await name(), "留存山河");

  // 主库临时失败时，旧包装仍可读。恢复访问后也不能静默用旧图替换主库。
  const legacy = await readFile(new URL("./fixtures/webgl-map-v2-playable-legacy-notes.webfmg", import.meta.url));
  const key = "webgl-generator-current-map-v1";
  const raw = JSON.stringify({
    type: "webgl-generator-local-map-storage", version: 1, savedAt: "2026-01-01T00:00:00.000Z",
    originalBytes: gunzipSync(legacy).length, metadata: {seed: "task-420-old-binary-playable"},
    encoding: "gzip-base64", data: legacy.toString("base64"), bytes: legacy.length
  });
  await page.evaluate(({key, raw}) => localStorage.setItem(key, raw), {key, raw});
  await reload(true);
  await page.locator("#map-toast").filter({hasText: "只能读取一份副本"}).waitFor();
  assert.equal(await page.evaluate(() => window.__webglGeneratorApp.map.metadata.seed), "task-420-old-binary-playable");
  await save("已取消保存");
  assert.equal(confirms.length, 2);
  assert.deepEqual(await record(), original);
  assert.equal(await page.evaluate(({key, raw}) => localStorage.getItem(key) === raw, {key, raw}), true);
  await reload();
  assert.equal(await name(), "留存山河");
  await page.evaluate(key => localStorage.removeItem(key), key);
  await reload(true);
  allow = true;
  await save("保存成功");
  assert.equal(confirms.length, 3);
  const replaced = await record();
  assert.notEqual(replaced.seed, original.seed);
  await reload();
  assert.equal(await page.evaluate(() => window.__webglGeneratorApp.map.metadata.seed), replaced.seed);
  assert.deepEqual(errors, []);
  console.log({ok: true, preserved: original.seed, explicitReplacement: replaced.seed, confirmations: confirms.length});
} finally {
  await browser?.close();
  await server.close();
}
