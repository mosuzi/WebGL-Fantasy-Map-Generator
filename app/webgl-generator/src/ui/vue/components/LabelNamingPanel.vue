<template>
  <UiMetricGrid :metrics="summaryMetrics" class-name="route-panel-summary" />

  <div class="route-panel-controls">
    <UiFilterInput :model-value="state.filter" placeholder="筛选标签 / 编号 / 类型 / 归属" @update:model-value="callbacks.onFilter" />
  </div>
  <UiObjectTable
    :columns="columns"
    :column-widths="state.columnWidths"
    :rows="visibleRows"
    :hover-row="state.open ? callbacks.onHover : null"
    :sort-key="state.sortKey"
    :sort-direction="state.sortDir"
    :sort-options="sortOptions"
    sortable
    @sort="callbacks.onSort"
    :selected-id="state.selectedLabelKey"
    row-id-key="key"
    :doubleClickAction="'edit'"
    empty-text="没有匹配的标签"
    :empty-action="labelEmptyAction"
    resizable-columns
    selectable-rows
    :selected-row-ids="selectedLabelKeys"
    @select="callbacks.onSelect"
    @locate="callbacks.onLocate"
    @edit="openRenameEditor"
    @empty-action="handleLabelManagementAction"
    @column-resize="callbacks.onColumnResize"
    @selection-change="selectedLabelKeys = $event"
  />

  <UiDetailGrid ref="detailGrid" :key="selected?.key" class-name="route-panel-details" empty-text="未选中标签" :rows="detailRows" />

  <UiPanelIoActions
    class-name="label-management-actions"
    label="标签新增删除"
    :actions="labelManagementActions"
    @action="handleLabelManagementAction"
  />

  <UiActionDock v-if="selected" host-id="LabelNamingPanel" v-model:active="activeAction" :actions="labelActions">


    <template #display>
      <UiNumberField
        class-name="label-priority-editor"
        label="显示优先级"
        :model-value="selected.priority"
        :min="0"
        :max="100"
        :step="1"
        @apply="priority => callbacks.onPriorityChange(selected, priority)"
      />
      <div class="label-layout-actions">
        <UiButton variant="secondary" :disabled="!selected.manualPriority" @click="callbacks.onPriorityReset(selected)">恢复自动优先级</UiButton>
        <UiButton variant="secondary" @click="callbacks.onPositionToggle(selected)">{{ selected.positionLocked ? '解锁位置' : '锁定当前位置' }}</UiButton>
      </div>
      <p class="label-layout-help">优先级参与碰撞与缩放筛选，但不会强制所有冲突标签同时显示；锁定位置保存世界锚点。</p>
    </template>
  </UiActionDock>
</template>

<script setup>
import {Delete, Plus, RefreshLeft, SetUp} from "@element-plus/icons-vue";
import {computed, nextTick, ref, watch} from "vue";
import UiActionDock from "./base/UiActionDock.vue";
import UiButton from "./base/UiButton.vue";
import UiDetailGrid from "./base/UiDetailGrid.vue";
import UiFilterInput from "./base/UiFilterInput.vue";
import UiMetricGrid from "./base/UiMetricGrid.vue";
import UiNumberField from "./base/UiNumberField.vue";
import UiObjectTable from "./base/UiObjectTable.vue";
import UiPanelIoActions from "./base/UiPanelIoActions.vue";
import {LABEL_TARGET_KIND} from "../../../runtime/object-kinds.js";
import {resolveLabelLayout} from "../../../runtime/label-layout-registry.js";
import {readObjectNote} from "../../../runtime/object-notes.js";
import {formatListCount, formatNumber as formatDisplayNumber} from "../../display-units.js";
import {compareListValues, compareRowsByKey} from "../../sort-utils.js";
import {useUnitPreferences} from "../composables/use-unit-preferences.js";
import {useVisibleRowSelection} from "../composables/use-visible-row-selection.js";

defineOptions({
  name: "LabelNamingPanel"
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

const sortOptions = Object.freeze([
  {key: "priority", label: "优先级"},
  {key: "type", label: "类型"},
  {key: "name", label: "名称"},
  {key: "id", label: "ID"}
]);

const columns = Object.freeze([
  {key: "id", label: "ID", align: "right"},
  {key: "type", label: "类型"},
  {key: "name", label: "名称"},
  {key: "owner", label: "归属"},
  {key: "status", label: "状态"},
  {key: "priority", label: "优先级", align: "right", format: value => formatNumber(value)}
]);

const rows = computed(() => {
  props.state.version;
  return labelRows(props.state.map);
});
const unitPreferences = useUnitPreferences();
const detailGrid = ref(null);
const activeAction = ref(null);
const renameRequestKey = ref(null);
const labelActions = Object.freeze([
  {key: "display", resultClass: "open-secondary", label: "显示布局", icon: SetUp}
]);
const visibleRows = computed(() => sortRows(filterRows(rows.value, props.state.filter), props.state.sortKey, props.state.sortDir));
const {selectedRowIds: selectedLabelKeys} = useVisibleRowSelection(visibleRows, {idKey: "key"});
const filterEmptyAction = computed(() => String(props.state.filter || "").trim()
  ? {key: "clear-filter", label: "清空筛选", icon: RefreshLeft}
  : null);
const defaultLabelEmptyAction = Object.freeze({key: "add", label: "新增标签", icon: Plus});
const labelEmptyAction = computed(() => filterEmptyAction.value || defaultLabelEmptyAction);
const selected = computed(() => rows.value.find(row => row.key === props.state.selectedLabelKey) || null);
const labelManagementActions = computed(() => [
  defaultLabelEmptyAction,
  {key: selected.value?.hidden ? "restore" : "delete", label: selected.value?.hidden ? "恢复标签" : "删除标签", icon: selected.value?.hidden ? RefreshLeft : Delete, disabled: !selected.value}
]);

const summaryMetrics = computed(() => [
  {label: "标签", value: formatListCount(visibleRows.value.length, rows.value.length)},
  {label: "城市", value: formatNumber(rows.value.filter(row => row.targetKind === LABEL_TARGET_KIND.CITY).length)},
  {label: "国家", value: formatNumber(rows.value.filter(row => row.targetKind === LABEL_TARGET_KIND.STATE).length)},
  {label: "省份", value: formatNumber(rows.value.filter(row => row.targetKind === LABEL_TARGET_KIND.PROVINCE).length)},
  {label: "手工", value: formatNumber(rows.value.filter(row => row.targetKind === LABEL_TARGET_KIND.CUSTOM).length)},
]);

const detailRows = computed(() => selected.value ? [
  {label: "类型", value: selected.value.type},
  {label: "名称", value: selected.value.name,
    editor: {value: selected.value.name, maxLength: 48, apply: value => props.callbacks.onRename?.(selected.value, value)}},
  {label: "归属", value: selected.value.owner},
  {label: "显示策略", value: selected.value.visibility},
  {label: "状态", value: selected.value.status},
  {label: "优先级", value: `${selected.value.priority}（${selected.value.manualPriority ? "手工" : "自动"}）`,
    editor: {type: "number", min: 0, max: 100, step: 1, value: selected.value.priority, apply: value => props.callbacks.onPriorityChange(selected.value, value)}},
  {label: "位置", value: selected.value.positionLocked ? `已锁定 ${formatPoint(selected.value.x, selected.value.y)}` : "自动世界锚点"},
  {label: "中心", value: selected.value.center},
  {label: "目标编号", value: selected.value.targetId},
  {label: "备注", value: selected.value.noteBody || "无",
    editor: {type: "note", value: selected.value.noteBody, maxLength: 1000, apply: body => props.callbacks.onNoteChange(selected.value, body)}}
] : []);

watch(() => selected.value?.key, key => {
  activeAction.value = null;
  if (renameRequestKey.value !== key) return;
  renameRequestKey.value = null;
  nextTick(() => {
    detailGrid.value?.edit("名称");
  });
});

function handleLabelManagementAction(key) {
  if (key === "clear-filter") {
    props.callbacks.onFilter?.("");
    return;
  }
  if (key === "add") {
    props.callbacks.onAdd?.();
    return;
  }
  if (!selected.value) return;
  if (key === "restore") props.callbacks.onRestore?.(selected.value);
  if (key === "delete") props.callbacks.onDelete?.(selected.value);
}

function openRenameEditor(row) {
  renameRequestKey.value = row?.key ?? null;
  if (selected.value?.key !== row?.key) props.callbacks.onSelect?.(row);
  nextTick(() => {
    if (selected.value?.key !== row?.key) return;
    renameRequestKey.value = null;
    detailGrid.value?.edit("名称");
  });
}

function labelRows(map) {
  return [...customLabelRows(map), ...cityLabelRows(map), ...stateLabelRows(map), ...provinceLabelRows(map)];
}

function customLabelRows(map) {
  return (map?.labels?.custom || [])
    .filter(label => label && Number.isInteger(label.id))
    .map(label => {
      const key = `${LABEL_TARGET_KIND.CUSTOM}:${label.id}`;
      const note = readObjectNote(map, {kind: "label", id: key});
      const layout = resolveLabelLayout(map, LABEL_TARGET_KIND.CUSTOM, label.id, null, {x: label.x, y: label.y, priority: 90000 - label.id, minScale: 0.25});
      return {
        key,
        id: label.id,
        targetId: label.id,
        targetKind: LABEL_TARGET_KIND.CUSTOM,
        type: "手工标签",
        name: label.text || `标签 #${label.id}`,
        owner: "手工",
        visibility: "随城市标签图层显示",
        status: layout.locked ? "显示 · 位置锁定" : "显示",
        hidden: false,
        center: formatPoint(layout.position.x, layout.position.y),
        x: layout.position.x,
        y: layout.position.y,
        priority: layout.priority,
        manualPriority: layout.manualPriority,
        positionLocked: layout.locked,
        rank: "custom",
        noteBody: note?.body || "",
        noteUpdatedAt: note?.updatedAt || ""
      };
    });
}

function cityLabelRows(map) {
  return (map?.settlements?.cities || [])
    .filter(city => city && !city.removed && Number.isInteger(city.id))
    .map(city => {
      const state = map?.politics?.states?.[city.state];
      const population = Number(city.population) || 0;
      const priority = (city.capital ? 100000 : 0) + (city.port ? 10000 : 0) + population;
      const key = `${LABEL_TARGET_KIND.CITY}:${city.id}`;
      const note = readObjectNote(map, {kind: "label", id: key});
      const layout = resolveLabelLayout(map, LABEL_TARGET_KIND.CITY, city.id, city, {x: city.x, y: city.y, priority, minScale: 0});
      return {
        key,
        id: city.id,
        targetId: city.id,
        targetKind: LABEL_TARGET_KIND.CITY,
        type: city.capital ? "首都标签" : city.port ? "港口标签" : "城市标签",
        name: city.name || `城市 #${city.id}`,
        ownerFullName: state?.fullName,
        owner: state?.name || "无国家",
        visibility: isHiddenLabel(map, LABEL_TARGET_KIND.CITY, city.id) ? "已隐藏，不在地图显示" : "随城市标签上限和缩放显示",
        status: isHiddenLabel(map, LABEL_TARGET_KIND.CITY, city.id) ? "隐藏" : layout.locked ? "显示 · 位置锁定" : "显示",
        hidden: isHiddenLabel(map, LABEL_TARGET_KIND.CITY, city.id),
        center: formatPoint(layout.position.x, layout.position.y),
        x: layout.position.x,
        y: layout.position.y,
        priority: layout.priority,
        manualPriority: layout.manualPriority,
        positionLocked: layout.locked,
        rank: city.capital ? "capital" : city.port ? "port" : "city",
        noteBody: note?.body || "",
        noteUpdatedAt: note?.updatedAt || ""
      };
    });
}

function stateLabelRows(map) {
  return (map?.politics?.states || [])
    .filter(state => state && (state.i || state.id) && !state.removed)
    .map(state => {
      const stateId = state.i ?? state.id;
      const capital = map?.pack?.burgs?.[state.capital];
      const point = stateLabelPoint(map, state);
      const key = `${LABEL_TARGET_KIND.STATE}:${stateId}`;
      const note = readObjectNote(map, {kind: "label", id: key});
      const autoPriority = Number(state.area || 0) + Number(state.burgs || 0) * 100;
      const layout = resolveLabelLayout(map, LABEL_TARGET_KIND.STATE, stateId, null, {x: point?.[0], y: point?.[1], priority: autoPriority, minScale: 0.5});
      return {
        key,
        id: stateId,
        targetId: stateId,
        targetKind: LABEL_TARGET_KIND.STATE,
        type: "国家名称",
        name: state.name || `国家 #${stateId}`,
        fullName: state.fullName,
        owner: capital?.name ? `首都 ${capital.name}` : "无首都",
        visibility: isHiddenLabel(map, LABEL_TARGET_KIND.STATE, stateId) ? "已隐藏，不在地图显示" : "国家视图下显示",
        status: isHiddenLabel(map, LABEL_TARGET_KIND.STATE, stateId) ? "隐藏" : layout.locked ? "显示 · 位置锁定" : "显示",
        hidden: isHiddenLabel(map, LABEL_TARGET_KIND.STATE, stateId),
        center: Number.isFinite(layout.position.x) ? formatPoint(layout.position.x, layout.position.y) : "none",
        x: layout.position.x,
        y: layout.position.y,
        priority: layout.priority,
        manualPriority: layout.manualPriority,
        positionLocked: layout.locked,
        rank: "state",
        noteBody: note?.body || "",
        noteUpdatedAt: note?.updatedAt || ""
      };
    });
}

function provinceLabelRows(map) {
  return (map?.politics?.provinces || [])
    .filter(province => province && (province.i || province.id) && !province.removed)
    .map(province => {
      const provinceId = province.i ?? province.id;
      const state = map?.politics?.states?.[province.state];
      const point = Array.isArray(province.pole) ? province.pole : map?.pack?.cells?.p?.[province.center];
      const key = `${LABEL_TARGET_KIND.PROVINCE}:${provinceId}`;
      const note = readObjectNote(map, {kind: "label", id: key});
      const hidden = isHiddenLabel(map, LABEL_TARGET_KIND.PROVINCE, provinceId);
      const autoPriority = Number(province.area || 0) + Number(province.burgs || 0) * 40;
      const layout = resolveLabelLayout(map, LABEL_TARGET_KIND.PROVINCE, provinceId, null, {x: point?.[0], y: point?.[1], priority: autoPriority, minScale: 0.8});
      return {
        key,
        id: provinceId,
        targetId: provinceId,
        targetKind: LABEL_TARGET_KIND.PROVINCE,
        type: "省份名称",
        name: province.name || `省份 #${provinceId}`,
        fullName: province.fullName,
        ownerFullName: state?.fullName,
        owner: state?.name || "无国家",
        visibility: hidden ? "已隐藏，不在地图显示" : "随省份名称图层和缩放显示",
        status: hidden ? "隐藏" : layout.locked ? "显示 · 位置锁定" : "显示",
        hidden,
        center: Number.isFinite(layout.position.x) ? formatPoint(layout.position.x, layout.position.y) : "none",
        x: layout.position.x,
        y: layout.position.y,
        priority: layout.priority,
        manualPriority: layout.manualPriority,
        positionLocked: layout.locked,
        rank: "province",
        noteBody: note?.body || "",
        noteUpdatedAt: note?.updatedAt || ""
      };
    });
}

function isHiddenLabel(map, targetKind, targetId) {
  return Array.isArray(map?.labels?.hidden?.[targetKind]) && map.labels.hidden[targetKind].includes(Number(targetId));
}

function stateLabelPoint(map, state) {
  const center = Number.isInteger(state.center) ? state.center : null;
  if (center !== null && map?.pack?.cells?.p?.[center]) return map.pack.cells.p[center];
  const gridCenter = Number.isInteger(state.gridCenter) ? state.gridCenter : null;
  if (gridCenter !== null) return map?.grid?.points?.[map.grid.cells.p?.[gridCenter]] || null;
  return null;
}

function filterRows(sourceRows, filter) {
  const query = filter.trim().toLowerCase();
  if (!query) return sourceRows;
  return sourceRows.filter(row =>
    String(row.id).includes(query)
    || row.type.toLowerCase().includes(query)
    || row.name.toLowerCase().includes(query)
    || row.fullName?.toLowerCase().includes(query)
    || row.owner.toLowerCase().includes(query)
    || row.ownerFullName?.toLowerCase().includes(query)
  );
}

function sortRows(sourceRows, key, direction) {
  return [...sourceRows].sort((a, b) => (
    compareRowsByKey(a, b, key, direction, {fallbackKey: null})
    || compareListValues(a.targetKind, b.targetKind)
    || compareListValues(a.id, b.id)
  ));
}

function formatPoint(x, y) {
  return `${formatNumber(x)}, ${formatNumber(y)}`;
}

function formatNumber(value) {
  return formatDisplayNumber(value, unitPreferences.value);
}
</script>
