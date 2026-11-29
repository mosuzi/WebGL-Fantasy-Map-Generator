#!/usr/bin/env node
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

import {
  PanelManager,
  chooseRemainingPanelLeft,
  constrainPanelRuntimePosition,
  normalizePanelPositionState,
  panelDragHasMoved,
  resolvePanelRegistrationPosition,
  restoreManagedPanelViewportOrigin
} from "../app/webgl-generator/src/ui/panel-manager.js";

const defaults = {left: 24, top: 36};
assert.deepEqual(normalizePanelPositionState(null, defaults), {positionMode: "auto", ...defaults}, "无记录必须回退默认自动位置");
assert.deepEqual(
  normalizePanelPositionState({left: 180, top: 96, width: 420, open: true}, defaults),
  {left: 180, top: 96, width: 420, open: true, positionMode: "manual"},
  "旧版有限坐标必须保守迁移为手动偏好"
);
assert.deepEqual(
  normalizePanelPositionState({positionMode: "manual", left: 240, top: 128, openedAt: 9}, defaults),
  {positionMode: "manual", left: 240, top: 128, openedAt: 9},
  "合法手动记录必须保留偏好"
);
for (const state of [
  {positionMode: "auto", left: 900, top: 500},
  {positionMode: "floating", left: 180, top: 96},
  {positionMode: "manual", left: null, top: 96}
]) {
  const normalized = normalizePanelPositionState(state, defaults);
  assert.equal(normalized.positionMode, "auto", "非法模式或坐标必须回退 auto");
  assert.deepEqual([normalized.left, normalized.top], [24, 36], "auto 必须使用面板默认坐标");
}

assert.deepEqual(
  resolvePanelRegistrationPosition({role: "main", persistOpen: true, savedState: null, defaults: {left: 500, top: 136}}),
  {positionMode: "auto", left: 8, top: 64, defaultLeft: 8, defaultTop: 64, initialPlacement: "left"},
  "无记录的主面板首次必须使用画布左侧安全落点"
);
assert.deepEqual(
  resolvePanelRegistrationPosition({
    role: "main",
    persistOpen: true,
    savedState: {positionMode: "auto", left: 8, top: 64, initialPlacement: "left"},
    defaults: {left: 500, top: 136}
  }),
  {positionMode: "auto", left: 8, top: 64, initialPlacement: "left", defaultLeft: 8, defaultTop: 64},
  "新版首次左侧标记必须在刷新后继续使用自动左侧落点"
);
assert.deepEqual(
  resolvePanelRegistrationPosition({
    role: "main",
    persistOpen: true,
    savedState: {positionMode: "auto", left: 500, top: 136},
    defaults: {left: 500, top: 136}
  }),
  {positionMode: "auto", left: 500, top: 136, defaultLeft: 500, defaultTop: 136, initialPlacement: null},
  "既有 auto 记录不得被新首次落点规则改写"
);
assert.deepEqual(
  resolvePanelRegistrationPosition({role: "detail", persistOpen: false, savedState: null, defaults: {left: 24, top: 72}}),
  {positionMode: "auto", left: 24, top: 72, defaultLeft: 24, defaultTop: 72, initialPlacement: null},
  "详情和非持久化面板不得套用主面板首次左侧规则"
);
assert.deepEqual(
  resolvePanelRegistrationPosition({
    role: "main",
    persistOpen: true,
    savedState: {left: 180, top: 96},
    defaults: {left: 500, top: 136}
  }),
  {left: 180, top: 96, positionMode: "manual", defaultLeft: 500, defaultTop: 136, initialPlacement: null},
  "旧有限坐标仍须优先迁移为手动位置"
);

const preferred = {left: 650, top: 500};
const constrained = constrainPanelRuntimePosition({
  ...preferred,
  hostWidth: 500,
  hostHeight: 300,
  panelWidth: 320,
  headerHeight: 44
});
assert.deepEqual(constrained, {left: 172, top: 248}, "窄视口只应把运行时位置钳制到标题栏与关闭按钮可达");
const restored = constrainPanelRuntimePosition({
  ...preferred,
  hostWidth: 1280,
  hostHeight: 720,
  panelWidth: 320,
  headerHeight: 44
});
assert.deepEqual(restored, preferred, "视口恢复后必须能从原偏好坐标恢复");
const farLeft = constrainPanelRuntimePosition({left: -1000, top: -100, hostWidth: 500, hostHeight: 300, panelWidth: 320, headerHeight: 44});
assert.deepEqual(farLeft, {left: -232, top: 8}, "最小钳制必须保留还原和关闭按钮的操作区");

assert.equal(chooseRemainingPanelLeft({hostWidth: 1280, protectedLeft: 8, protectedWidth: 560, movingWidth: 320}), 952, "手动主面板在左侧时详情应移到右侧");
assert.equal(chooseRemainingPanelLeft({hostWidth: 1280, protectedLeft: 712, protectedWidth: 560, movingWidth: 320}), 8, "手动主面板在右侧时详情应移到左侧");
assert.equal(chooseRemainingPanelLeft({hostWidth: 1280, protectedLeft: 360, protectedWidth: 560, movingWidth: 320}), 8, "手动主面板在中央时详情应选择可容纳的剩余侧");
assert.equal(chooseRemainingPanelLeft({hostWidth: 1280, protectedLeft: 8, protectedWidth: 320, movingWidth: 560, prefer: "right"}), 712, "手动详情在左侧时自动主面板应移到右侧");

assert.equal(panelDragHasMoved(100, 80, 100, 80), false, "仅点按不得切换手动模式");
assert.equal(panelDragHasMoved(100, 80, 100.2, 80.2), false, "亚阈值抖动不得切换手动模式");
assert.equal(panelDragHasMoved(100, 80, 101, 80), true, "实际位移必须切换手动模式");

let viewportRestoreCalls = 0;
const scrolledWindow = {
  scrollX: 0,
  scrollY: 124.44,
  scrollTo(x, y) {
    viewportRestoreCalls++;
    this.scrollX = x;
    this.scrollY = y;
  }
};
assert.equal(restoreManagedPanelViewportOrigin(scrolledWindow), true, "受管面板交互必须恢复 document viewport 原点");
assert.deepEqual([scrolledWindow.scrollX, scrolledWindow.scrollY, viewportRestoreCalls], [0, 0, 1]);
assert.equal(restoreManagedPanelViewportOrigin(scrolledWindow), false, "viewport 已在原点时不得重复写入");
assert.equal(viewportRestoreCalls, 1, "原点守卫必须幂等");
assert.equal(restoreManagedPanelViewportOrigin({scrollX: 0, scrollY: 80}), false, "无 scrollTo 的 fake window 必须安全跳过");

const writes = [];
const manager = Object.create(PanelManager.prototype);
manager.panels = new Map();
manager.readPanelState = () => ({positionMode: "manual", left: 120, top: 88, openedAt: 11});
manager.writePanelState = (id, state) => writes.push({id, state});
const runtimePanel = {
  classList: {contains: name => name === "hidden" ? false : false},
  style: {left: "860px", top: "244px", width: "560px"},
  offsetWidth: 560
};
manager.panels.set("state-panel", {
  panel: runtimePanel,
  persistOpen: true,
  role: "main",
  positionMode: "auto",
  preferredLeft: 24,
  preferredTop: 24,
  initialPlacement: "left",
  defaultLeft: 24,
  defaultTop: 24
});
manager.savePanelState("state-panel");
assert.equal(writes[0].state.positionMode, "auto");
assert.deepEqual([writes[0].state.left, writes[0].state.top], [24, 24], "自动重排后的 DOM 坐标不得污染持久化偏好");
assert.equal(writes[0].state.initialPlacement, "left", "首次左侧标记必须随 auto 状态持久化");

writes.length = 0;
manager.panels.set("object-details", {
  panel: {...runtimePanel, classList: {contains: () => false}},
  persistOpen: false,
  role: "detail",
  positionMode: "manual",
  preferredLeft: 48,
  preferredTop: 72,
  defaultLeft: 24,
  defaultTop: 24
});
manager.savePanelState("object-details");
assert.deepEqual([writes[0].state.left, writes[0].state.top], [48, 72], "persistOpen:false 详情仍应保存位置偏好");
assert.equal(Object.hasOwn(writes[0].state, "open"), false, "persistOpen:false 详情不得写 open");

assertWindowLifecycle();
assertReflowKeepsWindows();

const managerSource = await readFile(new URL("../app/webgl-generator/src/ui/panel-manager.js", import.meta.url), "utf8");
const appSource = await readFile(new URL("../app/webgl-generator/src/runtime/app.js", import.meta.url), "utf8");
const dragSource = sourceBetween(managerSource, "function installDrag", "function writePanelRuntimePosition");
const saveSource = sourceBetween(managerSource, "  savePanelState(id) {", "  readPanelState(id");
const toolbarSource = sourceBetween(managerSource, "  keepPanelClearOfToolbar(record) {", "  writePanelState(id, state) {");
assert.match(dragSource, /onCommit:[\s\S]*panelDragHasMoved[\s\S]*commitManualPosition/, "pointerup 必须只在实际位移后提交手动偏好");
assert.match(dragSource, /onRollback:[\s\S]*startLeft[\s\S]*startTop[\s\S]*reflowPanels/, "取消必须恢复拖动开始位置并重排");
assert.match(dragSource, /pointercancel[\s\S]*session\.cancel\("pointercancel"/, "pointercancel 必须走统一回滚");
assert.match(dragSource, /lostpointercapture[\s\S]*session\.cancel\("lostpointercapture"/, "捕获丢失必须走统一回滚");
assert.match(saveSource, /preferredLeft[\s\S]*preferredTop/, "持久化必须读取偏好坐标");
assert.doesNotMatch(saveSource, /parseFloat\(record\.panel\.style\.(left|top)\)/, "持久化不得从运行时 DOM 反推偏好");
assert.match(toolbarSource, /PANEL_POSITION_MANUAL[\s\S]*applyPreferredPosition[\s\S]*return/, "手动面板必须跳过工具栏强制避让");
assert.match(toolbarSource, /PANEL_INITIAL_PLACEMENT_LEFT[\s\S]*preferredLeft[\s\S]*preferredTop[\s\S]*reachableOnly:\s*true/, "首次左侧面板必须保持左侧安全落点并只做可达钳制");
assert.match(managerSource, /ResizeObserverCtor[\s\S]{0,500}?requestReflow\(\)/, "ResizeObserver 只能请求一次统一的运行时重排");
assert.match(managerSource, /if \(panel\.style\.left !== left\)[\s\S]{0,100}?if \(panel\.style\.top !== top\)/, "运行时 style 写入必须保持幂等");
assert.doesNotMatch(sourceBetween(managerSource, "  reflowPanels() {", "  dockPanelPair(main, detail) {"), /this\.close/, "缩窄重排不能关闭窗口");
assert.match(managerSource, /panel\.addEventListener\("pointerdown"[\s\S]{0,180}?restoreManagedPanelViewportOrigin/, "受管面板 pointerdown 必须恢复 document viewport 原点");
assert.match(managerSource, /reflowPanels\(\) \{[\s\S]{0,100}?restoreManagedPanelViewportOrigin/, "reflow 必须兜底恢复 document viewport 原点");
assert.match(appSource, /CONTROL_PANEL_CHILD_OPEN_HANDLERS[\s\S]*wrapControlPanelChildOpeners/, "控制面板次级入口必须使用统一启动安全区");

console.log(JSON.stringify({
  ok: true,
  migration: "legacy-finite-to-manual",
  firstOpen: "persistent-main-left",
  persistence: "preferred-position-only",
  drag: "actual-pointerup-only",
  coexistence: "manual-protected-auto-remainder",
  documentViewport: "origin-guarded",
  viewportRestore: {constrained, restored}
}, null, 2));

function assertReflowKeepsWindows() {
  const resizeManager = createPanelLifecycleManager(["state", "details"]);
  const touched = [];
  resizeManager.reflowPanels = PanelManager.prototype.reflowPanels;
  resizeManager.constrain = panel => touched.push(panel);
  for (const id of resizeManager.panels.keys()) resizeManager.open(id);
  resizeManager.reflowPanels();
  assert.equal(touched.length, 2);
  assert.equal(resizeManager.openRecords().length, 2);
}

function assertWindowLifecycle() {
  const manager = createPanelLifecycleManager(["generation-panel", "height-panel", "state-panel"]);
  const generation = manager.panels.get("generation-panel");
  const height = manager.panels.get("height-panel");
  const state = manager.panels.get("state-panel");

  manager.open("generation-panel");
  manager.withLaunchGeometry({safeTop: 108}, () => manager.open("height-panel"));
  assert.equal(generation.panel.classList.contains("hidden"), false, "打开另一个窗口时控制面板继续存在");
  assert.equal(height.panel.dataset.launchSafeTop, "108");
  manager.open("state-panel");
  assert.equal(manager.openRecords().length, 3);
  manager.setCollapsed("state-panel", true);
  assert.equal(state.body.hidden, true);
  assert.equal(state.headerButtons.toggle.getAttribute("aria-expanded"), "false");
  manager.open("state-panel");
  assert.equal(state.collapsed, true, "再次激活保持折叠状态");
  manager.setCollapsed("state-panel", false);
  assert.equal(state.body.hidden, false);
  manager.close("height-panel", {fromRegistry: true});
  assert.deepEqual(manager.openRecords(), [generation, state]);
  manager.readPanelState = id => id === "height-panel" ? {open: false} : {open: true, openedAt: id === "state-panel" ? 1 : 2};
  assert.deepEqual(manager.getSavedOpenPanelIds(), ["state-panel", "generation-panel"]);
}

function createPanelLifecycleManager(ids) {
  const manager = Object.create(PanelManager.prototype);
  manager.documentRef = {activeElement: null, defaultView: {scrollX: 0, scrollY: 0}};
  manager.panels = new Map();
  manager.overlayShows = [];
  manager.overlayRegistry = {
    show(id, options) {
      manager.overlayShows.push({id, options});
    },
    hide() {},
    activate() {}
  };
  manager.applyPreferredPosition = () => {};
  manager.placeNewPanel = () => {};
  manager.constrain = () => {};
  manager.savePanelState = () => {};
  manager.reflowPanels = () => {};
  for (const id of ids) {
    manager.panels.set(id, {
      panel: fakePanelClassList(),
      body: {hidden: false},
      headerButtons: {toggle: {attributes: new Map(),
        setAttribute(key, value) {this.attributes.set(key, value);},
        getAttribute(key) {return this.attributes.get(key);},
        focus() {}}},
      persistOpen: true,
      role: "main",
      overlayId: `panel:${id}`,
      onClose() {}
    });
  }
  return manager;
}

function fakePanelClassList() {
  const classes = new Set(["hidden"]);
  return {
    dataset: {},
    classList: {
      add: value => classes.add(value),
      remove: value => classes.delete(value),
      contains: value => classes.has(value)
    }
  };
}

function sourceBetween(source, start, end) {
  const startIndex = source.indexOf(start);
  const endIndex = source.indexOf(end, startIndex + start.length);
  assert.ok(startIndex >= 0 && endIndex > startIndex, `无法读取源码片段：${start}`);
  return source.slice(startIndex, endIndex);
}
