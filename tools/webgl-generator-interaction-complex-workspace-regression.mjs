import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {buildComplexWorkspaceAudit} from "./webgl-generator-interaction-complex-workspace-audit.mjs";

const report = buildComplexWorkspaceAudit();
const generated = JSON.parse(readFileSync(new URL("../docs/generated/interaction-audit/complex-workspaces.json", import.meta.url), "utf8"));
assert.deepEqual(generated, report, "生成的复杂工作区审计报告不得落后于当前源码和生成器");

assert.deepEqual(
  pick(report.totals, ["panelProfiles", "complexWorkspaces", "complexWorkspaceFields", "sharedFields", "exceptionFields", "exportParameterFields"]),
  {panelProfiles: 28, complexWorkspaces: 10, complexWorkspaceFields: 146, sharedFields: 98, exceptionFields: 20, exportParameterFields: 28},
  "复杂面板和字段模板分母漂移时必须重新审计"
);
assert.ok(report.complexWorkspaces.every(item => item.fieldTemplates === item.sharedFields + item.exceptionFields), "每个复杂工作区的字段分母必须闭合");
assert.deepEqual(
  report.complexWorkspaces.filter(item => item.dynamicMultiplicity.length).map(item => item.file).sort(),
  ["app/webgl-generator/src/ui/vue/components/ClimatePanel.vue", "app/webgl-generator/src/ui/vue/components/HeightPanel.vue", "app/webgl-generator/src/ui/vue/components/StatePanel.vue"],
  "动态字段只能记录模板和运行时倍增，不得伪造固定 DOM 数"
);
assert.equal(report.fieldInstances.length, 146);
const editorGroups = {};
for (const field of report.fieldInstances.filter(item => item.detailEditor)) {
  (editorGroups[field.workspaceId] ||= []).push(field.label);
}
assert.deepEqual(editorGroups, {
  state: ["颜色", "全称", "政体", "国号后缀", "首都", "备注"],
  province: ["颜色", "全称", "备注"],
  culture: ["颜色", "名称", "类型", "父级", "扩张", "中心 pack cell", "备注"],
  religion: ["颜色", "名称", "父级", "扩张范围", "扩张强度", "中心 pack cell", "备注"],
  military: ["军团", "态势"],
  diplomacy: ["关系", "变更说明"]
}, "详情行编辑项必须逐面板与实际提交回调一起核对");
assert.equal(new Set(report.fieldInstances.map(item => item.fieldId)).size, 146, "字段实例身份必须稳定且唯一");
assert.ok(report.fieldInstances.every(item => ["explicit-apply", "immediate-change", "input-preview-change-commit", "live-local-parameter", "draft-confirm"].includes(item.commitClass)), "全部字段必须进入提交时机词典");
assert.deepEqual(report.totals.fieldCommitClasses, {"draft-confirm": 54, "explicit-apply": 20, "immediate-change": 46, "live-local-parameter": 26}, "字段提交时机分布漂移时必须逐宿主复核");
assert.deepEqual(report.totals.fieldEffects, {"deferred-command": 25, "map-command": 27, "ui-local": 94}, "字段地图影响与历史边界漂移时必须逐宿主复核");
assert.ok(report.fieldInstances.every(item => item.commitTiming && item.effectClass && item.historyBoundary && item.historyEffect && item.validationAndRecovery && item.sourceRefs.length >= 2 && item.evidenceStatus === "E-C" && item.browserEvidence === "pending-Q107"), "字段必须明确提交、影响、历史、恢复、源码和浏览器待验边界");
assert.ok(report.fieldInstances.filter(item => item.effectClass === "map-command").every(item => item.sourceRefs.some(ref => ref.file.endsWith("runtime/app.js")) && /1 条 EditHistory/.test(item.historyEffect)), "立即地图命令必须追到 runtime 并明确一条历史");
assert.ok(report.fieldInstances.filter(item => item.effectClass === "ui-local").every(item => /0 条 EditHistory/.test(item.historyEffect)), "局部字段必须明确零地图历史");

assert.deepEqual(
  pick(report.totals, ["tableHosts", "tableInstances", "independentlyFilterable", "sortable", "primarySelection", "globalSelection", "localSelection", "locate", "doubleClickEdit", "resizable", "virtualCapable", "emptyState", "actionableEmptyState", "batchSelection", "hoverHighlight", "selectedExport"]),
  {tableHosts: 24, tableInstances: 27, independentlyFilterable: 26, sortable: 25, primarySelection: 27, globalSelection: 19, localSelection: 8, locate: 20, doubleClickEdit: 11, resizable: 26, virtualCapable: 27, emptyState: 27, actionableEmptyState: 26, batchSelection: 21, hoverHighlight: 18, selectedExport: 9},
  "对象表格实例能力分母漂移时必须重新审计"
);
assert.equal(new Set(report.tableInstances.map(item => item.tableId)).size, 27);
assert.deepEqual(report.tableInstances.filter(item => !item.independentlyFilterable).map(item => item.tableId), ["GovernmentPanel.vue#2"], "政体国家子表没有独立筛选 / 排序，不得按同宿主控件误判");
assert.deepEqual(report.tableInstances.filter(item => !item.sortable).map(item => item.tableId), ["GovernmentPanel.vue#2", "OceanCurrentPanel.vue#1"]);
assert.ok(report.tableInstances.every(item => item.rows && item.selectedId && item.emptyState && item.virtualCapable && (!item.resizable || item.columnWidths)), "每张表必须追到 rows、主选中、空态和虚拟能力；可调列宽表必须具有列宽来源");
assert.ok(report.tableInstances.filter(item => item.batchSelection).every(item => /不触发主选中/.test(item.batchContract) && item.sourceRefs.some(ref => ref.file.includes("use-visible-row-selection") || ["NamebasePanel.vue#1", "OceanCurrentPanel.vue#1"].includes(item.tableId))), "21 张批量表必须记录真实批量集合与主选中隔离");
assert.ok(report.tableInstances.filter(item => item.hoverHighlight).every(item => /300ms/.test(item.highlightContract) && /不写 EditHistory/.test(item.highlightContract)), "18 张悬停描边表必须记录延迟和零历史边界");
assert.ok(report.tableInstances.every(item => item.locateHistory.includes("不写 EditHistory")), "定位不得冒充地图编辑历史");

assert.deepEqual(
  pick(report.totals, ["actionDockHosts", "actionDockActions", "uniqueActionKeys", "toggleModeActions", "directActions", "secondaryPanelActions", "otherPanelActions", "crossResultActionKeys"]),
  {actionDockHosts: 13, actionDockActions: 34, uniqueActionKeys: 26, toggleModeActions: 12, directActions: 1, secondaryPanelActions: 19, otherPanelActions: 2, crossResultActionKeys: 1},
  "动作坞结果分母漂移时必须重新审计"
);
assert.equal(report.panelProfiles.reduce((sum, panel) => sum + panel.actionDocks, 0), report.totals.actionDockHosts, "每个源码 Dock 都必须进入宿主分母，不能只读取每个文件的第一个实例");
assert.ok(report.panelProfiles.filter(panel => panel.actionDocks).every(panel => panel.actionDocks === 1), "当前每个动作坞宿主恰好一个；新增第二实例时必须扩展稳定身份");
const expectedActions = {
  BiomePanel: ["assign", "suitability"], CityPanel: ["add", "delete", "move", "owner"], ControlPanel: ["color"],
  CulturePanel: ["assign", "regenerate-names", "expansion", "namebase"], DiplomacyPanel: ["openState"],
  LabelNamingPanel: ["display"], LakePanel: ["outlet", "shore"], MilitaryPanel: ["batchStatus", "station", "ratios"],
  PopulationPanel: ["adjustment", "transfer"], ProvincePanel: ["add", "delete", "edit", "capital"],
  ReligionPanel: ["assign", "expansion"], RiverPanel: ["path"],
  StatePanel: ["add", "delete-selected", "delete", "edit", "province-suffix", "merge", "split"]
};
assert.deepEqual(report.actionDockActions.map(item => item.actionId).sort(),
  Object.entries(expectedActions).flatMap(([host, actions]) => actions.map(action => `${host}:${action}`)).sort());
assert.equal(new Set(report.actionDockActions.map(item => item.actionId)).size, 34, "动作身份必须使用 host + key，不能只用全局 key");
assert.deepEqual(crossResultKeys(report.actionDockActions), ["assign"], "跨结果类别 key 漂移时必须重新审计动作词典");
assert.ok(report.actionDockActions.every(item => item.sourceRef.tokens.includes(`host-id="${item.hostId}"`) && item.sourceRef.tokens.includes(`resultClass: "${item.resultClass}"`)), "每个动作必须由源码显式声明 host + key 身份和结果类型");
assert.deepEqual(report.actionDockActions.filter(item => item.resultClass === "open-other-panel").map(item => item.actionId), ["CulturePanel:namebase", "DiplomacyPanel:openState"]);

assert.equal(report.visualEvidence.geometryBasis.virtualRowHeight, 28);
assert.equal(report.visualEvidence.geometryBasis.touchRowHeight, 34);
assert.equal(report.visualEvidence.geometryBasis.locateRowMinimumHeight, 28);
assert.equal(report.visualEvidence.geometryBasis.fixedCssRowHeight, true);
assert.deepEqual(report.findings.map(item => item.findingId), []);
assert.ok(report.findings.every(item => ["P0", "P1", "P2", "P3"].includes(item.severity) && typeof item.intB === "boolean" && item.evidenceStatus === "E-C" && item.browserEvidence === "pending-Q107"));
assert.equal(report.totals.unknownFields, 0);
assert.equal(report.totals.unresolvedTables, 0);
assert.equal(report.totals.unresolvedActions, 0);

console.log(JSON.stringify({totals: report.totals, findings: report.findings.map(item => item.findingId)}, null, 2));

function pick(source, keys) {
  return Object.fromEntries(keys.map(key => [key, source[key]]));
}

function crossResultKeys(actions) {
  const byKey = new Map();
  for (const action of actions) {
    if (!byKey.has(action.key)) byKey.set(action.key, new Set());
    byKey.get(action.key).add(action.resultClass);
  }
  return [...byKey.entries()].filter(([, resultClasses]) => resultClasses.size > 1).map(([key]) => key).sort();
}
