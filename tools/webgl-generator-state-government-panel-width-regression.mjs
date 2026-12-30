#!/usr/bin/env node
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

import {EditHistory} from "../app/webgl-generator/src/runtime/edit-history.js";
import {createSetStateGovernmentCommand, createSetStatesGovernmentBatchCommand} from "../app/webgl-generator/src/runtime/state-edit-commands.js";
import {GOVERNMENT_OPTIONS, governmentSuffixOptions} from "../app/webgl-generator/src/generator/governments.js";

const [panelSource, dockSource, styles, adapter, inline] = await Promise.all([
  readFile(new URL("../app/webgl-generator/src/ui/vue/components/StatePanel.vue", import.meta.url), "utf8"),
  readFile(new URL("../app/webgl-generator/src/ui/vue/components/base/UiActionDock.vue", import.meta.url), "utf8"),
  readFile(new URL("../app/webgl-generator/src/styles.css", import.meta.url), "utf8"),
  readFile(new URL("../app/webgl-generator/src/ui/panels/government-panel.js", import.meta.url), "utf8"),
  readFile(new URL("../app/webgl-generator/src/ui/vue/components/base/UiInlineValue.vue", import.meta.url), "utf8")
]);

// 981cb81 将单国编辑移入详情，独立调整窗口只保留了政体管理的分组操作。
assert.doesNotMatch(panelSource, /key: "government",[^\r\n]*label: "调整政体"/);
const governmentPanel = adapter.match(/registerPanel\(GOVERNMENT_PANEL_ID, \{[^}]*?width: (\d+),/);
assert(governmentPanel, "政体管理必须声明专用面板宽度");
const panelWidth = Number(governmentPanel[1]);
assert(panelWidth >= 620, "国家政体面板宽度不得小于 620px");
assert.match(dockSource, /Number\(activeAction\.value\?\.panelWidth\) \|\| 340/, "不得改变其它动作面板的通用默认宽度");
assert.match(styles, /\.state-government-field\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fit, minmax\(min\(100%, 240px\), 1fr\)\);/, "政体字段没有按可用宽度自适应为双列或单列");
assert.match(styles, /\.state-government-field > \.ui-select-field\s*\{[^}]*grid-template-columns:\s*72px minmax\(0, 1fr\);/, "政体与国号后缀字段没有为选择框保留稳定宽度");
assert.match(styles, /\.state-government-field > \.el-button\s*\{[^}]*grid-column:\s*1 \/ -1;/, "政体提交按钮没有跨越完整弹框内容宽度");
assert.match(styles, /\.ui-select-popper\.el-popper \{[\s\S]*?min-width: 260px !important;/, "共享候选浮层最小宽度契约缺失");
assert.match(styles, /\.ui-select-popper \.el-select-dropdown__item \{[\s\S]*?white-space: normal;/, "较长候选必须继续允许完整换行");
assert.match(panelSource, /label: "政体"[\s\S]*?editor: \{type: "select", value: selected\.value\.governmentKey, options: governmentOptions\.value,[^\n]*apply: applyGovernment/);
assert.match(panelSource, /label: "国号后缀"[\s\S]*?editor: \{type: "select", value: selected\.value\.formName, options: governmentSuffixOptions\.value,[^\n]*onGovernmentChange\(selected\.value\.id, selected\.value\.governmentKey, suffix\)/);
assert.match(panelSource, /onGovernmentChange\(selected\.value\.id, key, suffixes\.includes\(current\) \? current : suffixes\[0\]\)/);
assert.match(inline, /<select [^>]*@change="choose">[\s\S]*?<option v-for="option in visibleOptions"/);
assert.match(inline, /\.ui-inline-choice \{ white-space: pre-wrap; overflow-wrap: anywhere; \}/);
assert.deepEqual(governmentSuffixOptions("monarchy"), ["王国", "帝国", "国"], "君主制没有提供王国、帝国与通用国号");

const longestOption = GOVERNMENT_OPTIONS
  .map(option => `${option.label} / ${option.category}`)
  .sort((a, b) => b.length - a.length)[0];
assert.equal(longestOption, "商业共和国 / 共和政体");

const politicsState = createGovernmentState();
const packState = structuredClone(politicsState);
const map = {
  metadata: {},
  politics: {states: [null, politicsState]},
  pack: {states: [null, packState]}
};
const history = new EditHistory();
const context = {map};
const command = createSetStateGovernmentCommand(1, "monarchy", {formName: "帝国"});
assert.equal(command.isNoop(context), false, "同政体切换国号后缀被错误判定为无变化");
history.execute(command, context);
assert.equal(map.politics.states[1].governmentKey, "monarchy");
assert.equal(map.politics.states[1].formName, "帝国");
assert.equal(map.politics.states[1].fullName, "青岚帝国");
assert.equal(map.politics.states[1].government.suffix, "帝国");
assert.equal(map.pack.states[1].fullName, "青岚帝国", "pack 国家镜像没有同步国号后缀");
history.undo(context);
assert.equal(map.politics.states[1].fullName, "青岚王国", "撤销没有恢复原国号");
history.redo(context);
assert.equal(map.politics.states[1].fullName, "青岚帝国", "重做没有恢复主动选择的国号");

const source = {...createGovernmentState(), name: "青荷共和国", fullName: "青荷共和国"};
const oldStats = {stateGovernments: {君主制: 1}, stateNames: [source.fullName]};
const mixed = {
  metadata: {derivedStale: {systems: ["zones"], reason: "legacy"}},
  politics: {states: [null, source], metadata: structuredClone(oldStats)},
  pack: {states: [null, structuredClone(source)], politicsMetadata: structuredClone(oldStats)},
  diplomacy: {metadata: {stale: false}}, military: {metadata: {}}, economy: {metadata: {}},
  zones: {metadata: {stale: true}}, markers: {metadata: {}}
};
const initial = structuredClone(mixed);
const batch = createSetStatesGovernmentBatchCommand([1, 1, 42], "merchant_republic");
const edits = new EditHistory();
edits.execute(batch, {map: mixed});
const committed = structuredClone(mixed);
assert.equal(mixed.politics.states[1].name, "青荷");
assert.deepEqual(mixed.pack.states, mixed.politics.states);
assert.deepEqual(mixed.politics.metadata, {stateNames: [source.fullName], stateGovernments: {商业共和国: 1}});
assert.deepEqual(mixed.pack.politicsMetadata, mixed.politics.metadata);
assert.deepEqual(mixed.metadata.derivedStale.systems, ["zones", "economy", "diplomacy", "military"]);
assert.deepEqual(mixed.markers, initial.markers);
assert.deepEqual(batch.getReplicaRows(mixed), {"pack.states": [1], "politics.states": [1]});
assert.equal(edits.getStats().undo, 1);
edits.undo({map: mixed});
assert.deepEqual(mixed, initial, "撤销须恢复手填国名、两份统计和原先不存在的待重算字段");
edits.redo({map: mixed});
assert.deepEqual(mixed, committed, "重做不得改变本次编辑的时间戳");

console.log(JSON.stringify({
  ok: true,
  panelWidth,
  sharedDefaultWidth: 340,
  longestOption,
  longestOptionCharacters: longestOption.length,
  monarchySuffixes: governmentSuffixOptions("monarchy"),
  renamedState: map.politics.states[1].fullName,
  history: history.getStats()
}, null, 2));

function createGovernmentState() {
  return {
    id: 1,
    i: 1,
    name: "青岚",
    fullName: "青岚王国",
    form: "Monarchy",
    formName: "王国",
    governmentKey: "monarchy",
    governmentLabel: "君主制",
    governmentFamily: "autocracy",
    governmentCategory: "君主政体",
    governmentEra: "traditional",
    governmentSize: "medium",
    selfStyledGreat: false,
    government: {
      key: "monarchy",
      label: "君主制",
      category: "君主政体",
      family: "autocracy",
      era: "traditional",
      legacyForm: "Monarchy",
      size: "medium",
      sizeLabel: "中等",
      selfStyledGreat: false,
      suffix: "王国",
      effects: {}
    }
  };
}
