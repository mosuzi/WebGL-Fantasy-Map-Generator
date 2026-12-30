import {createCityScaleContext, deriveCityScale, refreshCityScaleVisuals} from "./city-visuals.js";
import {stableHash} from "../generator/random.js";
import {routeAdministrativePriority} from "../generator/settlements.js";
import {invalidateSettlementCellIndex, syncLegacyRepresentatives} from "./settlement-cell-index.js";

const get = (map, path) => path.split(".").reduce((obj, key) => obj?.[key], map);

// 只记录实际改动的行。撤销可能发生在其他命令替换表之后，不能保留旧表引用。
export function captureCityCollectionSnapshot(map) {
  const rows = new Map();
  const lengths = {"settlements.cities": map.settlements.cities.length, "pack.burgs": map.pack.burgs.length};
  const snapshot = {
    rows, lengths,
    metadata: structuredClone(map.settlements.metadata),
    economy: structuredClone(map.economy?.metadata),
    summary: structuredClone(map.summary),
    checksum: map.metadata?.checksum,
    sharedEconomy: map.summary?.economy === map.economy?.metadata,
    scale: createCityScaleContext(map.settlements.cities, map.pack.burgs),
    watch(path, index) {
      const table = get(map, path);
      if (!table || index < 0 || index >= (lengths[path] ?? table.length) || !Number.isInteger(index)) return;
      const key = path + "." + index;
      if (!rows.has(key)) rows.set(key, {path, index, before: structuredClone(table[index])});
    },
    watchCity(item) {
      snapshot.watch("settlements.cities", item.id);
      snapshot.watch("pack.burgs", item.burgId);
    }
  };
  return snapshot;
}

export function updateCityLinks(map, city, roleChanges, snapshot) {
  const {pack, settlements} = map;
  const changes = [];
  const change = (path, index, patch) => {
    const table = get(map, path);
    if (!table || !Number.isInteger(index) || index < 0 || index >= table.length) return;
    changes.push({path, index, patch});
  };
  change("grid.cells.burg", city.cell);
  change("pack.cells.burg", city.packCell);
  if (city.removed) {
    for (const path of ["settlements.routes", "pack.routes"]) {
      const routes = get(map, path) || [];
      for (let i = 0; i < routes.length; i++) {
        const route = routes[i];
        if (!route || route.removed || !(roleChanges.has(route.from) || roleChanges.has(route.to))) continue;
        // 无城市端点使用现有的 -1。保留道路的几何、路径、ID 和备注。
        const from = route.from === city.id ? -1 : route.from, to = route.to === city.id ? -1 : route.to;
        const a = settlements.cities[from], b = settlements.cities[to];
        const fromProvincial = Boolean(a?.provincial), toProvincial = Boolean(b?.provincial);
        change(path, i, {from, to, fromProvincial, toProvincial, administrativePriority: routeAdministrativePriority(a, b, fromProvincial, toProvincial)});
      }
    }
    for (const path of ["pack.deals", "economy.deals"]) {
      const deals = get(map, path) || [];
      for (let i = 0; i < deals.length; i++) {
        const deal = deals[i];
        if (deal && (deal.sellerType === "burg" && deal.seller === city.burgId
          || deal.buyerType === "burg" && deal.buyer === city.burgId)) change(path, i, null);
      }
    }
    const centers = new Set((pack.markets || []).map(market => market?.centerBurgId));
    for (const path of ["pack.markets", "economy.markets"]) {
      const markets = get(map, path) || [];
      for (let i = 0; i < markets.length; i++) {
        const market = markets[i];
        if (!market || market.removed || market.centerBurgId !== city.burgId) continue;
        const replacement = pack.burgs.filter(burg => burg?.i && !burg.removed && !centers.has(burg.i)
          && burg.market === (market.i ?? market.id) && pack.cells.market?.[burg.cell] === burg.market)
          .sort((a, b) => b.population - a.population || a.i - b.i)[0];
        change(path, i, replacement ? {centerBurgId: replacement.i, cell: replacement.cell,
          state: replacement.state, x: replacement.x, y: replacement.y} : {centerBurgId: 0});
        if (replacement) {
          change("pack.burgs", replacement.i, {plaza: 1});
          const next = settlements.cities[replacement.cityId];
          if (next && !next.removed) change("settlements.cities", next.id, {plaza: 1});
        }
      }
    }
  }
  const active = settlements.cities.filter(item => item && !item.removed);
  for (const [field, table, section] of [["state", "states", "politics"], ["province", "provinces", "politics"],
    ["culture", "cultures", "society"], ["religion", "religions", "society"]]) {
    const id = city[field] ?? pack.burgs[city.burgId]?.[field];
    if (!Number.isInteger(id) || id < 0) continue;
    const group = active.filter(item => (item[field] ?? pack.burgs[item.burgId]?.[field]) === id);
    const urban = Number(group.reduce((sum, item) => sum + (Number(item.population ?? pack.burgs[item.burgId]?.population) || 0), 0).toFixed(9));
    for (const path of [section + "." + table, "pack." + table]) {
      const owner = get(map, path)?.[id];
      if (owner && !owner.removed) change(path, id, table === "states" || table === "provinces" ? {urban, burgs: group.length} : {urban});
    }
  }
  // 部分旧档两张表是独立副本。所有前像须在写入首个共享对象之前采集。
  for (const {path, index} of changes) snapshot.watch(path, index);
  for (const {path, index, patch} of changes) {
    const table = get(map, path);
    if (patch === null) table[index] = null;
    else if (patch) Object.assign(table[index], patch);
  }
  const context = createCityScaleContext(settlements.cities, pack.burgs);
  const changed = roleChanges || new Set([city.id]);
  if (snapshot.scale.p90Population !== context.p90Population) {
    for (const item of active) {
      const burg = pack.burgs[item.burgId];
      if (deriveCityScale(item, snapshot.scale, burg) !== deriveCityScale(item, context, burg)) changed.add(item.id);
    }
  }
  for (const id of changed) snapshot.watchCity(settlements.cities[id]);
  refreshCityScaleVisuals(map, {cityIds: [...changed], context});
  invalidateSettlementCellIndex(map);
  syncLegacyRepresentatives(map, {gridCells: [city.cell], packCells: [city.packCell]});
  const burgs = pack.burgs.filter(item => item?.i && !item.removed);
  const counts = {
    burgsWithMarket: burgs.filter(item => item.market > 0).length,
    burgsWithProduction: burgs.filter(item => item.production?.length).length,
    ...(pack.deals && {deals: pack.deals.filter(Boolean).length})
  };
  if (map.economy?.metadata) Object.assign(map.economy.metadata, counts, {stale: true});
  if (map.summary?.economy) Object.assign(map.summary.economy, counts);
  if (map.summary?.settlements) {
    const summary = map.summary.settlements;
    summary.cityCount = active.length;
    if (summary.sampleCities) summary.sampleCities = active.slice(0, 8).map(({id, name, cell, population, state, capital, port}) =>
      ({id, name, cell, population, state, capital, port}));
  }
  if (map.summary?.checksum !== undefined) {
    const {checksum, ...payload} = map.summary;
    map.summary.checksum = stableHash(JSON.stringify(payload));
    if (map.metadata?.checksum !== undefined) map.metadata.checksum = map.summary.checksum;
  }
}

export function restoreCityCollectionSnapshot(map, snapshot) {
  for (const [path, length] of Object.entries(snapshot.lengths)) get(map, path).length = length;
  for (const {path, index, before} of snapshot.rows.values()) {
    const table = get(map, path), target = table[index];
    if (target && before && typeof before === "object") {
      for (const key of Object.keys(target)) if (!Object.hasOwn(before, key)) delete target[key];
      Object.assign(target, structuredClone(before));
    } else table[index] = structuredClone(before);
  }
  if (snapshot.metadata) map.settlements.metadata = structuredClone(snapshot.metadata);
  if (snapshot.economy) map.economy.metadata = structuredClone(snapshot.economy);
  if (snapshot.summary) {
    map.summary = structuredClone(snapshot.summary);
    if (snapshot.sharedEconomy && snapshot.economy) map.summary.economy = map.economy.metadata;
  }
  if (snapshot.checksum !== undefined) map.metadata.checksum = snapshot.checksum;
  invalidateSettlementCellIndex(map);
}

export function cityReplicaRows(snapshot) {
  const rows = {};
  for (const {path, index} of snapshot?.rows.values() || []) (rows[path] ||= []).push(index);
  return rows;
}

export function cityCollectionEffects(snapshot, cityId) {
  const rows = cityReplicaRows(snapshot);
  return {
    scopedProvinceLabels: true, pointsOnlyPicking: true,
    brushCityIds: [...new Set([cityId, ...(rows["settlements.cities"] || [])])],
    brushStateIds: rows["politics.states"] || [],
    brushProvinceIds: rows["politics.provinces"] || []
  };
}
