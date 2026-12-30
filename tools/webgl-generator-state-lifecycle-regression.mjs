#!/usr/bin/env node
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";

import {generatePlaceholderMap} from "../app/webgl-generator/src/generator/index.js";
import {stableHash} from "../app/webgl-generator/src/generator/random.js";
import {createCommandMapReplicaPatch} from "../app/webgl-generator/src/runtime/map-replica-command-patch.js";
import {applyMapReplicaPatch} from "../app/webgl-generator/src/runtime/map-replica-journal.js";
import {computeCanonicalMapReplicaChecksum} from "../app/webgl-generator/src/runtime/map-replica-checksum.js";
import {NEW_STATE_COLOR_PALETTE, STATE_COLOR_PALETTE, chooseNewStateColor} from "../app/webgl-generator/src/generator/politics.js";
import {EditHistory} from "../app/webgl-generator/src/runtime/edit-history.js";
import {createMapDocument, createMapFeatureGeoJson, parseMapDocument, stringifyMapDocument} from "../app/webgl-generator/src/runtime/map-file-io.js";
import {resolveObject} from "../app/webgl-generator/src/runtime/object-resolver.js";
import {captureLockedRegenerationObjects} from "../app/webgl-generator/src/runtime/regeneration-lock-protection.js";
import {applyStateBrushPreview, createAddStateAtCellCommand, createApplyStateBrushCommand, createDeleteStateCommand, createStateBrushPreparation, inspectStateCreation} from "../app/webgl-generator/src/runtime/state-edit-commands.js";

const map = generatePlaceholderMap({seed: "state-lifecycle-regression", cellsTarget: 3000, heightmapTemplate: "continents"});
await verifyStateCreationAndMirror(map);
verifyNeutralAnchor(map);
verifyPreparedStateBrush(map);
assert.ok(NEW_STATE_COLOR_PALETTE.length >= 120, "新建国家的后备调色盘应足够容纳连续建国");
const syntheticNeighbors = NEW_STATE_COLOR_PALETTE.map((color, index) => ({id: index + 1, i: index + 1, color}));
const syntheticState = {id: syntheticNeighbors.length + 1, i: syntheticNeighbors.length + 1, neighbors: syntheticNeighbors.map(item => item.id)};
const availableColor = NEW_STATE_COLOR_PALETTE.at(-1);
syntheticNeighbors.at(-1).color = "#123456";
assert.equal(chooseNewStateColor(syntheticState, [null, ...syntheticNeighbors, syntheticState]), availableColor,
  "仍有可用调色队列颜色时不得与任何邻国同色");
syntheticNeighbors.at(-1).color = availableColor;
assert.ok(NEW_STATE_COLOR_PALETTE.includes(chooseNewStateColor(syntheticState, [null, ...syntheticNeighbors, syntheticState])),
  "邻国用尽全部队列颜色时允许回退复用其中一种");
for (let usedCount = 2; usedCount < STATE_COLOR_PALETTE.length; usedCount++) {
  const existing = STATE_COLOR_PALETTE.slice(0, usedCount).map((color, index) => ({id: index + 1, i: index + 1, color}));
  for (const neighbor of existing) {
    const next = {id: usedCount + 1, i: usedCount + 1, neighbors: [neighbor.id]};
    const chosen = chooseNewStateColor(next, [null, ...existing, next]);
    assert.ok(!existing.some(state => state.color === chosen), `调色盘尚有空色时不应重复使用：used=${usedCount} neighbor=${neighbor.id} chosen=${chosen}`);
  }
}
const allocatedColors = [null];
for (let id = 1; id <= 80; id++) {
  const state = {id, i: id, neighbors: []};
  allocatedColors.push(state);
  state.color = chooseNewStateColor(state, allocatedColors);
  assert.equal(allocatedColors.slice(1, -1).some(other => other.color === state.color), false, `连续建国第 ${id} 次不应重复取色`);
}
const history = new EditHistory();
const capitalSource = generatePlaceholderMap({seed: "state-lifecycle-regression", cellsTarget: 3000, heightmapTemplate: "continents"});
const capitalMap = parseMapDocument(stringifyMapDocument(createMapDocument(capitalSource, capitalSource.options))).map;
assert.notEqual(capitalMap.pack.states, capitalMap.politics.states, "导入旧图的 pack 国家镜像应单独参与回归");
const capitalSample = findProtectedProvinceSample(capitalMap);
const capitalBefore = snapshotStateCollections(capitalMap);
const oldCapital = capitalMap.settlements.cities.find(city => city?.burgId === capitalMap.politics.states[capitalSample.stateId].capital);
const oldCityFields = {id: oldCapital.id, burgId: oldCapital.burgId, name: oldCapital.name, population: oldCapital.population, culture: oldCapital.culture};
assert.equal(inspectStateCreation(capitalMap, capitalSample.capitalGridCell).valid, true, "旧首都处应允许建国");
assert.equal(inspectStateCreation(capitalMap, capitalSample.otherGridCell).valid, true, "旧首都所在省的其他陆地应允许建国");
const capitalHistory = new EditHistory();
const capitalCommand = createAddStateAtCellCommand(capitalSample.capitalGridCell);
capitalHistory.execute(capitalCommand, {map: capitalMap});
const capitalCreated = capitalCommand.getResult();
assert.equal(capitalCreated.burgId, oldCityFields.burgId, "点击旧首都应直接将原城市单列为新国首都");
assert.equal(capitalMap.politics.states[capitalCreated.stateId].capital, oldCityFields.burgId);
assert.deepEqual(Object.fromEntries(Object.keys(oldCityFields).map(key => [key, capitalMap.settlements.cities[oldCityFields.id][key]])), oldCityFields, "城市自有资料应保留");
const replacementBurgId = capitalMap.politics.states[capitalSample.stateId].capital;
assert.ok(replacementBurgId && replacementBurgId !== oldCityFields.burgId, "旧国应自动重选首都");
assert.equal(capitalMap.pack.burgs[replacementBurgId].state, capitalSample.stateId);
const replacementCity = capitalMap.settlements.cities.find(city => city?.burgId === replacementBurgId);
assert.equal(capitalMap.grid.cells.burg[replacementCity.cell], replacementCity.id, "补建首都未同步 grid 城镇索引");
assert.equal(capitalMap.pack.states[capitalSample.stateId].capital, replacementBurgId, "旧图 pack 镜像应同步替补首都");
const newState = capitalMap.politics.states[capitalCreated.stateId];
assert.equal(capitalMap.pack.states[capitalCreated.stateId].color, newState.color, "旧图 pack 镜像应同步新国颜色");
assert.ok(newState.governmentKey && newState.formName && newState.coa && newState.expansionism, "新国资料应独立生成");
assert.ok(newState.neighbors.every(id => capitalMap.politics.states[id]?.color?.toLowerCase() !== newState.color.toLowerCase()), "新国颜色应避开全部邻国");
capitalHistory.undo({map: capitalMap});
assert.deepEqual(snapshotStateCollections(capitalMap), capitalBefore, "首都建国撤销应精确恢复");
capitalHistory.redo({map: capitalMap});
assert.equal(capitalMap.politics.states[capitalCreated.stateId].capital, oldCityFields.burgId, "首都建国重做应恢复");
const capitalRoundTrip = parseMapDocument(stringifyMapDocument(createMapDocument(capitalMap, capitalMap.options))).map;
assert.equal(capitalRoundTrip.politics.states[capitalCreated.stateId].capital, oldCityFields.burgId, "保存回读应保留新国首都");
assert.equal(capitalRoundTrip.politics.states[capitalSample.stateId].capital, replacementBurgId, "保存回读应保留旧国替补首都");
assert.equal(capitalRoundTrip.settlements.cities[oldCityFields.id].population, oldCityFields.population, "保存回读应保留原城镇人口");
const paintedNeighbor = verifyBrushColorAndCapitalRepair(capitalRoundTrip, capitalCreated.stateId);

const allowedGridCell = findAllowedGridCell(map);
const allowedInspection = inspectStateCreation(map, allowedGridCell);
assert.equal(allowedInspection.valid, true);
const beforeAllowed = snapshotStateCollections(map);
const addCommand = createAddStateAtCellCommand(allowedGridCell);
assert.equal(addCommand.isNoop({map}), false);
history.execute(addCommand, {map});
const created = addCommand.getResult();
assert.ok(map.politics.states[created.stateId], "允许区域必须仍可创建国家");
assert.equal(history.getStats().undo, 1);
history.undo({map});
assert.deepEqual(snapshotStateCollections(map), beforeAllowed, "撤销必须完整恢复允许创建前的状态");
history.redo({map});
assert.ok(map.politics.states[created.stateId], "重做必须恢复新建国家");

const inconsistentLegacyMap = generatePlaceholderMap({seed: "state-lifecycle-inconsistent-land", cellsTarget: 3000, heightmapTemplate: "continents"});
const inconsistentGridCell = findAllowedGridCell(inconsistentLegacyMap);
const inconsistentFeature = inconsistentLegacyMap.features.features[inconsistentLegacyMap.grid.cells.f[inconsistentGridCell]];
assert.equal(inconsistentFeature?.land, true, "旧图兼容样本必须由 feature 明确标记为陆地");
inconsistentLegacyMap.grid.cells.h[inconsistentGridCell] = 19;
for (const packCell of packCellsForGrid(inconsistentLegacyMap, inconsistentGridCell)) inconsistentLegacyMap.pack.cells.h[packCell] = 19;
const inconsistentInspection = inspectStateCreation(inconsistentLegacyMap, inconsistentGridCell);
assert.equal(inconsistentInspection.valid, true, "可视 feature 为陆地时不能因旧高度值低于海平面而拒绝创建国家");
const inconsistentHistory = new EditHistory();
const inconsistentCommand = createAddStateAtCellCommand(inconsistentGridCell);
inconsistentHistory.execute(inconsistentCommand, {map: inconsistentLegacyMap});
const inconsistentCreated = inconsistentCommand.getResult();
assert.ok(inconsistentLegacyMap.politics.states[inconsistentCreated.stateId], "高度与 feature 不一致的旧图必须仍可创建国家");
assert.equal(inconsistentLegacyMap.grid.cells.state[inconsistentGridCell], inconsistentCreated.stateId, "旧图 grid 归属须更新");
const legacyPackCells = Array.from(inconsistentLegacyMap.pack.cells.i).filter(cell => inconsistentLegacyMap.pack.cells.g[cell] === inconsistentGridCell
  && inconsistentLegacyMap.features.features[inconsistentLegacyMap.pack.cells.f[cell]]?.land);
assert.ok(legacyPackCells.length > 0 && legacyPackCells.every(cell => inconsistentLegacyMap.pack.cells.state[cell] === inconsistentCreated.stateId
  && inconsistentLegacyMap.pack.cells.province[cell] === inconsistentCreated.provinceId), "旧图 pack 国家与省份归属须同步");
inconsistentHistory.undo({map: inconsistentLegacyMap});
assert.equal(inconsistentLegacyMap.politics.states[inconsistentCreated.stateId], undefined, "旧图兼容创建仍必须完整支持撤销");

const sparseLegacyMap = generatePlaceholderMap({seed: "state-lifecycle-sparse-legacy", cellsTarget: 3000, heightmapTemplate: "continents"});
const sparseAllowedGridCell = findAllowedGridCell(sparseLegacyMap);
const sparseStateTombstone = {i: 4009, id: 4009, name: "旧国家墓碑", removed: true};
const sparseProvinceTombstone = {i: 70000, id: 70000, name: "旧省份墓碑", removed: true};
sparseLegacyMap.politics.states[4009] = sparseStateTombstone;
sparseLegacyMap.pack.states[4009] = sparseLegacyMap.pack.states === sparseLegacyMap.politics.states ? sparseStateTombstone : {...sparseStateTombstone};
sparseLegacyMap.politics.provinces[70000] = sparseProvinceTombstone;
sparseLegacyMap.pack.provinces[70000] = sparseLegacyMap.pack.provinces === sparseLegacyMap.politics.provinces ? sparseProvinceTombstone : {...sparseProvinceTombstone};
sparseLegacyMap.grid.cells.state = Uint8Array.from(sparseLegacyMap.grid.cells.state);
sparseLegacyMap.pack.cells.state = Uint8Array.from(sparseLegacyMap.pack.cells.state);
sparseLegacyMap.grid.cells.province = Uint16Array.from(sparseLegacyMap.grid.cells.province);
sparseLegacyMap.pack.cells.province = Uint16Array.from(sparseLegacyMap.pack.cells.province);
sparseLegacyMap.__stateEditorPackCellsByGrid = {};
const sparseHistory = new EditHistory();
const sparseCommand = createAddStateAtCellCommand(sparseAllowedGridCell);
sparseHistory.execute(sparseCommand, {map: sparseLegacyMap});
const sparseCreated = sparseCommand.getResult();
assert.ok(sparseLegacyMap.__stateEditorPackCellsByGrid instanceof Map, "旧存档中的普通对象缓存必须自动重建为 Map");
assert.equal(Object.prototype.propertyIsEnumerable.call(sparseLegacyMap, "__stateEditorPackCellsByGrid"), false, "重建的运行时缓存不能再次进入存档");
assert.equal(sparseCreated.stateId, 4010, "稀疏旧图必须沿用现有最大国家 ID");
assert.equal(sparseCreated.provinceId, 70001, "稀疏旧图必须沿用现有最大省份 ID");
assert.ok(sparseLegacyMap.grid.cells.state instanceof Uint16Array, "国家 ID 超过 Uint8 后必须扩容 grid 归属数组");
assert.ok(sparseLegacyMap.pack.cells.state instanceof Uint16Array, "国家 ID 超过 Uint8 后必须扩容 pack 归属数组");
assert.ok(sparseLegacyMap.grid.cells.province instanceof Uint32Array, "省份 ID 超过 Uint16 后必须扩容 grid 归属数组");
assert.ok(sparseLegacyMap.pack.cells.province instanceof Uint32Array, "省份 ID 超过 Uint16 后必须扩容 pack 归属数组");
assert.equal(sparseLegacyMap.grid.cells.state[sparseAllowedGridCell], sparseCreated.stateId, "扩容后 grid 国家归属不能截断高 ID");
assert.ok(packCellsForGrid(sparseLegacyMap, sparseAllowedGridCell).every(packCell => sparseLegacyMap.pack.cells.state[packCell] === sparseCreated.stateId), "扩容后 pack 国家归属不能截断高 ID");
sparseHistory.undo({map: sparseLegacyMap});
assert.ok(sparseLegacyMap.grid.cells.state instanceof Uint8Array, "稀疏旧图撤销必须恢复原 grid 国家数组类型");
assert.ok(sparseLegacyMap.pack.cells.state instanceof Uint8Array, "稀疏旧图撤销必须恢复原 pack 国家数组类型");
assert.ok(sparseLegacyMap.grid.cells.province instanceof Uint16Array, "稀疏旧图撤销必须恢复原 grid 省份数组类型");
assert.ok(sparseLegacyMap.pack.cells.province instanceof Uint16Array, "稀疏旧图撤销必须恢复原 pack 省份数组类型");
sparseHistory.redo({map: sparseLegacyMap});
assert.equal(sparseLegacyMap.grid.cells.state[sparseAllowedGridCell], sparseCreated.stateId, "稀疏旧图重做必须再次写入完整国家 ID");

const faultMap = generatePlaceholderMap({seed: "state-lifecycle-fault-rollback", cellsTarget: 3000, heightmapTemplate: "continents"});
const faultGridCell = findAllowedGridCell(faultMap);
const frozenStates = Object.freeze([...faultMap.politics.states]);
faultMap.politics.states = frozenStates;
faultMap.pack.states = frozenStates;
const beforeFault = snapshotStateCollections(faultMap);
const faultCommand = createAddStateAtCellCommand(faultGridCell);
assert.throws(() => faultCommand.apply({map: faultMap}), TypeError, "国家档案写入失败必须向上报告");
assert.deepEqual(snapshotStateCollections(faultMap), beforeFault, "国家创建任一阶段失败都必须恢复国家、省份、城市和 cell 快照");

const brushHistory = new EditHistory();
const expansionGridCell = findExpansionGridCell(map, created.stateId);
const expansionBefore = Number(map.grid.cells.state[expansionGridCell] || 0);
const expansionPackCells = packCellsForGrid(map, expansionGridCell);
const stateCellsBefore = Number(map.politics.states[created.stateId].cells || 0);
const brushCommand = createApplyStateBrushCommand([{gridCell: expansionGridCell, before: expansionBefore, after: created.stateId}], {label: "回归：新国家扩张"});
brushHistory.execute(brushCommand, {map});
assert.equal(map.grid.cells.state[expansionGridCell], created.stateId, "新国家必须能取得 grid cell 归属");
assert.ok(expansionPackCells.every(packCell => map.pack.cells.state[packCell] === created.stateId), "新国家必须同步取得 pack cells 归属");
assert.ok(map.politics.states[created.stateId].cells > stateCellsBefore, "国家统计必须在扩张后增加");
assert.equal(brushHistory.getStats().undo, 1, "一次笔刷扩张只写入一条历史");
brushHistory.undo({map});
assert.equal(map.grid.cells.state[expansionGridCell], expansionBefore, "撤销必须恢复 grid 归属");
assert.ok(expansionPackCells.every(packCell => map.pack.cells.state[packCell] === expansionBefore), "撤销必须恢复 pack 归属");
brushHistory.redo({map});
assert.equal(map.grid.cells.state[expansionGridCell], created.stateId, "重做必须恢复新国家扩张");

const emptyCapital = verifyEmptyCapitalBrushFallback();

const deleteHistory = new EditHistory();
const beforeDelete = snapshotStateCollections(map);
const deletedProvinceIds = (map.politics.provinces || []).filter(province => province && Number(province.state) === created.stateId).map(province => Number(province.i ?? province.id));
const deleteCommand = createDeleteStateCommand(created.stateId);
deleteHistory.execute(deleteCommand, {map});
assert.equal(map.politics.states[created.stateId], null, "删除后 politics 国家档案槽位必须为空");
assert.equal(map.pack.states[created.stateId], null, "删除后 pack 国家档案槽位必须为空");
assert.ok(Array.from(map.grid.cells.state).every(stateId => Number(stateId) !== created.stateId), "grid cells 不能残留已删除国家");
assert.ok(Array.from(map.pack.cells.state).every(stateId => Number(stateId) !== created.stateId), "pack cells 不能残留已删除国家");
assert.ok((map.settlements.cities || []).every(city => !city || Number(city.state) !== created.stateId), "城市不能残留已删除国家归属");
assert.ok(deletedProvinceIds.every(provinceId => map.politics.provinces[provinceId]?.removed), "原国家省份档案必须标记移除");
assert.equal(resolveObject(map, {kind: "state", id: created.stateId}), null, "对象解析器不能再解析已删除国家");
const stateGeoJson = createMapFeatureGeoJson(map, {layers: {state: true, city: false, route: false, river: false, marker: false, zone: false}});
assert.ok(stateGeoJson.features.every(feature => feature.properties.numericId !== created.stateId), "要素导出不能包含已删除国家");
const mapDocument = createMapDocument(map, map.options);
assert.equal(mapDocument.map.politics.states[created.stateId], null, "完整地图导出不能保留国家档案");
assert.equal(mapDocument.map.pack.states[created.stateId], null, "完整地图 pack 导出不能保留国家档案");
assert.equal(deleteHistory.getStats().undo, 1, "删除国家只写入一条历史");
deleteHistory.undo({map});
assert.deepEqual(snapshotStateCollections(map), beforeDelete, "撤销必须完整恢复国家档案和关联数据");
deleteHistory.redo({map});
assert.equal(map.politics.states[created.stateId], null, "重做必须再次移除国家档案");
assert.equal(map.pack.states[created.stateId], null, "重做必须再次移除 pack 国家档案");

const appSource = readFileSync(resolve("app/webgl-generator/src/runtime/app.js"), "utf8");
assert.equal((appSource.match(/getInspection\?\.\(\)\?\.summary/g) || []).length, 2, "画布与 API 新增必须共用命令预检提示");
const stateBinding = appSource.slice(appSource.indexOf("function bindStateEditing"), appSource.indexOf("function bindProvinceEditing"));
const pointerUpMarker = 'addEventListener("pointerup"';
const pointerCancelMarker = 'addEventListener("pointercancel"';
const pointerUpBlock = stateBinding.slice(stateBinding.indexOf(pointerUpMarker), stateBinding.indexOf(pointerCancelMarker));
const pointerCancelBlock = stateBinding.slice(stateBinding.indexOf(pointerCancelMarker));
assert.match(pointerUpBlock, /finishStateStroke\(state, documentRef\)/, "国家笔刷正常松手必须提交命令");
assert.doesNotMatch(pointerUpBlock, /rollbackCanvasToolStroke\(state, "state"\)/, "国家笔刷正常松手不能回滚");
assert.match(pointerCancelBlock, /rollbackCanvasToolStroke\(state, "state"\)/, "国家笔刷取消事件必须回滚预览");
assert.doesNotMatch(pointerCancelBlock, /finishStateStroke\(state, documentRef\)/, "国家笔刷取消事件不能提交命令");
assert.match(stateBinding, /setTargetStateId\(result\.stateId\)[\s\S]*setSelection\(\{object: stateObject\}\)/, "新建国家必须继续成为面板目标和地图选择对象");
const statePanelBridgeSource = readFileSync(resolve("app/webgl-generator/src/ui/panels/state-panel.js"), "utf8");
const statePanelVueSource = readFileSync(resolve("app/webgl-generator/src/ui/vue/components/StatePanel.vue"), "utf8");
assert.match(statePanelBridgeSource, /!state\.removed/, "国家面板桥接列表必须兼容过滤旧 removed 档案");
assert.match(statePanelVueSource, /!stateItem\.removed/, "国家 Vue 列表必须兼容过滤旧 removed 档案");

console.log(JSON.stringify({
  ok: true,
  capital: capitalSample,
  allowed: {gridCell: allowedGridCell, provinceId: allowedInspection.provinceId},
  created,
  inconsistentLegacy: {
    gridCell: inconsistentGridCell,
    created: inconsistentCreated,
    history: inconsistentHistory.getStats()
  },
  sparseLegacy: {
    created: sparseCreated,
    stateType: sparseLegacyMap.grid.cells.state.constructor.name,
    provinceType: sparseLegacyMap.grid.cells.province.constructor.name,
    history: sparseHistory.getStats()
  },
  faultRollback: true,
  expansion: {gridCell: expansionGridCell, packCells: expansionPackCells, before: expansionBefore, after: created.stateId},
  emptyCapital,
  paintedNeighbor,
  deleted: {stateId: created.stateId, provinceIds: deletedProvinceIds},
  history: history.getStats(),
  brushHistory: brushHistory.getStats(),
  deleteHistory: deleteHistory.getStats()
}, null, 2));

function findProtectedProvinceSample(targetMap) {
  for (const state of targetMap.politics.states || []) {
    const stateId = Number(state?.i ?? state?.id);
    if (!state || state.removed || !stateId) continue;
    const city = (targetMap.settlements.cities || []).find(item => item?.burgId === state.capital);
    const provinceId = Number(city?.province || targetMap.pack.burgs?.[state.capital]?.province || 0);
    if (!provinceId) continue;
    const cells = Array.from(targetMap.grid.cells.i).filter(gridCell => targetMap.grid.cells.h[gridCell] >= 20 && Number(targetMap.grid.cells.province?.[gridCell]) === provinceId);
    const capitalGridCell = Number(city?.cell ?? state.gridCenter);
    const otherGridCell = cells.find(gridCell => gridCell !== capitalGridCell);
    if (cells.includes(capitalGridCell) && Number.isInteger(otherGridCell)) return {stateId, provinceId, capitalGridCell, otherGridCell};
  }
  throw new Error("固定地图找不到含两个陆地 cells 的首都省份");
}

function findAllowedGridCell(targetMap) {
  for (const gridCell of targetMap.grid.cells.i) {
    if (inspectStateCreation(targetMap, gridCell).valid) return gridCell;
  }
  throw new Error("固定地图找不到允许创建国家的陆地 cell");
}

function findExpansionGridCell(targetMap, stateId) {
  const owned = Array.from(targetMap.grid.cells.i).filter(gridCell => Number(targetMap.grid.cells.state[gridCell]) === stateId);
  for (const gridCell of owned) {
    for (const neighbor of targetMap.grid.cells.c?.[gridCell] || []) {
      if (targetMap.grid.cells.h[neighbor] < 20 || Number(targetMap.grid.cells.state[neighbor]) === stateId) continue;
      if (packCellsForGrid(targetMap, neighbor).length) return neighbor;
    }
  }
  for (const gridCell of targetMap.grid.cells.i) {
    if (targetMap.grid.cells.h[gridCell] >= 20 && Number(targetMap.grid.cells.state[gridCell]) !== stateId && packCellsForGrid(targetMap, gridCell).length) return gridCell;
  }
  throw new Error("固定地图找不到可供新国家扩张的陆地 cell");
}

function packCellsForGrid(targetMap, gridCell) {
  const cells = [];
  for (const packCell of targetMap.pack.cells.i) {
    if (targetMap.pack.cells.h[packCell] >= 20 && Number(targetMap.pack.cells.g?.[packCell]) === gridCell) cells.push(packCell);
  }
  return cells;
}

function verifyEmptyCapitalBrushFallback() {
  const targetMap = generatePlaceholderMap({seed: "state-brush-empty-capital", cellsTarget: 5000, heightmapTemplate: "continents"});
  const sample = findBrushCapitalSample(targetMap);
  const sourceState = targetMap.politics.states[sample.sourceStateId];
  const independentPackState = {...targetMap.pack.states[sample.sourceStateId], neighbors: [...(targetMap.pack.states[sample.sourceStateId].neighbors || [])]};
  targetMap.pack.states = [...targetMap.pack.states];
  targetMap.pack.states[sample.sourceStateId] = independentPackState;
  for (const city of targetMap.settlements.cities || []) {
    if (!city || city.id === sample.capitalCityId || Number(city.state) !== sample.sourceStateId) continue;
    city.state = sample.targetStateId;
    const burg = targetMap.pack.burgs?.[city.burgId];
    if (burg) burg.state = sample.targetStateId;
  }
  const before = {
    capital: sourceState.capital,
    capitalName: sourceState.capitalName,
    center: sourceState.center,
    gridCenter: sourceState.gridCenter,
    packCapital: independentPackState.capital,
    packCapitalName: independentPackState.capitalName,
    packCenter: independentPackState.center,
    packGridCenter: independentPackState.gridCenter,
    cityCount: targetMap.settlements.cities.length,
    burgCount: targetMap.pack.burgs.length
  };
  const history = new EditHistory();
  const command = createApplyStateBrushCommand([{
    gridCell: sample.capitalGridCell,
    before: sample.sourceStateId,
    after: sample.targetStateId
  }], {label: "回归：刷走最后首都"});
  const blockedPackCell = Array.from(targetMap.pack.cells.i).find(cell => Number(targetMap.pack.cells.state[cell]) === sample.sourceStateId
    && targetMap.pack.cells.h[cell] >= 20 && !targetMap.pack.cells.burg[cell]
    && Number(targetMap.pack.cells.g[cell]) !== sample.capitalGridCell);
  assert.ok(Number.isInteger(blockedPackCell), "回滚夹具需要可补建首都的空 cell");
  const originalPoint = targetMap.pack.cells.p[blockedPackCell];
  targetMap.pack.cells.p[blockedPackCell] = null;
  const beforeFault = snapshotStateCollections(targetMap);
  assert.throws(() => createApplyStateBrushCommand([{
    gridCell: sample.capitalGridCell, before: sample.sourceStateId, after: sample.targetStateId
  }]).apply({map: targetMap}), /当前地图缺少可创建首都的城市数据/, "补都资料损坏时画笔应回滚");
  assert.deepEqual(snapshotStateCollections(targetMap), beforeFault, "失败画笔不得留下半套首都、归属或历史数据");
  targetMap.pack.cells.p[blockedPackCell] = originalPoint;
  history.execute(command, {map: targetMap});
  const applied = assertSingleStateCapital(targetMap, sample.sourceStateId);
  assert.deepEqual(
    [independentPackState.capital, independentPackState.capitalName, independentPackState.center, independentPackState.gridCenter],
    [sourceState.capital, sourceState.capitalName, sourceState.center, sourceState.gridCenter],
    "独立 politics / pack 国家镜像必须同步补建首都"
  );
  targetMap.regenerationLocks = {version: 1, entries: [{kind: "state", id: sample.sourceStateId}]};
  assert.equal(captureLockedRegenerationObjects(targetMap, "state").entries.some(entry => Number(entry.reference.id) === sample.sourceStateId), true, "补都后国家仍须可捕获锁");
  const roundTrip = parseMapDocument(stringifyMapDocument(createMapDocument(targetMap, targetMap.options))).map;
  assertSingleStateCapital(roundTrip, sample.sourceStateId);

  history.undo({map: targetMap});
  assert.equal(targetMap.settlements.cities.length, before.cityCount, "撤销须移除补建城市");
  assert.equal(targetMap.pack.burgs.length, before.burgCount, "撤销须移除补建 burg");
  assert.deepEqual(
    [sourceState.capital, sourceState.capitalName, sourceState.center, sourceState.gridCenter, independentPackState.capital, independentPackState.capitalName, independentPackState.center, independentPackState.gridCenter],
    [before.capital, before.capitalName, before.center, before.gridCenter, before.packCapital, before.packCapitalName, before.packCenter, before.packGridCenter],
    "撤销必须分别恢复 politics / pack 原首都锚点"
  );
  history.redo({map: targetMap});
  assert.deepEqual(assertSingleStateCapital(targetMap, sample.sourceStateId), applied, "重做必须稳定复用补建首都");
  return {...sample, ...applied, history: history.getStats()};
}

function findBrushCapitalSample(targetMap) {
  for (const state of targetMap.politics.states || []) {
    const sourceStateId = Number(state?.i ?? state?.id);
    if (!state || state.removed || !sourceStateId || !state.capital) continue;
    const capitalCity = (targetMap.settlements.cities || []).find(city => city?.burgId === state.capital);
    if (!capitalCity) continue;
    const remainingLand = Array.from(targetMap.pack.cells.i).filter(cell => Number(targetMap.pack.cells.state[cell]) === sourceStateId && targetMap.pack.cells.h[cell] >= 20 && Number(targetMap.pack.cells.g[cell]) !== capitalCity.cell);
    if (!remainingLand.length) continue;
    const targetStateId = Number((targetMap.politics.states || []).find(other => other && !other.removed && Number(other.i ?? other.id) > 0 && Number(other.i ?? other.id) !== sourceStateId)?.i || 0);
    if (!targetStateId) continue;
    return {sourceStateId, targetStateId, capitalCityId: capitalCity.id, capitalGridCell: capitalCity.cell};
  }
  throw new Error("固定 5k 地图找不到可刷走且仍保留陆地的首都样本");
}

function assertSingleStateCapital(targetMap, stateId) {
  const state = targetMap.politics.states[stateId];
  assert.ok(Number(state.capital) > 0, "仍有领土的国家必须补建首都");
  const city = targetMap.settlements.cities.find(item => item?.burgId === state.capital);
  const burg = targetMap.pack.burgs[state.capital];
  assert.ok(city && burg && city.capital && burg.capital, "国家、城市与 burg 首都标记必须一致");
  assert.equal(city.state, stateId);
  assert.equal(burg.state, stateId);
  assert.equal(Number(targetMap.pack.cells.state[burg.cell]), stateId);
  assert.equal(targetMap.settlements.cities.filter(item => item?.state === stateId && item.capital).length, 1, "同国首都城市必须唯一");
  assert.equal(targetMap.pack.burgs.filter(item => item?.state === stateId && item.capital).length, 1, "同国首都 burg 必须唯一");
  assert.equal(targetMap.pack.states[stateId].capital, state.capital, "pack 国家镜像须一致");
  return {capital: state.capital, center: state.center, gridCenter: state.gridCenter};
}

function verifyBrushColorAndCapitalRepair(targetMap, newStateId) {
  const newState = targetMap.politics.states[newStateId];
  const neighborId = newState.neighbors.find(id => targetMap.politics.states[id]?.cells > 2);
  assert.ok(neighborId, "新国应有可涂抹的相邻旧国");
  const neighbor = targetMap.politics.states[neighborId];
  const borderCell = Array.from(targetMap.grid.cells.i).find(cell => Number(targetMap.grid.cells.state[cell]) === neighborId
    && packCellsForGrid(targetMap, cell).length
    && (targetMap.grid.cells.c?.[cell] || []).some(other => Number(targetMap.grid.cells.state[other]) === newStateId));
  assert.ok(Number.isInteger(borderCell), "应找到新旧国家接壤的画笔落点");
  const duplicateCity = targetMap.settlements.cities.find(city => city?.state === neighborId && city.burgId !== neighbor.capital);
  assert.ok(duplicateCity, "相邻旧国应有可用于重复首都兜底的城镇");
  duplicateCity.capital = true;
  targetMap.pack.burgs[duplicateCity.burgId].capital = 1;
  newState.color = neighbor.color;
  targetMap.pack.states[newStateId].color = neighbor.color;
  const before = snapshotStateCollections(targetMap);
  const history = new EditHistory();
  const command = createApplyStateBrushCommand([{gridCell: borderCell, before: neighborId, after: newStateId}], {label: "回归：接壤撞色与重复首都"});
  history.execute(command, {map: targetMap});
  assert.notEqual(newState.color.toLowerCase(), neighbor.color.toLowerCase(), "画笔产生接壤时应修复同色国家");
  assert.equal(targetMap.pack.states[newStateId].color, newState.color, "画笔改色应同步 pack 国家镜像");
  assert.equal(targetMap.settlements.cities.filter(city => city?.state === neighborId && city.capital).length, 1, "画笔后旧国首都城市必须唯一");
  assert.equal(targetMap.pack.burgs.filter(burg => burg?.state === neighborId && burg.capital).length, 1, "画笔后旧国首都 burg 必须唯一");
  assert.ok(command.effects.derived.includes("state-color") && command.effects.derived.includes("point-layers"), "改色和首都图标须进入正式刷新路径");
  const after = snapshotStateCollections(targetMap);
  history.undo({map: targetMap});
  assert.deepEqual(snapshotStateCollections(targetMap), before, "撤销应恢复原有颜色与重复标记");
  history.redo({map: targetMap});
  const redone = snapshotStateCollections(targetMap);
  delete after.stale?.updatedAt;
  delete redone.stale?.updatedAt;
  assert.deepEqual(redone, after, "重做应稳定恢复相邻配色与唯一首都");
  return {newStateId, neighborId, borderCell, color: newState.color, history: history.getStats()};
}

function verifyPreparedStateBrush(source) {
  const prepared = structuredClone(source);
  const reference = structuredClone(source);
  const changes = Array.from(source.grid.cells.i)
    .filter(id => source.grid.cells.h[id] >= 20 && source.grid.cells.state[id] > 1)
    .slice(0, 120).map(gridCell => ({gridCell, before: source.grid.cells.state[gridCell], after: 1}));
  assert.ok(changes.length > 20);
  const preparation = createStateBrushPreparation(prepared);
  const originals = new Map();
  for (let i = 0; i < changes.length; i += 10) {
    const stamp = changes.slice(i, i + 10);
    preparation.advance();
    applyStateBrushPreview(prepared, stamp, originals);
    preparation.record(stamp, originals);
  }
  assert.deepEqual(prepared.pack.cells.province, reference.pack.cells.province, "预读省份不得改变画笔期间的省份事实");
  const direct = createApplyStateBrushCommand(changes);
  const staged = createApplyStateBrushCommand(changes, {boundaryScan: preparation, originalPackStates: originals});
  for (const action of ["apply", "revert", "apply"]) {
    direct[action]({map: reference});
    staged[action]({map: prepared});
    const actual = snapshotStateCollections(prepared), expected = snapshotStateCollections(reference);
    if (expected.stale?.updatedAt) {
      assert.ok(Number.isFinite(Date.parse(actual.stale.updatedAt)));
      delete actual.stale.updatedAt;
      delete expected.stale.updatedAt;
    }
    assert.deepEqual(actual, expected, "分笔预读与整笔事务的全部归属和统计须一致");
  }
}

async function verifyStateCreationAndMirror(source) {
  const sample = structuredClone(source);
  const {grid, pack} = sample;
  // 真实种子中两个编号空间的第 10 块分别为水域和陆地。
  assert.equal(grid.cells.pack[1830], 1056);
  assert.equal(pack.cells.g[1056], 1830);
  assert.equal(pack.features[pack.cells.f[1056]].land, true);
  assert.equal(sample.features.features[pack.cells.f[1056]].land, false);
  assert.equal(inspectStateCreation(sample, 1830).packCell, 1056);
  sample.pack.politicsMetadata = structuredClone(sample.politics.metadata);
  sample.pack.routes = structuredClone(sample.pack.routes).reverse();
  const replica = structuredClone(sample);
  let checksum = await computeCanonicalMapReplicaChecksum(sample);
  let revision = 0;
  for (const command of [createAddStateAtCellCommand(1830), createDeleteStateCommand(1)]) {
    const before = snapshotStateCollections(sample);
    let after;
    for (const action of ["apply", "revert", "apply"]) {
      command[action]({map: sample});
      const patch = await createCommandMapReplicaPatch({
        map: sample, command, mapIdentity: "state-collection", baseRevision: revision,
        targetRevision: ++revision, baseChecksum: checksum
      });
      applyMapReplicaPatch(replica, patch);
      checksum = patch.targetChecksum;
      for (const section of ["grid", "pack", "politics", "settlements", "summary", "metadata"]) {
        assert.deepEqual(replica[section], sample[section], "国家操作后计算副本的 " + section + " 必须一致");
      }
      if (action === "revert") {
        assert.deepEqual(snapshotStateCollections(sample), before);
        continue;
      }
      const {checksum: sum, ...payload} = sample.summary;
      assert.equal(sum, stableHash(JSON.stringify(payload)));
      assert.equal(sample.metadata.checksum, sum);
      assert.equal(sample.summary.politics.stateCount, sample.politics.states.filter(s => s?.i && !s.removed).length);
      assert.equal(sample.summary.politics.provinceCount, sample.politics.provinces.filter(p => p?.i && !p.removed).length);
      assert.equal(sample.pack.politicsMetadata.states, sample.summary.politics.stateCount);
      assert.equal(sample.summary.settlements.cityCount, sample.settlements.cities.filter(c => c && !c.removed).length);
      if (sample.politics.states[1]) {
        const {cityId, burgId} = command.getResult();
        const city = sample.settlements.cities[cityId];
        assert.deepEqual([city.cell, city.packCell, pack.burgs[burgId].cell], [1830, 1056, 1056]);
        assert.ok(city.provincial && pack.burgs[burgId].provincial);
      } else {
        const rows = patch.writes.filter(w => w.path.endsWith(".routes"));
        assert.deepEqual(rows.map(row => row.path).sort(), ["pack.routes", "settlements.routes"]);
        assert.ok(rows.every(row => row.mode === "ranges"), "道路角色只写入关联行");
      }
      if (after) assert.deepEqual(snapshotStateCollections(sample), after);
      else after = snapshotStateCollections(sample);
    }
  }
}

function verifyNeutralAnchor(source) {
  const map = structuredClone(source);
  const {grid, pack} = map;
  // 模拟刚抬升、尚无可用陆地 Pack 的零人口中立格，直接索引还指向别国。
  assert.equal(grid.cells.state[643], 0);
  assert.ok(grid.cells.h[643] < 20);
  grid.cells.h[643] = 22;
  grid.cells.pop[643] = 0;
  grid.cells.f[643] = grid.cells.f[642];
  const foreign = pack.cells.i.find(i => pack.cells.h[i] >= 20 && pack.cells.state[i] > 0);
  const owner = pack.cells.state[foreign];
  grid.cells.pack[643] = foreign;
  const before = snapshotStateCollections(map);
  assert.equal(inspectStateCreation(map, 643).packCell, 71);
  const command = createAddStateAtCellCommand(643);
  command.apply({map});
  const {stateId, provinceId, cityId} = command.getResult();
  const restored = parseMapDocument(stringifyMapDocument(createMapDocument(map, map.options))).map;
  const capital = restored.settlements.cities[cityId];
  assert.deepEqual([capital.cell, capital.packCell, restored.pack.cells.g[capital.packCell]], [642, 71, 642]);
  assert.equal(restored.politics.states[stateId].gridCenter, 642);
  assert.equal(restored.politics.provinces[provinceId].gridCenter, 642);
  assert.equal(restored.grid.cells.state[643], stateId);
  assert.equal(restored.pack.cells.state[foreign], owner);
  command.revert({map});
  assert.deepEqual(snapshotStateCollections(map), before);
  const failure = createAddStateAtCellCommand(643, {faultInjector() { throw new Error("拒绝提交"); }});
  assert.throws(() => failure.apply({map}), /拒绝提交/);
  assert.deepEqual(snapshotStateCollections(map), before);
}

function snapshotStateCollections(targetMap) {
  return clone({
    states: targetMap.politics.states,
    packStates: targetMap.pack.states,
    provinces: targetMap.politics.provinces,
    packProvinces: targetMap.pack.provinces,
    gridState: targetMap.grid.cells.state,
    gridProvince: targetMap.grid.cells.province,
    gridBurg: targetMap.grid.cells.burg,
    packState: targetMap.pack.cells.state,
    packProvince: targetMap.pack.cells.province,
    packBurg: targetMap.pack.cells.burg,
    burgs: targetMap.pack.burgs,
    cities: targetMap.settlements.cities,
    settlementMetadata: targetMap.settlements.metadata,
    politicsMetadata: targetMap.politics.metadata,
    packMetadata: targetMap.pack.politicsMetadata,
    summary: targetMap.summary,
    checksum: targetMap.metadata.checksum,
    routes: targetMap.settlements.routes,
    packRoutes: targetMap.pack.routes,
    stale: targetMap.metadata.derivedStale
  });
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}
