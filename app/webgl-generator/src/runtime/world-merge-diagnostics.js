import {cityForBurg, uniqueMarketCenters} from "../generator/market-center.js";

// 只读检查当前锁对象，重载、换图和历史回放后都不沿用上一次重算的冲突清单。
export function inspectWorldMergeConflicts(map) {
  const cityConflicts = [], marketConflicts = [];
  const pack = map?.pack, cities = map?.settlements?.cities;
  const cityIds = new Set(), marketIds = new Set();
  for (const ref of map?.regenerationLocks?.entries || []) {
    if (ref?.kind === "city") cityIds.add(Number(ref.id));
    if (ref?.kind === "economy-market") marketIds.add(Number(ref.id));
  }
  for (const id of cityIds) {
    const city = cities?.[id];
    if (!city || city.removed) continue;
    const burg = pack?.burgs?.[city.burgId];
    const cell = city.packCell ?? burg?.cell;
    const state = Number(city.state || 0), province = Number(city.province || 0);
    const cellState = Number(pack?.cells?.state?.[cell] || 0), cellProvince = Number(pack?.cells?.province?.[cell] || 0);
    const capital = Boolean(city.capital || burg?.capital);
    const provincial = Boolean(city.provincial || burg?.provincial);
    const roleConflict = (capital && (state !== cellState || pack?.states?.[state]?.capital !== city.burgId))
      || (provincial && (province !== cellProvince || pack?.provinces?.[province]?.burg !== city.burgId));
    if (state !== cellState || province !== cellProvince || roleConflict) {
      cityConflicts.push({id, cell, state, province, cellState, cellProvince, roleConflict});
    }
  }
  if (marketIds.size) {
    const markets = (pack?.markets || []).filter(m => m && !m.removed);
    const centers = uniqueMarketCenters(markets);
    for (const market of markets) {
      const id = Number(market.i ?? market.id);
      if (!marketIds.has(id)) continue;
      const {cell, centerBurgId} = market;
      const burg = pack.burgs?.[centerBurgId];
      const city = cityForBurg(pack, cities, centerBurgId, cell);
      if (!city || burg.cell !== cell || centers.get(centerBurgId) !== market || Number(burg.market) !== id
        || (Object.hasOwn(city, "market") && Number(city.market) !== id)) {
        marketConflicts.push({id, cell, centerBurgId});
      }
    }
  }
  return {cityConflicts, marketConflicts};
}

export function worldConflictSummary({cityConflicts = [], marketConflicts = []} = {}) {
  const issues = [];
  if (cityConflicts.length) issues.push(cityConflicts.length + " 座城市的行政归属或首府身份");
  if (marketConflicts.length) issues.push(marketConflicts.length + " 个市场的中心");
  return issues.length ? issues.join("、") + "需核对，已保留锁定资料。" : "";
}
