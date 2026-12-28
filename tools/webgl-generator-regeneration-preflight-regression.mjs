import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {parseBinaryMapDocumentPayload} from "../app/webgl-generator/src/runtime/map-file-io.js";
import {createReassessProvincialCapitalsCommand} from "../app/webgl-generator/src/runtime/provincial-capital-edit-commands.js";
import {EditHistory} from "../app/webgl-generator/src/runtime/edit-history.js";
import {generatePlaceholderMap} from "../app/webgl-generator/src/generator/index.js";
import {inspectProvincialCapitalReassessment, reassessGeneratedProvincialCapitals} from "../app/webgl-generator/src/generator/provincial-capitals.js";
import {runRegenerationWorkerTask} from "../app/webgl-generator/src/runtime/regeneration-worker-task.js";

const results = [];
for (const kind of ["provinces", "cities"]) {
  const map = generatePlaceholderMap({
    seed: `regeneration-priority-${kind}`,
    cellsTarget: 3000,
    heightmapTemplate: "continents"
  });
  const active = activeProvinces(map);
  assert(active.length > 0, `${kind} 固定样本没有活动省份`);
  for (const province of active) {
    const invalidBurg = 1000000 + Number(province.i);
    province.burg = invalidBurg;
    map.pack.provinces[province.i].burg = invalidBurg;
  }
  map.pack.provinces[active[0].i].center = 1000000 + Number(active[0].i);
  const orphanProvinceId = kind === "cities" ? orphanProvince(map, active.at(-1)) : null;
  if (orphanProvinceId) {
    const strict = inspectProvincialCapitalReassessment(map, {provinceId: orphanProvinceId});
    assert.equal(strict.allowed, false, "手工省会重评不应静默接纳无候选省份");
    assert.ok(strict.rejected.length > 0, "手工省会重评没有报告无候选省份");
  }

  const output = await runRegenerationWorkerTask({map, kind}, {checkpoint() {}, report() {}});
  assert.equal(output.result.executed, true, `${kind} 仍被可修复的旧省会状态拒绝`);
  assert.equal(output.result.rejection, undefined, `${kind} 仍返回 regeneration_preflight_rejected`);
  assertProvinceCapitalMirrors(map, kind);
  if (orphanProvinceId) {
    assert.equal(map.politics.provinces[orphanProvinceId].burg, 0, "城镇重生成没有清空无候选省份的悬空省会");
    assert.equal(map.pack.provinces[orphanProvinceId].burg, 0, "城镇重生成没有同步 pack 省会清理");
    assertSharedGridAndReusedBurg(map, orphanProvinceId);
  }
  results.push({kind, provinces: activeProvinces(map).length, orphanProvinceId, status: output.result.status});
}

for (const [seed, provinceId, sites] of [["review-priority-6", 5, [1260,1328]], ["review-frontier-57", 143, [960,961]]]) {
  const map = generatePlaceholderMap({seed, cellsTarget: 3000, heightmapTemplate: "continents"});
  const cells = map.pack.cells;
  const grids = Array.from(cells.i).filter(i => cells.province[i] === provinceId).map(i => cells.g[i]);
  assert.deepEqual([...new Set(grids)], sites);
  assertProvinceCapitalMirrors(map, seed + " 初始");
  const output = await runRegenerationWorkerTask({map, kind: "cities"}, {checkpoint() {}, report() {}});
  assert.equal(output.result.executed, true);
  assertProvinceCapitalMirrors(map, seed);
  assert.ok(sites.includes(map.pack.provinces[provinceId].gridCenter));
  assert.deepEqual(inspectProvincialCapitalReassessment(map, {provinceId}).rejected, []);
  const occupied = map.settlements.cities.filter(c => c && !c.removed).map(c => c.cell);
  assert.equal(new Set(occupied).size, occupied.length);
}

{
  const bytes = await readFile(new URL("./fixtures/webgl-map-v2-playable-legacy-notes.webfmg", import.meta.url));
  const {map} = await parseBinaryMapDocumentPayload(null, bytes);
  const city = map.settlements.cities[206], burg = map.pack.burgs[210];
  for (const cell of map.pack.cells.i) if (map.pack.cells.province[cell] === 132) map.pack.cells.province[cell] = 0;
  city.province = 0;
  delete burg.province;
  const read = () => [map.politics.provinces[132].burg, map.pack.provinces[132].burg,
    city.provincial, burg.provincial, Object.hasOwn(burg, "province")];
  const before = [210,210,true,true,false], after = [0,0,false,false,false];
  const request = {provinceId: 132, repairInconsistentCurrent: true};
  const preview = inspectProvincialCapitalReassessment(map, request);
  assert.equal(preview.allowed, true);
  const expectedFingerprint = preview.fingerprint;
  const history = new EditHistory();
  assert.deepEqual(read(), before);
  assert.throws(() => history.execute(createReassessProvincialCapitalsCommand(request, {
    expectedFingerprint, faultInjector: () => { throw Error("回滚"); }
  }), {map}), /回滚/);
  assert.deepEqual(read(), before);
  history.execute(createReassessProvincialCapitalsCommand(request, {expectedFingerprint}), {map});
  assert.deepEqual(read(), after);
  history.undo({map});
  assert.deepEqual(read(), before);
  history.redo({map});
  assert.deepEqual(read(), after);
}
console.log(JSON.stringify({ok: true, repaired: results}));

function activeProvinces(map) {
  return (map.politics?.provinces || []).filter(province => province?.i && !province.removed);
}

function assertProvinceCapitalMirrors(map, kind) {
  const failures = [];
  for (const province of activeProvinces(map)) {
    const packProvince = map.pack?.provinces?.[province.i];
    const capitals = (map.settlements?.cities || [])
      .filter(city => city && !city.removed && Number(city.province) === Number(province.i) && city.provincial);
    const capital = capitals[0];
    const burg = capital ? map.pack?.burgs?.[capital.burgId] : null;
    const hasTerritory = Array.from(map.pack?.cells?.province || []).some(id => Number(id) === Number(province.i));
    if (!hasTerritory) {
      if (!packProvince || capitals.length !== 0 || Number(province.burg || 0) !== 0 || Number(packProvince.burg || 0) !== 0) {
        failures.push({provinceId: province.i, capitals: capitals.length, hasTerritory});
      }
      continue;
    }
    if (!packProvince || capitals.length !== 1 || !capital || !burg
      || Number(province.burg) !== Number(capital.burgId)
      || Number(packProvince.burg) !== Number(capital.burgId)
      || Number(province.center) !== Number(capital.packCell)
      || Number(packProvince.center) !== Number(capital.packCell)
      || Number(province.gridCenter) !== Number(capital.cell)
      || Number(packProvince.gridCenter) !== Number(capital.cell)
      || Boolean(burg.provincial) !== true) {
      failures.push({provinceId: province.i, capitals: capitals.length});
    }
  }
  assert.deepEqual(failures, [], `${kind} 重生成后省会镜像仍不一致`);
}

function assertSharedGridAndReusedBurg(map, orphanId) {
  const {cells, provinces, burgs} = map.pack;
  assert.deepEqual(Array.from(cells.i).filter(cell => cells.province[cell] === 66), [839]);
  assert.equal(cells.province[838], 68);
  assert.equal(cells.g[838], cells.g[839], "夹具未命中两省共用 Grid");
  const capital = provinces[66];
  assert.equal(capital.center, 839, "唯一落点被邻省抢占");
  assert.equal(cells.burg[839], capital.burg);
  assert.equal(cells.burg[838], 0);
  const city = map.settlements.cities[burgs[capital.burg].cityId];
  assert.equal(city.cell, cells.g[839]);
  assert.equal(map.grid.cells.burg[city.cell], city.id);

  // 旧指针编号被另一省复用时，修复只能清空无领土省的指针。
  const before = structuredClone({city, burg: burgs[capital.burg], capital});
  provinces[orphanId].burg = map.politics.provinces[orphanId].burg = capital.burg;
  const preview = reassessGeneratedProvincialCapitals(map.grid, map.pack, map.settlements, map.politics, {
    repairInconsistentProvincialCapitals: true
  });
  assert.deepEqual(preview.changes.map(change => change.provinceId), [orphanId]);
  assert.deepEqual({city, burg: burgs[capital.burg], capital}, before);
  assertProvinceCapitalMirrors(map, "清理复用编号");
}

function orphanProvince(map, province) {
  const provinceId = Number(province.i);
  for (const cell of map.pack.cells.i || []) {
    if (Number(map.pack.cells.province[cell]) === provinceId) map.pack.cells.province[cell] = 0;
  }
  for (const city of map.settlements.cities || []) {
    if (!city || city.removed || Number(city.province) !== provinceId) continue;
    city.province = 0;
    city.provincial = false;
    const burg = map.pack.burgs?.[city.burgId];
    if (burg) {
      burg.province = 0;
      burg.provincial = false;
    }
  }
  const invalidBurg = 2000000 + provinceId;
  province.burg = invalidBurg;
  map.pack.provinces[provinceId].burg = invalidBurg;
  return provinceId;
}
