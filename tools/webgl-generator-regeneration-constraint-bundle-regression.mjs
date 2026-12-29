#!/usr/bin/env node
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

import {generatePlaceholderMap} from "../app/webgl-generator/src/generator/index.js";
import {assertOceanCurrentWorldIdentity, snapshotOceanCurrentWorldIdentity} from "../app/webgl-generator/src/generator/ocean-current-world.js";
import {runOceanCurrentWorldWorkerTask} from "../app/webgl-generator/src/runtime/ocean-current-world-worker-task.js";
import {OCEAN_CURRENT_WORLD_REBUILD_ORDER} from "../app/webgl-generator/src/runtime/ocean-current-world-rebuild.js";
import {active, allReferences, sampleReferences} from "./webgl-generator-world-lock-fixture.mjs";
import {verifyWorldMerge} from "./webgl-generator-world-merge-regression.mjs";
import {
  captureRegenerationConstraintBundle,
  captureWorldLockVerifier,
  isRegenerationConstraintDomainFullyLocked,
  REGENERATION_CONSTRAINT_DOMAIN_KINDS
} from "../app/webgl-generator/src/runtime/regeneration-constraint-bundle.js";
import {regenerationLockFingerprint, REGENERATION_LOCK_KINDS} from "../app/webgl-generator/src/runtime/regeneration-locks.js";
import {fingerprintGridTopologyLocks} from "../app/webgl-generator/src/runtime/grid-topology-worker-task.js";

const map = generatePlaceholderMap({
  seed: "regeneration-constraint-bundle",
  cellsTarget: 6000,
  graphWidth: 1200,
  graphHeight: 760,
  heightmapTemplate: "continents"
});
const references = sampleReferences(map);
assert.equal(references.length, REGENERATION_LOCK_KINDS.length, "固定图未覆盖 15 类锁仓");
map.regenerationLocks = {version: 1, entries: references};

const bundle = captureRegenerationConstraintBundle(map);
assert(Object.isFrozen(bundle), "bundle 顶层未冻结");
assert(Object.isFrozen(bundle.domains), "domain slices 未冻结");
assert.deepEqual(bundle.selectedKinds, REGENERATION_LOCK_KINDS, "默认 bundle 未一次捕获全部 15 类");
for (const reference of references) {
  assert.equal(bundle.snapshots(reference.kind).length, 1, `${reference.kind} 未捕获锁定快照`);
  assert.deepEqual(bundle.ids(reference.kind), [String(reference.id)], `${reference.kind} 未捕获稳定 ID`);
  assert(Object.isFrozen(bundle.snapshots(reference.kind)), `${reference.kind} 快照数组未冻结`);
  assert(Object.isFrozen(bundle.snapshots(reference.kind)[0]), `${reference.kind} 快照未深冻结`);
}

const statesProvinces = bundle.domains["states-provinces"];
assert.deepEqual(
  Object.keys(statesProvinces),
  ["lockedStates", "lockedProvinces", "lockedCities", "lockedRoutes"],
  "states-provinces slice 不精确"
);
assert.equal(statesProvinces.lockedStates, bundle.lockedStates);
assert.equal(statesProvinces.lockedProvinces, bundle.lockedProvinces);
assert.equal(statesProvinces.lockedCities, bundle.lockedCities);
assert.equal(statesProvinces.lockedRoutes, bundle.lockedRoutes);
assert.deepEqual(
  Object.keys(bundle.domains.economy),
  ["lockedMarkets", "lockedDeals"],
  "economy slice 不精确"
);
assert.deepEqual(REGENERATION_CONSTRAINT_DOMAIN_KINDS.economy, ["economy-market", "trade-flow"]);

const cityReference = references.find(reference => reference.kind === "city");
const capturedCityName = bundle.lockedCities[0].name;
map.regenerationLocks = {version: 1, entries: []};
findById(map.settlements.cities, cityReference.id).name = `${capturedCityName}:changed-after-capture`;
assert.equal(bundle.lockedCities[0].name, capturedCityName, "捕获后修改地图基线污染了 bundle");
assert.deepEqual(bundle.ids("city"), [String(cityReference.id)], "捕获后修改锁仓污染了 bundle IDs");
assert.throws(
  () => bundle.assertDomain(map, "cities", "after"),
  error => error?.code === "regeneration_lock_conflict" && error?.details?.reason === "locked_snapshot_changed",
  "直接 assertDomain 未原样外抛锁冲突"
);
assert.throws(
  () => bundle.assertDomain("city", {map, phase: "after"}),
  error => error?.code === "regeneration_lock_conflict",
  "E4 assertDomain 调用形态未原样外抛锁冲突"
);

const compositeMap = generatePlaceholderMap({
  seed: "regeneration-constraint-bundle:composite",
  cellsTarget: 3000,
  heightmapTemplate: "continents"
});
const cities = active(compositeMap.settlements.cities);
const routes = active(compositeMap.settlements.routes);
assert(cities.length > 1 && routes.length > 1, "组合全锁固定图缺少城镇或道路");
compositeMap.regenerationLocks = {
  version: 1,
  entries: [
    ...cities.map(city => ({kind: "city", id: city.id ?? city.i})),
    ...routes.slice(0, -1).map(route => ({kind: "route", id: route.id ?? route.i}))
  ]
};
const partial = captureRegenerationConstraintBundle(compositeMap, {domains: ["cities-routes"]});
assert.equal(partial.isDomainFullyLocked("city"), true, "单域全锁未识别");
assert.equal(partial.isDomainFullyLocked("route"), false, "单域部分锁被误判为全锁");
assert.equal(partial.isDomainFullyLocked("cities-routes"), false, "组合域任一 kind 未全锁时被误跳过");

compositeMap.regenerationLocks.entries.push({
  kind: "route",
  id: routes.at(-1).id ?? routes.at(-1).i
});
const full = captureRegenerationConstraintBundle(compositeMap, {closure: ["cities-routes"]});
assert.equal(full.isDomainFullyLocked("cities-routes"), true, "组合域全部可写 kind 全锁后未识别");
const fullIds = full.ids("route");
compositeMap.regenerationLocks.entries = [];
assert.deepEqual(full.ids("route"), fullIds, "捕获后锁仓变化污染组合 bundle");

const fastWorldMap = generatePlaceholderMap({
  seed: "lock-compound-noop",
  cellsTarget: 2000,
  heightmapTemplate: "continents"
});
const fastWorldReferences = allReferences(fastWorldMap);
assert(fastWorldReferences.length > 10_000, `全锁 fast precheck 未达到万级样本：${fastWorldReferences.length}`);
fastWorldMap.regenerationLocks = {version: 1, entries: fastWorldReferences};
const fastWorldStore = fastWorldMap.regenerationLocks;
const fastWorldStartedAt = performance.now();
assert.equal(isRegenerationConstraintDomainFullyLocked(fastWorldMap, "world"), true, "15 类全锁 world 未被 fast precheck 识别");
const fastWorldMs = performance.now() - fastWorldStartedAt;
assert(fastWorldMs < 200, `15 类全锁 fast precheck 超过 200ms：${fastWorldMs.toFixed(1)}ms`);
assert.equal(fastWorldMap.regenerationLocks, fastWorldStore, "fast precheck 改写了锁仓 owner");
const removedFastReference = fastWorldMap.regenerationLocks.entries.pop();
assert(removedFastReference, "fast precheck 部分锁反例缺少可移除引用");
assert.equal(isRegenerationConstraintDomainFullyLocked(fastWorldMap, "world"), false, "缺少一个活动引用的 world 被误判为全锁");
fastWorldMap.regenerationLocks.entries.push(removedFastReference);

// 对照独立的原始计算，尤其不能漏掉原地改动和同长度替换。
const checkMap = {regenerationLocks: structuredClone(fastWorldStore)};
const checkFingerprint = () => {
  const expected = fingerprintGridTopologyLocks(checkMap);
  assert.equal(regenerationLockFingerprint(checkMap), expected);
  assert.equal(regenerationLockFingerprint(checkMap), expected);
  return expected;
};
const initialFingerprint = checkFingerprint();
const rows = checkMap.regenerationLocks.entries;
rows.reverse();
assert.equal(checkFingerprint(), initialFingerprint);
rows.at(-1).id = 0;
const changedFingerprint = checkFingerprint();
assert.notEqual(changedFingerprint, initialFingerprint);
rows.at(-1).kind = "city";
assert.notEqual(checkFingerprint(), changedFingerprint);
const replaced = checkMap.regenerationLocks.entries = structuredClone(fastWorldStore.entries);
assert.equal(checkFingerprint(), initialFingerprint);
checkMap.regenerationLocks.version++;
assert.notEqual(checkFingerprint(), initialFingerprint);
checkMap.regenerationLocks.version--;
replaced.pop();
assert.notEqual(checkFingerprint(), initialFingerprint);

const appSource = readFileSync(new URL("../app/webgl-generator/src/runtime/app.js", import.meta.url), "utf8");
const worldActionSource = appSource.slice(
  appSource.indexOf("async function applyOceanCurrentWorldRebuildViaAction"),
  appSource.indexOf("function normalizeClimateApiPatch")
);
// 第 365 项取消了整链全锁短路，快速判定只描述输入的覆盖率。
assert.doesNotMatch(worldActionSource, /worldFullyLocked|isRegenerationConstraintDomainFullyLocked|domain-fully-locked/);
assert.match(worldActionSource, /const constraintBundle = captureWorldLockVerifier\(map\);[\s\S]*executeWorkerMapMutation/);
assert.match(worldActionSource, /assertOutput:[^;]*validateFoundationWorkerOutput\(\{task: OCEAN_CURRENT_WORLD_WORKER_TASK, binding, renderBinding, output\}\)/);
assert.match(worldActionSource, /assertCommitted:[^{]*\{\s*assertOceanCurrentWorldIdentity\(state\.map, identity\);\s*constraintBundle\.assertDomain\(state\.map, "world", "after"\);/);

const world = generatePlaceholderMap({seed: "ocean-current-world-worker-browser", cellsTarget: 1000, heightmapTemplate: "continents"});
const samples = sampleReferences(world);
const runs = [];
for (const [mode, entries] of [
  ["unlocked", []],
  ["state-only", samples.filter(ref => ref.kind === "state")],
  ["province-only", samples.filter(ref => ref.kind === "province")],
  ["city-only", samples.filter(ref => ref.kind === "city")],
  ["partial", samples],
  ["full", allReferences(world)]
]) runs.push(await verifyWorld(world, mode, entries));
runs.push(await verifyWorld(fastWorldMap, "full", fastWorldReferences));
const merged = await verifyWorldMerge(world);

async function verifyWorld(source, mode, entries) {
  const input = structuredClone(source);
  input.regenerationLocks = {version: 1, entries: structuredClone(entries)};
  const store = input.regenerationLocks;
  const before = captureRegenerationConstraintBundle(input, {closure: ["world"]});
  const verifier = captureWorldLockVerifier(input);
  assert.deepEqual(verifier.lockedCultures, before.lockedCultures);
  assert.deepEqual(verifier.lockedReligions, before.lockedReligions);
  const identity = snapshotOceanCurrentWorldIdentity(input);
  assert.equal(before.isDomainFullyLocked("world"), mode === "full");
  assert.equal(isRegenerationConstraintDomainFullyLocked(input, "world"), mode === "full");
  assert.equal(before.selectedKinds.reduce((sum, kind) => sum + before.ids(kind).length, 0), entries.length);
  if (mode === "full" || mode === "partial") assert.equal(new Set(entries.map(ref => ref.kind)).size, 15);
  const stages = [];
  const binding = {operationId: "world-test-" + mode};
  const output = await runOceanCurrentWorldWorkerTask({map: input, seed: "different-seed"}, {
    binding,
    report(system) {
      if (OCEAN_CURRENT_WORLD_REBUILD_ORDER.includes(system)) {
        assert.equal(input.regenerationLocks.entries.length, 0, "选址和重算期间不应看到锁仓");
        stages.push(system);
      }
    }
  });
  const result = output.result;
  assert.equal(output.binding, binding);
  assert.equal(result.executed, true);
  assert.equal(result.steps.length, 11);
  assert.deepEqual(stages, OCEAN_CURRENT_WORLD_REBUILD_ORDER);
  assert.deepEqual(result.executionOrder, stages);
  assert.deepEqual(result.steps.map(step => step.system), stages);
  assert(result.steps.every(step => step.executed && step.reason !== "domain-fully-locked"));
  assert.deepEqual(result.staleSystems, []);
  assert.equal(output.replacementMap, input);
  assert.equal(input.regenerationLocks, store);
  assert.deepEqual(input.regenerationLocks.entries, entries);
  before.assertDomain(input, "world", "after");
  verifier.assertDomain(input, "world", "after");
  assertOceanCurrentWorldIdentity(input, identity);
  assert.notDeepEqual(input.grid.cells.temp, source.grid.cells.temp, "锁住对象不能跳过气候重算");
  assert.equal(input.oceanCurrents.seed, "different-seed:currents");
  const currents = active(input.oceanCurrents.currents);
  assert.equal(input.oceanCurrents.metadata.count, currents.length);
  if (mode === "unlocked") assert.notDeepEqual(currents, active(source.oceanCurrents.currents));
  const ids = allReferences(input).map(({kind, id}) => kind + ":" + id);
  const unique = new Set(ids);
  assert.equal(unique.size, ids.length, "合并产生了重复身份");
  for (const ref of entries) assert(unique.has(ref.kind + ":" + ref.id), "锁定身份丢失 " + ref.kind + ":" + ref.id);
  const cities = active(input.settlements.cities);
  assert.equal(input.summary.settlements.cityCount, cities.length);
  assert.equal(input.summary.settlements.routeCount, active(input.settlements.routes).length);
  assert.equal(input.summary.politics.stateCount, active(input.politics.states, true).length);
  assert.equal(input.summary.politics.provinceCount, active(input.politics.provinces, true).length);
  assert.equal(input.summary.economy.deals, active(input.pack.deals).length);
  const lockedMarkets = new Set(before.lockedMarkets.map(market => market.i));
  const lockedDeals = new Set(before.ids("trade-flow"));
  for (const cell of input.pack.cells.i) {
    const from = source.pack.cells.market[cell], to = input.pack.cells.market[cell];
    if (lockedMarkets.has(from) || lockedMarkets.has(to)) assert.equal(to, from, "锁定市场的领地变化 " + cell);
  }
  for (const deal of active(input.pack.deals)) {
    if (lockedDeals.has(String(deal.id ?? deal.i))) continue;
    for (const side of ["seller", "buyer"]) {
      if (deal[side + "Type"] !== "market") continue;
      assert(!lockedMarkets.has(deal[side]), "新交易借用了锁定市场编号");
      assert.equal(input.pack.markets[deal[side]]?.i, deal[side]);
    }
  }
  assert.equal(input.summary.rivers.rivers, active(input.rivers.rivers).length);
  assert.equal(active(input.pack.burgs, true).length, cities.length);
  for (const state of active(input.pack.states, true)) {
    if (state.capital) assert.equal(input.pack.burgs[state.capital]?.state, state.i, "首都编号被异国复用");
  }
  for (const province of active(input.pack.provinces, true)) {
    if (province.burg) assert.equal(input.pack.burgs[province.burg]?.province, province.i, "省会编号被邻省复用");
  }
  if (mode === "state-only") {
    const id = before.lockedStates[0].capital;
    assert.equal(input.pack.burgs[id].cell, source.pack.burgs[id].cell);
    assert.notDeepEqual(input.pack.burgs[id], source.pack.burgs[id], "锁国不得顺带锁城");
  }
  for (const city of cities) {
    const burg = input.pack.burgs[city.burgId];
    assert.equal(burg.cityId, city.id);
    assert.equal(burg.cell, city.packCell);
    assert.equal(input.grid.cells.burg[city.cell], city.id);
    assert.equal(input.pack.cells.burg[city.packCell], city.burgId);
    assert.equal(input.pack.cells.state[city.packCell], city.state);
    assert.equal(input.pack.cells.province[city.packCell], city.province);
    assert.equal(burg.state, city.state);
    assert.equal(burg.province, city.province);
    assert.equal(Boolean(city.capital), input.pack.states[city.state]?.capital === city.burgId);
    assert.equal(Boolean(city.provincial), input.pack.provinces[city.province]?.burg === city.burgId);
    assert.equal(Boolean(burg.capital), Boolean(city.capital));
    assert.equal(Boolean(burg.provincial), Boolean(city.provincial));
  }
  if (mode === "full") {
    const locked = input.oceanCurrents.currents.find(Boolean);
    assert(locked);
    locked.strength += 1;
    assert.throws(() => before.assertDomain(input, "world", "after"), error =>
      error.code === "regeneration_lock_conflict" && error.details.kind === "ocean-current");
    assert.throws(() => verifier.assertDomain(input, "world", "after"), error =>
      error.code === "regeneration_lock_conflict" && error.details.kind === "ocean-current");
  }
  return {mode, locks: entries.length, stages: stages.length, cities: cities.length};
}

const failed = structuredClone(world);
failed.regenerationLocks = {version: 1, entries: samples};
const originalStore = failed.regenerationLocks;
await assert.rejects(runOceanCurrentWorldWorkerTask({map: failed, faultAt: "after:rivers"}), /故障注入/);
assert.equal(failed.regenerationLocks, originalStore, "失败后未归还原锁仓");
assert.deepEqual(originalStore.entries, samples);

console.log(JSON.stringify({
  ok: true,
  capturedKinds: bundle.selectedKinds.length,
  immutable: true,
  exactSlices: ["states-provinces", "economy"],
  compositeFullLock: true,
  merged,
  runs,
  fastWorld: {locks: fastWorldReferences.length, durationMs: Number(fastWorldMs.toFixed(1)), partialRejected: true},
  conflict: "regeneration_lock_conflict"
}, null, 2));

function findById(rows, id) {
  return (rows || []).find(object => String(object?.id ?? object?.i) === String(id));
}
