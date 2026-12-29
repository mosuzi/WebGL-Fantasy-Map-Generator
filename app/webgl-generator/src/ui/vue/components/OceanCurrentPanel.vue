<template>
  <UiMetricGrid :metrics="summaryMetrics" class-name="ocean-current-panel-summary" />

  <div class="ocean-current-panel-controls list-filter-toolbar">
    <UiFilterInput :model-value="state.filter" placeholder="筛选洋流名称 / 冷暖类型" @update:model-value="callbacks.onFilter" />
    <div class="list-toolbar-actions">
      <UiButton variant="secondary" :disabled="worldRebuildBusy" @click="callbacks.onRegenerate?.()">仅重新计算洋流</UiButton>
      <UiButton v-if="!worldRebuildBusy" :disabled="worldRebuildBusy" @click="callbacks.onWorldRebuild?.()">重算气候与世界</UiButton>
      <UiButton v-else variant="danger" @click="callbacks.onCancelWorldRebuild?.()">取消重算</UiButton>
    </div>
  </div>

  <p v-if="worldRebuildBusy" class="ocean-current-world-status" role="status">{{ worldRebuildMessage }}</p>
  <details v-else-if="conflictSummary" class="ocean-current-world-conflicts">
    <summary>{{ conflictSummary }}</summary>
    <p v-if="diagnostics.cityConflicts.length">归属冲突可能影响省会重评。可在城市管理中选择“同步归属”，首府需先处理行政身份。</p>
    <p v-if="diagnostics.marketConflicts.length">市场中心缺失、重复或归属不符。请核对原址，确认是否解除市场锁后重算经济。</p>
    <UiFilterInput :model-value="conflictQuery" placeholder="筛选城市、政区或市场" @update:model-value="conflictQuery = $event; conflictPage = 0" />
    <p v-if="!conflicts.length">没有匹配的对象</p>
    <div v-for="issue in conflictRows" :key="issue.kind + issue.id" class="list-filter-toolbar">
      <span>{{ issue.label }}</span>
      <UiButton variant="secondary" @click="callbacks.onReviewConflict({kind: issue.kind, id: issue.id})">定位查看</UiButton>
    </div>
    <div v-if="pageCount > 1" class="list-toolbar-actions">
      <UiButton variant="secondary" :disabled="page === 0" @click="conflictPage = page - 1">上一页</UiButton>
      <span>{{ page + 1 }} / {{ pageCount }}</span>
      <UiButton variant="secondary" :disabled="page + 1 >= pageCount" @click="conflictPage = page + 1">下一页</UiButton>
    </div>
  </details>

  <UiRegenerationLockActions v-bind="regenerationLocks.actionProps" v-on="regenerationLocks.actionListeners" />
  <UiObjectTable
    v-bind="regenerationLocks.tableProps"
    v-on="regenerationLocks.tableListeners"
    :columns="columns"
    :rows="visibleRows"
    :hover-row="state.open ? callbacks.onHover : null"
    :selected-id="state.selectedId"
    empty-text="当前地图没有洋流"
    :empty-action="filterEmptyAction"
    selectable-rows
    :selected-row-ids="selectedRowIds"
    @select="callbacks.onSelect"
    @locate="callbacks.onLocate"
    @empty-action="handleEmptyAction"
    @selection-change="selectedRowIds = $event"
  />


  <UiDetailGrid :key="selected?.id" class-name="ocean-current-panel-details" empty-text="未选中洋流" :rows="detailRows" />

</template>

<script setup>
import {formatListCount} from "../../display-units.js";
import {inspectWorldMergeConflicts, worldConflictSummary} from "../../../runtime/world-merge-diagnostics.js";
import {RefreshLeft} from "@element-plus/icons-vue";
import {computed, ref} from "vue";
import UiButton from "./base/UiButton.vue";
import UiDetailGrid from "./base/UiDetailGrid.vue";
import UiFilterInput from "./base/UiFilterInput.vue";
import UiMetricGrid from "./base/UiMetricGrid.vue";
import UiObjectTable from "./base/UiObjectTable.vue";
import UiRegenerationLockActions from "./base/UiRegenerationLockActions.vue";
import {useRegenerationLockSelection} from "../composables/use-regeneration-lock-selection.js";

defineOptions({name: "OceanCurrentPanel"});

const props = defineProps({
  state: {type: Object, required: true},
  callbacks: {type: Object, default: () => ({})}
});

const selectedRowIds = ref([]);
const conflictQuery = ref("");
const conflictPage = ref(0);
const diagnostics = computed(() => {
  props.state.version;
  return inspectWorldMergeConflicts(props.state.open ? props.state.map : null);
});
const conflictSummary = computed(() => worldConflictSummary(diagnostics.value));
const conflicts = computed(() => {
  const map = props.state.map;
  const {cityConflicts, marketConflicts} = diagnostics.value;
  const owner = (state, province) => [map.pack.states[state]?.name, map.pack.provinces[province]?.name].filter(Boolean).join(" · ") || "未划分";
  const query = conflictQuery.value.trim().toLowerCase();
  return [
    ...marketConflicts.map(({id}) => ({kind: "economy-market", id, label: (map.pack.markets[id]?.name || "市场") + " · 中心待核对"})),
    ...cityConflicts.map(c => ({
      kind: "city", id: c.id,
      label: (map.settlements.cities[c.id].name || "城市") + (c.roleConflict ? "（首府）" : "")
        + " · 原属" + owner(c.state, c.province) + "，现位于" + owner(c.cellState, c.cellProvince)
    }))
  ].filter(item => item.label.toLowerCase().includes(query));
});
const pageSize = 4;
const pageCount = computed(() => Math.ceil(conflicts.value.length / pageSize));
const page = computed(() => Math.max(0, Math.min(conflictPage.value, pageCount.value - 1)));
const conflictRows = computed(() => conflicts.value.slice(page.value * pageSize, (page.value + 1) * pageSize));
const worldRebuildBusy = computed(() => props.state.worldRebuild?.busy && props.state.worldRebuild?.current?.name === "oceanCurrents.rebuildWorld");
const worldRebuildMessage = computed(() => props.state.worldRebuild?.current?.message || "正在重算洋流与世界");
const columns = Object.freeze([
  {key: "name", label: "名称"},
  {key: "temperatureLabel", label: "性质"},
  {key: "hemisphereLabel", label: "位置"},
  {key: "strengthLabel", label: "强度", align: "right"}
]);
const rows = computed(() => {
  props.state.version;
  return (props.state.map?.oceanCurrents?.currents || []).map(current => ({
    ...current,
    temperatureLabel: current.temperature === "warm" ? "暖流" : current.temperature === "cold" ? "寒流" : "中性漂流",
    hemisphereLabel: current.hemisphere === "north" ? "北半球" : current.hemisphere === "south" ? "南半球" : "赤道附近",
    circulationLabel: current.circulation === "counterclockwise" ? "逆时针" : "顺时针",
    strengthLabel: `${Math.round(Number(current.strength || 0) * 100)}%`
  }));
});
const visibleRows = computed(() => {
  const query = String(props.state.filter || "").trim().toLowerCase();
  if (!query) return rows.value;
  return rows.value.filter(row => `${row.name} ${row.temperatureLabel} ${row.hemisphereLabel}`.toLowerCase().includes(query));
});
const filterEmptyAction = computed(() => String(props.state.filter || "").trim()
  ? {key: "clear-filter", label: "清空筛选", icon: RefreshLeft}
  : null);
const regenerationLocks = useRegenerationLockSelection({panelId: "ocean-current-panel", kind: "ocean-current", rows: visibleRows});
const selected = computed(() => rows.value.find(row => String(row.id) === String(props.state.selectedId)) || null);
const selectedRows = regenerationLocks.selectedRows;
const warmCount = computed(() => rows.value.filter(row => row.temperature === "warm").length);
const coldCount = computed(() => rows.value.filter(row => row.temperature === "cold").length);
const algorithmLabel = computed(() => {
  const algorithm = props.state.map?.oceanCurrents?.algorithm;
  if (!algorithm) return "未生成";
  if (algorithm === "surface-gyres-v1") return "简化表层环流";
  if (algorithm === "surface-gyres-v2") return "增强表层环流";
  return algorithm;
});
const summaryMetrics = computed(() => [
  {label: "主要洋流", value: formatListCount(visibleRows.value.length, rows.value.length)},
  {label: "暖流", value: warmCount.value},
  {label: "寒流", value: coldCount.value},
  {label: "模型", value: algorithmLabel.value}
]);
const detailRows = computed(() => selected.value ? [
  {label: "名称", value: selected.value.name,
    editor: {value: selected.value.name, maxLength: 80, apply: value => props.callbacks.onRename?.(selected.value.id, value)}},
  {label: "海盆", value: `#${selected.value.basinFeatureId}`},
  {label: "性质", value: selected.value.temperatureLabel},
  {label: "半球", value: selected.value.hemisphereLabel},
  {label: "环流", value: selected.value.circulationLabel},
  {label: "强度", value: selected.value.strengthLabel},
  {label: "西边界增强", value: selected.value.westernBoundary ? "是" : "否"}
] : []);

function handleEmptyAction(key) {
  if (key === "clear-filter") props.callbacks.onFilter?.("");
}
</script>
