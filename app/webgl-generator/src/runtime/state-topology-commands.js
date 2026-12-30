import {systemAffected} from "./edit-command-effects.js";
import {summarizeStateGovernments} from "../generator/governments.js";
import {resolveWarzoneStatePair, updateZoneMetadata} from "../generator/war-consistency.js";
import {createChineseNameGenerator, isUnsuitableGeneratedStateName} from "../generator/names.js";
import {MinPriorityQueue} from "../generator/priority-queue.js";
import {provinceFormForState} from "../generator/province-naming.js";
import {
  compactRiverPoliticalBoundaryDiagnostics,
  createRiverPoliticalBarrier,
  describeRiverPoliticalBoundaries,
  riverPoliticalTransition
} from "../generator/river-political-barrier.js";

const STATE_TOPOLOGY_EFFECTS = Object.freeze({
  render: "draw",
  selection: "refresh",
  runtimeStats: true,
  pickPanel: true,
  derived: Object.freeze([
    "state-cells",
    "pack-state-cells",
    "province-cells",
    "settlement-states",
    "state-statistics",
    "province-statistics",
    "cell-colors",
    "political-boundaries",
    "political-selection",
    "point-layers",
    "labels",
    "route-mesh",
    "object-index",
    "object-panels",
    "derived-stale",
    "defer:economy",
    "defer:diplomacy",
    "defer:military",
    "defer:zones",
    "defer:state-markers"
  ])
});

const STALE_SYSTEMS = Object.freeze(["economy", "diplomacy", "military", "zones", "state-markers"]);
const MAX_PROVINCE_ID = 65535;

export function inspectStateMerge(map, options = {}) {
  const survivorStateId = positiveInteger(options.survivorStateId ?? options.survivor ?? options.stateId);
  const victimStateId = positiveInteger(options.victimStateId ?? options.victim ?? options.otherStateId);
  if (!survivorStateId || !victimStateId || survivorStateId === victimStateId) {
    return invalidInspection("invalid-state-pair", "合并需要两个不同的有效国家，并明确保留方");
  }
  const survivor = readState(map, survivorStateId);
  const victim = readState(map, victimStateId);
  if (!isActiveState(survivor) || !isActiveState(victim)) {
    return invalidInspection("state-not-found", "合并双方都必须是未移除的有效国家");
  }
  if (!statesShareLandBoundary(map, survivorStateId, victimStateId)) {
    return invalidInspection("states-not-adjacent", "只能合并存在共同陆地边界的两个国家");
  }

  const affectedOldProvinceIds = activeProvinces(map)
    .filter(province => [survivorStateId, victimStateId].includes(numberId(province.state)))
    .map(provinceId)
    .sort(ascending);
  const cells = collectTopologyCells(map, stateId => stateId === survivorStateId || stateId === victimStateId);
  if (!isConnectedCellSet(map.pack.cells, cells.packCells)) {
    return invalidInspection("merged-state-disconnected", "合并后仍有不相连的领土，请先调整边界");
  }
  const cityIds = activeCities(map)
    .filter(city => [survivorStateId, victimStateId].includes(numberId(city.state)))
    .map(city => numberId(city.id))
    .sort(ascending);
  if (!cityIds.length) return invalidInspection("state-without-city", "合并后的国家至少需要一座城市");
  const survivorCapitalCityId = stateCapitalCityId(map, survivorStateId);
  const victimCapitalCityId = stateCapitalCityId(map, victimStateId);
  const capitalCityId = survivorCapitalCityId
    ?? (cityIds.includes(victimCapitalCityId) ? victimCapitalCityId : null)
    ?? chooseEmptySurvivorMergeCapital(map, cityIds);
  if (capitalCityId === null) return invalidInspection("capital-candidate-missing", "合并后的国家找不到可用首都候选");

  const nextProvinceId = nextPoliticalId(map, "provinces");
  const preservedProvinceNames = affectedOldProvinceIds.map(id => provinceNameSnapshot(readProvince(map, id)));
  const provinceCount = Math.max(targetProvinceCount(cityIds.length, map?.options?.provincesRatio), preservedProvinceNames.length);
  if (nextProvinceId + provinceCount - 1 > MAX_PROVINCE_ID) {
    return invalidInspection("province-id-overflow", `新省份编号不能超过 ${MAX_PROVINCE_ID}`);
  }

  return validInspection({
    operation: "merge",
    survivorStateId,
    victimStateId,
    selectedStateIds: [survivorStateId, victimStateId],
    resultStateIds: [survivorStateId],
    affectedOldProvinceIds,
    preservedProvinceNames,
    newProvinceIds: sequence(nextProvinceId, provinceCount),
    boundaryStateIds: collectBoundaryStateIds(map, landPackCells(map).filter(cell => numberId(map.pack.cells.state[cell]) === victimStateId), new Set([survivorStateId, victimStateId])),
    gridCells: cells.gridCells,
    packCells: cells.packCells,
    cityIds,
    capitalCityId,
    selectionTarget: {kind: "state", id: survivorStateId},
    redirects: [{kind: "state", from: victimStateId, to: survivorStateId}],
    summary: `合并国家 #${victimStateId} 至 #${survivorStateId}`
  });
}

function chooseEmptySurvivorMergeCapital(map, cityIds) {
  const allowed = new Set(cityIds);
  return activeCities(map)
    .filter(city => allowed.has(numberId(city.id)))
    .sort((a, b) => Number(b.provincial) - Number(a.provincial)
      || Number(b.population || 0) - Number(a.population || 0)
      || numberId(a.id) - numberId(b.id))[0]?.id ?? null;
}

export function inspectStateSplit(map, options = {}) {
  const sourceStateId = positiveInteger(options.sourceStateId ?? options.stateId);
  const selectedProvinceIds = uniquePositiveIntegers(options.selectedProvinceIds ?? options.provinceIds).sort(ascending);
  const newCapitalCityId = nonNegativeInteger(options.newCapitalCityId ?? options.capitalCityId);
  const source = readState(map, sourceStateId);
  if (!sourceStateId || !isActiveState(source)) return invalidInspection("state-not-found", "拆分来源必须是未移除的有效国家");
  if (!selectedProvinceIds.length) return invalidInspection("province-selection-empty", "拆分必须选择至少一个完整旧省份");
  if (newCapitalCityId === null) return invalidInspection("capital-required", "拆分必须明确新国家首都");

  const sourceProvinces = activeProvinces(map).filter(province => numberId(province.state) === sourceStateId);
  const sourceProvinceIds = sourceProvinces.map(provinceId).sort(ascending);
  const sourceProvinceSet = new Set(sourceProvinceIds);
  if (selectedProvinceIds.some(id => !sourceProvinceSet.has(id))) {
    return invalidInspection("province-outside-source", "所选省份必须全部属于来源国家");
  }
  const remainderProvinceIds = sourceProvinceIds.filter(id => !selectedProvinceIds.includes(id));
  if (!remainderProvinceIds.length) return invalidInspection("source-would-be-empty", "拆分后来源国家至少需要保留一个完整旧省份");

  const selectedProvinceSet = new Set(selectedProvinceIds);
  const selectedPackCells = landPackCells(map).filter(cell => numberId(map.pack.cells.state[cell]) === sourceStateId && selectedProvinceSet.has(numberId(map.pack.cells.province?.[cell])));
  const remainderPackCells = landPackCells(map).filter(cell => numberId(map.pack.cells.state[cell]) === sourceStateId && !selectedProvinceSet.has(numberId(map.pack.cells.province?.[cell])));
  if (!selectedPackCells.length || !remainderPackCells.length) return invalidInspection("split-side-empty", "拆分两侧都必须包含陆地");
  if (!isConnectedCellSet(map.pack.cells, selectedPackCells) || !isConnectedCellSet(map.pack.cells, remainderPackCells)) {
    return invalidInspection("split-side-disconnected", "拆分选择与剩余领土都必须陆地连通");
  }

  const selectedSet = new Set(selectedPackCells);
  const remainderSet = new Set(remainderPackCells);
  const cityIdsIn = cells => activeCities(map).filter(city => cells.has(cityPackCell(city))).map(city => numberId(city.id)).sort(ascending);
  const selectedCityIds = cityIdsIn(selectedSet);
  const remainderCityIds = cityIdsIn(remainderSet);
  if (!selectedCityIds.length || !remainderCityIds.length) {
    return invalidInspection("split-side-without-city", "拆分两侧都必须至少保留一座城市");
  }
  if (!selectedCityIds.includes(newCapitalCityId)) {
    return invalidInspection("capital-outside-selection", "新国家首都必须位于所选省份领土内");
  }

  const newStateId = nextPoliticalId(map, "states");
  const oldSourceCapitalCityId = stateCapitalCityId(map, sourceStateId);
  if (oldSourceCapitalCityId === null) return invalidInspection("source-capital-invalid", "来源国家缺少有效首都城市");
  const sourceCapitalRanking = selectedCityIds.includes(oldSourceCapitalCityId)
    ? rankCapitalCandidates(map, activeCities(map).filter(city => remainderCityIds.includes(numberId(city.id))))
    : [];
  const sourceCapitalCityId = selectedCityIds.includes(oldSourceCapitalCityId)
    ? sourceCapitalRanking[0]?.cityId ?? null
    : oldSourceCapitalCityId;
  if (sourceCapitalCityId === null) return invalidInspection("source-capital-candidate-missing", "拆分后来源国家找不到可用首都候选");
  const militaryInspection = inspectSplitMilitaryAssignments(map, sourceStateId, newStateId, selectedSet, remainderSet);
  if (!militaryInspection.valid) {
    return invalidInspection("military-owner-unresolved", `军团 ${militaryInspection.unresolved.map(item => item.oldId).join("、")} 无法从当前驻地或基地确定拆分后归属`, {
      unresolvedMilitary: militaryInspection.unresolved
    });
  }
  const sourceProvinceCount = targetProvinceCount(remainderCityIds.length, map?.options?.provincesRatio);
  const newProvinceCount = targetProvinceCount(selectedCityIds.length, map?.options?.provincesRatio);
  const nextProvinceId = nextPoliticalId(map, "provinces");
  const totalProvinceCount = sourceProvinceCount + newProvinceCount;
  if (nextProvinceId + totalProvinceCount - 1 > MAX_PROVINCE_ID) {
    return invalidInspection("province-id-overflow", `新省份编号不能超过 ${MAX_PROVINCE_ID}`);
  }

  const selectedGridCells = landGridCells(map).filter(cell => numberId(map.grid.cells.state[cell]) === sourceStateId && selectedProvinceSet.has(numberId(map.grid.cells.province?.[cell])));
  const newStateName = normalizeStateName(options.name) || deterministicSplitStateName(map, newCapitalCityId, newStateId);
  return validInspection({
    operation: "split",
    sourceStateId,
    newStateId,
    selectedStateIds: [sourceStateId],
    resultStateIds: [sourceStateId, newStateId],
    selectedProvinceIds,
    remainderProvinceIds,
    affectedOldProvinceIds: sourceProvinceIds,
    newProvinceIds: sequence(nextProvinceId, totalProvinceCount),
    sourceProvinceIds: sequence(nextProvinceId, sourceProvinceCount),
    splitProvinceIds: sequence(nextProvinceId + sourceProvinceCount, newProvinceCount),
    boundaryStateIds: collectBoundaryStateIds(map, selectedPackCells, new Set([sourceStateId])),
    gridCells: selectedGridCells,
    packCells: selectedPackCells,
    sourcePackCells: remainderPackCells,
    selectedCityIds,
    remainderCityIds,
    newCapitalCityId,
    oldSourceCapitalCityId,
    sourceCapitalCityId,
    sourceCapitalReason: selectedCityIds.includes(oldSourceCapitalCityId) ? "automatic" : "retained",
    sourceCapitalRanking,
    militaryAssignments: militaryInspection.assignments,
    newStateName,
    selectionTarget: {kind: "state", id: newStateId},
    redirects: [],
    summary: `从国家 #${sourceStateId} 拆出国家 #${newStateId}`
  });
}

export function createMergeStatesCommand(options = {}) {
  return createTopologyCommand("merge", options);
}

export function createSplitStateCommand(options = {}) {
  return createTopologyCommand("split", options);
}

export const POLITICAL_TRANSFER_ACTION = Object.freeze({
  TERRITORY_TRANSFER: "politics.transfer-territory",
  ENSURE_PROVINCE_ASSIGNMENT: "politics.ensure-province-assignment",
  PROVINCE_TRANSFER: "politics.transfer-province"
});

export const PROVINCE_TOPOLOGY_ACTION = Object.freeze({
  MERGE: "politics.merge-provinces",
  SPLIT: "politics.split-province"
});

export function inspectProvinceTopologyTransaction(map, actionId, input = {}) {
  if (actionId === PROVINCE_TOPOLOGY_ACTION.MERGE) return inspectProvinceMerge(map, input);
  if (actionId === PROVINCE_TOPOLOGY_ACTION.SPLIT) return inspectProvinceSplit(map, input);
  return normalizePoliticalInspection(invalidInspection("unknown-action", "未知的省份拓扑事务"));
}

export function inspectProvinceMerge(map, input = {}) {
  const rawProvinceIds = Array.isArray(input.provinceIds) ? input.provinceIds : [];
  const provinceIds = uniquePositiveIntegers(rawProvinceIds).sort(ascending);
  if (provinceIds.length < 2) {
    return normalizePoliticalInspection(invalidInspection("province-selection-too-small", "合并省份至少需要两个不同的有效省份"));
  }
  const targetProvinceId = positiveInteger(input.targetProvinceId);
  if (!targetProvinceId || !provinceIds.includes(targetProvinceId)) {
    return normalizePoliticalInspection(invalidInspection("target-province-not-selected", "保留身份的目标省份必须位于合并列表内"));
  }
  const provinces = provinceIds.map(id => readProvince(map, id));
  if (provinces.some((province, index) => !province || province.removed || provinceId(province) !== provinceIds[index])) {
    return normalizePoliticalInspection(invalidInspection("province-not-found", "合并列表包含不存在或已移除的省份"));
  }
  const stateIdValue = numberId(provinces[0].state);
  if (!isActiveState(readState(map, stateIdValue)) || provinces.some(province => numberId(province.state) !== stateIdValue)) {
    return normalizePoliticalInspection(invalidInspection("province-state-mismatch", "合并省份必须属于同一个有效国家"));
  }
  const cellsByProvince = new Map(provinceIds.map(id => [id, []]));
  const pack = map.pack?.cells;
  for (const cell of pack?.i || []) {
    if (pack.h?.[cell] >= 20) cellsByProvince.get(numberId(pack.province?.[cell]))?.push(cell);
  }
  for (const [id, cells] of cellsByProvince) {
    if (!cells.length) {
      return normalizePoliticalInspection(invalidInspection("province-territory-empty", `省份 #${id} 没有可合并的陆地领土`));
    }
    if (cells.some(cell => numberId(map.pack.cells.state?.[cell]) !== stateIdValue)) {
      return normalizePoliticalInspection(invalidInspection("province-owner-mismatch", `省份 #${id} 的领土父国不一致`));
    }
  }
  if (!isConnectedProvinceSelection(map, provinceIds, cellsByProvince)) {
    return normalizePoliticalInspection(invalidInspection("merge-region-disconnected", "合并省份必须在陆地省界图上整体连通"));
  }
  const packCells = [...cellsByProvince.values()].flat().sort(ascending);
  const packSet = new Set(packCells);
  const cities = activeCities(map).filter(city => packSet.has(cityPackCell(city)) && numberId(city.state) === stateIdValue);
  if (!cities.length) {
    return normalizePoliticalInspection(invalidInspection("merge-region-without-city", "合并范围至少需要一座有效城市作为省会"));
  }
  const requestedCapitalCityId = input.capitalCityId === undefined ? null : positiveInteger(input.capitalCityId);
  if (input.capitalCityId !== undefined && !requestedCapitalCityId) {
    return normalizePoliticalInspection(invalidInspection("capital-city-not-found", "指定省会城市不存在"));
  }
  const requestedCapital = requestedCapitalCityId ? findCity(map, requestedCapitalCityId) : null;
  if (requestedCapitalCityId && !isValidProvinceCapitalCity(map, requestedCapital)) {
    return normalizePoliticalInspection(invalidInspection("capital-city-not-found", `找不到省会城市 #${requestedCapitalCityId}`));
  }
  if (requestedCapital && !packSet.has(cityPackCell(requestedCapital))) {
    return normalizePoliticalInspection(invalidInspection("capital-outside-merge", "指定省会城市必须位于合并范围内"));
  }
  const target = readProvince(map, targetProvinceId);
  const targetCapital = findCityByBurgId(map, target?.burg);
  const preservedCapital = isValidProvinceCapitalCity(map, targetCapital)
    && packSet.has(cityPackCell(targetCapital))
    && numberId(targetCapital.province) === targetProvinceId
    ? targetCapital
    : null;
  const capital = requestedCapital || preservedCapital || rankProvinceCapitalCandidates(map, cities)[0] || null;
  if (!capital) {
    return normalizePoliticalInspection(invalidInspection("capital-candidate-missing", "合并范围找不到可用省会候选"));
  }
  const normalizedInput = {
    provinceIds,
    targetProvinceId,
    ...(requestedCapitalCityId ? {capitalCityId: requestedCapitalCityId} : {})
  };
  return politicalValidInspection({
    operation: "merge-provinces",
    provinceIds,
    targetProvinceId,
    stateId: stateIdValue,
    packCells,
    gridCells: landGridCells(map).filter(cell => cellsByProvince.has(numberId(map.grid.cells.province?.[cell]))),
    capitalCityId: numberId(capital.id),
    tombstonedProvinceIds: provinceIds.filter(id => id !== targetProvinceId),
    summary: `合并省份 ${provinceIds.join("、")}，保留 #${targetProvinceId}`
  }, normalizedInput, [
    {kind: "state", id: stateIdValue},
    ...provinceIds.map(id => ({kind: "province", id}))
  ], true);
}

export function inspectProvinceSplit(map, input = {}) {
  const sourceProvinceId = positiveInteger(input.sourceProvinceId);
  const source = sourceProvinceId ? readProvince(map, sourceProvinceId) : null;
  if (!sourceProvinceId || !source || source.removed) {
    return normalizePoliticalInspection(invalidInspection("source-province-not-found", "拆分来源必须是未移除的有效省份"));
  }
  const stateIdValue = numberId(source.state);
  if (!isActiveState(readState(map, stateIdValue))) {
    return normalizePoliticalInspection(invalidInspection("source-province-not-found", "拆分来源省份缺少有效父国"));
  }
  const sourcePackCells = landPackCells(map).filter(cell => numberId(map.pack.cells.province?.[cell]) === sourceProvinceId);
  if (!sourcePackCells.length) {
    return normalizePoliticalInspection(invalidInspection("source-province-territory-empty", "来源省份没有可拆分的陆地领土"));
  }
  if (sourcePackCells.some(cell => numberId(map.pack.cells.state?.[cell]) !== stateIdValue)) {
    return normalizePoliticalInspection(invalidInspection("pack-cell-outside-source", "来源省份领土父国不一致"));
  }
  const rawPackCellIds = Array.isArray(input.packCellIds) ? input.packCellIds : [];
  if (!rawPackCellIds.length) {
    return normalizePoliticalInspection(invalidInspection("split-selection-empty", "拆分必须选择至少一个 pack cell"));
  }
  const packCellIds = [...new Set(rawPackCellIds.map(optionalInteger))].sort(ascending);
  if (packCellIds.includes(null) || packCellIds.length !== rawPackCellIds.length) {
    return normalizePoliticalInspection(invalidInspection("pack-cell-invalid", "packCellIds 必须是互不重复的有效整数"));
  }
  const packIndex = new Set(Array.from(map?.pack?.cells?.i || []));
  const sourceSet = new Set(sourcePackCells);
  for (const cell of packCellIds) {
    if (!packIndex.has(cell)) return normalizePoliticalInspection(invalidInspection("pack-cell-invalid", `pack cell #${cell} 无效`));
    if (map.pack.cells.h?.[cell] < 20) return normalizePoliticalInspection(invalidInspection("pack-cell-water", `pack cell #${cell} 不是陆地`));
    if (!sourceSet.has(cell)) {
      return normalizePoliticalInspection(invalidInspection("pack-cell-outside-source", `pack cell #${cell} 不属于来源省份`));
    }
  }
  if (packCellIds.length === sourcePackCells.length) {
    return normalizePoliticalInspection(invalidInspection("split-covers-all", "拆分选区不能覆盖来源省份全部领土"));
  }
  const selectedSet = new Set(packCellIds);
  const remainderPackCells = sourcePackCells.filter(cell => !selectedSet.has(cell)).sort(ascending);
  if (!isConnectedCellSet(map.pack.cells, packCellIds) || !isConnectedCellSet(map.pack.cells, remainderPackCells)) {
    return normalizePoliticalInspection(invalidInspection("split-side-disconnected", "拆分选区与余区都必须陆地连通"));
  }
  const selectedCities = activeCities(map).filter(city => selectedSet.has(cityPackCell(city)) && numberId(city.province) === sourceProvinceId);
  const remainderSet = new Set(remainderPackCells);
  const remainderCities = activeCities(map).filter(city => remainderSet.has(cityPackCell(city)) && numberId(city.province) === sourceProvinceId);
  if (!selectedCities.length || !remainderCities.length) {
    return normalizePoliticalInspection(invalidInspection("split-side-without-city", "拆分两侧都必须至少有一座有效城市"));
  }
  const requestedCapitalCityId = input.newCapitalCityId === undefined ? null : positiveInteger(input.newCapitalCityId);
  if (input.newCapitalCityId !== undefined && !requestedCapitalCityId) {
    return normalizePoliticalInspection(invalidInspection("new-capital-not-found", "指定新省会城市不存在"));
  }
  const requestedCapital = requestedCapitalCityId ? findCity(map, requestedCapitalCityId) : null;
  if (requestedCapitalCityId && !isValidProvinceCapitalCity(map, requestedCapital)) {
    return normalizePoliticalInspection(invalidInspection("new-capital-not-found", `找不到新省会城市 #${requestedCapitalCityId}`));
  }
  if (requestedCapital && !selectedSet.has(cityPackCell(requestedCapital))) {
    return normalizePoliticalInspection(invalidInspection("new-capital-outside-selection", "新省会必须位于拆分选区"));
  }
  const newCapital = requestedCapital || rankProvinceCapitalCandidates(map, selectedCities)[0] || null;
  if (!newCapital) {
    return normalizePoliticalInspection(invalidInspection("new-capital-not-found", "拆分选区找不到可用省会候选"));
  }
  const oldSourceCapital = findCityByBurgId(map, source.burg);
  const sourceCapital = isValidProvinceCapitalCity(map, oldSourceCapital) && remainderSet.has(cityPackCell(oldSourceCapital))
    ? oldSourceCapital
    : rankProvinceCapitalCandidates(map, remainderCities)[0] || null;
  if (!sourceCapital) {
    return normalizePoliticalInspection(invalidInspection("source-capital-candidate-missing", "拆分余区找不到可用省会候选"));
  }
  const gridGroups = new Map();
  const validGrid = new Set(Array.from(map?.grid?.cells?.i || []));
  for (const cell of sourcePackCells) {
    const gridCell = optionalInteger(map?.pack?.cells?.g?.[cell]);
    if (gridCell === null || !validGrid.has(gridCell)) {
      return normalizePoliticalInspection(invalidInspection("pack-grid-mapping-missing", `pack cell #${cell} 缺少有效的 grid 映射`));
    }
    const group = gridGroups.get(gridCell) || {
      selected: 0,
      remainder: 0,
      originalOwner: numberId(map.grid.cells.province?.[gridCell])
    };
    if (selectedSet.has(cell)) group.selected++;
    else group.remainder++;
    gridGroups.set(gridCell, group);
  }
  const newProvinceId = nextPoliticalId(map, "provinces");
  if (newProvinceId > MAX_PROVINCE_ID) {
    return normalizePoliticalInspection(invalidInspection("province-id-overflow", `新省份编号不能超过 ${MAX_PROVINCE_ID}`));
  }
  const gridAssignments = [...gridGroups].sort((a, b) => a[0] - b[0]).map(([gridCell, counts]) => ({
    gridCell,
    provinceId: counts.originalOwner === sourceProvinceId
      ? counts.selected > counts.remainder ? newProvinceId : sourceProvinceId
      : counts.originalOwner,
    selectedVotes: counts.selected,
    remainderVotes: counts.remainder
  }));
  const normalizedInput = {
    sourceProvinceId,
    packCellIds,
    ...(requestedCapitalCityId ? {newCapitalCityId: requestedCapitalCityId} : {})
  };
  return politicalValidInspection({
    operation: "split-province",
    sourceProvinceId,
    newProvinceId,
    stateId: stateIdValue,
    packCells: packCellIds,
    remainderPackCells,
    gridAssignments,
    newCapitalCityId: numberId(newCapital.id),
    sourceCapitalCityId: numberId(sourceCapital.id),
    summary: `从省份 #${sourceProvinceId} 拆出省份 #${newProvinceId}`
  }, normalizedInput, [
    {kind: "state", id: stateIdValue},
    {kind: "province", id: sourceProvinceId},
    {kind: "province", id: newProvinceId}
  ], true);
}

export function createMergeProvincesCommand(input = {}, options = {}) {
  return createProvinceTopologyCommand(PROVINCE_TOPOLOGY_ACTION.MERGE, input, options);
}

export function createSplitProvinceCommand(input = {}, options = {}) {
  return createProvinceTopologyCommand(PROVINCE_TOPOLOGY_ACTION.SPLIT, input, options);
}

function createProvinceTopologyCommand(actionId, input, options) {
  let frozenPlan = null;
  let beforeSnapshot = null;
  let result = null;
  let replica = null;
  const merge = actionId === PROVINCE_TOPOLOGY_ACTION.MERGE;
  return {
    label: options.label || (merge ? "合并省份" : "拆分省份"),
    domain: "province-topology",
    ...(merge ? {getReplicaRows: () => replica.rows, getReplicaFields: () => replica.fields} : {}),
    effects: {
      ...STATE_TOPOLOGY_EFFECTS,
      affected: systemAffected("province-topology", [{kind: "province", id: positiveInteger(input.targetProvinceId ?? input.sourceProvinceId) || 0}])
    },
    apply(context) {
      const map = context?.map;
      const inspection = frozenPlan || inspectProvinceTopologyTransaction(map, actionId, input);
      if (!inspection.valid) throw politicalTransferError(inspection);
      frozenPlan ??= {...clonePlain(inspection), transactionTimestamp: options.timestamp || new Date().toISOString()};
      beforeSnapshot ??= captureTopologySnapshot(map);
      try {
        result = merge
          ? applyProvinceMergePlan(map, frozenPlan, options)
          : applyProvinceSplitPlan(map, frozenPlan, options);
        if (merge) {
          replica ??= politicalTransferWrites(map, beforeSnapshot, result);
          configurePoliticalRefresh(this.effects, map, frozenPlan, result, replica);
        }
        this.effects.affected = systemAffected("province-topology", [
          {kind: "state", id: result.stateId},
          ...result.provinceIds.map(id => ({kind: "province", id}))
        ]);
      } catch (error) {
        restoreTopologySnapshot(map, beforeSnapshot);
        throw error;
      }
    },
    revert(context) {
      if (!beforeSnapshot) throw new Error("缺少可撤销的省份拓扑事务快照");
      restoreTopologySnapshot(context?.map, beforeSnapshot);
    },
    isNoop() {
      return false;
    },
    getInspection() {
      return frozenPlan ? clonePlain(frozenPlan) : null;
    },
    getResult() {
      return result ? clonePlain(result) : null;
    }
  };
}

function applyProvinceMergePlan(map, plan, options) {
  for (const cell of plan.packCells) map.pack.cells.province[cell] = plan.targetProvinceId;
  injectFault(options, "after-pack-assignment", {map, plan});
  for (const cell of plan.gridCells) map.grid.cells.province[cell] = plan.targetProvinceId;
  injectFault(options, "after-grid-sync", {map, plan});
  for (const id of plan.tombstonedProvinceIds) tombstoneProvinceRecord(map, id);
  injectFault(options, "after-tombstones", {map, plan});
  synchronizeProvinceCities(map, new Set(plan.packCells), plan.targetProvinceId);
  injectFault(options, "after-city-sync", {map, plan});
  refreshProvinceRecord(map, plan.targetProvinceId, plan.capitalCityId);
  injectFault(options, "after-capitals", {map, plan});
  refreshProvinceNeighbors(map, [plan.targetProvinceId], plan.tombstonedProvinceIds);
  injectFault(options, "after-neighbors", {map, plan});
  refreshPoliticalTopology(map, {resultStateIds: [plan.stateId], boundaryStateIds: []});
  synchronizeMarkets(map);
  synchronizeRoutes(map);
  synchronizeTopologyMetadata(map, plan);
  injectFault(options, "after-metadata", {map, plan});
  injectFault(options, "before-validate", {map, plan});
  validateProvinceTopologyResult(map, plan);
  return provinceTopologyResult(plan, [plan.targetProvinceId], plan.tombstonedProvinceIds);
}

function applyProvinceSplitPlan(map, plan, options) {
  ensureProvinceCellArrayCapacity(map, plan.newProvinceId);
  for (const cell of plan.packCells) map.pack.cells.province[cell] = plan.newProvinceId;
  injectFault(options, "after-pack-assignment", {map, plan});
  for (const assignment of plan.gridAssignments) map.grid.cells.province[assignment.gridCell] = assignment.provinceId;
  injectFault(options, "after-grid-sync", {map, plan});
  createSplitProvinceRecord(map, plan);
  injectFault(options, "after-new-record", {map, plan});
  synchronizeProvinceCities(map, new Set(plan.packCells), plan.newProvinceId);
  synchronizeProvinceCities(map, new Set(plan.remainderPackCells), plan.sourceProvinceId);
  injectFault(options, "after-city-sync", {map, plan});
  refreshProvinceRecord(map, plan.sourceProvinceId, plan.sourceCapitalCityId);
  refreshProvinceRecord(map, plan.newProvinceId, plan.newCapitalCityId);
  injectFault(options, "after-capitals", {map, plan});
  refreshProvinceNeighbors(map, [plan.sourceProvinceId, plan.newProvinceId], [plan.sourceProvinceId]);
  injectFault(options, "after-neighbors", {map, plan});
  refreshPoliticalTopology(map, {resultStateIds: [plan.stateId], boundaryStateIds: []});
  synchronizeMarkets(map);
  synchronizeRoutes(map);
  synchronizeTopologyMetadata(map, plan);
  injectFault(options, "after-metadata", {map, plan});
  injectFault(options, "before-validate", {map, plan});
  validateProvinceTopologyResult(map, plan);
  return provinceTopologyResult(plan, [plan.sourceProvinceId, plan.newProvinceId], []);
}

function ensureProvinceCellArrayCapacity(map, provinceIdValue) {
  for (const cells of [map?.grid?.cells, map?.pack?.cells]) {
    const current = cells?.province;
    if (!current || Array.isArray(current) || current instanceof Uint16Array || current instanceof Uint32Array) continue;
    if (provinceIdValue <= 255 && current instanceof Uint8Array) continue;
    if (ArrayBuffer.isView(current)) cells.province = Uint16Array.from(current);
  }
}

function isConnectedProvinceSelection(map, provinceIds, cellsByProvince) {
  const selected = new Set(provinceIds);
  const adjacency = new Map(provinceIds.map(id => [id, new Set()]));
  for (const id of provinceIds) {
    for (const cell of cellsByProvince.get(id) || []) {
      for (const neighbor of map.pack.cells.c?.[cell] || []) {
        if (map.pack.cells.h?.[neighbor] < 20) continue;
        const other = numberId(map.pack.cells.province?.[neighbor]);
        if (other !== id && selected.has(other)) adjacency.get(id).add(other);
      }
    }
  }
  const visited = new Set([provinceIds[0]]);
  const queue = [provinceIds[0]];
  for (let index = 0; index < queue.length; index++) {
    for (const neighbor of adjacency.get(queue[index]) || []) {
      if (visited.has(neighbor)) continue;
      visited.add(neighbor);
      queue.push(neighbor);
    }
  }
  return visited.size === provinceIds.length;
}

function rankProvinceCapitalCandidates(map, cities) {
  return [...cities].filter(city => isValidProvinceCapitalCity(map, city)).sort((a, b) => Number(b.population || 0) - Number(a.population || 0)
    || packCellSuitability(map, cityPackCell(b)) - packCellSuitability(map, cityPackCell(a))
    || numberId(a.burgId) - numberId(b.burgId)
    || numberId(a.id) - numberId(b.id));
}

function isValidProvinceCapitalCity(map, city) {
  if (!city || city.removed) return false;
  const burgId = positiveInteger(city.burgId);
  const burg = burgId ? findBurgForCity(map, city) : null;
  return Boolean(burg && !burg.removed && numberId(burg.i ?? burg.id) === burgId);
}

function synchronizeProvinceCities(map, cells, provinceIdValue) {
  for (const city of activeCities(map)) {
    if (!cells.has(cityPackCell(city))) continue;
    replaceCity(map, city, {...city, province: provinceIdValue, provincial: false});
    const burg = findBurgForCity(map, city);
    if (burg) replaceBurg(map, burg, {...burg, province: provinceIdValue});
  }
}

function tombstoneProvinceRecord(map, id) {
  const province = readProvince(map, id);
  if (!province) return;
  writeMirroredPoliticalItem(map, "provinces", id, {
    ...clonePlain(province),
    removed: true,
    cells: 0,
    area: 0,
    burgs: 0,
    rural: 0,
    urban: 0,
    neighbors: []
  });
}

function refreshProvinceRecord(map, id, capitalCityId) {
  const province = readProvince(map, id);
  const cells = landPackCells(map).filter(cell => numberId(map.pack.cells.province?.[cell]) === id);
  const city = findCity(map, capitalCityId);
  if (!province || !cells.length || !isValidProvinceCapitalCity(map, city) || !cells.includes(cityPackCell(city))) {
    throw new Error(`省份 #${id} 缺少冻结的领土或省会`);
  }
  const stateIdValue = numberId(province.state);
  const cities = activeCities(map).filter(item => cells.includes(cityPackCell(item)));
  for (const item of activeCities(map).filter(item => numberId(item.province) === id)) {
    setCityProvincial(map, item.id, numberId(item.id) === numberId(city.id));
  }
  writeMirroredPoliticalItem(map, "provinces", id, {
    ...clonePlain(province),
    state: stateIdValue,
    center: cityPackCell(city),
    gridCenter: packGridCell(map, cityPackCell(city)),
    burg: numberId(city.burgId),
    cells: cells.length,
    area: roundValue(cells.reduce((sum, cell) => sum + Number(map.pack.cells.area?.[cell] || 0), 0), 2),
    pole: clonePoint(map.pack.cells.p?.[cityPackCell(city)]),
    burgs: cities.length,
    rural: roundValue(cells.reduce((sum, cell) => sum + Number(map.pack.cells.pop?.[cell] || 0), 0), 2),
    urban: roundValue(cities.reduce((sum, item) => sum + Number(item.population || 0), 0), 2),
    religion: numberId(map.pack.cells.religion?.[cityPackCell(city)] ?? province.religion),
    removed: false
  });
}

function createSplitProvinceRecord(map, plan) {
  const state = readState(map, plan.stateId);
  const capital = findCity(map, plan.newCapitalCityId);
  const center = cityPackCell(capital);
  const cultureId = numberId(map.pack.cells.culture?.[center] ?? capital?.culture ?? state?.culture);
  const culture = map?.society?.cultures?.[cultureId] || map?.pack?.cultures?.[cultureId] || null;
  const seed = `${map?.metadata?.seed || map?.options?.seed || "map"}|split-province|${plan.newProvinceId}|${center}|${plan.stateId}`;
  const generator = createChineseNameGenerator(seed, {
    namebases: map?.namebases,
    provinceNames: activeProvinces(map).map(province => province.name || province.fullName).filter(Boolean)
  });
  const generated = generator.makeProvinceName({
    id: plan.newProvinceId,
    cell: center,
    culture: cultureId,
    cultureType: culture?.nameStyle || culture?.type,
    state: plan.stateId,
    baseName: state?.name || state?.fullName || `国家 #${plan.stateId}`,
    formName: provinceFormForState(state, map?.society?.cultures || map?.pack?.cultures)
  });
  writeMirroredPoliticalItem(map, "provinces", plan.newProvinceId, {
    id: plan.newProvinceId,
    i: plan.newProvinceId,
    state: plan.stateId,
    center,
    gridCenter: packGridCell(map, center),
    burg: numberId(capital?.burgId),
    name: generated.name,
    formName: generated.formName,
    fullName: generated.fullName,
    color: deterministicColor(`${seed}|color`),
    note: "",
    coa: null,
    cells: 0,
    area: 0,
    pole: clonePoint(map.pack.cells.p?.[center]),
    neighbors: [],
    burgs: 0,
    rural: 0,
    urban: 0,
    religion: numberId(map.pack.cells.religion?.[center] ?? state?.religion),
    removed: false
  });
}

function validateProvinceTopologyResult(map, plan) {
  const errors = [];
  const activeIds = plan.operation === "merge-provinces"
    ? [plan.targetProvinceId]
    : [plan.sourceProvinceId, plan.newProvinceId];
  for (const id of activeIds) {
    const province = readProvince(map, id);
    const cells = landPackCells(map).filter(cell => numberId(map.pack.cells.province?.[cell]) === id);
    const cities = activeCities(map).filter(city => numberId(city.province) === id);
    const capital = findCityByBurgId(map, province?.burg);
    if (!province || province.removed || !cells.length) errors.push(`省份 #${id} 缺少有效领土`);
    if (cells.some(cell => numberId(map.pack.cells.state?.[cell]) !== plan.stateId)) errors.push(`省份 #${id} 跨越父国`);
    if (!isConnectedCellSet(map.pack.cells, cells)) errors.push(`省份 #${id} 领土不连通`);
    if (!capital || numberId(capital.province) !== id || !capital.provincial) errors.push(`省份 #${id} 省会未同步`);
    if (cities.filter(city => city.provincial).length !== 1) errors.push(`省份 #${id} 省会标记不唯一`);
  }
  for (const id of plan.tombstonedProvinceIds || []) {
    if (!readProvince(map, id)?.removed) errors.push(`省份 #${id} 未墓碑化`);
  }
  validateMirrorItems(map, "provinces", [...activeIds, ...(plan.tombstonedProvinceIds || [])], errors);
  validateMirrorItems(map, "states", [plan.stateId], errors);
  const stateProvinceIds = activeProvinces(map).filter(province => numberId(province.state) === plan.stateId).map(provinceId).sort(ascending);
  if (!sameNumberArray(readState(map, plan.stateId)?.provinces || [], stateProvinceIds)) errors.push("国家 provinces 列表未同步");
  if (errors.length) {
    const error = new Error(`省份拓扑事务校验失败：${errors.join("；")}`);
    error.code = "province-topology-validation-failed";
    throw error;
  }
}

function provinceTopologyResult(plan, provinceIds, tombstonedProvinceIds) {
  return {
    operation: plan.operation,
    stateId: plan.stateId,
    provinceIds: [...provinceIds],
    tombstonedProvinceIds: [...tombstonedProvinceIds],
    packCells: [...plan.packCells],
    gridCells: plan.gridAssignments ? plan.gridAssignments.map(item => item.gridCell) : [...plan.gridCells],
    selectionTarget: {kind: "province", id: plan.targetProvinceId || plan.newProvinceId},
    summary: plan.summary
  };
}

export function inspectPoliticalTransferTransaction(map, actionId, input = {}) {
  if (actionId === POLITICAL_TRANSFER_ACTION.TERRITORY_TRANSFER) return inspectTerritoryTransfer(map, input);
  if (actionId === POLITICAL_TRANSFER_ACTION.ENSURE_PROVINCE_ASSIGNMENT) return inspectEnsureProvinceAssignment(map, input);
  if (actionId === POLITICAL_TRANSFER_ACTION.PROVINCE_TRANSFER) return inspectProvinceTransfer(map, input);
  return normalizePoliticalInspection(invalidInspection("unknown-action", "未知的政治领土事务"));
}

export function inspectTerritoryTransfer(map, input = {}) {
  return normalizePoliticalInspection(inspectTerritoryTransferPlan(map, input));
}

function inspectTerritoryTransferPlan(map, input = {}) {
  const mode = String(input.mode || "").trim().toLowerCase();
  if (!["conquer", "cede", "neutralize"].includes(mode)) {
    return invalidInspection("invalid-transfer-mode", "领土转移 mode 必须是 conquer、cede 或 neutralize");
  }
  const sourceStateId = positiveInteger(input.sourceStateId);
  const source = readState(map, sourceStateId);
  if (!sourceStateId || !isActiveState(source)) return invalidInspection("source-state-not-found", "来源国家必须是未移除的有效国家");
  const targetStateId = mode === "neutralize" ? 0 : positiveInteger(input.targetStateId);
  if (mode !== "neutralize" && targetStateId === sourceStateId) {
    return invalidInspection("same-state", "来源国家与目标国家不能相同");
  }
  if (mode !== "neutralize" && (!targetStateId || !isActiveState(readState(map, targetStateId)))) {
    return invalidInspection("target-state-not-found", "目标国家必须是有效国家");
  }
  if (mode === "neutralize" && positiveInteger(input.targetStateId)) {
    return invalidInspection("invalid-transfer-mode", "中立化领土不能指定目标国家");
  }

  const selection = inspectExactTerritorySelection(map, sourceStateId, input.gridCellIds, {
    emptyCode: "territory-empty",
    mismatchCode: "cell-owner-mismatch"
  });
  if (!selection.valid) return selection;
  if (targetStateId && !selectionTouchesState(map, selection.packCells, targetStateId)) {
    return invalidInspection("target-not-adjacent", "冻结选区必须与目标国家共享至少一条陆地边");
  }
  if (mode === "conquer" && !statesAreMutualEnemies(map, sourceStateId, targetStateId)) {
    return invalidInspection("war-required", "征服要求来源与目标双边关系均为 Enemy");
  }

  const sourcePackCells = landPackCells(map).filter(cell => numberId(map.pack.cells.state[cell]) === sourceStateId);
  const selectedSet = new Set(selection.packCells);
  const remainderPackCells = sourcePackCells.filter(cell => !selectedSet.has(cell));
  const sourceExtinguished = remainderPackCells.length === 0;
  const sourceCapitalCityId = validStateCapitalCityId(map, sourceStateId);
  const transferredCityIds = activeCities(map).filter(city => selectedSet.has(cityPackCell(city))).map(city => numberId(city.id));
  const sourceCapitalTransferred = transferredCityIds.includes(sourceCapitalCityId);
  const sourceCapitalPlan = sourceExtinguished
    ? null
    : sourceCapitalTransferred || sourceCapitalCityId === null
      ? rankCapitalCandidates(map, activeCities(map).filter(city => numberId(city.state) === sourceStateId && !selectedSet.has(cityPackCell(city))))[0] || null
      : {cityId: sourceCapitalCityId, reason: "retained"};
  if (!sourceExtinguished && !sourceCapitalPlan) {
    return invalidInspection("source-capital-candidate-missing", "部分划走后来源国家没有可用首都");
  }

  const retreat = inspectTransferMilitaryRetreat(map, sourceStateId, selectedSet, remainderPackCells, sourceCapitalPlan?.cityId);
  if (!sourceExtinguished && !retreat.valid) {
    return invalidInspection("military-relocation-unresolved", `军团 ${retreat.unresolved.join("、")} 无法撤离冻结选区`, {unresolvedMilitary: retreat.unresolved});
  }

  let provincePlan = null;
  if (mode !== "neutralize") {
    provincePlan = inspectProvinceAssignmentStrategy(map, {
      stateId: targetStateId,
      packCells: selection.packCells,
      gridCells: selection.gridCells,
      province: input.province || {},
      forceEnsure: false
    });
    if (!provincePlan.valid) return provincePlan;
  }
  const normalizedInput = {
    mode,
    sourceStateId,
    ...(targetStateId ? {targetStateId} : {}),
    gridCellIds: [...selection.gridCells],
    ...(provincePlan ? {province: normalizeProvinceInput(input.province, provincePlan)} : {})
  };
  return politicalValidInspection({
    operation: "territory-transfer",
    mode,
    sourceStateId,
    targetStateId,
    gridCells: selection.gridCells,
    packCells: selection.packCells,
    sourceExtinguished,
    sourceCapitalCityId,
    sourceCapitalCityIdAfter: sourceCapitalPlan?.cityId ?? null,
    transferredCityIds,
    militaryRetreats: retreat.assignments,
    provincePlan,
    affectedStateIds: targetStateId ? [sourceStateId, targetStateId] : [sourceStateId],
    summary: `${mode === "conquer" ? "征服" : mode === "cede" ? "割让" : "中立化"}国家 #${sourceStateId} 的 ${selection.gridCells.length} 个 grid cells`
  }, normalizedInput, [
    {kind: "state", id: sourceStateId},
    ...(targetStateId ? [{kind: "state", id: targetStateId}] : []),
    ...selection.gridCells.map(id => ({kind: "grid-cell", id}))
  ], true);
}

export function inspectEnsureProvinceAssignment(map, input = {}) {
  return normalizePoliticalInspection(inspectEnsureProvinceAssignmentPlan(map, input));
}

function inspectEnsureProvinceAssignmentPlan(map, input = {}) {
  const stateIdValue = positiveInteger(input.stateId);
  if (!stateIdValue || !isActiveState(readState(map, stateIdValue))) {
    return invalidInspection("state-not-found", "分省目标必须是未移除的有效国家");
  }
  const selection = inspectExactTerritorySelection(map, stateIdValue, input.gridCellIds, {
    emptyCode: "assignment-empty",
    mismatchCode: "cell-state-mismatch"
  });
  if (!selection.valid) return selection;
  const province = {
    mode: input.mode,
    provinceId: input.provinceId,
    anchorGridCell: input.anchorGridCell
  };
  const provincePlan = inspectProvinceAssignmentStrategy(map, {
    stateId: stateIdValue,
    packCells: selection.packCells,
    gridCells: selection.gridCells,
    province,
    forceEnsure: String(input.mode || "").trim().toLowerCase() === "ensure"
  });
  if (!provincePlan.valid) return provincePlan;
  const unchanged = selection.packCells.every(cell => numberId(map.pack.cells.province?.[cell]) === provincePlan.provinceId)
    && selection.gridCells.every(cell => numberId(map.grid.cells.province?.[cell]) === provincePlan.provinceId);
  if (unchanged) return invalidInspection("province-assignment-unchanged", "冻结选区已经属于目标省份");
  const emptied = new Set(selection.packCells.map(cell => numberId(map.pack.cells.province?.[cell])).filter(Boolean));
  const selected = new Set(selection.packCells);
  for (const cell of map.pack.cells.i) {
    if (!emptied.size) break;
    if (map.pack.cells.h[cell] >= 20 && !selected.has(cell)) emptied.delete(numberId(map.pack.cells.province?.[cell]));
  }
  const willTombstoneProvince = emptied.size > 0;
  const normalizedInput = {
    stateId: stateIdValue,
    gridCellIds: [...selection.gridCells],
    ...normalizeEnsureProvinceInput(input, provincePlan)
  };
  return politicalValidInspection({
    operation: "ensure-province-assignment",
    stateId: stateIdValue,
    gridCells: selection.gridCells,
    packCells: selection.packCells,
    provincePlan,
    affectedStateIds: [stateIdValue],
    summary: `将国家 #${stateIdValue} 的 ${selection.gridCells.length} 个 grid cells 精确分配到省份 #${provincePlan.provinceId}`
  }, normalizedInput, [
    {kind: "state", id: stateIdValue},
    {kind: "province", id: provincePlan.provinceId},
    ...selection.gridCells.map(id => ({kind: "grid-cell", id}))
  ], provincePlan.created || willTombstoneProvince);
}

export function inspectProvinceTransfer(map, input = {}) {
  return normalizePoliticalInspection(inspectProvinceTransferPlan(map, input));
}

function inspectProvinceTransferPlan(map, input = {}) {
  const provinceIdValue = positiveInteger(input.provinceId);
  const province = readProvince(map, provinceIdValue);
  if (!provinceIdValue || !province || province.removed) return invalidInspection("province-not-found", "待转移省份必须是未移除的有效省份");
  const sourceStateId = positiveInteger(province.state);
  const targetStateId = positiveInteger(input.targetStateId);
  if (!sourceStateId || !isActiveState(readState(map, sourceStateId))) return invalidInspection("source-state-not-found", "省份来源国家无效");
  if (!targetStateId || targetStateId === sourceStateId || !isActiveState(readState(map, targetStateId))) {
    return invalidInspection(targetStateId === sourceStateId ? "same-state" : "target-state-not-found", targetStateId === sourceStateId ? "省份已经属于目标国家" : "省份目标国家无效");
  }
  const packCells = [], remainderPackCells = [];
  const pack = map.pack?.cells;
  for (const cell of pack?.i || []) {
    if (!(pack.h?.[cell] >= 20)) continue;
    const fromSource = numberId(pack.state?.[cell]) === sourceStateId;
    if (numberId(pack.province?.[cell]) === provinceIdValue) {
      if (!fromSource) return invalidInspection("province-owner-mismatch", "省份领土与省档案的来源国家不一致");
      packCells.push(cell);
    } else if (fromSource) remainderPackCells.push(cell);
  }
  if (!packCells.length) return invalidInspection("province-territory-empty", "待转移省份没有有效领土");
  if (!selectionTouchesState(map, packCells, targetStateId)) return invalidInspection("target-not-adjacent", "待转移省份必须与目标国家共享陆地边");
  const gridCells = [];
  const grid = map.grid?.cells;
  for (const cell of grid?.i || []) {
    if (grid.h?.[cell] >= 20 && numberId(grid.province?.[cell]) === provinceIdValue && numberId(grid.state?.[cell]) === sourceStateId) gridCells.push(cell);
  }
  const selectedSet = new Set(packCells);
  const sourceExtinguished = remainderPackCells.length === 0;
  const sourceCapitalCityId = validStateCapitalCityId(map, sourceStateId);
  const sourceCapitalTransferred = activeCities(map).some(city => numberId(city.id) === sourceCapitalCityId && selectedSet.has(cityPackCell(city)));
  const sourceCapitalPlan = sourceExtinguished
    ? null
    : sourceCapitalTransferred || sourceCapitalCityId === null
      ? rankCapitalCandidates(map, activeCities(map).filter(city => numberId(city.state) === sourceStateId && !selectedSet.has(cityPackCell(city))))[0] || null
      : {cityId: sourceCapitalCityId, reason: "retained"};
  if (!sourceExtinguished && !sourceCapitalPlan) return invalidInspection("source-capital-candidate-missing", "整省转移后来源国家没有可用首都");
  const retreat = inspectTransferMilitaryRetreat(map, sourceStateId, selectedSet, remainderPackCells, sourceCapitalPlan?.cityId);
  if (!sourceExtinguished && !retreat.valid) {
    return invalidInspection("military-relocation-unresolved", `军团 ${retreat.unresolved.join("、")} 无法撤离待转移省份`, {unresolvedMilitary: retreat.unresolved});
  }
  const normalizedInput = {provinceId: provinceIdValue, targetStateId};
  return politicalValidInspection({
    operation: "province-transfer",
    provinceId: provinceIdValue,
    sourceStateId,
    targetStateId,
    gridCells,
    packCells,
    sourceExtinguished,
    sourceCapitalCityId,
    sourceCapitalCityIdAfter: sourceCapitalPlan?.cityId ?? null,
    militaryRetreats: retreat.assignments,
    affectedStateIds: [sourceStateId, targetStateId],
    summary: `将省份 #${provinceIdValue} 从国家 #${sourceStateId} 转移到国家 #${targetStateId}`
  }, normalizedInput, [
    {kind: "province", id: provinceIdValue},
    {kind: "state", id: sourceStateId},
    {kind: "state", id: targetStateId}
  ], true);
}

export function createTerritoryTransferCommand(input = {}, options = {}) {
  return createPoliticalTransferCommand(POLITICAL_TRANSFER_ACTION.TERRITORY_TRANSFER, input, options);
}

export function createEnsureProvinceAssignmentCommand(input = {}, options = {}) {
  return createPoliticalTransferCommand(POLITICAL_TRANSFER_ACTION.ENSURE_PROVINCE_ASSIGNMENT, input, options);
}

export function createProvinceTransferCommand(input = {}, options = {}) {
  return createPoliticalTransferCommand(POLITICAL_TRANSFER_ACTION.PROVINCE_TRANSFER, input, options);
}

function createPoliticalTransferCommand(actionId, input, options) {
  let frozenPlan = null;
  let beforeSnapshot = null;
  let replica = null;
  let result = null;
  const actionOptions = {...input, ...options};
  return {
    label: options.label || politicalTransferLabel(actionId),
    domain: "political-transfer",
    effects: {
      ...STATE_TOPOLOGY_EFFECTS,
      affected: systemAffected("political-transfer")
    },
    apply(context) {
      const map = context?.map;
      const inspection = frozenPlan || inspectPoliticalTransferTransaction(map, actionId, input);
      if (!inspection.valid) throw politicalTransferError(inspection);
      frozenPlan ??= {...clonePlain(inspection), transactionTimestamp: options.timestamp || new Date().toISOString()};
      beforeSnapshot ??= captureTopologySnapshot(map);
      try {
        result = applyPoliticalTransferPlan(map, frozenPlan, actionOptions);
        replica ??= politicalTransferWrites(map, beforeSnapshot, result);
        configurePoliticalRefresh(this.effects, map, frozenPlan, result, replica);
        this.effects.affected = systemAffected("political-transfer", [
          ...(result.stateIds || []).map(id => ({kind: "state", id})),
          ...(result.provinceIds || []).map(id => ({kind: "province", id})),
          ...(result.gridCells || []).map(id => ({kind: "grid-cell", id}))
        ]);
      } catch (error) {
        restoreTopologySnapshot(map, beforeSnapshot);
        throw error;
      }
    },
    revert(context) {
      if (!beforeSnapshot) throw new Error("缺少可撤销的政治领土事务快照");
      restoreTopologySnapshot(context?.map, beforeSnapshot);
      this.effects.politicalPaletteEntries = null;
    },
    getReplicaRows: () => replica.rows,
    getReplicaFields: () => replica.fields,
    isNoop(context) {
      const inspection = frozenPlan || inspectPoliticalTransferTransaction(context?.map, actionId, input);
      return !inspection.valid && ["province-assignment-unchanged", "province-transfer-unchanged"].includes(inspection.code);
    },
    getInspection() {
      return frozenPlan ? clonePlain(frozenPlan) : null;
    },
    getResult() {
      return result ? clonePlain(result) : null;
    }
  };
}

function configurePoliticalRefresh(effects, map, plan, result, replica) {
  const cityIds = (replica.rows["settlements.cities"] || []).map(index => map.settlements.cities[index].id);
  const militaryChanged = result.sourceExtinguished || plan.militaryRetreats?.length;
  const gridCell = result.gridCells[0];
  Object.assign(effects, {
    cellAttributePatch: true,
    changedGridCells: result.operation === "merge-provinces" ? replica.rows["grid.cells.province"] : result.gridCells,
    politicalPaletteEntries: plan.provincePlan?.created
      ? {gridCell, stateId: map.grid.cells.state[gridCell], provinceId: map.grid.cells.province[gridCell]} : null,
    deferLabels: "after-paint",
    brushProvinceIds: result.operation === "merge-provinces" ? plan.provinceIds : result.provinceIds,
    brushCityIds: cityIds,
    refreshMilitaryRoster: Boolean(militaryChanged),
    pointsOnlyPicking: true,
    // 城市记录被替换后拾取桶仍持有旧对象。更新点索引时保留道路和河流线段。
    derived: STATE_TOPOLOGY_EFFECTS.derived.filter(key => key !== "route-mesh"
      && (key !== "point-layers" && key !== "object-index" || cityIds.length || militaryChanged))
  });
}

function politicalTransferWrites(map, before, result) {
  // 撤销时同一组行从恢复后的地图取值。旧档缺表或扩容时要能创建和删除整个字段。
  const fields = ["politics", "pack.states", "pack.provinces", "pack.politicsMetadata", "settlements.metadata", "metadata.derivedStale"];
  const rows = {};
  for (const [space, cells, previous] of [
    ["grid", result.gridCells, before.gridProvinceRef], ["pack", result.packCells, before.packProvinceRef]
  ]) {
    if (result.operation === "merge-provinces") {
      // 合并计划包含保留省的原辖区，只有其余省的格子需要重写归属。
      const original = space === "grid" ? before.gridProvince : before.packProvince;
      rows[space + ".cells.province"] = cells.filter(cell => original[cell] !== map[space].cells.province[cell]);
    } else {
      if (result.operation !== "ensure-province-assignment") rows[space + ".cells.state"] = cells;
      if (map[space].cells.province === previous) rows[space + ".cells.province"] = cells;
      else fields.push(space + ".cells.province");
    }
  }
  for (const [path, table, snapshot] of [
    ["settlements.cities", map.settlements?.cities, before.cities],
    ["pack.burgs", map.pack.burgs, before.burgs],
    ["settlements.routes", map.settlements?.routes, before.routes],
    ["pack.routes", map.pack.routes, before.packRoutes],
    ["pack.markets", map.pack.markets, before.packMarkets],
    ["economy.markets", map.economy?.markets, before.economyMarkets || before.packMarkets]
  ]) {
    if (table?.length !== snapshot?.length) fields.push(path);
    else if (table) {
      const changed = [];
      for (let i = 0; i < table.length; i++) if (table[i] !== snapshot.items[i]) changed.push(i);
      if (changed.length) rows[path] = changed;
    }
  }
  if (result.sourceExtinguished) fields.push("diplomacy", "pack.diplomacy", "military", "pack.military");
  return {fields, rows};
}

function applyPoliticalTransferPlan(map, plan, options) {
  if (!map?.grid?.cells?.state || !map?.pack?.cells?.state || !map?.grid?.cells?.province || !map?.pack?.cells?.province) {
    throw new Error("当前地图缺少政治领土事务所需的 state/province cells");
  }
  if (plan.operation === "ensure-province-assignment") {
    const changedProvinceIds = applyExactProvinceAssignment(map, plan.stateId, plan.gridCells, plan.packCells, plan.provincePlan);
    injectFault(options, "after-province");
    synchronizeSelectedCities(map, new Set(plan.packCells), plan.stateId, plan.provincePlan.provinceId, {preserveCapital: true});
    refreshTransferredProvinceRecords(map, changedProvinceIds);
    refreshPoliticalTopology(map, {
      resultStateIds: [plan.stateId],
      boundaryStateIds: [],
      selectedStateIds: [plan.stateId]
    });
    synchronizeMarkets(map);
    synchronizeRoutes(map);
    synchronizeTopologyMetadata(map, plan);
    injectFault(options, "after-domains");
    validatePoliticalTransferResult(map, plan, changedProvinceIds);
    return politicalTransferResult(plan, [...changedProvinceIds]);
  }

  const selectedPack = new Set(plan.packCells);
  const oldProvinceIds = new Set(plan.packCells.map(cell => numberId(map.pack.cells.province?.[cell])).filter(Boolean));
  const nextStateId = plan.operation === "province-transfer" ? plan.targetStateId : plan.targetStateId;
  for (const cell of plan.gridCells) map.grid.cells.state[cell] = nextStateId;
  for (const cell of plan.packCells) map.pack.cells.state[cell] = nextStateId;
  injectFault(options, "after-territory");

  let destinationProvinceId = 0;
  const changedProvinceIds = new Set(oldProvinceIds);
  if (plan.operation === "province-transfer") {
    destinationProvinceId = plan.provinceId;
    replaceMirroredPoliticalFields(map, "provinces", plan.provinceId, {state: plan.targetStateId});
    changedProvinceIds.add(plan.provinceId);
  } else if (plan.mode !== "neutralize") {
    destinationProvinceId = plan.provincePlan.provinceId;
    for (const cell of plan.gridCells) map.grid.cells.province[cell] = destinationProvinceId;
    for (const cell of plan.packCells) map.pack.cells.province[cell] = destinationProvinceId;
    if (plan.provincePlan.created) createEnsuredProvinceRecord(map, plan.targetStateId, plan.provincePlan);
    changedProvinceIds.add(destinationProvinceId);
  } else {
    for (const cell of plan.gridCells) map.grid.cells.province[cell] = 0;
    for (const cell of plan.packCells) map.pack.cells.province[cell] = 0;
  }
  injectFault(options, "after-province");

  synchronizeSelectedCities(map, selectedPack, nextStateId, destinationProvinceId);
  if (plan.sourceExtinguished) tombstoneTransferredState(map, plan.sourceStateId);
  else if (plan.sourceCapitalCityIdAfter !== plan.sourceCapitalCityId) setStateCapital(map, plan.sourceStateId, plan.sourceCapitalCityIdAfter);
  injectFault(options, "capital", {map, plan});

  refreshTransferredProvinceRecords(map, changedProvinceIds);
  refreshProvinceNeighbors(map, [...changedProvinceIds].filter(id => readProvince(map, id) && !readProvince(map, id).removed));
  const boundaryStateIds = collectBoundaryStateIds(map, plan.packCells, new Set(plan.affectedStateIds || []));
  const resultStateIds = (plan.affectedStateIds || []).filter(id => isActiveState(readState(map, id)));
  refreshPoliticalTopology(map, {
    resultStateIds,
    boundaryStateIds,
    selectedStateIds: plan.affectedStateIds || []
  });

  if (plan.sourceExtinguished && plan.targetStateId) {
    synchronizeDiplomacy(map, {
      operation: "merge",
      survivorStateId: plan.targetStateId,
      victimStateId: plan.sourceStateId,
      resultStateIds: [plan.targetStateId]
    });
    synchronizeMilitary(map, {
      operation: "merge",
      survivorStateId: plan.targetStateId,
      victimStateId: plan.sourceStateId,
      resultStateIds: [plan.targetStateId]
    });
  } else if (plan.sourceExtinguished) {
    neutralizeExtinguishedStateDomains(map, plan.sourceStateId);
  } else {
    applyMilitaryRetreats(map, plan.sourceStateId, plan.militaryRetreats || []);
  }
  injectFault(options, "military", {map, plan});
  synchronizeMarkets(map);
  injectFault(options, "market", {map, plan});
  synchronizeRoutes(map);
  injectFault(options, "route", {map, plan});
  synchronizeTopologyMetadata(map, plan);
  injectFault(options, "after-domains");
  validatePoliticalTransferResult(map, plan, changedProvinceIds);
  return politicalTransferResult(plan, [...changedProvinceIds]);
}

function inspectExactTerritorySelection(map, stateIdValue, values, {emptyCode = "territory-empty", mismatchCode = "cell-owner-mismatch"} = {}) {
  if (!Array.isArray(values) || !values.length) return invalidInspection(emptyCode, "必须冻结至少一个 grid cell");
  const gridCells = [...new Set(values.map(optionalInteger).filter(value => value !== null))].sort(ascending);
  if (gridCells.length !== values.length) return invalidInspection("grid-cell-invalid", "gridCellIds 必须是互不重复的整数");
  const indices = map?.grid?.cells?.i || [];
  for (const cell of gridCells) {
    if (indices[cell] !== cell && !indices.includes(cell)) return invalidInspection("grid-cell-invalid", `grid cell #${cell} 无效`);
    if (!(map.grid.cells.h?.[cell] >= 20)) return invalidInspection("grid-cell-water", `grid cell #${cell} 不是陆地`);
    if (numberId(map.grid.cells.state?.[cell]) !== stateIdValue) {
      return invalidInspection(mismatchCode, `grid cell #${cell} 不是指定国家陆地`);
    }
  }
  const gridSet = new Set(gridCells);
  const packCells = [];
  const covered = new Set();
  for (const cell of map.pack?.cells?.i || []) {
    if (!(map.pack.cells.h?.[cell] >= 20) || numberId(map.pack.cells.state?.[cell]) !== stateIdValue) continue;
    const gridCell = packGridCell(map, cell);
    if (!gridSet.has(gridCell)) continue;
    packCells.push(cell);
    covered.add(gridCell);
  }
  packCells.sort(ascending);
  if (!packCells.length) return invalidInspection("grid-cell-invalid", "冻结 grid 选区没有对应来源国家 pack cells");
  for (const gridCell of gridCells) {
    if (!covered.has(gridCell)) {
      return invalidInspection("grid-cell-invalid", `grid cell #${gridCell} 没有对应来源国家 pack cell`);
    }
  }
  return validInspection({gridCells, packCells});
}

function inspectProvinceAssignmentStrategy(map, {stateId: stateIdValue, packCells, gridCells, province, forceEnsure}) {
  let mode = String(province?.mode || "auto").trim().toLowerCase();
  if (!["auto", "existing", "ensure"].includes(mode)) {
    return invalidInspection("invalid-province-mode", "省策略 mode 必须是 auto、existing 或 ensure");
  }
  if (forceEnsure) mode = "ensure";
  if (mode === "existing") {
    const provinceIdValue = positiveInteger(province?.provinceId);
    const target = readProvince(map, provinceIdValue);
    if (!provinceIdValue || !target || target.removed) return invalidInspection("province-not-found", "existing 省份必须有效");
    if (numberId(target.state) !== stateIdValue) return invalidInspection("province-state-mismatch", "existing 省份必须属于目标国家");
    return validInspection({mode, provinceId: provinceIdValue, created: false, anchorGridCell: null});
  }
  if (mode === "auto") {
    const candidates = rankAdjacentProvinceCandidates(map, stateIdValue, packCells);
    if (candidates.length) {
      return validInspection({mode, provinceId: candidates[0].provinceId, created: false, anchorGridCell: null, candidates});
    }
    mode = "ensure";
  }
  const anchorGridCell = province?.anchorGridCell === undefined || province?.anchorGridCell === null
    ? gridCells[0]
    : optionalInteger(province.anchorGridCell);
  if (anchorGridCell === null || !gridCells.includes(anchorGridCell)) {
    return invalidInspection("province-anchor-invalid", "新省 anchorGridCell 必须位于冻结选区");
  }
  const provinceIdValue = nextPoliticalId(map, "provinces");
  if (provinceIdValue > MAX_PROVINCE_ID) return invalidInspection("province-id-overflow", `新省份编号不能超过 ${MAX_PROVINCE_ID}`);
  const anchorPackCell = packCells.find(cell => packGridCell(map, cell) === anchorGridCell) ?? packCells[0];
  return validInspection({mode: "ensure", provinceId: provinceIdValue, created: true, anchorGridCell, anchorPackCell});
}

function rankAdjacentProvinceCandidates(map, stateIdValue, packCells) {
  const selected = new Set(packCells);
  const edgeCounts = new Map();
  for (const cell of selected) {
    for (const neighbor of map?.pack?.cells?.c?.[cell] || []) {
      if (selected.has(neighbor) || map.pack.cells.h?.[neighbor] < 20 || numberId(map.pack.cells.state?.[neighbor]) !== stateIdValue) continue;
      const provinceIdValue = numberId(map.pack.cells.province?.[neighbor]);
      const province = readProvince(map, provinceIdValue);
      if (!provinceIdValue || !province || province.removed || numberId(province.state) !== stateIdValue) continue;
      edgeCounts.set(provinceIdValue, (edgeCounts.get(provinceIdValue) || 0) + 1);
    }
  }
  return [...edgeCounts].map(([provinceIdValue, edges]) => ({
    provinceId: provinceIdValue,
    edges,
    area: Number(readProvince(map, provinceIdValue)?.area || 0)
  })).sort((a, b) => b.edges - a.edges || b.area - a.area || a.provinceId - b.provinceId);
}

function inspectTransferMilitaryRetreat(map, sourceStateId, selectedCells, remainderCells, capitalCityId) {
  const affected = [];
  for (const regiment of readState(map, sourceStateId)?.military || []) {
    const station = optionalInteger(regiment.cell);
    const base = optionalInteger(regiment.baseCell ?? regiment.bcell);
    if (selectedCells.has(station) || selectedCells.has(base)) affected.push(regiment);
  }
  if (!affected.length) return {valid: true, assignments: [], unresolved: []};
  const remainder = new Set(remainderCells);
  const capitalCell = cityPackCell(findCity(map, capitalCityId));
  const stateCenter = optionalInteger(readState(map, sourceStateId)?.center);
  const retreatCell = remainder.has(capitalCell) ? capitalCell : remainder.has(stateCenter) ? stateCenter : null;
  if (retreatCell === null) {
    return {
      valid: false,
      assignments: [],
      unresolved: affected.map(regiment => regiment.id || `${sourceStateId}:${numberId(regiment.i)}`)
    };
  }
  return {
    valid: true,
    assignments: affected.map(regiment => ({
      id: regiment.id || `${sourceStateId}:${numberId(regiment.i)}`,
      regimentId: numberId(regiment.i),
      retreatCell
    })),
    unresolved: []
  };
}

function selectionTouchesState(map, packCells, targetStateId) {
  const selected = new Set(packCells);
  return packCells.some(cell => (map?.pack?.cells?.c?.[cell] || []).some(neighbor => (
    !selected.has(neighbor)
    && map.pack.cells.h?.[neighbor] >= 20
    && numberId(map.pack.cells.state?.[neighbor]) === targetStateId
  )));
}

function statesAreMutualEnemies(map, left, right) {
  return readState(map, left)?.diplomacy?.[right] === "Enemy" && readState(map, right)?.diplomacy?.[left] === "Enemy";
}

function applyExactProvinceAssignment(map, stateIdValue, gridCells, packCells, provincePlan) {
  const changed = new Set(packCells.map(cell => numberId(map.pack.cells.province?.[cell])).filter(Boolean));
  for (const cell of gridCells) map.grid.cells.province[cell] = provincePlan.provinceId;
  for (const cell of packCells) map.pack.cells.province[cell] = provincePlan.provinceId;
  if (provincePlan.created) createEnsuredProvinceRecord(map, stateIdValue, provincePlan);
  changed.add(provincePlan.provinceId);
  return changed;
}

function createEnsuredProvinceRecord(map, stateIdValue, provincePlan) {
  const centerCell = provincePlan.anchorPackCell;
  const centerCity = activeCities(map).find(city => cityPackCell(city) === centerCell);
  const state = readState(map, stateIdValue);
  const name = centerCity?.name || `新省${provincePlan.provinceId}`;
  const formName = provinceFormForState(state, map?.society?.cultures || map?.pack?.cultures) || "州";
  writeMirroredPoliticalItem(map, "provinces", provincePlan.provinceId, {
    id: provincePlan.provinceId,
    i: provincePlan.provinceId,
    state: stateIdValue,
    center: centerCell,
    gridCenter: provincePlan.anchorGridCell,
    burg: numberId(centerCity?.burgId),
    name,
    formName,
    fullName: `${name}${formName}`,
    color: deterministicColor(`${map?.options?.seed}:province:${provincePlan.provinceId}:${stateIdValue}`),
    cells: 0,
    area: 0,
    pole: clonePoint(map.pack.cells.p?.[centerCell]),
    neighbors: [],
    burgs: 0,
    rural: 0,
    urban: 0,
    religion: numberId(map.pack.cells.religion?.[centerCell] ?? state?.religion),
    removed: false
  });
}

function synchronizeSelectedCities(map, selectedPackCells, stateIdValue, provinceIdValue, {preserveCapital = false} = {}) {
  for (const city of activeCities(map)) {
    if (!selectedPackCells.has(cityPackCell(city))) continue;
    const next = {
      ...city,
      state: stateIdValue,
      province: provinceIdValue,
      capital: preserveCapital ? Boolean(city.capital) : false,
      provincial: false
    };
    replaceCity(map, city, next);
    const burg = findBurgForCity(map, city);
    if (burg) replaceBurg(map, burg, {
      ...burg,
      state: stateIdValue,
      province: provinceIdValue,
      capital: preserveCapital ? Number(Boolean(burg.capital)) : 0
    });
  }
}

function refreshTransferredProvinceRecords(map, provinceIds) {
  for (const id of provinceIds) {
    const province = readProvince(map, id);
    if (!province) continue;
    const cells = landPackCells(map).filter(cell => numberId(map.pack.cells.province?.[cell]) === id);
    if (!cells.length) {
      for (const city of activeCities(map).filter(item => numberId(item.province) === id && item.provincial)) {
        setCityProvincial(map, city.id, false);
      }
      replaceMirroredPoliticalFields(map, "provinces", id, {
        removed: true,
        cells: 0,
        area: 0,
        burgs: 0,
        rural: 0,
        urban: 0,
        neighbors: []
      });
      continue;
    }
    const stateIdValue = numberId(map.pack.cells.state?.[cells[0]]);
    const cities = activeCities(map).filter(city => cells.includes(cityPackCell(city)));
    let center = cells.includes(numberId(province.center)) ? numberId(province.center) : cityPackCell(cities[0]) ?? cells[0];
    if (!cells.includes(center)) center = cells[0];
    const centerCity = cities.find(city => cityPackCell(city) === center) || cities[0];
    replaceMirroredPoliticalFields(map, "provinces", id, {
      state: stateIdValue,
      center,
      gridCenter: packGridCell(map, center),
      burg: numberId(centerCity?.burgId),
      cells: cells.length,
      area: roundValue(cells.reduce((sum, cell) => sum + Number(map.pack.cells.area?.[cell] || 0), 0), 2),
      pole: clonePoint(map.pack.cells.p?.[center]),
      burgs: cities.length,
      rural: roundValue(cells.reduce((sum, cell) => sum + Number(map.pack.cells.pop?.[cell] || 0), 0), 2),
      urban: roundValue(cities.reduce((sum, city) => sum + Number(city.population || 0), 0), 2),
      removed: false
    });
    for (const city of cities) setCityProvincial(map, city.id, numberId(city.id) === numberId(centerCity?.id));
  }
}

function tombstoneTransferredState(map, sourceStateId) {
  assignMirroredPoliticalFields(map, "states", sourceStateId, {
    removed: true,
    capital: 0,
    capitalName: "",
    cells: 0,
    area: 0,
    burgs: 0,
    rural: 0,
    urban: 0,
    provinces: [],
    neighbors: []
  });
}

function replaceMirroredPoliticalFields(map, key, id, fields) {
  const current = key === "provinces" ? readProvince(map, id) : readState(map, id);
  if (!current) throw new Error(`地图缺少 ${key} #${id}`);
  writeMirroredPoliticalItem(map, key, id, {...clonePlain(current), ...clonePlain(fields)});
}

function applyMilitaryRetreats(map, sourceStateId, assignments) {
  if (!assignments.length) return;
  const byId = new Map(assignments.map(item => [item.id, item]));
  const state = readState(map, sourceStateId);
  const military = (state?.military || []).map(regiment => {
    const id = regiment.id || `${sourceStateId}:${numberId(regiment.i)}`;
    const assignment = byId.get(id);
    if (!assignment) return clonePlain(regiment);
    const next = {...clonePlain(regiment), cell: assignment.retreatCell, baseCell: assignment.retreatCell};
    if (Object.hasOwn(regiment, "bcell")) next.bcell = assignment.retreatCell;
    return next;
  });
  assignMirroredPoliticalFields(map, "states", sourceStateId, {military});
}

function neutralizeExtinguishedStateDomains(map, sourceStateId) {
  assignMirroredPoliticalFields(map, "states", sourceStateId, {military: [], campaigns: []});
  for (const state of activeStates(map)) {
    const diplomacy = clonePlain(state.diplomacy || []);
    diplomacy[sourceStateId] = "x";
    assignMirroredPoliticalFields(map, "states", stateId(state), {
      diplomacy,
      campaigns: closeCampaignsForState(state.campaigns, sourceStateId),
      diplomacySummary: summarizeStateDiplomacy({i: stateId(state), diplomacy}, new Set(activeStates(map).map(stateId)))
    });
  }
  const diplomacy = clonePlain(map?.diplomacy || map?.pack?.diplomacy || {relations: {}, chronicle: [], metadata: {}});
  diplomacy.chronicle = [...(diplomacy.chronicle || []), ["国家解散", `国家 #${sourceStateId} 的最后领土被中立化，军团与活动关系已清理。`]];
  diplomacy.metadata = summarizeDiplomacyMetadata(map, diplomacy);
  writeMirroredRoot(map, "diplomacy", diplomacy);
  const military = clonePlain(map?.military || map?.pack?.military || {campaigns: [], fronts: [], events: [], metadata: {}});
  military.campaigns = closeMilitaryCampaigns(military.campaigns, sourceStateId);
  military.fronts = closeMilitaryCampaigns(military.fronts, sourceStateId);
  military.events = (military.events || []).filter(event => !campaignInvolvesState(event, sourceStateId));
  military.metadata = refreshMilitaryMetadata(map, military);
  writeMirroredRoot(map, "military", military);
}

function validatePoliticalTransferResult(map, plan, changedProvinceIds) {
  const errors = [];
  for (const cell of plan.gridCells) {
    const expectedState = plan.operation === "ensure-province-assignment" ? plan.stateId : plan.targetStateId;
    if (numberId(map.grid.cells.state?.[cell]) !== expectedState) errors.push(`grid cell #${cell} 国家未同步`);
  }
  for (const cell of plan.packCells) {
    const expectedState = plan.operation === "ensure-province-assignment" ? plan.stateId : plan.targetStateId;
    if (numberId(map.pack.cells.state?.[cell]) !== expectedState) errors.push(`pack cell #${cell} 国家未同步`);
  }
  const expectedProvince = plan.operation === "province-transfer"
    ? plan.provinceId
    : plan.operation === "ensure-province-assignment"
      ? plan.provincePlan.provinceId
      : plan.mode === "neutralize" ? 0 : plan.provincePlan.provinceId;
  for (const cell of plan.packCells) {
    if (numberId(map.pack.cells.province?.[cell]) !== expectedProvince) errors.push(`pack cell #${cell} 省份未同步`);
  }
  for (const city of activeCities(map)) {
    const cell = cityPackCell(city);
    if (!plan.packCells.includes(cell)) continue;
    const expectedState = plan.operation === "ensure-province-assignment" ? plan.stateId : plan.targetStateId;
    if (numberId(city.state) !== expectedState || numberId(city.province) !== expectedProvince) errors.push(`城市 #${city.id} 归属未同步`);
  }
  const changedProvinceSet = new Set([...changedProvinceIds].map(numberId).filter(Boolean));
  for (const province of activeProvinces(map).filter(item => changedProvinceSet.has(provinceId(item)))) {
    const id = provinceId(province);
    const cities = activeCities(map).filter(city => numberId(city.province) === id);
    const centerCity = numberId(province.burg) ? findCityByBurgId(map, province.burg) : null;
    if (numberId(province.burg) && (!centerCity || numberId(centerCity.province) !== id || !centerCity.provincial)) {
      errors.push(`省份 #${id} 的省会城市标记未同步`);
    }
    if (cities.some(city => city.provincial && numberId(city.burgId) !== numberId(province.burg))) {
      errors.push(`省份 #${id} 存在非省会城市的省会标记`);
    }
  }
  validateMirrorItems(map, "states", plan.affectedStateIds || [plan.stateId], errors);
  const provinceIds = [expectedProvince, ...(plan.packCells || []).map(cell => numberId(map.pack.cells.province?.[cell]))].filter(Boolean);
  validateMirrorItems(map, "provinces", [...new Set(provinceIds)], errors);
  if (plan.sourceExtinguished && !readState(map, plan.sourceStateId)?.removed) errors.push("来源国家最后领土转移后未墓碑化");
  if (errors.length) {
    const error = new Error(`政治领土事务校验失败：${errors.join("；")}`);
    error.code = "source-province-repair-failed";
    throw error;
  }
}

function politicalTransferResult(plan, provinceIds) {
  return {
    operation: plan.operation,
    mode: plan.mode || null,
    stateIds: [...(plan.affectedStateIds || [plan.stateId])],
    provinceIds: [...new Set(provinceIds.filter(Boolean))].sort(ascending),
    gridCells: [...plan.gridCells],
    packCells: [...plan.packCells],
    sourceExtinguished: Boolean(plan.sourceExtinguished),
    selectionTarget: plan.targetStateId ? {kind: "state", id: plan.targetStateId} : null
  };
}

function politicalTransferLabel(actionId) {
  if (actionId === POLITICAL_TRANSFER_ACTION.TERRITORY_TRANSFER) return "转移国家领土";
  if (actionId === POLITICAL_TRANSFER_ACTION.ENSURE_PROVINCE_ASSIGNMENT) return "确保选区省份归属";
  return "转移完整省份";
}

function politicalTransferError(inspection) {
  const error = new Error(inspection.summary);
  error.code = inspection.code;
  error.inspection = clonePlain(inspection);
  return error;
}

function politicalValidInspection(plan, normalizedInput, affected, requiresConfirm) {
  return {
    ...validInspection(plan),
    allowed: true,
    normalizedInput: clonePlain(normalizedInput),
    affected: affected.map(item => ({...item})),
    requiresConfirm: Boolean(requiresConfirm)
  };
}

function normalizePoliticalInspection(inspection) {
  return {
    ...inspection,
    allowed: inspection?.valid === true,
    normalizedInput: inspection?.normalizedInput ? clonePlain(inspection.normalizedInput) : null,
    affected: Array.isArray(inspection?.affected) ? inspection.affected.map(item => ({...item})) : [],
    requiresConfirm: inspection?.requiresConfirm === true
  };
}

function normalizeProvinceInput(input, plan) {
  const requestedMode = String(input?.mode || "auto").trim().toLowerCase();
  if (requestedMode === "existing") return {mode: "existing", provinceId: plan.provinceId};
  if (plan.created) return {mode: "ensure", anchorGridCell: plan.anchorGridCell};
  return {mode: "auto"};
}

function normalizeEnsureProvinceInput(input, plan) {
  const requestedMode = String(input?.mode || "auto").trim().toLowerCase();
  if (requestedMode === "existing") return {mode: "existing", provinceId: plan.provinceId};
  if (plan.created) return {mode: "ensure", anchorGridCell: plan.anchorGridCell};
  return {mode: "auto"};
}

function packGridCell(map, packCell) {
  const mapped = optionalInteger(map?.pack?.cells?.g?.[packCell]);
  return mapped === null ? packCell : mapped;
}

const scopedProvinceRegenerationOptions = new WeakMap();

export function withScopedProvinceRegenerationOptions(map, options, callback) {
  scopedProvinceRegenerationOptions.set(map, options || {});
  try {
    return callback();
  } finally {
    scopedProvinceRegenerationOptions.delete(map);
  }
}

export function regenerateProvincesForStates(map, stateIds, options = scopedProvinceRegenerationOptions.get(map) || {}) {
  const resultStateIds = uniquePositiveIntegers(stateIds).sort(ascending);
  if (!resultStateIds.length) throw new Error("按国家重设省份时必须指定至少一个有效国家");
  for (const stateIdValue of resultStateIds) {
    if (!isActiveState(readState(map, stateIdValue))) throw new Error(`国家 #${stateIdValue} 不存在或已移除`);
  }

  const locked = prepareScopedLockedProvinces(map, resultStateIds, options);
  for (const province of activeProvinces(map)) {
    if (!resultStateIds.includes(numberId(province.state))) locked.allIds.add(provinceId(province));
  }
  const affectedOldProvinceIds = activeProvinces(map)
    .filter(province => resultStateIds.includes(numberId(province.state)))
    .map(provinceId)
    .filter(id => !locked.selectedIds.has(id))
    .sort(ascending);
  const provinceCounts = resultStateIds.map(stateIdValue => {
    const cities = activeCities(map).filter(city => numberId(city.state) === stateIdValue);
    const cells = landPackCells(map).filter(cell => numberId(map.pack.cells.state[cell]) === stateIdValue);
    if (!cities.length || !cells.length) throw new Error(`国家 #${stateIdValue} 缺少可重新分省的城镇或陆地`);
    const lockedCount = locked.byState.get(stateIdValue)?.length || 0;
    const unlockedCells = cells.filter(cell => !locked.packOwners.has(cell));
    return Math.max(unlockedCells.length ? 1 : 0, targetProvinceCount(cities.length, map?.options?.provincesRatio) - lockedCount);
  });
  const nextProvinceId = nextPoliticalId(map, "provinces");
  const totalProvinceCount = provinceCounts.reduce((sum, count) => sum + count, 0);
  if (nextProvinceId + totalProvinceCount - 1 > MAX_PROVINCE_ID) {
    throw new Error(`新省份编号不能超过 ${MAX_PROVINCE_ID}`);
  }

  const plan = {
    operation: "regenerate",
    selectedStateIds: resultStateIds,
    resultStateIds,
    affectedOldProvinceIds,
    newProvinceIds: sequence(nextProvinceId, totalProvinceCount),
    newProvinceCounts: Object.fromEntries(resultStateIds.map((id, index) => [id, provinceCounts[index]])),
    lockedProvinces: locked,
    boundaryStateIds: []
  };
  const provinceResult = rebuildAffectedProvinces(map, plan);
  refreshPoliticalTopology(map, plan);
  map.politics.metadata.riverBoundaries = compactRiverPoliticalBoundaryDiagnostics(provinceResult.riverBoundaries);
  return {
    stateIds: [...resultStateIds],
    provinceIds: [...locked.selectedIds, ...provinceResult.newProvinceIds].sort(ascending),
    tombstonedProvinceIds: [...affectedOldProvinceIds],
    riverBoundaries: provinceResult.riverBoundaries
  };
}

function prepareScopedLockedProvinces(map, selectedStateIds, options = {}) {
  const requested = options.lockedProvinces ?? options.preservedProvinces ?? [];
  const lockedCities = options.lockedCities ?? options.preservedCities ?? [];
  if (!Array.isArray(requested)) throw scopedProvinceLockConflict("锁定省份约束必须是数组", {reason: "invalid-constraint"});
  if (!Array.isArray(lockedCities)) throw scopedProvinceLockConflict("锁定城市约束必须是数组", {reason: "invalid-city-constraint"});
  const provided = requested.slice();
  const providedIds = new Set(provided.map(source => numberId(source?.id ?? source?.i)).filter(Boolean));
  for (const city of lockedCities) {
    const provinceIdValue = numberId(city?.province);
    const province = readProvince(map, provinceIdValue);
    if (!province || province.removed || providedIds.has(provinceIdValue)) continue;
    if (!city?.provincial && numberId(province.burg) !== numberId(city?.burgId)) continue;
    const center = numberId(province.center);
    if (numberId(province.burg) !== numberId(city?.burgId)
      || center !== numberId(city?.packCell)
      || numberId(province.state) !== numberId(city?.state)
      || numberId(map.pack.cells.province?.[center]) !== provinceIdValue
      || numberId(map.pack.cells.state?.[center]) !== numberId(province.state)) continue;
    provided.push(structuredClone(province));
    providedIds.add(provinceIdValue);
  }
  const allIds = new Set();
  const selectedIds = new Set();
  const byState = new Map();
  const packOwners = new Map();
  const gridOwners = new Map();
  const selected = new Set(selectedStateIds);
  for (const source of provided) {
    const id = numberId(source?.id ?? source?.i);
    const stateIdValue = numberId(source?.state);
    if (!id || allIds.has(id)) throw scopedProvinceLockConflict("锁定省份缺少唯一 ID", {reason: "invalid-id", id});
    allIds.add(id);
    if (!selected.has(stateIdValue)) continue;
    const current = readProvince(map, id);
    const center = numberId(source.center);
    const burgId = numberId(source.burg);
    if (!current || current.removed || numberId(current.state) !== stateIdValue || !isActiveState(readState(map, stateIdValue))) {
      throw scopedProvinceLockConflict(`锁定省份 #${id} 缺少一致对象或父国`, {reason: "invalid-parent-state", id, stateId: stateIdValue});
    }
    if (map.pack.cells.h?.[center] < 20 || numberId(map.pack.cells.state?.[center]) !== stateIdValue || numberId(map.pack.cells.province?.[center]) !== id) {
      throw scopedProvinceLockConflict(`锁定省份 #${id} 缺少一致中心`, {reason: "invalid-center", id, center});
    }
    const burg = burgId ? map.pack.burgs?.[burgId] : null;
    if (burgId && (!burg || burg.removed || numberId(burg.cell) !== center)) {
      throw scopedProvinceLockConflict(`锁定省份 #${id} 缺少一致省会`, {reason: "invalid-burg", id, burgId, center});
    }
    const stateLocks = byState.get(stateIdValue) || [];
    stateLocks.push(structuredClone(source));
    byState.set(stateIdValue, stateLocks);
    selectedIds.add(id);
    for (const cell of landPackCells(map)) {
      if (numberId(map.pack.cells.province?.[cell]) !== id) continue;
      if (numberId(map.pack.cells.state?.[cell]) !== stateIdValue || packOwners.has(cell)) {
        throw scopedProvinceLockConflict(`锁定省份 #${id} 领土重叠或跨国`, {reason: "overlapping-territory", id, cell});
      }
      packOwners.set(cell, id);
    }
    for (const cell of landGridCells(map)) if (numberId(map.grid.cells.province?.[cell]) === id) gridOwners.set(cell, id);
  }
  return {allIds, selectedIds, byState, packOwners, gridOwners};
}

function scopedProvinceLockConflict(message, details = {}) {
  const error = new Error(message);
  error.code = "regeneration_lock_conflict";
  error.details = {kind: "province", ...details};
  return error;
}

function stateTopologyWrites(map, before, result) {
  // 双方重新分省还会改动没有换国家的格子，不能直接使用拆分选区。
  const changed = (cells, states, provinces) => {
    const ids = [];
    for (let cell = 0; cell < cells.state.length; cell++) {
      if (states[cell] !== cells.state[cell] || provinces?.[cell] !== cells.province?.[cell]) ids.push(cell);
    }
    return ids;
  };
  const gridCells = changed(map.grid.cells, before.gridState, before.gridProvince);
  const packCells = changed(map.pack.cells, before.packState, before.packProvince);
  const replica = politicalTransferWrites(map, before, {operation: result.operation, gridCells, packCells});
  replica.fields.push("diplomacy", "pack.diplomacy", "military", "pack.military", "summary");
  if (before.zones?.value !== map.zones || before.packZones?.value !== map.pack.zones) replica.fields.push("zones", "pack.zones");
  if (before.locks?.value !== map.regenerationLocks) replica.fields.push("regenerationLocks");
  return {...replica, gridCells};
}

function configureStateTopologyRefresh(effects, plan, before, replica) {
  // 路线只更新所属国家和省份，几何和路线索引不动。军团身份和战区可能改变，标签重建完整名册。
  const derived = STATE_TOPOLOGY_EFFECTS.derived.filter(key => key !== "route-mesh");
  if (replica.fields.includes("pack.zones")) derived.push("zone-texture");
  if (plan.operation === "merge" && (before.military || before.packMilitary)?.value?.fronts?.some(front => campaignInvolvesState(front, plan.victimStateId))) {
    derived.push("war-fronts");
  }
  Object.assign(effects, {
    cellAttributePatch: true,
    changedGridCells: replica.gridCells,
    politicalPaletteEntries: {rebuildAll: true},
    deferLabels: "after-paint",
    prepareStateLabels: true,
    pointsOnlyPicking: true,
    derived
  });
}

function retireMergedWarzones(map, victimId) {
  const removed = new Set();
  const keep = zone => {
    if (zone?.type !== "Warzone") return true;
    // 旧档可能只有战区格子，须在转让领土前解析交战双方。
    const pair = resolveWarzoneStatePair(map.pack, zone);
    if (!pair || (pair.attacker !== victimId && pair.defender !== victimId)) return true;
    removed.add(Number(zone.i ?? zone.id));
    return false;
  };
  const zones = map.zones?.zones;
  const packZones = map.pack.zones;
  const next = zones?.filter(keep);
  const nextPack = packZones === zones ? next : packZones?.filter(keep);
  if (!removed.size) return;
  if (next) {
    const metadata = {...map.zones.metadata};
    updateZoneMetadata(metadata, next, map.pack.cells);
    map.zones = {...map.zones, zones: next, metadata};
  }
  if (nextPack) map.pack.zones = nextPack;
  const locks = map.regenerationLocks;
  const entries = locks?.entries?.filter(entry => entry.kind !== "zone" || !removed.has(Number(entry.id)));
  if (entries && entries.length !== locks.entries.length) map.regenerationLocks = {...locks, entries};
}

function clearRetiredProvinceReferences(map, retiredIds) {
  const retired = new Set(retiredIds);
  // 旧图的两层省界与国界不总是重合。仅清除指向本次废省的残留，不改第三国的国界。
  for (const cells of [map.grid.cells, map.pack.cells]) {
    for (let cell = 0; cell < cells.province.length; cell++) {
      if (retired.has(cells.province[cell])) cells.province[cell] = 0;
    }
  }
  for (const table of [map.settlements.cities, map.pack.burgs]) {
    for (let i = 0; i < (table?.length || 0); i++) {
      const item = table[i];
      if (item && !item.removed && retired.has(Number(item.province))) {
        table[i] = {...item, province: 0, provincial: typeof item.provincial === "number" ? 0 : false};
      }
    }
  }
}

function createTopologyCommand(operation, options) {
  let replica = null;
  let frozenPlan = null;
  let beforeSnapshot = null;
  let result = null;
  const primaryId = operation === "merge"
    ? positiveInteger(options.survivorStateId ?? options.survivor ?? options.stateId) || 0
    : positiveInteger(options.sourceStateId ?? options.stateId) || 0;
  return {
    label: options.label || (operation === "merge" ? "合并国家" : "拆分国家"),
    domain: "state-topology",
    effects: {
      ...STATE_TOPOLOGY_EFFECTS,
      affected: systemAffected("state-topology", [{kind: "state", id: primaryId}])
    },
    apply(context) {
      const map = context?.map;
      const inspection = frozenPlan || (operation === "merge" ? inspectStateMerge(map, options) : inspectStateSplit(map, options));
      if (!inspection.valid) throw new Error(inspection.summary);
      if (!frozenPlan) frozenPlan = {...clonePlain(inspection), transactionTimestamp: options.timestamp || new Date().toISOString()};
      beforeSnapshot ??= captureTopologySnapshot(map, true);
      try {
        result = applyTopologyPlan(map, frozenPlan, options);
        options.refreshSummary?.(map);
        replica ??= stateTopologyWrites(map, beforeSnapshot, result);
        configureStateTopologyRefresh(this.effects, frozenPlan, beforeSnapshot, replica);
        this.effects.affected = systemAffected("state-topology", [
          ...result.stateIds.map(id => ({kind: "state", id})),
          ...(result.removedStateId ? [{kind: "state", id: result.removedStateId}] : []),
          ...result.provinceIds.map(id => ({kind: "province", id}))
        ]);
      } catch (error) {
        restoreTopologySnapshot(map, beforeSnapshot);
        throw error;
      }
    },
    revert(context) {
      if (beforeSnapshot) restoreTopologySnapshot(context?.map, beforeSnapshot);
    },
    getReplicaRows: () => replica.rows,
    getReplicaFields: () => replica.fields,
    isNoop(context) {
      const inspection = frozenPlan || (operation === "merge" ? inspectStateMerge(context?.map, options) : inspectStateSplit(context?.map, options));
      return !inspection.valid;
    },
    getInspection() {
      return frozenPlan ? clonePlain(frozenPlan) : null;
    },
    getResult() {
      return result ? clonePlain(result) : null;
    }
  };
}

function applyTopologyPlan(map, plan, options) {
  if (!map?.grid?.cells?.state || !map?.pack?.cells?.state) throw new Error("当前地图缺少国家拓扑数据");
  if (plan.operation === "merge") retireMergedWarzones(map, plan.victimStateId);
  applyCellStateTopology(map, plan);
  injectFault(options, "after-topology");

  if (plan.operation === "merge") applyMergedStateRecord(map, plan);
  else applySplitStateRecord(map, plan);
  synchronizeCityOwnershipAndCapitals(map, plan);
  injectFault(options, "capital", {map, plan});
  const provinceResult = rebuildAffectedProvinces(map, plan);
  injectFault(options, "after-reprovince");

  refreshPoliticalTopology(map, plan);
  synchronizeDiplomacy(map, plan);
  injectFault(options, "diplomacy", {map, plan});
  const militaryResult = synchronizeMilitary(map, plan);
  injectFault(options, "military", {map, plan});
  synchronizeMarkets(map);
  injectFault(options, "market", {map, plan});
  synchronizeRoutes(map);
  injectFault(options, "route", {map, plan});
  synchronizeTopologyMetadata(map, plan);
  injectFault(options, "after-domains");

  injectFault(options, "before-validate");
  const validation = validateTopologyResult(map, plan, provinceResult, militaryResult);
  if (!validation.valid) throw new Error(`国家拓扑事务校验失败：${validation.errors.join("；")}`);
  return {
    operation: plan.operation,
    stateIds: [...plan.resultStateIds],
    removedStateId: plan.victimStateId || null,
    provinceIds: [...provinceResult.newProvinceIds],
    tombstonedProvinceIds: [...plan.affectedOldProvinceIds],
    selectionTarget: clonePlain(plan.selectionTarget),
    redirects: clonePlain(plan.redirects),
    topologyRefresh: {
      stateIds: [...new Set([...(plan.selectedStateIds || []), ...(plan.resultStateIds || [])])],
      provinceIds: [...provinceResult.newProvinceIds],
      gridCells: plan.operation === "merge" ? [...plan.gridCells] : [...plan.gridCells],
      packCells: plan.operation === "merge" ? [...plan.packCells] : [...plan.packCells],
      labels: true,
      picking: true
    },
    validation
  };
}

function applyCellStateTopology(map, plan) {
  if (plan.operation === "merge") {
    for (const cell of plan.gridCells) {
      if (numberId(map.grid.cells.state[cell]) === plan.victimStateId) map.grid.cells.state[cell] = plan.survivorStateId;
    }
    for (const cell of plan.packCells) {
      if (numberId(map.pack.cells.state[cell]) === plan.victimStateId) map.pack.cells.state[cell] = plan.survivorStateId;
    }
    return;
  }
  for (const cell of plan.gridCells) map.grid.cells.state[cell] = plan.newStateId;
  for (const cell of plan.packCells) map.pack.cells.state[cell] = plan.newStateId;
}

function applyMergedStateRecord(map, plan) {
  const victim = clonePlain(readState(map, plan.victimStateId));
  assignMirroredPoliticalFields(map, "states", plan.victimStateId, {
    removed: true,
    cells: 0,
    area: 0,
    burgs: 0,
    rural: 0,
    urban: 0,
    provinces: [],
    neighbors: [],
    campaigns: closeCampaignsForState(victim.campaigns, plan.victimStateId)
  });
}

function applySplitStateRecord(map, plan) {
  const source = clonePlain(readState(map, plan.sourceStateId));
  const capital = findCity(map, plan.newCapitalCityId);
  const splitState = {
    ...clonePlain(source),
    id: plan.newStateId,
    i: plan.newStateId,
    name: plan.newStateName,
    fullName: buildStateFullName(plan.newStateName, source),
    color: deterministicColor(`${map?.options?.seed}:state:${plan.newStateId}:${capital?.culture || 0}`),
    coa: deterministicStateCoa(map, plan.newStateId, capital),
    capital: capital?.burgId || 0,
    capitalName: capital?.name || "",
    center: capital?.packCell ?? 0,
    gridCenter: capital?.cell ?? 0,
    culture: capital?.culture ?? source.culture,
    religion: capital?.religion ?? source.religion,
    cells: 0,
    area: 0,
    burgs: 0,
    rural: 0,
    urban: 0,
    provinces: [],
    neighbors: [],
    campaigns: [],
    diplomacy: [],
    diplomacySummary: {},
    military: [],
    removed: false
  };
  writeMirroredPoliticalItem(map, "states", plan.newStateId, splitState);
}

function synchronizeCityOwnershipAndCapitals(map, plan) {
  const resultStates = new Set(plan.resultStateIds);
  for (const city of activeCities(map)) {
    const currentState = numberId(city.state);
    if (!plan.selectedStateIds.includes(currentState) && !resultStates.has(currentState)) continue;
    const packCell = cityPackCell(city);
    const nextState = Number.isInteger(packCell) ? numberId(map.pack.cells.state?.[packCell]) : numberId(map.grid.cells.state?.[city.cell]);
    if (!resultStates.has(nextState)) continue;
    replaceCity(map, city, {...city, state: nextState, capital: false, provincial: false});
    const burg = findBurgForCity(map, city);
    if (burg) replaceBurg(map, burg, {...burg, state: nextState, capital: 0});
  }

  if (plan.operation === "merge") {
    const capitalCityId = stateCapitalCityId(map, plan.survivorStateId) ?? plan.capitalCityId;
    setStateCapital(map, plan.survivorStateId, capitalCityId);
  } else {
    setStateCapital(map, plan.newStateId, plan.newCapitalCityId);
    if (plan.sourceCapitalCityId === null || plan.sourceCapitalCityId === undefined) throw new Error("拆分冻结计划缺少来源国家首都");
    setStateCapital(map, plan.sourceStateId, plan.sourceCapitalCityId);
  }
}

function rebuildAffectedProvinces(map, plan) {
  const riverBarrier = plan.operation === "regenerate" ? createRiverPoliticalBarrier(map.pack) : null;
  for (const id of plan.affectedOldProvinceIds) {
    const old = readProvince(map, id);
    if (!old) continue;
    writeMirroredPoliticalItem(map, "provinces", id, {
      ...clonePlain(old),
      removed: true,
      cells: 0,
      area: 0,
      burgs: 0,
      rural: 0,
      urban: 0,
      neighbors: []
    });
  }

  const plans = [];
  let provinceCursor = 0;
  for (const stateId of plan.resultStateIds) {
    const cells = landPackCells(map).filter(cell => numberId(map.pack.cells.state[cell]) === stateId);
    const cities = activeCities(map).filter(city => numberId(city.state) === stateId && cells.includes(cityPackCell(city)));
    if (!cells.length || !cities.length) throw new Error(`国家 #${stateId} 缺少可重新分省的陆地或城市`);
    const count = plan.operation === "regenerate" && plan.newProvinceCounts
      ? numberId(plan.newProvinceCounts[stateId])
      : plan.operation === "merge"
      ? plan.newProvinceIds.length
      : targetProvinceCount(cities.length, map?.options?.provincesRatio);
    const provinceIds = plan.newProvinceIds.slice(provinceCursor, provinceCursor + count);
    provinceCursor += count;
    const preservedProvinceNames = plan.operation === "merge" && stateId === plan.survivorStateId ? plan.preservedProvinceNames || [] : [];
    const fixedAssignments = plan.lockedProvinces?.packOwners || new Map();
    const availableCities = cities.filter(city => !fixedAssignments.has(cityPackCell(city)));
    const centers = preservedProvinceNames.length
      ? chooseMergeProvinceCenters(map, stateId, cells, cities, count, preservedProvinceNames)
      : chooseProvinceCenters(map, stateId, availableCities, count);
    if (centers.length !== count) throw new Error(`国家 #${stateId} 缺少足够的未锁省会候选`);
    const stateFixedAssignments = new Map([...fixedAssignments].filter(([cell]) => numberId(map.pack.cells.state?.[cell]) === stateId));
    const assignment = assignConnectedProvinces(
      map.pack.cells,
      cells,
      centers.map((city, index) => ({cell: cityPackCell(city), provinceId: provinceIds[index]})),
      stateFixedAssignments,
      plan.lockedProvinces?.selectedIds || new Set(),
      riverBarrier
    );
    plans.push({
      stateId,
      cells,
      cities,
      centers,
      provinceIds,
      assignment,
      preservedProvinceNames
    });
  }

  const expectedIds = plans.flatMap(item => item.provinceIds);
  if (!sameNumberArray(expectedIds, plan.newProvinceIds)) throw new Error("冻结计划的新省份编号与实施结果不一致");
  for (const item of plans) {
    for (const [cell, provinceId] of item.assignment) map.pack.cells.province[cell] = provinceId;
  }
  synchronizeGridProvinces(map, new Set(plan.resultStateIds), plan.lockedProvinces?.gridOwners, plan.lockedProvinces?.selectedIds);
  synchronizeCityProvinces(map, new Set(plan.resultStateIds), plan.lockedProvinces?.selectedIds);
  if (plan.operation !== "regenerate") clearRetiredProvinceReferences(map, plan.affectedOldProvinceIds);

  for (const item of plans) {
    for (let index = 0; index < item.provinceIds.length; index++) {
      const provinceId = item.provinceIds[index];
      const centerCity = item.centers[index];
      const centerCell = cityPackCell(centerCity);
      const provinceCells = item.cells.filter(cell => numberId(map.pack.cells.province[cell]) === provinceId);
      const record = buildProvinceRecord(map, item.stateId, provinceId, centerCity, centerCell, provinceCells, item.preservedProvinceNames[index]);
      writeMirroredPoliticalItem(map, "provinces", provinceId, record);
      setCityProvincial(map, centerCity.id, true);
    }
  }
  refreshProvinceNeighbors(map, expectedIds, plan.affectedOldProvinceIds, plan.lockedProvinces?.allIds);
  return {
    plans,
    newProvinceIds: expectedIds,
    riverBoundaries: riverBarrier ? describeRiverPoliticalBoundaries(riverBarrier, map.pack.cells.state, map.pack.cells.province) : null
  };
}

function chooseProvinceCenters(map, stateId, cities, count) {
  const capitalCityId = stateCapitalCityId(map, stateId);
  const ranked = [...cities].sort((a, b) => {
    if (numberId(a.id) === capitalCityId) return -1;
    if (numberId(b.id) === capitalCityId) return 1;
    return Number(b.population || 0) - Number(a.population || 0)
      || Number(packCellSuitability(map, cityPackCell(b))) - Number(packCellSuitability(map, cityPackCell(a)))
      || numberId(a.burgId) - numberId(b.burgId)
      || numberId(a.id) - numberId(b.id);
  });
  return ranked.slice(0, count);
}

function chooseMergeProvinceCenters(map, stateId, stateCells, cities, count, preservedProvinceNames) {
  const allowed = new Set(stateCells);
  const usedCells = new Set();
  const centers = [];
  for (const preserved of preservedProvinceNames) {
    const preferredCell = numberId(preserved.center);
    const centerCell = allowed.has(preferredCell)
      ? preferredCell
      : stateCells.find(cell => numberId(map.pack.cells.province?.[cell]) === numberId(preserved.id));
    if (!Number.isInteger(centerCell) || usedCells.has(centerCell)) continue;
    const city = cities.find(item => numberId(item.burgId) === numberId(preserved.burg))
      || cities.find(item => cityPackCell(item) === centerCell);
    centers.push(city || {
      id: null,
      burgId: numberId(preserved.burg),
      name: preserved.name,
      state: stateId,
      packCell: centerCell,
      cell: numberId(map.pack.cells.g?.[centerCell])
    });
    usedCells.add(centerCell);
  }

  for (const city of centers.length >= count ? [] : chooseProvinceCenters(map, stateId, cities, cities.length)) {
    const cell = cityPackCell(city);
    if (!Number.isInteger(cell) || usedCells.has(cell)) continue;
    centers.push(city);
    usedCells.add(cell);
    if (centers.length >= count) break;
  }
  if (centers.length !== count) throw new Error(`合并后找不到足够的唯一省份中心以保留全部既有省名：${centers.length} / ${count}`);
  return centers;
}

export function assignConnectedProvinces(cells, ownedCells, seeds, fixedAssignments = new Map(), protectedIds = new Set(), riverBarrier = null) {
  const allowed = new Set(ownedCells);
  const assignment = new Map(fixedAssignments);
  const anchors = new Map(fixedAssignments);
  const settled = new Set();
  const costs = new Map();
  const queue = new MinPriorityQueue();
  for (const seed of [...seeds].sort((a, b) => a.provinceId - b.provinceId)) {
    if (!allowed.has(seed.cell)) throw new Error("省会不在所属国家陆地内");
    const previous = assignment.get(seed.cell);
    if (previous === undefined || seed.provinceId < previous) {
      assignment.set(seed.cell, seed.provinceId);
      anchors.set(seed.cell, seed.provinceId);
    }
  }
  for (const [cell, provinceId] of [...assignment].sort((a, b) => a[1] - b[1] || a[0] - b[0])) {
    costs.set(cell, 0);
    queue.push({cell, provinceId, cost: 0}, 0);
  }

  while (queue.length) {
    const {cell, provinceId, cost} = queue.pop();
    if (settled.has(cell) || cost !== costs.get(cell) || assignment.get(cell) !== provinceId) continue;
    settled.add(cell);
    if (protectedIds.has(provinceId)) continue;
    for (const neighbor of cells.c?.[cell] || []) {
      if (!allowed.has(neighbor) || settled.has(neighbor)) continue;
      const anchorOwner = anchors.get(neighbor);
      if (anchorOwner !== undefined && anchorOwner !== provinceId) continue;
      const nextCost = cost + 1 + riverPoliticalTransition(riverBarrier, cell, neighbor, {level: "province"}).cost;
      const previousCost = costs.get(neighbor) ?? Infinity;
      const previousOwner = assignment.get(neighbor) ?? Infinity;
      if (nextCost > previousCost || nextCost === previousCost && provinceId >= previousOwner) continue;
      assignment.set(neighbor, provinceId);
      costs.set(neighbor, nextCost);
      queue.push({cell: neighbor, provinceId, cost: nextCost}, nextCost);
    }
  }
  if (assignment.size !== allowed.size) throw new Error("局部重新分省无法覆盖全部国家陆地");
  return assignment;
}

function synchronizeGridProvinces(map, stateIds, fixedOwners = new Map(), protectedProvinceIds = new Set()) {
  const countsByGrid = new Map();
  for (const packCell of landPackCells(map)) {
    const stateId = numberId(map.pack.cells.state[packCell]);
    if (!stateIds.has(stateId)) continue;
    const gridCell = numberId(map.pack.cells.g?.[packCell]);
    const provinceId = numberId(map.pack.cells.province?.[packCell]);
    if (!Number.isInteger(gridCell) || !provinceId) continue;
    const counts = countsByGrid.get(gridCell) || new Map();
    counts.set(provinceId, (counts.get(provinceId) || 0) + 1);
    countsByGrid.set(gridCell, counts);
  }
  for (const gridCell of landGridCells(map)) {
    if (!stateIds.has(numberId(map.grid.cells.state[gridCell]))) continue;
    const counts = countsByGrid.get(gridCell);
    const provinceId = counts
      ? [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0]).find(([id]) => !protectedProvinceIds.has(id))?.[0] || 0
      : 0;
    map.grid.cells.province[gridCell] = fixedOwners?.has(gridCell) ? fixedOwners.get(gridCell) : provinceId;
  }
}

function synchronizeCityProvinces(map, stateIds, protectedProvinceIds = new Set()) {
  for (const city of activeCities(map)) {
    if (!stateIds.has(numberId(city.state))) continue;
    const provinceId = numberId(map.pack.cells.province?.[cityPackCell(city)] ?? map.grid.cells.province?.[city.cell]);
    if (protectedProvinceIds.has(numberId(city.province)) || protectedProvinceIds.has(provinceId)) continue;
    replaceCity(map, city, {...city, province: provinceId, provincial: false});
    const burg = findBurgForCity(map, city);
    if (burg) replaceBurg(map, burg, {...burg, province: provinceId, provincial: typeof burg.provincial === "number" ? 0 : false});
  }
}

function buildProvinceRecord(map, stateId, provinceId, centerCity, centerCell, cells, preservedName = null) {
  const state = readState(map, stateId);
  const name = String(preservedName?.name || centerCity?.name || `新省${provinceId}`);
  const formName = String(preservedName?.formName || provinceFormForState(state, map?.society?.cultures || map?.pack?.cultures) || "州");
  const fullName = String(preservedName?.fullName || `${name}${formName}`);
  const area = roundValue(cells.reduce((sum, cell) => sum + Number(map.pack.cells.area?.[cell] || 0), 0), 2);
  const provinceCities = activeCities(map).filter(city => cells.includes(cityPackCell(city)));
  const urban = roundValue(provinceCities.reduce((sum, city) => sum + Number(city.population || 0), 0), 2);
  const rural = roundValue(cells.reduce((sum, cell) => sum + Number(map.pack.cells.pop?.[cell] || 0), 0), 2);
  return {
    id: provinceId,
    i: provinceId,
    state: stateId,
    center: centerCell,
    gridCenter: numberId(map.pack.cells.g?.[centerCell] ?? centerCity?.cell),
    burg: numberId(centerCity?.burgId),
    name,
    formName,
    fullName,
    color: deterministicColor(`${map?.options?.seed}:province:${provinceId}:${stateId}`),
    cells: cells.length,
    area,
    pole: clonePoint(map.pack.cells.p?.[centerCell]),
    neighbors: [],
    burgs: provinceCities.length,
    rural,
    urban,
    religion: numberId(map.pack.cells.religion?.[centerCell] ?? state?.religion)
  };
}

function provinceNameSnapshot(province) {
  return {
    id: numberId(province?.i ?? province?.id),
    center: numberId(province?.center),
    burg: numberId(province?.burg),
    name: String(province?.name || ""),
    formName: String(province?.formName || ""),
    fullName: String(province?.fullName || province?.name || "")
  };
}

function refreshProvinceNeighbors(map, newProvinceIds, oldProvinceIds = [], protectedIds = new Set()) {
  const newSet = new Set(newProvinceIds);
  const oldSet = new Set(oldProvinceIds);
  const neighborSets = new Map(newProvinceIds.map(id => [id, new Set()]));
  const externalUpdates = new Map();
  for (const cell of landPackCells(map)) {
    const provinceId = numberId(map.pack.cells.province?.[cell]);
    if (!newSet.has(provinceId)) continue;
    for (const neighbor of map.pack.cells.c?.[cell] || []) {
      if (map.pack.cells.h?.[neighbor] < 20) continue;
      const otherId = numberId(map.pack.cells.province?.[neighbor]);
      if (!otherId || otherId === provinceId) continue;
      neighborSets.get(provinceId)?.add(otherId);
      if (!newSet.has(otherId) && !protectedIds.has(otherId)) {
        const set = externalUpdates.get(otherId) || new Set((readProvince(map, otherId)?.neighbors || []).filter(id => !newSet.has(numberId(id)) && !oldSet.has(numberId(id))));
        set.add(provinceId);
        externalUpdates.set(otherId, set);
      }
    }
  }
  for (const id of newProvinceIds) {
    if (protectedIds.has(id)) continue;
    const province = clonePlain(readProvince(map, id));
    province.neighbors = [...neighborSets.get(id)].sort(ascending);
    writeMirroredPoliticalItem(map, "provinces", id, province);
  }
  for (const [id, neighbors] of externalUpdates) {
    if (protectedIds.has(id)) continue;
    const province = readProvince(map, id);
    if (!province || province.removed) continue;
    writeMirroredPoliticalItem(map, "provinces", id, {...clonePlain(province), neighbors: [...neighbors].sort(ascending)});
  }
}

function refreshPoliticalTopology(map, plan) {
  const activeStateIds = new Set(activeStates(map).map(state => stateId(state)));
  const affected = new Set([...plan.resultStateIds, ...(plan.boundaryStateIds || [])]);
  const stateNeighbors = new Map([...affected].map(id => [id, new Set()]));
  const ownership = new Map(plan.resultStateIds.map(id => [id, []]));
  let stateCells = 0, provinceCells = 0;
  for (const cell of map.pack.cells.i) {
    if (!(map.pack.cells.h?.[cell] >= 20)) continue;
    const current = numberId(map.pack.cells.state[cell]);
    if (current > 0) stateCells++;
    if (numberId(map.pack.cells.province?.[cell]) > 0) provinceCells++;
    if (!affected.has(current) || !activeStateIds.has(current)) continue;
    ownership.get(current)?.push(cell);
    for (const neighbor of map.pack.cells.c?.[cell] || []) {
      if (map.pack.cells.h?.[neighbor] < 20) continue;
      const other = numberId(map.pack.cells.state[neighbor]);
      if (activeStateIds.has(other) && other !== current) stateNeighbors.get(current).add(other);
    }
  }

  for (const stateIdValue of plan.resultStateIds) {
    const state = readState(map, stateIdValue);
    const ownedCells = ownership.get(stateIdValue);
    const cities = activeCities(map).filter(city => numberId(city.state) === stateIdValue);
    const provinces = activeProvinces(map).filter(province => numberId(province.state) === stateIdValue).map(provinceId).sort(ascending);
    assignMirroredPoliticalFields(map, "states", stateIdValue, {
      cells: ownedCells.length,
      area: roundValue(ownedCells.reduce((sum, cell) => sum + Number(map.pack.cells.area?.[cell] || 0), 0), 2),
      burgs: cities.length,
      rural: roundValue(ownedCells.reduce((sum, cell) => sum + Number(map.pack.cells.pop?.[cell] || 0), 0), 2),
      urban: roundValue(cities.reduce((sum, city) => sum + Number(city.population || 0), 0), 2),
      provinces,
      neighbors: [...stateNeighbors.get(stateIdValue)].sort(ascending),
      pole: clonePoint(map.pack.cells.p?.[state.center] || map.grid.cells.p?.[state.gridCenter])
    });
  }
  for (const stateIdValue of plan.boundaryStateIds || []) {
    if (!activeStateIds.has(stateIdValue) || plan.resultStateIds.includes(stateIdValue)) continue;
    assignMirroredPoliticalFields(map, "states", stateIdValue, {
      neighbors: [...(stateNeighbors.get(stateIdValue) || [])].sort(ascending)
    });
  }
  refreshPoliticsMetadata(map, stateCells, provinceCells);
  refreshSettlementMetadata(map);
}

function synchronizeDiplomacy(map, plan) {
  const states = readStateArray(map);
  const size = Math.max(states.length, ...(plan.resultStateIds || []).map(id => id + 1));
  const activeIds = new Set(activeStates(map).map(stateId));
  const chronicleEntry = plan.operation === "merge"
    ? ["国家合并", `国家 #${plan.victimStateId} 并入国家 #${plan.survivorStateId}；涉及前国家的活动战争已终止。`]
    : ["国家拆分", `国家 #${plan.newStateId} 从国家 #${plan.sourceStateId} 拆出，初始外交关系为中立。`];

  for (const state of states) {
    if (!state || state.removed || !stateId(state)) continue;
    const id = stateId(state);
    const diplomacy = normalizeDiplomacyArray(state.diplomacy, size, id);
    let campaigns = clonePlain(state.campaigns || []);
    if (plan.operation === "merge") {
      if (id === plan.victimStateId) continue;
      diplomacy[plan.victimStateId] = "x";
      if (id === plan.survivorStateId) diplomacy[plan.victimStateId] = "x";
      else {
        const survivor = readState(map, plan.survivorStateId);
        diplomacy[plan.survivorStateId] = inverseDiplomacy(survivor?.diplomacy?.[id] || "Neutral");
      }
      campaigns = closeCampaignsForState(campaigns, plan.victimStateId);
    } else {
      diplomacy[plan.newStateId] = id === plan.newStateId ? "x" : "Neutral";
      if (id === plan.newStateId) {
        for (const otherId of activeIds) diplomacy[otherId] = otherId === id ? "x" : "Neutral";
        campaigns = [];
      }
    }
    const summaryState = {i: id, diplomacy};
    assignMirroredPoliticalFields(map, "states", id, {
      diplomacy,
      campaigns,
      diplomacySummary: summarizeStateDiplomacy(summaryState, activeIds)
    });
  }

  const diplomacy = clonePlain(map?.diplomacy || map?.pack?.diplomacy || {relations: {}, chronicle: [], metadata: {}});
  diplomacy.chronicle = [...(diplomacy.chronicle || []), chronicleEntry];
  diplomacy.metadata = summarizeDiplomacyMetadata(map, diplomacy);
  writeMirroredRoot(map, "diplomacy", diplomacy);
  const zero = readState(map, 0);
  if (zero) assignMirroredPoliticalFields(map, "states", 0, {diplomacy: diplomacy.chronicle});
}

function synchronizeMilitary(map, plan) {
  const affectedStateIds = new Set(plan.operation === "merge"
    ? [plan.survivorStateId, plan.victimStateId]
    : [plan.sourceStateId, plan.newStateId]);
  const sourceRegiments = [];
  for (const stateIdValue of affectedStateIds) {
    const state = readState(map, stateIdValue);
    for (const regiment of state?.military || []) {
      sourceRegiments.push({oldStateId: numberId(regiment.state ?? stateIdValue), oldRegimentId: numberId(regiment.i), regiment: clonePlain(regiment)});
    }
  }

  const grouped = new Map(plan.resultStateIds.map(id => [id, []]));
  const frozenAssignments = new Map((plan.militaryAssignments || []).map(item => [`${item.oldStateId}:${item.oldRegimentId}`, item.ownerStateId]));
  for (const item of sourceRegiments) {
    const key = `${item.oldStateId}:${item.oldRegimentId}`;
    const owner = plan.operation === "merge" ? plan.survivorStateId : frozenAssignments.get(key);
    if (!plan.resultStateIds.includes(owner)) throw new Error(`冻结计划缺少军团 ${key} 的拆分后归属`);
    grouped.get(owner)?.push(item);
  }

  const regimentMapping = new Map();
  const prepared = new Map();
  for (const stateIdValue of plan.resultStateIds) {
    const items = (grouped.get(stateIdValue) || []).sort((a, b) => a.oldStateId - b.oldStateId || a.oldRegimentId - b.oldRegimentId);
    prepared.set(stateIdValue, items);
    items.forEach((item, index) => {
      const nextId = `${stateIdValue}:${index}`;
      regimentMapping.set(`${item.oldStateId}:${item.oldRegimentId}`, {stateId: stateIdValue, regimentId: index, id: nextId});
    });
  }
  const stateMapping = plan.operation === "merge" ? new Map([[plan.victimStateId, plan.survivorStateId]]) : new Map();
  for (const stateIdValue of plan.resultStateIds) {
    const state = readState(map, stateIdValue);
    const military = (prepared.get(stateIdValue) || []).map((item, index) => {
      const remapped = remapMilitaryReferences(item.regiment, regimentMapping, stateMapping);
      return remapMilitaryRegiment(remapped, stateIdValue, index);
    });
    assignMirroredPoliticalFields(map, "states", stateIdValue, {
      military,
      ...(state?.militaryPolicy ? {militaryPolicy: {...clonePlain(state.militaryPolicy), state: stateIdValue, generatedTroops: sumRegimentTroops(military)}} : {}),
      ...(state?.militaryDiagnostics ? {militaryDiagnostics: {...clonePlain(state.militaryDiagnostics), state: stateIdValue, regiments: military.length, generatedTroops: sumRegimentTroops(military)}} : {})
    });
  }
  if (plan.operation === "merge") {
    assignMirroredPoliticalFields(map, "states", plan.victimStateId, {military: []});
  }

  const military = clonePlain(map?.military || map?.pack?.military || {campaigns: [], fronts: [], events: [], metadata: {}});
  if (plan.operation === "merge") {
    // 国家战史保留结束记录。先移除活动战役和战线，再改写军团引用，避免把旧敌人映射成自己。
    for (const key of ["campaigns", "fronts"]) {
      military[key] = (military[key] || []).filter(item => !campaignInvolvesState(item, plan.victimStateId));
    }
  }
  const remapped = remapMilitaryReferences(military, regimentMapping, stateMapping);
  remapped.metadata = refreshMilitaryMetadata(map, remapped);
  writeMirroredRoot(map, "military", remapped);
  return {
    changedRegimentIds: new Set([...regimentMapping.entries()]
      .filter(([oldId, mapping]) => oldId !== mapping.id)
      .map(([oldId]) => oldId)),
    transferredRegimentIds: new Set([...regimentMapping.entries()]
      .filter(([oldId, mapping]) => numberId(oldId.split(":")[0]) !== mapping.stateId)
      .map(([, mapping]) => mapping.id))
  };
}

function remapMilitaryRegiment(regiment, stateIdValue, regimentId) {
  const next = {...regiment, state: stateIdValue, i: regimentId, id: `${stateIdValue}:${regimentId}`};
  if (next.order?.targetCell !== undefined) next.order = clonePlain(next.order);
  return next;
}

function remapMilitaryReferences(value, regimentMapping, stateMapping) {
  if (Array.isArray(value)) return value.map(item => remapMilitaryReferences(item, regimentMapping, stateMapping));
  if (!value || typeof value !== "object") {
    if (typeof value === "string" && regimentMapping.has(value)) return regimentMapping.get(value).id;
    return value;
  }
  const next = {};
  for (const [key, item] of Object.entries(value)) next[key] = remapMilitaryReferences(item, regimentMapping, stateMapping);
  remapMilitaryReferencePair(next, value, regimentMapping, "stateId", "regimentId", ["id", "regimentObjectId", "targetId"]);
  remapMilitaryReferencePair(next, value, regimentMapping, "state", "i", ["id"]);
  remapMilitaryReferencePair(next, value, regimentMapping, "opponentStateId", "opponentRegimentId", ["opponentRegimentObjectId"]);
  remapMilitaryReferencePair(next, value, regimentMapping, "attackerStateId", "attackerRegimentId", ["attackerRegimentObjectId"]);
  remapMilitaryReferencePair(next, value, regimentMapping, "defenderStateId", "defenderRegimentId", ["defenderRegimentObjectId"]);
  for (const key of ["attackerStateId", "defenderStateId", "attacker", "defender", "fromState", "toState", "stateId"]) {
    const old = optionalInteger(value[key]);
    if (old !== null && stateMapping.has(old)) next[key] = stateMapping.get(old);
  }
  if (isBattleEvent(value)) {
    for (const key of ["id", "chainKey"]) {
      if (typeof value[key] === "string") next[key] = remapRegimentTokens(value[key], regimentMapping);
    }
    const owner = militaryReferenceMapping(value, regimentMapping, "stateId", "regimentId", "regimentObjectId");
    if (owner && value.chainSide === "attacker") next.attackerStateId = owner.stateId;
    if (owner && value.chainSide === "defender") next.defenderStateId = owner.stateId;
    const opponent = militaryReferenceMapping(value, regimentMapping, "opponentStateId", "opponentRegimentId", "opponentRegimentObjectId");
    if (opponent) next.opponentStateId = opponent.stateId;
  }
  return next;
}

function isBattleEvent(value) {
  return value?.kind === "battle"
    || (Number.isInteger(Number(value?.sequence)) && typeof value?.chainKey === "string" && typeof value?.regimentObjectId === "string");
}

function remapRegimentTokens(value, regimentMapping) {
  return value.replace(/\d+:\d+/gu, oldId => regimentMapping.get(oldId)?.id || oldId);
}

function militaryReferenceMapping(source, mappingByOldId, stateKey, regimentKey, objectIdKey) {
  const stateIdValue = optionalInteger(source[stateKey]);
  const regimentId = optionalInteger(source[regimentKey]);
  if (stateIdValue !== null && regimentId !== null) {
    const mapping = mappingByOldId.get(`${stateIdValue}:${regimentId}`);
    if (mapping) return mapping;
  }
  return typeof source[objectIdKey] === "string" ? mappingByOldId.get(source[objectIdKey]) || null : null;
}

function remapMilitaryReferencePair(next, source, mappingByOldId, stateKey, regimentKey, objectIdKeys) {
  const stateIdValue = optionalInteger(source[stateKey]);
  const regimentId = optionalInteger(source[regimentKey]);
  if (stateIdValue === null || regimentId === null) return;
  const mapping = mappingByOldId.get(`${stateIdValue}:${regimentId}`);
  if (!mapping) return;
  next[stateKey] = mapping.stateId;
  next[regimentKey] = mapping.regimentId;
  for (const key of objectIdKeys) {
    if (typeof source[key] === "string" && /^\d+:\d+$/u.test(source[key])) next[key] = mapping.id;
  }
}

function synchronizeMarkets(map) {
  const packMarkets = map?.pack?.markets;
  const economyMarkets = map?.economy?.markets;
  const length = Math.max(packMarkets?.length || 0, economyMarkets?.length || 0);
  for (let index = 0; index < length; index++) {
    const market = packMarkets?.[index] || economyMarkets?.[index];
    if (!market) continue;
    const burg = map.pack?.burgs?.[market.centerBurgId];
    const state = numberId(burg?.state);
    if (packMarkets?.[index] && numberId(packMarkets[index].state) !== state) packMarkets[index] = {...clonePlain(packMarkets[index]), state};
    if (economyMarkets?.[index] && economyMarkets !== packMarkets && numberId(economyMarkets[index].state) !== state) {
      economyMarkets[index] = {...clonePlain(economyMarkets[index]), state};
    }
  }
}

function synchronizeRoutes(map) {
  const routes = map?.settlements?.routes;
  if (!Array.isArray(routes)) return;
  const cities = new Map(activeCities(map).map(city => [numberId(city.id), city]));
  for (let index = 0; index < routes.length; index++) {
    const route = routes[index];
    if (!route) continue;
    const fromCity = cities.get(optionalInteger(route.from));
    const anchorCell = fromCity ? cityPackCell(fromCity) : (route.packCells || []).find(cell => map.pack.cells.h?.[cell] >= 20);
    const state = fromCity ? numberId(fromCity.state) : numberId(map.pack.cells.state?.[anchorCell]);
    const province = fromCity ? numberId(fromCity.province) : numberId(map.pack.cells.province?.[anchorCell]);
    if (numberId(route.state) !== state || numberId(route.province) !== province) routes[index] = {...clonePlain(route), state, province};
    const id = numberId(route.id);
    if (!Number.isInteger(id) || !map?.pack) continue;
    if (!Array.isArray(map.pack.routes)) map.pack.routes = [];
    const packRoute = map.pack.routes[id];
    if (packRoute) {
      if (packRoute.state !== state || packRoute.province !== province) map.pack.routes[id] = {...packRoute, state, province};
    } else {
      map.pack.routes[id] = {
        i: id,
        group: route.type === "road" ? "roads" : route.type === "trail" ? "trails" : "searoutes",
        feature: route.feature,
        state,
        province,
        resourceCells: route.resourceCells || 0,
        markerResourceCells: route.markerResourceCells || 0,
        points: (route.points || []).map((point, pointIndex) => [point[0], point[1], route.packCells?.[pointIndex]])
      };
    }
  }
}

function synchronizeTopologyMetadata(map, plan) {
  const governments = summarizeStateGovernments(activeStates(map));
  map.politics.metadata.stateGovernments = governments;
  map.pack.politicsMetadata.stateGovernments = {...governments};
  if (!map.metadata || typeof map.metadata !== "object") map.metadata = {};
  const stale = map.metadata.derivedStale && typeof map.metadata.derivedStale === "object" ? map.metadata.derivedStale : {};
  map.metadata.derivedStale = {
    ...stale,
    systems: [...new Set([...(stale.systems || []), ...STALE_SYSTEMS])],
    reason: "state-topology",
    updatedAt: plan.transactionTimestamp
  };
}

function validateTopologyResult(map, plan, provinceResult, militaryResult) {
  const errors = [];
  // 同一次终检只读一遍陆地归属，仍逐一验证国家和新省份的连通性及省会。
  const land = landPackCells(map);
  const stateCells = new Map(plan.resultStateIds.map(id => [id, []]));
  const provinceCells = new Map(provinceResult.newProvinceIds.map(id => [id, []]));
  for (const cell of land) {
    const state = numberId(map.pack.cells.state[cell]);
    const province = numberId(map.pack.cells.province?.[cell]);
    stateCells.get(state)?.push(cell);
    provinceCells.get(province)?.push(cell);
    if (stateCells.has(state) && !province) errors.push(`pack cell #${cell} 未分省`);
  }
  if (plan.operation === "merge") {
    if (land.some(cell => numberId(map.pack.cells.state[cell]) === plan.victimStateId)) errors.push("pack cells 残留被合并国家");
    if (landGridCells(map).some(cell => numberId(map.grid.cells.state[cell]) === plan.victimStateId)) errors.push("grid cells 残留被合并国家");
    if (!readState(map, plan.victimStateId)?.removed) errors.push("被合并国家未墓碑化");
  }
  for (const stateIdValue of plan.resultStateIds) {
    const cells = stateCells.get(stateIdValue);
    if (!isConnectedCellSet(map.pack.cells, cells)) errors.push(`国家 #${stateIdValue} 陆地不连通`);
    const state = readState(map, stateIdValue);
    const capital = findCityByBurgId(map, state?.capital);
    if (!capital || numberId(capital.state) !== stateIdValue || !capital.capital) errors.push(`国家 #${stateIdValue} 首都不同步`);
  }
  for (const provinceIdValue of provinceResult.newProvinceIds) {
    if (provinceIdValue > MAX_PROVINCE_ID) errors.push(`省份 #${provinceIdValue} 超过 Uint16 上限`);
    const province = readProvince(map, provinceIdValue);
    const cells = provinceCells.get(provinceIdValue);
    if (!province || province.removed || !cells.length) errors.push(`省份 #${provinceIdValue} 缺少有效档案或领土`);
    else {
      if (!isConnectedCellSet(map.pack.cells, cells)) errors.push(`省份 #${provinceIdValue} 不连通`);
      if (!cells.includes(numberId(province.center))) errors.push(`省份 #${provinceIdValue} 不包含省会`);
    }
  }
  for (const city of activeCities(map)) {
    if (!stateCells.has(numberId(city.state))) continue;
    const cell = cityPackCell(city);
    if (numberId(city.province) !== numberId(map.pack.cells.province?.[cell])) errors.push(`城市 #${city.id} 省份不同步`);
  }
  validateMirrorItems(map, "states", [...new Set([...(plan.selectedStateIds || []), ...(plan.resultStateIds || [])])], errors);
  validateMirrorItems(map, "provinces", [...plan.affectedOldProvinceIds, ...provinceResult.newProvinceIds], errors);
  for (const stateIdValue of plan.resultStateIds) {
    const regiments = readState(map, stateIdValue)?.military || [];
    for (let index = 0; index < regiments.length; index++) {
      if (regiments[index]?.i !== index || regiments[index]?.id !== `${stateIdValue}:${index}` || regiments[index]?.state !== stateIdValue) {
        errors.push(`国家 #${stateIdValue} 军团编号链不一致`);
        break;
      }
    }
  }
  const validRegimentIds = new Set(activeStates(map).flatMap(state => (state.military || []).map(regiment => regiment.id || `${stateId(state)}:${regiment.i}`)));
  const danglingMilitary = [];
  for (const stateIdValue of plan.resultStateIds) collectDanglingMilitaryReferences(readState(map, stateIdValue)?.military || [], validRegimentIds, danglingMilitary, `state:${stateIdValue}:military`);
  collectDanglingMilitaryReferences(map?.military || map?.pack?.military, validRegimentIds, danglingMilitary, "military");
  if (danglingMilitary.length) errors.push(`军团引用悬空：${danglingMilitary.slice(0, 3).join("、")}`);
  const activeStateIds = new Set(activeStates(map).map(state => stateId(state)));
  const militaryEventErrors = [];
  for (const stateIdValue of plan.resultStateIds) {
    const regiments = readState(map, stateIdValue)?.military || [];
    for (const regiment of regiments) {
      collectMilitaryEventIntegrity(regiment?.events, activeStateIds, militaryResult, militaryEventErrors, `state:${stateIdValue}:military:${regiment.i}:events`);
    }
  }
  collectMilitaryEventIntegrity((map?.military || map?.pack?.military)?.events, activeStateIds, militaryResult, militaryEventErrors, "military.events");
  if (militaryEventErrors.length) errors.push(`军团活动链无效：${militaryEventErrors.slice(0, 3).join("、")}`);
  return {valid: errors.length === 0, errors};
}

function collectMilitaryEventIntegrity(events, activeStateIds, militaryResult, errors, path) {
  if (!Array.isArray(events)) return;
  events.forEach((event, index) => {
    if (!event || typeof event !== "object") return;
    const eventPath = `${path}[${index}]`;
    for (const key of ["stateId", "opponentStateId", "attackerStateId", "defenderStateId"]) {
      const stateIdValue = optionalInteger(event[key]);
      if (stateIdValue !== null && stateIdValue > 0 && !activeStateIds.has(stateIdValue)) errors.push(`${eventPath}.${key}=${stateIdValue}`);
    }
    for (const key of ["id", "chainKey"]) {
      if (typeof event[key] !== "string") continue;
      const staleId = event[key].match(/\d+:\d+/gu)?.find(id => militaryResult?.changedRegimentIds?.has(id));
      if (staleId) errors.push(`${eventPath}.${key}=${staleId}`);
    }
    const regimentObjectId = typeof event.regimentObjectId === "string"
      ? event.regimentObjectId
      : optionalInteger(event.stateId) !== null && optionalInteger(event.regimentId) !== null
        ? `${optionalInteger(event.stateId)}:${optionalInteger(event.regimentId)}`
        : null;
    if (!militaryResult?.transferredRegimentIds?.has(regimentObjectId)) return;
    if (event.chainSide === "attacker" && optionalInteger(event.attackerStateId) !== optionalInteger(event.stateId)) {
      errors.push(`${eventPath}.attackerStateId!=stateId`);
    }
    if (event.chainSide === "defender" && optionalInteger(event.defenderStateId) !== optionalInteger(event.stateId)) {
      errors.push(`${eventPath}.defenderStateId!=stateId`);
    }
  });
}

function collectDanglingMilitaryReferences(value, validIds, errors, path) {
  if (Array.isArray(value)) {
    value.forEach((item, index) => collectDanglingMilitaryReferences(item, validIds, errors, `${path}[${index}]`));
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [stateKey, regimentKey] of [
    ["stateId", "regimentId"],
    ["state", "i"],
    ["opponentStateId", "opponentRegimentId"],
    ["attackerStateId", "attackerRegimentId"],
    ["defenderStateId", "defenderRegimentId"]
  ]) {
    const stateIdValue = optionalInteger(value[stateKey]);
    const regimentId = optionalInteger(value[regimentKey]);
    if (stateIdValue === null || regimentId === null) continue;
    const id = `${stateIdValue}:${regimentId}`;
    if (!validIds.has(id)) errors.push(`${path}.${stateKey}/${regimentKey}=${id}`);
  }
  for (const key of ["regimentObjectId", "targetId", "opponentRegimentObjectId", "attackerRegimentObjectId", "defenderRegimentObjectId"]) {
    const id = value[key];
    if (typeof id === "string" && /^\d+:\d+$/u.test(id) && !validIds.has(id)) errors.push(`${path}.${key}=${id}`);
  }
  for (const [key, item] of Object.entries(value)) collectDanglingMilitaryReferences(item, validIds, errors, `${path}.${key}`);
}

// 旧图可以没有外交、军事或汇总字段。撤销时要区分字段缺失与显式空值。
function captureTopologyField(owner, key, copy = false) {
  if (!owner || !Object.hasOwn(owner, key)) return null;
  return {value: copy ? clonePlain(owner[key]) : owner[key], copy};
}

function restoreTopologyField(owner, key, field) {
  if (!owner) return;
  if (!field) delete owner[key];
  else owner[key] = field.copy ? clonePlain(field.value) : field.value;
}

function captureTopologySnapshot(map, includeStateDependencies = false) {
  return {
    gridState: cloneTypedArray(map?.grid?.cells?.state),
    gridProvince: cloneTypedArray(map?.grid?.cells?.province),
    gridProvinceRef: map?.grid?.cells?.province,
    packState: cloneTypedArray(map?.pack?.cells?.state),
    packProvince: cloneTypedArray(map?.pack?.cells?.province),
    packProvinceRef: map?.pack?.cells?.province,
    politicsStates: snapshotArray(map?.politics?.states),
    packStates: map?.pack?.states === map?.politics?.states ? null : snapshotArray(map?.pack?.states),
    politicsStateValues: snapshotObjectValues(map?.politics?.states),
    packStateValues: map?.pack?.states === map?.politics?.states ? null : snapshotObjectValues(map?.pack?.states),
    politicsProvinces: snapshotArray(map?.politics?.provinces),
    packProvinces: map?.pack?.provinces === map?.politics?.provinces ? null : snapshotArray(map?.pack?.provinces),
    cities: snapshotArray(map?.settlements?.cities),
    burgs: snapshotArray(map?.pack?.burgs),
    routes: snapshotArray(map?.settlements?.routes),
    packRoutes: snapshotArray(map?.pack?.routes),
    packRoutesPresent: Array.isArray(map?.pack?.routes),
    packMarkets: snapshotArray(map?.pack?.markets),
    economyMarkets: map?.economy?.markets === map?.pack?.markets ? null : snapshotArray(map?.economy?.markets),
    diplomacy: captureTopologyField(map, "diplomacy"),
    packDiplomacy: captureTopologyField(map?.pack, "diplomacy"),
    military: captureTopologyField(map, "military"),
    packMilitary: captureTopologyField(map?.pack, "military"),
    ...(includeStateDependencies && {
      summary: captureTopologyField(map, "summary"),
      zones: captureTopologyField(map, "zones"),
      packZones: captureTopologyField(map?.pack, "zones"),
      locks: captureTopologyField(map, "regenerationLocks")
    }),
    derivedStale: captureTopologyField(map?.metadata, "derivedStale", true),
    politicsMetadata: captureTopologyField(map?.politics, "metadata", true),
    packPoliticsMetadata: captureTopologyField(map?.pack, "politicsMetadata", true),
    settlementMetadata: captureTopologyField(map?.settlements, "metadata", true)
  };
}

function restoreTopologySnapshot(map, snapshot) {
  if (!map || !snapshot) return;
  restoreTypedArray(map?.grid?.cells?.state, snapshot.gridState);
  if (map?.grid?.cells) map.grid.cells.province = snapshot.gridProvinceRef;
  restoreTypedArray(snapshot.gridProvinceRef, snapshot.gridProvince);
  restoreTypedArray(map?.pack?.cells?.state, snapshot.packState);
  if (map?.pack?.cells) map.pack.cells.province = snapshot.packProvinceRef;
  restoreTypedArray(snapshot.packProvinceRef, snapshot.packProvince);
  restoreArray(map?.politics?.states, snapshot.politicsStates);
  if (snapshot.packStates) restoreArray(map?.pack?.states, snapshot.packStates);
  restoreObjectValues(snapshot.politicsStateValues);
  restoreObjectValues(snapshot.packStateValues);
  restoreArray(map?.politics?.provinces, snapshot.politicsProvinces);
  if (snapshot.packProvinces) restoreArray(map?.pack?.provinces, snapshot.packProvinces);
  restoreArray(map?.settlements?.cities, snapshot.cities);
  restoreArray(map?.pack?.burgs, snapshot.burgs);
  restoreArray(map?.settlements?.routes, snapshot.routes);
  if (snapshot.packRoutesPresent) restoreArray(map?.pack?.routes, snapshot.packRoutes);
  else if (map?.pack) delete map.pack.routes;
  restoreArray(map?.pack?.markets, snapshot.packMarkets);
  if (snapshot.economyMarkets) restoreArray(map?.economy?.markets, snapshot.economyMarkets);
  restoreTopologyField(map, "diplomacy", snapshot.diplomacy);
  restoreTopologyField(map.pack, "diplomacy", snapshot.packDiplomacy);
  restoreTopologyField(map, "military", snapshot.military);
  restoreTopologyField(map.pack, "military", snapshot.packMilitary);
  if ("summary" in snapshot) {
    restoreTopologyField(map, "summary", snapshot.summary);
    restoreTopologyField(map, "zones", snapshot.zones);
    restoreTopologyField(map.pack, "zones", snapshot.packZones);
    restoreTopologyField(map, "regenerationLocks", snapshot.locks);
  }
  restoreTopologyField(map.metadata, "derivedStale", snapshot.derivedStale);
  restoreTopologyField(map.politics, "metadata", snapshot.politicsMetadata);
  restoreTopologyField(map.pack, "politicsMetadata", snapshot.packPoliticsMetadata);
  restoreTopologyField(map.settlements, "metadata", snapshot.settlementMetadata);
}

function setStateCapital(map, stateIdValue, cityId) {
  const city = findCity(map, cityId);
  if (!city || numberId(city.state) !== stateIdValue) throw new Error(`国家 #${stateIdValue} 的首都城市无效`);
  const burg = findBurgForCity(map, city);
  if (!burg) throw new Error(`首都城市 #${cityId} 缺少 burg 镜像`);
  for (const other of activeCities(map)) {
    if (numberId(other.state) !== stateIdValue || numberId(other.id) === numberId(city.id) || !other.capital) continue;
    replaceCity(map, other, {...other, capital: false});
    const otherBurg = findBurgForCity(map, other);
    if (otherBurg) replaceBurg(map, otherBurg, {...otherBurg, capital: 0});
  }
  replaceCity(map, city, {...city, capital: true});
  replaceBurg(map, burg, {...burg, capital: 1});
  const state = readState(map, stateIdValue);
  assignMirroredPoliticalFields(map, "states", stateIdValue, {
    capital: numberId(city.burgId),
    capitalName: city.name || burg.name || "",
    center: cityPackCell(city),
    gridCenter: numberId(city.cell ?? map.pack.cells.g?.[cityPackCell(city)]),
    religion: numberId(map.pack.cells.religion?.[cityPackCell(city)] ?? city.religion ?? state?.religion)
  });
}

function setCityProvincial(map, cityId, value) {
  const city = findCity(map, cityId);
  if (!city) return;
  replaceCity(map, city, {...city, provincial: Boolean(value)});
  const burg = findBurgForCity(map, city);
  if (burg) replaceBurg(map, burg, {...burg, provincial: typeof burg.provincial === "number" ? Number(Boolean(value)) : Boolean(value)});
}

function rankCapitalCandidates(map, cities) {
  return cities.map(city => ({
    cityId: numberId(city.id),
    burgId: numberId(city.burgId),
    provincial: Boolean(city.provincial),
    population: Number(city.population || 0),
    suitability: Number(packCellSuitability(map, cityPackCell(city))),
    port: Boolean(city.port)
  })).sort(compareCapitalEvidence).map((item, index) => ({...item, rank: index + 1}));
}

function compareCapitalEvidence(a, b) {
  return Number(b.provincial) - Number(a.provincial)
    || b.population - a.population
    || b.suitability - a.suitability
    || Number(b.port) - Number(a.port)
    || a.burgId - b.burgId
    || a.cityId - b.cityId;
}

function inspectSplitMilitaryAssignments(map, sourceStateId, newStateId, selectedCells, remainderCells) {
  const assignments = [];
  const unresolved = [];
  for (const regiment of readState(map, sourceStateId)?.military || []) {
    const currentCell = optionalInteger(regiment.cell);
    const baseCell = optionalInteger(regiment.baseCell ?? regiment.bcell);
    const currentOwner = splitCellOwner(map, currentCell, sourceStateId, newStateId, selectedCells, remainderCells);
    const baseOwner = splitCellOwner(map, baseCell, sourceStateId, newStateId, selectedCells, remainderCells);
    const ownerStateId = currentOwner || baseOwner;
    const oldRegimentId = numberId(regiment.i);
    const oldId = regiment.id || `${sourceStateId}:${oldRegimentId}`;
    if (!ownerStateId) {
      unresolved.push({oldId, oldStateId: sourceStateId, oldRegimentId, currentCell, baseCell});
      continue;
    }
    assignments.push({
      oldId,
      oldStateId: sourceStateId,
      oldRegimentId,
      ownerStateId,
      reason: currentOwner ? "current" : "base",
      currentCell,
      baseCell
    });
  }
  return {valid: unresolved.length === 0, assignments, unresolved};
}

function splitCellOwner(map, cell, sourceStateId, newStateId, selectedCells, remainderCells) {
  if (cell === null || map?.pack?.cells?.h?.[cell] < 20) return 0;
  if (selectedCells.has(cell)) return newStateId;
  if (remainderCells.has(cell)) return sourceStateId;
  return 0;
}

function refreshPoliticsMetadata(map, stateCells, provinceCells) {
  const states = activeStates(map);
  const provinces = activeProvinces(map);
  const metadata = {
    ...(map?.politics?.metadata || map?.pack?.politicsMetadata || {}),
    states: states.length,
    provinces: provinces.length,
    stateCells,
    provinceCells
  };
  if (map?.politics) map.politics.metadata = clonePlain(metadata);
  if (map?.pack) map.pack.politicsMetadata = clonePlain(metadata);
}

function refreshSettlementMetadata(map) {
  if (!map?.settlements?.metadata) return;
  const cities = activeCities(map);
  map.settlements.metadata = {
    ...map.settlements.metadata,
    cities: cities.length,
    capitals: cities.filter(city => city.capital).length,
    provincialCapitals: cities.filter(city => city.provincial).length
  };
}

function normalizeDiplomacyArray(source, size, selfId) {
  const next = new Array(size).fill("x");
  for (let index = 0; index < Math.min(size, source?.length || 0); index++) next[index] = source[index];
  next[selfId] = "x";
  return next;
}

function closeCampaignsForState(campaigns, victimStateId) {
  return (campaigns || []).map(campaign => campaignInvolvesState(campaign, victimStateId)
    ? {...clonePlain(campaign), status: "closed", ended: true, endReason: "state-merged"}
    : clonePlain(campaign));
}

function closeMilitaryCampaigns(campaigns, victimStateId) {
  return (campaigns || []).map(campaign => campaignInvolvesState(campaign, victimStateId)
    ? {...clonePlain(campaign), status: "closed", ended: true, endReason: "state-merged"}
    : campaign);
}

function campaignInvolvesState(campaign, stateIdValue) {
  return [campaign?.attacker, campaign?.defender, campaign?.fromState, campaign?.toState, campaign?.state, campaign?.stateId]
    .some(value => numberId(value) === stateIdValue);
}

function summarizeStateDiplomacy(state, activeIds) {
  const counts = {};
  for (const id of activeIds) {
    if (id === stateId(state)) continue;
    const relation = state.diplomacy?.[id] || "Unknown";
    counts[relation] = (counts[relation] || 0) + 1;
  }
  return counts;
}

function summarizeDiplomacyMetadata(map, diplomacy) {
  const states = activeStates(map);
  const relationCounts = {};
  let pairs = 0;
  for (let left = 0; left < states.length; left++) {
    for (let right = left + 1; right < states.length; right++) {
      const relation = states[left].diplomacy?.[stateId(states[right])] || "Unknown";
      relationCounts[relation] = (relationCounts[relation] || 0) + 1;
      pairs++;
    }
  }
  return {
    ...(diplomacy.metadata || {}),
    states: states.length,
    pairs,
    relationCounts,
    allies: relationCounts.Ally || 0,
    rivals: relationCounts.Rival || 0,
    enemies: relationCounts.Enemy || 0,
    vassals: relationCounts.Vassal || 0,
    unknown: relationCounts.Unknown || 0,
    chronicle: diplomacy.chronicle?.length || 0
  };
}

function inverseDiplomacy(relation) {
  if (relation === "Vassal") return "Suzerain";
  if (relation === "Suzerain") return "Vassal";
  return relation;
}

function refreshMilitaryMetadata(map, military) {
  const states = activeStates(map);
  const regiments = states.flatMap(state => state.military || []);
  const statuses = {};
  for (const regiment of regiments) statuses[regiment.status || "unknown"] = (statuses[regiment.status || "unknown"] || 0) + 1;
  return {
    ...(military.metadata || {}),
    statesWithMilitary: states.filter(state => state.military?.length).length,
    regiments: regiments.length,
    troops: sumRegimentTroops(regiments),
    navalRegiments: regiments.filter(regiment => regiment.n).length,
    campaigns: (military.campaigns || []).filter(campaign => !campaign.ended).length,
    fronts: (military.fronts || []).filter(front => !front.ended).length,
    events: military.events?.length || military.metadata?.events || 0,
    statuses
  };
}

function sumRegimentTroops(regiments) {
  return roundValue((regiments || []).reduce((sum, regiment) => sum + Number(regiment.a || 0), 0), 0);
}

function writeMirroredPoliticalItem(map, key, id, value) {
  const politicsArray = map?.politics?.[key];
  const packArray = map?.pack?.[key];
  if (!Array.isArray(politicsArray) && !Array.isArray(packArray)) throw new Error(`地图缺少 ${key} 集合`);
  if (politicsArray === packArray) {
    politicsArray[id] = value;
    return;
  }
  const sharedObject = politicsArray?.[id] && politicsArray?.[id] === packArray?.[id];
  if (Array.isArray(politicsArray)) politicsArray[id] = value;
  if (Array.isArray(packArray)) packArray[id] = sharedObject ? value : clonePlain(value);
}

function assignMirroredPoliticalFields(map, key, id, fields) {
  const targets = [map?.politics?.[key]?.[id], map?.pack?.[key]?.[id]].filter((item, index, items) => item && items.indexOf(item) === index);
  if (!targets.length) throw new Error(`地图缺少 ${key} #${id}`);
  for (const target of targets) Object.assign(target, clonePlain(fields));
}

function writeMirroredRoot(map, key, value) {
  const shared = map?.[key] && map?.[key] === map?.pack?.[key];
  map[key] = value;
  if (map?.pack) map.pack[key] = shared ? value : clonePlain(value);
}

function validateMirrorItems(map, key, ids, errors) {
  const left = map?.politics?.[key];
  const right = map?.pack?.[key];
  if (!Array.isArray(left) || !Array.isArray(right)) return;
  for (const id of ids) {
    if (JSON.stringify(left[id]) !== JSON.stringify(right[id])) {
      errors.push(`${key} #${id} 的 politics/pack 镜像不一致`);
      break;
    }
  }
}

function readState(map, id) {
  return map?.politics?.states?.[id] || map?.pack?.states?.[id] || null;
}

function readProvince(map, id) {
  return map?.politics?.provinces?.[id] || map?.pack?.provinces?.[id] || null;
}

function readStateArray(map) {
  return map?.politics?.states || map?.pack?.states || [];
}

function activeStates(map) {
  return readStateArray(map).filter(isActiveState);
}

function activeProvinces(map) {
  return (map?.politics?.provinces || map?.pack?.provinces || []).filter(province => province && !province.removed && provinceId(province) > 0);
}

function activeCities(map) {
  return (map?.settlements?.cities || []).filter(city => city && !city.removed);
}

function isActiveState(state) {
  return Boolean(state && !state.removed && stateId(state) > 0);
}

function stateId(state) {
  return numberId(state?.i ?? state?.id);
}

function provinceId(province) {
  return numberId(province?.i ?? province?.id);
}

function findCity(map, cityId) {
  const id = optionalInteger(cityId);
  if (id === null) return null;
  return activeCities(map).find(city => numberId(city.id) === id) || null;
}

function findCityByBurgId(map, burgId) {
  const id = optionalInteger(burgId);
  if (id === null) return null;
  return activeCities(map).find(city => numberId(city.burgId) === id) || null;
}

function findBurgForCity(map, city) {
  if (!city) return null;
  return map?.pack?.burgs?.[numberId(city.burgId)] || (map?.pack?.burgs || []).find(burg => numberId(burg?.cityId) === numberId(city.id)) || null;
}

function replaceCity(map, city, next) {
  const index = (map?.settlements?.cities || []).indexOf(city);
  if (index >= 0) map.settlements.cities[index] = next;
}

function replaceBurg(map, burg, next) {
  const index = (map?.pack?.burgs || []).indexOf(burg);
  if (index >= 0) map.pack.burgs[index] = next;
}

function stateCapitalCityId(map, stateIdValue) {
  const state = readState(map, stateIdValue);
  const city = findCityByBurgId(map, state?.capital);
  return city ? numberId(city.id) : null;
}

function validStateCapitalCityId(map, stateIdValue) {
  const cityId = stateCapitalCityId(map, stateIdValue);
  const city = findCity(map, cityId);
  const packCell = cityPackCell(city);
  return city
    && numberId(city.state) === stateIdValue
    && Number.isInteger(packCell)
    && numberId(map?.pack?.cells?.state?.[packCell]) === stateIdValue
    ? cityId
    : null;
}

function cityPackCell(city) {
  return optionalInteger(city?.packCell ?? city?.cell);
}


function landPackCells(map) {
  return Array.from(map?.pack?.cells?.i || []).filter(cell => Number(map.pack.cells.h?.[cell] || 0) >= 20);
}

function landGridCells(map) {
  return Array.from(map?.grid?.cells?.i || []).filter(cell => Number(map.grid.cells.h?.[cell] || 0) >= 20);
}

function statesShareLandBoundary(map, left, right) {
  for (const cell of landPackCells(map)) {
    if (numberId(map.pack.cells.state[cell]) !== left) continue;
    if ((map.pack.cells.c?.[cell] || []).some(neighbor => map.pack.cells.h?.[neighbor] >= 20 && numberId(map.pack.cells.state[neighbor]) === right)) return true;
  }
  return false;
}

function collectTopologyCells(map, predicate) {
  return {
    gridCells: landGridCells(map).filter(cell => predicate(numberId(map.grid.cells.state[cell]))),
    packCells: landPackCells(map).filter(cell => predicate(numberId(map.pack.cells.state[cell])))
  };
}

function collectBoundaryStateIds(map, cells, excluded) {
  const boundary = new Set();
  const selected = new Set(cells);
  for (const cell of selected) {
    for (const neighbor of map?.pack?.cells?.c?.[cell] || []) {
      if (map.pack.cells.h?.[neighbor] < 20 || selected.has(neighbor)) continue;
      const stateIdValue = numberId(map.pack.cells.state?.[neighbor]);
      if (stateIdValue && !excluded.has(stateIdValue) && isActiveState(readState(map, stateIdValue))) boundary.add(stateIdValue);
    }
  }
  return [...boundary].sort(ascending);
}

function isConnectedCellSet(cells, input) {
  if (!input.length) return false;
  const allowed = new Set(input);
  const visited = new Set([input[0]]);
  const queue = [input[0]];
  for (let index = 0; index < queue.length; index++) {
    for (const neighbor of cells.c?.[queue[index]] || []) {
      if (!allowed.has(neighbor) || visited.has(neighbor)) continue;
      visited.add(neighbor);
      queue.push(neighbor);
    }
  }
  return visited.size === allowed.size;
}

function targetProvinceCount(cityCount, ratioValue) {
  const count = Math.max(0, Number(cityCount) || 0);
  if (count === 0) throw new Error("没有城市时不能重新分省");
  if (count === 1) return 1;
  const ratio = Math.max(0, Math.min(100, Number(ratioValue ?? 20)));
  return Math.max(2, Math.min(count, Math.ceil(count * ratio / 100)));
}

function nextPoliticalId(map, key) {
  const arrays = [map?.politics?.[key], map?.pack?.[key]].filter(Array.isArray);
  let max = 0;
  for (const items of arrays) {
    for (let index = 0; index < items.length; index++) {
      const item = items[index];
      max = Math.max(max, index, numberId(item?.i ?? item?.id));
    }
  }
  return max + 1;
}

function packCellSuitability(map, cell) {
  return Number(map?.pack?.cells?.s?.[cell] ?? map?.pack?.cells?.suitability?.[cell] ?? 0);
}

function deterministicSplitStateName(map, cityId, stateIdValue) {
  const city = findCity(map, cityId);
  const base = String(city?.name || `新国${stateIdValue}`).trim().replace(/(城|镇|州|郡)$/u, "");
  if (isUnsuitableGeneratedStateName(base)) {
    const culture = map.society?.cultures?.[city.culture] || map.pack?.cultures?.[city.culture];
    const generator = createChineseNameGenerator(map.metadata?.seed || map.options?.seed, {
      namebases: map.namebases, stateNames: activeStates(map).map(state => state.name)
    });
    return generator.makeStateRoot({id: stateIdValue, culture: city.culture, cultureType: culture?.nameStyle || culture?.type});
  }
  return base || `新国${stateIdValue}`;
}

function deterministicColor(key) {
  const hash = stableHash(key);
  const hue = hash % 360;
  const saturation = 48 + (hash >>> 9) % 24;
  const lightness = 62 + (hash >>> 17) % 14;
  return hslToHex(hue, saturation, lightness);
}

function deterministicStateCoa(map, stateIdValue, capital) {
  const field = deterministicColor(`${map?.options?.seed}:coa:field:${stateIdValue}:${capital?.culture || 0}`);
  const charge = deterministicColor(`${map?.options?.seed}:coa:charge:${stateIdValue}:${capital?.religion || 0}`);
  return {
    size: 1.25,
    x: roundValue(capital?.x || 0, 2),
    y: roundValue(capital?.y || 0, 2),
    shield: "round",
    tinctures: {field, charge},
    charges: [{charge: "star", tincture: charge}]
  };
}

function buildStateFullName(name, source) {
  return `${name}${source?.formName || source?.governmentLabel || "国"}`;
}

function stableHash(value) {
  let hash = 2166136261;
  for (const char of String(value)) {
    hash ^= char.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function hslToHex(h, s, l) {
  s /= 100;
  l /= 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs((h / 60) % 2 - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return `#${[r, g, b].map(value => Math.round((value + m) * 255).toString(16).padStart(2, "0")).join("")}`;
}

function validInspection(plan) {
  return {valid: true, code: "ok", ...plan};
}

function invalidInspection(code, summary, details = {}) {
  return {valid: false, code, summary, ...details};
}

function injectFault(options, stage, context = {}) {
  if (typeof options?.faultInjector === "function") options.faultInjector(stage, context);
  if (options?.faultAt === stage) throw new Error(`国家拓扑故障注入：${stage}`);
}

function normalizeStateName(value) {
  return typeof value === "string" ? value.trim() : "";
}

function numberId(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.trunc(number) : 0;
}

function positiveInteger(value) {
  const number = optionalInteger(value);
  return number !== null && number > 0 ? number : null;
}

function nonNegativeInteger(value) {
  const number = optionalInteger(value);
  return number !== null && number >= 0 ? number : null;
}

function optionalInteger(value) {
  const number = Number(value);
  return Number.isInteger(number) ? number : null;
}

function uniquePositiveIntegers(values) {
  return [...new Set((Array.isArray(values) ? values : []).map(positiveInteger).filter(Boolean))];
}

function sequence(start, count) {
  return Array.from({length: count}, (_, index) => start + index);
}

function ascending(a, b) {
  return a - b;
}

function sameNumberArray(left, right) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function roundValue(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round(Number(value || 0) * factor) / factor;
}

function clonePoint(value) {
  return Array.isArray(value) ? value.slice(0, 2).map(item => roundValue(item, 2)) : [0, 0];
}

function cloneTypedArray(value) {
  return value?.slice ? value.slice() : null;
}

function restoreTypedArray(target, snapshot) {
  if (!target || !snapshot) return;
  if (typeof target.set === "function") {
    target.set(snapshot);
    return;
  }
  if (Array.isArray(target)) {
    target.length = snapshot.length;
    for (let index = 0; index < snapshot.length; index++) target[index] = snapshot[index];
  }
}

function snapshotArray(value) {
  return Array.isArray(value) ? {length: value.length, items: value.slice()} : null;
}

function restoreArray(target, snapshot) {
  if (!Array.isArray(target) || !snapshot) return;
  target.length = snapshot.length;
  // 旧档按对象编号索引，数组空位必须保持缺失，否则 map/forEach 会额外访问不存在的对象。
  for (let index = 0; index < snapshot.length; index++) {
    if (Object.hasOwn(snapshot.items, index)) target[index] = snapshot.items[index];
    else if (Object.hasOwn(target, index)) delete target[index];
  }
}

function snapshotObjectValues(items) {
  return Array.isArray(items)
    ? items.filter(item => item && typeof item === "object").map(ref => ({ref, value: clonePlain(ref)}))
    : null;
}

function restoreObjectValues(snapshots) {
  for (const snapshot of snapshots || []) {
    for (const key of Object.keys(snapshot.ref)) delete snapshot.ref[key];
    Object.assign(snapshot.ref, clonePlain(snapshot.value));
  }
}

function clonePlain(value) {
  if (value === undefined) return undefined;
  return JSON.parse(JSON.stringify(value));
}
