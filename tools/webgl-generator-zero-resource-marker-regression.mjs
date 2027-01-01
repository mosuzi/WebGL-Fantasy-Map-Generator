#!/usr/bin/env node
import assert from "node:assert/strict";

import {generatePlaceholderMap} from "../app/webgl-generator/src/generator/index.js";
import {
  createDeleteMarkerCommand,
  createRegenerateResourceMarkersCommand,
  regenerateResourceMarkersInChunks
} from "../app/webgl-generator/src/runtime/marker-edit-commands.js";

import {assertResourcePopulation, populationFacts} from "./webgl-generator-resource-population-contract.mjs";
import {normalizeSuitabilityMap} from "../app/webgl-generator/src/runtime/suitability-edit-commands.js";

const base = generatePlaceholderMap({
  seed: "zero-resource-marker-regression",
  cellsTarget: 3000,
  heightmapTemplate: "continents"
});

const ordinary = structuredClone(base);
normalizeSuitabilityMap(ordinary);
const inn = ordinary.markers.markers.find(marker => marker.category !== "resource");
assert(inn && resourceMarkers(ordinary).length, "需要普通标记和资源标记同时存在");
const natural = ordinary.pack.cells.goodSource.findIndex((source, id) => source === 1 && ordinary.pack.cells.pop[id] > 0);
assert(natural >= 0);
// 旧档可能还有与当前标记表不匹配的资源来源。普通编辑不可顺便清理。
ordinary.pack.cells.goodSource[natural] = 2;
ordinary.pack.cells.pop[natural] = 123.125;
normalizeSuitabilityMap(ordinary);
const before = populationFacts(ordinary);
const stable = () => JSON.stringify([ordinary.pack.cells.good, ordinary.pack.cells.goodSupply, ordinary.pack.cells.goodSource, ordinary.pack.deals, ordinary.pack.markets, ordinary.pack.burgs]);
const originalTrade = stable();
const removeInn = createDeleteMarkerCommand(inn.id);
removeInn.apply({map: ordinary});
assert.deepEqual(ordinary.pack.cells.s, before.pack[0], "普通标记不应叠加既有资源的适居度加成");
assert.deepEqual(ordinary.pack.cells.pop, before.pack[1], "普通标记不应重算格子人口");
assert.equal(stable(), originalTrade, "普通标记不能重建旧档市场与供给");
removeInn.revert({map: ordinary});
assert.deepEqual(populationFacts(ordinary), before, "普通标记撤销必须精确还原镜像");

const commandMap = withoutResourceMarkers(base);
const original = populationFacts(commandMap);
const command = createRegenerateResourceMarkersCommand({salt: 41});
assert.equal(command.isNoop({map: commandMap}), false, "零资源地图被错误判为 command no-op");
command.apply({map: commandMap});
const commandResources = resourceMarkers(commandMap);
assert.ok(commandResources.length > 0, "command 未从零生成默认资源点");
assertResourceEconomy(commandMap, commandResources.length, "command");
assertResourcePopulation(commandMap, "资源命令");
const rebuilt = populationFacts(commandMap);
for (let pass = 0; pass < 2; pass++) {
  command.revert({map: commandMap});
  assert.deepEqual(populationFacts(commandMap), original, "资源重建撤销未还原原始列和统计");
  command.apply({map: commandMap});
  assert.deepEqual(populationFacts(commandMap), rebuilt, "资源重建重做重复叠加");
}
const cleared = structuredClone(commandMap);
for (const resource of commandResources) createDeleteMarkerCommand(resource.id).apply({map: cleared});
assert.equal(cleared.pack.cells.goodSource.filter(source => source === 2).length, 0, "删完资源点仍有标记供给");
assertResourcePopulation(cleared, "清除资源点");

const chunkMap = withoutResourceMarkers(base);
const execution = await regenerateResourceMarkersInChunks(chunkMap, {salt: 42});
assert.equal(execution.executed, true, "零资源地图被错误判为 chunk no-op");
const chunkResources = resourceMarkers(chunkMap);
assert.ok(chunkResources.length > 0, "chunk 未从零生成默认资源点");
assert.ok(execution.timings.chunks.some(chunk => chunk.id === "generate-resources"), "chunk 缺少资源生成阶段");
assert.ok(execution.timings.chunks.some(chunk => chunk.id === "resource-economy"), "chunk 缺少资源经济派生阶段");
assert.ok(execution.timings.chunks.some(chunk => chunk.id === "build-economy"), "chunk 缺少经济需求重建阶段");
assertResourceEconomy(chunkMap, chunkResources.length, "chunk");
assertResourcePopulation(chunkMap, "分片资源重建");

const failureMap = withoutResourceMarkers(base);
const failureBefore = resourceDomainFingerprint(failureMap);
await assert.rejects(
  regenerateResourceMarkersInChunks(failureMap, {
    salt: 43,
    yieldToMain: async ({id}) => {
      if (id === "resource-economy") throw new Error("resource economy regression failure");
    }
  }),
  /resource economy regression failure/
);
assert.equal(resourceDomainFingerprint(failureMap), failureBefore, "资源经济派生失败未原子恢复 markers / pack / politics / economy");

console.log(JSON.stringify({
  ok: true,
  commandResources: commandResources.length,
  chunkResources: chunkResources.length,
  chunks: execution.timings.chunks.map(chunk => chunk.id),
  packResourceCells: chunkMap.pack.metadata.resourceGoods.markerCells,
  markerResourceDeals: chunkMap.economy.metadata.resourceTrade.markerResourceDeals,
  failureRollback: true
}, null, 2));

function withoutResourceMarkers(source) {
  const map = structuredClone(source);
  const markers = (map.markers?.markers || []).filter(marker => marker?.category !== "resource");
  map.markers.markers = markers;
  map.pack.markers = markers;
  map.markers.metadata = {
    ...(map.markers.metadata || {}),
    markers: markers.length,
    resourceMarkers: 0,
    resourcePotential: 0
  };
  return map;
}

function resourceMarkers(map) {
  return (map.markers?.markers || []).filter(marker => marker?.category === "resource");
}

function assertResourceEconomy(map, resourceCount, stage) {
  assert.equal(map.pack.cells.goodSource.filter(source => source === 2).length, map.pack.metadata.resourceGoods.markerCells, `${stage} 旧标记供给残留`);
  assert.strictEqual(map.pack.markers, map.markers.markers, `${stage} pack / markers 集合未保持同一引用`);
  assert.equal(map.pack.metadata?.resourceGoods?.markerResources, resourceCount, `${stage} pack 资源派生数量错误`);
  assert.equal(map.pack.metadata?.resourceGoods?.hasMarkerSources, true, `${stage} pack 未登记 marker 资源来源`);
  assert.ok(Number(map.pack.metadata?.resourceGoods?.markerCells) > 0, `${stage} pack 未写入资源 cell`);
  assert.equal(map.economy?.metadata?.markerEconomy?.resourceMarkers, resourceCount, `${stage} economy 未接收资源 marker`);
  assert.ok(Number(map.economy?.metadata?.resourceTrade?.markerResourceCells) > 0, `${stage} economy 未生成 marker 资源供给`);
  assert.ok(Number(map.economy?.metadata?.resourceTrade?.markerResourceDeals) > 0, `${stage} economy 未生成 marker 资源交易`);
  assert.ok(Number.isFinite(map.economy?.metadata?.demand?.balance), `${stage} economy demand 未重建`);
}

function resourceDomainFingerprint(map) {
  return JSON.stringify({
    markers: map.markers,
    packMarkers: map.pack.markers,
    population: populationFacts(map),
    cells: {
      good: [...(map.pack.cells.good || [])],
      goodSupply: [...(map.pack.cells.goodSupply || [])],
      goodSource: [...(map.pack.cells.goodSource || [])],
      pop: [...(map.pack.cells.pop || [])]
    },
    metadata: map.pack.metadata,
    goods: map.pack.goods,
    markets: map.pack.markets,
    deals: map.pack.deals,
    burgs: map.pack.burgs,
    states: map.pack.states,
    provinces: map.pack.provinces,
    politics: map.politics,
    economy: map.economy
  });
}
