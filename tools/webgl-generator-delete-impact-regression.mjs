import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {isDeepStrictEqual} from "node:util";
import {gzipSync} from "node:zlib";
import {stableHash} from "../app/webgl-generator/src/generator/random.js";
import {createMapDocument, createMapFeatureGeoJson, parseBinaryMapDocumentPayload} from "../app/webgl-generator/src/runtime/map-file-io.js";
import {encodeWebfmgV3Document} from "../app/webgl-generator/src/runtime/webfmg-v3-container.js";
import {inspectRemainingRuleAction, REMAINING_RULE_ACTION} from "../app/webgl-generator/src/runtime/remaining-rule-inspectors.js";

import {createDeleteBatchCommand, inspectDeleteImpact, requestDeleteConfirmation} from "../app/webgl-generator/src/runtime/delete-impact.js";
import {EditHistory} from "../app/webgl-generator/src/runtime/edit-history.js";
import {OBJECT_KIND} from "../app/webgl-generator/src/runtime/object-kinds.js";
import {objectNoteId, restoreObjectNote} from "../app/webgl-generator/src/runtime/object-notes.js";
import {createDeleteRouteCommand} from "../app/webgl-generator/src/runtime/route-edit-commands.js";
import {createAddProvinceAtCellCommand, createDeleteProvinceCommand} from "../app/webgl-generator/src/runtime/province-edit-commands.js";
import {buildObjectPickingIndex, refreshNonRoutePickingIndexPreservingRoutes} from "../app/webgl-generator/src/renderer/picking.js";
import {createAddCityAtCellCommand, createDeleteCityCommand, createSyncCityOwnerToCellCommand, inspectCityCreation} from "../app/webgl-generator/src/runtime/city-edit-commands.js";
import {createCommandMapReplicaPatch} from "../app/webgl-generator/src/runtime/map-replica-command-patch.js";
import {computeCanonicalMapReplicaChecksum} from "../app/webgl-generator/src/runtime/map-replica-checksum.js";
import {applyMapReplicaPatch} from "../app/webgl-generator/src/runtime/map-replica-journal.js";

await checkProvinceDeletion();
await checkLegacyProvinceLinks();

async function checkLegacyProvinceLinks() {
  const bytes = await readFile(new URL("./fixtures/webgl-map-v2-playable-legacy-notes.webfmg", import.meta.url));
  const original = (await parseBinaryMapDocumentPayload(null, bytes)).map;
  const reopen = async map => (await parseBinaryMapDocumentPayload(null,
    gzipSync(encodeWebfmgV3Document(createMapDocument(map, map.options))))).map;
  await checkLegacyCityLinks(original, reopen);
  await checkLegacyProvinceCreation(original, reopen);
  for (const [id, routeIds, markerIds] of [[19,[83,84,87],[]], [132,[72,235],[]], [171,[230,239,242],[0]], [34,[30,165],[1]]]) {
    const map = structuredClone(original);
    const history = new EditHistory();
    const {dependencies} = inspectDeleteImpact(map, "province", [id]);
    assert.deepEqual([dependencies.routes, dependencies.markers], [routeIds.length, markerIds.length]);
    const batch = faultInjector => createDeleteBatchCommand({kind: "province", ids: [id],
      createCommand: i => createDeleteProvinceCommand(i, {faultInjector})});
    assert.throws(() => history.execute(batch(() => {throw Error("回滚");}), {map}), /回滚/);
    assert.ok(isDeepStrictEqual(original, map), "删除失败后仍有变化");
    const command = history.execute(batch(), {map});
    const rows = command.getReplicaRows();
    for (const key of ["settlements.routes", "pack.routes"]) assert.deepEqual(rows[key], routeIds);
    for (const key of ["markers.markers", "pack.markers"]) assert.deepEqual(rows[key] || [], markerIds);
    for (const index of routeIds) {
      const route = map.settlements.routes[index];
      const from = map.settlements.cities[route.from], to = map.settlements.cities[route.to];
      const priority = from?.capital || to?.capital ? "national" : from?.provincial || to?.provincial ? "provincial" : "ordinary";
      for (const row of [route, map.pack.routes[index]]) {
        assert.notEqual(row.province, id);
        assert.deepEqual([row.fromProvincial, row.toProvincial, row.administrativePriority],
          [Boolean(from?.provincial), Boolean(to?.provincial), priority]);
      }
    }
    for (const index of markerIds) {
      const expected = structuredClone(original.markers.markers[index]);
      expected.data.province = 0;
      assert.deepEqual(map.markers.markers[index], expected);
      assert.deepEqual(map.pack.markers[index], expected);
    }
    if (id === 34) assert.deepEqual([map.pack.metadata.markerResourceEconomy, map.economy.metadata.markerEconomy,
      map.summary.economy.markerEconomy].map(meta => meta.provincesWithResources), [4,4,4]);
    const {checksum, ...summary} = map.summary;
    assert.equal(checksum, stableHash(JSON.stringify(summary)));
    assert.equal(createMapDocument(map, map.options).metadata.checksum, checksum);
    const deleted = structuredClone(map);
    history.undo({map});
    assert.ok(isDeepStrictEqual(original, map), "撤销后旧图数据应逐字段还原");
    history.redo({map});
    assert.ok(isDeepStrictEqual(deleted, map), "重做应重现所有关联字段");
    const reopened = await reopen(map);
    assert.equal(reopened.metadata.checksum, checksum);
    assert.equal(reopened.summary.checksum, checksum);
    const geo = createMapFeatureGeoJson(reopened, {layers: {city: false, river: false, zone: false}});
    assert.ok(!geo.features.some(f => f.properties.province === id));
    if (id === 132) {
      map.pack.cells.province[1238] = id;
      map.pack.provinces[id] = map.politics.provinces[id] = null;
      const missing = await reopen(map);
      assert.equal(inspectRemainingRuleAction(missing, REMAINING_RULE_ACTION.CITY_OWNER_SYNC, {cityId: 206}).allowed, false);
      const sync = createSyncCityOwnerToCellCommand(206);
      assert.ok(sync.isNoop({map: missing}));
      assert.throws(() => sync.apply({map: missing}), /缺少可同步/);
      assert.deepEqual([missing.settlements.cities[206].province, missing.pack.burgs[210].province], [0,0]);
    }
  }
}

async function checkLegacyProvinceCreation(original, reopen) {
  for (const [cell, oldId, oldBurg, newBurg] of [[6545, 61, 238, 110], [1259, 14, 71, 0], [1505, 19, 129, 129]]) {
    const map = structuredClone(original), history = new EditHistory();
    assert.equal(map.politics.provinces[oldId].burg, oldBurg);
    const index = cell === 6545 ? buildObjectPickingIndex(map) : null;
    const retained = [map.settlements.cities, map.pack.burgs, map.politics.states, map.pack.states];
    const cmd = history.execute(createAddProvinceAtCellCommand(cell), {map});
    assert.ok(cmd.effects.brushProvinceIds.includes(oldId));
    assert.ok(cmd.effects.brushProvinceIds.includes(cmd.getResult().provinceId));
    assert.equal(history.getStats().undo, 1);
    const id = cmd.getResult().provinceId;
    const check = value => {
      assert.equal(value.grid.cells.province[cell], id);
      for (const table of [value.pack.provinces, value.politics.provinces]) {
        assert.equal(table[id].burg, newBurg);
        assert.notEqual(table[oldId].burg, oldBurg);
        for (const i of [id, oldId]) {
          const p = table[i], b = value.pack.burgs[p.burg];
          const elected = value.settlements.cities.filter(c => c && !c.removed && c.province === i && c.provincial);
          assert.deepEqual(elected.map(c => c.burgId), p.burg ? [p.burg] : []);
          if (p.burg) {
            assert.ok(b.provincial);
            assert.equal(b.province, i);
            assert.equal(p.center, b.cell);
          }
        }
      }
      const displaced = value.pack.burgs[oldBurg];
      assert.equal(displaced.province, id);
      assert.equal(Boolean(displaced.provincial), oldBurg === newBurg);
      assert.equal(value.summary.politics.provinceCount, original.summary.politics.provinceCount + 1);
      assert.equal(value.metadata.checksum, value.summary.checksum);
    };
    check(map);
    const after = structuredClone(map);
    if (cell === 6545) {
      const replica = structuredClone(original);
      const verify = async baseRevision => {
        assert.equal(cmd.effects.pointsOnlyPicking, true);
        assert.ok(refreshNonRoutePickingIndexPreservingRoutes(index, map, {preserveRivers: true}));
        for (const bucket of index.buckets.values()) {
          for (const city of bucket.cities) assert.equal(city, map.settlements.cities[city.id]);
          for (const segment of bucket.routeSegments) assert.equal(segment.route, map.settlements.routes[segment.route.id]);
        }
        assert.ok(isDeepStrictEqual(index, buildObjectPickingIndex(map)), "局部更新与完整拾取索引不一致");
        const baseChecksum = await computeCanonicalMapReplicaChecksum(replica, {revision: baseRevision});
        const patch = await createCommandMapReplicaPatch({map, command: cmd, mapIdentity: "province", baseChecksum, baseRevision, targetRevision: baseRevision + 1});
        applyMapReplicaPatch(replica, patch);
        assert.ok(isDeepStrictEqual(map, replica), "新增省份后计算副本与地图不一致");
      };
      await verify(0);
      history.undo({map});
      await verify(1);
      history.redo({map});
      await verify(2);
      check(await reopen(map));
    }
    history.undo({map});
    assert.ok(isDeepStrictEqual(original, map), "撤销新增省份没有还原省会与统计");
    for (const [i, table] of [map.settlements.cities, map.pack.burgs, map.politics.states, map.pack.states].entries()) {
      assert.equal(table, retained[i], "建省撤销不应替换其它对象表");
    }
    history.redo({map});
    assert.ok(isDeepStrictEqual(after, map), "重做新增省份没有精确复现");
  }
}

async function checkLegacyCityLinks(original, reopen) {
  const map = structuredClone(original), replica = structuredClone(original);
  const history = new EditHistory();
  const city = map.settlements.cities[0];
  const preview = inspectDeleteImpact(map, "city", [0]);
  assert.equal(city.burgId, 1);
  assert.deepEqual([preview.dependencies.routeEndpoints, preview.dependencies.marketCenters, preview.dependencies.trades], [2, 1, 18]);
  const command = history.execute(createDeleteBatchCommand({kind: "city", ids: [0], createCommand: createDeleteCityCommand}), {map});
  assert.equal(history.getStats().undo, 1);
  const verify = async (cmd, baseRevision) => {
    const baseChecksum = await computeCanonicalMapReplicaChecksum(replica, {revision: baseRevision});
    const patch = await createCommandMapReplicaPatch({map, command: cmd, mapIdentity: "city", baseChecksum, baseRevision, targetRevision: baseRevision + 1});
    applyMapReplicaPatch(replica, patch);
    assert.ok(isDeepStrictEqual(map, replica), "城市操作后计算副本与地图不一致");
  };
  await verify(command, 0);
  const check = value => {
    assert.equal(value.grid.cells.burg[city.cell], -1);
    assert.equal(value.pack.cells.burg[city.packCell], 0);
    assert.equal(value.settlements.metadata.cities, 730);
    assert.equal(value.summary.settlements.cityCount, 730);
    for (const table of [value.pack, value.politics]) {
      const state = table.states[city.state], province = table.provinces[city.province];
      for (const [owner, key, role] of [[state, "capital", "capital"], [province, "burg", "provincial"]]) {
        assert.notEqual(owner[key], 1);
        if (!owner[key]) continue;
        const burg = value.pack.burgs[owner[key]];
        assert.equal(owner.center, burg.cell);
        assert.ok(burg[role] && value.settlements.cities[burg.cityId][role]);
      }
    }
    for (const id of [18, 19]) {
      const old = original.settlements.routes.find(route => route.id === id);
      const route = value.settlements.routes.find(row => row.id === id);
      const side = old.from === 0 ? "from" : "to";
      assert.deepEqual(route.points, old.points);
      for (const row of [route, value.pack.routes[id]]) assert.equal(row[side], -1);
    }
    for (const table of [value.pack, value.economy]) {
      assert.equal(table.deals.filter(Boolean).length, 13400);
      assert.ok(table.deals.every(d => !d || !(d.sellerType === "burg" && d.seller === 1 || d.buyerType === "burg" && d.buyer === 1)));
      assert.equal(table.markets[17].centerBurgId, map.pack.markets[17].centerBurgId);
      assert.notEqual(table.markets[17].centerBurgId, 1);
    }
  };
  check(map);
  const geo = createMapFeatureGeoJson(map, {layers: {state: false, province: false, river: false, route: false, zone: false, marker: false}});
  assert.equal(geo.properties.cities, 730);
  assert.equal(geo.features.length, 730);
  assert.ok(!geo.features.some(item => item.id === "city-0"));
  const deleted = structuredClone(map);
  history.undo({map});
  assert.ok(isDeepStrictEqual(map, original));
  await verify(command, 1);
  history.redo({map});
  assert.ok(isDeepStrictEqual(map, deleted));
  await verify(command, 2);
  check(await reopen(map));
  const cell = map.grid.cells.i.find(i => inspectCityCreation(map, i).valid && map.grid.cells.burg[i] === -1);
  assert.throws(() => history.execute(createAddCityAtCellCommand(cell, {faultInjector() {throw Error("回滚新增");}}), {map}), /回滚新增/);
  assert.ok(isDeepStrictEqual(map, deleted));
  const added = history.execute(createAddCityAtCellCommand(cell), {map});
  const created = added.getResult();
  assert.equal(map.grid.cells.burg[cell], created.cityId);
  assert.equal(map.pack.cells.burg[created.packCell], created.burgId);
  await verify(added, 3);
  history.undo({map});
  await verify(added, 4);
  assert.ok(isDeepStrictEqual(map, deleted));

  const shared = structuredClone(original);
  const other = shared.settlements.cities[1];
  other.cell = city.cell;
  other.packCell = shared.pack.burgs[other.burgId].cell = city.packCell;
  createDeleteCityCommand(0).apply({map: shared});
  assert.equal(shared.grid.cells.burg[city.cell], other.id);
  assert.equal(shared.pack.cells.burg[city.packCell], other.burgId);
}

async function checkProvinceDeletion() {
  for (const [grid, pack] of [[[0,2,1],[2,1,0]], [[1,2,0],[2,0,1]], [[0,2,0],[2,1,1]], [[1,2,1],[2,0,0]], [[0,2,0],[2,0,0]]]) {
    const empty = !grid.includes(1) && !pack.includes(1);
    const provinces = [null, {id: 1, name: "删除", burg: empty ? 0 : 1, neighbors: [2]},
      {id: 2, name: "邻省", burg: 2, neighbors: [1,3], pole: [41,7]}, {id: 3, name: "孤省", neighbors: [99]}];
    const states = [null, {id: 1, provinces: [2,1,3]}, {id: 2, provinces: [99]}];
    const map = {
      politics: {provinces, states, metadata: {provinces: 3, provinceNames: ["删除", "邻省", "孤省"]}},
      grid: {cells: {province: Uint16Array.from(grid)}},
      pack: {provinces: structuredClone(provinces), states: structuredClone(states), politicsMetadata: {provinces: 3},
        cells: {province: Uint16Array.from(pack), g: [0,2,1], state: [1,1,1]},
        burgs: [null, empty ? null : {i: 1, province: 1, provincial: true}, {i: 2, province: 2, provincial: true},
          empty ? null : {i: 3, provincial: true}]},
      settlements: {metadata: {}, cities: [empty ? null : {id: 0, burgId: 1, packCell: 2, province: 1, provincial: false},
        {id: 1, burgId: 2, packCell: 0, cell: 0, province: 2, provincial: true},
        empty ? null : {id: 2, burgId: 3, province: 1}]},
      summary: {politics: {provinces: grid, provinceCount: 3}, checksum: "old"}
    };
    if (grid[2] === 1 && pack[1] === 1) {
      map.pack.provinces = provinces;
      map.pack.states = states;
    }
    map.metadata = {checksum: "old"};
    if (!empty) {
      map.settlements.routes = [{id: 7, province: 1, from: 1, to: 0, fromProvincial: true, toProvincial: true}];
      map.pack.routes = [{i: 7, province: 1}];
      map.markers = {markers: [{id: 8, data: {province: 1, title: "旧标记"}}]};
      map.pack.markers = structuredClone(map.markers.markers);
    }
    const before = structuredClone(map);
    const {dependencies} = inspectDeleteImpact(map, "province", [1]);
    assert.equal(dependencies.gridCells, grid.filter(n => n === 1).length);
    assert.equal(dependencies.packCells, pack.filter(n => n === 1).length);
    assert.equal(dependencies.cities, empty ? 0 : 2);
    assert.deepEqual([dependencies.routes, dependencies.markers], empty ? [0,0] : [1,1]);
    const history = new EditHistory();
    const batch = faultInjector => createDeleteBatchCommand({kind: "province", ids: [1],
      createCommand: id => createDeleteProvinceCommand(id, {faultInjector})});
    assert.throws(() => history.execute(batch(() => { throw Error("回滚"); }), {map}), /回滚/);
    assert.deepEqual(map, before);
    assert.equal(history.getStats().undo, 0);
    const command = history.execute(batch(), {map});
    const replica = structuredClone(before);
    async function verifyReplica(baseRevision) {
      const baseChecksum = await computeCanonicalMapReplicaChecksum(replica, {revision: baseRevision});
      const patch = await createCommandMapReplicaPatch({map, command, mapIdentity: "delete", baseChecksum,
        baseRevision, targetRevision: baseRevision + 1});
      applyMapReplicaPatch(replica, patch);
      assert.deepEqual(replica, map);
    }
    await verifyReplica(0);
    assert.equal(inspectDeleteImpact(map, "province", [1]).valid, false);
    assert.equal(command.effects.derived.includes("political-boundaries"), grid.includes(1));
    assert.equal(command.effects.derived.includes("cell-colors"), grid.includes(1));
    assert.equal(command.effects.derived.includes("point-layers"), !empty);
    assert.equal(history.getStats().undo, 1);
    for (const [layer, column] of [["pack",pack], ["grid",grid]]) {
      assert.deepEqual([...map[layer].cells.province], column.map(n => n === 1 ? 0 : n));
    }
    for (const section of [map.politics, map.pack]) {
      assert.equal(section.provinces[1].burg, 0);
      assert.deepEqual(section.provinces[2].neighbors, [3]);
      assert.deepEqual(section.provinces[3].neighbors, [99]);
      assert.deepEqual(section.states[1].provinces, [2,3]);
      assert.deepEqual(section.states[2].provinces, [99]);
    }
    assert.equal(map.summary.politics.provinceCount, 2);
    assert.deepEqual(map.politics.metadata.provinceNames, ["邻省", "孤省"]);
    assert.equal(map.pack.politicsMetadata.provinces, 2);
    assert.deepEqual(map.settlements.cities[1], before.settlements.cities[1]);
    assert.deepEqual(map.pack.burgs[2], before.pack.burgs[2]);
    if (!empty) {
      assert.equal(map.settlements.cities[0].province, 0);
      assert.equal(map.pack.burgs[1].provincial, false);
      for (const route of [map.settlements.routes[0], map.pack.routes[0]]) {
        assert.deepEqual([route.province, route.fromProvincial, route.toProvincial, route.administrativePriority], [0, true, false, "provincial"]);
      }
      assert.deepEqual(map.pack.burgs[3], {i: 3, provincial: false});
      assert.equal(map.settlements.metadata.provincialCapitals, 1);
    }
    const deleted = structuredClone(map);
    history.undo({map});
    await verifyReplica(1);
    assert.deepEqual(map, before);
    history.redo({map});
    await verifyReplica(2);
    assert.deepEqual(map, deleted);
    if (empty) continue;
    // 模拟旧版删除留下的 Pack 悬挂归属，城镇和城市省会标记不同。
    map.pack.cells.province[2] = 1;
    map.pack.burgs[1].provincial = true;
    const sync = createSyncCityOwnerToCellCommand(0);
    assert.ok(sync.isNoop({map}));
    assert.throws(() => sync.apply({map}), /缺少可同步/);
    assert.equal(map.settlements.cities[0].province, 0);
    map.pack.cells.province[2] = 2;
    map.pack.burgs[1].provincial = false;
    history.execute(createSyncCityOwnerToCellCommand(0), {map});
    assert.equal(map.settlements.cities[0].province, 2);
    assert.equal(map.pack.burgs[1].province, 2);
  }
}

const riverMap = createRiverPreviewFixture();
const riverBefore = JSON.stringify(riverMap);
const cancelledHistory = new EditHistory();
const cancelledHistoryBefore = cancelledHistory.getStats();
const riverPreview = inspectDeleteImpact(riverMap, OBJECT_KIND.RIVER, [2, 99, "bad", 2]);
assert.deepEqual(riverPreview.validIds, [2]);
assert.deepEqual(riverPreview.deleteIds, [2, 3]);
assert.deepEqual(riverPreview.cascadeIds, [3]);
assert.equal(riverPreview.dependencies.tributaries, 1);
assert.equal(riverPreview.dependencies.lakeReferences, 3);
assert.equal(riverPreview.dependencies.notes, 2);
assert.equal(riverPreview.skipped.length, 3);
assert(riverPreview.requiresConfirm && riverPreview.summary.includes("支流 1") && riverPreview.confirmationMessage.includes("#2、#3"));

let confirmationText = "";
assert.equal(requestDeleteConfirmation(riverPreview, message => (confirmationText = message, false)), false, "取消确认必须阻止删除");
assert.equal(confirmationText, riverPreview.confirmationMessage);
assert.equal(JSON.stringify(riverMap), riverBefore, "预检与取消确认不得改变地图");
assert.deepEqual(cancelledHistory.getStats(), cancelledHistoryBefore, "取消确认不得写入编辑历史");

const statePreview = inspectDeleteImpact(createStatePreviewFixture(), OBJECT_KIND.STATE, [1]);
assert.deepEqual(statePreview.dependencies, {
  packCells: 2,
  gridCells: 2,
  provinces: 1,
  cities: 1,
  regiments: 1,
  notes: 1
});
assert(!statePreview.requiresConfirm && statePreview.summary.includes("省份 1") && statePreview.summary.includes("军团 1"));

const routeMap = createRouteFixture();
const routeBefore = snapshotRouteMap(routeMap);
const lowImpactRouteMap = createRouteFixture({withNotes: false});
const lowImpactRoutePreview = inspectDeleteImpact(lowImpactRouteMap, OBJECT_KIND.ROUTE, [1]);
assert.equal(lowImpactRoutePreview.dependencies.routeSegments, 1, "路线预检应继续报告自身线段");
assert.equal(lowImpactRoutePreview.dependencies.routeCells, 2, "路线预检应继续报告自身 cells");
assert.equal(lowImpactRoutePreview.requiresConfirm, false, "无外部依赖的单路线删除不得升级为确认");
assert.equal(lowImpactRoutePreview.impactLevel, "low", "无外部依赖的单路线删除必须保持 low");
const notedRoutePreview = inspectDeleteImpact(routeMap, OBJECT_KIND.ROUTE, [1]);
assert.equal(notedRoutePreview.dependencies.notes, 1, "带备注路线必须报告外部依赖");
assert.equal(notedRoutePreview.requiresConfirm, true, "带备注路线删除必须要求确认");
const batchRoutePreview = inspectDeleteImpact(lowImpactRouteMap, OBJECT_KIND.ROUTE, [1, 2]);
assert.equal(batchRoutePreview.requiresConfirm, true, "批量路线删除必须要求确认");
const history = new EditHistory();
const batch = createDeleteBatchCommand({
  kind: OBJECT_KIND.ROUTE,
  ids: [1, 999, 2, "bad"],
  createCommand: id => createDeleteRouteCommand(id),
  label: "批量删除路线"
});
history.execute(batch, {map: routeMap});
assert.deepEqual(routeMap.settlements.routes, [], "批量路线删除没有移除两个有效对象");
assert.equal(routeMap.notes.notes.length, 0, "批量路线删除没有清理备注");
assert.equal(history.getStats().undo, 1, "批量删除必须只形成一条历史");
assert.deepEqual(batch.getResult(), {
  requested: 4,
  succeeded: 2,
  deleted: 2,
  deletedIds: [1, 2],
  skipped: [
    {id: "bad", code: "invalid-id", reason: "id 不是有效整数"},
    {id: 999, code: "not-found", reason: "对象不存在或已被同批级联删除"}
  ],
  failed: [],
  subresults: [{id: 1, result: null}, {id: 2, result: null}]
});
history.undo({map: routeMap});
assert.deepEqual(snapshotRouteMap(routeMap), routeBefore, "一次撤销必须恢复批量删除的路线、备注和索引");
history.redo({map: routeMap});
assert.deepEqual(routeMap.settlements.routes, [], "重做必须复现批量删除");

const failureOptions = {seed: "delete-impact-failure"};
const failureMap = {items: [1, 2], options: failureOptions, nested: {value: "before"}};
const failureHistory = new EditHistory();
const failingBatch = createDeleteBatchCommand({
  kind: "fixture",
  ids: [1, 2],
  createCommand: id => fixtureDeleteCommand(id, {failAfterWrite: id === 2})
});
assert.throws(() => failureHistory.execute(failingBatch, {map: failureMap}), /fixture failure 2/);
assert.deepEqual(failureMap.items, [1, 2], "批次中途失败必须回滚此前已删对象");
assert.equal(failureMap.options, failureOptions, "批次中途失败必须保留 map.options 引用");
assert.deepEqual(failureMap.nested, {value: "before"}, "失败子命令先部分写入再抛错时必须恢复整图");
assert.equal(failureHistory.getStats().undo, 0, "失败批次不得进入历史");
assert.deepEqual(failingBatch.getResult().failed, [{id: 2, code: "delete-failed", reason: "fixture failure 2"}], "失败批次必须返回结构化失败摘要");

const appSource = await readFile(new URL("../app/webgl-generator/src/runtime/app.js", import.meta.url), "utf8");
const routeComponent = await readFile(new URL("../app/webgl-generator/src/ui/vue/components/RoutePanel.vue", import.meta.url), "utf8");
const riverComponent = await readFile(new URL("../app/webgl-generator/src/ui/vue/components/RiverPanel.vue", import.meta.url), "utf8");
const lakeComponent = await readFile(new URL("../app/webgl-generator/src/ui/vue/components/LakePanel.vue", import.meta.url), "utf8");
const deleteRunner = sourceBetween(appSource, "function executeDeleteWithPreflight", "function executeEditCommand");
assert.match(deleteRunner, /inspectDeleteImpact[\s\S]*?requestDeleteConfirmation[\s\S]*?createDeleteBatchCommand[\s\S]*?executeEditCommand/, "UI 删除必须按预检、确认、事务命令顺序执行");
assert.match(deleteRunner, /return \{executed: false, cancelled: true/, "取消确认必须在命令创建前返回结构化结果");
for (const kind of ["STATE", "PROVINCE", "CITY", "CULTURE", "RELIGION"]) {
  assert.match(appSource, new RegExp(`kind: OBJECT_KIND\\.${kind}[\\s\\S]{0,180}?executeDeleteWithPreflight|executeDeleteWithPreflight[\\s\\S]{0,180}?kind: OBJECT_KIND\\.${kind}`), `${kind} 高影响删除入口没有接入统一预检`);
}
for (const [label, source] of [["路线", routeComponent], ["河流", riverComponent], ["湖泊", lakeComponent]]) {
  assert.match(source, /delete-selected[\s\S]*?onDeleteMany/, `${label}面板缺少批量删除入口`);
}

console.log(JSON.stringify({
  riverDeleteIds: riverPreview.deleteIds,
  riverTributaries: riverPreview.dependencies.tributaries,
  riverSkipped: riverPreview.skipped,
  cancellationPreservedMap: JSON.stringify(riverMap) === riverBefore,
  cancellationPreservedHistory: cancelledHistory.getStats().undo === 0,
  stateDependencies: statePreview.dependencies,
  lowImpactRoute: {
    impactLevel: lowImpactRoutePreview.impactLevel,
    routeSegments: lowImpactRoutePreview.dependencies.routeSegments,
    routeCells: lowImpactRoutePreview.dependencies.routeCells
  },
  notedRouteRequiresConfirm: notedRoutePreview.requiresConfirm,
  batchRouteRequiresConfirm: batchRoutePreview.requiresConfirm,
  batchResult: batch.getResult(),
  singleTransaction: history.getStats().undo
}, null, 2));

function createRiverPreviewFixture() {
  const map = {
    rivers: {rivers: [
      {id: 1, parent: 0, basin: 1, cells: [0, 1]},
      {id: 2, parent: 1, basin: 1, cells: [2, 3]},
      {id: 3, parent: 2, basin: 1, cells: [4]},
      {id: 4, parent: 0, basin: 4, cells: [5]}
    ]},
    pack: {features: [null, {type: "lake", inlets: [2, 4], outlet: 3, river: 2}]},
    notes: {notes: [], metadata: {count: 0, pinned: 0}}
  };
  restoreObjectNote(map, note("river", 2));
  restoreObjectNote(map, note("river", 3));
  return map;
}

function createRouteFixture({withNotes = true} = {}) {
  const map = {
    settlements: {
      routes: [
        {id: 1, type: "road", points: [[0, 0], [1, 0]], packCells: [0, 1]},
        {id: 2, type: "trail", points: [[1, 0], [2, 0]], packCells: [1, 2]}
      ],
      metadata: {routes: 2, routeSegments: 2, routeResourceCells: 0, routeMarkerResourceCells: 0, routesWithResources: 0}
    },
    pack: {
      routes: [
        null,
        {i: 1, group: "roads", resourceCells: 0, markerResourceCells: 0, points: [[0, 0, 0], [1, 0, 1]]},
        {i: 2, group: "trails", resourceCells: 0, markerResourceCells: 0, points: [[1, 0, 1], [2, 0, 2]]}
      ],
      cells: {routes: {0: {1: 1}, 1: {0: 1, 2: 2}, 2: {1: 2}}}
    },
    notes: {notes: [], metadata: {count: 0, pinned: 0}}
  };
  if (withNotes) {
    restoreObjectNote(map, note("route", 1));
    restoreObjectNote(map, note("route", 2));
  }
  return map;
}

function createStatePreviewFixture() {
  const map = {
    politics: {
      states: [null, {id: 1, name: "测试国", military: [{i: 0}]}],
      provinces: [null, {id: 1, state: 1}]
    },
    society: {cultures: [null], religions: [null]},
    settlements: {cities: [null, {id: 1, state: 1}]},
    grid: {cells: {state: [1, 1, 0]}},
    pack: {cells: {state: [1, 0, 1]}},
    notes: {notes: [], metadata: {count: 0, pinned: 0}}
  };
  restoreObjectNote(map, note("state", 1));
  return map;
}

function note(kind, id) {
  return {
    id: objectNoteId({kind, id}),
    kind,
    objectId: id,
    name: `${kind} #${id}`,
    body: "删除预检回归备注",
    format: "plain",
    pinned: false
  };
}

function snapshotRouteMap(map) {
  const snapshot = JSON.parse(JSON.stringify({
    routes: map.settlements.routes,
    metadata: map.settlements.metadata,
    packRoutes: map.pack.routes,
    cellRoutes: map.pack.cells.routes,
    notes: map.notes
  }));
  snapshot.notes.notes.sort((a, b) => String(a.id).localeCompare(String(b.id)));
  return snapshot;
}

function fixtureDeleteCommand(id, {failAfterWrite = false} = {}) {
  let index = -1;
  return {
    label: `fixture ${id}`,
    domain: "fixture",
    effects: {render: "none", selection: "refresh", affected: [{kind: "fixture", id}]},
    apply(context) {
      index = context.map.items.indexOf(id);
      context.map.items.splice(index, 1);
      context.map.nested.value = `written-${id}`;
      context.map.options = {seed: `written-${id}`};
      if (failAfterWrite) throw new Error(`fixture failure ${id}`);
    },
    revert(context) {
      context.map.items.splice(index, 0, id);
    },
    isNoop(context) {
      return !context.map.items.includes(id);
    }
  };
}

function sourceBetween(source, start, end) {
  const startIndex = source.indexOf(start);
  const endIndex = source.indexOf(end, startIndex + start.length);
  assert.ok(startIndex >= 0 && endIndex > startIndex, `无法读取源码片段：${start}`);
  return source.slice(startIndex, endIndex);
}
