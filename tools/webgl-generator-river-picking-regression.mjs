#!/usr/bin/env node
import assert from "node:assert/strict";

import {buildObjectPickingIndex, pickGridCell, pickRiver} from "../app/webgl-generator/src/renderer/picking.js";

import {sampleRiverCenterline} from "../app/webgl-generator/src/geometry/river-centerline.js";
import {buildObjectPickingDto, rebindObjectPickingDto} from "../app/webgl-generator/src/renderer/picking-dto.js";
import {listHoverGeometry} from "../app/webgl-generator/src/renderer/list-hover-geometry.js";

const map = createFixture();
const pick = pickGridCell(map, 5, 5);
assert.deepEqual(
  {gridCell: pick.gridCell, worldX: pick.worldX, worldY: pick.worldY},
  {gridCell: null, worldX: 5, worldY: 5},
  "缺失 Voronoi 顶点的候选 cell 不得抛异常，也不得伪造 cell 命中"
);

const index = buildObjectPickingIndex(map);
const river = pickRiver(map, index, 5, 5, 2);
assert.equal(river?.kind, "river", "即使 grid cell 无法命中，河流仍必须可通过世界坐标拾取");
assert.equal(river?.id, 1);

console.log(JSON.stringify({ok: true, invalidGridCell: pick.gridCell, river: {id: river.id, distance: river.distance}}, null, 2));

const elbow = createFixture();
const channel = elbow.rivers.rivers[0];
channel.points = [[0, 0, 10], [9, 0, 50], [9, 9, 100]];
const original = structuredClone(channel.points);
const line = sampleRiverCenterline(channel, channel.points, [1, 3, 5]);
assert.ok(line.points.length > 8);
assert.equal(line.widths.length, line.points.length);
assert.ok(line.widths.every((w, i) => !i || line.widths[i - 1] <= w));
const [x, y] = line.points[Math.floor(line.points.length / 2)];
assert.ok(x < 8.5 && y > 0.5);
assert.deepEqual(listHoverGeometry(elbow, {kind: "river", id: 1})[0].points, line.points);
const dto = buildObjectPickingDto(elbow, {mapIdentity: "elbow", mapRevision: 0, topologyRevision: 0, renderGeneration: 1, renderPreparationId: "elbow"});
assert.equal(dto.stats.riverSegmentCount, 2);
for (const picking of [null, buildObjectPickingIndex(elbow), rebindObjectPickingDto(dto, elbow)]) {
  assert.equal(pickRiver(elbow, picking, x, y, 0.01)?.id, 1, "可见曲线上的点应可拾取");
  assert.equal(pickRiver(elbow, picking, 9, 0, 0.01), null, "未渲染的旧直角不可拾取");
}
assert.deepEqual(channel.points, original);

function createFixture() {
  return {
    metadata: {graphWidth: 10, graphHeight: 10},
    grid: {
      metadata: {columns: 1, rows: 1},
      cells: {v: [undefined]},
      vertices: {p: []}
    },
    settlements: {cities: [], routes: []},
    markers: {markers: []},
    politics: {states: []},
    rivers: {
      rivers: [{id: 1, name: "测试河", parent: 0, cells: [0], points: [[0, 5], [10, 5]], flux: 10}],
      metadata: {maxFlux: 10}
    }
  };
}
