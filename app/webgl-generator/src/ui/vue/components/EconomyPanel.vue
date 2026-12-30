<template>
  <UiMetricGrid :metrics="summaryMetrics" class-name="economy-panel-summary" />

  <div class="economy-panel-controls list-filter-toolbar">
    <UiSegmented label="经济范围" :options="tabOptions" :model-value="state.tab" @select="callbacks.onTab" />
    <UiFilterInput :model-value="state.filter" placeholder="筛选商品 / 市场 / 城镇 / 国家 / 来源" @update:model-value="callbacks.onFilter" />
  </div>
  <section v-if="state.tab === 'deals'" class="economy-trade-query" aria-label="结构化贸易查询">
    <div class="economy-trade-query-grid">
      <UiSelectField input-id="economy-trade-state" label="国家" :model-value="tradeQuery.stateId" :options="tradeQueryOptions.states" @update:model-value="value => tradeQuery.stateId = value" />
      <UiSelectField input-id="economy-trade-province" label="行政区域" :model-value="tradeQuery.provinceId" :options="tradeQueryOptions.provinces" @update:model-value="value => tradeQuery.provinceId = value" />
      <UiSelectField input-id="economy-trade-market" label="市场" :model-value="tradeQuery.marketId" :options="tradeQueryOptions.markets" @update:model-value="value => tradeQuery.marketId = value" />
      <UiSelectField input-id="economy-trade-good" label="商品" :model-value="tradeQuery.goodId" :options="tradeQueryOptions.goods" @update:model-value="value => tradeQuery.goodId = value" />
      <label class="economy-trade-party-filter">
        <span>卖方</span>
        <UiFilterInput :model-value="tradeQuery.seller" placeholder="卖方名称或编号" @update:model-value="value => tradeQuery.seller = value" />
      </label>
      <label class="economy-trade-party-filter">
        <span>买方</span>
        <UiFilterInput :model-value="tradeQuery.buyer" placeholder="买方名称或编号" @update:model-value="value => tradeQuery.buyer = value" />
      </label>
    </div>
    <div class="economy-trade-query-summary">
      <span v-if="hasActiveTradeQuery">{{ tradeQuerySummary }}</span>
      <UiButton variant="secondary" :disabled="!hasActiveTradeQuery" @click="clearTradeQuery">清空全部筛选</UiButton>
    </div>
  </section>
  <section v-if="state.tab === 'markets'" class="economy-market-assignment" aria-label="市场归属编辑">
    <div class="economy-market-assignment-fields">
      <UiSelectField
        input-id="economy-market-assignment-target"
        label="目标市场"
        :model-value="state.targetMarketId ?? ''"
        :options="marketAssignmentOptions"
        @update:model-value="callbacks.onTargetMarketId"
      />
      <UiSliderField
        label="画笔大小"
        :model-value="state.assignmentRadius"
        :min="brushRadius.min"
        :max="brushRadius.max"
        :step="brushRadius.step"
        @input="callbacks.onAssignmentRadius"
      />
    </div>
    <div class="economy-market-assignment-actions">
      <UiButton variant="secondary" :active="state.marketAssignmentActive" @click="callbacks.onMarketAssignmentActive(!state.marketAssignmentActive)">
        {{ state.marketAssignmentActive ? "退出归属笔刷" : "编辑市场归属" }}
      </UiButton>
      <UiButton variant="secondary" :disabled="state.marketAssignmentActive" @click="callbacks.onRebuildEconomy">更新市场与贸易</UiButton>
    </div>
    <UiStateBanner
      v-if="state.marketAssignmentActive"
      kind="preview"
      title="市场归属预览"
      :message="marketAssignmentPreviewMessage"
      action-label="应用并更新"
      secondary-action-label="取消预览"
      @action="callbacks.onApplyMarketAssignment"
      @secondary-action="callbacks.onCancelMarketAssignment"
    />
  </section>
  <UiRegenerationLockActions
    v-if="state.tab !== 'goods'"
    v-bind="regenerationLocks.actionProps"
    v-on="regenerationLocks.actionListeners"
  />
  <UiObjectTable
    v-if="state.tab === 'goods'"
    :columns="goodColumns"
    :column-widths="goodColumnWidths"
    :rows="visibleGoodRows"
    :sort-key="state.sortKey"
    :sort-direction="state.sortDir"
    :sort-options="activeSortOptions"
    sortable
    @sort="callbacks.onSort"
    :selected-id="state.selectedGoodId"
    empty-text="没有匹配的商品"
    :empty-action="filterEmptyAction"
    resizable-columns
    selectable-rows
    :selected-row-ids="selectedEconomyRowIds"
    @select="callbacks.onSelectGood"
    @locate="callbacks.onLocate"
    @empty-action="handleEmptyAction"
    @column-resize="payload => callbacks.onColumnResize?.({...payload, table: 'goods'})"
    @selection-change="selectedEconomyRowIds = $event"
  />
  <UiObjectTable
    v-else-if="state.tab === 'markets'"
    v-bind="regenerationLocks.tableProps"
    v-on="regenerationLocks.tableListeners"
    :columns="marketColumns"
    :column-widths="marketColumnWidths"
    :rows="visibleMarketRows"
    :sort-key="state.sortKey"
    :sort-direction="state.sortDir"
    :sort-options="activeSortOptions"
    sortable
    @sort="callbacks.onSort"
    :selected-id="state.selectedMarketId"
    empty-text="没有匹配的市场"
    :empty-action="filterEmptyAction"
    resizable-columns
    selectable-rows
    :selected-row-ids="selectedEconomyRowIds"
    @select="callbacks.onSelectMarket"
    @locate="callbacks.onLocate"
    @empty-action="handleEmptyAction"
    @column-resize="payload => callbacks.onColumnResize?.({...payload, table: 'markets'})"
    @selection-change="selectedEconomyRowIds = $event"
  />
  <UiObjectTable
    v-else
    v-bind="regenerationLocks.tableProps"
    v-on="regenerationLocks.tableListeners"
    :columns="dealColumns"
    :column-widths="dealColumnWidths"
    :rows="visibleDealRows"
    :hover-row="state.open ? callbacks.onHover : null"
    :sort-key="state.sortKey"
    :sort-direction="state.sortDir"
    :sort-options="activeSortOptions"
    sortable
    @sort="callbacks.onSort"
    :selected-id="state.selectedDealId"
    empty-text="没有匹配的交易"
    :empty-action="filterEmptyAction"
    resizable-columns
    selectable-rows
    :selected-row-ids="selectedEconomyRowIds"
    @select="callbacks.onSelectDeal"
    @locate="callbacks.onLocate"
    @empty-action="handleEmptyAction"
    @column-resize="payload => callbacks.onColumnResize?.({...payload, table: 'deals'})"
    @selection-change="selectedEconomyRowIds = $event"
  />

  <UiPanelIoActions
    class-name="economy-panel-export-actions"
    label="经济列表操作"
    :export-actions="economyExportActions"
    @export="handleEconomyExport"
  />

  <p v-if="activeTotalRows > activeVisibleRows" class="economy-panel-limit">
    已显示 {{ formatNumber(activeVisibleRows) }} / {{ formatNumber(activeTotalRows) }}
  </p>

  <section v-if="economyDetail" class="economy-detail-card" aria-label="经济对象详情">
    <header class="economy-detail-header">
      <div>
        <span class="economy-detail-kicker">{{ economyDetail.kicker }}</span>
        <h3>{{ economyDetail.title }}</h3>
        <p>{{ economyDetail.subtitle }}</p>
      </div>
      <div class="economy-detail-badges">
        <span v-for="badge in economyDetail.badges" :key="badge">{{ badge }}</span>
      </div>
    </header>

    <form v-if="state.tab === 'goods' && selectedGood" class="economy-display-editor" @submit.prevent="applyGoodDisplay">
      <UiSwitchField label="在展示中可见" :checked="goodDisplayDraft.visible" @change="value => goodDisplayDraft.visible = value" />
      <label>
        <span>标签</span>
        <ElInput v-model="goodDisplayDraft.label" type="text" maxlength="48" />
      </label>
      <label>
        <span>图标</span>
        <ElInput v-model="goodDisplayDraft.icon" type="text" maxlength="8" />
      </label>
      <label class="economy-display-color-field">
        <span>颜色</span>
        <input v-model="goodDisplayDraft.color" type="color" />
        <code>{{ goodDisplayDraft.color }}</code>
      </label>
      <UiButton variant="secondary" button-type="submit">保存商品展示属性</UiButton>
    </form>

    <form v-else-if="state.tab === 'markets' && selectedMarket" class="economy-display-editor" @submit.prevent="applyMarketDisplay">
      <label>
        <span>名称</span>
        <ElInput v-model="marketDisplayDraft.name" type="text" maxlength="64" />
      </label>
      <label class="economy-display-color-field">
        <span>颜色</span>
        <input v-model="marketDisplayDraft.color" type="color" />
        <code>{{ marketDisplayDraft.color }}</code>
      </label>
      <UiButton variant="secondary" button-type="submit">保存市场展示属性</UiButton>
    </form>

    <UiPanelIoActions
      v-if="state.tab === 'deals' && selectedDeal"
      class-name="economy-deal-locate-actions"
      label="交易关联定位"
      :actions="dealLocateActions"
      @action="handleDealLocateAction"
    />

    <TradePathDiagnostic v-if="state.tab === 'deals' && selectedDeal" :map="state.map" :deal-id="state.selectedDealId ?? selectedDeal.id" :version="state.version" />
    <UiKeyValueGrid
      class-name="economy-detail-highlights"
      :items="economyDetail.highlights"
      variant="metric"
      :min-width="112"
      :auto-wide="false"
    />

    <div class="economy-detail-sections">
      <section v-for="section in economyDetail.sections" :key="section.title" class="economy-detail-section">
        <h4>{{ section.title }}</h4>
        <UiKeyValueGrid
          class-name="economy-detail-section-grid"
          :items="section.rows"
          variant="compact"
          :min-width="160"
          :wide-value-length="20"
        />
      </section>
    </div>
  </section>
  <p v-else class="economy-detail-empty">未选中经济对象</p>

  <section v-if="debugEnabled" class="economy-panel-diagnostics" aria-label="经济开发诊断">
    <div class="economy-panel-diagnostics-header">
      <h3>开发诊断</h3>
      <span>{{ diagnosticsSummary }}</span>
    </div>
    <UiDetailGrid class-name="economy-panel-diagnostic-grid" empty-text="暂无诊断" :rows="diagnosticRows" />
    <p v-if="metrics.diagnostics.samples.length" class="economy-panel-diagnostic-samples">
      {{ metrics.diagnostics.samples.join("；") }}
    </p>
  </section>
</template>

<script setup>
import {Location, RefreshLeft} from "@element-plus/icons-vue";
import {computed, reactive, watch} from "vue";
import UiButton from "./base/UiButton.vue";
import UiDetailGrid from "./base/UiDetailGrid.vue";
import UiFilterInput from "./base/UiFilterInput.vue";
import UiKeyValueGrid from "./base/UiKeyValueGrid.vue";
import UiMetricGrid from "./base/UiMetricGrid.vue";
import UiObjectTable from "./base/UiObjectTable.vue";
import UiPanelIoActions from "./base/UiPanelIoActions.vue";
import UiRegenerationLockActions from "./base/UiRegenerationLockActions.vue";
import UiSegmented from "./base/UiSegmented.vue";
import UiSelectField from "./base/UiSelectField.vue";
import UiSliderField from "./base/UiSliderField.vue";
import UiStateBanner from "./base/UiStateBanner.vue";
import UiSwitchField from "./base/UiSwitchField.vue";
import {createDistanceFormatter, formatListCount, formatDistance, formatNumber as formatDisplayNumber} from "../../display-units.js";
import {findByObjectId} from "../../object-id.js";
import {compareRowsByKey} from "../../sort-utils.js";
import {useDebugMode} from "../composables/use-debug-mode.js";
import {useUnitPreferences} from "../composables/use-unit-preferences.js";
import {useVisibleRowSelection} from "../composables/use-visible-row-selection.js";
import {useRegenerationLockSelection} from "../composables/use-regeneration-lock-selection.js";
import {BRUSH_RADIUS_ID, readBrushRadiusContract} from "../../../runtime/brush-radius-contract.js";
import {goodDisplayName, normalizeGoodDisplayProperties, normalizeMarketDisplayProperties} from "../../../generator/economy-display-properties.js";
import {buildTradeQueryOptions, EMPTY_TRADE_QUERY, marketLocateObject, queryTradeDeals} from "../../economy-trade-query.js";
import TradePathDiagnostic from "./TradePathDiagnostic.vue";

const brushRadius = readBrushRadiusContract(BRUSH_RADIUS_ID.ECONOMY_MARKET);

defineOptions({
  name: "EconomyPanel"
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
const callbacks = props.callbacks;
const unitPreferences = useUnitPreferences();
const debugEnabled = useDebugMode();
const ROW_LIMIT = 500;
const DEAL_ROW_LIMIT = 48;
const DEAL_METRIC_LIMIT = 120;
const tradeQuery = reactive({...EMPTY_TRADE_QUERY});

const tabOptions = Object.freeze([
  {value: "goods", label: "商品"},
  {value: "markets", label: "市场"},
  {value: "deals", label: "交易"}
]);

const goodSortOptions = Object.freeze([
  {key: "priceDelta", label: "价差"},
  {key: "shortage", label: "缺口"},
  {key: "stock", label: "库存"},
  {key: "tradeValue", label: "交易额"},
  {key: "deals", label: "交易"},
  {key: "value", label: "基价"},
  {key: "name", label: "名称"}
]);
const marketSortOptions = Object.freeze([
  {key: "priceDelta", label: "价差"},
  {key: "foreignCells", label: "跨国"},
  {key: "shortage", label: "缺口"},
  {key: "tradeValue", label: "交易额"},
  {key: "stock", label: "库存"},
  {key: "cells", label: "覆盖"},
  {key: "burgs", label: "城镇"},
  {key: "name", label: "名称"}
]);
const dealSortOptions = Object.freeze([
  {key: "value", label: "金额"},
  {key: "units", label: "数量"},
  {key: "price", label: "单价"},
  {key: "distance", label: "距离"},
  {key: "distanceCost", label: "运费"},
  {key: "routeLabel", label: "类型"}
]);

const goodColumns = Object.freeze([
  {key: "id", label: "ID", align: "right"},
  {key: "name", label: "商品"},
  {key: "color", label: "颜色", type: "color"},
  {key: "visibleLabel", label: "状态"},
  {key: "typeLabel", label: "类型"},
  {key: "value", label: "基价", align: "right", format: value => formatNumber(value)},
  {key: "effectivePrice", label: "有效价", align: "right", format: value => formatNumber(value)},
  {key: "priceDelta", label: "价差", align: "right", format: value => formatSignedNumber(value)},
  {key: "stock", label: "库存", align: "right", format: value => formatNumber(value)},
  {key: "shortage", label: "缺口", align: "right", format: value => formatNumber(value)},
  {key: "deals", label: "交易", align: "right", format: value => formatNumber(value)},
  {key: "tradeValue", label: "交易额", align: "right", format: value => formatNumber(value)}
]);
const marketColumns = Object.freeze([
  {key: "id", label: "ID", align: "right"},
  {key: "name", label: "市场"},
  {key: "color", label: "颜色", type: "color"},
  {key: "stateName", label: "国家"},
  {key: "cityName", label: "中心"},
  {key: "cells", label: "覆盖", align: "right", format: value => formatNumber(value)},
  {key: "foreignCells", label: "跨国", align: "right", format: value => formatNumber(value)},
  {key: "priceDelta", label: "价差", align: "right", format: value => formatSignedNumber(value)},
  {key: "stock", label: "库存", align: "right", format: value => formatNumber(value)},
  {key: "shortage", label: "缺口", align: "right", format: value => formatNumber(value)},
  {key: "tradeValue", label: "交易额", align: "right", format: value => formatNumber(value)}
]);
const dealColumns = Object.freeze([
  {key: "id", label: "ID", align: "right"},
  {key: "goodName", label: "商品"},
  {key: "sellerName", label: "卖方"},
  {key: "buyerName", label: "买方"},
  {key: "stateRouteLabel", label: "国家"},
  {key: "routeLabel", label: "类型"},
  {key: "distance", label: "距离", align: "right", format: value => formatDistanceValue(value)},
  {key: "distanceCost", label: "运费", align: "right", format: value => formatNumber(value)},
  {key: "units", label: "数量", align: "right", format: value => formatNumber(value)},
  {key: "value", label: "金额", align: "right", format: value => formatNumber(value)}
]);

const metrics = computed(() => {
  props.state.version;
  return buildEconomyMetrics(props.state.map, {
    includeDiagnostics: debugEnabled.value,
    dealRowLimit: DEAL_METRIC_LIMIT,
    selectedDealId: props.state.selectedDealId,
    dealSortKey: props.state.sortKey,
    dealSortDir: props.state.sortDir,
    dealQuery: tradeQuery,
    dealText: props.state.filter
  });
});
const activeSortOptions = computed(() => {
  if (props.state.tab === "markets") return marketSortOptions;
  if (props.state.tab === "deals") return dealSortOptions;
  return goodSortOptions;
});
const filteredGoodRows = computed(() => sortRows(filterRows(metrics.value.goods, props.state.filter), props.state.sortKey, props.state.sortDir));
const filteredMarketRows = computed(() => sortRows(filterRows(metrics.value.markets, props.state.filter), props.state.sortKey, props.state.sortDir));
const filteredDealRows = computed(() => sortRows(metrics.value.deals, props.state.sortKey, props.state.sortDir));
const visibleGoodRows = computed(() => filteredGoodRows.value.slice(0, ROW_LIMIT));
const visibleMarketRows = computed(() => filteredMarketRows.value.slice(0, ROW_LIMIT));
const visibleDealRows = computed(() => filteredDealRows.value.slice(0, DEAL_ROW_LIMIT));
const filterEmptyAction = computed(() => String(props.state.filter || "").trim()
  ? {key: "clear-filter", label: "清空筛选", icon: RefreshLeft}
  : null);
const goodColumnWidths = computed(() => tableColumnWidths("goods"));
const marketColumnWidths = computed(() => tableColumnWidths("markets"));
const dealColumnWidths = computed(() => tableColumnWidths("deals"));
const activeTotalRows = computed(() => {
  if (props.state.tab === "markets") return filteredMarketRows.value.length;
  if (props.state.tab === "deals") return metrics.value.dealQueryCount;
  return filteredGoodRows.value.length;
});
const activeVisibleRows = computed(() => {
  if (props.state.tab === "markets") return visibleMarketRows.value.length;
  if (props.state.tab === "deals") return visibleDealRows.value.length;
  return visibleGoodRows.value.length;
});
const activeVisibleRowObjects = computed(() => {
  if (props.state.tab === "markets") return visibleMarketRows.value;
  if (props.state.tab === "deals") return visibleDealRows.value;
  return visibleGoodRows.value;
});
const {
  selectedRowIds: selectedEconomyRowIds,
  selectedRows: selectedVisibleEconomyRows
} = useVisibleRowSelection(activeVisibleRowObjects);
const regenerationLockKind = computed(() => props.state.tab === "markets" ? "economy-market" : props.state.tab === "deals" ? "trade-flow" : "");
const regenerationLocks = useRegenerationLockSelection({
  panelId: "economy-panel",
  kind: regenerationLockKind,
  rows: activeVisibleRowObjects
});
const selectedEconomyRows = computed(() => props.state.tab === "goods"
  ? selectedVisibleEconomyRows.value
  : regenerationLocks.selectedRows.value);
const economyExportActions = computed(() => [
  {key: "csv", label: "导出 CSV", disabled: !activeTotalRows.value},
  {key: "json", label: "导出 JSON", disabled: !activeTotalRows.value},
  {key: "selected-csv", label: `导出选中 CSV ${formatNumber(selectedEconomyRows.value.length)}`, disabled: !selectedEconomyRows.value.length},
  {key: "selected-json", label: `导出选中 JSON ${formatNumber(selectedEconomyRows.value.length)}`, disabled: !selectedEconomyRows.value.length}
]);
const selectedGood = computed(() => findByObjectId(metrics.value.goods, props.state.selectedGoodId) || metrics.value.goods[0] || null);
const selectedMarket = computed(() => findByObjectId(metrics.value.markets, props.state.selectedMarketId) || metrics.value.markets[0] || null);
const selectedDeal = computed(() => findByObjectId(metrics.value.deals, props.state.selectedDealId) || metrics.value.deals[0] || null);
const marketAssignmentOptions = computed(() => metrics.value.markets.map(row => ({value: row.id, label: `${row.name}（${row.stateName}）`})));
const marketAssignmentPreviewMessage = computed(() => {
  const preview = props.state.assignmentPreview;
  if (!preview?.changed) return "在地图上拖动笔刷预览归属变化；取消不会修改经济数据。";
  const warnings = [];
  if (preview.crossStateCells) warnings.push(`跨国区域 ${formatNumber(preview.crossStateCells)} 个`);
  if (preview.unassignedStateCells) warnings.push(`无国家区域 ${formatNumber(preview.unassignedStateCells)} 个`);
  if (preview.invalidMarketCells || preview.waterCells) warnings.push("存在无效覆盖，不能应用");
  return `将更新 ${formatNumber(preview.changed)} 个区域${warnings.length ? `；${warnings.join("；")}` : "；未发现跨国或无国家区域"}`;
});
const tradeQueryOptions = computed(() => {
  props.state.version;
  return buildTradeQueryOptions(props.state.map?.pack || {});
});
const activeStructuredQueryCount = computed(() => Object.values(tradeQuery).filter(value => String(value ?? "").trim()).length);
const hasActiveTradeQuery = computed(() => activeStructuredQueryCount.value > 0 || Boolean(String(props.state.filter || "").trim()));
const tradeQuerySummary = computed(() => `组合条件 ${activeStructuredQueryCount.value} 项${props.state.filter ? "，含自由文本" : ""}`);
const goodDisplayDraft = reactive({visible: true, color: "#d7a84f", icon: "●", label: ""});
const marketDisplayDraft = reactive({name: "", color: "#4f9cc9"});

watch(
  () => selectedGood.value ? [selectedGood.value.id, selectedGood.value.visible, selectedGood.value.color, selectedGood.value.icon, selectedGood.value.label] : null,
  () => {
    if (!selectedGood.value) return;
    Object.assign(goodDisplayDraft, {
      visible: selectedGood.value.visible,
      color: selectedGood.value.color,
      icon: selectedGood.value.icon,
      label: selectedGood.value.label
    });
  },
  {immediate: true}
);

watch(
  () => selectedMarket.value ? [selectedMarket.value.id, selectedMarket.value.name, selectedMarket.value.color] : null,
  () => {
    if (!selectedMarket.value) return;
    Object.assign(marketDisplayDraft, {name: selectedMarket.value.name, color: selectedMarket.value.color});
  },
  {immediate: true}
);

const summaryMetrics = computed(() => [
  {label: "商品", value: formatListCount(props.state.tab === "goods" ? filteredGoodRows.value.length : metrics.value.summary.goods, metrics.value.summary.goods)},
  {label: "市场", value: formatListCount(props.state.tab === "markets" ? filteredMarketRows.value.length : metrics.value.summary.markets, metrics.value.summary.markets)},
  {label: "交易", value: formatListCount(props.state.tab === "deals" ? metrics.value.dealQueryCount : metrics.value.summary.deals, metrics.value.summary.deals)},
  {label: "资源点", value: formatNumber(metrics.value.summary.resourceMarkers)},
  {label: "总库存", value: formatNumber(metrics.value.summary.stock)},
  {label: "供需缺口", value: formatNumber(metrics.value.summary.shortage)},
  {label: "价格信号", value: formatNumber(metrics.value.summary.priceSignals)},
  {label: "交易额", value: formatNumber(metrics.value.summary.tradeValue)},
  ...(selectedEconomyRows.value.length ? [{label: "已选", value: formatNumber(selectedEconomyRows.value.length)}] : []),
]);

const economyDetail = computed(() => {
  if (props.state.tab === "markets") return selectedMarket.value ? buildMarketDetail(selectedMarket.value) : null;
  if (props.state.tab === "deals") return selectedDeal.value ? buildDealDetail(selectedDeal.value) : null;
  return selectedGood.value ? buildGoodDetail(selectedGood.value) : null;
});
const dealLocateTargets = computed(() => selectedDeal.value ? buildDealLocateTargets(selectedDeal.value) : []);
const dealLocateActions = computed(() => [
  {key: "deal", label: debugEnabled.value ? `定位交易 #${selectedDeal.value?.id ?? ""}` : "定位交易", icon: Location},
  ...dealLocateTargets.value.map((item, index) => ({key: `related-${index}`, label: item.label, icon: Location}))
]);

const diagnosticRows = computed(() => [
  {label: "无市场城镇", value: formatNumber(metrics.value.diagnostics.burgsWithoutMarket)},
  {label: "缺中心市场", value: formatNumber(metrics.value.diagnostics.marketsWithoutCenter)},
  {label: "无覆盖市场", value: formatNumber(metrics.value.diagnostics.marketsWithoutCells)},
  {label: "跨国区域", value: formatNumber(metrics.value.diagnostics.foreignMarketCells)},
  {label: "归属异常区域", value: formatNumber(metrics.value.diagnostics.invalidMarketCells)},
  {label: "无库存商品", value: formatNumber(metrics.value.diagnostics.goodsWithoutStock)},
  {label: "孤儿交易", value: formatNumber(metrics.value.diagnostics.invalidDeals)},
  {label: "无税交易", value: formatNumber(metrics.value.diagnostics.untaxedDeals)}
]);

const diagnosticsSummary = computed(() => {
  const total = metrics.value.diagnostics.totalIssues;
  return total ? `${formatNumber(total)} 项需复查` : "未发现明显异常";
});

watch(
  () => props.state.tab,
  () => {
    selectedEconomyRowIds.value = [];
  }
);

function buildGoodDetail(good) {
  return {
    kicker: "商品档案",
    title: good.name,
    subtitle: debugEnabled.value ? `${good.typeLabel} · good #${good.id}` : good.typeLabel,
    badges: [good.visibleLabel, `${formatNumber(good.deals)} 笔交易`],
    highlights: [
      {label: "有效价", value: formatNumber(good.effectivePrice)},
      {label: "价差", value: formatSignedNumber(good.priceDelta)},
      {label: "库存", value: formatNumber(good.stock)},
      {label: "交易额", value: formatNumber(good.tradeValue)}
    ],
    sections: filterDetailSections([
      {
        title: "价格信号",
        rows: [
          {label: "基价", value: formatNumber(good.value)},
          {label: "平均有效价", value: formatNumber(good.effectivePrice)},
          {label: "平均价差", value: formatSignedNumber(good.priceDelta)},
          {label: "价格压力", value: formatSignedNumber(good.pricePressure)}
        ]
      },
      {
        title: "供需",
        rows: [
          {label: "市场库存", value: formatNumber(good.stock)},
          {label: "市场需求", value: formatNumber(good.demand)},
          {label: "供需缺口", value: formatNumber(good.shortage)},
          {label: "过剩供给", value: formatNumber(good.surplus)}
        ]
      },
      {
        title: "来源与流向",
        rows: [
          {label: "资源区域", value: formatNumber(good.sourceCells)},
          {label: "生产记录", value: formatNumber(good.production)},
          {label: "流入 / 流出", value: `${formatNumber(good.tradeInUnits)} / ${formatNumber(good.tradeOutUnits)}`},
          {label: "交易记录", value: formatNumber(good.deals)}
        ]
      },
      {
        title: "调试",
        rows: [
          {label: "good id", value: good.id, debug: true},
          {label: "visible", value: good.visibleLabel, debug: true}
        ]
      }
    ])
  };
}

function applyGoodDisplay() {
  if (!selectedGood.value) return;
  callbacks.onGoodDisplayApply?.(selectedGood.value.id, {...goodDisplayDraft});
}

function applyMarketDisplay() {
  if (!selectedMarket.value) return;
  callbacks.onMarketDisplayApply?.(selectedMarket.value.id, {...marketDisplayDraft});
}

function clearTradeQuery() {
  Object.assign(tradeQuery, EMPTY_TRADE_QUERY);
  callbacks.onFilter?.("");
}

function handleDealLocateAction(key) {
  if (!selectedDeal.value) return;
  if (key === "deal") {
    callbacks.onLocate?.(selectedDeal.value);
    return;
  }
  const index = Number(String(key).replace("related-", ""));
  const item = dealLocateTargets.value[index];
  if (item?.object) callbacks.onLocateAssociation?.(item.object);
}

function tableColumnWidths(table) {
  const source = props.state.columnWidths || {};
  const prefix = `${table}.`;
  return Object.fromEntries(
    Object.entries(source)
      .filter(([key]) => key.startsWith(prefix))
      .map(([key, width]) => [key.slice(prefix.length), width])
  );
}

function handleEmptyAction(key) {
  if (key === "clear-filter") callbacks.onFilter?.("");
}

function buildMarketDetail(market) {
  return {
    kicker: "市场档案",
    title: market.name,
    subtitle: `${market.stateName} · ${market.cityName}`,
    badges: [...(debugEnabled.value ? [`market #${market.id}`] : []), `${formatNumber(market.burgs)} 城镇`],
    highlights: [
      {label: "覆盖", value: formatNumber(market.cells)},
      {label: "库存", value: formatNumber(market.stock)},
      {label: "缺口", value: formatNumber(market.shortage)},
      {label: "交易额", value: formatNumber(market.tradeValue)}
    ],
    sections: filterDetailSections([
      {
        title: "覆盖范围",
        rows: [
          {label: "覆盖区域", value: formatNumber(market.cells)},
          {label: "陆地覆盖", value: formatNumber(market.landCells)},
          {label: "本国覆盖", value: formatNumber(market.homeCells)},
          {label: "跨国覆盖", value: formatNumber(market.foreignCells)},
          {label: "无国家覆盖", value: formatNumber(market.unassignedStateCells)},
          {label: "覆盖城镇", value: formatNumber(market.burgs)}
        ]
      },
      {
        title: "库存与供需",
        rows: [
          {label: "库存", value: formatNumber(market.stock)},
          {label: "需求", value: formatNumber(market.demand)},
          {label: "供给", value: formatNumber(market.supply)},
          {label: "缺口", value: formatNumber(market.shortage)},
          {label: "过剩", value: formatNumber(market.surplus)},
          {label: "资源供给", value: formatNumber(market.resourceSupply)}
        ]
      },
      {
        title: "交易与价格",
        rows: [
          {label: "平均价差", value: formatSignedNumber(market.priceDelta)},
          {label: "价格信号商品", value: formatNumber(market.priceSignals)},
          {label: "流入 / 流出", value: `${formatNumber(market.tradeInValue)} / ${formatNumber(market.tradeOutValue)}`},
          {label: "交易额", value: formatNumber(market.tradeValue)}
        ]
      },
      {
        title: "调试",
        rows: [
          {label: "market id", value: market.id, debug: true},
          {label: "center burg", value: market.centerBurgId || "none", debug: true},
          {label: "cell", value: market.cell ?? "none", debug: true}
        ]
      }
    ])
  };
}

function buildDealDetail(deal) {
  return {
    kicker: "交易档案",
    title: deal.goodName,
    subtitle: `${deal.sellerName} -> ${deal.buyerName}`,
    badges: [...(debugEnabled.value ? [`deal #${deal.id}`] : []), deal.sourceLabel],
    highlights: [
      {label: "金额", value: formatNumber(deal.value)},
      {label: "数量", value: formatNumber(deal.units)},
      {label: "单价", value: formatNumber(deal.price)},
      {label: "距离", value: deal.distanceLabel}
    ],
    sections: filterDetailSections([
      {
        title: "交易双方",
        rows: [
          {label: "卖方", value: deal.sellerName},
          {label: "买方", value: deal.buyerName},
          {label: "卖方国家", value: deal.sellerStateName},
          {label: "买方国家", value: deal.buyerStateName},
          {label: "卖方行政区域", value: deal.sellerProvinceName},
          {label: "买方行政区域", value: deal.buyerProvinceName},
          {label: "卖方市场", value: deal.sellerMarketName || "无"},
          {label: "买方市场", value: deal.buyerMarketName || "无"},
          {label: "国家流向", value: deal.stateRouteLabel}
        ]
      },
      {
        title: "价格与金额",
        rows: [
          {label: "数量", value: formatNumber(deal.units)},
          {label: "基础单价", value: formatNumber(deal.basePrice)},
          {label: "单价", value: formatNumber(deal.price)},
          {label: "金额", value: formatNumber(deal.value)},
          {label: "税额", value: formatNumber(deal.tax)}
        ]
      },
      {
        title: "运输",
        rows: [
          {label: "类型", value: deal.routeLabel},
          {label: "来源", value: deal.sourceLabel},
          {label: "距离", value: deal.distanceLabel},
          {label: "运距成本", value: formatNumber(deal.distanceCost)},
          {label: "距离倍率", value: `${formatNumber(deal.distanceMultiplier)}x`}
        ]
      },
      {
        title: "调试",
        rows: [
          {label: "deal id", value: deal.id, debug: true},
          {label: "seller", value: `${deal.sellerType} #${deal.sellerId}`, debug: true},
          {label: "buyer", value: `${deal.buyerType} #${deal.buyerId}`, debug: true},
          {label: "source", value: deal.source || "scheduled", debug: true}
        ]
      }
    ])
  };
}

function filterDetailSections(sections) {
  return sections
    .map(section => ({...section, rows: section.rows.filter(row => !row?.debug || debugEnabled.value)}))
    .filter(section => section.rows.length);
}

watch(activeSortOptions, options => {
  if (options.some(option => option.key === props.state.sortKey)) return;
  callbacks.onSort?.(options[0]?.key || "id");
});

function buildEconomyMetrics(map, {includeDiagnostics = false, dealRowLimit = Infinity, selectedDealId = null, dealSortKey = "value", dealSortDir = "desc", dealQuery = EMPTY_TRADE_QUERY, dealText = ""} = {}) {
  const pack = map?.pack || {};
  const goods = (pack.goods || []).filter(good => good?.i);
  const markets = (pack.markets || []).filter(market => market?.i);
  const deals = (pack.deals || []).filter(deal => Number.isInteger(deal?.i));
  const aliveBurgs = includeDiagnostics ? (pack.burgs || []).filter(burg => burg?.i && !burg.removed) : [];
  const marketsById = new Map(markets.map(market => [market.i, market]));
  const stockByGood = new Map();
  const demandByGood = new Map();
  const supplyByGood = new Map();
  const shortageByGood = new Map();
  const surplusByGood = new Map();
  const effectivePriceByGood = new Map();
  const priceDeltaByGood = new Map();
  const pricePressureByGood = new Map();
  const tradeInUnitsByGood = new Map();
  const tradeOutUnitsByGood = new Map();
  const marketStock = new Map();
  const marketResourceSupply = new Map();
  const marketCells = countByValue(pack.cells?.market || []);
  const marketCoverage = summarizeMarketCoverage(pack);
  const marketBurgs = countBurgsByMarket(pack.burgs || []);
  const goodSourceCells = countByValue(pack.cells?.good || []);
  const goodProduction = countProductionByGood(pack.burgs || []);
  const goodDeals = new Map();
  const marketDeals = new Map();
  const bestMarketByGood = new Map();
  let totalTradeValue = 0;

  for (const market of markets) {
    let stock = 0;
    let resourceSupply = 0;
    for (const record of Object.values(market.goods || {})) {
      const goodId = Number(record.good || 0);
      const amount = Number(record.stock || 0);
      const demand = Number(record.demand || 0);
      const supply = Number(record.supply || amount);
      const shortage = Number(record.shortage || 0);
      const surplus = Number(record.surplus || 0);
      const effectivePrice = Number(record.effectivePrice ?? record.price ?? 0);
      const priceDelta = Number(record.priceDelta || 0);
      const pricePressure = Number(record.pricePressure || 0);
      const tradeInUnits = Number(record.tradeInUnits || 0);
      const tradeOutUnits = Number(record.tradeOutUnits || 0);
      stock += amount;
      stockByGood.set(goodId, round((stockByGood.get(goodId) || 0) + amount));
      demandByGood.set(goodId, round((demandByGood.get(goodId) || 0) + demand));
      supplyByGood.set(goodId, round((supplyByGood.get(goodId) || 0) + supply));
      shortageByGood.set(goodId, round((shortageByGood.get(goodId) || 0) + shortage));
      surplusByGood.set(goodId, round((surplusByGood.get(goodId) || 0) + surplus));
      effectivePriceByGood.set(goodId, averageAccumulator(effectivePriceByGood.get(goodId), effectivePrice));
      priceDeltaByGood.set(goodId, averageAccumulator(priceDeltaByGood.get(goodId), priceDelta));
      pricePressureByGood.set(goodId, averageAccumulator(pricePressureByGood.get(goodId), pricePressure));
      tradeInUnitsByGood.set(goodId, round((tradeInUnitsByGood.get(goodId) || 0) + tradeInUnits));
      tradeOutUnitsByGood.set(goodId, round((tradeOutUnitsByGood.get(goodId) || 0) + tradeOutUnits));
      const best = bestMarketByGood.get(goodId);
      if (!best || amount > best.stock) bestMarketByGood.set(goodId, {market, stock: amount});
    }
    for (const value of Object.values(market.resourceSupply || {})) resourceSupply += Number(value || 0);
    marketStock.set(market.i, round(stock));
    marketResourceSupply.set(market.i, round(resourceSupply));
  }

  for (const deal of deals) {
    const value = dealValue(deal);
    totalTradeValue = round(totalTradeValue + value);
    goodDeals.set(deal.good, accumulateDeal(goodDeals.get(deal.good), value));
    for (const marketId of dealMarketIds(deal)) marketDeals.set(marketId, accumulateDeal(marketDeals.get(marketId), value));
  }

  const goodRows = goods.map(good => {
    const display = normalizeGoodDisplayProperties(good);
    const dealStats = goodDeals.get(good.i) || {count: 0, value: 0};
    const bestMarket = bestMarketByGood.get(good.i)?.market || null;
    return {
      id: good.i,
      name: goodDisplayName(good),
      sourceName: good.name || `商品 #${good.i}`,
      ...display,
      typeLabel: goodTypeLabel(good),
      value: Number(good.value || 0),
      effectivePrice: averageValue(effectivePriceByGood.get(good.i)),
      priceDelta: averageValue(priceDeltaByGood.get(good.i)),
      pricePressure: averageValue(pricePressureByGood.get(good.i)),
      stock: stockByGood.get(good.i) || 0,
      demand: demandByGood.get(good.i) || 0,
      supply: supplyByGood.get(good.i) || 0,
      shortage: shortageByGood.get(good.i) || 0,
      surplus: surplusByGood.get(good.i) || 0,
      sourceCells: goodSourceCells.get(good.i) || 0,
      production: goodProduction.get(good.i) || 0,
      deals: dealStats.count,
      tradeInUnits: tradeInUnitsByGood.get(good.i) || 0,
      tradeOutUnits: tradeOutUnitsByGood.get(good.i) || 0,
      tradeValue: round(dealStats.value),
      visibleLabel: display.visible ? "显示" : "隐藏",
      searchText: "",
      locateObject: marketLocateObject(map, bestMarket)
    };
  }).map(withSearchText);

  const marketRows = markets.map(market => {
    const display = normalizeMarketDisplayProperties(market);
    const state = pack.states?.[market.state];
    const locateObject = marketLocateObject(map, market);
    const city = locateObject?.kind === "city" ? map.settlements.cities[locateObject.id] : null;
    const dealStats = marketDeals.get(market.i) || {count: 0, value: 0};
    const coverage = marketCoverage.byMarket.get(market.i) || emptyMarketCoverage();
    return withSearchText({
      id: market.i,
      name: display.name,
      color: display.color,
      centerBurgId: market.centerBurgId || 0,
      cell: market.cell ?? null,
      stateName: state?.fullName || state?.name || "无",
      cityName: city?.name || `城镇 #${market.centerBurgId || 0}`,
      cells: marketCells.get(market.i) || 0,
      landCells: coverage.landCells,
      homeCells: coverage.homeCells,
      foreignCells: coverage.foreignCells,
      unassignedStateCells: coverage.unassignedStateCells,
      burgs: marketBurgs.get(market.i) || 0,
      stock: marketStock.get(market.i) || 0,
      demand: Number(market.demandSummary?.demand || 0),
      supply: Number(market.demandSummary?.supply || 0),
      shortage: Number(market.demandSummary?.shortage || 0),
      surplus: Number(market.demandSummary?.surplus || 0),
      priceDelta: Number(market.priceSummary?.averageDelta || 0),
      priceSignals: Number(market.priceSummary?.pressureGoods || 0),
      tradeInValue: Number(market.priceSummary?.tradeInValue || 0),
      tradeOutValue: Number(market.priceSummary?.tradeOutValue || 0),
      resourceSupply: marketResourceSupply.get(market.i) || 0,
      deals: dealStats.count,
      tradeValue: round(dealStats.value),
      locateObject
    });
  });

  const invalidDealSamples = [];
  const {rows: dealRows, total: dealQueryCount} = buildDealRows(map, {
    dealRowLimit, selectedDealId, dealSortKey, dealSortDir, dealQuery, dealText
  }, includeDiagnostics ? invalidDealSamples : null);

  const diagnostics = includeDiagnostics
    ? buildEconomyDiagnostics({
      goods: goodRows,
      markets: marketRows,
      deals: dealRows,
      aliveBurgs,
      marketsById,
      marketCoverage,
      invalidDealSamples
    })
    : emptyDiagnostics();

  return {
    goods: goodRows,
    markets: marketRows,
    deals: dealRows,
    dealQueryCount,
    summary: {
      goods: goods.length,
      markets: markets.length,
      deals: deals.length,
      resourceMarkers: pack.markers?.filter(marker => marker?.category === "resource").length || map?.markers?.metadata?.resourceMarkers || 0,
      stock: round(sumRows(marketRows, "stock")),
      demand: round(sumRows(marketRows, "demand")),
      shortage: round(sumRows(marketRows, "shortage")),
      surplus: round(sumRows(marketRows, "surplus")),
      priceSignals: round(sumRows(marketRows, "priceSignals")),
      tradeValue: round(totalTradeValue)
    },
    diagnostics
  };
}

function buildDealRows(map, {dealRowLimit, selectedDealId, dealQuery, dealText, dealSortKey, dealSortDir}, invalidDealSamples = null) {
  const pack = map?.pack || {};
  const showDistance = createDistanceFormatter(unitPreferences.value);
  const {entries, total} = queryTradeDeals(pack, {cities: map?.settlements?.cities, query: dealQuery, text: dealText, limit: dealRowLimit, selectedDealId, sortKey: dealSortKey, sortDir: dealSortDir});
  const rows = entries.map(({deal, seller, buyer, good}) => {
    const distance = Number.isFinite(deal.distance) ? Number(deal.distance) : partyDistance(seller, buyer);
    const value = dealValue(deal);
    if (invalidDealSamples && (!good || !seller.valid || !buyer.valid) && invalidDealSamples.length < 5) {
      invalidDealSamples.push(`交易 #${deal.i}: ${good ? "" : "缺商品"}${seller.valid ? "" : " 缺卖方"}${buyer.valid ? "" : " 缺买方"}`.trim());
    }
    return {
      id: deal.i,
      goodId: deal.good,
      goodValid: Boolean(good),
      goodName: good ? goodDisplayName(good) : `商品 #${deal.good}`,
      sellerType: deal.sellerType,
      sellerId: deal.seller,
      sellerValid: seller.valid,
      sellerName: seller.name,
      sellerStateId: seller.stateId,
      sellerStateName: seller.stateName,
      sellerProvinceId: seller.provinceId,
      sellerProvinceName: seller.provinceName,
      sellerMarketId: seller.marketId,
      sellerMarketName: seller.marketName,
      sellerMarketCenterCityId: seller.marketCenterCityId,
      sellerCityId: seller.cityId,
      buyerType: deal.buyerType,
      buyerId: deal.buyer,
      buyerValid: buyer.valid,
      buyerName: buyer.name,
      buyerStateId: buyer.stateId,
      buyerStateName: buyer.stateName,
      buyerProvinceId: buyer.provinceId,
      buyerProvinceName: buyer.provinceName,
      buyerMarketId: buyer.marketId,
      buyerMarketName: buyer.marketName,
      buyerMarketCenterCityId: buyer.marketCenterCityId,
      buyerCityId: buyer.cityId,
      stateRouteLabel: stateRouteLabel(seller, buyer),
      routeLabel: routeLabel(deal),
      source: deal.source || "scheduled",
      sourceLabel: sourceLabel(deal.source),
      units: Number(deal.units || 0),
      basePrice: Number(deal.basePrice ?? deal.price ?? 0),
      price: Number(deal.price || 0),
      value,
      tax: Number(deal.tax || 0),
      distance,
      distanceCost: Number(deal.distanceCost || 0),
      distanceMultiplier: Number(deal.distanceMultiplier || 1),
      distanceLabel: Number.isFinite(distance) ? showDistance(distance) : "未知",
      locateObject: cityLocateObject(seller.cityId) || cityLocateObject(buyer.cityId)
    };
  });
  return {rows, total};
}

function emptyDiagnostics() {
  return {
    burgsWithoutMarket: 0,
    marketsWithoutCenter: 0,
    marketsWithoutCells: 0,
    foreignMarketCells: 0,
    invalidMarketCells: 0,
    goodsWithoutStock: 0,
    invalidDeals: 0,
    untaxedDeals: 0,
    totalIssues: 0,
    samples: []
  };
}

function buildEconomyDiagnostics({goods, markets, deals, aliveBurgs, marketsById, marketCoverage, invalidDealSamples}) {
  const burgsWithoutMarket = aliveBurgs.filter(burg => !burg.market || !marketsById.has(burg.market)).length;
  const marketsWithoutCenter = markets.filter(market => !market.centerBurgId).length;
  const marketsWithoutCells = markets.filter(market => !market.cells).length;
  const foreignMarketCells = Number(marketCoverage?.foreignCells || 0);
  const invalidMarketCells = Number(marketCoverage?.invalidCells || 0);
  const goodsWithoutStock = goods.filter(good => good.stock <= 0).length;
  const invalidDeals = deals.filter(deal => !deal.goodValid || !deal.sellerValid || !deal.buyerValid).length;
  const untaxedDeals = deals.filter(deal => !deal.tax).length;
  const samples = [
    ...invalidDealSamples,
    ...markets.filter(market => market.foreignCells > 0).slice(0, 3).map(market => `市场 #${market.id}: 跨国覆盖 ${market.foreignCells}`),
    ...markets.filter(market => !market.centerBurgId).slice(0, 3).map(market => `市场 #${market.id}: 缺中心城镇`),
    ...goods.filter(good => good.stock <= 0).slice(0, 3).map(good => `商品 #${good.id}: 无库存`)
  ].slice(0, 6);
  return {
    burgsWithoutMarket,
    marketsWithoutCenter,
    marketsWithoutCells,
    foreignMarketCells,
    invalidMarketCells,
    goodsWithoutStock,
    invalidDeals,
    untaxedDeals,
    totalIssues: burgsWithoutMarket + marketsWithoutCenter + marketsWithoutCells + foreignMarketCells + invalidMarketCells + goodsWithoutStock + invalidDeals,
    samples
  };
}

function exportCsv(rows = exportRows(), {selectedOnly = false} = {}) {
  if (!rows.length) return;
  const columns = exportColumns();
  const header = columns.map(column => csvEscape(column.label)).join(",");
  const body = rows.map(row => columns.map(column => csvEscape(exportValue(row, column.key))).join(","));
  const text = [header, ...body].join("\r\n");
  const suffix = selectedOnly ? "-selected" : "";
  downloadText(`fmg-economy-${props.state.tab}-${safeFilePart(props.state.map?.metadata?.seed)}${suffix}.csv`, text, "text/csv;charset=utf-8");
}

async function exportJson(rows = exportRows(), {selectedOnly = false} = {}) {
  if (!rows.length) return;
  const columns = exportColumns();
  const payload = {
    type: "fmg-economy-summary",
    exportMode: selectedOnly ? `selected-${props.state.tab}` : `current-${props.state.tab}-filter`,
    exportedAt: new Date().toISOString(),
    seed: props.state.map?.metadata?.seed || "",
    tab: props.state.tab,
    filter: props.state.filter || "",
    tradeQuery: {...tradeQuery},
    units: unitPreferences.value,
    sortKey: props.state.sortKey,
    sortDir: props.state.sortDir,
    summary: metrics.value.summary,
    count: rows.length,
    rows: rows.map(row => columns.reduce((record, column) => {
      record[column.key] = exportValue(row, column.key);
      return record;
    }, {}))
  };
  const suffix = selectedOnly ? "-selected" : "";
  // 行、汇总和单位均已固定，长表的字符串化和下载可让到下一次调度。
  if (rows.length > 2048 && globalThis.scheduler?.yield) await globalThis.scheduler.yield();
  downloadText(`fmg-economy-${payload.tab}-${safeFilePart(payload.seed)}${suffix}.json`, JSON.stringify(payload, null, 2), "application/json;charset=utf-8");
}

function handleEconomyExport(key) {
  if (key === "csv") exportCsv();
  if (key === "json") return exportJson();
  if (key === "selected-csv") exportCsv(selectedEconomyRows.value, {selectedOnly: true});
  if (key === "selected-json") return exportJson(selectedEconomyRows.value, {selectedOnly: true});
}

function exportRows() {
  if (props.state.tab === "markets") return filteredMarketRows.value;
  if (props.state.tab === "deals") {
    const {rows} = buildDealRows(props.state.map, {
      dealRowLimit: Infinity,
      dealQuery: tradeQuery,
      dealText: props.state.filter,
      dealSortKey: props.state.sortKey,
      dealSortDir: props.state.sortDir
    });
    return sortRows(rows, props.state.sortKey, props.state.sortDir);
  }
  return filteredGoodRows.value;
}

function exportColumns() {
  if (props.state.tab === "markets") return [
    {key: "id", label: "市场ID"},
    {key: "name", label: "市场"},
    {key: "stateName", label: "国家"},
    {key: "cityName", label: "中心城镇"},
    {key: "cells", label: "覆盖区域"},
    {key: "landCells", label: "陆地覆盖"},
    {key: "homeCells", label: "本国覆盖"},
    {key: "foreignCells", label: "跨国覆盖"},
    {key: "unassignedStateCells", label: "无国家覆盖"},
    {key: "burgs", label: "覆盖城镇"},
    {key: "stock", label: "库存"},
    {key: "demand", label: "需求"},
    {key: "supply", label: "供给"},
    {key: "shortage", label: "缺口"},
    {key: "surplus", label: "过剩"},
    {key: "priceDelta", label: "平均价差"},
    {key: "priceSignals", label: "价格信号商品"},
    {key: "tradeInValue", label: "流入额"},
    {key: "tradeOutValue", label: "流出额"},
    {key: "resourceSupply", label: "资源供给"},
    {key: "deals", label: "交易数"},
    {key: "tradeValue", label: "交易额"}
  ];
  if (props.state.tab === "deals") return [
    {key: "id", label: "交易ID"},
    {key: "goodName", label: "商品"},
    {key: "sellerName", label: "卖方"},
    {key: "buyerName", label: "买方"},
    {key: "sellerStateName", label: "卖方国家"},
    {key: "buyerStateName", label: "买方国家"},
    {key: "sellerProvinceName", label: "卖方行政区域"},
    {key: "buyerProvinceName", label: "买方行政区域"},
    {key: "sellerMarketName", label: "卖方市场"},
    {key: "buyerMarketName", label: "买方市场"},
    {key: "routeLabel", label: "类型"},
    {key: "sourceLabel", label: "来源"},
    {key: "units", label: "数量"},
    {key: "basePrice", label: "基础单价"},
    {key: "price", label: "单价"},
    {key: "value", label: "金额"},
    {key: "tax", label: "税额"},
    {key: "distance", label: "距离（地图单位）"},
    {key: "distanceLabel", label: "距离（显示单位）"},
    {key: "distanceCost", label: "运距成本"},
    {key: "distanceMultiplier", label: "距离倍率"}
  ];
  return [
    {key: "id", label: "商品ID"},
    {key: "name", label: "商品"},
    {key: "typeLabel", label: "类型"},
    {key: "value", label: "基价"},
    {key: "effectivePrice", label: "平均有效价"},
    {key: "priceDelta", label: "平均价差"},
    {key: "pricePressure", label: "平均价格压力"},
    {key: "stock", label: "库存"},
    {key: "demand", label: "需求"},
    {key: "supply", label: "供给"},
    {key: "shortage", label: "缺口"},
    {key: "surplus", label: "过剩"},
    {key: "sourceCells", label: "资源Cells"},
    {key: "production", label: "生产记录"},
    {key: "deals", label: "交易记录"},
    {key: "tradeInUnits", label: "流入数量"},
    {key: "tradeOutUnits", label: "流出数量"},
    {key: "tradeValue", label: "交易额"},
    {key: "visibleLabel", label: "可见"}
  ];
}

function exportValue(row, key) {
  const value = row?.[key];
  return typeof value === "number" ? round(value, 4) : value ?? "";
}

function sortRows(rows, key, direction) {
  return [...rows].sort((a, b) => compareRowsByKey(a, b, key, direction));
}

function filterRows(rows, filter) {
  const query = String(filter || "").trim().toLowerCase();
  if (!query) return rows;
  return rows.filter(row => row.searchText.includes(query) || String(row.id).includes(query));
}

function withSearchText(row) {
  return {
    ...row,
    searchText: Object.values(row)
      .filter(value => typeof value === "string" || typeof value === "number")
      .join(" ")
      .toLowerCase()
  };
}

function averageAccumulator(current, value) {
  if (!Number.isFinite(value)) return current || {sum: 0, count: 0};
  return {
    sum: round(Number(current?.sum || 0) + value),
    count: Number(current?.count || 0) + 1
  };
}

function averageValue(item) {
  return item?.count ? round(Number(item.sum || 0) / item.count, 3) : 0;
}

function summarizeMarketCoverage(pack = {}) {
  const byMarket = new Map();
  const validMarketIds = new Set((pack.markets || []).filter(market => market?.i).map(market => market.i));
  let invalidCells = 0;
  let foreignCells = 0;
  for (const cell of pack.cells?.i || []) {
    const marketId = Number(pack.cells?.market?.[cell] || 0);
    if (!marketId) continue;
    if (!validMarketIds.has(marketId)) {
      invalidCells++;
      continue;
    }
    const market = pack.markets?.[marketId];
    const item = ensureMarketCoverage(byMarket, marketId);
    item.cells++;
    if ((pack.cells.h?.[cell] || 0) >= 20) item.landCells++;
    const cellState = Number(pack.cells.state?.[cell] || 0);
    const marketState = Number(market?.state || 0);
    if (!cellState) item.unassignedStateCells++;
    else if (marketState && cellState === marketState) item.homeCells++;
    else {
      item.foreignCells++;
      foreignCells++;
    }
  }
  return {byMarket, invalidCells, foreignCells};
}

function ensureMarketCoverage(byMarket, marketId) {
  let item = byMarket.get(marketId);
  if (!item) {
    item = emptyMarketCoverage();
    byMarket.set(marketId, item);
  }
  return item;
}

function emptyMarketCoverage() {
  return {cells: 0, landCells: 0, homeCells: 0, foreignCells: 0, unassignedStateCells: 0};
}

function countByValue(values) {
  const counts = new Map();
  for (const value of values || []) {
    const id = Number(value || 0);
    if (!id) continue;
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  return counts;
}

function countBurgsByMarket(burgs) {
  const counts = new Map();
  for (const burg of burgs || []) {
    if (!burg?.i || burg.removed || !burg.market) continue;
    counts.set(burg.market, (counts.get(burg.market) || 0) + 1);
  }
  return counts;
}

function countProductionByGood(burgs) {
  const counts = new Map();
  for (const burg of burgs || []) {
    if (!burg?.i || burg.removed) continue;
    for (const record of burg.production || []) {
      if (!record.goodId) continue;
      counts.set(record.goodId, (counts.get(record.goodId) || 0) + 1);
    }
  }
  return counts;
}

function dealMarketIds(deal) {
  const ids = [];
  if (deal.sellerType === "market") ids.push(deal.seller);
  if (deal.buyerType === "market") ids.push(deal.buyer);
  return ids.filter(id => Number.isInteger(id) && id > 0);
}

function accumulateDeal(current = {count: 0, value: 0}, value) {
  return {count: current.count + 1, value: round(current.value + value)};
}

function stateRouteLabel(seller, buyer) {
  if (seller.stateId && buyer.stateId && seller.stateId === buyer.stateId) return `${seller.stateName} 内部`;
  return `${seller.stateName} -> ${buyer.stateName}`;
}

function partyDistance(a, b) {
  if (!Number.isFinite(a?.x) || !Number.isFinite(a?.y) || !Number.isFinite(b?.x) || !Number.isFinite(b?.y)) return null;
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function cityLocateObject(cityId) {
  return Number.isInteger(cityId) && cityId >= 0 ? {kind: "city", id: cityId} : null;
}

function buildDealLocateTargets(deal) {
  const candidates = [
    {label: `定位卖方：${deal.sellerName}`, object: cityLocateObject(deal.sellerCityId)},
    {label: `定位买方：${deal.buyerName}`, object: cityLocateObject(deal.buyerCityId)},
    {label: `定位卖方国家：${deal.sellerStateName}`, object: politicalLocateObject("state", deal.sellerStateId)},
    {label: `定位买方国家：${deal.buyerStateName}`, object: politicalLocateObject("state", deal.buyerStateId)},
    {label: `定位卖方行政区域：${deal.sellerProvinceName}`, object: politicalLocateObject("province", deal.sellerProvinceId)},
    {label: `定位买方行政区域：${deal.buyerProvinceName}`, object: politicalLocateObject("province", deal.buyerProvinceId)},
    {label: `定位卖方市场中心：${deal.sellerMarketName}`, object: deal.sellerMarketId ? cityLocateObject(deal.sellerMarketCenterCityId) : null},
    {label: `定位买方市场中心：${deal.buyerMarketName}`, object: deal.buyerMarketId ? cityLocateObject(deal.buyerMarketCenterCityId) : null}
  ].filter(item => item.object);
  const seen = new Set();
  return candidates.filter(item => {
    const key = `${item.object.kind}:${item.object.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function politicalLocateObject(kind, id) {
  const normalized = Number(id || 0);
  return normalized > 0 ? {kind, id: normalized} : null;
}

function dealValue(deal) {
  return round(Number(deal.units || 0) * Number(deal.price || 0));
}

function goodTypeLabel(good) {
  if (good.distribution && good.recipes?.length) return "复合";
  if (good.distribution) return "原料";
  if (good.recipes?.length) return "制品";
  return "商品";
}

function routeLabel(deal) {
  return `${partyTypeLabel(deal.sellerType)} -> ${partyTypeLabel(deal.buyerType)}`;
}

function partyTypeLabel(type) {
  return type === "market" ? "市场" : "城镇";
}

function sourceLabel(source) {
  return {
    scheduled: "计划交易",
    "market-resource": "市场资源",
    "marker-resource": "资源点"
  }[source] || source || "计划交易";
}

function sumRows(rows, key) {
  return rows.reduce((sum, row) => sum + Number(row[key] || 0), 0);
}

function formatNumber(value) {
  return formatDisplayNumber(value, unitPreferences.value);
}

function formatSignedNumber(value) {
  const numeric = Number(value || 0);
  return `${numeric > 0 ? "+" : ""}${formatNumber(numeric)}`;
}

function formatDistanceValue(value) {
  return Number.isFinite(value) ? formatDistance(value, unitPreferences.value) : "未知";
}

function round(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round((Number(value) || 0) * factor) / factor;
}

function csvEscape(value) {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function safeFilePart(value) {
  return String(value || "map").replace(/[^a-z0-9_-]+/gi, "-").replace(/^-+|-+$/g, "") || "map";
}

function downloadText(filename, text, type) {
  const blob = new Blob([text], {type});
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
</script>
