#!/usr/bin/env node
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

import {
  PROVINCE_COLLISION_OPACITY,
  automaticPoliticalLabelOrder,
  provinceLabelSites,
  createPoliticalLabelGlyphLayout,
  resolvePoliticalLabelPlacement,
  restorePoliticalLabelPlacementSnapshot
} from "../app/webgl-generator/src/renderer/political-label-layout.js";
import {placeProvinceLabels, provinceInkSampler, retainProvinceLayout} from "../app/webgl-generator/src/renderer/province-label-layout.js";
import {gridCellForLabel, locateGridPoint} from "../app/webgl-generator/src/geometry/grid-point.js";
import {estimateLabelTextBox, resolveLabelStyle} from "../app/webgl-generator/src/runtime/label-style-registry.js";

const stateStyle = {fontSize: 30, letterSpacing: 2, strokeWidth: 0, shadowOffsetX: 0, shadowOffsetY: 0, shadowBlur: 0};
const provinceStyle = {fontSize: 18, letterSpacing: 0.2, strokeWidth: 0, shadowOffsetX: 0, shadowOffsetY: 0, shadowBlur: 0};
const stateItem = {targetKind: "state", targetId: 1, text: "北境共和国", rotation: 0, resolvedStyle: stateStyle};
const screen = {x: 320, y: 180};
const viewport = {width: 640, height: 360};

const straight = createPoliticalLabelGlyphLayout(stateItem.text, stateStyle, {targetKind: "state", rotation: 0, bend: 0});
assert.equal(straight.spacing, 2.4, "国家名称必须保留不少于 2.4px 的稳定字距");
assert(straight.glyphs.every(glyph => glyph.y === 0 && glyph.angle === 0), "直线候选不应产生弯曲偏移");
for (let index = 1; index < straight.glyphs.length; index++) {
  assert(straight.glyphs[index].x > straight.glyphs[index - 1].x, "政治标签字形必须按稳定顺序分布");
}

const upward = createPoliticalLabelGlyphLayout(stateItem.text, stateStyle, {targetKind: "state", rotation: 0, bend: 14});
const downward = createPoliticalLabelGlyphLayout(stateItem.text, stateStyle, {targetKind: "state", rotation: 0, bend: -14});
const middle = Math.floor(upward.glyphs.length / 2);
assert(upward.glyphs[middle].y > upward.glyphs[0].y, "正二次曲线中部必须偏离端点");
assert(downward.glyphs[middle].y < downward.glyphs[0].y, "负二次曲线中部必须向反方向偏离");
assert(upward.glyphs[0].angle > 0 && upward.glyphs.at(-1).angle < 0, "二次曲线两端切线角必须方向相反");

const baseline = resolvePoliticalLabelPlacement({item: stateItem, screen, viewport, padding: 6});
assert.equal(baseline.candidateIndex, 0, "无遮挡时必须优先使用直线原锚点");
assert.equal(baseline.collides, false);
const cityObstacle = expandBox(baseline.box, 3);
const avoided = resolvePoliticalLabelPlacement({item: stateItem, screen, obstacles: [cityObstacle], viewport, padding: 6});
assert(avoided.candidateIndex > 0, "原位置被城市占用时必须选择其它直线或曲线候选");
assert.equal(avoided.cityCollides, false, "存在可用候选时不得继续压住城市标签");
assert.deepEqual(
  resolvePoliticalLabelPlacement({item: stateItem, screen, obstacles: [cityObstacle], viewport, padding: 6}),
  avoided,
  "相同输入的政治标签候选必须完全确定"
);
const refreshedPreferred = resolvePoliticalLabelPlacement({item: stateItem, screen, obstacles: [cityObstacle], viewport, padding: 6, preferredCandidateIndex: 0});
const retainedPreferred = resolvePoliticalLabelPlacement({item: stateItem, screen, obstacles: [cityObstacle], viewport, padding: 6, preferredCandidateIndex: 0, retainPreferred: true});
assert.notEqual(refreshedPreferred.candidateIndex, 0, "普通同缩放布局更新不得粘住已碰撞的旧候选");
assert.equal(retainedPreferred.candidateIndex, 0, "纯平移滞回应保留旧候选避免提交跳位");
const clearedObstacle = resolvePoliticalLabelPlacement({item: stateItem, screen, viewport, padding: 6});
assert.equal(clearedObstacle.candidateIndex, 0, "障碍消失后的普通重排应回到国家原锚点");
assert.notEqual(resolvePoliticalLabelPlacement({item: stateItem, screen, viewport, padding: 6, preferredCandidateIndex: avoided.candidateIndex}).candidateIndex, 0,
  "旧候选优先会阻止国家标签回到原锚点，渲染器必须只在平移缩放时传入");
const snapshotItem = {
  politicalOffsetX: 12,
  politicalOffsetY: -4,
  politicalPlacementSnapshot: {
    candidateIndex: avoided.candidateIndex,
    bend: avoided.bend,
    rootSize: avoided.rootSize,
    glyphs: avoided.glyphs,
    boxOffset: {
      left: avoided.box.left - avoided.anchor.x,
      right: avoided.box.right - avoided.anchor.x,
      top: avoided.box.top - avoided.anchor.y,
      bottom: avoided.box.bottom - avoided.anchor.y
    },
    collides: avoided.collides,
    cityCollides: avoided.cityCollides
  }
};
const restoredSnapshot = restorePoliticalLabelPlacementSnapshot(snapshotItem, {x: 400, y: 250});
assert.deepEqual(restoredSnapshot.anchor, {x: 412, y: 246}, "政治标签快照没有按新基础坐标平移");
assert.equal(restoredSnapshot.candidateIndex, avoided.candidateIndex, "政治标签快照候选发生漂移");
assert.equal(restoredSnapshot.bend, avoided.bend, "政治标签快照弯曲值发生漂移");
assert.equal(restoredSnapshot.rootSize, avoided.rootSize, "政治标签快照误重建 root size");
assert.equal(restoredSnapshot.glyphs, avoided.glyphs, "政治标签快照误重建 glyph layout");
assert.equal(restoredSnapshot.box.left, 412 + snapshotItem.politicalPlacementSnapshot.boxOffset.left, "政治标签快照 box 未保持相对偏移");
assert.equal(restoredSnapshot.collides, avoided.collides, "政治标签快照碰撞标记发生漂移");
assert.equal(restoredSnapshot.cityCollides, avoided.cityCollides, "政治标签快照城市碰撞标记发生漂移");
assert.equal(restoredSnapshot.peerCollides, false, "交互提交快照仍被旧 peer collision 阻断");
assert.equal(restorePoliticalLabelPlacementSnapshot({}, screen), null, "缺失政治标签快照时未回退 resolver");
for (const [name, mutate] of [
  ["candidate", snapshot => delete snapshot.candidateIndex],
  ["bend", snapshot => delete snapshot.bend],
  ["rootSize", snapshot => delete snapshot.rootSize],
  ["glyphs", snapshot => delete snapshot.glyphs],
  ["boxOffset", snapshot => delete snapshot.boxOffset.bottom],
  ["collides", snapshot => delete snapshot.collides],
  ["cityCollides", snapshot => delete snapshot.cityCollides]
]) {
  const partial = structuredClone(snapshotItem);
  mutate(partial.politicalPlacementSnapshot);
  assert.equal(restorePoliticalLabelPlacementSnapshot(partial, screen), null, `部分快照 ${name} 未回退 resolver`);
}

const provinceItem = {targetKind: "province", targetId: 2, text: "霜原行省", rotation: 0, resolvedStyle: provinceStyle};
const provinceStraight = createPoliticalLabelGlyphLayout(provinceItem.text, provinceStyle, {targetKind: "province", rotation: 0, bend: 0});
assert.equal(provinceStraight.spacing, 0.7, "省份名称必须保留不少于 0.7px 的稳定字距");
const future = {...provinceItem, targetId: 3};
const sites = provinceLabelSites([provinceItem, stateItem, future, {...future, manualPath: {}}], item =>
  item === provinceItem ? screen : {x: screen.x + 32, y: screen.y});
const [reserved] = sites(0, screen, 100);
assert.deepEqual(sites(0, screen, 100).map(site => site.order), [2], "只为尚未排版的自动省名预留位置");
assert.deepEqual(sites(2, screen, 100), []);
assert.deepEqual(sites(0, screen, 16), []);
const considerate = resolvePoliticalLabelPlacement({item: provinceItem, screen, viewport, provinceSites: sites});
assert(considerate.box.right <= reserved.left, "前一个省名须避让邻近的小省中心");
const tight = [
  {left: 0, right: 640, top: 0, bottom: 180}, {left: 0, right: 640, top: 204, bottom: 360},
  {left: 0, right: 295.5, top: 0, bottom: 360}, {left: 368.5, right: 640, top: 0, bottom: 360}
];
const compact = resolvePoliticalLabelPlacement({item: provinceItem, screen, viewport, obstacles: tight});
assert.equal(compact.collides, false, "斜向两格间隙可容纳完整省名");
assert.deepEqual(compact.anchor, {x: 332, y: 192});
assert.equal(compact.glyphs.map(g => g.character).join(""), provinceItem.text);
assert.deepEqual(resolvePoliticalLabelPlacement({
  item: provinceItem, screen, viewport, preferredCandidateIndex: compact.candidateIndex, retainPreferred: true
}).anchor, compact.anchor, "拖动保留细排位置");
const coastalRank = box => (box.left + box.right) / 2 < screen.x + 12 ? 16 : 0;
const coastal = resolvePoliticalLabelPlacement({item: provinceItem, screen, viewport, provinceAnchorRank: coastalRank});
assert.equal(coastalRank(coastal.box), 0, "自动省名不能在紧邻陆地时优先落入水面");
const fixed = resolvePoliticalLabelPlacement({
  item: provinceItem, screen, viewport, locked: true, provinceAnchorRank: () => assert.fail("手动定位不得自行移位")
});
assert.deepEqual(fixed.anchor, screen);
const corridor = [
  {left: 0, top: 0, right: 308, bottom: 360},
  {left: 332, top: 0, right: 640, bottom: 360}
];
const upright = resolvePoliticalLabelPlacement({item: provinceItem, screen, viewport, obstacles: corridor});
assert(!upright.collides && upright.glyphs.every((g, i, all) => g.angle === 0 && (!i || g.y > all[i - 1].y)),
  "狭长留白中须使用竖排且保持字形直立");
assert.equal(upright.glyphs.map(g => g.character).join(""), provinceItem.text);
const obstacleParts = {left: 200, right: 440, top: 0, bottom: 360, parts: corridor};
for (const blocked of [{obstacles: corridor}, {peers: [obstacleParts]}]) {
  const locked = resolvePoliticalLabelPlacement({item: provinceItem, screen, locked: true, ...blocked});
  assert.deepEqual(locked.anchor, screen);
  assert.equal(locked.collides, false);
  assert.deepEqual(locked.glyphs, upright.glyphs, "仅锁定位置时不能让横排盖住已有字形");
}
for (const [item, angle] of [[{...provinceItem, rotation: 24}, 24], [{...provinceItem, text: "南 Gate"}, 0]]) {
  const locked = resolvePoliticalLabelPlacement({item, screen, locked: true, obstacles: corridor});
  assert.deepEqual(locked.anchor, screen);
  assert.ok(locked.glyphs.every(g => g.angle === angle && (angle || g.y === 0)), "手工角度及混排方向应保留");
}
assert.deepEqual(resolvePoliticalLabelPlacement({item: provinceItem, screen, viewport, peers: [obstacleParts]}).anchor,
  upright.anchor, "避让政治标签应使用逐字区域，允许标签穿过空白");
const grid = {
  metadata: {columns: 2, rows: 1, graphWidth: 100, graphHeight: 60},
  points: [[10, 30], [40, 30], [80, 30]],
  cells: {v: [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6]], c: [[1], [0, 2], [1]]},
  vertices: {p: [[0,0],[25,0],[60,0],[100,0],[0,60],[25,60],[60,60],[100,60]]},
  refinement: {children: [[0, 1], [2]]}
};
for (let x = 0; x <= 100; x += 0.5) {
  assert.equal(gridCellForLabel(grid, x, 30), locateGridPoint(grid, x, 30).cell, "细分格标签定位须与地图拾取一致");
}
grid.cells.c = [];
assert.equal(gridCellForLabel(grid, 55, 30), 1, "缺少邻接时必须回退到多边形定位");
// 十万格旧图沿岸有子格伸出原 3×3 候选范围。原站点更近也不能让水格抢走陆地点。
{
  const edge = {
    ...grid, metadata: {...grid.metadata, columns: 3, graphWidth: 300},
    points: [[30, 30], [79, 30], [210, 30]],
    vertices: {p: [[0,0],[40,0],[85,0],[300,0],[0,60],[40,60],[85,60],[300,60]]},
    cells: {...grid.cells, c: [[1], [0, 2], [1]]}, refinement: {children: [[0], [1], [2]]}
  };
  for (const [x, want] of [[30, 0], [84, 1], [86, 2], [210, 2]]) {
    assert.equal(locateGridPoint(edge, x, 30).cell, want);
    assert.equal(gridCellForLabel(edge, x, 30), want);
  }
  edge.cells.c = [];
  assert.equal(gridCellForLabel(edge, 86, 30), 2);
  assert.equal(locateGridPoint(edge, 300, 30).cell, 2, "图幅右端无包含多边形时保留最近站点");
}
// 旧图的极点按 Pack 记录，可能与实际显示的 Grid 省份不同，也可能没有对应的陆格。
{
  const map = {metadata: grid.metadata, grid: {...grid, cells: {...grid.cells,
    province: new Uint16Array([11, 13, 12]), h: new Uint8Array([35, 8, 47])}}};
  const make = (targetId, x) => ({targetKind: "province", targetId, text: "清河", x, y: 30, minScale: 0.8,
    resolvedStyle: {...provinceStyle, fontSize: 12}, layout: {locked: false}});
  const left = make(11, 35), right = make(12, 57), packOnly = make(16, 30);
  const items = [left, right, packOnly, {...make(17, 17), layout: {locked: true}}, {...make(18, 44), manualPath: {}}];
  const original = structuredClone({map, items});
  const options = {map, items, project: (x, y) => ({x, y}), rect: {width: 100, height: 60}, scale: 1,
    viewport: {left: 0, top: 0, right: 100, bottom: 60}, obstacles: [], states: [], padding: 5};
  const place = () => placeProvinceLabels(options);
  const firstLock = {...make(17, 28), layout: {locked: true}};
  const secondLock = {...make(18, 46), layout: {locked: true}};
  const pinned = {...options, items: [firstLock, secondLock], cacheKey: {}, padding: 0,
    fixedPlacement: (item, screen, obstacles, peers) => resolvePoliticalLabelPlacement({item, screen, obstacles, peers, locked: true})};
  const pins = placeProvinceLabels(pinned);
  assert.equal(pins.size, 2);
  assert.equal(pins.get(firstLock).rotation, 0);
  assert.equal(pins.get(secondLock).rotation, 90, "先锁定的省名也应参与后一个省名的避让");
  assert.equal(placeProvinceLabels(pinned), pins);
  secondLock.x = firstLock.x;
  const coincident = placeProvinceLabels(pinned);
  assert.equal(coincident.size, 2);
  assert.equal(coincident.get(secondLock).collides, true, "同一锚点上的必显省名应保留碰撞提示");
  assert.deepEqual(coincident.get(firstLock).anchor, coincident.get(secondLock).anchor);
  firstLock.layout.locked = false;
  assert.deepEqual(placeProvinceLabels(pinned), placeProvinceLabels({...pinned, cacheKey: null}), "解锁后必须重新避让");
  const check = (placed, label) => {
    const {anchor, glyphs} = placed.get(label);
    const cell = locateGridPoint(grid, anchor.x, anchor.y).cell;
    assert.ok(map.grid.cells.h[cell] >= 20, "极点在水上仍须优先放在陆格");
    if (label !== packOnly) assert.equal(map.grid.cells.province[cell], label.targetId, "有陆格的省名中心不能移入邻省");
    assert.equal(glyphs.map(g => g.character).join(""), label.text);
    assert.ok(glyphs.some(g => map.grid.cells.h[locateGridPoint(grid, anchor.x + g.x, anchor.y + g.y).cell] >= 20));
  };
  const before = place();
  assert.equal(before.size, 3, "手动路径和锁定标签不参加自动移位");
  for (const item of [left, right, packOnly]) check(before, item);
  assert.deepEqual(before, place(), "重复排版应得到相同字位");
  assert.deepEqual({map, items}, original, "渲染预留空间不得修改地图或标签模型");
  const stable = {...options, items: [left, right, packOnly], cacheKey: {}};
  const cached = placeProvinceLabels(stable);
  assert.equal(placeProvinceLabels(stable), cached);
  stable.states.push({left: 0, top: 0, right: 33, bottom: 56});
  assert.notEqual(placeProvinceLabels(stable), cached);
  stable.states.pop();
  const restored = placeProvinceLabels(stable);
  assert.deepEqual(restored, cached);
  const owners = map.grid.cells.province;
  owners.set([12, 13, 11]);
  assert.equal(placeProvinceLabels({...stable, holdPositions: true}), restored, "等待更新省名时，旧标签不能按新归属跳动");
  assert.deepEqual(placeProvinceLabels(stable), placeProvinceLabels({...stable, cacheKey: null}), "提交排版必须重新检查归属和遮挡");
  check(placeProvinceLabels(stable), left);
  check(placeProvinceLabels(stable), right);
  const extra = make(18, 12);
  const transferred = [...stable.items];
  retainProvinceLayout(stable.cacheKey, transferred);
  const prior = placeProvinceLabels(stable);
  assert.equal(placeProvinceLabels({...stable, items: transferred, cacheKey: transferred}), prior);
  assert.notEqual(placeProvinceLabels({...stable, cacheKey: []}), prior, "完整换图不继承旧标签树的缓存");
  const changed = {...stable, items: [...transferred, extra], cacheKey: transferred};
  const checkFresh = () => assert.deepEqual(placeProvinceLabels(changed), placeProvinceLabels({...changed, cacheKey: null}));
  checkFresh();
  extra.text = "新城";
  extra.resolvedStyle.strokeWidth = 1;
  checkFresh();
  changed.states.push({left: 6, top: 10, right: 23, bottom: 42});
  checkFresh();
  changed.states.pop();
  changed.items.pop();
  checkFresh();
  const after = place();
  check(after, left);
  check(after, right);
  owners.set(original.map.grid.cells.province);
  assert.deepEqual(place(), before, "原地改动归属再撤销后不能复用过期的省名落点");
  const crowded = placeProvinceLabels({...options, obstacles: [{left: -1, top: -1, right: 101, bottom: 61}]});
  assert.equal(crowded.get(left).cityCollides, true);
  assert.equal(crowded.get(right).collides, true);
  check(crowded, right);

  const terrain = structuredClone(map);
  terrain.layers = {ocean: [0, 0, 1, 1]};
  terrain.grid.cells.province.fill(11);
  const hills = terrain.grid.cells.h;
  hills.set([95, 50, 50]);
  const ink = provinceInkSampler(terrain, {x: -30, y: -10}, {width: 100, height: 60}, 4, {});
  const word = {anchor: {x: 130, y: 110}, glyphs: [-110, 0, 160].map(x => ({x, y: 0, character: "省"}))};
  assert.equal(ink(word), "#310e1d", "底色以亮地为主时整词用深色");
  hills[1] = 22;
  assert.equal(ink(word), "#fff3ea", "同一幅图中途编辑高度后，按实际字面下的暗底更新");
  assert.equal(ink({...word, anchor: {x: 1000, y: 20}}), null, "图外位置保留原色");
  hills[1] = 50;
  const name = make(11, 12);
  name.resolvedStyle.color = "#734750";
  const heights = {...options, items: [name], map: terrain, cacheKey: {}, heightOptions: {}};
  const placeName = () => placeProvinceLabels(heights).get(name).anchor;
  const onPlain = placeName();
  assert.ok(onPlain.x > 25, "高度底图上省名与山地近同色时应优先选择本省可读位置");
  hills[0] = 50;
  assert.equal(placeName().x, 12, "仅高度改变也需重新评估底色");
  hills[0] = 95;
  assert.deepEqual(placeName(), onPlain, "撤销高度编辑后应回到原位");
  assert.equal(placeProvinceLabels({...heights, heightOptions: null}).get(name).anchor.x, 12, "不套用高度底图以外的颜色");
  name.resolvedStyle.color = "#ffffff";
  assert.equal(placeName().x, 12, "省名自定义颜色需要参与重新择位");
}
const impossibleObstacle = {left: -1000, right: 1000, top: -1000, bottom: 1000};
const fallback = resolvePoliticalLabelPlacement({item: provinceItem, screen, obstacles: [impossibleObstacle], viewport, padding: 6});
assert.equal(fallback.collides, true, "无解样本必须返回最佳碰撞候选供省份降级显示");
assert.equal(PROVINCE_COLLISION_OPACITY, 0.76, "省份碰撞透明度必须保持清晰且仍低于正常标签");
const compactZoneBox = estimateLabelTextBox("北境荒原", resolveLabelStyle({version: 1, overrides: {zone: {fontSize: 10, letterSpacing: 0}}}, "zone"));
const expandedZoneBox = estimateLabelTextBox("北境荒原", resolveLabelStyle({version: 1, overrides: {zone: {fontSize: 36, letterSpacing: 5}}}, "zone"));
assert.ok(expandedZoneBox.width > compactZoneBox.width && expandedZoneBox.height > compactZoneBox.height, "地区样式字号与字距没有进入共享碰撞盒");

const orderedKinds = automaticPoliticalLabelOrder([
  {targetKind: "province", targetId: 1, priority: 90},
  {targetKind: "state", targetId: 1, priority: 100},
  {targetKind: "custom", targetId: 1, priority: 1000},
  {targetKind: "city", targetId: 1, priority: 1}
]).map(item => item.targetKind);
assert.deepEqual(orderedKinds, ["city", "custom", "state", "province"], "默认自动布局必须先确定城市，再布置政治标签");

const [rendererSource, stylesSource, mapIoSource] = await Promise.all([
  readFile(new URL("../app/webgl-generator/src/renderer/placeholder-renderer.js", import.meta.url), "utf8"),
  readFile(new URL("../app/webgl-generator/src/styles.css", import.meta.url), "utf8"),
  readFile(new URL("../app/webgl-generator/src/runtime/map-file-io.js", import.meta.url), "utf8")
]);
assert.match(rendererSource, /priorityLayout \? this\.labelItems : automaticPoliticalLabelOrder\(this\.labelItems\)/, "默认标签顺序没有切换为城市优先");
assert.match(rendererSource, /preservePoliticalCandidate = this\.viewportInteractionKind === "pan"/, "纯平移没有保留稳定的政治标签候选");
assert.match(
  rendererSource,
  /!autoState && preservePoliticalCandidate && sameLabelPrefix[^\n]+\n\s*const politicalSnapshot = unchangedObstacles && \(item\.visible \|\| item\.buffered\)\s*\? restorePoliticalLabelPlacementSnapshot\(item, baseScreen\)/,
  "政治标签平移快照没有按当前可见障碍核对复用"
);
assert.match(rendererSource, /sameLabelPrefix\(visibleObstacleItems, item\.politicalObstacleSource, item\.politicalObstacleLength\)/);
assert.match(rendererSource, /politicalSnapshot \|\| \(autoState\s*\? layoutStateInHomeland[\s\S]*?: politicalLabel \? resolvePoliticalLabelPlacement/,
  "有效快照应先于本土与一般政治标签布局使用");
assert.match(rendererSource, /preferredCandidateIndex: null,[\s\S]*retainPreferred: false/,
  "普通重排仍沿用旧避让候选");
assert.match(rendererSource, /provinceLabel\s*\n\s*\? false/, "省份碰撞仍可能被自动布局完全隐藏");
assert.match(rendererSource, /appendLabelNodeText[\s\S]*political-label-glyph/, "国家 / 省份名称没有拆分为逐字路径节点");
assert.match(stylesSource, /\.province-label\.collision-fallback[\s\S]*z-index:\s*1/, "省份碰撞降级没有降低层级");
assert.match(stylesSource, /province-label\.visible\.collision-fallback[\s\S]*province-label-collision-opacity/, "省份碰撞降级没有降低不透明度");
assert.match(mapIoSource, /querySelectorAll\("\.political-label-glyph"\)[\s\S]*cssRotationDegrees\(glyph\)/, "PNG 没有按实时逐字角度绘制政治标签");

console.log(JSON.stringify({
  ok: true,
  spacing: {state: straight.spacing, province: provinceStraight.spacing},
  curves: {upwardMiddleY: upward.glyphs[middle].y, downwardMiddleY: downward.glyphs[middle].y},
  avoidedCandidate: {index: avoided.candidateIndex, bend: avoided.bend, anchor: avoided.anchor},
  fallback: {candidate: fallback.candidateIndex, opacity: PROVINCE_COLLISION_OPACITY},
  zoneBox: {compact: compactZoneBox, expanded: expandedZoneBox},
  order: orderedKinds
}, null, 2));

function expandBox(box, padding) {
  return {left: box.left - padding, right: box.right + padding, top: box.top - padding, bottom: box.bottom + padding};
}
