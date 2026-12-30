#!/usr/bin/env node
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

import {createGenerationSummary, generatePlaceholderMap} from "../app/webgl-generator/src/generator/index.js";
import {regenerateSettlementsWithinPolitics} from "../app/webgl-generator/src/generator/settlements.js";
import {createMapDocument, createMapFeatureGeoJson} from "../app/webgl-generator/src/runtime/map-file-io.js";
import {regenerateMapAttributeForWorker} from "../app/webgl-generator/src/runtime/regeneration-worker-task.js";
import {
  assertLockedRegenerationSnapshots,
  captureLockedRegenerationObjects
} from "../app/webgl-generator/src/runtime/regeneration-lock-protection.js";
import {decodeWebfmgV3Document, encodeWebfmgV3Document} from "../app/webgl-generator/src/runtime/webfmg-v3-container.js";

const options = {
  seed: "regeneration-lock-city-route",
  cellsTarget: 6000,
  graphWidth: 1200,
  graphHeight: 760,
  heightmapTemplate: "continents"
};
const report = {ok: true, full: {}, scoped: {}, routeLockedCity: {}, geographicCoverage: {}, overlap: {}, contract: {}};

testFullRegeneration();
testLegacyRouteMirrorBackfill();
testScopedRegeneration();
testRouteRegenerationPreservesLockedCity();
testLockedCapitalKeepsLandFeatureConnected();
testOverlappingLockedRoutes();
testRestoredRoadOwners();
await testFormalEntryContract();

console.log(JSON.stringify(report, null, 2));

function testFullRegeneration() {
  const map = generatePlaceholderMap(options);
  const provinceAnchors = new Set(activeProvinces(map).map(province => Number(province.burg)));
  const lockedCity = activeCities(map).filter(city => !city.capital && !provinceAnchors.has(Number(city.burgId))).sort((left, right) => right.id - left.id)[0];
  const lockedRoute = activeRoutes(map).filter(route => route.packCells?.length >= 3).sort((left, right) => right.id - left.id)[0];
  assert(lockedCity && lockedRoute, "固定地图缺少可锁定的普通城镇或道路");
  map.regenerationLocks = {
    version: 1,
    entries: [
      {kind: "city", id: lockedCity.id},
      {kind: "route", id: lockedRoute.id}
    ]
  };
  const cityCapture = captureLockedRegenerationObjects(map, "city");
  const routeCapture = captureLockedRegenerationObjects(map, "route");
  const unlockedBefore = JSON.stringify(activeCities(map).filter(city => city.id !== lockedCity.id));

  regenerateSettlementsWithinPolitics(map.grid, map.features, map.politics, map.settlements, map.pack, {
    ...map.options,
    namebases: map.namebases,
    settlementRegenerationSalt: 17,
    routeRegenerationSalt: 17,
    lockedCities: cityCapture.snapshots,
    lockedRoutes: routeCapture.snapshots
  });

  assertLockedRegenerationSnapshots(map, cityCapture);
  assertLockedRegenerationSnapshots(map, routeCapture);
  assert.notEqual(JSON.stringify(activeCities(map).filter(city => city.id !== lockedCity.id)), unlockedBefore, "未锁城镇必须继续发生变化");
  assert.equal(new Set(activeCities(map).map(city => city.id)).size, activeCities(map).length, "新城镇不得复用锁定 city ID");
  assert.equal(new Set(activeCities(map).map(city => city.burgId)).size, activeCities(map).length, "新城镇不得复用锁定 burg ID");
  assertStateCapitalMirrors(map);
  for (const [path, values] of [["settlements.cities", map.settlements.cities], ["pack.burgs", map.pack.burgs], ["pack.routes", map.pack.routes]]) {
    assertDenseArray(values, `${path} 不得因保留高编号锁定对象产生 hole`);
  }
  const summary = createGenerationSummary(
    map.options,
    map.grid,
    map.features,
    map.climate,
    map.society,
    map.politics,
    map.settlements,
    map.markers,
    map.pack,
    map.rivers,
    map.layers,
    map.military,
    map.zones,
    map.economy,
    map.diplomacy
  );
  assert(summary.settlements.sampleCities.every(city => Number.isInteger(city.id)), "生成摘要不得把显式 null 占位当作城镇读取");
  const featureGeoJson = createMapFeatureGeoJson(map, {layers: {city: true}});
  assert.equal(featureGeoJson.features.filter(feature => feature.properties?.layer === "city").length, activeCities(map).length, "GeoJSON 城镇导出不得读取显式 null 占位");
  const raw = encodeWebfmgV3Document(createMapDocument(map, map.options));
  const roundTrip = decodeWebfmgV3Document(raw).map;
  for (const [path, values] of [["settlements.cities", roundTrip.settlements.cities], ["pack.burgs", roundTrip.pack.burgs], ["pack.routes", roundTrip.pack.routes]]) {
    assertDenseArray(values, `${path} 紧凑保存往返后不得出现 hole`);
  }
  report.full = {
    lockedCity: lockedCity.id,
    lockedBurg: lockedCity.burgId,
    lockedRoute: lockedRoute.id,
    cities: activeCities(map).length,
    routes: activeRoutes(map).length,
    compactBytes: raw.byteLength
  };
}

function testLegacyRouteMirrorBackfill() {
  const map = generatePlaceholderMap({...options, seed: `${options.seed}:legacy-route-mirror`});
  const route = activeRoutes(map).find(item => item.packCells?.length >= 3);
  assert(route, "旧图镜像用例缺少道路");
  const mirror = map.pack.routes[route.id];
  delete mirror.from;
  delete mirror.to;
  delete mirror.fromProvincial;
  delete mirror.toProvincial;
  delete mirror.administrativePriority;
  mirror.feature = Number(route.feature || 0) + 100;
  map.regenerationLocks = {version: 1, entries: [{kind: "route", id: route.id}]};
  const capture = captureLockedRegenerationObjects(map, "route");
  const routeBefore = clone(route);

  regenerateSettlementsWithinPolitics(map.grid, map.features, map.politics, map.settlements, map.pack, {
    ...map.options,
    namebases: map.namebases,
    settlementRegenerationSalt: 19,
    routeRegenerationSalt: 19,
    lockedRoutes: capture.snapshots
  });

  assertLockedRegenerationSnapshots(map, capture);
  assert.deepEqual(activeRoutes(map).find(item => item.id === route.id), routeBefore, "旧图锁路对象不得因镜像字段补齐而改变");
  report.legacyMirror = {lockedRoute: route.id, backfilled: true};
}

function testScopedRegeneration() {
  const map = generatePlaceholderMap({...options, seed: `${options.seed}:scoped`});
  const provinceAnchors = new Set(activeProvinces(map).map(province => Number(province.burg)));
  const target = activeStates(map).find(state =>
    activeCities(map).some(city => Number(city.state) === Number(state.i) && !city.capital && !provinceAnchors.has(Number(city.burgId)))
  );
  assert(target, "固定地图缺少可局部重生成的国家");
  const scope = {kind: "state", id: Number(target.i)};
  const candidates = activeCities(map).filter(city => cityInScope(map, city, scope) && !city.capital && !provinceAnchors.has(Number(city.burgId)));
  const lockedCity = candidates[0];
  assert(lockedCity && candidates.length > 1, "目标国家缺少锁定与未锁对照城镇");
  map.regenerationLocks = {version: 1, entries: [{kind: "city", id: lockedCity.id}]};
  const capture = captureLockedRegenerationObjects(map, "city");
  const outsideBefore = activeCities(map).filter(city => !cityInScope(map, city, scope)).map(clone);
  const unlockedBefore = candidates.slice(1).map(clone);

  regenerateSettlementsWithinPolitics(map.grid, map.features, map.politics, map.settlements, map.pack, {
    ...map.options,
    namebases: map.namebases,
    settlementRegenerationSalt: 23,
    routeRegenerationSalt: 23,
    settlementScope: scope,
    lockedCities: capture.snapshots
  });

  assertLockedRegenerationSnapshots(map, capture);
  assert.deepEqual(activeCities(map).filter(city => !cityInScope(map, city, scope)), outsideBefore, "局部重生成改写了范围外城镇");
  assert(
    unlockedBefore.some(before => JSON.stringify(map.settlements.cities[before.id]) !== JSON.stringify(before)),
    "范围内未锁城镇必须继续发生变化"
  );
  report.scoped = {stateId: scope.id, lockedCity: lockedCity.id, outside: outsideBefore.length, unlocked: unlockedBefore.length};
}

function testRouteRegenerationPreservesLockedCity() {
  const map = generatePlaceholderMap({...options, seed: `${options.seed}:route-city`});
  const city = activeCities(map).find(item => !item.capital && !item.provincial && !item.port);
  const alternateProvince = activeProvinces(map).find(province => Number(province.i) !== Number(city?.province));
  assert(city && alternateProvince, "路线锁城用例缺少普通城镇或替代省份");
  city.province = Number(alternateProvince.i);
  map.pack.burgs[city.burgId].province = Number(alternateProvince.i);
  map.regenerationLocks = {version: 1, entries: [{kind: "city", id: city.id}]};
  const capture = captureLockedRegenerationObjects(map, "city");
  const routesBefore = JSON.stringify(activeRoutes(map));

  const result = regenerateMapAttributeForWorker(map, "routes");

  assert.equal(result.executed, true, "存在锁定城镇时路线重生成仍应执行");
  assertLockedRegenerationSnapshots(map, capture);
  assert.notEqual(JSON.stringify(activeRoutes(map)), routesBefore, "未锁道路必须继续发生变化");
  report.routeLockedCity = {
    cityId: city.id,
    preservedProvince: city.province,
    packProvince: Number(map.pack.cells.province[city.packCell]),
    routes: activeRoutes(map).length
  };
}

function testLockedCapitalKeepsLandFeatureConnected() {
  const map = generatePlaceholderMap({...options, seed: `${options.seed}:locked-capital-coverage`});
  const capitalGroups = new Map();
  for (const city of activeCities(map).filter(item => item.capital)) {
    const burg = map.pack.burgs?.[city.burgId];
    const feature = Number(map.pack.cells.f?.[burg?.cell]) || 0;
    if (!feature || Number(map.pack.cells.h?.[burg.cell]) < 20) continue;
    if (!capitalGroups.has(feature)) capitalGroups.set(feature, []);
    capitalGroups.get(feature).push({city, burg});
  }
  const target = [...capitalGroups.entries()]
    .map(([feature, capitals]) => ({feature, capitals}))
    .find(item => item.capitals.length >= 2 && activeRoutes(map).some(route => route.type === "road" && Number(route.feature) === item.feature));
  assert(target, "固定地图缺少多首都且已有干道的陆地要素");

  const lockedCity = target.capitals[0].city;
  map.regenerationLocks = {version: 1, entries: [{kind: "city", id: lockedCity.id}]};
  const capture = captureLockedRegenerationObjects(map, "city");
  const result = regenerateMapAttributeForWorker(map, "routes");

  assert.equal(result.executed, true, "锁定首都所在大陆的路线重生成仍应执行");
  assertLockedRegenerationSnapshots(map, capture);
  const featureRoads = activeRoutes(map).filter(route => route.type === "road" && Number(route.feature) === target.feature);
  assert(featureRoads.length > 0, `锁定首都不得让陆地要素 ${target.feature} 的干道整片归零`);
  const roadCells = new Set(featureRoads.flatMap(route => route.packCells || []));
  const untouchedCapitals = target.capitals.filter(({burg}) => !roadCells.has(Number(burg.cell)));
  const landRoutes = activeRoutes(map).filter(route => ["road", "trail"].includes(route.type));
  const edges = new Map();
  for (const route of landRoutes) {
    const cells = route.packCells || [];
    for (let i = 1; i < cells.length; i++) {
      const a = Number(cells[i - 1]);
      const b = Number(cells[i]);
      if (!edges.has(a)) edges.set(a, new Set());
      if (!edges.has(b)) edges.set(b, new Set());
      edges.get(a).add(b);
      edges.get(b).add(a);
    }
  }
  const reachable = new Set(roadCells);
  const queue = [...roadCells];
  for (let i = 0; i < queue.length; i++) for (const neighbor of edges.get(queue[i]) || []) {
    if (!reachable.has(neighbor)) { reachable.add(neighbor); queue.push(neighbor); }
  }
  const coverage = target.capitals.map(({city, burg}) => ({
    cityId: city.id,
    locked: city.id === lockedCity.id,
    currentCapital: Boolean(map.settlements.cities.find(item => item?.id === city.id)?.capital),
    access: roadCells.has(Number(burg.cell)) ? "trunk" : reachable.has(Number(burg.cell)) ? "branch" : "unreachable"
  }));
  console.log(JSON.stringify({capitalCoverage: coverage}));
  // 生成时锁城不可见。归还后这张图上的锁首都与干道之间有可达的陆路。
  assert.notEqual(coverage.find(item => item.locked)?.access, "unreachable", "并回后锁定首都没有接入路网");
  assert.equal(coverage.filter(item => !item.locked && item.currentCapital && item.access === "unreachable").length, 0,
    `陆地要素 ${target.feature} 的未锁首都必须接入当前路网`);
  report.geographicCoverage = {
    feature: target.feature,
    lockedCity: lockedCity.id,
    targetCapitals: target.capitals.length,
    featureRoads: featureRoads.length,
    untouchedCapitals: untouchedCapitals.length
  };
}

function testRestoredRoadOwners() {
  const map = generatePlaceholderMap({...options, seed: "stage-2-1", cellsTarget: 10000});
  const control = clone(map);
  const locked = activeRoutes(map).filter(r => r.type === "road").slice(0, 3);
  assert.equal(locked.length, 3);
  assert.equal(locked[0].id, 0);
  const mirrors = locked.map(route => clone(map.pack.routes[route.id]));
  map.regenerationLocks = {version: 1, entries: locked.map(({id}) => ({kind: "route", id}))};
  const capture = captureLockedRegenerationObjects(map, "route");
  regenerateMapAttributeForWorker(control, "routes");
  regenerateMapAttributeForWorker(map, "routes");
  assertLockedRegenerationSnapshots(map, capture);
  const routes = activeRoutes(map);
  assert.deepEqual(locked.map(route => map.pack.routes[route.id]), mirrors);
  const paths = new Set(routes.map(route => JSON.stringify([route.type, route.packCells])));
  for (const route of activeRoutes(control)) {
    assert(paths.has(JSON.stringify([route.type, route.packCells])), "归还锁路意外覆盖了刚生成的路段");
  }
  const edges = new Set();
  for (const r of routes) {
    assert.equal(map.settlements.routes[r.id], r);
    assert.equal(map.pack.routes[r.id].i, r.id);
    assert.deepEqual(map.pack.routes[r.id].points.map(p => p[2]), r.packCells);
    for (let i = 1; i < r.packCells.length; i++) {
      const a = r.packCells[i - 1], b = r.packCells[i];
      edges.add([a, b, r.id].join());
      edges.add([b, a, r.id].join());
      assert.notEqual(map.pack.cells.routes[a]?.[b], undefined);
    }
  }
  for (const [a, links] of Object.entries(map.pack.cells.routes)) {
    for (const [b, id] of Object.entries(links)) {
      assert(edges.has([a, b, id].join()), `边 ${a}-${b} 错指道路 #${id}`);
      assert.equal(map.pack.cells.routes[b][a], id);
    }
  }
  assert.equal(map.settlements.metadata.routes, routes.length);
  assert.equal(map.summary.settlements.routeCount, routes.length);
  assert.equal(map.settlements.metadata.routeSegments, routes.reduce((n, route) => n + route.packCells.length - 1, 0));
}

function testOverlappingLockedRoutes() {
  const map = generatePlaceholderMap({...options, seed: `${options.seed}:overlap`});
  const route = activeRoutes(map).find(item => item.packCells?.length >= 3);
  assert(route, "共享边地图缺少道路");
  const duplicate = {...clone(route), id: Math.max(...activeRoutes(map).map(item => item.id)) + 100};
  const owner = map.pack.cells.routes[route.packCells[0]][route.packCells[1]];
  regenerateSettlementsWithinPolitics(map.grid, map.features, map.politics, map.settlements, map.pack, {
    ...map.options,
    settlementRegenerationSalt: 29,
    routeRegenerationSalt: 29,
    lockedRoutes: [clone(route), duplicate]
  });
  assert.deepEqual(activeRoutes(map).find(item => item.id === route.id), route, "共享边的原锁路必须保留");
  assert.deepEqual(activeRoutes(map).find(item => item.id === duplicate.id), duplicate, "共享边的第二条锁路必须保留");
  assert.equal(map.pack.cells.routes[route.packCells[0]][route.packCells[1]], owner, "共享边必须保留既有镜像所有者");
  report.overlap = {routeIds: [route.id, duplicate.id], owner};
}

async function testFormalEntryContract() {
  const [appSource, packageSource] = await Promise.all([
    readFile(new URL("../app/webgl-generator/src/runtime/app.js", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8")
  ]);
  assert.match(appSource, /function regenerateRoutes[\s\S]*allRegenerationObjectsLocked\(map, OBJECT_KIND\.ROUTE[\s\S]*captureLockedRegenerationObjects\(map, OBJECT_KIND\.ROUTE\)[\s\S]*lockedCities: cityLocks\.snapshots,[\s\S]*lockedRoutes: routeLocks\.snapshots[\s\S]*assertLockedRegenerationSnapshots\(map, routeLocks\)/);
  assert.match(appSource, /function regenerateCities[\s\S]*allRegenerationObjectsLocked\(map, OBJECT_KIND\.CITY[\s\S]*captureLockedRegenerationObjects\(map, OBJECT_KIND\.CITY\)[\s\S]*lockedCities: cityLocks\.snapshots,[\s\S]*lockedRoutes: routeLocks\.snapshots[\s\S]*assertLockedRegenerationSnapshots\(map, cityLocks\)/);
  assert.match(appSource, /function regenerateMapAttributeViaApi[\s\S]*executeMapSnapshotTransaction/);
  assert.match(packageSource, /regress:regeneration-lock-route-generator/);
  report.contract = {formalEntry: "generate.regenerate", transaction: "executeMapSnapshotTransaction", routeGeneratorGate: true};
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

function activeRoutes(map) {
  return (map.settlements?.routes || []).filter(Boolean);
}

function cityInScope(map, city, scope) {
  if (scope.kind === "state") return Number(city.state) === scope.id;
  return Number(city.province) === scope.id || Number(map.pack.cells.province?.[city.packCell]) === scope.id;
}

function clone(value) {
  return structuredClone(value);
}

function assertDenseArray(values, message) {
  for (let index = 0; index < values.length; index++) assert(Object.hasOwn(values, index), `${message}：index ${index}`);
}

function assertStateCapitalMirrors(map) {
  const cities = activeCities(map);
  for (const state of activeStates(map)) {
    const stateCities = cities.filter(city => Number(city.state) === Number(state.i));
    const capitals = stateCities.filter(city => city.capital);
    if (!stateCities.length) {
      assert.equal(Number(state.capital || 0), 0, `空国家 ${state.i} 不得保留悬空首都`);
      assert.equal(Number(map.pack.states?.[state.i]?.capital || 0), 0, `空国家 ${state.i} 的 pack 镜像不得保留悬空首都`);
      continue;
    }
    assert.equal(capitals.length, 1, `国家 ${state.i} 必须恰好有一个首都`);
    const capital = capitals[0];
    assert.equal(Number(state.capital), Number(capital.burgId), `国家 ${state.i} 的 politics 首都镜像失配`);
    assert.equal(Number(map.pack.states?.[state.i]?.capital), Number(capital.burgId), `国家 ${state.i} 的 pack 首都镜像失配`);
    assert.equal(Boolean(map.pack.burgs?.[capital.burgId]?.capital), true, `国家 ${state.i} 的 burg 首都标记失配`);
  }
}
