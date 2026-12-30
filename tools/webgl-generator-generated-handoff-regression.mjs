import assert from "node:assert/strict";
import {generatePlaceholderMap} from "../app/webgl-generator/src/generator/index.js";
import {createMapDocument} from "../app/webgl-generator/src/runtime/map-file-io.js";
import {createCanonicalMapAdoptionPackage, createGeneratedMapAdoptionPackage, generatedHandoffDigest, materializeMapAdoptionHandoff} from "../app/webgl-generator/src/runtime/map-adoption-handoff.js";
import {decodeWebfmgV3Document, encodeWebfmgV3Document} from "../app/webgl-generator/src/runtime/webfmg-v3-container.js";
import {applyMainThreadMapProjection} from "../app/webgl-generator/src/runtime/main-thread-map-projection.js";

const map = generatePlaceholderMap({cellsTarget: 3000, seed: "generated-handoff-parity"});
const document = createMapDocument(map, map.options);
const expected = createCanonicalMapAdoptionPackage(document).document;
const generated = createGeneratedMapAdoptionPackage(document);
const received = structuredClone(generated.handoff);
const digest = await generatedHandoffDigest(generated.handoff);
assert.equal(await generatedHandoffDigest(received), digest);
const [parallelDigest, copy] = await Promise.all([
  generatedHandoffDigest(received, async () => {}),
  materializeMapAdoptionHandoff(received, {yieldToMain: async () => {}})
]);
assert.equal(parallelDigest, digest);
for (const result of [copy, generated.document]) {
  assertEditableGraph(result.map);
  assert.deepEqual(result, expected);
  assert.equal(result.map.pack.states === result.map.politics.states, expected.map.pack.states === expected.map.politics.states);
  assert.equal(result.map.pack.deals === result.map.economy.deals, expected.map.pack.deals === expected.map.economy.deals);
  assert.equal(result.map.grid.features === result.map.features.features, expected.map.grid.features === expected.map.features.features);
  const saved = decodeWebfmgV3Document(encodeWebfmgV3Document(result));
  applyMainThreadMapProjection(saved.map);
  assert.deepEqual(saved, expected);
}
function assertEditableGraph(map) {
  const seen = new WeakSet();
  function inspect(value, path) {
    if (!value || typeof value !== "object" || seen.has(value)) return;
    assert.ok(!ArrayBuffer.isView(value) && !(value instanceof ArrayBuffer), `编辑数据没有解包：${path}`);
    seen.add(value);
    for (const key of Object.keys(value)) if (typeof value[key] === "object") inspect(value[key], path + "." + key);
  }
  inspect(map, "map");
}

const invalid = structuredClone(generated.handoff);
invalid.geometry[0].ends[0] = 0xffffffff;
assert.notEqual(await generatedHandoffDigest(invalid), digest);
await assert.rejects(materializeMapAdoptionHandoff(invalid), {code: "map_adoption_geometry_invalid"});
console.log("新图主副本、传输校验、存档回读及损坏拒绝通过");
