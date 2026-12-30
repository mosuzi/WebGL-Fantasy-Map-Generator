<template>
  <template v-if="state.object">
    <div class="object-details-title" aria-live="polite">
      <UiInlineValue v-if="canRename" ref="nameEditor" :key="identity" @end="editing && callbacks.onCancelEdit?.()" label="名称" :display="title"
        :editor="{value: editableName, maxLength: 48, apply: callbacks.onRename, className: 'object-name-editor'}" />
      <template v-else>{{ title }}</template>
    </div>
    <UiDetailGrid :key="identity" class-name="object-details-list" :rows="detailRowsWithState" />
    <div class="object-details-actions" role="group" aria-label="对象操作">
      <UiButton v-if="actionPolicy.canLocate" class="ui-icon-action" title="定位到地图" aria-label="定位到地图" @click="callbacks.onLocate">
        <ElIcon aria-hidden="true"><Location /></ElIcon>
      </UiButton>
      <UiButton v-if="canRenameFromNamebase" class="ui-icon-action" title="按名称库换名" aria-label="按名称库换名" @click="redrawName">
        <ElIcon aria-hidden="true"><MagicStick /></ElIcon>
      </UiButton>
      <UiButton v-if="isCity" variant="secondary" @click="callbacks.onOpenCityPanel?.()">城市管理</UiButton>
      <UiButton v-else-if="editAction && !inlineEdit" variant="secondary" @click="handleEditAction">{{ editAction.label }}</UiButton>
    </div>
    <p v-if="renameMessage" class="object-details-feedback" role="status">{{ renameMessage }}</p>
  </template>
</template>

<script setup>
import {computed, ref, watch} from "vue";
import {Location, MagicStick} from "@element-plus/icons-vue";
import UiButton from "./base/UiButton.vue";
import UiDetailGrid from "./base/UiDetailGrid.vue";
import UiInlineValue from "./base/UiInlineValue.vue";
import {populationUnitsToPeople, peopleToPopulationUnits, formatArea, formatDistance, formatMilitary, formatNumber, formatPopulation, formatPrecipitation, formatRiverFlow, formatRiverRunoffFlowRange} from "../../display-units.js";
import {useUnitPreferences} from "../composables/use-unit-preferences.js";
import {LABEL_TARGET_KIND, OBJECT_KIND, OBJECT_KIND_LABEL} from "../../../runtime/object-kinds.js";
import {MILITARY_ICON_LABELS, regimentIconVariant} from "../../../generator/regiment-symbols.js";
import {describeObjectDetailsActions, OBJECT_DETAILS_EDIT_MODE} from "../../../runtime/object-details-actions.js";
import {zoneTypeLabel} from "../../../runtime/zone-context.js";
import {
  cultureTypeLabel, cultureNameStyleLabel, religionTypeLabel, lakeTypeLabel,
  featureTypeLabel, featureGroupLabel, currentTemperatureLabel, hemisphereLabel, circulationLabel,
  routeTypeLabel, routeLevelLabel, zonePatternLabel, zoneCategoryLabel
} from "../../map-value-labels.js";
import {formatPlayerText, normalizeObjectDetailRows} from "../../object-detail-values.js";

defineOptions({
  name: "ObjectDetailsPanel"
});

const props = defineProps({
  state: {
    type: Object,
    required: true
  },
  callbacks: {
    type: Object,
    default: () => ({})
  }
});

const editing = computed(() => isSameObject(props.state.object, props.state.editingObject));
const title = computed(() => formatObjectTitle(props.state.object));
const actionPolicy = computed(() => describeObjectDetailsActions(props.state.object));
const editAction = computed(() => actionPolicy.value.edit);
const inlineEdit = computed(() => editAction.value?.mode === OBJECT_DETAILS_EDIT_MODE.INLINE_NAME);
const identity = computed(() => [props.state.object?.kind, props.state.object?.id, props.state.object?.targetKind, props.state.object?.targetId].join(":"));
const nameEditor = ref(null);
const renameMessage = ref("");
watch([title, () => props.state.object?.kind, () => props.state.object?.id, () => props.state.object?.targetKind, () => props.state.object?.targetId], () => { renameMessage.value = ""; });
watch([editing, nameEditor], ([active, editor]) => { if (active) editor?.start(); }, {flush: "post"});

function redrawName() {
  renameMessage.value = props.callbacks.onRenameFromNamebase?.() || "";
}

const isCity = computed(() => props.state.object?.kind === OBJECT_KIND.CITY);
const canRename = computed(() => canRenameObject(props.state.object));
const canRenameFromNamebase = computed(() => canRenameObjectFromNamebase(props.state.object));
const editableName = computed(() => props.state.object?.name || props.state.object?.text || props.state.object?.targetName || "");
const detailRowsWithState = computed(() => normalizeObjectDetailRows([
  ...detailRows(props.state.object)
]));
const unitPreferences = useUnitPreferences();

const OBJECT_TITLE_FORMATTERS = Object.freeze({
  [OBJECT_KIND.CITY]: object => `城市 ${playerText(object.name)}`,
  [OBJECT_KIND.LABEL]: object => `标签 ${playerText(object.text)}`,
  [OBJECT_KIND.MARKER]: object => `标记 ${formatMarkerTitle(object)}`,
  [OBJECT_KIND.NOTE]: object => `独立备注 ${playerText(object.name)}`,
  [OBJECT_KIND.ROUTE]: object => `路线 ${routeEndpoint(object.from, object.fromId)} → ${routeEndpoint(object.to, object.toId)}`,
  [OBJECT_KIND.ECONOMY_MARKET]: object => `市场 ${playerText(object.name)}`,
  [OBJECT_KIND.FEATURE]: object => `地貌单元 ${object.name === `${object.type} #${object.id}` ? `${featureTypeLabel(object.type)} #${object.id}` : playerText(object.name)}`,
  [OBJECT_KIND.OCEAN_CURRENT]: object => `洋流 ${playerText(object.name)}`,
  [OBJECT_KIND.TRADE_FLOW]: object => `贸易流 ${playerText(object.goodName, `#${playerText(object.id)}`)}`,
  [OBJECT_KIND.RIVER]: object => `河流 ${playerText(object.name, `#${playerText(object.id)}`)}`,
  [OBJECT_KIND.LAKE]: object => `湖泊 ${playerText(object.name, `#${playerText(object.id)}`)}`,
  [OBJECT_KIND.MEASUREMENT]: object => `测量 ${playerText(object.name)}`,
  [OBJECT_KIND.MILITARY]: object => `军团 ${playerText(object.name, `#${playerText(object.id)}`)}`,
  [OBJECT_KIND.DIPLOMACY_RELATION]: object => `外交 ${playerText(object.subjectName)} -> ${playerText(object.objectName)}`,
  [OBJECT_KIND.STATE]: object => `国家 ${playerText(object.fullName || object.name)}`,
  [OBJECT_KIND.PROVINCE]: object => `省份 ${playerText(object.name)}`,
  [OBJECT_KIND.CULTURE]: object => `文化 ${playerText(object.name)}`,
  [OBJECT_KIND.RELIGION]: object => `宗教 ${playerText(object.name)}`,
  [OBJECT_KIND.REGION]: object => `区域 ${playerText(object.name)}`,
  [OBJECT_KIND.ZONE]: object => `地区 ${playerText(object.name)}`
});

const OBJECT_DETAIL_ROWS = Object.freeze({
  [OBJECT_KIND.CITY]: object => [
    ...(object.type && object.type !== "city" ? [{label: "类型", value: {capital: "首都", provincial: "省会", port: "港口"}[object.type] || object.type}] : []),
    {label: "人口", value: formatPopulationValue(object.population), editor: {type: "number", label: "城市人口（人）",
      value: Math.round(populationUnitsToPeople(object.population, unitPreferences.value)), min: 0, max: 1000000000, step: 1,
      invalid: "请输入 0～1,000,000,000 的整数人数。", apply: people => props.callbacks.onPopulationChange(object.id, peopleToPopulationUnits(people, unitPreferences.value))}},
    {label: "国家", value: object.state},
    {label: "省份", value: object.province},
    {label: "对象 id", value: object.id, debug: true}
  ],
  [OBJECT_KIND.ROUTE]: object => [
    {label: "类型", value: routeTypeLabel(object.type)},
    {label: "等级", value: routeLevelLabel(object.level), omitEmpty: true},
    {label: "起点", value: routeEndpoint(object.from, object.fromId)},
    {label: "终点", value: routeEndpoint(object.to, object.toId)},
    {label: "长度", value: Number.isFinite(object.length) ? formatDistanceValue(object.length) : null, omitEmpty: true},
    {label: "命中距离", value: formatDistanceValue(object.distance), debug: true},
    {label: "对象 id", value: object.id, debug: true}
  ],
  [OBJECT_KIND.ECONOMY_MARKET]: object => [
    {label: "所属国家", value: object.state},
    {label: "中心城镇", value: object.centerBurg},
    {label: "商品种类", value: formatNumberValue(object.goods)},
    {label: "供给", value: formatNumberValue(object.supply)},
    {label: "需求", value: formatNumberValue(object.demand)},
    {label: "供需缺口", value: formatNumberValue(object.shortage)},
    {label: "过剩供给", value: formatNumberValue(object.surplus)}
  ],
  [OBJECT_KIND.FEATURE]: object => [
    {label: "类型", value: featureTypeLabel(object.type)},
    {label: "分组", value: featureGroupLabel(object.group)},
    {label: "边界", value: object.border ? "是" : "否"},
    {label: "采样格", value: formatNumberValue(object.cells)},
    {label: "面积", value: formatAreaValue(object.area)},
    {label: object.land ? "高度" : "水位", value: formatNumberValue(object.height)}
  ],
  [OBJECT_KIND.OCEAN_CURRENT]: object => [
    {label: "海盆", value: `#${object.basinFeatureId}`},
    {label: "性质", value: currentTemperatureLabel(object.temperature)},
    {label: "半球", value: hemisphereLabel(object.hemisphere)},
    {label: "环流", value: circulationLabel(object.circulation)},
    {label: "强度", value: `${Math.round(object.strength * 100)}%`},
    {label: "西边界增强", value: object.westernBoundary ? "是" : "否"}
  ],
  [OBJECT_KIND.TRADE_FLOW]: object => [
    {label: "商品", value: object.goodName || `商品 #${object.goodId}`},
    {label: "卖方", value: object.sellerName || `${object.sellerType} #${object.sellerId}`},
    {label: "买方", value: object.buyerName || `${object.buyerType} #${object.buyerId}`},
    {label: "来源", value: object.sourceLabel || object.source || "计划交易"},
    {label: "贸易距离", value: formatOptionalDistanceValue(object.tradeDistance)},
    {label: "数量", value: formatNumberValue(object.units)},
    {label: "基础单价", value: formatNumberValue(object.basePrice)},
    {label: "单价", value: formatNumberValue(object.price)},
    {label: "有效价", value: object.effectivePrice == null ? "无" : formatNumberValue(object.effectivePrice)},
    {label: "价差信号", value: object.priceSignalLabel || "无"},
    {label: "价差", value: object.priceDelta == null ? "无" : formatSignedNumberValue(object.priceDelta)},
    {label: "价格压力", value: object.pricePressure == null ? "无" : formatSignedNumberValue(object.pricePressure)},
    {label: "运距成本", value: formatNumberValue(object.distanceCost)},
    {label: "距离倍率", value: `${formatNumberValue(object.distanceMultiplier || 1)}x`},
    {label: "金额", value: formatNumberValue(object.value)},
    {label: "税额", value: formatNumberValue(object.tax)},
    {label: "命中距离", value: formatDistanceValue(object.distance), debug: true},
    {label: "deal id", value: object.id, debug: true}
  ],
  [OBJECT_KIND.MARKER]: object => [
    {label: "类型", value: object.label || object.type},
    {label: "类别", value: object.categoryLabel || object.category || "未知"},
    {label: "资源", value: object.resourceLabel || "无"},
    {label: "经济潜力", value: formatNumberValue(object.economicValue)},
    {label: "国家", value: object.state || object.data?.state || "无"},
    {label: "省份", value: object.province || object.data?.province || "无"},
    {label: "cell", value: `${object.cell} / pack ${object.packCell ?? object.data?.packCell ?? "none"}`, debug: true},
    {label: "数据", value: object.data, structured: true, debug: true},
    {label: "对象 id", value: object.id, debug: true}
  ],
  [OBJECT_KIND.LABEL]: object => [
    {label: "文本", value: object.text},
    {label: "目标类型", value: OBJECT_KIND_LABEL[object.targetKind] || (object.targetKind === "custom" ? "自定义" : object.targetKind)},
    {label: "目标名称", value: object.targetName},
    {label: "显示序位", value: object.rank === "n/a" ? null : object.rank, omitEmpty: true},
    {label: "对象 id", value: object.id, debug: true}
  ],
  [OBJECT_KIND.RIVER]: object => [
    {label: "名称", value: object.name || `#${object.id}`},
    {label: "类型", value: object.type},
    {label: "汇入干流", value: formatRiverParent(object)},
    {label: "流域主河", value: object.basinName ? `#${object.basinId} ${object.basinName}` : `#${object.basinId || object.id} ${object.name || ""}`},
    {label: "河网状态", value: formatRiverNetworkStatus(object)},
    {label: "汇流 cell", value: object.confluence >= 0 ? object.confluence : "—", debug: true},
    {label: "流量", value: formatRiverFlowValue(object.flux)},
    {label: "长度", value: formatDistanceValue(object.length)},
    {label: "汇水面积", value: formatHydrologyArea(object.hydrology)},
    {label: "流域均降水", value: formatHydrologyPrecipitation(object.hydrology)},
    {label: "物理估算", value: formatHydrologyFlowRange(object.hydrology)},
    {label: "诊断方式", value: formatHydrologyMethod(object.hydrology)},
    {label: "命中距离", value: formatDistanceValue(object.distance), debug: true},
    {label: "对象 id", value: object.id, debug: true}
  ],
  [OBJECT_KIND.LAKE]: object => [
    {label: "名称", value: object.name || `#${object.id}`},
    {label: "类型", value: lakeTypeLabel(object.type)},
    {label: "面积", value: formatAreaValue(object.area)},
    {label: "水位", value: formatNumberValue(object.height)},
    {label: "补给", value: formatNumberValue(object.flux)},
    {label: "蒸发", value: formatNumberValue(object.evaporation)},
    {label: "cell", value: object.firstCell, debug: true},
    {label: "对象 id", value: object.id, debug: true}
  ],
  [OBJECT_KIND.MILITARY]: object => [
    {label: "国家", value: object.state || object.stateId || "无"},
    {label: "态势", value: object.statusLabel || object.status || "未知"},
    {label: "主兵种", value: MILITARY_ICON_LABELS[regimentIconVariant(object)]},
    {label: "兵力", value: formatMilitaryValue(object.troops)},
    {label: "cell", value: object.cell ?? "none", debug: true},
    {label: "对象 id", value: object.id, debug: true}
  ],
  [OBJECT_KIND.NOTE]: object => [
    {label: "名称", value: object.name},
    {label: "内容", value: object.body, wide: true},
    {label: "位置", value: object.packCell, debug: true},
    {label: "对象 id", value: object.id, debug: true}
  ],
  [OBJECT_KIND.MEASUREMENT]: object => [
    {label: "名称", value: object.name},
    {label: "类型", value: measurementTypeLabel(object.type)},
    {label: "点数", value: object.displayPointCount ?? object.pointCount},
    {label: "距离", value: Number(object.distance) > 0 ? formatDistanceValue(object.distance) : null, omitEmpty: true},
    {label: "面积", value: Number(object.area) > 0 ? formatAreaValue(object.area) : null, omitEmpty: true},
    {label: "点位", value: object.points, structured: true, debug: true},
    {label: "对象 id", value: object.id, debug: true}
  ],
  [OBJECT_KIND.DIPLOMACY_RELATION]: object => [
    {label: "发起国", value: object.subjectName},
    {label: "对象国", value: object.objectName},
    {label: "关系", value: object.relationLabel || object.relation},
    {label: "方向", value: {from: object.from, to: object.to}, structured: true, debug: true},
    {label: "对象 id", value: object.id, debug: true}
  ],
  [OBJECT_KIND.STATE]: object => [
    {label: "全称", value: object.fullName || object.name},
    {label: "政体", value: object.government || object.formName},
    {label: "首都", value: object.capitalName},
    {label: "文化", value: object.culture},
    {label: "宗教", value: object.religion},
    {label: "中心 cell", value: object.centerCell, debug: true},
    {label: "对象 id", value: object.id, debug: true}
  ],
  [OBJECT_KIND.PROVINCE]: object => [
    {label: "所属国家", value: object.state},
    {label: "国家编号", value: object.stateId, debug: true},
    {label: "中心 cell", value: object.centerCell, debug: true},
    {label: "对象 id", value: object.id, debug: true}
  ],
  [OBJECT_KIND.CULTURE]: object => [
    {label: "类型", value: cultureTypeLabel(object.type)},
    {label: "命名风格", value: cultureNameStyleLabel(object.nameStyle)},
    {label: "区域数", value: formatNumberValue(object.cells)},
    {label: "人口", value: formatPopulationValue(object.population)},
    {label: "中心 cell", value: object.centerCell, debug: true},
    {label: "对象 id", value: object.id, debug: true}
  ],
  [OBJECT_KIND.RELIGION]: object => [
    {label: "类型", value: religionTypeLabel(object.type)},
    {label: "形态", value: religionTypeLabel(object.form)},
    {label: "文化", value: object.culture},
    {label: "区域数", value: formatNumberValue(object.cells)},
    {label: "人口", value: formatPopulationValue(object.population)},
    {label: "中心 cell", value: object.centerCell, debug: true},
    {label: "对象 id", value: object.id, debug: true}
  ],
  [OBJECT_KIND.REGION]: object => [
    {label: "类型", value: OBJECT_KIND_LABEL[object.type] || object.type || "区域"},
    {label: "对象 id", value: object.id, debug: true}
  ],
  [OBJECT_KIND.ZONE]: object => [
    {label: "类型", value: object.customTypeName || zoneTypeLabel(object.type)},
    {label: "类别", value: zoneCategoryLabel(object.category)},
    {label: "覆盖层", value: object.coverage === "base" ? "底区" : "覆盖区"},
    {label: "说明", value: object.description || "无"},
    {label: "基础影响", value: formatZoneEffects(object.effects)},
    {label: "事件摘要", value: object.summary},
    {label: "事件状态", value: object.statusLabel},
    ...(object.participants || []).map(participant => ({label: participantRoleLabel(participant.role), value: participant.name})),
    {label: "纹理", value: zonePatternLabel(object.pattern)},
    {label: "颜色", value: object.color},
    {label: "区域数", value: formatNumberValue(object.cells)},
    {label: "对象 id", value: object.id, debug: true}
  ]
});

function isSameObject(a, b) {
  return Boolean(a && b && a.kind === b.kind && a.id === b.id);
}

function formatObjectTitle(object) {
  if (!object) return "未知对象";
  return OBJECT_TITLE_FORMATTERS[object.kind]?.(object) || `${OBJECT_KIND_LABEL[object.kind] || "对象"} ${playerText(object.name || object.fullName || object.text, `#${playerText(object.id)}`)}`;
}

function detailRows(object) {
  if (!object) return [];
  return OBJECT_DETAIL_ROWS[object.kind]?.(object) || [{label: "类型", value: object.kind || "unknown"}];
}

function handleEditAction() {
  if (editing.value && editAction.value?.mode === OBJECT_DETAILS_EDIT_MODE.INLINE_NAME) {
    props.callbacks.onCancelEdit?.();
    return;
  }
  props.callbacks.onEdit?.();
}

function participantRoleLabel(role) {
  return ({attacker: "进攻方", defender: "防守方", invader: "入侵方", rebel: "叛乱方", ruler: "统治方", "source-religion": "传播宗教", "target-religion": "目标宗教", "initiator-religion": "发起宗教", origin: "来源", affected: "受影响对象"})[role] || role;
}

function formatZoneEffects(effects = {}) {
  return `宜居 ${effects.habitability ?? 0} / 通行 ×${effects.movementCost ?? 1} / 经济 ×${effects.economy ?? 1} / 防守 ${effects.defense ?? 0}`;
}

function canRenameObject(object) {
  return object?.kind === OBJECT_KIND.CITY || object?.kind === OBJECT_KIND.LAKE || (object?.kind === OBJECT_KIND.LABEL && (object.targetKind === LABEL_TARGET_KIND.CITY || object.targetKind === LABEL_TARGET_KIND.STATE));
}

function formatRiverParent(object) {
  if (object.networkStatus === "orphaned") {
    return object.parentId
      ? `下游无有效出口（→ #${object.parentId} ${object.parentName || ""}）`
      : "无有效出口";
  }
  if (!object.parentId) return "—";
  return `#${object.parentId} ${object.parentName || "未知干流"}`;
}

function formatRiverNetworkStatus(object) {
  if (object.networkStatus === "orphaned") return riverNetworkIssueLabel(object.networkIssue);
  return {
    valid: "河网正常",
    "lake-inlet": "入湖",
    "ocean-mouth": "入海",
    "border-outlet": "出界",
    orphaned: "无有效出口水系"
  }[object.networkStatus] || object.networkStatus || "河网正常";
}

function riverNetworkIssueLabel(issue) {
  return {
    "disconnected-path": "河道路径不连续",
    "invalid-water-outlet": "水体出口无效",
    "invalid-border-outlet": "出界位置无效",
    "invalid-downstream-basin": "下游根河无有效出口",
    "parent-cycle": "父河链循环",
    "missing-outlet": "根河无有效出口"
  }[issue] || "无有效出口水系";
}

function canRenameObjectFromNamebase(object) {
  if (object?.kind === OBJECT_KIND.CITY || object?.kind === OBJECT_KIND.RIVER || object?.kind === OBJECT_KIND.LAKE) return Number(object.id) >= 0;
  if (object?.kind === OBJECT_KIND.STATE) return Number(object.id) > 0;
  if (object?.kind !== OBJECT_KIND.LABEL) return false;
  if (object.targetKind === LABEL_TARGET_KIND.CITY) return Number(object.targetId ?? object.id) >= 0;
  if (object.targetKind === LABEL_TARGET_KIND.STATE) return Number(object.targetId ?? object.id) > 0;
  return false;
}

function formatMarkerTitle(object) {
  const icon = formatPlayerText(object.icon, "");
  return `${icon ? `${icon} ` : ""}${playerText(object.name || object.label || object.type)}`;
}

function routeEndpoint(name, id) {
  if (id === -1 || (id == null && name === "unknown")) return "无城市端点";
  return playerText(name, id >= 0 ? `#${id}` : "无城市端点");
}

function formatDistanceValue(value) {
  return formatDistance(value, unitPreferences.value);
}

function formatAreaValue(value) {
  return formatArea(value, unitPreferences.value);
}

function formatOptionalDistanceValue(value) {
  return Number.isFinite(value) ? formatDistance(value, unitPreferences.value) : "未知";
}

function formatPopulationValue(value) {
  return formatPopulation(value, unitPreferences.value);
}

function formatMilitaryValue(value) {
  return formatMilitary(value, unitPreferences.value);
}

function formatNumberValue(value) {
  return formatNumber(value, unitPreferences.value);
}

function formatRiverFlowValue(value) {
  return formatRiverFlow(value, unitPreferences.value);
}

function formatHydrologyArea(hydrology) {
  if (!hasHydrology(hydrology)) return "未知";
  return formatArea(hydrology.catchmentArea, unitPreferences.value);
}

function formatHydrologyPrecipitation(hydrology) {
  if (!hasHydrology(hydrology)) return "未知";
  return formatPrecipitation(hydrology.averagePrecipitation, unitPreferences.value);
}

function formatHydrologyFlowRange(hydrology) {
  if (!hasHydrology(hydrology)) return "未知";
  return `${formatRiverRunoffFlowRange(hydrology, unitPreferences.value)}（径流系数 0.2-0.5）`;
}

function formatHydrologyMethod(hydrology) {
  if (!hasHydrology(hydrology)) return "未知";
  return hydrology.method === "river-path-fallback" ? "河道近似" : "汇水累计";
}

function hasHydrology(hydrology) {
  return Number.isFinite(hydrology?.catchmentArea) && hydrology.catchmentArea > 0 && Number.isFinite(hydrology.averagePrecipitation);
}

function formatSignedNumberValue(value) {
  const numeric = Number(value || 0);
  return `${numeric > 0 ? "+" : ""}${formatNumber(numeric, unitPreferences.value)}`;
}

function measurementTypeLabel(type) {
  return {distance: "距离", area: "面积", curve: "曲线"}[type] || playerText(type, "测量");
}

function playerText(value, fallback = "未知") {
  return formatPlayerText(value, fallback);
}
</script>
