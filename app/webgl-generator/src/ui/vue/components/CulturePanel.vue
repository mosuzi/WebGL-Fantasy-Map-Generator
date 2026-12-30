<template>
  <UiMetricGrid :metrics="summaryMetrics" class-name="culture-panel-summary" />

  <div class="inheritance-tree-launcher culture-tree-overview" aria-label="文化树总览">
    <div class="inheritance-tree-header">
      <span>文化树总览</span>
      <strong>{{ formatNumber(treeOverview.length) }}</strong>
    </div>
    <ElButton
      class="inheritance-tree-open"
      @click="treePanelOpen = true"
    >
      文化谱系
    </ElButton>
  </div>

  <UiTreeDisplayPanel
    v-model:open="treePanelOpen"
    title="文化树总览"
    :nodes="treeOverview"
    :selected-id="state.selectedCultureId"
    @select="selectTreeNode"
  />

  <div class="culture-panel-controls">
    <UiFilterInput :model-value="state.filter" placeholder="筛选名称 / 编号 / 类型 / 国家" @update:model-value="callbacks.onFilter" />
  </div>
  <UiRegenerationLockActions v-bind="regenerationLocks.actionProps" v-on="regenerationLocks.actionListeners" />
  <UiObjectTable
    v-bind="regenerationLocks.tableProps"
    v-on="regenerationLocks.tableListeners"
    :columns="columns"
    :column-widths="state.columnWidths"
    :rows="brushRows"
    :hover-row="state.open ? callbacks.onHover : null"
    :sort-key="state.sortKey"
    :sort-direction="state.sortDir"
    :sort-options="sortOptions"
    sortable
    @sort="callbacks.onSort"
    :selected-id="state.selectedCultureId"
    :doubleClickAction="'edit'"
    empty-text="没有匹配的文化"
    :empty-action="cultureEmptyAction"
    resizable-columns
    selectable-rows
    :selected-row-ids="selectedCultureIds"
    @select="callbacks.onSelect"
    @locate="callbacks.onLocate"
    @edit="openRenameEditor"
    @empty-action="handleListAction"
    @column-resize="callbacks.onColumnResize"
    @selection-change="updateTableSelection"
  />

  <UiPanelIoActions
    class-name="culture-panel-list-actions"
    label="文化列表操作"
    :actions="cultureListActions"
    @action="handleListAction"
  />

  <UiDetailGrid v-if="state.selectedCultureId !== 0" ref="detailGrid" :key="selected?.id" class-name="culture-panel-details" empty-text="未选中文化" :rows="detailRows" />

  <UiSliderField
    label="画笔大小"
    :model-value="state.assignmentRadius"
    :min="brushRadius.min"
    :max="brushRadius.max"
    :step="brushRadius.step"
    @input="callbacks.onAssignmentRadius"
  />

  <UiActionDock v-if="state.map" host-id="CulturePanel" v-model:active="activeAction" :actions="cultureActions" @select="handleActionSelect">
    <template #regenerate-names>
      <ElForm class="culture-naming-form" label-position="top" @submit.prevent="regenerateNames">
        <ElFormItem label="命名范围">
          <div class="culture-naming-scope">
            <strong>{{ namingScopeLabel }}</strong>
            <ElButton v-if="namingRows.length" link type="primary" :disabled="nameRequestPending" @click="clearNamingSelection">清除选择</ElButton>
          </div>
        </ElFormItem>
        <ElFormItem label="命名类型">
          <ElSelect v-model="nameType" aria-label="命名类型" :disabled="nameRequestPending">
            <ElOption v-for="option in nameTypeOptions" :key="option.key" :label="option.label" :value="option.key" />
          </ElSelect>
        </ElFormItem>
        <ElButton class="culture-naming-submit" type="primary" native-type="submit" :disabled="nameRequestPending">{{ nameRequestPending ? "正在生成名称" : "重新生成名称" }}</ElButton>
        <p v-if="nameRequestMessage" class="culture-name-result" role="status">{{ nameRequestMessage }}</p>
      </ElForm>
    </template>

    <template #expansion>
      <div class="social-expansion-editor" aria-label="文化中心与扩张编辑">
        <ElForm label-position="top" size="small">
          <ElFormItem label="分布中心">
            <ElInputNumber v-model="expansionDraft.center" :min="0" :step="1" controls-position="right" />
            <ElButton @click="callbacks.onCenterPickActive?.(!state.centerPickActive)">
              {{ state.centerPickActive ? "取消拾取" : "从画布拾取一次" }}
            </ElButton>
          </ElFormItem>
          <ElFormItem label="文化类型">
            <ElSelect v-model="expansionDraft.type">
              <ElOption v-for="type in cultureTypeOptions" :key="type" :label="type" :value="type" />
            </ElSelect>
          </ElFormItem>
          <ElFormItem label="扩张系数（0.1～10）">
            <ElInputNumber v-model="expansionDraft.expansionism" :min="0.1" :max="10" :step="0.1" :precision="1" controls-position="right" />
          </ElFormItem>
          <ElFormItem label="执行方式">
            <ElRadioGroup v-model="expansionDraft.mode">
              <ElRadioButton value="save">仅保存</ElRadioButton>
              <ElRadioButton value="reexpand">重新扩张</ElRadioButton>
            </ElRadioGroup>
          </ElFormItem>
          <ElCheckbox v-model="expansionDraft.includeReligions" :disabled="expansionDraft.mode !== 'reexpand'">同时更新宗教分布（默认关闭）</ElCheckbox>
        </ElForm>
        <ElAlert
          v-if="state.expansionPreview"
          :type="state.expansionPreview.valid ? 'info' : 'error'"
          :closable="false"
          :title="expansionPreviewText"
          show-icon
        />
        <div class="social-expansion-actions">
          <ElButton @click="inspectExpansion">查看影响范围</ElButton>
          <ElButton v-if="expansionDraft.mode === 'save'" type="primary" :disabled="!canApplyExpansion" @click="applyExpansion(false)">仅保存</ElButton>
          <ElButton v-else type="danger" :disabled="!canApplyExpansion" @click="applyExpansion(true)">确认并重新扩张</ElButton>
        </div>
      </div>
    </template>

  </UiActionDock>
</template>

<script setup>
import {cultureTypeLabel, cultureNameStyleLabel} from "../../map-value-labels.js";
import {Aim, Brush, Delete, MagicStick, Plus, Reading, Refresh, RefreshLeft} from "@element-plus/icons-vue";
import {computed, nextTick, ref, watch} from "vue";
import UiActionDock from "./base/UiActionDock.vue";
import UiDetailGrid from "./base/UiDetailGrid.vue";
import UiFilterInput from "./base/UiFilterInput.vue";
import UiMetricGrid from "./base/UiMetricGrid.vue";
import UiObjectTable from "./base/UiObjectTable.vue";
import UiPanelIoActions from "./base/UiPanelIoActions.vue";
import UiRegenerationLockActions from "./base/UiRegenerationLockActions.vue";
import UiSliderField from "./base/UiSliderField.vue";
import UiTreeDisplayPanel from "./base/UiTreeDisplayPanel.vue";
import {formatListCount, formatArea, formatNumber as formatDisplayNumber, formatPopulation} from "../../display-units.js";
import {findByObjectId, sameObjectId} from "../../object-id.js";
import {compareRowsByKey} from "../../sort-utils.js";
import {readObjectNote} from "../../../runtime/object-notes.js";
import {listMapCultures} from "../../../runtime/culture-directory.js";
import {useUnitPreferences} from "../composables/use-unit-preferences.js";
import {useVisibleRowSelection} from "../composables/use-visible-row-selection.js";
import {useRegenerationLockSelection} from "../composables/use-regeneration-lock-selection.js";
import {BRUSH_RADIUS_ID, readBrushRadiusContract} from "../../../runtime/brush-radius-contract.js";
import {CULTURE_NAME_TYPES} from "../../../runtime/culture-name-types.js";

const brushRadius = readBrushRadiusContract(BRUSH_RADIUS_ID.CULTURE);

defineOptions({
  name: "CulturePanel"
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
  {key: "cells", label: "区域"},
  {key: "population", label: "人口"},
  {key: "cities", label: "城市"},
  {key: "states", label: "国家"},
  {key: "depth", label: "层级"},
  {key: "id", label: "ID"}
]);

const columns = Object.freeze([
  {key: "id", label: "ID", align: "right"},
  {key: "name", label: "名称"},
  {key: "typeLabel", label: "类型"},
  {key: "parentName", label: "父级"},
  {key: "depth", label: "层", align: "right"},
  {key: "cells", label: "区域", align: "right", format: value => formatNumber(value)},
  {key: "population", label: "人口", align: "right", format: value => formatPopulationValue(value)},
  {key: "cities", label: "城市", align: "right", format: value => formatNumber(value)}
]);

const unitPreferences = useUnitPreferences();
const detailGrid = ref(null);
const activeAction = ref(null);
const renameRequestId = ref(null);
const nameType = ref("city");
const nameRequestPending = ref(false);
const nameRequestMessage = ref("");
const nameTypeOptions = [{key: "all", label: "全部名称类型"}, ...CULTURE_NAME_TYPES];
const treePanelOpen = computed({
  get: () => Boolean(props.state.treeOpen),
  set: value => props.callbacks.onTreeOpen?.(value)
});
const metrics = computed(() => {
  props.state.version;
  return buildCultureMetrics(props.state.map);
});
const treeOverview = computed(() => buildTreeOverview(metrics.value.rows, "根文化"));
const visibleRows = computed(() => sortRows(filterRows(metrics.value.rows, props.state.filter), props.state.sortKey, props.state.sortDir));
const unassigned = Object.freeze({id: 0, name: "无文化", locatable: false});
const brushRows = computed(() => {
  const filter = props.state.filter.trim();
  return props.state.map && (!filter || unassigned.name.includes(filter) || filter === "0")
    ? [...visibleRows.value, unassigned]
    : visibleRows.value;
});
const brushRow = computed(() => findByObjectId(brushRows.value, props.state.selectedCultureId));
watch(brushRow, row => {
  if (!row && props.state.assignmentActive) props.callbacks.onAssignmentActive?.(false);
});
const regenerationLocks = useRegenerationLockSelection({panelId: "culture-panel", kind: "culture", rows: visibleRows});
const {selectedRowIds: selectedCultureIds} = useVisibleRowSelection(visibleRows);
const selected = computed(() => findByObjectId(metrics.value.rows, props.state.selectedCultureId));
const expansionLocked = computed(() => regenerationLocks.isRowLocked(selected.value));
const canApplyExpansion = computed(() => !expansionLocked.value && props.state.expansionPreview?.valid
  && props.state.expansionPreview.code !== "regeneration_locked_noop");
const namingRows = computed(() => regenerationLocks.selectedRows.value.length
  ? regenerationLocks.selectedRows.value
  : selected.value && brushRow.value ? [selected.value] : []);
const namingScopeLabel = computed(() => namingRows.value.length > 1
  ? `选中的 ${namingRows.value.length} 个文化`
  : namingRows.value[0]?.name || "所有文化");
const parentOptions = computed(() => buildParentOptions(metrics.value.rows, selected.value, "根文化"));
const filterEmptyAction = computed(() => String(props.state.filter || "").trim()
  ? {key: "clear-filter", label: "清空筛选", icon: RefreshLeft}
  : null);
const cultureActions = computed(() => [
  ...(brushRow.value ? [{key: "assign", resultClass: "toggle-canvas-mode", label: props.state.assignmentActive ? "退出文化归属笔刷" : "编辑文化归属", icon: Brush, panel: false, active: props.state.assignmentActive}] : []),
  {key: "regenerate-names", resultClass: "open-secondary", label: "按文化重新生成命名", icon: Refresh, showEditingStatus: false},
  ...(selected.value ? [
    {key: "expansion", resultClass: "open-secondary", label: "中心与扩张", icon: Aim},
    {key: "namebase", resultClass: "open-other-panel", label: "名称库绑定", icon: Reading}
  ] : [])
]);
const cultureTypeOptions = Object.freeze(["Generic", "Hunting", "Highland", "River", "Lake", "Naval", "Nomadic"]);
const expansionDraft = ref({center: undefined, type: "Generic", expansionism: 1, mode: "save", includeReligions: false});
const expansionPreviewText = computed(() => {
  const preview = props.state.expansionPreview;
  if (!preview) return "";
  if (!preview.valid || preview.code === "regeneration_locked_noop") return preview.reason || "无法计算影响范围";
  return preview.mode === "reexpand"
    ? `预计更新 ${formatNumber(preview.changedPackCells || 0)} 个区域${preview.includeReligions ? `，并更新 ${formatNumber(preview.linkedReligionPackCells || 0)} 个宗教区域` : ""}`
    : `仅保存中心与 ${formatNumber(preview.parameterChanges?.length || 0)} 个参数，不改变覆盖`;
});
const defaultCultureEmptyAction = Object.freeze({key: "add", label: "新增空文化", icon: Plus});
const cultureEmptyAction = computed(() => filterEmptyAction.value || defaultCultureEmptyAction);
const cultureListActions = computed(() => [
  {key: "rename-visible", label: `按名称库重命名筛选结果 ${formatNumber(visibleRows.value.length)}`, icon: MagicStick, disabled: !visibleRows.value.length},
  defaultCultureEmptyAction,
  {
    key: "delete",
    label: "删除文化并清除归属",
    icon: Delete,
    disabled: !selected.value
  }
]);

const summaryMetrics = computed(() => [
  {label: "文化", value: formatListCount(visibleRows.value.length, metrics.value.total)},
  {label: "根系", value: formatNumber(metrics.value.roots)},
  {label: "分支文化", value: formatNumber(metrics.value.derived)},
  {label: "层级", value: formatNumber(metrics.value.maxDepth)},
  {label: "人口", value: formatPopulationValue(metrics.value.population)},
  {label: "城市", value: formatNumber(metrics.value.cities)},
  ...(props.state.lastAffected ? [{label: "本次影响", value: formatNumber(props.state.lastAffected || 0)}] : []),
]);

const detailRows = computed(() => selected.value ? [
  {label: "颜色", value: selected.value.color,
    editor: {type: "color", value: selected.value.color, apply: color => props.callbacks.onColorChange(selected.value.id, color)}},
  {label: "名称", value: selected.value.rawName,
    editor: {value: selected.value.rawName, maxLength: 48, apply: value => props.callbacks.onRename?.(selected.value.id, value)}},
  {label: "词根", value: selected.value.root},
  {label: "类型", value: selected.value.typeLabel, editor: {type: "select", value: selected.value.type, disabled: expansionLocked.value,
    options: cultureTypeOptions.map(type => ({value: type, label: cultureTypeLabel(type)})), apply: value => props.callbacks.onApplyExpansion?.({mode: "save", type: value})}},
  {label: "父级", value: selected.value.parentName,
    editor: {type: "select", value: selected.value.parentId, options: parentOptions.value, apply: id => props.callbacks.onParentChange(selected.value.id, id)}},
  {label: "子级", value: formatNumber(selected.value.childCount)},
  {label: "继承路径", value: selected.value.treePath},
  {label: "命名风格", value: selected.value.nameStyleLabel},
  {label: "扩张", value: formatNumber(selected.value.expansionism), editor: {type: "number", value: selected.value.expansionism,
    min: 0.1, max: 10, step: 0.1, disabled: expansionLocked.value, apply: value => props.callbacks.onApplyExpansion?.({mode: "save", expansionism: value})}},
  {label: "中心 pack cell", value: selected.value.centerCell, debug: true, editor: {type: "number", value: selected.value.centerCell, min: 0, step: 1, disabled: expansionLocked.value,
    apply: value => props.callbacks.onApplyExpansion?.({mode: "save", center: value})}},
  {label: "中心 grid cell", value: selected.value.gridCenterCell, debug: true},
  {label: "覆盖区域", value: formatNumber(selected.value.cells)},
  {label: "面积", value: formatAreaValue(selected.value.area)},
  {label: "乡村人口", value: formatPopulationValue(selected.value.rural)},
  {label: "城市人口", value: formatPopulationValue(selected.value.urban)},
  {label: "城市", value: formatNumber(selected.value.cities)},
  {label: "备注", value: selected.value.noteBody || "无",
    editor: {type: "note", value: selected.value.noteBody, maxLength: 1000, apply: body => props.callbacks.onNoteChange(selected.value.id, body)}},
  {label: "主要国家", value: selected.value.stateSummary}
] : []);

watch(() => selected.value?.id, id => {
  if (activeAction.value !== "regenerate-names") activeAction.value = null;
  resetExpansionDraft();
  if (!sameObjectId(renameRequestId.value, id)) return;
  renameRequestId.value = null;
  nextTick(() => {
    detailGrid.value?.edit("名称");
  });
}, {immediate: true});

watch(() => props.state.pickedExpansionCenter, center => {
  if (Number.isInteger(center)) expansionDraft.value.center = center;
});

watch([expansionDraft, expansionLocked], () => props.callbacks.onExpansionDraftChange?.(), {deep: true});

function resetExpansionDraft() {
  const row = selected.value;
  if (!row) return;
  const center = Number(row.centerCell);
  expansionDraft.value = {
    center: Number.isInteger(center) && center >= 0 ? center : undefined,
    type: cultureTypeOptions.includes(row.type) ? row.type : "Generic",
    expansionism: Number.isFinite(Number(row.expansionism)) ? Number(row.expansionism) : 1,
    mode: "save",
    includeReligions: false
  };
}

function expansionOptions(confirm = false) {
  const {center, ...options} = expansionDraft.value;
  return Number.isInteger(center) ? {...options, center, confirm} : {...options, confirm};
}

function inspectExpansion() {
  props.callbacks.onInspectExpansion?.(expansionOptions(false));
}

function applyExpansion(confirm) {
  return props.callbacks.onApplyExpansion?.(expansionOptions(confirm));
}

function selectTreeNode(node) {
  props.callbacks.onSelect?.(node);
}

function handleActionSelect(actionKey) {
  if (actionKey === "regenerate-names" && !nameRequestPending.value) nameRequestMessage.value = "";
  if (actionKey === "expansion") resetExpansionDraft();
  if (actionKey === "assign") {
    activeAction.value = null;
    props.callbacks.onAssignmentActive?.(!props.state.assignmentActive);
    return;
  }
  if (actionKey !== "namebase" || !selected.value) return;
  activeAction.value = null;
  props.callbacks.onNamebaseBinding?.(selected.value.id);
}

function clearNamingSelection() {
  selectedCultureIds.value = [];
  regenerationLocks.handleSelectionChange([]);
  nameRequestMessage.value = "";
  props.callbacks.onClearSelection?.();
}

function updateTableSelection(ids) {
  selectedCultureIds.value = ids;
  if (!ids.length) props.callbacks.onClearSelection?.();
}

async function regenerateNames() {
  if (nameRequestPending.value) return;
  nameRequestPending.value = true;
  nameRequestMessage.value = "";
  try {
    nameRequestMessage.value = await props.callbacks.onRegenerateRelatedNames?.({
      cultureIds: namingRows.value.map(row => row.id),
      type: nameType.value
    });
  } finally {
    nameRequestPending.value = false;
  }
}

function openRenameEditor(row) {
  if (!row?.id) return;
  renameRequestId.value = row?.id ?? null;
  if (!sameObjectId(selected.value?.id, row?.id)) props.callbacks.onSelect?.(row);
  nextTick(() => {
    if (!sameObjectId(selected.value?.id, row?.id)) return;
    renameRequestId.value = null;
    detailGrid.value?.edit("名称");
  });
}

function handleListAction(actionKey) {
  if (actionKey === "rename-visible") {
    props.callbacks.onRenameVisibleFromNamebase?.(visibleRows.value.map(row => row.id));
    return;
  }
  if (actionKey === "clear-filter") {
    props.callbacks.onFilter?.("");
    return;
  }
  if (actionKey === "add") {
    props.callbacks.onAdd?.();
    return;
  }
  if (!selected.value) return;
  if (actionKey === "locate") props.callbacks.onLocate?.(selected.value);
  if (actionKey === "delete") props.callbacks.onDelete?.(selected.value);
}

function buildCultureMetrics(map) {
  const baseRows = cultureRows(map);
  const tree = buildTreeFields(baseRows, "根文化");
  const rows = baseRows.map(culture => {
    const cities = cultureCities(map, culture.id);
    const stateStats = cultureStateStats(map, culture.id);
    const stateOwners = cultureStateOwnerCount(map, culture.id);
    const urban = cities.reduce((sum, city) => sum + (Number(city.population) || 0), 0);
    const rural = Number(culture.rural) || 0;
    const treeFields = tree.get(culture.id) || {};
    const note = readObjectNote(map, {kind: "culture", id: culture.id});
    return {
      ...culture,
      ...treeFields,
      urban,
      rural,
      population: rural + urban,
      cities: cities.length,
      states: stateStats.length,
      stateOwners,
      stateSummary: stateStats.slice(0, 4).map(item => `${item.name} ${formatNumber(item.count)}`).join(" / ") || "none",
      noteBody: note?.body || "",
      noteUpdatedAt: note?.updatedAt || "",
      color: normalizeHexColor(culture.color) || fallbackCultureColor(culture.id),
      canDelete: culture.cells === 0 && cities.length === 0 && stateStats.length === 0 && stateOwners === 0 && (treeFields.childCount || 0) === 0
    };
  });

  return {
    rows,
    total: rows.length,
    roots: rows.filter(row => row.parentId === 0).length,
    derived: rows.filter(row => row.parentId > 0).length,
    maxDepth: rows.reduce((max, row) => Math.max(max, row.depth), 0),
    cells: rows.reduce((sum, row) => sum + row.cells, 0),
    population: rows.reduce((sum, row) => sum + row.population, 0),
    cities: rows.reduce((sum, row) => sum + row.cities, 0)
  };
}

function cultureRows(map) {
  return listMapCultures(map)
    .map(culture => ({
      id: culture.i ?? culture.id,
      name: culture.name || `文化 #${culture.i ?? culture.id}`,
      rawName: culture.name || `文化 #${culture.i ?? culture.id}`,
      root: culture.root || (culture.name || "").replace(/文化$/, "") || "none",
      type: culture.type || "Generic",
      typeLabel: cultureTypeLabel(culture.type || "Generic"),
      nameStyle: culture.nameStyle || "default",
      nameStyleLabel: cultureNameStyleLabel(culture.nameStyle || "default"),
      expansionism: Number.isFinite(culture.expansionism) ? culture.expansionism : "none",
      parentId: Number(culture.parent) || 0,
      depth: Number(culture.depth) || 0,
      children: Array.isArray(culture.children) ? culture.children.filter(Number.isInteger) : [],
      centerCell: culture.center ?? "none",
      gridCenterCell: culture.gridCenter ?? "none",
      cells: Number(culture.cells) || 0,
      area: Number(culture.area) || 0,
      rural: Number(culture.rural) || 0,
      color: culture.color
    }));
}

function filterRows(rows, filter) {
  const query = filter.trim().toLowerCase();
  if (!query) return rows;
  return rows.filter(row =>
    String(row.id).includes(query)
    || row.name.toLowerCase().includes(query)
    || row.rawName.toLowerCase().includes(query)
    || row.type.toLowerCase().includes(query)
    || row.typeLabel.toLowerCase().includes(query)
    || row.nameStyle.toLowerCase().includes(query)
    || row.nameStyleLabel.toLowerCase().includes(query)
    || row.parentName.toLowerCase().includes(query)
    || row.treePath.toLowerCase().includes(query)
    || row.stateSummary.toLowerCase().includes(query)
  );
}

function buildTreeFields(rows, rootLabel) {
  const names = new Map(rows.map(row => [row.id, row.name]));
  const parentById = new Map(rows.map(row => [row.id, normalizeParentId(row.parentId, row.id, names)]));
  const childCounts = new Map(rows.map(row => [row.id, 0]));
  for (const parentId of parentById.values()) {
    if (parentId > 0) childCounts.set(parentId, (childCounts.get(parentId) || 0) + 1);
  }

  return new Map(rows.map(row => {
    const parentId = parentById.get(row.id) || 0;
    const treePath = formatTreePath(row.id, parentById, names);
    return [row.id, {
      parentId,
      parentName: parentId ? names.get(parentId) || `#${parentId}` : rootLabel,
      childCount: childCounts.get(row.id) || 0,
      depth: Math.max(Number(row.depth) || 0, countAncestors(row.id, parentById)),
      treePath
    }];
  }));
}


function buildParentOptions(rows, selectedRow, rootLabel) {
  if (!selectedRow) return [];
  const descendants = descendantIds(selectedRow.id, rows);
  return [
    {value: 0, label: rootLabel},
    ...rows
      .filter(row => row.id !== selectedRow.id && !descendants.has(row.id))
      .sort((a, b) => a.depth - b.depth || a.name.localeCompare(b.name, "zh-CN") || a.id - b.id)
      .map(row => ({value: row.id, label: `${"  ".repeat(Math.min(row.depth, 4))}${row.name}`}))
  ];
}

function buildTreeOverview(rows, rootLabel) {
  const childrenByParent = new Map();
  const rowById = new Map(rows.map(row => [row.id, row]));
  for (const row of rows) {
    const parentId = rowById.has(row.parentId) ? row.parentId : 0;
    const children = childrenByParent.get(parentId) || [];
    children.push(row);
    childrenByParent.set(parentId, children);
  }
  for (const children of childrenByParent.values()) {
    children.sort((a, b) => a.depth - b.depth || a.name.localeCompare(b.name, "zh-CN") || a.id - b.id);
  }

  const ordered = [];
  const visited = new Set();
  const visit = (row, depth) => {
    if (!row || visited.has(row.id)) return;
    visited.add(row.id);
    ordered.push({...row, depth, branch: depth ? "↳".repeat(Math.min(depth, 4)) : rootLabel});
    for (const child of childrenByParent.get(row.id) || []) visit(child, depth + 1);
  };

  for (const root of childrenByParent.get(0) || []) visit(root, 0);
  for (const row of rows) visit(row, 0);
  return ordered;
}

function descendantIds(id, rows) {
  const parentById = new Map(rows.map(row => [row.id, row.parentId]));
  const descendants = new Set();
  for (const row of rows) {
    let current = parentById.get(row.id) || 0;
    const visited = new Set();
    while (current && !visited.has(current)) {
      if (current === id) {
        descendants.add(row.id);
        break;
      }
      visited.add(current);
      current = parentById.get(current) || 0;
    }
  }
  return descendants;
}

function normalizeParentId(parentId, itemId, names) {
  const parsed = Number(parentId) || 0;
  return parsed && parsed !== itemId && names.has(parsed) ? parsed : 0;
}

function countAncestors(id, parentById) {
  let depth = 0;
  let current = parentById.get(id) || 0;
  const visited = new Set([id]);
  while (current && !visited.has(current)) {
    depth++;
    visited.add(current);
    current = parentById.get(current) || 0;
  }
  return depth;
}

function formatTreePath(id, parentById, names) {
  const path = [names.get(id) || `#${id}`];
  let current = parentById.get(id) || 0;
  const visited = new Set([id]);
  while (current && !visited.has(current)) {
    path.push(names.get(current) || `#${current}`);
    visited.add(current);
    current = parentById.get(current) || 0;
  }
  return path.reverse().join(" / ");
}

function sortRows(rows, key, direction) {
  return [...rows].sort((a, b) => compareRowsByKey(a, b, key, direction));
}

function cultureCities(map, cultureId) {
  return (map?.settlements?.cities || []).filter(city => Number(city?.culture) === cultureId);
}

function cultureStateStats(map, cultureId) {
  const counts = new Map();
  for (const city of cultureCities(map, cultureId)) {
    const stateId = Number(city.state) || 0;
    counts.set(stateId, (counts.get(stateId) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([stateId, count]) => ({
      stateId,
      count,
      name: map?.politics?.states?.[stateId]?.name || (stateId ? `#${stateId}` : "none")
    }))
    .sort((a, b) => b.count - a.count || a.stateId - b.stateId);
}

function cultureStateOwnerCount(map, cultureId) {
  return (map?.politics?.states || map?.pack?.states || []).filter(state =>
    state?.i && !state.removed && Number(state.culture) === cultureId
  ).length;
}

function normalizeHexColor(color) {
  if (typeof color !== "string") return null;
  const match = /^#?([0-9a-f]{6})$/i.exec(color.trim());
  return match ? `#${match[1].toLowerCase()}` : null;
}

function fallbackCultureColor(cultureId) {
  const hue = ((Number(cultureId) || 0) * 0.61803398875 + 0.31) % 1;
  const [r, g, b] = hslToRgb(hue, 0.32, 0.72);
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function hslToRgb(h, s, l) {
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hueToRgb(p, q, h + 1 / 3), hueToRgb(p, q, h), hueToRgb(p, q, h - 1 / 3)];
}

function hueToRgb(p, q, t) {
  let value = t;
  if (value < 0) value += 1;
  if (value > 1) value -= 1;
  if (value < 1 / 6) return p + (q - p) * 6 * value;
  if (value < 1 / 2) return q;
  if (value < 2 / 3) return p + (q - p) * (2 / 3 - value) * 6;
  return p;
}

function toHex(channel) {
  return Math.round(Math.max(0, Math.min(1, channel)) * 255).toString(16).padStart(2, "0");
}

function formatAreaValue(value) {
  return formatArea(value, unitPreferences.value);
}

function formatPopulationValue(value) {
  return formatPopulation(value, unitPreferences.value);
}

function formatNumber(value) {
  return formatDisplayNumber(value, unitPreferences.value);
}

</script>

<style scoped>
.culture-naming-form {
  display: grid;
  gap: 10px;
}

.culture-naming-form :deep(.el-form-item) {
  margin: 0;
}

.culture-naming-form :deep(.el-form-item__label) {
  height: auto;
  margin-bottom: 4px;
  line-height: 1.4;
}

.culture-naming-scope {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  min-height: 32px;
  line-height: 1.4;
}

.culture-naming-scope strong {
  overflow-wrap: anywhere;
}

.culture-naming-submit {
  justify-self: end;
}

.culture-name-result {
  margin: 0;
  line-height: 1.4;
}
</style>
