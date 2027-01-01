import {createRandom} from "./random.js";
import {cityDevelopmentEffects} from "./city-development.js";
import {cityPowerContribution, collectCityPower} from "./city-power.js";
import {applySuitabilityOverrides, captureSuitabilityBase, ensureSuitabilityStores, populationForSuitability, restoreSuitabilityBase} from "./suitability.js";
import {getGovernmentEffects} from "./governments.js";
import {defaultGoodDisplayProperties, defaultMarketDisplayProperties} from "./economy-display-properties.js";

const RAW_GOODS = [
  "稻米",
  "小麦",
  "大麦",
  "玉米",
  "豆类",
  "薯根",
  "茶叶",
  "药草",
  "棉花",
  "亚麻",
  "羊毛",
  "丝茧",
  "木材",
  "树脂",
  "水果",
  "葡萄",
  "香料",
  "盐",
  "鱼",
  "贝货",
  "牲畜",
  "马匹",
  "皮革",
  "蜂蜜",
  "陶土",
  "石料",
  "石灰",
  "煤",
  "铁矿",
  "铜矿",
  "锡矿",
  "银矿",
  "金砂",
  "宝石",
  "硫磺",
  "硝石",
  "琥珀",
  "鲸油",
  "染料"
];

const MANUFACTURED_GOODS = [
  "面粉",
  "啤酒",
  "葡萄酒",
  "茶砖",
  "糖浆",
  "腌鱼",
  "奶酪",
  "布匹",
  "丝绸",
  "皮具",
  "纸张",
  "木器",
  "陶器",
  "玻璃",
  "石雕",
  "铁器",
  "铜器",
  "青铜器",
  "工具",
  "兵甲",
  "船具",
  "马具",
  "珠饰",
  "香膏",
  "药剂",
  "火药",
  "染布",
  "书册",
  "钱币",
  "仪器"
];

const HYBRID_GOODS = ["香木", "药酒"];
const RAW_GOOD_VALUES = [
  1, 2, 6, 3, 4, 4, 8, 15, 1, 2, 1, 2, 2, 2, 2, 2, 2, 5, 7, 5, 1, 13, 15, 5, 10, 9, 15, 7, 4, 2, 8, 3, 2,
  3, 3, 7, 1, 4, 5
];

const GOOD_SOURCE_NATURAL = 1;
const GOOD_SOURCE_MARKER = 2;

const RESOURCE_KEY_GOOD_IDS = Object.freeze({
  geothermal: [35],
  ore: [29, 30, 31, 32, 33],
  salt: [18],
  "rare-biota": [8, 17, 24],
  gems: [34],
  stone: [26],
  clay: [25],
  coal: [28],
  sulfur: [35],
  nitrate: [36],
  amber: [37],
  pearls: [20, 34],
  coral: [20, 34],
  fish: [19],
  harbor: [19, 20, 38],
  timber: [13],
  resin: [14],
  herbs: [8],
  dyes: [39],
  spices: [17],
  tea: [7],
  silk: [12],
  horses: [22],
  "salt-meadow": [18, 21],
  oasis: [15, 1, 5],
  "sacred-water": [8, 24],
  freshwater: [1, 5]
});

export function prepareInitialGoods(pack, options = {}) {
  const random = createRandom(`${options.seed}:economy-goods`);
  const goods = ensurePackGoods(pack);
  const rawGoods = goods.filter(good => good?.distribution);
  const assignment = assignResourceGoods(pack, rawGoods, random, {includeMarkers: false, preserveExisting: false});
  writeResourceGoods(pack, assignment);
  return assignment.metadata;
}

function calculateEconomyResources(pack, rawGoods, random, replaceMarkers = false) {
  const previous = replaceMarkers ? {...pack, cells: {...pack.cells}} : null;
  const assignment = assignResourceGoods(pack, rawGoods, random, {replaceMarkers});
  writeResourceGoods(pack, assignment);
  if (previous) return applyResourcePopulationBonus(pack, previous);
  restoreSuitabilityBase(pack);
  const resourcePopulation = applyResourcePopulationBonus(pack);
  captureSuitabilityBase(pack);
  applySuitabilityOverrides(pack);
  return resourcePopulation;
}

// 新图选省会需要最终适居度，但寻路和后续标记仍消费原有的自然资源与人口。
// 仅隔离原地写入的两列，经济阶段接收同一份计算结果和随机源，避免重复加成。
export function prepareGeneratedResources(pack, markers, options) {
  const random = createRandom(`${options.seed}:economy`);
  const rawGoods = ensurePackGoods(pack).filter(good => good?.distribution);
  const cells = {...pack.cells, s: pack.cells.s.slice(), pop: pack.cells.pop.slice()};
  const projected = {...pack, markers, cells, metadata: {}};
  const resourcePopulation = calculateEconomyResources(projected, rawGoods, random);
  const {s, pop, suitabilityBase, suitabilityOverride, good, goodSupply, goodSource} = cells;
  return {
    random, resourcePopulation, resourceGoods: projected.metadata.resourceGoods,
    columns: {s, pop, suitabilityBase, suitabilityOverride, good, goodSupply, goodSource}
  };
}

export function buildEconomy(pack, options = {}, prepared = null) {
  const locks = prepareEconomyRegenerationLocks(pack, options);
  const protectedStateIds = regenerationSnapshotIds(options.lockedStates);
  const protectedProvinceIds = regenerationSnapshotIds(options.lockedProvinces);
  const protectedBurgIds = collectProtectedEconomyBurgIds(pack, locks, options);
  const random = prepared?.random ?? createRandom(`${options.seed}:economy`);
  const goods = ensurePackGoods(pack);
  const rawGoods = goods.filter(good => good?.distribution);
  const manufacturedGoods = goods.filter(good => good?.recipes?.length);
  const aliveBurgs = (pack.burgs || []).filter(burg => burg?.i && !burg.removed);
  const states = (pack.states || []).filter(state => state?.i && !state.removed);

  if (prepared) {
    Object.assign(pack.cells, prepared.columns);
    pack.metadata.resourceGoods = prepared.resourceGoods;
  }
  const resourcePopulation = prepared?.resourcePopulation ?? calculateEconomyResources(pack, rawGoods, random, options.replaceMarkerResources);
  syncPoliticalPopulationStats(pack, {protectedStateIds, protectedProvinceIds});
  pack.markets = createMarkets(pack, aliveBurgs, goods, random, {...options, economyLocks: locks});
  pack.cells.market = assignMarketsToCells(pack, pack.markets, locks);
  const reserved = options.worldMarketSlots?.();
  if (reserved) reindexGeneratedMarkets(pack, reserved, aliveBurgs);
  validateLockedMarketDependencies(pack, locks);
  const resourceTrade = applyResourceSupplyToMarkets(pack, pack.markets, locks.marketIds);
  assignMarketsToBurgs(pack, aliveBurgs, pack.markets, {lockedMarketIds: locks.marketIds, protectedBurgIds});
  if (reserved) {
    // 并回前还没有真实的交易对端。不能以临时市场名义给将归还的城镇分配交易。
    for (const burg of aliveBurgs) if (reserved.cells.has(burg.cell) || reserved.centers.has(burg.i)) burg.market = 0;
  }
  const demand = applyMarketDemandDiagnostics(pack, pack.markets, goods, locks.marketIds);
  initializeTaxRates(states, random, protectedStateIds);
  const deals = createProductionAndDeals(pack, aliveBurgs, goods, rawGoods, manufacturedGoods, states, random, {
    ...options,
    economyLocks: locks,
    protectedStateIds,
    protectedBurgIds
  });
  pack.deals = deals;
  validateLockedDealDependencies(pack, locks);
  const pricePropagation = applyPricePropagationDiagnostics(pack, pack.markets, deals, goods, locks.marketIds);
  collectStateTreasuries(states, deals, pack.markets, pack, protectedStateIds);
  const markerEconomy = refreshPoliticalEconomicPower(pack, {protectedStateIds, protectedProvinceIds});

  const metadata = createEconomyMetadata(pack, {
    goods,
    aliveBurgs,
    states,
    resourcePopulation,
    resourceTrade,
    demand,
    pricePropagation,
    deals,
    markerEconomy
  });

  return {goods: pack.goods, markets: pack.markets, deals: pack.deals, metadata};
}

export function rebuildEconomyFromMarketAssignments(pack, options = {}) {
  const locks = prepareEconomyRegenerationLocks(pack, options);
  const protectedStateIds = regenerationSnapshotIds(options.lockedStates);
  const protectedProvinceIds = regenerationSnapshotIds(options.lockedProvinces);
  const protectedBurgIds = collectProtectedEconomyBurgIds(pack, locks, options);
  const random = createRandom(`${options.seed}:economy-market-rebuild`);
  const goods = ensurePackGoods(pack);
  const rawGoods = goods.filter(good => good?.distribution);
  const manufacturedGoods = goods.filter(good => good?.recipes?.length);
  const aliveBurgs = (pack.burgs || []).filter(burg => burg?.i && !burg.removed);
  const states = (pack.states || []).filter(state => state?.i && !state.removed);
  const validMarkets = (pack.markets || []).filter(market => {
    const center = pack.burgs?.[Number(market?.centerBurgId)];
    return market && Number(market.i ?? market.id) > 0 && center?.i && !center.removed;
  });
  const validMarketIds = new Set(validMarkets.map(market => Number(market.i ?? market.id)));
  if (!validMarketIds.size) {
    if (pack.cells?.market?.fill) pack.cells.market.fill(0);
    else if (Array.isArray(pack.cells?.market)) pack.cells.market = new Array(pack.cells.i?.length || 0).fill(0);
    pack.markets = [];
    pack.deals = [];
    return buildEconomy(pack, options);
  }
  const marketStore = Array.isArray(pack.markets) ? pack.markets : [];
  for (let index = 0; index < marketStore.length; index++) {
    const market = marketStore[index];
    if (market && !validMarketIds.has(Number(market.i ?? market.id))) marketStore[index] = undefined;
  }
  for (const cell of pack.cells?.i || []) {
    const marketId = Number(pack.cells.market?.[cell] || 0);
    if (marketId && !validMarketIds.has(marketId)) pack.cells.market[cell] = 0;
  }

  resetMarketsForEconomicRebuild(pack, goods, options, locks.marketIds);
  const resourcePopulation = options.resourcePopulation || pack.metadata?.resourcePopulation || {boostedCells: 0, totalBonus: 0};
  validateLockedMarketDependencies(pack, locks);
  const resourceTrade = applyResourceSupplyToMarkets(pack, pack.markets, locks.marketIds);
  assignMarketsToBurgs(pack, aliveBurgs, pack.markets, {
    preferCellAssignment: true,
    lockedMarketIds: locks.marketIds,
    protectedBurgIds
  });
  const demand = applyMarketDemandDiagnostics(pack, pack.markets, goods, locks.marketIds);
  preserveTaxRates(states, random, protectedStateIds);
  const deals = createProductionAndDeals(pack, aliveBurgs, goods, rawGoods, manufacturedGoods, states, random, {
    ...options,
    economyLocks: locks,
    protectedStateIds,
    protectedBurgIds
  });
  pack.deals = deals;
  validateLockedDealDependencies(pack, locks);
  const pricePropagation = applyPricePropagationDiagnostics(pack, pack.markets, deals, goods, locks.marketIds);
  collectStateTreasuries(states, deals, pack.markets, pack, protectedStateIds);
  const markerEconomy = refreshPoliticalEconomicPower(pack, {protectedStateIds, protectedProvinceIds});
  const metadata = createEconomyMetadata(pack, {
    goods,
    aliveBurgs,
    states,
    resourcePopulation,
    resourceTrade,
    demand,
    pricePropagation,
    deals,
    markerEconomy
  });
  return {goods: pack.goods, markets: pack.markets, deals: pack.deals, metadata};
}

export function refreshPopulationDemandDiagnostics(pack, economy = null) {
  const markets = pack?.markets || economy?.markets || [];
  const goods = (pack?.goods || economy?.goods || []).filter(Boolean);
  if (!markets.filter(Boolean).length || !goods.length) return null;
  const demand = applyMarketDemandDiagnostics(pack, markets, goods);
  if (economy?.metadata) economy.metadata.demand = demand;
  return demand;
}

function createEconomyMetadata(pack, {goods, aliveBurgs, states, resourcePopulation, resourceTrade, demand, pricePropagation, deals, markerEconomy}) {
  return {
    goods: goods.length,
    rawGoods: goods.filter(good => good.distribution && !good.recipes?.length).length,
    manufacturedGoods: goods.filter(good => !good.distribution && good.recipes?.length).length,
    hybridGoods: goods.filter(good => good.distribution && good.recipes?.length).length,
    resourceCells: countPositive(pack.cells.good),
    resourcePopulation,
    markets: pack.markets.filter(Boolean).length,
    assignedMarketCells: countPositive(pack.cells.market),
    burgsWithMarket: aliveBurgs.filter(burg => burg.market > 0).length,
    burgsWithProduction: aliveBurgs.filter(burg => burg.production?.length).length,
    deals: deals.length,
    resourceTrade: {
      ...resourceTrade,
      resourceDeals: deals.filter(deal => deal.source === "market-resource" || deal.source === "marker-resource").length,
      markerResourceDeals: deals.filter(deal => deal.source === "marker-resource").length
    },
    demand,
    pricePropagation,
    tradeDistance: summarizeTradeDistance(deals),
    statesWithTaxes: states.filter(state => Number.isFinite(state.salesTax) && Number.isFinite(state.pollTax)).length,
    markerEconomy
  };
}

function prepareEconomyRegenerationLocks(pack, options = {}) {
  const marketSources = options.lockedMarkets ?? options.preservedMarkets ?? [];
  const dealSources = options.lockedDeals ?? options.preservedDeals ?? [];
  if (!Array.isArray(marketSources) || !Array.isArray(dealSources)) {
    throw economyLockConflict("锁定市场与交易约束必须是数组", {reason: "invalid-constraint"});
  }

  const marketIds = new Set();
  const dealIds = new Set();
  const marketSnapshots = [];
  const dealSnapshots = [];
  const marketOwners = new Map();
  const previousMarkets = (pack.markets || []).filter(Boolean);
  const previousDeals = (pack.deals || []).filter(Boolean);

  for (const source of marketSources) {
    const snapshot = structuredClone(source);
    const id = Number(snapshot?.i ?? snapshot?.id);
    const current = findObjectByNumericId(previousMarkets, id);
    if (!Number.isInteger(id) || id <= 0 || id > 65535 || marketIds.has(id)) {
      throw economyLockConflict("锁定市场缺少唯一的正整数 ID", {kind: "economy-market", reason: "invalid-id", id});
    }
    if (!current) {
      throw economyLockConflict(`锁定市场 #${id} 缺少原对象`, {kind: "economy-market", reason: "missing-market", id});
    }
    marketIds.add(id);
    marketSnapshots.push(snapshot);
  }

  for (const cell of pack.cells?.i || []) {
    const marketId = Number(pack.cells.market?.[cell] || 0);
    if (!marketIds.has(marketId)) continue;
    if (marketOwners.has(cell)) {
      throw economyLockConflict(`锁定市场 #${marketId} 的固定 cell 与其它市场重叠`, {
        kind: "economy-market",
        reason: "overlapping-market-cell",
        marketId,
        cell
      });
    }
    marketOwners.set(cell, marketId);
  }

  for (const source of dealSources) {
    const snapshot = structuredClone(source);
    const id = Number(snapshot?.i ?? snapshot?.id);
    const current = findObjectByNumericId(previousDeals, id);
    if (!Number.isInteger(id) || id < 0 || dealIds.has(id)) {
      throw economyLockConflict("锁定交易缺少唯一的非负整数 ID", {kind: "trade-flow", reason: "invalid-id", id});
    }
    if (!current) {
      throw economyLockConflict(`锁定交易 #${id} 缺少原对象`, {kind: "trade-flow", reason: "missing-deal", id});
    }
    dealIds.add(id);
    dealSnapshots.push(snapshot);
  }

  return {
    marketIds,
    dealIds,
    marketSnapshots,
    dealSnapshots,
    marketOwners,
    allMarketsLocked: previousMarkets.length > 0 && previousMarkets.every(market => marketIds.has(Number(market.i ?? market.id))),
    allDealsLocked: previousDeals.length > 0 && previousDeals.every(deal => dealIds.has(Number(deal.i ?? deal.id)))
  };
}

function validateLockedMarketDependencies(pack, locks) {
  for (const snapshot of locks.marketSnapshots) {
    const id = Number(snapshot.i ?? snapshot.id);
    const current = findObjectByNumericId((pack.markets || []).filter(Boolean), id);
    const centerBurgId = Number(snapshot.centerBurgId);
    const cell = Number(snapshot.cell);
    const burg = pack.burgs?.[centerBurgId];
    if (!current || stableEconomySnapshot(current) !== stableEconomySnapshot(snapshot)) {
      throw economyLockConflict(`锁定市场 #${id} 的完整快照被改写`, {
        kind: "economy-market",
        reason: "market-snapshot-changed",
        marketId: id
      });
    }
    if (!Number.isInteger(centerBurgId) || centerBurgId <= 0 || !burg?.i || burg.removed
      || !Number.isInteger(cell) || cell < 0 || cell >= Number(pack.cells?.i?.length || 0)) {
      throw economyLockConflict(`锁定市场 #${id} 引用了不存在的中心城市或越界 cell`, {
        kind: "economy-market",
        reason: "invalid-market-center",
        marketId: id,
        centerBurgId,
        cell
      });
    }
  }

  const actualOwners = new Map();
  for (const cell of pack.cells?.i || []) {
    const marketId = Number(pack.cells.market?.[cell] || 0);
    if (locks.marketIds.has(marketId)) actualOwners.set(cell, marketId);
  }
  if (stableEconomySnapshot([...actualOwners]) !== stableEconomySnapshot([...locks.marketOwners])) {
    throw economyLockConflict("锁定市场的完整 cell 集合被改写", {
      kind: "economy-market",
      reason: "market-cells-changed"
    });
  }
}

function validateLockedDealDependencies(pack, locks) {
  const goods = new Set((pack.goods || []).filter(Boolean).map(good => Number(good.i ?? good.id)));
  for (const snapshot of locks.dealSnapshots) {
    const id = Number(snapshot.i ?? snapshot.id);
    const current = findObjectByNumericId((pack.deals || []).filter(Boolean), id);
    if (!current || stableEconomySnapshot(current) !== stableEconomySnapshot(snapshot)) {
      throw economyLockConflict(`锁定交易 #${id} 的完整快照被改写`, {
        kind: "trade-flow",
        reason: "deal-snapshot-changed",
        dealId: id
      });
    }
    const goodId = Number(snapshot.good);
    if (!goods.has(goodId)) {
      throw economyLockConflict(`锁定交易 #${id} 引用了不存在的商品`, {
        kind: "trade-flow",
        reason: "missing-deal-good",
        dealId: id,
        goodId
      });
    }
    const sellerMarketId = validateLockedDealParty(pack, snapshot.sellerType, snapshot.seller, id, "seller");
    const buyerMarketId = validateLockedDealParty(pack, snapshot.buyerType, snapshot.buyer, id, "buyer");
    void sellerMarketId;
    void buyerMarketId;
    validateLockedDealPath(pack, snapshot, id);
  }
}

function validateLockedDealParty(pack, type, value, dealId, side) {
  const id = Number(value);
  if (type === "market") {
    if (!Number.isInteger(id) || id <= 0 || !pack.markets?.[id]) {
      throw economyLockConflict(`锁定交易 #${dealId} 引用了不存在的市场端点`, {
        kind: "trade-flow",
        reason: "missing-deal-market",
        dealId,
        side,
        marketId: id
      });
    }
    return id;
  }
  if (type === "burg") {
    const burg = pack.burgs?.[id];
    if (!Number.isInteger(id) || id <= 0 || !burg?.i || burg.removed) {
      throw economyLockConflict(`锁定交易 #${dealId} 引用了无效城市端点`, {
        kind: "trade-flow",
        reason: "missing-deal-burg",
        dealId,
        side,
        burgId: id
      });
    }
    return Number(burg.market);
  }
  throw economyLockConflict(`锁定交易 #${dealId} 的端点类型无效`, {
    kind: "trade-flow",
    reason: "invalid-deal-party-type",
    dealId,
    side,
    type
  });
}

function validateLockedDealPath(pack, deal, dealId) {
  if (deal.path === undefined || deal.path === null) return;
  if (!Array.isArray(deal.path) || !deal.path.length) {
    throw economyLockConflict(`锁定交易 #${dealId} 的路径无效`, {kind: "trade-flow", reason: "invalid-deal-path", dealId});
  }
  for (let index = 0; index < deal.path.length; index++) {
    const cell = Number(deal.path[index]);
    if (!Number.isInteger(cell) || cell < 0 || cell >= Number(pack.cells?.i?.length || 0)) {
      throw economyLockConflict(`锁定交易 #${dealId} 的路径包含无效 cell`, {
        kind: "trade-flow",
        reason: "invalid-deal-path-cell",
        dealId,
        cell
      });
    }
  }
}

function findObjectByNumericId(objects, id) {
  if (!Number.isInteger(id)) return null;
  return (objects || []).find(object => Number(object?.i ?? object?.id) === id) || null;
}

function stableEconomySnapshot(value) {
  return JSON.stringify(value);
}

function economyLockConflict(message, details = {}) {
  const error = new Error(message);
  error.code = "regeneration_lock_conflict";
  error.details = {kind: "economy", ...details};
  return error;
}

function resetMarketsForEconomicRebuild(pack, goods, options, lockedMarketIds = new Set()) {
  const lowLandRatio = landRatio(pack) < 0.65;
  const stockScale = getMarketStockScale(pack, options);
  for (const market of (pack.markets || []).filter(Boolean)) {
    if (lockedMarketIds.has(Number(market.i ?? market.id))) continue;
    const center = pack.burgs?.[market.centerBurgId];
    if (!center?.i || center.removed) throw new Error(`市场 #${market.i ?? market.id} 缺少有效中心城市`);
    const baseline = createMarket(Number(market.i ?? market.id), center, goods, {lowLandRatio, stockScale});
    market.goods = baseline.goods;
    delete market.resourceSupply;
    delete market.resourceSupplySources;
    delete market.demandSummary;
    delete market.priceSummary;
  }
}

function preserveTaxRates(states, random, protectedStateIds = new Set()) {
  for (const state of states) {
    if (protectedStateIds.has(Number(state.i))) continue;
    const salesTax = Number(state.salesTax);
    const pollTax = Number(state.pollTax);
    initializeTaxRates([state], random);
    if (Number.isFinite(salesTax)) state.salesTax = salesTax;
    if (Number.isFinite(pollTax)) state.pollTax = pollTax;
  }
}

function ensurePackGoods(pack) {
  const existing = (pack.goods || []).filter(Boolean);
  if (existing.length) return existing;
  const goods = createGoods();
  pack.goods = [null, ...goods];
  return goods;
}

function createGoods() {
  const goods = [];
  for (const name of RAW_GOODS) {
    const id = goods.length + 1;
    goods.push({
      i: id,
      name,
      ...defaultGoodDisplayProperties({i: id, name}),
      value: RAW_GOOD_VALUES[id - 1] || 2,
      distribution: createDistribution(id),
      biomeOutput: id <= 16 ? createBiomeOutput(id) : undefined,
      demandCoverage: id <= 58 ? createDemandCoverage(id) : undefined
    });
  }

  for (const name of MANUFACTURED_GOODS) {
    const id = goods.length + 1;
    goods.push({
      i: id,
      name,
      ...defaultGoodDisplayProperties({i: id, name}),
      recipes: [createRecipe(id)],
      demandCoverage: id <= 58 ? createDemandCoverage(id) : undefined
    });
  }

  for (const name of HYBRID_GOODS) {
    const id = goods.length + 1;
    goods.push({
      i: id,
      name,
      ...defaultGoodDisplayProperties({i: id, name}),
      value: 4 + (id % 5),
      distribution: createDistribution(id),
      recipes: [createRecipe(id)],
      demandCoverage: id <= 58 ? createDemandCoverage(id) : undefined
    });
  }

  return goods;
}

function markerPopulationBonus(pack, cell, neighbors) {
  const {cells} = pack;
  if (!isMarkerResourceNeighborhood(cells, cell, neighbors)) return 0;
  if (!cells.good?.[cell] && !neighbors.some(neighbor => cells.good?.[neighbor])) return 0;
  const cellRes = getResourceValue(pack, cell);
  const neighborRes = average(neighbors.map(neighbor => getResourceValue(pack, neighbor)));
  return ((cellRes ? cellRes + 10 : 0) + neighborRes) * 0.32 + Number(cells.goodSupply?.[cell] || 1);
}

function applyResourcePopulationBonus(pack, previous = null) {
  const {cells} = pack;
  if (!cells.good || !cells.s || !cells.pop) return {cells: 0, total: 0};
  const meanArea = average(Array.from(cells.area || [])) || 1;
  const stores = previous && ensureSuitabilityStores(pack);
  // 初次加成先写入 s 再截取整数基值。旧档可能使用普通数组。
  const integerBonus = cells.s instanceof Int16Array ? Math.trunc : Math.round;
  let affected = 0;
  let total = 0;
  for (const cell of cells.i) {
    if ((cells.h[cell] || 0) < 20) continue;
    const neighbors = cells.c?.[cell] || [];
    const bonus = markerPopulationBonus(pack, cell, neighbors);
    if (bonus > 0) {
      affected++;
      total += bonus;
    }
    if (previous) {
      // 旧基值已含上次标记收益。只结算变动，不覆盖未受影响或手调格的人口。
      const delta = integerBonus(bonus) - integerBonus(markerPopulationBonus(previous, cell, neighbors));
      if (!delta) continue;
      stores.base[cell] = clamp(stores.base[cell] + delta, 0, 32767);
      if (stores.overrides[cell] >= 0) continue;
      cells.s[cell] = stores.base[cell];
    } else {
      if (bonus <= 0) continue;
      cells.s[cell] += bonus;
    }
    cells.pop[cell] = populationForSuitability(cells, cell, cells.s[cell], meanArea);
  }
  return {cells: affected, total: round(total)};
}

function isMarkerResourceNeighborhood(cells, cell, neighbors) {
  if ((cells.goodSource?.[cell] || 0) >= GOOD_SOURCE_MARKER) return true;
  return neighbors.some(neighbor => (cells.goodSource?.[neighbor] || 0) >= GOOD_SOURCE_MARKER);
}

function getResourceValue(pack, cell) {
  const good = pack.cells.good?.[cell];
  return good ? Number(pack.goods?.[good]?.value || 0) : 0;
}

export function refreshMergedPoliticalEconomy(map, protectedStateIds, protectedProvinceIds) {
  const {pack} = map;
  // 锁城可能仍保留原行政归属。计算人口、税收和国力只看最终领土，不回写这些城镇。
  const burgs = pack.burgs.map(burg => {
    if (!burg?.i || burg.removed) return burg;
    const state = pack.cells.state[burg.cell], province = pack.cells.province[burg.cell];
    return burg.state === state && burg.province === province ? burg : {...burg, state, province};
  });
  const view = {...pack, burgs};
  // 有锁国时，领土统计已同时更新了国家人口。
  if (!protectedStateIds.size) syncGroupPopulationStats(view, pack.states, "state", protectedStateIds);
  syncGroupPopulationStats(view, pack.provinces, "province", protectedProvinceIds);
  const states = pack.states.filter(state => state?.i && !state.removed);
  collectStateTreasuries(states, pack.deals.filter(deal => deal && !deal.removed), pack.markets, view, protectedStateIds);
  map.economy.metadata.markerEconomy = refreshPoliticalEconomicPower(view, {protectedStateIds, protectedProvinceIds});
}

function syncPoliticalPopulationStats(pack, {protectedStateIds = new Set(), protectedProvinceIds = new Set()} = {}) {
  syncGroupPopulationStats(pack, pack.states || [], "state", protectedStateIds);
  syncGroupPopulationStats(pack, pack.provinces || [], "province", protectedProvinceIds);
}

function syncGroupPopulationStats(pack, groups, field, protectedIds = new Set()) {
  for (const group of groups || []) {
    if (!group || protectedIds.has(Number(group.i))) continue;
    group.rural = 0;
    group.urban = 0;
    group.burgs = 0;
  }

  for (const cell of pack.cells.i) {
    if ((pack.cells.h[cell] || 0) < 20) continue;
    const group = groups?.[pack.cells[field]?.[cell]];
    if (!group || protectedIds.has(Number(group.i))) continue;
    group.rural += pack.cells.pop?.[cell] || 0;
    const burg = pack.burgs?.[pack.cells.burg?.[cell]];
    if (burg?.i && !burg.removed) {
      group.burgs++;
      group.urban += burg.population || 0;
    }
  }

  for (const group of groups || []) {
    if (!group || protectedIds.has(Number(group.i))) continue;
    group.rural = round(group.rural || 0, 2);
    group.urban = round(group.urban || 0, 2);
  }
}

function createDistribution(id) {
  return {
    temperature: (id % 5) - 2,
    precipitation: (id % 7) - 3,
    highland: id % 6 === 0,
    coastal: id % 9 === 0
  };
}

function createBiomeOutput(id) {
  return {
    [1 + (id % 12)]: round(0.8 + (id % 5) * 0.12),
    [1 + ((id + 4) % 12)]: round(0.45 + (id % 3) * 0.1)
  };
}

function createDemandCoverage(id) {
  return {
    urban: round(0.5 + (id % 6) * 0.08),
    rural: round(0.35 + (id % 5) * 0.06)
  };
}

function createRecipe(id) {
  const first = 1 + (id % RAW_GOODS.length);
  const second = 1 + ((id + 11) % RAW_GOODS.length);
  return {[first]: 1, [second]: 0.5};
}

function writeResourceGoods(pack, assignment) {
  pack.cells.good = assignment.goods;
  pack.cells.goodSupply = assignment.supply;
  pack.cells.goodSource = assignment.source;
  if (!pack.metadata) pack.metadata = {};
  pack.metadata.resourceGoods = assignment.metadata;
}

function assignResourceGoods(pack, rawGoods, random, {includeMarkers = true, preserveExisting = true, replaceMarkers = false} = {}) {
  const {cells} = pack;
  const resource = preserveExisting && cells.good ? new Uint16Array(cells.good) : new Uint16Array(cells.i.length);
  const supply = preserveExisting && cells.goodSupply ? new Float32Array(cells.goodSupply) : new Float32Array(cells.i.length);
  const source = preserveExisting && cells.goodSource ? new Uint8Array(cells.goodSource) : new Uint8Array(cells.i.length);
  if (replaceMarkers) {
    for (const cell of cells.i) {
      if (source[cell] !== GOOD_SOURCE_MARKER) continue;
      resource[cell] = supply[cell] = source[cell] = 0;
    }
  }
  const metadata = {
    naturalCells: countPositive(resource),
    markerCells: 0,
    markerTradeCells: 0,
    markerResources: 0,
    markerGoods: {}
  };

  if (!metadata.naturalCells && !(replaceMarkers && cells.good)) {
    metadata.naturalCells = assignNaturalResourceGoods(pack, rawGoods, random, resource, supply, source);
  }

  if (includeMarkers) {
    const markerStats = assignMarkerResourceGoods(pack, rawGoods, resource, supply, source);
    metadata.markerCells = markerStats.cells;
    metadata.markerTradeCells = markerStats.tradeCells;
    metadata.markerResources = markerStats.markers;
    metadata.markerGoods = markerStats.goods;
  }

  metadata.totalCells = countPositive(resource);
  metadata.supply = round(sumValues(supply), 2);
  metadata.hasMarkerSources = metadata.markerCells > 0;
  return {goods: resource, supply, source, metadata};
}

function selectRawGoodId(pack, cell, rawGoods) {
  const {cells} = pack;
  if (cells.harbor?.[cell]) return 19;
  if (cells.r?.[cell]) return 1 + (cell % 8);
  if ((cells.h[cell] || 0) > 70) return 26 + (cell % 11);
  const biome = cells.biome?.[cell] || 0;
  const index = Math.abs((biome * 7 + cell * 3) % rawGoods.length);
  return rawGoods[index].i;
}

function assignNaturalResourceGoods(pack, rawGoods, random, resource, supply, source) {
  const {cells} = pack;
  const candidates = [];
  for (const cell of cells.i) {
    if ((cells.h[cell] || 0) < 20) continue;
    const suitability = cells.s?.[cell] || 0;
    const population = cells.pop?.[cell] || 0;
    const river = cells.r?.[cell] ? 18 : 0;
    const coast = cells.harbor?.[cell] ? 14 : 0;
    const highland = Math.max(0, (cells.h[cell] || 0) - 50) * 0.45;
    const jitter = random.range(0, 12);
    candidates.push({cell, score: suitability + population * 0.3 + river + coast + highland + jitter});
  }

  candidates.sort((a, b) => b.score - a.score || a.cell - b.cell);
  const target = Math.min(candidates.length, Math.max(0, Math.round(cells.i.length * 0.18)));
  for (let index = 0; index < target; index++) {
    const cell = candidates[index].cell;
    resource[cell] = selectRawGoodId(pack, cell, rawGoods);
    supply[cell] = Math.max(supply[cell] || 0, naturalSupplyScore(candidates[index].score));
    source[cell] = GOOD_SOURCE_NATURAL;
  }
  return target;
}

function assignMarkerResourceGoods(pack, rawGoods, resource, supply, source) {
  const touchedCells = new Set();
  const tradeCells = new Set();
  const goods = {};
  let markers = 0;

  for (const marker of pack.markers || []) {
    if (marker?.category !== "resource") continue;
    const packCell = Number(marker.packCell);
    if (!Number.isInteger(packCell) || packCell < 0 || packCell >= pack.cells.i.length) continue;
    const goodId = markerResourceGoodId(marker, packCell, rawGoods);
    if (!goodId) continue;
    markers++;

    const markerSupply = markerSupplyScore(marker);
    writeResourceCell(resource, supply, source, packCell, goodId, markerSupply, GOOD_SOURCE_MARKER);
    touchedCells.add(packCell);

    const accessCell = markerAccessCell(pack, packCell);
    if (Number.isInteger(accessCell) && accessCell !== packCell) {
      writeResourceCell(resource, supply, source, accessCell, goodId, markerSupply * 0.75, GOOD_SOURCE_MARKER);
      touchedCells.add(accessCell);
      tradeCells.add(accessCell);
    }

    const name = pack.goods?.[goodId]?.name || `good-${goodId}`;
    goods[name] = (goods[name] || 0) + 1;
  }

  return {cells: touchedCells.size, tradeCells: tradeCells.size, markers, goods};
}

function writeResourceCell(resource, supply, source, cell, goodId, nextSupply, nextSource) {
  const currentSource = source[cell] || 0;
  const currentSupply = supply[cell] || 0;
  if (currentSource > nextSource && currentSupply >= nextSupply) return;
  if (currentSource === nextSource && currentSupply > nextSupply) return;
  resource[cell] = goodId;
  supply[cell] = Math.max(currentSupply, nextSupply);
  source[cell] = nextSource;
}

function markerResourceGoodId(marker, cell, rawGoods) {
  const ids = RESOURCE_KEY_GOOD_IDS[marker.resourceKey] || RESOURCE_KEY_GOOD_IDS[marker.type];
  if (ids?.length) return ids[Math.abs((cell + marker.id * 7) % ids.length)];
  return rawGoods[Math.abs((cell + marker.id * 11) % rawGoods.length)]?.i || 0;
}

function markerAccessCell(pack, packCell) {
  if ((pack.cells.h?.[packCell] || 0) >= 20) return packCell;
  const candidates = (pack.cells.c?.[packCell] || [])
    .filter(cell => (pack.cells.h?.[cell] || 0) >= 20)
    .map(cell => ({cell, score: (pack.cells.s?.[cell] || 0) + (pack.cells.pop?.[cell] || 0) * 0.25 + (pack.cells.harbor?.[cell] ? 20 : 0)}))
    .sort((a, b) => b.score - a.score || a.cell - b.cell);
  return candidates[0]?.cell ?? packCell;
}

function naturalSupplyScore(score) {
  return round(clamp(0.7 + Math.sqrt(Math.max(0, score)) / 12, 0.8, 3.2), 2);
}

function markerSupplyScore(marker) {
  return round(clamp(1.4 + Number(marker.economicValue || 0) / 7, 1.5, 5.5), 2);
}

function createMarkets(pack, aliveBurgs, goods, random, options = {}) {
  const markets = [null];
  const locks = options.economyLocks || prepareEconomyRegenerationLocks(pack, options);
  for (const snapshot of locks.marketSnapshots) markets[Number(snapshot.i ?? snapshot.id)] = structuredClone(snapshot);
  if (!aliveBurgs.length) return markets;

  const target = getMarketTarget(pack, aliveBurgs.length, options);
  const lowLandRatio = landRatio(pack) < 0.65;
  const stockScale = getMarketStockScale(pack, options);
  const selected = new Set(locks.marketSnapshots.map(market => Number(market.centerBurgId)));
  const candidates = aliveBurgs
    .map(burg => ({burg, score: marketScore(pack, burg, random)}))
    .sort((a, b) => b.score - a.score || a.burg.i - b.burg.i)
    .map(item => item.burg);

  for (const burg of candidates) {
    if (markets.filter(Boolean).length >= target) break;
    if (selected.has(burg.i)) continue;
    selected.add(burg.i);
    const id = nextAvailableMarketId(markets, locks.marketIds);
    markets[id] = createMarket(id, burg, goods, {lowLandRatio, stockScale});
  }

  return markets;
}

// 选址和分格不看锁。生成交易前再让出被锁的编号，避免并回时把新市场的格也划入旧市场。
function reindexGeneratedMarkets(pack, {ids, centers, cells}, burgs) {
  const owners = pack.cells.market;
  const used = new Set(centers);
  const conflicts = [];
  for (const market of pack.markets) {
    if (!market) continue;
    if (cells.has(market.cell) || used.has(market.centerBurgId)) conflicts.push(market);
    else used.add(market.centerBurgId);
  }
  // 已生成的中心遇到锁时，优先使用本市场内空闲的城镇。没有可用端点就撤去该新市场。
  const available = burg => !used.has(burg.i) && !cells.has(burg.cell);
  for (const market of conflicts) {
    const burg = burgs.find(b => owners[b.cell] === market.i && available(b)) || burgs.find(available);
    if (!burg) {
      pack.markets[market.i] = null;
      continue;
    }
    used.add(burg.i);
    owners[burg.cell] = market.i;
    Object.assign(market, {centerBurgId: burg.i, name: burg.name + "市", cell: burg.cell, state: burg.state, x: burg.x, y: burg.y});
  }
  const moved = new Map();
  for (const id of ids) {
    const market = pack.markets[id];
    if (!market) continue;
    const next = nextAvailableMarketId(pack.markets, ids);
    moved.set(id, next);
    pack.markets[id] = null;
    pack.markets[next] = market;
    market.i = market.id = next;
  }
  for (let i = 0; i < owners.length; i++) {
    const id = moved.get(owners[i]) ?? owners[i];
    owners[i] = !cells.has(i) && pack.markets[id] ? id : 0;
  }
}

function nextAvailableMarketId(markets, reservedIds) {
  let id = 1;
  while (markets[id] || reservedIds.has(id)) id++;
  if (id > 65535) throw economyLockConflict("市场 ID 超出 Uint16 容量", {kind: "economy-market", reason: "market-id-overflow", id});
  return id;
}

function getMarketTarget(pack, burgCount, options) {
  const divisor = isSparseSmallArchipelago(pack, options) ? 50 : 28;
  return clamp(Math.round(burgCount / divisor), Math.min(1, burgCount), Math.min(70, burgCount));
}

function isSparseSmallArchipelago(pack, options) {
  const cellsTarget = Math.max(1000, Number(options.cellsTarget || 100000));
  return String(options.heightmapTemplate || "") === "archipelago" && cellsTarget <= 10000 && pack.cells.i.length < 3500;
}

function marketScore(pack, burg, random) {
  return (
    (burg.capital ? 10000 : 0) +
    (burg.port ? 1200 : 0) +
    (burg.plaza ? 700 : 0) +
    (burg.population || 0) * 120 +
    (pack.cells.s?.[burg.cell] || 0) * 3 +
    random.range(0, 10)
  );
}

function createMarket(id, burg, goods, {lowLandRatio = false, stockScale = 1} = {}) {
  const marketGoods = {};
  for (const good of goods) {
    const baseStock = lowLandRatio ? 5 + ((id * 17 + good.i * 13) % 28) : 10 + ((id * 17 + good.i * 13) % 50);
    marketGoods[good.i] = {
      good: good.i,
      stock: round(baseStock * stockScale),
      price: round(1.2 + ((id * 11 + good.i * 7) % 70) / 10)
    };
  }
  return {
    i: id,
    id,
    name: `${burg.name}市`,
    ...defaultMarketDisplayProperties({i: id, name: `${burg.name}市`}),
    centerBurgId: burg.i,
    cell: burg.cell,
    x: burg.x,
    y: burg.y,
    state: burg.state,
    goods: marketGoods
  };
}

function assignMarketsToCells(pack, markets, locks = null) {
  const {cells} = pack;
  const marketCells = new Uint16Array(cells.i.length);
  const validMarkets = markets.filter(Boolean);
  if (!validMarkets.length) return marketCells;
  const lockedMarketIds = locks?.marketIds || new Set();
  const assignableMarkets = validMarkets.filter(market => !lockedMarketIds.has(Number(market.i ?? market.id)));
  for (const [cell, marketId] of locks?.marketOwners || []) marketCells[cell] = marketId;

  const stateMarkets = new Map();
  for (const market of assignableMarkets) if (market.state > 0 && !stateMarkets.has(market.state)) stateMarkets.set(market.state, market);
  const target = marketCoverageTarget(pack);
  const candidates = [];

  for (const cell of cells.i) {
    const score =
      ((cells.h[cell] || 0) >= 20 ? 1000 : 0) +
      (cells.harbor?.[cell] ? 350 : 0) +
      (cells.burg?.[cell] ? 300 : 0) +
      (cells.s?.[cell] || 0) * 3 +
      (cells.pop?.[cell] || 0) * 0.25 +
      Math.max(0, cells.t?.[cell] || 0) * 20;
    if (!locks?.marketOwners?.has(cell)) candidates.push({cell, score});
  }

  candidates.sort((a, b) => b.score - a.score || a.cell - b.cell);
  const remaining = Math.max(0, target - Number(locks?.marketOwners?.size || 0));
  for (let index = 0; index < Math.min(remaining, candidates.length); index++) {
    const cell = candidates[index].cell;
    if (!assignableMarkets.length) break;
    const stateMarket = stateMarkets.get(cells.state?.[cell]);
    marketCells[cell] = stateMarket?.i || nearestMarketId(cells.p[cell], assignableMarkets);
  }
  return marketCells;
}

function assignMarketsToBurgs(
  pack,
  aliveBurgs,
  markets,
  {preferCellAssignment = false, lockedMarketIds = new Set(), protectedBurgIds = new Set()} = {}
) {
  const validMarkets = markets.filter(Boolean);
  if (!validMarkets.length) return;
  const stateMarkets = new Map();
  for (const market of validMarkets) if (market.state > 0 && !stateMarkets.has(market.state)) stateMarkets.set(market.state, market);

  for (const burg of aliveBurgs) {
    if (protectedBurgIds.has(Number(burg.i))) continue;
    const cellMarket = markets[pack.cells.market?.[burg.cell]];
    const market = preferCellAssignment
      ? cellMarket || stateMarkets.get(burg.state) || validMarkets[0]
      : stateMarkets.get(burg.state) || cellMarket || validMarkets[0];
    burg.market = market.i;
  }

  for (const market of validMarkets) {
    if (preferCellAssignment && !lockedMarketIds.has(Number(market.i ?? market.id))) continue;
    const center = pack.burgs?.[market.centerBurgId];
    if (!center?.i || center.removed) continue;
    if (protectedBurgIds.has(Number(center.i))) continue;
    center.market = market.i;
  }
}

function applyResourceSupplyToMarkets(pack, markets, lockedMarketIds = new Set()) {
  const validMarkets = markets.filter(Boolean);
  const metadata = {
    resourceCells: 0,
    markerResourceCells: 0,
    suppliedMarkets: 0,
    stockBoost: 0,
    goods: {},
    markerGoods: {}
  };
  if (!validMarkets.length) return metadata;

  const suppliedMarkets = new Set();
  for (const cell of pack.cells.i) {
    const goodId = pack.cells.good?.[cell] || 0;
    if (!goodId) continue;
    const marketId = pack.cells.market?.[cell] || nearestMarketId(pack.cells.p[cell], validMarkets);
    const market = markets[marketId];
    const record = market?.goods?.[goodId];
    if (!market || !record) continue;
    if (lockedMarketIds.has(Number(market.i ?? market.id))) continue;

    const markerSource = (pack.cells.goodSource?.[cell] || 0) >= GOOD_SOURCE_MARKER;
    const supply = Number(pack.cells.goodSupply?.[cell] || 1);
    const goodValue = Number(pack.goods?.[goodId]?.value || 2);
    const boost = round((markerSource ? 2.1 : 1) * supply + Math.sqrt(goodValue), 2);
    record.stock = round(Number(record.stock || 0) + boost, 2);
    record.price = round(Math.max(0.5, Number(record.price || 2) - Math.min(0.35, boost * 0.025)), 2);

    market.resourceSupply ??= {};
    market.resourceSupplySources ??= {};
    market.resourceSupply[goodId] = round((market.resourceSupply[goodId] || 0) + boost, 2);
    if (markerSource) market.resourceSupplySources[goodId] = GOOD_SOURCE_MARKER;
    else if (!market.resourceSupplySources[goodId]) market.resourceSupplySources[goodId] = GOOD_SOURCE_NATURAL;

    const goodName = pack.goods?.[goodId]?.name || `good-${goodId}`;
    metadata.resourceCells++;
    metadata.stockBoost = round(metadata.stockBoost + boost, 2);
    metadata.goods[goodName] = round((metadata.goods[goodName] || 0) + boost, 2);
    if (markerSource) {
      metadata.markerResourceCells++;
      metadata.markerGoods[goodName] = round((metadata.markerGoods[goodName] || 0) + boost, 2);
    }
    suppliedMarkets.add(market.i);
  }

  metadata.suppliedMarkets = suppliedMarkets.size;
  return metadata;
}

function applyMarketDemandDiagnostics(pack, markets, goods, lockedMarketIds = new Set()) {
  const validMarkets = markets.filter(Boolean);
  const goodsList = goods.filter(Boolean);
  const marketDemandBase = new Map(validMarkets.map(market => [market.i, {rural: 0, urban: 0, burgs: 0}]));
  const goodSummary = new Map(goodsList.map(good => [good.i, {
    good: good.i,
    name: good.name || `good-${good.i}`,
    demand: 0,
    supply: 0,
    shortage: 0,
    surplus: 0
  }]));
  const metadata = {
    totalDemand: 0,
    totalSupply: 0,
    shortage: 0,
    surplus: 0,
    shortageGoods: 0,
    shortageMarkets: 0,
    topShortages: []
  };

  for (const cell of pack.cells?.i || []) {
    const marketId = pack.cells.market?.[cell] || 0;
    const item = marketDemandBase.get(marketId);
    if (!item || (pack.cells.h?.[cell] || 0) < 20) continue;
    item.rural += Number(pack.cells.pop?.[cell] || 0);
  }

  for (const burg of pack.burgs || []) {
    if (!burg?.i || burg.removed || !burg.market) continue;
    const item = marketDemandBase.get(burg.market);
    if (!item) continue;
    item.urban += Number(burg.population || 0);
    item.burgs++;
  }

  for (const market of validMarkets) {
    if (lockedMarketIds.has(Number(market.i ?? market.id))) continue;
    const base = marketDemandBase.get(market.i) || {rural: 0, urban: 0, burgs: 0};
    let marketDemand = 0;
    let marketSupply = 0;
    let marketShortage = 0;
    let marketSurplus = 0;

    for (const good of goodsList) {
      const record = market.goods?.[good.i];
      if (!record) continue;
      const demand = marketGoodDemand(good, base);
      const supply = round(Number(record.stock || 0) + Number(market.resourceSupply?.[good.i] || 0), 2);
      const gap = round(supply - demand, 2);
      const shortage = round(Math.max(0, -gap), 2);
      const surplus = round(Math.max(0, gap), 2);

      record.demand = demand;
      record.supply = supply;
      record.gap = gap;
      record.shortage = shortage;
      record.surplus = surplus;

      marketDemand = round(marketDemand + demand, 2);
      marketSupply = round(marketSupply + supply, 2);
      marketShortage = round(marketShortage + shortage, 2);
      marketSurplus = round(marketSurplus + surplus, 2);

      const summary = goodSummary.get(good.i);
      if (summary) {
        summary.demand = round(summary.demand + demand, 2);
        summary.supply = round(summary.supply + supply, 2);
        summary.shortage = round(summary.shortage + shortage, 2);
        summary.surplus = round(summary.surplus + surplus, 2);
      }
    }

    market.demandSummary = {
      demand: marketDemand,
      supply: marketSupply,
      gap: round(marketSupply - marketDemand, 2),
      shortage: marketShortage,
      surplus: marketSurplus
    };

    metadata.totalDemand = round(metadata.totalDemand + marketDemand, 2);
    metadata.totalSupply = round(metadata.totalSupply + marketSupply, 2);
    metadata.shortage = round(metadata.shortage + marketShortage, 2);
    metadata.surplus = round(metadata.surplus + marketSurplus, 2);
    if (marketShortage > 0) metadata.shortageMarkets++;
  }

  metadata.shortageGoods = [...goodSummary.values()].filter(item => item.shortage > 0).length;
  metadata.topShortages = [...goodSummary.values()]
    .filter(item => item.shortage > 0)
    .sort((a, b) => b.shortage - a.shortage || a.good - b.good)
    .slice(0, 8)
    .map(item => ({good: item.good, name: item.name, shortage: round(item.shortage, 2)}));
  metadata.balance = round(metadata.totalSupply - metadata.totalDemand, 2);
  return metadata;
}

function marketGoodDemand(good, base) {
  const consumerBase = Math.sqrt(Math.max(0, base.rural)) * 1.15 + Number(base.urban || 0) * 2.4 + Number(base.burgs || 0) * 0.18 + 0.35;
  return round(Math.max(0.05, consumerBase * marketDemandFactor(good)), 2);
}

function marketDemandFactor(good) {
  const coverage = good.demandCoverage || {};
  const urbanCoverage = Number(coverage.urban ?? 0.36);
  const ruralCoverage = Number(coverage.rural ?? 0.28);
  const typeFactor = good.distribution && !good.recipes?.length ? 1.08 : good.recipes?.length ? 0.82 : 1;
  return (0.25 + urbanCoverage * 0.58 + ruralCoverage * 0.34) * typeFactor;
}

function applyPricePropagationDiagnostics(pack, markets, deals, goods, lockedMarketIds = new Set(), existingFlows = null) {
  const validMarkets = (markets || []).filter(Boolean);
  const goodsList = (goods || []).filter(Boolean);
  const flows = existingFlows || buildTradeFlowByMarketGood(pack, deals);
  const metadata = {
    records: 0,
    marketsWithSignals: 0,
    priceRisers: 0,
    priceFallers: 0,
    averageDelta: 0,
    maxDelta: 0,
    topRisers: [],
    topFallers: []
  };
  const topSignals = [];
  let totalDelta = 0;

  for (const market of validMarkets) {
    if (lockedMarketIds.has(Number(market.i ?? market.id))) continue;
    let marketDelta = 0;
    let marketPressureGoods = 0;
    let marketTradeIn = 0;
    let marketTradeOut = 0;

    for (const good of goodsList) {
      const record = market.goods?.[good.i];
      if (!record) continue;
      const flow = flows.get(flowKey(market.i, good.i)) || emptyMarketGoodFlow();
      const localPrice = Number(record.price || 0);
      const demand = Number(record.demand || 0);
      const supply = Number(record.supply || record.stock || 0);
      const shortage = Number(record.shortage || 0);
      const surplus = Number(record.surplus || 0);
      const resourceSupply = Number(market.resourceSupply?.[good.i] || 0);
      const demandBase = Math.max(1, demand);
      const tradeBase = Math.max(1, demand + supply);
      const demandPressure = clamp((shortage - surplus * 0.25) / demandBase, -0.28, 0.42);
      const tradePressure = clamp((flow.outUnits - flow.inUnits) / tradeBase, -0.18, 0.24);
      const resourceRelief = clamp(resourceSupply / demandBase, 0, 0.22);
      const pressure = round(demandPressure + tradePressure - resourceRelief, 3);
      const effectivePrice = round(Math.max(0.35, localPrice * (1 + pressure)), 2);
      const delta = round(effectivePrice - localPrice, 2);

      record.localPrice = round(localPrice, 2);
      record.effectivePrice = effectivePrice;
      record.priceDelta = delta;
      record.pricePressure = pressure;
      record.tradeInUnits = round(flow.inUnits, 2);
      record.tradeOutUnits = round(flow.outUnits, 2);
      record.netTradeUnits = round(flow.inUnits - flow.outUnits, 2);
      record.tradeInValue = round(flow.inValue, 2);
      record.tradeOutValue = round(flow.outValue, 2);
      record.netTradeValue = round(flow.inValue - flow.outValue, 2);

      metadata.records++;
      totalDelta = round(totalDelta + delta, 2);
      marketDelta = round(marketDelta + delta, 2);
      marketTradeIn = round(marketTradeIn + flow.inValue, 2);
      marketTradeOut = round(marketTradeOut + flow.outValue, 2);
      metadata.maxDelta = round(Math.max(metadata.maxDelta, Math.abs(delta)), 2);
      if (delta > 0.01) metadata.priceRisers++;
      if (delta < -0.01) metadata.priceFallers++;
      if (Math.abs(delta) > 0.01) {
        marketPressureGoods++;
        topSignals.push({
          market: market.i,
          marketName: market.name,
          good: good.i,
          name: good.name || `good-${good.i}`,
          delta,
          effectivePrice,
          localPrice: round(localPrice, 2)
        });
      }
    }

    market.priceSummary = {
      averageDelta: round(marketDelta / Math.max(1, goodsList.length), 3),
      pressureGoods: marketPressureGoods,
      tradeInValue: marketTradeIn,
      tradeOutValue: marketTradeOut,
      netTradeValue: round(marketTradeIn - marketTradeOut, 2)
    };
    if (marketPressureGoods) metadata.marketsWithSignals++;
  }

  metadata.averageDelta = round(totalDelta / Math.max(1, metadata.records), 3);
  metadata.topRisers = topSignals
    .filter(item => item.delta > 0)
    .sort((a, b) => b.delta - a.delta || a.market - b.market || a.good - b.good)
    .slice(0, 8);
  metadata.topFallers = topSignals
    .filter(item => item.delta < 0)
    .sort((a, b) => a.delta - b.delta || a.market - b.market || a.good - b.good)
    .slice(0, 8);
  return metadata;
}

function buildTradeFlowByMarketGood(pack, deals) {
  const flows = new Map();
  for (const deal of deals || []) {
    if (!deal) continue;
    const goodId = Number(deal.good || 0);
    if (!goodId) continue;
    const units = Number(deal.units || 0);
    const value = round(units * Number(deal.price || 0), 2);
    const sellerMarket = tradePartyMarketId(pack, deal.sellerType, deal.seller);
    const buyerMarket = tradePartyMarketId(pack, deal.buyerType, deal.buyer);

    if (sellerMarket) {
      const flow = ensureMarketGoodFlow(flows, sellerMarket, goodId);
      flow.outUnits = round(flow.outUnits + units, 2);
      flow.outValue = round(flow.outValue + value, 2);
    }
    if (buyerMarket) {
      const flow = ensureMarketGoodFlow(flows, buyerMarket, goodId);
      flow.inUnits = round(flow.inUnits + units, 2);
      flow.inValue = round(flow.inValue + value, 2);
    }
  }
  return flows;
}

function tradePartyMarketId(pack, type, id) {
  if (type === "market") return Number(id || 0);
  if (type === "burg") return Number(pack?.burgs?.[id]?.market || 0);
  return 0;
}

export function editedMarketBalances(pack, market, populationDelta, dealChanges) {
  const goods = (pack.goods || []).filter(Boolean);
  const next = {...market, goods: structuredClone(market.goods)};
  const flows = new Map();
  const summary = {demand: 0, supply: 0, shortage: 0, surplus: 0};
  for (const good of goods) {
    const record = next.goods[good.i];
    if (!record) continue;
    const demand = round(Math.max(0.05, record.demand + populationDelta * 2.4 * marketDemandFactor(good)), 2);
    const gap = round(record.supply - demand, 2);
    Object.assign(record, {demand, gap, shortage: Math.max(0, -gap), surplus: Math.max(0, gap)});
    for (const key of Object.keys(summary)) summary[key] = round(summary[key] + record[key], 2);
    flows.set(flowKey(market.i, good.i), {inUnits: record.tradeInUnits || 0, outUnits: record.tradeOutUnits || 0,
      inValue: record.tradeInValue || 0, outValue: record.tradeOutValue || 0});
  }
  for (const {deal, delta} of dealChanges) {
    const flow = flows.get(flowKey(market.i, deal.good));
    if (!flow) continue;
    for (const [side, party] of [["in", "buyer"], ["out", "seller"]]) {
      if (tradePartyMarketId(pack, deal[party + "Type"], deal[party]) !== market.i) continue;
      flow[side + "Units"] += delta;
      flow[side + "Value"] += round(deal.units * deal.price, 2) - round((deal.units - delta) * deal.price, 2);
    }
  }
  applyPricePropagationDiagnostics(pack, [next], [], goods, new Set(), flows);
  return {goods: next.goods, demandSummary: {...summary, gap: round(summary.supply - summary.demand, 2)}, priceSummary: next.priceSummary};
}

// 全图榜单只汇总市场已缓存的条目，无需重新遍历地块、定价或生成交易。
export function summarizeMarketBalances(pack) {
  const demand = {totalDemand: 0, totalSupply: 0, shortage: 0, surplus: 0, shortageMarkets: 0};
  const prices = {records: 0, marketsWithSignals: 0, priceRisers: 0, priceFallers: 0, maxDelta: 0};
  const shortages = new Map(), risers = [], fallers = [];
  let totalDelta = 0;
  for (const market of pack.markets || []) {
    const summary = market?.demandSummary;
    if (!summary) continue;
    demand.totalDemand += summary.demand;
    demand.totalSupply += summary.supply;
    demand.shortage += summary.shortage;
    demand.surplus += summary.surplus;
    if (summary.shortage > 0) demand.shortageMarkets++;
    if (market.priceSummary?.pressureGoods) prices.marketsWithSignals++;
    for (const good of pack.goods || []) {
      const row = good && market.goods?.[good.i];
      if (!row) continue;
      if (row.shortage) shortages.set(good.i, (shortages.get(good.i) || 0) + row.shortage);
      if (!Number.isFinite(row.priceDelta)) continue;
      const delta = row.priceDelta;
      prices.records++;
      totalDelta += delta;
      prices.maxDelta = Math.max(prices.maxDelta, Math.abs(delta));
      if (Math.abs(delta) <= 0.01) continue;
      const item = {market: market.i, marketName: market.name, good: good.i, name: good.name || `good-${good.i}`,
        delta, effectivePrice: row.effectivePrice, localPrice: row.localPrice};
      (delta > 0 ? risers : fallers).push(item);
    }
  }
  for (const key of ["totalDemand", "totalSupply", "shortage", "surplus"]) demand[key] = round(demand[key], 2);
  demand.balance = round(demand.totalSupply - demand.totalDemand, 2);
  demand.shortageGoods = shortages.size;
  demand.topShortages = [...shortages].map(([good, value]) => ({good, name: pack.goods[good]?.name || `good-${good}`, shortage: round(value, 2)}))
    .sort((a, b) => b.shortage - a.shortage || a.good - b.good).slice(0, 8);
  prices.priceRisers = risers.length;
  prices.priceFallers = fallers.length;
  prices.topRisers = risers.sort((a, b) => b.delta - a.delta || a.market - b.market || a.good - b.good).slice(0, 8);
  prices.topFallers = fallers.sort((a, b) => a.delta - b.delta || a.market - b.market || a.good - b.good).slice(0, 8);
  prices.averageDelta = round(totalDelta / Math.max(1, prices.records), 3);
  return {demand, pricePropagation: prices};
}

function ensureMarketGoodFlow(flows, marketId, goodId) {
  const key = flowKey(marketId, goodId);
  let flow = flows.get(key);
  if (!flow) {
    flow = emptyMarketGoodFlow();
    flows.set(key, flow);
  }
  return flow;
}

function emptyMarketGoodFlow() {
  return {inUnits: 0, outUnits: 0, inValue: 0, outValue: 0};
}

function flowKey(marketId, goodId) {
  return `${marketId}:${goodId}`;
}

function nearestMarketId(point, markets) {
  let best = markets[0];
  let bestDistance = Infinity;
  for (const market of markets) {
    const distance = squaredDistance(point, [market.x, market.y]);
    if (distance < bestDistance) {
      best = market;
      bestDistance = distance;
    }
  }
  return best.i;
}

function initializeTaxRates(states, random, protectedStateIds = new Set()) {
  for (const state of states) {
    if (protectedStateIds.has(Number(state.i))) continue;
    const governmentEffects = getGovernmentEffects(state);
    state.salesTax = round((0.12 + random.range(0, 0.06)) * governmentEffects.taxMultiplier, 3);
    state.pollTax = round((0.16 + random.range(0, 0.07)) * governmentEffects.taxMultiplier, 3);
    state.governmentEconomicModifier = round(governmentEffects.economyMultiplier, 3);
    state.governmentTradeModifier = round(governmentEffects.tradeMultiplier, 3);
    state.treasury = 0;
  }
}

function createProductionAndDeals(pack, aliveBurgs, goods, rawGoods, manufacturedGoods, states, random, options = {}) {
  const supplyRankings = new Map();
  const locks = options.economyLocks || prepareEconomyRegenerationLocks(pack, options);
  const protectedStateIds = options.protectedStateIds || regenerationSnapshotIds(options.lockedStates);
  const protectedBurgIds = options.protectedBurgIds || collectProtectedEconomyBurgIds(pack, locks, options);
  const deals = locks.dealSnapshots.map(deal => structuredClone(deal));
  const stateDealTax = new Map();
  const statesById = new Map(states.map(state => [state.i, state]));
  const distanceContext = createTradeDistanceContext(pack, options);
  const localProductionRate = getLocalProductionRate(options);
  const dealProductWeight = getDealProductWeight(options);
  const dealValueScale = getDealValueScale(options);
  const dealGoods = getDealGoods(goods, options);
  const dealGoodIds = new Set(dealGoods.map(good => good.i));
  const rawDealGoods = rawGoods.filter(good => dealGoodIds.has(good.i));
  const marketToBurgDeals = getMarketToBurgDealCount(pack, options);
  const markets = (pack.markets || []).filter(Boolean);
  const marketTradeLinks = getMarketTradeLinks(markets.length, options);
  const expectedDeals = aliveBurgs.length * (marketToBurgDeals + 3) + markets.length * marketTradeLinks;
  const dealAllocation = {
    reservedIds: new Set(locks.dealIds),
    remaining: locks.allDealsLocked ? 0 : Math.max(0, expectedDeals - locks.dealSnapshots.length),
    cursor: 0
  };
  for (const deal of deals) {
    if (!deal) continue;
    const sellerState = partyState(pack, deal.sellerType, deal.seller);
    if (sellerState > 0) stateDealTax.set(sellerState, round((stateDealTax.get(sellerState) || 0) + Number(deal.tax || 0)));
  }

  for (const burg of aliveBurgs) {
    if (protectedBurgIds.has(Number(burg.i))) continue;
    burg.production = [];
    const development = cityDevelopmentEffects(burg).economy;
    const localMarket = pack.markets?.[burg.market];
    const localGood = selectMarketDealGood(localMarket, rawGoods, burg.i, 0, rawGoods[(burg.i * 7) % rawGoods.length], supplyRankings);
    const localGoodId = pack.cells.good?.[burg.cell] || localGood.good.i;
    if (shouldCreateLocalProduction(burg.i, localProductionRate)) {
      burg.production.push({goodId: localGoodId, units: productionUnits(burg, development)});
    }

    for (let index = 0; index < 7; index++) {
      const good = manufacturedGoods[(burg.i * 5 + index * 11) % manufacturedGoods.length];
      burg.production.push({
        goodId: good.i,
        units: productionUnits(burg, development, index),
        recipe: productionRecipe(good)
      });
    }

    if (!localMarket) {
      Object.assign(burg, burgOutput(burg, dealProductWeight, development));
      continue;
    }
    for (let index = 0; index < marketToBurgDeals; index++) {
      const selectedGood = selectMarketDealGood(localMarket, dealGoods, burg.i, index, dealGoods[(burg.i * 13 + index * 7) % dealGoods.length], supplyRankings);
      const deal = addDeal({
        pack,
        deals,
        statesById,
        stateDealTax,
        goodId: selectedGood.good.i,
        sellerType: "market",
        seller: burg.market,
        buyerType: "burg",
        buyer: burg.i,
        units: development,
        price: marketPrice(localMarket, selectedGood.good.i),
        valueScale: dealValueScale,
        source: selectedGood.source,
        distanceContext,
        dealAllocation
      });
      if (deal) burg.production.push({dealId: deal.i});
    }

    for (let index = 0; index < 3; index++) {
      const fallbackGoodId = rawDealGoods[(burg.i * 3 + index * 5) % rawDealGoods.length]?.i ?? dealGoods[(burg.i + index) % dealGoods.length].i;
      const selectedGood = selectMarketDealGood(localMarket, rawDealGoods.length ? rawDealGoods : dealGoods, burg.i, index + 17, {i: fallbackGoodId}, supplyRankings);
      const goodId = index === 0 && dealGoodIds.has(localGoodId) ? localGoodId : selectedGood.good.i;
      const deal = addDeal({
        pack,
        deals,
        statesById,
        stateDealTax,
        goodId,
        sellerType: "burg",
        seller: burg.i,
        buyerType: "market",
        buyer: burg.market,
        units: (0.8 + (index % 2) * 0.2) * development,
        price: marketPrice(localMarket, goodId) * 0.75,
        valueScale: dealValueScale,
        source: selectedGood.source,
        distanceContext,
        dealAllocation
      });
      if (deal) burg.production.push({dealId: deal.i});
    }

    Object.assign(burg, burgOutput(burg, dealProductWeight, development));
  }

  for (let marketIndex = 0; marketIndex < markets.length; marketIndex++) {
    const market = markets[marketIndex];
    for (let index = 0; index < marketTradeLinks; index++) {
      const buyer = markets[(marketIndex + index + 1) % markets.length];
      if (!buyer || buyer.i === market.i) continue;
      const selectedGood = selectMarketDealGood(market, dealGoods, market.i, index, dealGoods[(market.i * 17 + index * 9) % dealGoods.length], supplyRankings);
      addDeal({
        pack,
        deals,
        statesById,
        stateDealTax,
        goodId: selectedGood.good.i,
        sellerType: "market",
        seller: market.i,
        buyerType: "market",
        buyer: buyer.i,
        units: 1.5 + (index % 3) * 0.25,
        price: marketPrice(market, selectedGood.good.i),
        valueScale: dealValueScale,
        source: selectedGood.source,
        distanceContext,
        dealAllocation
      });
    }
  }

  attachLockedDealsToBurgProduction(pack, locks.dealSnapshots);
  deals.sort((left, right) => Number(left.i ?? left.id) - Number(right.i ?? right.id));
  for (const state of states) {
    if (protectedStateIds.has(Number(state.i))) continue;
    state._economyDealTax = stateDealTax.get(state.i) || 0;
  }
  return deals;
}

function attachLockedDealsToBurgProduction(pack, deals) {
  for (const deal of deals) {
    if (!deal) continue;
    const id = Number(deal.i ?? deal.id);
    for (const [type, party] of [[deal.sellerType, deal.seller], [deal.buyerType, deal.buyer]]) {
      if (type !== "burg") continue;
      const burg = pack.burgs?.[party];
      if (!burg?.i || burg.removed) continue;
      burg.production ??= [];
      if (!burg.production.some(record => Number(record?.dealId) === id)) burg.production.push({dealId: id});
    }
  }
}

function getDealGoods(goods, options) {
  if (String(options.heightmapTemplate || "") !== "archipelago") return goods;
  return goods.slice(0, Math.min(goods.length, 64));
}

function selectMarketDealGood(market, goods, saltA, saltB, fallback, supplyRankings) {
  const fallbackGood = fallback || goods[Math.abs((saltA + saltB) % goods.length)];
  if (((saltA * 31 + saltB * 17) % 100) >= 58) return {good: fallbackGood, source: "scheduled"};
  let marketRankings = supplyRankings.get(market);
  if (!marketRankings) supplyRankings.set(market, marketRankings = new Map());
  let supplied = marketRankings.get(goods);
  if (!supplied) {
    supplied = marketSupplyRanking(market, goods);
    marketRankings.set(goods, supplied);
  }
  if (!supplied.length) return {good: fallbackGood, source: "scheduled"};
  const selected = supplied[Math.abs((saltA * 13 + saltB * 7) % supplied.length)];
  return {good: selected.good, source: selected.source};
}

function marketSupplyRanking(market, goods) {
  const allowed = new Set(goods.map(good => good.i));
  return Object.entries(market?.resourceSupply || {})
    .map(([goodId, supply]) => ({
      goodId: Number(goodId),
      supply: Number(supply || 0),
      source: market.resourceSupplySources?.[goodId] >= GOOD_SOURCE_MARKER ? "marker-resource" : "market-resource"
    }))
    .filter(item => allowed.has(item.goodId) && item.supply > 0)
    .sort((a, b) => b.supply - a.supply || a.goodId - b.goodId)
    .map(item => ({good: goods.find(good => good.i === item.goodId), source: item.source}));
}

function productionRecipe(good) {
  const recipe = good.recipes?.[0] || {};
  return Object.entries(recipe).map(([goodId, units]) => ({goodId: Number(goodId), units}));
}

function shouldCreateLocalProduction(burgId, rate) {
  return ((burgId * 37) % 1000) / 1000 < rate;
}

function getLocalProductionRate(options) {
  const cellsTarget = Math.max(1000, Number(options.cellsTarget || 100000));
  return clamp(0.3 + 0.35 * Math.sqrt(clamp(cellsTarget / 100000, 0.01, 1)), 0.32, 0.65);
}

function getMarketTradeLinks(markets, options) {
  if (markets < 2) return 0;
  const cellsTarget = Math.max(1000, Number(options.cellsTarget || 100000));
  const maxLinks = markets < 16 ? 6 : 14;
  const minLinks = markets < 16 ? 5 : 10;
  const scaledLinks = Math.round(5 + (maxLinks - 5) * Math.sqrt(clamp(cellsTarget / 100000, 0.01, 1)));
  return Math.min(markets - 1, clamp(scaledLinks, minLinks, maxLinks));
}

function getMarketToBurgDealCount(pack, options) {
  return isSparseSmallArchipelago(pack, options) ? 10 : 15;
}

function productionUnits(burg, development, recipeIndex = null) {
  const population = Number(burg.population) || 0;
  return round((recipeIndex === null ? 1 + population * 0.25 : 0.6 + population * 0.08 + recipeIndex * 0.05) * development);
}

function burgOutput(burg, dealProductWeight, development) {
  const base = calculateBurgProduct(burg, dealProductWeight);
  return {product: round(base * development), treasury: round((base * 0.35 + (burg.population || 0) * 0.5) * development)};
}

export function editedBurgOutput(burg, options) {
  const development = cityDevelopmentEffects(burg).economy;
  let recipeIndex = 0;
  const production = burg.production.map(record => record?.goodId
    ? {...record, units: productionUnits(burg, development, record.recipe ? recipeIndex++ : null)} : record);
  return {production, ...burgOutput(burg, getDealProductWeight(options), development)};
}

function calculateBurgProduct(burg, dealProductWeight) {
  let productionRecords = 0;
  let dealRecords = 0;

  for (const record of burg.production || []) {
    if (record.goodId) productionRecords++;
    else if (record.dealId !== undefined) dealRecords++;
  }

  return round((burg.population || 0) * 4 + productionRecords * 0.8 + dealRecords * dealProductWeight);
}

function getDealProductWeight(options) {
  const cellsTarget = Math.max(1000, Number(options.cellsTarget || 100000));
  return 0.8 * Math.sqrt(clamp(cellsTarget / 100000, 0.01, 1));
}

function getDealValueScale(options) {
  const cellsTarget = Math.max(1000, Number(options.cellsTarget || 100000));
  return clamp((cellsTarget / 100000) ** 0.18, 0.66, 1);
}

function addDeal({pack, deals, statesById, stateDealTax, goodId, sellerType, seller, buyerType, buyer, units, price, valueScale = 1, source = "scheduled", distanceContext = null, dealAllocation = null}) {
  if (dealAllocation && dealAllocation.remaining <= 0) return null;
  const sellerState = partyState(pack, sellerType, seller);
  const sellerStateItem = statesById.get(sellerState);
  const salesTax = sellerStateItem?.salesTax || 0.15;
  const tradeMultiplier = sellerStateItem?.governmentTradeModifier || 1;
  const roundedUnits = round(units);
  const basePrice = round(price * valueScale * tradeMultiplier);
  const distance = tradePartyDistance(pack, sellerType, seller, buyerType, buyer);
  const distanceRate = tradeDistanceRate(distance, sellerType, buyerType, distanceContext);
  const distanceMultiplier = round(1 + distanceRate, 3);
  const distanceCost = round(basePrice * distanceRate);
  const roundedPrice = round(basePrice + distanceCost);
  const dealId = allocateDealId(dealAllocation, deals);
  const taxable = dealId % 5 === 0;
  const tax = taxable ? round(roundedUnits * roundedPrice * salesTax * 3) : 0;
  const deal = {
    i: dealId,
    good: goodId,
    sellerType,
    seller,
    buyerType,
    buyer,
    units: roundedUnits,
    basePrice,
    price: roundedPrice,
    distance: Number.isFinite(distance) ? round(distance, 2) : null,
    distanceCost,
    distanceMultiplier,
    tax,
    source
  };
  deals.push(deal);
  if (dealAllocation) dealAllocation.remaining--;
  if (sellerState > 0) stateDealTax.set(sellerState, round((stateDealTax.get(sellerState) || 0) + tax));
  return deal;
}

function allocateDealId(allocation, deals) {
  if (!allocation) {
    const used = new Set(deals.map(deal => Number(deal?.i ?? deal?.id)).filter(Number.isInteger));
    let id = 0;
    while (used.has(id)) id++;
    return id;
  }
  while (allocation.reservedIds.has(allocation.cursor)) allocation.cursor++;
  const id = allocation.cursor++;
  allocation.reservedIds.add(id);
  return id;
}

function createTradeDistanceContext(pack, options = {}) {
  const extent = pointExtent(pack?.cells?.p || []);
  const width = Math.max(1, Number(options.graphWidth || 0) || extent.width || 1440);
  const height = Math.max(1, Number(options.graphHeight || 0) || extent.height || 960);
  return {
    diagonal: Math.max(1, Math.hypot(width, height))
  };
}

function pointExtent(points) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of points || []) {
    if (!Array.isArray(point) || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) continue;
    minX = Math.min(minX, point[0]);
    minY = Math.min(minY, point[1]);
    maxX = Math.max(maxX, point[0]);
    maxY = Math.max(maxY, point[1]);
  }
  return Number.isFinite(minX) ? {width: maxX - minX, height: maxY - minY} : {width: 0, height: 0};
}

function tradePartyDistance(pack, sellerType, seller, buyerType, buyer) {
  const from = tradePartyPoint(pack, sellerType, seller);
  const to = tradePartyPoint(pack, buyerType, buyer);
  if (!from || !to) return null;
  return Math.hypot(from[0] - to[0], from[1] - to[1]);
}

function tradePartyPoint(pack, type, id) {
  if (type === "burg") {
    const burg = pack?.burgs?.[id];
    return Number.isFinite(burg?.x) && Number.isFinite(burg?.y) ? [burg.x, burg.y] : null;
  }
  const market = pack?.markets?.[id];
  const center = pack?.burgs?.[market?.centerBurgId];
  const x = Number.isFinite(market?.x) ? market.x : center?.x;
  const y = Number.isFinite(market?.y) ? market.y : center?.y;
  return Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null;
}

function tradeDistanceRate(distance, sellerType, buyerType, context) {
  if (!Number.isFinite(distance) || distance <= 0) return 0;
  const normalized = distance / Math.max(1, Number(context?.diagonal || 1));
  const routeWeight = sellerType === "market" && buyerType === "market" ? 1.25 : 0.72;
  return round(clamp(normalized * routeWeight * 0.26, 0, 0.28), 4);
}

function summarizeTradeDistance(deals) {
  const distances = deals.map(deal => Number(deal.distance)).filter(Number.isFinite);
  const costs = deals.map(deal => Number(deal.distanceCost || 0));
  return {
    dealsWithDistance: distances.length,
    averageDistance: round(average(distances), 2),
    maxDistance: round(Math.max(0, ...distances), 2),
    totalDistanceCost: round(sumValues(costs), 2),
    averageDistanceCost: round(average(costs), 3)
  };
}

function partyState(pack, type, id) {
  if (type === "burg") return pack.burgs?.[id]?.state || 0;
  if (type === "market") {
    const market = pack.markets?.[id];
    return pack.burgs?.[market?.centerBurgId]?.state || 0;
  }
  return 0;
}

function collectStateTreasuries(states, deals, markets, pack, protectedStateIds = new Set()) {
  const dealTaxByState = new Map();
  const marketsById = new Map((markets || []).filter(Boolean).map(market => [market.i, market]));
  for (const deal of deals) {
    if (!deal) continue;
    const tax = Number(deal.tax || 0);
    if (!tax) continue;
    const stateId =
      deal.sellerType === "burg"
        ? pack.burgs?.[deal.seller]?.state
        : pack.burgs?.[marketsById.get(deal.seller)?.centerBurgId]?.state;
    if (!Number.isInteger(stateId) || stateId <= 0) continue;
    dealTaxByState.set(stateId, round((dealTaxByState.get(stateId) || 0) + tax));
  }

  for (const state of states) {
    if (protectedStateIds.has(Number(state.i))) continue;
    const pollTax = round(Number(state.pollTax || 0) * (Number(state.rural || 0) + Number(state.urban || 0)));
    state.treasury = round((dealTaxByState.get(state.i) || 0) + pollTax);
    delete state._economyDealTax;
  }
}

export function refreshPoliticalEconomicPower(
  pack,
  {protectedStateIds = new Set(), protectedProvinceIds = new Set()} = {}
) {
  const markerEconomy = pack.metadata?.markerResourceEconomy || {};
  const states = (pack.states || []).filter(state => state?.i && !state.removed);
  const provinces = (pack.provinces || []).filter(province => province?.i && !province.removed);
  const cityPower = collectCityPower(pack);
  const stateAverages = politicalAverages(states, cityPower.states);
  const provinceAverages = politicalAverages(provinces, cityPower.provinces);
  let statesWithResources = 0;
  let provincesWithResources = 0;

  for (const state of states) {
    if (!protectedStateIds.has(Number(state.i))) {
      applyPoliticalPowerFields(state, stateAverages, {
        kind: "state",
        treasury: Number(state.treasury || 0),
        population: Number(state.rural || 0) + Number(state.urban || 0),
        settlementDevelopment: cityPower.states.get(state.i)?.weight || 0,
        area: Number(state.area || state.cells || 0)
      });
    }
    if (Number(state.resourcePotential || 0) > 0) statesWithResources++;
  }

  for (const province of provinces) {
    const populationBase = Number(province.rural || 0) + Number(province.urban || 0);
    if (!protectedProvinceIds.has(Number(province.i))) {
      applyPoliticalPowerFields(province, provinceAverages, {
        kind: "province",
        treasury: populationBase * 0.2,
        population: populationBase,
        settlementDevelopment: cityPower.provinces.get(province.i)?.weight || 0,
        area: Number(province.area || province.cells || 0)
      });
    }
    if (Number(province.resourcePotential || 0) > 0) provincesWithResources++;
  }

  return {
    economicMarkers: Number(markerEconomy.economicMarkers || 0),
    resourceMarkers: Number(markerEconomy.resourceMarkers || 0),
    economicPotential: round(markerEconomy.economicPotential || 0),
    resourcePotential: round(markerEconomy.resourcePotential || 0),
    statesWithResources,
    provincesWithResources
  };
}

function regenerationSnapshotIds(snapshots) {
  return new Set((snapshots || []).map(snapshot => Number(snapshot?.id ?? snapshot?.i)).filter(Number.isInteger));
}

function collectProtectedEconomyBurgIds(pack, locks, options = {}) {
  const ids = new Set();
  const protectedStateIds = regenerationSnapshotIds(options.lockedStates);
  const protectedProvinceIds = regenerationSnapshotIds(options.lockedProvinces);
  for (const city of options.lockedCities || []) {
    const burgId = Number(city?.burgId);
    if (Number.isInteger(burgId) && burgId > 0) ids.add(burgId);
  }
  for (const burg of pack?.burgs || []) {
    if (!burg?.i || burg.removed) continue;
    if (protectedStateIds.has(Number(burg.state)) || protectedProvinceIds.has(Number(burg.province))) {
      ids.add(Number(burg.i));
    }
  }
  const marketsById = new Map((pack?.markets || []).filter(Boolean).map(market => [Number(market.i ?? market.id), market]));
  for (const market of locks.marketSnapshots || []) {
    const burgId = Number(market?.centerBurgId);
    if (Number.isInteger(burgId) && burgId > 0) ids.add(burgId);
  }
  for (const deal of locks.dealSnapshots || []) {
    for (const [type, id] of [[deal?.sellerType, deal?.seller], [deal?.buyerType, deal?.buyer]]) {
      const burgId = type === "burg" ? Number(id) : type === "market" ? Number(marketsById.get(Number(id))?.centerBurgId) : 0;
      if (Number.isInteger(burgId) && burgId > 0) ids.add(burgId);
    }
  }
  return ids;
}

function politicalAverages(groups, cityPower) {
  return {
    population: average(groups.map(group => Number(group?.rural || 0) + Number(group?.urban || 0))),
    area: average(groups.map(group => Number(group?.area || group?.cells || 0))),
    burgs: average(groups.map(group => cityPower ? cityPower.get(group.i)?.count || 0 : Number(group.burgs) || 0)),
    economy: average(groups.map(group => {
      const population = Number(group?.rural || 0) + Number(group?.urban || 0);
      const base = Number(group?.treasury || 0) || population * 0.2;
      return base + Number(group?.markerEconomicPotential || 0);
    }))
  };
}

// 只读取所辖城镇的既有连接；缩放基准使用已有行政统计。
export function editedPoliticalPower(pack, kind, group) {
  const groups = (kind === "state" ? pack.states : pack.provinces).filter(item => item?.i && !item.removed);
  let settlementDevelopment = 0;
  for (const burg of pack.burgs || []) {
    if (!burg?.i || burg.removed || Number(burg[kind] ?? pack.cells[kind]?.[burg.cell]) !== group.i) continue;
    let connections = 0;
    for (const id of Object.values(pack.cells.routes?.[burg.cell] || {})) {
      const route = pack.routes?.[id];
      if (!route || route.removed) continue;
      const type = route.group || route.type;
      if (type === "roads" || type === "road") connections |= 1;
      if (type === "trails" || type === "trail") connections |= 2;
      if (type === "searoutes" || type === "searoute") connections |= 4;
    }
    settlementDevelopment += cityPowerContribution(burg, connections);
  }
  const population = Number(group.rural || 0) + Number(group.urban || 0);
  const result = {...group};
  applyPoliticalPowerFields(result, politicalAverages(groups), {kind, population, settlementDevelopment,
    treasury: kind === "state" ? Number(group.treasury || 0) : population * 0.2, area: Number(group.area || group.cells || 0)});
  return Object.fromEntries(["resourcePower", "economicPower", "populationPower", "territoryPower", "settlementPower", "powerScore", "militarySupply"]
    .map(key => [key, result[key]]));
}

function applyPoliticalPowerFields(group, averages, context) {
  const markerPotential = Number(group.markerEconomicPotential || 0);
  const resourcePotential = Number(group.resourcePotential || 0);
  const governmentEffects = context.kind === "state" ? getGovernmentEffects(group) : null;
  const governmentEconomyModifier = governmentEffects?.economyMultiplier || 1;
  const economicPower = (Number(context.treasury || 0) + markerPotential) * governmentEconomyModifier;
  const populationScore = relativeScore(context.population, averages.population, 42);
  const territoryScore = relativeScore(context.area, averages.area, context.kind === "state" ? 18 : 14);
  const settlementScore = relativeScore(context.settlementDevelopment, averages.burgs, context.kind === "state" ? 20 : 16);
  const economyScore = relativeScore(economicPower, averages.economy, context.kind === "state" ? 28 : 22);
  const resourceScore = Math.sqrt(Math.max(0, resourcePotential)) * (context.kind === "state" ? 5.5 : 4.5);
  const markerScore = Math.sqrt(Math.max(0, markerPotential)) * 2;

  group.resourcePower = round(resourceScore, 2);
  group.economicPower = round(economicPower, 2);
  if (context.kind === "state") {
    group.governmentEconomicModifier = round(governmentEconomyModifier, 3);
    group.governmentTradeModifier = round(governmentEffects?.tradeMultiplier || 1, 3);
  }
  group.populationPower = round(populationScore, 2);
  group.territoryPower = round(territoryScore, 2);
  group.settlementPower = round(settlementScore, 2);
  group.powerScore = round(populationScore + territoryScore + settlementScore + economyScore + resourceScore + markerScore, 2);
  group.militarySupply = round(1 + clamp(resourcePotential / 320, 0, 0.18) + clamp(Math.sqrt(Math.max(0, economicPower)) / 240, 0, 0.12), 3);
}

function relativeScore(value, averageValue, weight) {
  const numeric = Math.max(0, Number(value || 0));
  const baseline = Math.max(1, Number(averageValue || 0));
  return Math.sqrt(numeric / baseline) * weight;
}

function marketPrice(market, goodId) {
  return Number(market?.goods?.[goodId]?.price || 2);
}

function squaredDistance(a, b) {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  return dx * dx + dy * dy;
}

function countPositive(values) {
  let count = 0;
  for (const value of values || []) if (value > 0) count++;
  return count;
}

function average(values = []) {
  return values.length ? values.reduce((sum, value) => sum + Number(value || 0), 0) / values.length : 0;
}

function sumValues(values = []) {
  let total = 0;
  for (const value of values || []) total += Number(value || 0);
  return total;
}

function marketCoverageTarget(pack) {
  const ratio = clamp(landRatio(pack) + 0.02, 0.55, 0.9);
  return Math.min(pack.cells.i.length, Math.max(0, Math.round(pack.cells.i.length * ratio)));
}

function getMarketStockScale(pack, options) {
  if (isSparseSmallArchipelago(pack, options)) return 0.41;
  const cellsTarget = Math.max(1000, Number(options.cellsTarget || 100000));
  const scale = clamp((cellsTarget / 100000) ** 0.92, 0.12, 1);
  return isDryLowRiverPeninsula(pack, options, cellsTarget) ? scale * 0.5 : scale;
}

function isDryLowRiverPeninsula(pack, options, cellsTarget) {
  if (String(options.heightmapTemplate || "") !== "peninsula" || cellsTarget !== 50000) return false;
  return countPositive(pack.cells.r || []) < 500;
}

function landRatio(pack) {
  let land = 0;
  for (const cell of pack.cells.i) if ((pack.cells.h[cell] || 0) >= 20) land++;
  return land / Math.max(1, pack.cells.i.length);
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function round(value, digits = 3) {
  const scale = 10 ** digits;
  return Math.round(Number(value || 0) * scale) / scale;
}
