#!/usr/bin/env node
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

import {generatePlaceholderMap} from "../app/webgl-generator/src/generator/index.js";
import {ensureLabelStore} from "../app/webgl-generator/src/runtime/label-edit-commands.js";
import {runRegenerationWorkerTask} from "../app/webgl-generator/src/runtime/regeneration-worker-task.js";
import {regenerateProvincesForStates} from "../app/webgl-generator/src/runtime/state-topology-commands.js";

const options = {
  seed: "scoped-regeneration-regression",
  cellsTarget: 6000,
  graphWidth: 1200,
  graphHeight: 760,
  heightmapTemplate: "continents"
};
const report = {ok: true, provinces: {}, citiesByState: {}, citiesByProvince: {}};

testProvinceScope();
await testCityScope("state");
await testCityScope("province");
await testDisplacedSeats();
await testUiAndApiContract();

console.log(JSON.stringify(report, null, 2));

function testProvinceScope() {
  const map = generatePlaceholderMap(options);
  const state = activeStates(map).find(item => activeCities(map).some(city => Number(city.state) === Number(item.i)));
  assert(state, "固定样本缺少可局部重设省份的国家");
  const stateId = Number(state.i);
  const outsideBefore = activeProvinces(map)
    .filter(province => Number(province.state) !== stateId)
    .map(provinceSnapshot);
  const outsideCellsBefore = Array.from(map.pack.cells.province, (provinceId, cell) => Number(map.pack.cells.state[cell]) === stateId ? null : Number(provinceId));
  const oldProvinceIds = activeProvinces(map).filter(province => Number(province.state) === stateId).map(province => Number(province.i));
  const riversRef = map.rivers.rivers;
  const riverItemRefs = [...riversRef];
  const riversBefore = JSON.stringify(riversRef);
  const routesRef = map.pack.routes;
  const routeItemRefs = [...routesRef];
  const routesBefore = JSON.stringify(routesRef);

  const result = regenerateProvincesForStates(map, [stateId]);
  assert(result.provinceIds.length > 0, "局部重设没有生成新省份");
  assert(result.provinceIds.every(id => !oldProvinceIds.includes(id)), "局部重设复用了应冻结的旧省份编号");
  assert(oldProvinceIds.every(id => map.politics.provinces[id]?.removed), "目标国家旧省份没有全部进入墓碑状态");
  assert.deepEqual(
    activeProvinces(map).filter(province => Number(province.state) !== stateId).map(provinceSnapshot),
    outsideBefore,
    "局部重设省份改写了目标国家外的省份记录"
  );
  assert.deepEqual(
    Array.from(map.pack.cells.province, (provinceId, cell) => Number(map.pack.cells.state[cell]) === stateId ? null : Number(provinceId)),
    outsideCellsBefore,
    "局部重设省份改写了目标国家外的单元格归属"
  );
  assert(result.riverBoundaries?.model?.candidates > 0, "局部重设没有返回逐河结构化诊断");
  assert.equal(result.riverBoundaries.model.rivers.length, result.riverBoundaries.model.candidates);
  assert.equal(map.politics.metadata.riverBoundaries.candidates, result.riverBoundaries.model.candidates);
  assert.equal(Object.hasOwn(map.politics.metadata.riverBoundaries, "rivers"), false, "持久 metadata 不得重复逐河大数组");
  assert.equal(map.rivers.rivers, riversRef, "局部重设替换了 canonical 河流数组");
  assert.deepEqual(map.rivers.rivers, riverItemRefs, "局部重设替换了 canonical 河流对象");
  assert.equal(JSON.stringify(map.rivers.rivers), riversBefore, "局部重设改写了 canonical 河网");
  assert.equal(map.pack.routes, routesRef, "局部重设替换了道路数组");
  assert.deepEqual(map.pack.routes, routeItemRefs, "局部重设替换了道路对象");
  assert.equal(JSON.stringify(map.pack.routes), routesBefore, "局部重设改写了道路数据");

  const repeatedMap = generatePlaceholderMap(options);
  const repeated = regenerateProvincesForStates(repeatedMap, [stateId]);
  assert.equal(repeated.riverBoundaries.model.checksum, result.riverBoundaries.model.checksum, "同 seed 河障 checksum 不确定");
  assert.deepEqual(Array.from(repeatedMap.pack.cells.province), Array.from(map.pack.cells.province), "同 seed 局部重分省结果不确定");
  report.provinces = {
    stateId,
    oldProvinceIds,
    newProvinceIds: result.provinceIds,
    riverBoundaries: {
      candidates: result.riverBoundaries.model.candidates,
      strong: result.riverBoundaries.model.strong,
      checksum: result.riverBoundaries.model.checksum,
      adoptionRate: result.riverBoundaries.provinces.adoptionRate
    }
  };
}

async function testCityScope(kind) {
  const map = generatePlaceholderMap({...options, seed: `${options.seed}:${kind}`});
  const provinceAnchors = new Set(activeProvinces(map).map(province => Number(province.burg)));
  const candidates = kind === "state" ? activeStates(map) : activeProvinces(map);
  const target = candidates.find(item => {
    const id = Number(item.i);
    return activeCities(map).some(city => cityInScope(map, city, {kind, id}) && !city.capital && !provinceAnchors.has(Number(city.burgId)));
  });
  assert(target, `固定样本缺少可按${kind === "state" ? "国家" : "省份"}重设的普通城镇`);
  const scope = {kind, id: Number(target.i)};
  const inside = m => activeCities(m).filter(city => cityInScope(m, city, scope));
  const outside = m => activeCities(m).filter(city => !cityInScope(m, city, scope));
  const anchors = inside(map).filter(city => city.capital || provinceAnchors.has(city.burgId));
  const towns = inside(map).filter(city => !anchors.includes(city));
  assert(anchors.some(city => city.capital && city.id === 0) && towns.length > 1);
  const legacy = outside(map).find(city => city.state > 1 && city.province && !city.capital && !city.provincial);
  const other = outside(map).find(city => city.capital);
  assert(legacy && other);
  for (const rows of [map.pack, map.politics]) {
    delete rows.states[legacy.state].civilizationProfile;
    delete rows.provinces[legacy.province].urban;
  }
  delete legacy.province;
  delete map.pack.burgs[legacy.burgId].province;
  delete map.pack.burgs[legacy.burgId].provincial;
  map.pack.burgs[other.burgId].provincial = Number(other.provincial);
  for (const city of [...inside(map), legacy]) {
    city.name = map.pack.burgs[city.burgId].name = `玩家手改城镇-${city.id}`;
    if (city.capital) for (const rows of [map.politics, map.pack]) rows.states[city.state].capitalName = city.name;
  }
  const labels = ensureLabelStore(map);
  labels.hidden.city = [...inside(map), legacy, other].map(city => city.id);
  labels.hidden.province = [other.province];
  const outsideBefore = cityPairs(map, outside(map));
  const outsidePolitics = m => [m.politics, m.pack].map(rows => ({
    states: rows.states.filter(state => state?.i && state.i !== (kind === "state" ? scope.id : target.state)),
    provinces: rows.provinces.filter(p => p?.i && (kind === "state" ? p.state : p.i) !== scope.id)
  }));

  async function rebuild(source, locked = []) {
    const copy = structuredClone(source);
    copy.regenerationLocks = {version: 1, entries: locked.map(({id}) => ({kind: "city", id}))};
    const beforeLocks = structuredClone(copy.regenerationLocks);
    const {result} = await runRegenerationWorkerTask({map: copy, kind: "cities", options: {scope: kind, [kind + "Id"]: scope.id}});
    assert.equal(result.executed, true);
    assert.equal(result.details.replacementMode, "from-empty");
    assert.equal(result.details.marineCities, 0);
    assert.equal(copy.metadata.regeneration.cities, 1);
    const lockIds = new Set(locked.map(city => city.id));
    const generated = inside(copy).filter(city => !lockIds.has(city.id));
    assert.equal(result.details.checkedCities, generated.length);
    for (const city of generated) {
      assert(copy.pack.cells.h[city.packCell] >= 20 && copy.grid.cells.h[city.cell] >= 20);
      assert(Number.isFinite(city.x) && Number.isFinite(city.y));
      assert.equal(copy.pack.cells[kind][city.packCell], scope.id);
      assert(!city.name.startsWith("玩家手改城镇-"), "未锁旧城镇泄漏到重建结果");
    }
    assert.deepEqual(copy.regenerationLocks, beforeLocks);
    assert.deepEqual(cityPairs(copy, locked.map(city => copy.settlements.cities[city.id])), cityPairs(map, locked), "锁城或 burg 原像改变");
    assert.deepEqual(cityPairs(copy, outside(copy)), outsideBefore, "范围外城镇或 burg 改变");
    assert.deepEqual(outsidePolitics(copy), outsidePolitics(map), "范围外政区记录改变");
    for (const layer of ["pack", "grid"]) for (const field of ["state", "province"]) {
      assert.deepEqual(copy[layer].cells[field], map[layer].cells[field]);
    }
    const cleared = new Set(inside(source).filter(city => !lockIds.has(city.id)).map(city => city.id));
    assert.deepEqual(copy.labels.hidden.city, labels.hidden.city.filter(id => !cleared.has(id)));
    assert.deepEqual(copy.labels.hidden.province, labels.hidden.province);
    assert.equal(copy.labels.metadata.hidden, copy.labels.hidden.city.length + 1);
    assertSettlementIntegrity(copy);
    return copy;
  }

  // 同一底图与扰动，显式清空旧目标后必须得到完全相同的重建结果，包括行政中心。
  const unlocked = await rebuild(map);
  const empty = structuredClone(map);
  for (const city of inside(empty)) {
    empty.settlements.cities[city.id] = null;
    empty.pack.burgs[city.burgId] = null;
    empty.grid.cells.burg[city.cell] = -1;
    empty.pack.cells.burg[city.packCell] = 0;
    for (const rows of [empty.pack, empty.politics]) {
      if (city.capital) Object.assign(rows.states[city.state], {capital: 0, capitalName: ""});
      if (city.provincial) rows.provinces[city.province].burg = 0;
    }
  }
  const control = await rebuild(empty);
  assert.deepEqual(cityPairs(unlocked, inside(unlocked)), cityPairs(control, inside(control)));
  assert.deepEqual(unlocked.politics.states, control.politics.states);
  assert.deepEqual(unlocked.politics.provinces, control.politics.provinces);

  const mixed = await rebuild(map, [...anchors, towns[0], other, legacy]);
  assert.deepEqual(inside(mixed).filter(city => city.capital || city.provincial).map(citySnapshot),
    anchors.map(citySnapshot), "局部重设城镇改写了显式锁定的首都或省会锚点");
  assert(inside(mixed).some(city => !city.name.startsWith("玩家手改城镇-")), "未锁城镇没有发生变化");
  const all = await rebuild(map, inside(map));
  const replaceableBefore = towns.map(citySnapshot);
  const replaceableAfter = towns.map(city => citySnapshot(all.settlements.cities[city.id]));
  assert.deepEqual(replaceableAfter.map(city => city.id), replaceableBefore.map(city => city.id), "局部重设城镇没有保留锁定的 city 编号");
  assert.deepEqual(replaceableAfter.map(city => city.burgId), replaceableBefore.map(city => city.burgId), "局部重设城镇没有保留锁定的 burg 编号");
  assert(inside(unlocked).some(city => !city.capital && !city.provincial && !towns.some(old => old.name === city.name)), "无锁重设没有产生可观察的普通城镇变化");

  report[kind === "state" ? "citiesByState" : "citiesByProvince"] = {
    scope, before: inside(map).length, rebuilt: inside(unlocked).length, preservedOutside: outsideBefore.length,
    lockedAnchors: anchors.map(city => city.id), lockedTown: towns[0].id, mixed: inside(mixed).length
  };
}

async function testDisplacedSeats() {
  // 新的省会候选与锁定普通城镇同格，或候选编号被范围外锁定首都取回。
  for (const [suffix, scope, target, cityId] of [[0, "state", 1, 34], [2, "province", 3, 0]]) {
    const map = generatePlaceholderMap({...options, seed: "scoped-further-" + suffix, cellsTarget: 3000});
    const city = map.settlements.cities[cityId];
    assert.equal(city.capital, scope === "province");
    assert.equal(city.province === 3, scope === "state");
    const locked = structuredClone(cityPairs(map, [city]));
    map.regenerationLocks = {version: 1, entries: [{kind: "city", id: cityId}]};
    const {result} = await runRegenerationWorkerTask({map, kind: "cities", options: {scope, [scope + "Id"]: target}});
    assert.equal(result.executed, true);
    assert.deepEqual(cityPairs(map, [map.settlements.cities[cityId]]), locked);
    assert.notEqual(map.politics.provinces[3].burg, city.burgId, "临时省会引用误指向锁城");
    assertSettlementIntegrity(map);
  }
}

function cityPairs(map, cities) {
  return cities.map(city => [city, map.pack.burgs[city.burgId]]);
}

function assertSettlementIntegrity(map) {
  const grid = new Array(map.grid.points.length).fill(-1);
  const pack = new Array(map.pack.cells.i.length).fill(0);
  const cities = activeCities(map);
  assert.equal(cities.length, map.pack.burgs.filter(burg => burg?.i && !burg.removed).length, "存在孤立 burg");
  assert.equal(cities.length, map.settlements.metadata.cities);
  for (const city of cities) {
    const burg = map.pack.burgs[city.burgId];
    assert.equal(map.settlements.cities[city.id], city);
    assert.equal(burg.i, city.burgId);
    assert.equal(burg.cityId, city.id);
    assert.equal(burg.cell, city.packCell);
    assert.equal(map.pack.cells.g[city.packCell], city.cell);
    assert.equal(grid[city.cell], -1, "新生成城镇重复占用 Grid");
    assert.equal(pack[city.packCell], 0, "新生成城镇重复占用 Pack");
    grid[city.cell] = city.id;
    pack[city.packCell] = city.burgId;
    for (const rows of [map.pack, map.politics]) {
      assert.equal(Boolean(city.capital), rows.states[city.state]?.capital === city.burgId);
      assert.equal(Boolean(city.provincial), rows.provinces[city.province]?.burg === city.burgId);
    }
    assert.equal(Boolean(burg.capital), Boolean(city.capital));
    assert.equal(Boolean(burg.provincial), Boolean(city.provincial));
  }
  assert.deepEqual(Array.from(map.grid.cells.burg), grid);
  assert.deepEqual(Array.from(map.pack.cells.burg), pack);
  for (const state of activeStates(map)) assert.equal(map.pack.burgs[state.capital]?.state, state.i);
  for (const p of activeProvinces(map)) {
    const burg = map.pack.burgs[p.burg];
    assert.equal(burg?.province, p.i);
    assert.equal(burg.cell, p.center);
    assert.equal(map.pack.cells.g[p.center], p.gridCenter);
  }
}

async function testUiAndApiContract() {
  const [controlSource, appSource, workerSource] = await Promise.all([
    readFile(new URL("../app/webgl-generator/src/ui/vue/components/ControlPanel.vue", import.meta.url), "utf8"),
    readFile(new URL("../app/webgl-generator/src/runtime/app.js", import.meta.url), "utf8"),
    readFile(new URL("../app/webgl-generator/src/runtime/regeneration-worker-task.js", import.meta.url), "utf8")
  ]);
  assert.match(controlSource, /label="重设范围"[\s\S]*label="目标国家"[\s\S]*label="目标省份"/, "控制面板缺少局部重设范围与目标选择器");
  assert.match(controlSource, /data-regeneration-scope[\s\S]*data-regeneration-state-id[\s\S]*data-regeneration-province-id/, "重设按钮没有携带范围参数");
  assert.match(controlSource, /@click="requestRegeneration"[\s\S]*webglGeneratorApi\?\.generate\?\.regenerate[\s\S]*confirm: true,[\s\S]*stateId:[\s\S]*provinceId:/, "控制面板没有通过公开 API 把局部范围传给运行时");
  assert.match(appSource, /normalizeRegenerationScope\(state\.map, targetKind, options\)/, "公开 API 没有校验局部重设范围");
  for (const source of [appSource, workerSource]) {
    assert.match(source, /regenerateProvincesForStates\(map, \[scope\.id\]\)/, "省份重设没有走国家范围核心路径");
    const call = source.match(/function regenerateCities\([\s\S]*?regenerateSettlementsWithinPolitics\(([^;]+)\);/)?.[1];
    assert.match(call, /settlementScope,[^;]*lockedCities: cityLocks\.snapshots,[^;]*reassessProvincialCapitals: true/, "城镇重设没有传递范围、锁或重评省会");
  }
}

function activeStates(map) {
  return (map.politics?.states || []).filter(state => state?.i && !state.removed);
}

function activeProvinces(map) {
  return (map.politics?.provinces || []).filter(province => province?.i && !province.removed);
}

function activeCities(map) {
  return (map.settlements?.cities || []).filter(city => city && !city.removed);
}

function cityInScope(map, city, scope) {
  if (scope.kind === "state") return Number(city.state) === scope.id;
  return Number(city.province) === scope.id || Number(map.pack.cells.province?.[city.packCell]) === scope.id;
}

function provinceSnapshot(province) {
  return {
    id: Number(province.i),
    state: Number(province.state),
    center: Number(province.center),
    burg: Number(province.burg),
    name: province.name,
    fullName: province.fullName,
    cells: Number(province.cells)
  };
}

function citySnapshot(city) {
  return {
    id: Number(city.id),
    burgId: Number(city.burgId),
    name: city.name,
    packCell: Number(city.packCell),
    cell: Number(city.cell),
    x: Number(city.x),
    y: Number(city.y),
    state: Number(city.state),
    province: Number(city.province),
    capital: Boolean(city.capital),
    provincial: Boolean(city.provincial),
    population: Number(city.population)
  };
}
