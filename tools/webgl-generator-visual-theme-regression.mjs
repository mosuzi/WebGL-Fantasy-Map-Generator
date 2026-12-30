#!/usr/bin/env node
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

import {generatePlaceholderMap} from "../app/webgl-generator/src/generator/index.js";
import {colorForCell, colorForHeight} from "../app/webgl-generator/src/renderer/color-modes.js";
import {buildCellAttributeSnapshot} from "../app/webgl-generator/src/renderer/cell-attribute-store.js";
import {pickPoliticalObject} from "../app/webgl-generator/src/renderer/picking.js";
import {
  DEFAULT_HEIGHT_RAMP,
  createUserVisualThemeDocument,
  exportVisualThemeDocument,
  listUserVisualThemeDocuments,
  normalizeVisualThemeDocument,
  replaceUserVisualThemes,
  resolveVisualTheme,
  updateUserVisualThemeDocument,
  upsertUserVisualTheme,
  visualThemeOptions,
  themeMenuOptions
} from "../app/webgl-generator/src/renderer/themes.js";
import {EditHistory} from "../app/webgl-generator/src/runtime/edit-history.js";
import {resolveLabelStyle} from "../app/webgl-generator/src/runtime/label-style-registry.js";
import {createMapDocument, parseMapDocument, stringifyMapDocument} from "../app/webgl-generator/src/runtime/map-file-io.js";
import {captureVisualThemeState, createSetUserVisualThemesCommand} from "../app/webgl-generator/src/runtime/visual-theme-edit-commands.js";
import {loadUserVisualThemes, persistUserVisualThemes} from "../app/webgl-generator/src/runtime/visual-theme-storage.js";

assert.equal(DEFAULT_HEIGHT_RAMP.length, 18, "默认高度色带没有提供十八个停靠色");
assert.ok(DEFAULT_HEIGHT_RAMP.every((stop, index) => index === 0 || stop[0] > DEFAULT_HEIGHT_RAMP[index - 1][0]), "默认高度停靠点没有严格递增");
const defaultHeightStopRgb = DEFAULT_HEIGHT_RAMP.map(([, color]) => color.slice(0, 3).map(channel => Math.round(channel * 255)).join(","));
assert.equal(new Set(defaultHeightStopRgb).size, 18, "默认高度停靠色存在重复");
const defaultHeightStopSaturations = DEFAULT_HEIGHT_RAMP.map(([, color]) => channelSaturation(color));
assert.ok(defaultHeightStopSaturations.every(saturation => saturation <= 0.45), "默认高度色带存在饱和度过高的停靠色");
const defaultHeightColors = Array.from({length: 81}, (_, index) => colorForHeight(20 + index, {ocean: [0, 0, 0, 1]}));
const defaultHeightRgb = defaultHeightColors.map(color => color.slice(0, 3).map(channel => Math.round(channel * 255)).join(","));
assert.equal(new Set(defaultHeightRgb).size, 81, "默认高度色带存在无法区分的整数高度颜色");
assert.ok(defaultHeightColors[0][1] > defaultHeightColors[0][0] && defaultHeightColors[0][1] > defaultHeightColors[0][2], "低地没有使用低饱和墨绿色");
assert.ok(defaultHeightColors.at(-1)[0] > defaultHeightColors.at(-1)[1] && defaultHeightColors.at(-1)[0] > defaultHeightColors.at(-1)[2], "高地没有趋向低饱和暗红色");

replaceUserVisualThemes([]);
const firstCopy = upsertUserVisualTheme(createUserVisualThemeDocument());
const secondCopy = upsertUserVisualTheme(createUserVisualThemeDocument());
assert.notEqual(firstCopy.id, secondCopy.id);
assert.notEqual(firstCopy.label, secondCopy.label);
const legacyCopy = upsertUserVisualTheme({...firstCopy, id: "user-same-label"});
const options = themeMenuOptions(visualThemeOptions());
assert.equal(new Set(options.map(o => o.label)).size, options.length, "菜单中的旧档同名副本应当可区分");
assert.deepEqual(exportVisualThemeDocument(legacyCopy.id), {...firstCopy, id: legacyCopy.id});
replaceUserVisualThemes([]);
const beforeInvalid = JSON.stringify(listUserVisualThemeDocuments());
assert.throws(() => normalizeVisualThemeDocument("{bad"), /有效 JSON/);
assert.throws(() => normalizeVisualThemeDocument({type: "webgl-generator-visual-theme", version: 1, id: "user-bad", label: "坏主题", base: "default", colors: {}, texture: "paper"}), /未知主题字段/);

const seedDocument = createUserVisualThemeDocument({label: "回归主题", baseThemeId: "default"});
assert.throws(() => normalizeVisualThemeDocument({...seedDocument, colors: {...seedDocument.colors, glow: "#ffffff"}}), /未知主题颜色 token/);
assert.throws(() => normalizeVisualThemeDocument({...seedDocument, colors: {...seedDocument.colors, land: "rgb(999,0,0)"}}), /#rrggbb/);
assert.equal(JSON.stringify(listUserVisualThemeDocuments()), beforeInvalid, "非法主题不得修改 registry");

upsertUserVisualTheme(seedDocument);
const createdTheme = resolveVisualTheme(seedDocument.id);
assert.deepEqual(colorForHeight(40, {ocean: [0, 0, 0, 1]}, {visualTheme: createdTheme}), createdTheme.land.fill, "陆地编辑 token 没有进入 cell 颜色");
const unassignedMap = {
  layers: {ocean: [0.37, 0.56, 0.76, 1]},
  grid: {cells: {h: [25, 25, 0], state: [0, -1, 0], province: [0, -1, 0], culture: [0, -1, 0],
    religion: [0, -1, 0], region: [-1, undefined, -1], pop: [0, 0, 0]}}
};
const ancientTheme = resolveVisualTheme("ancient");
const staleOwnerMap = {
  ...unassignedMap,
  metadata: {},
  grid: {cells: {...unassignedMap.grid.cells, h: [25, 25, 25], culture: [1, 2, 3], religion: [1, 2, 3]}},
  society: Object.fromEntries(["cultures", "religions"].map(mode => [
    mode, [null, {i: 1, removed: true, color: "#5d30bc"}, null, {i: 3, color: "#5d30bc"}]
  ]))
};
const {identities: staleIdentities} = buildCellAttributeSnapshot(staleOwnerMap);
assert.deepEqual([staleIdentities[2], staleIdentities[3], staleIdentities[6], staleIdentities[7]], [1, 1, 1, 1]);
assert.deepEqual([staleIdentities[10], staleIdentities[11]], [4, 4]);
for (const [visualTheme, expected] of [
  [resolveVisualTheme("default"), [1, 1, 1, 1]],
  [ancientTheme, ancientTheme.canvas.background],
  [createdTheme, createdTheme.land.fill]
]) {
  for (const mode of ["states", "provinces", "cultures", "religions", "governments", "diplomacy", "regions", "population"]) {
    assert.deepEqual(colorForCell(0, unassignedMap, mode, {visualTheme}), expected, `${mode} 的空白陆格没有使用主题底色`);
    assert.deepEqual(colorForCell(1, unassignedMap, mode, {visualTheme}), expected, `${mode} 的缺失归属没有使用主题底色`);
    assert.deepEqual(colorForCell(2, unassignedMap, mode, {visualTheme}), visualTheme.water.fill);
  }
  for (const mode of ["cultures", "religions"]) {
    for (const gridCell of [0, 1]) {
      assert.deepEqual(colorForCell(gridCell, staleOwnerMap, mode, {visualTheme}), expected);
      assert.equal(pickPoliticalObject(staleOwnerMap, {gridCell, featureLand: true}, mode), null);
    }
    assert.notDeepEqual(colorForCell(2, staleOwnerMap, mode, {visualTheme}), expected);
    assert.equal(pickPoliticalObject(staleOwnerMap, {gridCell: 2, featureLand: true}, mode)?.id, 3);
  }
}
unassignedMap.grid.cells.region[0] = 0;
assert.notDeepEqual(colorForCell(0, unassignedMap, "regions"), [1, 1, 1, 1], "零号地理地区属于有效地区");
assert.deepEqual(createdTheme.water.fill.slice(0, 3), createdTheme.canvas.background.slice(0, 3), "水域与画布海洋背景没有共用颜色");
assert.deepEqual(createdTheme.lines.routePrimary.slice(0, 3), createdTheme.lines.routeSecondary.slice(0, 3), "道路颜色没有覆盖全部路线等级");
assert.deepEqual(createdTheme.labels.city.slice(0, 3), createdTheme.legend.text.slice(0, 3), "主要标签与图例没有共用颜色 token");
assert.equal(resolveLabelStyle({}, "zone", createdTheme).color, resolveLabelStyle({}, "custom", createdTheme).color, "地区标签没有继承用户主题的手工标签颜色");
assert.equal(resolveLabelStyle({}, "zone", createdTheme).strokeColor, resolveLabelStyle({}, "custom", createdTheme).strokeColor, "地区标签没有继承用户主题的手工标签衬边");
assert.deepEqual(createdTheme.scaleBar.foreground.slice(0, 3), createdTheme.scaleBar.text.slice(0, 3), "比例尺前景与文字没有共用颜色 token");

const map = generatePlaceholderMap({seed: "visual-theme-regression", cellsTarget: 3000, heightmapTemplate: "continents"});
map.visualTheme = {version: 2, preset: "default", overrides: {}, userThemes: []};
const history = new EditHistory();
replaceUserVisualThemes([]);
const beforeCreate = captureVisualThemeState(map, "default");
const afterCreate = {preset: seedDocument.id, userThemes: [seedDocument]};
history.execute(createSetUserVisualThemesCommand(beforeCreate, afterCreate, {label: "创建回归主题"}), {map});
assert.equal(map.visualTheme.preset, seedDocument.id);
assert.equal(map.visualTheme.userThemes.length, 1);

const updatedDocument = updateUserVisualThemeDocument(seedDocument.id, {
  land: "#123456",
  water: "#234567",
  stateBorder: "#345678",
  provinceBorder: "#456789",
  roads: "#56789a",
  primaryLabel: "#6789ab",
  scaleBarForeground: "#789abc",
  scaleBarBackground: "#102030"
});
const beforeUpdate = captureVisualThemeState(map, seedDocument.id);
const afterUpdate = {preset: seedDocument.id, userThemes: [updatedDocument]};
history.execute(createSetUserVisualThemesCommand(beforeUpdate, afterUpdate, {label: "编辑回归主题"}), {map});
assert.equal(resolveVisualTheme(seedDocument.id).land.fill[0], 0x12 / 255);
assert.equal(resolveLabelStyle({}, "zone", resolveVisualTheme(seedDocument.id)).color, "#6789ab", "地区标签没有跟随用户主题主要标签颜色");
history.undo({map});
assert.equal(exportVisualThemeDocument(seedDocument.id).colors.land, seedDocument.colors.land, "撤销没有恢复用户主题颜色");
history.redo({map});
assert.equal(exportVisualThemeDocument(seedDocument.id).colors.land, "#123456", "重做没有恢复用户主题颜色");

const roundTrip = parseMapDocument(stringifyMapDocument(createMapDocument(map, map.options)));
assert.equal(roundTrip.map.visualTheme.preset, seedDocument.id);
assert.equal(roundTrip.map.visualTheme.userThemes[0].colors.land, "#123456");

function channelSaturation(color) {
  const channels = color.slice(0, 3);
  const maximum = Math.max(...channels);
  const minimum = Math.min(...channels);
  return maximum > 0 ? (maximum - minimum) / maximum : 0;
}

const oldFixture = JSON.parse(await readFile(new URL("./fixtures/webgl-map-v1-minimal.json", import.meta.url), "utf8"));
const migratedOld = parseMapDocument(JSON.stringify(oldFixture));
assert.deepEqual(migratedOld.map.visualTheme.userThemes, [], "旧地图迁移没有补空用户主题列表");
const oldV2 = createMapDocument(map, map.options);
delete oldV2.map.visualTheme.userThemes;
const parsedOldV2 = parseMapDocument(stringifyMapDocument(oldV2));
assert.deepEqual(parsedOldV2.map.visualTheme.userThemes, [], "旧 v2 地图没有补空用户主题列表");
assert.deepEqual(createMapDocument(parsedOldV2.map, parsedOldV2.options).map.visualTheme.userThemes, [], "旧 v2 地图再导出没有补用户主题列表");

const storageValues = new Map();
const storage = {
  getItem: key => storageValues.get(key) ?? null,
  setItem: (key, value) => storageValues.set(key, value)
};
persistUserVisualThemes(storage);
replaceUserVisualThemes([]);
loadUserVisualThemes(storage);
assert.equal(exportVisualThemeDocument(seedDocument.id).colors.land, "#123456", "本地用户主题持久化没有恢复颜色");

const rendererSource = await readFile(new URL("../app/webgl-generator/src/renderer/placeholder-renderer.js", import.meta.url), "utf8");
const mapIoSource = await readFile(new URL("../app/webgl-generator/src/runtime/map-file-io.js", import.meta.url), "utf8");
const controlPanelSource = await readFile(new URL("../app/webgl-generator/src/ui/vue/components/ControlPanel.vue", import.meta.url), "utf8");
const stylesSource = await readFile(new URL("../app/webgl-generator/src/styles.css", import.meta.url), "utf8");
assert.match(rendererSource, /setThemeCssColor\(stage, "--theme-legend-text", legend\.text\)/, "图例 CSS token 链路缺失");
assert.match(rendererSource, /setThemeCssColor\(stage, "--theme-scale-line", scaleBar\.foreground\)/, "比例尺 CSS token 链路缺失");
assert.match(mapIoSource, /context\.filter = filter;[\s\S]*context\.drawImage\(scratch, 0, 0\)/, "PNG 没有复用主题画布滤镜");
assert.match(controlPanelSource, /<UiColorActionPanel[\s\S]*@apply="applyVisualThemeColor"/, "主题编辑没有复用共享颜色二级面板");
assert.equal([...controlPanelSource.matchAll(/class="[^"]*visual-theme-action-button[^"]*"/g)].length, 3, "主题动作组没有统一按钮类");
assert.match(controlPanelSource, /<label class="[^"]*visual-theme-action-button[^"]*">\s*<span>导入主题<\/span>\s*<input id="import-visual-theme-file"/s, "主题导入没有保留文件输入行为");
const actionStyle = stylesSource.match(/\.visual-theme-action-row > \.visual-theme-action-button\s*\{([^}]+)\}/)?.[1] || "";
for (const contract of ["height: 36px", "min-height: 36px", "padding: 8px 15px", "font-size: 14px", "font-weight: 700", "line-height: 1"]) {
  assert(actionStyle.includes(contract), `主题动作组缺少统一样式契约：${contract}`);
}
assert.match(stylesSource, /\.visual-theme-action-button\.el-button > span,[\s\S]*\.visual-theme-action-button\.file-import-action > span\s*\{[\s\S]*font:\s*inherit;[\s\S]*line-height:\s*inherit;/, "主题动作文字内盒没有继承统一规格");

console.log(JSON.stringify({
  ok: true,
  themeId: seedDocument.id,
  colors: exportVisualThemeDocument(seedDocument.id).colors,
  history: history.getStats(),
  roundTripThemes: roundTrip.map.visualTheme.userThemes.length,
  invalidRegistryUnchanged: true,
  actionTypographyUnified: true
}, null, 2));
