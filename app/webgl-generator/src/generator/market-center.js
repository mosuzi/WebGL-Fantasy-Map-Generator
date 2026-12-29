// 城镇和城市的编号空间不同。重算会复用空编号，单凭编号存在不能认定原址仍有中心城市。
export function cityForBurg(pack, cities, burgId, cell) {
  const burg = pack?.burgs?.[burgId];
  if (!burg?.i || burg.removed || burg.i !== burgId || (cell != null && burg.cell !== cell)) return null;
  const city = cities?.[burg.cityId];
  if (!city || city.removed || city.id !== burg.cityId || city.burgId !== burgId || city.packCell !== burg.cell) return null;
  return city;
}

export function uniqueMarketCenters(markets) {
  const centers = new Map();
  for (const market of markets || []) {
    if (!market || market.removed || !market.centerBurgId) continue;
    const id = market.centerBurgId;
    centers.set(id, centers.has(id) ? null : market);
  }
  return centers;
}
