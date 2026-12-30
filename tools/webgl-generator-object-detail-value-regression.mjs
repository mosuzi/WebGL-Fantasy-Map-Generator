import assert from "node:assert/strict";
import fs from "node:fs";
import {resolveTradeFlow} from "../app/webgl-generator/src/runtime/object-resolver.js";
import {OBJECT_KIND} from "../app/webgl-generator/src/runtime/object-kinds.js";
import {
  formatPlayerText,
  formatStructuredDetailValue,
  joinPlayerDetailValues,
  normalizeObjectDetailRows
} from "../app/webgl-generator/src/ui/object-detail-values.js";

import {
  cultureTypeLabel, cultureNameStyleLabel, religionTypeLabel, religionScopeLabel, lakeTypeLabel,
  routeTypeLabel, routeLevelLabel, zonePatternLabel, zoneCategoryLabel, namebaseKindLabel
} from "../app/webgl-generator/src/ui/map-value-labels.js";
import {zoneTypeLabel} from "../app/webgl-generator/src/runtime/zone-context.js";

for (const [format, key, expected] of [
  [cultureTypeLabel, "River", "河流"], [cultureNameStyleLabel, "oriental", "东方"],
  [religionTypeLabel, "Folk", "民间信仰"], [religionScopeLabel, "global", "全图"],
  [lakeTypeLabel, "freshwater", "淡水湖"], [lakeTypeLabel, "fresh", "淡水湖"],
  [routeTypeLabel, "searoute", "海路"], [routeLevelLabel, "primary", "主要"],
  [zoneTypeLabel, "Invasion", "入侵区"], [zonePatternLabel, "cross", "交叉线"],
  [zoneCategoryLabel, "event", "事件"], [namebaseKindLabel, "generic", "通用"]
]) {
  assert.equal(format(key), expected);
  assert.equal(format("来自旧图的自定义文本"), "来自旧图的自定义文本");
}

const market = {i: 1, name: "药材市", goods: {8: {effectivePrice: 1.42, priceDelta: 0.36, pricePressure: 0.337}}};
const pack = {markets: [null, market], burgs: [null, {market: 1}], deals: [
  {i: 1, good: 8, price: 0.756, sellerType: "market", seller: 1, buyerType: "burg", buyer: 1}
]};
const project = () => resolveTradeFlow({pack}, {id: 1, priceDelta: 99, effectivePrice: 99, priceSignalLabel: "降价"});
const price = project();
assert.deepEqual([price.price, price.effectivePrice, price.priceDelta, price.pricePressure, price.priceSignalLabel],
  [0.756, 1.42, 0.36, 0.337, "涨价"], "交易详情须按买方市场重新读取价格，成交价与有效价不能混用");
market.goods[8] = {effectivePrice: 0, priceDelta: 0};
assert.equal(project().effectivePrice, 0);
assert.equal(project().priceSignalLabel, "平稳");
delete market.goods[8];
assert.equal(project().effectivePrice, null, "缺失记录不能伪造零价格");
assert.equal(project().priceSignalLabel, null);

assert.equal(formatPlayerText("可读文本"), "可读文本");
assert.equal(formatPlayerText({id: 1}, "未知"), "未知");
assert.equal(formatPlayerText("[object Object]", "未知"), "未知");
assert.equal(joinPlayerDetailValues(["甲", {id: 2}, "乙"]), "甲 / 乙");

const nested = {
  state: 3,
  tags: ["港口", "矿区"],
  weights: new Float32Array([0.25, 0.5, 0.75]),
  metadata: {source: "旧地图", internal: {revision: 2}}
};
const summary = formatStructuredDetailValue(nested);
assert.match(summary, /^\{/);
assert.match(summary, /"weights":\[0\.25,0\.5,0\.75\]/);
assert.doesNotMatch(summary, /\[object Object\]/);
assert.doesNotThrow(() => JSON.parse(summary));
const truncatedSummary = formatStructuredDetailValue({text: "长".repeat(500)}, {maxLength: 90});
assert.equal(JSON.parse(truncatedSummary).truncated, true);
assert.ok(truncatedSummary.length <= 90);

const circular = {name: "循环"};
circular.self = circular;
assert.match(formatStructuredDetailValue(circular), /\[循环引用\]/);
assert.equal(formatStructuredDetailValue({}), "");
assert.equal(formatStructuredDetailValue([]), "");

const rows = normalizeObjectDetailRows([
  {label: "名称", value: "旧对象"},
  {label: "错误标量", value: {id: 1}},
  {label: "旧字符串", value: "[object Object]"},
  {label: "结构摘要", value: nested, structured: true},
  {label: "TypedArray", value: new Uint16Array([2, 4, 6]), structured: true},
  {label: "空结构", value: {}, structured: true},
  {label: "空可选", value: null, omitEmpty: true}
]);
assert.deepEqual(rows.map(row => row.label), ["名称", "旧字符串", "结构摘要", "TypedArray"]);
assert.equal(rows.find(row => row.label === "旧字符串")?.value, "无");
assert.equal(rows.some(row => String(row.value).includes("[object Object]")), false);
assert.equal(rows.find(row => row.label === "TypedArray")?.value, "[2,4,6]");

const componentSource = fs.readFileSync(new URL("../app/webgl-generator/src/ui/vue/components/ObjectDetailsPanel.vue", import.meta.url), "utf8");
const sharedGridSource = fs.readFileSync(new URL("../app/webgl-generator/src/ui/vue/components/base/UiKeyValueGrid.vue", import.meta.url), "utf8");
assert.match(componentSource, /normalizeObjectDetailRows\(\[/, "对象详情没有在组件边界显式规范化值");
assert.match(componentSource, /value: formatAreaValue\(object\.area\)/, "湖泊详情必须使用与管理列表相同的面积单位");
assert.match(componentSource, /value: lakeTypeLabel\(object\.type\)/);
assert.match(componentSource, /value: object\.data, structured: true/, "marker 嵌套数据没有使用有限结构摘要");
for (const [constant, kind] of Object.entries(OBJECT_KIND)) {
  assert.match(componentSource, new RegExp(`\\[OBJECT_KIND\\.${constant}\\]: object => \\[`), `对象详情缺少 ${kind} 的领域行定义`);
}
assert.match(sharedGridSource, /function formatCellText\(value, fallback\)/, "共享键值网格契约被意外移除");

console.log(`对象详情值回归通过：${Object.keys(OBJECT_KIND).length} 类对象均有领域行，结构值有限摘要且不产生 [object Object]。`);
