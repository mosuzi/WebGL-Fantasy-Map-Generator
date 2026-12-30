import {gunzipSync} from "node:zlib";
import {decodeWebfmgV3Document} from "../app/webgl-generator/src/runtime/webfmg-v3-container.js";
import assert from "node:assert/strict";
import {waitForApiReady} from "./webgl-generator-api-browser-ready.mjs";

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

export async function saveBrowserArchive(page) {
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
