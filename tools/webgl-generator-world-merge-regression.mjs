import assert from "node:assert/strict";
import {generatePlaceholderMap} from "../app/webgl-generator/src/generator/index.js";
import {inspectProvincialCapitalReassessment} from "../app/webgl-generator/src/generator/provincial-capitals.js";
import {refreshPoliticalEconomicPower} from "../app/webgl-generator/src/generator/economy.js";
import {runOceanCurrentWorldWorkerTask} from "../app/webgl-generator/src/runtime/ocean-current-world-worker-task.js";
import {captureRegenerationConstraintBundle} from "../app/webgl-generator/src/runtime/regeneration-constraint-bundle.js";
import {resolveObject} from "../app/webgl-generator/src/runtime/object-resolver.js";
import {createSyncCityOwnerToCellCommand} from "../app/webgl-generator/src/runtime/city-edit-commands.js";
import {inspectRemainingRuleAction, REMAINING_RULE_ACTION} from "../app/webgl-generator/src/runtime/remaining-rule-inspectors.js";
import {inspectWorldMergeConflicts} from "../app/webgl-generator/src/runtime/world-merge-diagnostics.js";
import {marketLocateObject, queryTradeDeals} from "../app/webgl-generator/src/ui/economy-trade-query.js";
import {normalizeMapForRuntimeAdoption} from "../app/webgl-generator/src/runtime/map-runtime-adoption.js";
import {active, allReferences} from "./webgl-generator-world-lock-fixture.mjs";

const round = (n, scale = 100) => Math.round(n * scale) / scale;

function checkStatistics(map, entries) {
  const {pack} = map, c = pack.cells;
  const locked = kind => new Set(entries.filter(e => e.kind === kind).map(e => e.id));
  const protectedStateIds = locked("state"), protectedProvinceIds = locked("province");
  const taxes = new Map();
  for (const deal of active(pack.deals)) {
    const id = deal.sellerType === "burg" ? deal.seller : pack.markets[deal.seller]?.centerBurgId;
    const state = c.state[pack.burgs[id]?.cell];
    taxes.set(state, round((taxes.get(state) || 0) + (deal.tax || 0), 1000));
  }
  const view = {...pack, states: structuredClone(pack.states), provinces: structuredClone(pack.provinces),
    burgs: pack.burgs.map(b => b?.i ? {...b, state: c.state[b.cell], province: c.province[b.cell]} : b)};
  refreshPoliticalEconomicPower(view, {protectedStateIds, protectedProvinceIds});
  for (const [kind, protectedIds] of [["state", protectedStateIds], ["province", protectedProvinceIds]]) {
    const rows = pack[kind + "s"];
    for (const group of active(rows, true)) {
      const id = group.i;
      if (protectedIds.has(id)) continue;
      const keys = Array.from(c.i).filter(i => c.h[i] >= 20 && c[kind][i] === id);
      const sum = column => round(keys.reduce((v, i) => v + (column[i] || 0), 0));
      const towns = keys.map(i => pack.burgs[c.burg[i]]).filter(b => b?.i && !b.removed);
      assert.deepEqual([group.cells, group.area, group.rural, group.urban, group.burgs],
        [keys.length, sum(c.area), sum(c.pop), round(towns.reduce((v, b) => v + b.population, 0)), towns.length], kind + " #" + id);
      if (kind === "state") {
        const ids = active(pack.provinces, true).filter(p => p.state === id).map(p => p.i).sort((a, b) => a - b);
        assert.deepEqual(group.provinces, ids);
        assert.deepEqual(map.politics.states[id].provinces, ids);
        const poll = round(group.pollTax * (group.rural + group.urban), 1000);
        assert.equal(group.treasury, round((taxes.get(id) || 0) + poll, 1000), "国库 #" + id);
      }
      if (protectedIds.size) {
        const neighbors = new Set();
        for (const i of keys) for (const j of c.c[i]) {
          const other = c[kind][j];
          if (c.h[j] >= 20 && other !== id && (kind === "state" || rows[other])) neighbors.add(other);
        }
        assert.deepEqual(new Set(group.neighbors), neighbors);
      }
      for (const field of ["economicPower", "populationPower", "territoryPower", "settlementPower", "powerScore"]) {
        assert.equal(group[field], view[kind + "s"][id][field], kind + " #" + id + " " + field);
      }
    }
  }
}

function checkCapitals(map) {
  const {pack, settlements} = map;
  const review = inspectProvincialCapitalReassessment(map);
  assert.deepEqual(review.changes.filter(item => !pack.provinces[item.provinceId].burg).map(item => item.provinceId), []);
  for (const province of active(pack.provinces, true)) {
    if (!province.burg) continue;
    const burg = pack.burgs[province.burg], city = settlements.cities[burg.cityId];
    assert.equal(pack.cells.province[burg.cell], province.i);
    assert.equal(city.province, province.i);
    assert.equal(city.burgId, burg.i);
    assert.ok(city.provincial && burg.provincial);
    assert.equal(map.politics.provinces[province.i].burg, burg.i);
  }
  const mirrors = new Map(active(pack.routes).map(r => [r.i ?? r.id, r]));
  for (const route of active(settlements.routes)) {
    for (const side of ["from", "to"]) {
      const flag = side + "Provincial";
      assert.equal(route[flag], !!settlements.cities[route[side]]?.provincial);
      assert.equal(mirrors.get(route.id)[flag], route[flag]);
    }
  }
}

function checkMarkets(source, map, diagnostics, ids) {
  const {pack} = map, markets = active(pack.markets);
  assert.equal(new Set(markets.map(m => m.centerBurgId)).size, markets.length);
  const missing = [];
  for (const market of markets) {
    const burg = pack.burgs[market.centerBurgId];
    if (!burg) {
      assert.ok(ids.has(market.i));
      missing.push(market.i);
      const resolved = resolveObject(map, {kind: "economy-market", id: market.i});
      assert.equal(resolved.centerBurg, "城镇 #" + market.centerBurgId);
      continue;
    }
    assert.equal(burg.cell, market.cell);
    assert.equal(burg.market, market.i);
    assert.equal(map.settlements.cities[burg.cityId].burgId, burg.i);
  }
  assert.deepEqual(diagnostics.marketConflicts.map(item => item.id), missing);
  for (const i of pack.cells.i) {
    const old = source.pack.cells.market[i], current = pack.cells.market[i];
    if (ids.has(old) || ids.has(current)) assert.equal(current, old);
    if (current) assert.equal(pack.markets[current].i, current);
  }
  for (const deal of active(pack.deals)) {
    for (const side of ["seller", "buyer"]) {
      const id = deal[side], isMarket = deal[side + "Type"] === "market";
      assert.equal((isMarket ? pack.markets : pack.burgs)[id]?.i, id);
      if (isMarket) assert(!ids.has(id));
    }
  }
}

function checkOwnerSync() {
  const city = {id: 0, burgId: 2, packCell: 0, state: 1, province: 1};
  const burg = {i: 2, cityId: 0, cell: 0, state: 1};
  const states = [null, {i: 1, burgs: 17, urban: 22}, {i: 2, burgs: 1, urban: 7}];
  const provinces = [null, {i: 1, state: 1}, {i: 2, state: 2, burg: 3}];
  const map = {settlements: {cities: [city]}, politics: {states, provinces},
    pack: {states, provinces, burgs: [null, null, burg], cells: {state: [2], province: [2]}}};
  const inspect = () => inspectRemainingRuleAction(map, REMAINING_RULE_ACTION.CITY_OWNER_SYNC, {cityId: 0});
  for (const [row, key, value, code] of [
    [city, "provincial", true, "provincial-owner-conflict"], [burg, "provincial", 1, "provincial-owner-conflict"],
    [provinces[1], "burg", 2, "provincial-owner-conflict"], [states[1], "capital", 2, "capital-owner-conflict"],
    [burg, "capital", 1, "capital-owner-conflict"], [city, "capital", true, "capital-owner-conflict"]
  ]) {
    row[key] = value;
    const before = structuredClone(map);
    assert.equal(inspect().code, code);
    assert.throws(() => createSyncCityOwnerToCellCommand(0).apply({map}), {code});
    assert.deepEqual(map, before);
    delete row[key];
  }
  assert.ok(inspect().allowed && inspect().requiresConfirm);
  delete city.province;
  const before = structuredClone(map);
  const command = createSyncCityOwnerToCellCommand(0);
  command.apply({map});
  assert.deepEqual([city.state, burg.state, city.province, Object.hasOwn(burg, "province")], [2, 2, 2, false]);
  assert.deepEqual(map.politics, before.politics);
  const after = structuredClone(map);
  command.revert({map});
  assert.deepEqual(map, before);
  command.apply({map});
  assert.deepEqual(map, after);
}

function checkMarketLocation() {
  const cities = [{id: 0, burgId: 2, packCell: 0}, null, {id: 2, burgId: 3, packCell: 1}];
  const market = {i: 1, centerBurgId: 2, cell: 0};
  const pack = {markets: [null, market], cells: {i: [0, 1]}, burgs: [null, null, {i: 2, cityId: 0, cell: 0, market: 1}],
    deals: [{i: 1, sellerType: "market", seller: 1, buyerType: "burg", buyer: 2}]};
  const map = {pack, settlements: {cities}, regenerationLocks: {entries: [{kind: "economy-market", id: 1}]}};
  assert.deepEqual(marketLocateObject(map, market), {kind: "city", id: 0});
  const {seller, buyer} = queryTradeDeals(pack, {cities}).entries[0];
  assert.deepEqual([seller.cityId, buyer.cityId, buyer.marketCenterCityId], [0, 0, 0]);
  const conflicts = () => inspectWorldMergeConflicts(map).marketConflicts.map(m => m.id);
  assert.deepEqual(conflicts(), []);
  pack.burgs[2].market = 3;
  assert.deepEqual(conflicts(), [1]);
  pack.burgs[2].market = 1;
  for (const [row, key, value] of [[cities[0], "removed", true], [cities[0], "burgId", 3],
    [cities[0], "packCell", 1], [pack.burgs[2], "cityId", 2], [pack.burgs[2], "cell", 1]]) {
    const old = row[key];
    row[key] = value;
    assert.deepEqual(conflicts(), [1]);
    assert.deepEqual(marketLocateObject(map, market), {kind: "economy-market", id: 1});
    assert.equal(queryTradeDeals(pack, {cities}).entries[0].seller.cityId, null);
    row[key] = old;
  }
  pack.markets.push({...market, i: 2});
  assert.deepEqual(conflicts(), [1]);
}

export async function verifyWorldMerge(source) {
  checkOwnerSync();
  checkMarketLocation();
  const scored = generatePlaceholderMap({seed: "world-merge-14", cellsTarget: 10000, heightmapTemplate: "continents"});
  const scores = [];
  await runOceanCurrentWorldWorkerTask({map: scored, seed: "different-seed"}, {report(stage) {
    if (stage !== "markers-economy") return;
    assert.equal(scored.pack.burgs[scored.pack.provinces[38].burg].cityId, 647);
    for (const id of [647, 264]) scores.push(scored.pack.cells.s[scored.settlements.cities[id].packCell]);
  }});
  assert.deepEqual(scores, [17, 21]);
  assert.deepEqual([647, 264].map(id => scored.pack.cells.s[scored.settlements.cities[id].packCell]), [18, 29]);
  assert.equal(scored.pack.burgs[scored.pack.provinces[38].burg].cityId, 264);
  assert.equal(inspectProvincialCapitalReassessment(scored).changes.length, 0);
  checkCapitals(scored);
  const outputs = [];
  async function run(map, kind, count, onlyId) {
    const entries = allReferences(map).filter(ref => ref.kind === kind && (onlyId == null || ref.id === onlyId)).slice(0, count);
    assert.ok(entries.length);
    const input = structuredClone(map);
    input.regenerationLocks = {version: 1, entries: structuredClone(entries)};
    const locks = captureRegenerationConstraintBundle(input, {closure: ["world"]});
    const {result} = await runOceanCurrentWorldWorkerTask({map: input, seed: "different-seed"});
    assert.equal(result.steps.length, 11);
    assert.deepEqual(input.regenerationLocks.entries, entries);
    locks.assertDomain(input, "world", "after");
    const {mergeDiagnostics} = result;
    if (kind === "economy-market") checkMarkets(map, input, mergeDiagnostics, new Set(entries.map(ref => ref.id)));
    if (["state", "province", "city"].includes(kind)) checkStatistics(input, entries);
    if (kind === "state") checkCapitals(input);
    if (kind === "state" && !count) {
      const review = inspectProvincialCapitalReassessment(input);
      assert.equal(review.changes.length, 0);
      assert.equal(review.rejected.length, 0);
      assert.ok(active(input.pack.provinces, true).some(p => p.burg));
    }
    if (kind === "city") {
      const {cells} = input.pack;
      const different = active(input.settlements.cities).filter(city =>
        city.state !== cells.state[city.packCell] || city.province !== cells.province[city.packCell]);
      assert.ok(different.length > 0);
      const conflicts = mergeDiagnostics.cityConflicts;
      assert.deepEqual(conflicts.filter(c => c.state !== c.cellState || c.province !== c.cellProvince).map(c => c.id), different.map(c => c.id));
      assert.ok(conflicts.some(row => row.roleConflict));
      assert.ok(inspectProvincialCapitalReassessment(input).rejected.length > 0);
    }
    if (kind === "state" || kind === "province" || kind === "economy-market") {
      const restored = normalizeMapForRuntimeAdoption(structuredClone(input));
      for (const {id} of entries) {
        if (kind === "economy-market") {
          const market = input.pack.markets[id];
          assert.deepEqual(restored.pack.markets[id], market);
          assert.deepEqual(restored.economy.markets[id], market);
        } else {
          const table = kind + "s";
          assert.equal(restored.pack[table][id].rural, input.pack[table][id].rural);
          assert.equal(restored.politics[table][id].rural, input.pack[table][id].rural);
        }
      }
    }
    outputs.push([kind, entries.length, mergeDiagnostics.cityConflicts.length, mergeDiagnostics.marketConflicts.length]);
    return mergeDiagnostics;
  }
  await run(source, "state", 1);
  await run(source, "state");
  await run(source, "province", 1);
  await run(source, "city");
  await run(source, "economy-market", 1);
  await run(source, "economy-market");
  const split = generatePlaceholderMap({seed: "regeneration-constraint-bundle", cellsTarget: 1500, heightmapTemplate: "continents"});
  assert.deepEqual([13, 14].map(id => {
    const m = split.pack.markets[id];
    return [m.centerBurgId, m.cell, split.pack.cells.market[m.cell], split.pack.burgs[m.centerBurgId].market];
  }), [[285, 124, 1, 13], [416, 171, 7, 14]]);
  await run(split, "economy-market");
  await run(split, "economy-market", 1, 13);
  // 市场和中心城均显式锁定且原本冲突时，只能报告，不能代替玩家改写归属。
  split.pack.burgs[285].market = 1;
  split.regenerationLocks = {version: 1, entries: [{kind: "economy-market", id: 13}, {kind: "city", id: 284}]};
  const mixed = await runOceanCurrentWorldWorkerTask({map: split, seed: "different-seed"});
  assert.equal(split.pack.burgs[285].market, 1);
  assert.deepEqual(mixed.result.mergeDiagnostics.marketConflicts.map(m => m.id), [13]);
  const noCenter = generatePlaceholderMap({seed: "lock-compound-noop", cellsTarget: 1000, heightmapTemplate: "continents"});
  const diagnostics = await run(noCenter, "economy-market", 1);
  assert.deepEqual(diagnostics.marketConflicts.map(c => c.id), [1]);
  const [zero, absent, unlocked] = active(noCenter.pack.states, true);
  noCenter.regenerationLocks = {version: 1, entries: [zero, absent].map(s => ({kind: "state", id: s.i}))};
  zero.rural = 0;
  delete absent.rural;
  unlocked.rural = -1;
  normalizeMapForRuntimeAdoption(noCenter);
  assert.equal(zero.rural, 0);
  assert.ok(absent.rural > 0 && unlocked.rural > 0);
  return outputs;
}
