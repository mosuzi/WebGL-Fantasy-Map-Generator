import {formatHistoryCommand} from "./history-format.js";
import {getOverlayRegistry} from "./overlay-registry.js";
import {beginDirectManipulationSession, cancelAllDirectManipulationSessions} from "../runtime/direct-manipulation-session.js";

const PANEL_POSITION_AUTO = "auto";
const PANEL_POSITION_MANUAL = "manual";
const PANEL_INITIAL_PLACEMENT_LEFT = "left";
const PANEL_MARGIN = 8;
const PANEL_PAIR_GAP = 24;
const PANEL_HEADER_HEIGHT = 44;
const PANEL_MIN_BODY_HEIGHT = 96;
const PANEL_MIN_VISIBLE_HEADER_WIDTH = 88;
const PANEL_FIRST_OPEN_TOP = 64;

export class PanelManager {
  constructor(documentRef, host, {readHistory = null} = {}) {
    this.documentRef = documentRef;
    this.host = host;
    this.panels = new Map();
    this.readHistory = readHistory;
    this.reflowFrame = 0;
    this.launchGeometryContext = null;
    this.storagePrefix = "webgl-generator-panel:";
    this.overlayRegistry = getOverlayRegistry(documentRef);
    this.layer = documentRef.createElement("div");
    this.layer.className = "floating-panel-layer";
    host.append(this.layer);
    this.handleResize = () => this.requestReflow();
    documentRef.defaultView?.addEventListener("resize", this.handleResize);
  }

  registerPanel(id, options) {
    const role = options.role === "detail" ? "detail" : "main";
    const optionDefaults = {left: finiteCoordinate(options.left, 24), top: finiteCoordinate(options.top, 24)};
    const savedState = this.readPanelState(id, optionDefaults);
    const registrationPosition = resolvePanelRegistrationPosition({
      role,
      persistOpen: options.persistOpen !== false,
      savedState,
      defaults: optionDefaults
    });
    const {defaultLeft, defaultTop, initialPlacement, ...positionState} = registrationPosition;
    const panel = this.documentRef.createElement("section");
    panel.className = "floating-panel hidden";
    panel.style.left = `${positionState.left}px`;
    panel.style.top = `${positionState.top}px`;
    panel.style.width = `${savedState?.width ?? options.width ?? 320}px`;
    if (options.minWidth) panel.style.minWidth = `min(${options.minWidth}px, calc(100% - 16px))`;
    if (options.maxWidth) panel.style.maxWidth = `min(${options.maxWidth}px, calc(100% - 16px))`;
    panel.dataset.panelId = id;
    panel.dataset.panelRole = role;
    if (initialPlacement) panel.dataset.initialPlacement = initialPlacement;

    const header = this.documentRef.createElement("header");
    header.className = "floating-panel-header";
    const title = this.documentRef.createElement("h2");
    title.textContent = options.title;
    const headerActions = this.documentRef.createElement("div");
    headerActions.className = "floating-panel-header-actions";
    const undo = this.documentRef.createElement("button");
    undo.type = "button";
    undo.className = "floating-panel-history-button floating-panel-history-undo";
    undo.setAttribute("aria-label", "撤销");
    const redo = this.documentRef.createElement("button");
    redo.type = "button";
    redo.className = "floating-panel-history-button floating-panel-history-redo";
    redo.setAttribute("aria-label", "重做");
    const toggle = this.documentRef.createElement("button");
    toggle.type = "button";
    toggle.className = "ui-window-toggle";
    toggle.setAttribute("aria-controls", `${id}-window-content`);
    const close = this.documentRef.createElement("button");
    close.type = "button";
    close.className = "ui-close-button ui-window-close floating-panel-close";
    close.setAttribute("aria-label", "关闭面板");
    headerActions.append(undo, redo, toggle, close);
    header.append(title, headerActions);

    const body = this.documentRef.createElement("div");
    body.className = "floating-panel-body";
    body.id = `${id}-window-content`;
    panel.append(header, body);
    this.layer.append(panel);

    const historyActions = normalizeHistoryActions(options.historyActions);
    const record = {
      panel,
      body,
      onClose: options.onClose || (() => {}),
      persistOpen: options.persistOpen !== false,
      role: panel.dataset.panelRole,
      positionMode: positionState.positionMode,
      preferredLeft: positionState.left,
      preferredTop: positionState.top,
      initialPlacement,
      defaultLeft,
      defaultTop,
      openedAt: savedState?.openedAt || 0,
      collapsed: false,
      overlayId: `panel:${id}`,
      historyActions,
      readHistory: this.readHistory,
      headerButtons: {undo, redo, toggle},
      historyActionPending: null,
      headerStateKey: "",
      refreshHeaderActions: () => refreshHeaderActions(record)
    };
    const ResizeObserverCtor = this.documentRef.defaultView?.ResizeObserver;
    if (ResizeObserverCtor) {
      record.resizeObserver = new ResizeObserverCtor(() => {
        if (!record.panel.classList.contains("hidden")) this.requestReflow();
      });
      record.resizeObserver.observe(panel);
    }
    this.panels.set(id, record);
    this.overlayRegistry?.register(record.overlayId, panel, {
      kind: "panel",
      role: record.role,
      activateOnPointerDown: false,
      onRequestClose: () => this.close(id, {fromRegistry: true})
    });
    toggle.addEventListener("click", () => this.setCollapsed(id, !record.collapsed));
    close.addEventListener("click", () => this.close(id));
    undo.addEventListener("click", () => {
      refreshHeaderActions(record);
      if (undo.disabled) return;
      runPanelHistoryAction(record, "undo");
    });
    redo.addEventListener("click", () => {
      refreshHeaderActions(record);
      if (redo.disabled) return;
      runPanelHistoryAction(record, "redo");
    });
    this.applyCollapsed(record, savedState?.open === true && savedState.collapsed === true);
    refreshHeaderActions(record);
    record.cancelDrag = installDrag(this, panel, header);
    panel.addEventListener("pointerdown", event => {
      event.stopPropagation();
      restoreManagedPanelViewportOrigin(this.documentRef?.defaultView);
      this.activate(id);
    });
    panel.addEventListener("focusin", event => {
      if (!panel.contains(event.relatedTarget)) this.activate(id);
    });
    panel.addEventListener("wheel", event => event.stopPropagation());
    return record;
  }

  setContent(id, nodes) {
    const record = this.panels.get(id);
    if (!record) return;
    const focusState = captureFocusState(record.body);
    record.body.replaceChildren(...nodes);
    restoreFocusState(record.body, focusState);
  }

  open(id, {returnFocus = this.documentRef.activeElement, focus = true} = {}) {
    const record = this.panels.get(id);
    if (!record) return;
    const wasOpen = !record.panel.classList.contains("hidden");
    if (wasOpen) {
      this.activate(id);
      return;
    }
    record.openedAt = Math.max(Date.now(), (this.lastOpenedAt || 0) + 1);
    this.lastOpenedAt = record.openedAt;
    record.panel.classList.remove("hidden");
    const launchSafeTop = finiteCoordinate(this.launchGeometryContext?.safeTop, PANEL_MARGIN);
    if (record.panel.dataset) {
      if (this.launchGeometryContext) {
        record.panel.dataset.launchSafeTop = String(launchSafeTop);
        record.panel.dataset.launchSafeTopPending = "true";
      } else {
        delete record.panel.dataset.launchSafeTop;
        delete record.panel.dataset.launchSafeTopPending;
      }
    }
    this.applyPreferredPosition(record, {safeTop: launchSafeTop});
    if (this.launchGeometryContext && record.panel.dataset) {
      const openedAt = record.openedAt;
      const releaseLaunchSafeTop = () => {
        if (record.openedAt !== openedAt) return;
        delete record.panel.dataset.launchSafeTopPending;
        if (!record.panel.classList.contains("hidden")) this.requestReflow();
      };
      const view = this.documentRef?.defaultView;
      if (typeof view?.requestAnimationFrame === "function") view.requestAnimationFrame(releaseLaunchSafeTop);
      else queueMicrotask(releaseLaunchSafeTop);
    }
    this.placeNewPanel(record, launchSafeTop);
    this.overlayRegistry?.show(record.overlayId, {returnFocus, focus});
    restoreManagedPanelViewportOrigin(this.documentRef?.defaultView);
    refreshHeaderActions(record);
    this.savePanelState(id);
  }

  close(id, {restoreFocus = true, fromRegistry = false} = {}) {
    const record = this.panels.get(id);
    if (!record) return;
    const wasOpen = !record.panel.classList.contains("hidden");
    if (wasOpen) {
      cancelAllDirectManipulationSessions("panel-close", {scopeElement: record.panel});
      record.cancelDrag?.("panel-close");
    }
    record.panel.classList.add("hidden");
    this.applyCollapsed(record, false);
    this.savePanelState(id);
    if (wasOpen) record.onClose();
    if (wasOpen && typeof this.documentRef.dispatchEvent === "function") {
      const CustomEventCtor = this.documentRef.defaultView?.CustomEvent || globalThis.CustomEvent;
      if (typeof CustomEventCtor === "function") {
        this.documentRef.dispatchEvent(new CustomEventCtor("fmg:panel-close", {detail: {panelId: id}}));
      }
    }
    if (!fromRegistry) this.overlayRegistry?.hide(record.overlayId, {restoreFocus});
    this.requestReflow();
  }

  withLaunchGeometry(launchGeometry, callback) {
    const previousLaunchGeometry = this.launchGeometryContext;
    this.launchGeometryContext = launchGeometry;
    try {
      return callback?.();
    } finally {
      this.launchGeometryContext = previousLaunchGeometry;
    }
  }

  findOpenCanvasPoint(rect, point, margin) {
    // 起拖环需要整圈可见。只在进入工具时读取浮窗，不在拖动中反复测量。
    const blockers = Array.from(this.host.querySelectorAll(
      ".floating-panel:not(.hidden), .map-toolbar, .map-keys > :not([hidden]), .map-badge"
    ), element => element.getBoundingClientRect()).filter(box => box.width && box.height);
    const clearance = (x, y) => {
      let space = Math.min(x, y, rect.width - x, rect.height - y);
      for (const box of blockers) {
        const dx = rect.left + x;
        const dy = rect.top + y;
        space = Math.min(space, Math.max(box.left - dx, dx - box.right, box.top - dy, dy - box.bottom));
      }
      return space;
    };
    if (clearance(point.x, point.y) >= margin) return point;
    let best = null;
    let radius = margin;
    for (let y = margin; y <= rect.height - margin; y += margin) {
      for (let x = margin; x <= rect.width - margin; x += margin) {
        const available = clearance(x, y);
        if (available < radius || best && available === radius) continue;
        best = {x, y};
        radius = available;
      }
    }
    return best;
  }

  setCollapsed(id, collapsed) {
    const record = this.panels.get(id);
    if (!record || record.collapsed === collapsed || record.panel.classList.contains("hidden")) return;
    this.applyCollapsed(record, collapsed);
    this.activate(id);
    record.headerButtons.toggle.focus({preventScroll: true});
    this.constrain(record.panel, {reachableOnly: record.positionMode === PANEL_POSITION_MANUAL});
    this.savePanelState(id);
  }

  applyCollapsed(record, collapsed) {
    record.collapsed = collapsed;
    record.panel.dataset.windowCollapsed = String(collapsed);
    record.body.hidden = collapsed;
    const {toggle} = record.headerButtons;
    const label = collapsed ? "还原窗口" : "最小化窗口";
    toggle.setAttribute("aria-label", label);
    toggle.setAttribute("aria-expanded", String(!collapsed));
    toggle.title = label;
  }

  activate(id) {
    const record = this.panels.get(id);
    if (!record) return;
    this.overlayRegistry?.activate(record.overlayId);
    refreshHeaderActions(record);
  }

  refreshOpenHistoryActions() {
    const history = this.readHistory?.();
    for (const record of this.openRecords()) refreshHeaderActions(record, history);
  }

  constrain(panel, {
    left = Number.parseFloat(panel.style.left),
    top = Number.parseFloat(panel.style.top),
    reachableOnly = false,
    avoidToolbar = !reachableOnly,
    safeTop = null
  } = {}) {
    const hostRect = this.host.getBoundingClientRect();
    const header = panel.querySelector?.(".floating-panel-header");
    const hostWidth = this.host.clientWidth || hostRect.width;
    const hostHeight = this.host.clientHeight || hostRect.height;
    const width = panelWidth(panel);
    const height = panel.offsetHeight || 180;
    const headerHeight = header?.offsetHeight || PANEL_HEADER_HEIGHT;
    const maxSafeTop = Math.max(PANEL_MARGIN, hostHeight - headerHeight - PANEL_MIN_BODY_HEIGHT - PANEL_MARGIN);
    const inheritedSafeTop = Number(panel.dataset?.launchSafeTop);
    const launchSafeTopPending = panel.dataset?.launchSafeTopPending === "true";
    const fallbackSafeTop = launchSafeTopPending ? finiteCoordinate(inheritedSafeTop, PANEL_MARGIN) : PANEL_MARGIN;
    const effectiveSafeTop = clamp(finiteCoordinate(safeTop, fallbackSafeTop), PANEL_MARGIN, maxSafeTop);
    if (panel.dataset && Object.hasOwn(panel.dataset, "launchSafeTop")) {
      panel.dataset.launchSafeTop = String(effectiveSafeTop);
    }
    const position = reachableOnly
      ? constrainPanelRuntimePosition({
        left,
        top,
        hostWidth,
        hostHeight,
        panelWidth: width,
        headerHeight,
        minTop: effectiveSafeTop
      })
      : {
        left: clamp(finiteCoordinate(left, 0), PANEL_MARGIN, Math.max(PANEL_MARGIN, hostWidth - width - PANEL_MARGIN)),
        top: clamp(finiteCoordinate(top, 0), effectiveSafeTop, Math.max(effectiveSafeTop, hostHeight - height - PANEL_MARGIN))
    };
    if (avoidToolbar && position.top < PANEL_FIRST_OPEN_TOP) {
      const toolbar = this.documentRef.querySelector?.(".map-toolbar")?.getBoundingClientRect();
      const x = hostRect.left + position.left;
      if (toolbar && x < toolbar.right && x + width > toolbar.left) {
        position.top = Math.max(position.top, Math.min(maxSafeTop, toolbar.bottom - hostRect.top + PANEL_MARGIN));
      }
    }
    writePanelRuntimePosition(panel, position);
    writePanelAvailableHeight(panel, panelAvailableHeight(hostHeight, position.top));
    return position;
  }

  applyPreferredPosition(record, {safeTop = null} = {}) {
    return this.constrain(record.panel, {
      left: record.preferredLeft,
      top: record.preferredTop,
      reachableOnly: record.positionMode === PANEL_POSITION_MANUAL,
      avoidToolbar: false,
      safeTop
    });
  }

  commitManualPosition(id) {
    const record = this.panels.get(id);
    if (!record) return;
    const position = this.constrain(record.panel, {reachableOnly: true});
    record.positionMode = PANEL_POSITION_MANUAL;
    record.preferredLeft = Math.round(position.left);
    record.preferredTop = Math.round(position.top);
    this.applyPreferredPosition(record);
    this.savePanelState(id);
    this.reflowPanels();
  }

  savePanelState(id) {
    const record = this.panels.get(id);
    if (!record) return;
    const previous = this.readPanelState(id, {left: record.defaultLeft, top: record.defaultTop});
    const open = !record.panel.classList.contains("hidden");
    const state = {
      positionMode: record.positionMode,
      left: Math.round(record.preferredLeft),
      top: Math.round(record.preferredTop),
      width: Math.round((open && record.panel.offsetWidth) || Number.parseFloat(record.panel.style.width) || 320),
      openedAt: open ? record.openedAt : previous?.openedAt || 0,
      collapsed: record.collapsed
    };
    if (record.initialPlacement) state.initialPlacement = record.initialPlacement;
    if (record.persistOpen) state.open = open;
    this.writePanelState(id, state);
  }

  readPanelState(id, defaults = null) {
    try {
      const raw = this.host.ownerDocument.defaultView.localStorage.getItem(this.storagePrefix + id);
      if (!raw) return null;
      const state = JSON.parse(raw);
      const record = this.panels.get(id);
      return normalizePanelPositionState(state, defaults || {
        left: record?.defaultLeft ?? 24,
        top: record?.defaultTop ?? 24
      });
    } catch {
      return null;
    }
  }

  getSavedOpenPanelIds() {
    const candidates = [];
    for (const [id, record] of this.panels) {
      if (!record.persistOpen) continue;
      const state = this.readPanelState(id);
      if (state?.open !== true) continue;
      candidates.push({id, openedAt: Number(state.openedAt) || 0});
    }
    return candidates.sort((a, b) => a.openedAt - b.openedAt).map(item => item.id);
  }

  openRecords() {
    return [...this.panels.values()].filter(record => !record.panel.classList.contains("hidden"));
  }

  placeNewPanel(record, safeTop) {
    const others = this.openRecords().filter(other => other !== record);
    if (others.length === 1 && others[0].role !== record.role) {
      const [main, detail] = record.role === "main" ? [record, others[0]] : [others[0], record];
      if (panelsCanCoexist(this.host.clientWidth, panelWidth(main.panel), panelWidth(detail.panel))) {
        this.dockPanelPair(main, detail);
        return;
      }
    }
    if (record.positionMode === PANEL_POSITION_MANUAL) return;
    if (!others.length) {
      this.keepPanelClearOfToolbar(record);
      return;
    }
    const hostRect = this.host.getBoundingClientRect();
    const width = panelWidth(record.panel);
    const headerHeight = record.panel.querySelector(".floating-panel-header").offsetHeight || PANEL_HEADER_HEIGHT;
    const left = clamp(Number.parseFloat(record.panel.style.left), PANEL_MARGIN, Math.max(PANEL_MARGIN, hostRect.width - width - PANEL_MARGIN));
    const headers = others.map(other => other.panel.querySelector(".floating-panel-header").getBoundingClientRect())
      .filter(rect => rect.right > hostRect.left + left && rect.left < hostRect.left + left + width)
      .sort((a, b) => a.top - b.top);
    let top = Math.max(safeTop, Number.parseFloat(record.panel.style.top));
    for (const rect of headers) {
      if (hostRect.top + top < rect.bottom + PANEL_MARGIN && hostRect.top + top + headerHeight + PANEL_MARGIN > rect.top) {
        top = rect.bottom - hostRect.top + PANEL_MARGIN;
      }
    }
    const contentHeight = record.collapsed ? 0 : PANEL_MIN_BODY_HEIGHT;
    const maxTop = hostRect.height - headerHeight - contentHeight - 2 * PANEL_MARGIN;
    this.constrain(record.panel, {left, top: Math.min(top, maxTop), reachableOnly: true, avoidToolbar: true, safeTop});
  }

  requestReflow() {
    if (this.reflowFrame) return;
    const view = this.documentRef.defaultView;
    if (!view?.requestAnimationFrame) return this.reflowPanels();
    this.reflowFrame = view.requestAnimationFrame(() => {
      this.reflowFrame = 0;
      this.reflowPanels();
    });
  }

  reflowPanels() {
    restoreManagedPanelViewportOrigin(this.documentRef?.defaultView);
    for (const record of this.openRecords()) {
      const {panel, positionMode} = record;
      if (panel.dataset.directManipulationActive === "true") this.constrain(panel, {reachableOnly: true});
      else if (positionMode === PANEL_POSITION_MANUAL) this.applyPreferredPosition(record);
      else this.constrain(panel);
    }
  }

  dockPanelPair(main, detail) {
    const hostWidth = this.host.clientWidth || this.host.getBoundingClientRect().width;
    const mainManual = main.positionMode === PANEL_POSITION_MANUAL;
    const detailManual = detail.positionMode === PANEL_POSITION_MANUAL;
    if (!mainManual && !detailManual) {
      this.constrain(main.panel, {left: hostWidth - panelWidth(main.panel) - PANEL_MARGIN, top: PANEL_MARGIN});
      this.constrain(detail.panel, {left: PANEL_MARGIN, top: 64});
      return;
    }

    if (mainManual) this.applyPreferredPosition(main);
    if (detailManual) this.applyPreferredPosition(detail);
    if (mainManual && detailManual && !rectanglesOverlap(main.panel.getBoundingClientRect(), detail.panel.getBoundingClientRect())) return;

    const protectedRecord = mainManual ? main : detail;
    const movingRecord = mainManual ? detail : main;
    const protectedLeft = Number.parseFloat(protectedRecord.panel.style.left) || 0;
    const left = chooseRemainingPanelLeft({
      hostWidth,
      protectedLeft,
      protectedWidth: panelWidth(protectedRecord.panel),
      movingWidth: panelWidth(movingRecord.panel),
      prefer: movingRecord.role === "detail" ? "left" : "right"
    });
    const top = movingRecord.role === "detail"
      ? (detailManual ? detail.preferredTop : 64)
      : (mainManual ? main.preferredTop : PANEL_MARGIN);
    this.constrain(movingRecord.panel, {left, top, reachableOnly: movingRecord.positionMode === PANEL_POSITION_MANUAL});
  }

  keepPanelClearOfToolbar(record) {
    if (record.positionMode === PANEL_POSITION_MANUAL) {
      this.applyPreferredPosition(record);
      return;
    }
    if (record.initialPlacement === PANEL_INITIAL_PLACEMENT_LEFT) {
      this.constrain(record.panel, {
        left: record.preferredLeft,
        top: record.preferredTop,
        reachableOnly: true
      });
      return;
    }
    const {panel} = record;
    this.constrain(panel, {avoidToolbar: false});
    const toolbar = this.documentRef.querySelector(".map-toolbar");
    if (!toolbar || !rectanglesOverlap(panel.getBoundingClientRect(), toolbar.getBoundingClientRect())) return;
    const hostWidth = this.host.clientWidth || this.host.getBoundingClientRect().width;
    panel.style.left = `${Math.max(8, hostWidth - panelWidth(panel) - 8)}px`;
    panel.style.top = "8px";
    this.constrain(panel);
  }

  writePanelState(id, state) {
    try {
      this.host.ownerDocument.defaultView.localStorage.setItem(this.storagePrefix + id, JSON.stringify(state));
    } catch {
      // localStorage may be unavailable in restricted browser modes.
    }
  }

}

export function panelsCanCoexist(hostWidth, mainWidth, detailWidth, gap = 24) {
  return Number(hostWidth) >= Number(mainWidth) + Number(detailWidth) + Number(gap);
}

export function restoreManagedPanelViewportOrigin(windowRef) {
  if (!windowRef || typeof windowRef.scrollTo !== "function") return false;
  const scrollX = Number(windowRef.scrollX) || 0;
  const scrollY = Number(windowRef.scrollY) || 0;
  if (scrollX === 0 && scrollY === 0) return false;
  windowRef.scrollTo(0, 0);
  return true;
}

export function normalizePanelPositionState(state, defaults = {}) {
  const defaultLeft = finiteCoordinate(defaults.left, 24);
  const defaultTop = finiteCoordinate(defaults.top, 24);
  const source = state && typeof state === "object" ? state : {};
  const hasCoordinates = Number.isFinite(source.left) && Number.isFinite(source.top);
  const legacyManual = !Object.hasOwn(source, "positionMode") && hasCoordinates;
  const manual = hasCoordinates && (source.positionMode === PANEL_POSITION_MANUAL || legacyManual);
  return {
    ...source,
    positionMode: manual ? PANEL_POSITION_MANUAL : PANEL_POSITION_AUTO,
    left: manual ? source.left : defaultLeft,
    top: manual ? source.top : defaultTop
  };
}

export function resolvePanelRegistrationPosition({role = "main", persistOpen = true, savedState = null, defaults = {}} = {}) {
  const hasSavedState = Boolean(savedState && typeof savedState === "object");
  const initialPlacement = role === "main" && persistOpen && (!hasSavedState || savedState.initialPlacement === PANEL_INITIAL_PLACEMENT_LEFT)
    ? PANEL_INITIAL_PLACEMENT_LEFT
    : null;
  const resolvedDefaults = initialPlacement === PANEL_INITIAL_PLACEMENT_LEFT
    ? {left: PANEL_MARGIN, top: PANEL_FIRST_OPEN_TOP}
    : {left: finiteCoordinate(defaults.left, 24), top: finiteCoordinate(defaults.top, 24)};
  return {
    ...normalizePanelPositionState(savedState, resolvedDefaults),
    defaultLeft: resolvedDefaults.left,
    defaultTop: resolvedDefaults.top,
    initialPlacement
  };
}

export function constrainPanelRuntimePosition({
  left,
  top,
  hostWidth,
  hostHeight,
  panelWidth: width,
  headerHeight = PANEL_HEADER_HEIGHT,
  margin = PANEL_MARGIN,
  minVisibleHeaderWidth = PANEL_MIN_VISIBLE_HEADER_WIDTH,
  minTop = margin
}) {
  const safeWidth = Math.max(1, finiteCoordinate(width, 320));
  const safeHeaderHeight = Math.max(1, finiteCoordinate(headerHeight, PANEL_HEADER_HEIGHT));
  const safeHostWidth = Math.max(1, finiteCoordinate(hostWidth, safeWidth + margin * 2));
  const safeHostHeight = Math.max(1, finiteCoordinate(hostHeight, safeHeaderHeight + margin * 2));
  const minLeft = Math.min(margin, minVisibleHeaderWidth - safeWidth);
  const maxLeft = Math.max(minLeft, safeHostWidth - safeWidth - margin);
  const maxTop = Math.max(margin, safeHostHeight - safeHeaderHeight - margin);
  const safeMinTop = clamp(finiteCoordinate(minTop, margin), margin, maxTop);
  return {
    left: clamp(finiteCoordinate(left, margin), minLeft, maxLeft),
    top: clamp(finiteCoordinate(top, margin), safeMinTop, maxTop)
  };
}

export function chooseRemainingPanelLeft({
  hostWidth,
  protectedLeft,
  protectedWidth,
  movingWidth,
  margin = PANEL_MARGIN,
  gap = PANEL_PAIR_GAP,
  prefer = "left"
}) {
  const leftCandidate = margin;
  const rightCandidate = Math.max(margin, hostWidth - movingWidth - margin);
  const fitsLeft = leftCandidate + movingWidth + gap <= protectedLeft;
  const fitsRight = rightCandidate >= protectedLeft + protectedWidth + gap;
  if (fitsLeft && fitsRight) return prefer === "right" ? rightCandidate : leftCandidate;
  if (fitsLeft) return leftCandidate;
  if (fitsRight) return rightCandidate;
  const leftSpace = protectedLeft - gap - margin;
  const rightSpace = hostWidth - margin - (protectedLeft + protectedWidth + gap);
  return rightSpace > leftSpace ? rightCandidate : leftCandidate;
}

export function panelDragHasMoved(startLeft, startTop, endLeft, endTop, threshold = 0.5) {
  return Math.hypot(endLeft - startLeft, endTop - startTop) > threshold;
}

export function panelAvailableHeight(hostHeight, finalTop, margin = PANEL_MARGIN) {
  return Math.max(0, finiteCoordinate(hostHeight, 0) - finiteCoordinate(finalTop, 0) - margin);
}

function normalizeHistoryActions(actions) {
  if (!actions || typeof actions !== "object") return null;
  if (typeof actions.onUndo !== "function" && typeof actions.onRedo !== "function") return null;
  const getHistory = typeof actions.getHistory === "function" ? actions.getHistory : () => null;
  return {
    getHistory,
    onUndo: typeof actions.onUndo === "function" ? actions.onUndo : null,
    onRedo: typeof actions.onRedo === "function" ? actions.onRedo : null
  };
}

function refreshHeaderActions(record, snapshot) {
  const {undo, redo} = record.headerButtons || {};
  if (!undo || !redo) return;
  const actions = record.historyActions;
  if (!actions) {
    const stateKey = "hidden";
    if (record.headerStateKey === stateKey) return;
    record.headerStateKey = stateKey;
    undo.hidden = true;
    redo.hidden = true;
    return;
  }
  const history = snapshot || record.readHistory?.() || actions.getHistory?.() || null;
  const undoCount = Math.max(0, Number(history?.undo) || 0);
  const redoCount = Math.max(0, Number(history?.redo) || 0);
  const commandSummary = history ? formatHistoryCommand(history) : "none";
  const label = commandSummary && commandSummary !== "none" ? `：${commandSummary}` : "";
  const pending = record.historyActionPending;
  const undoDisabled = Boolean(pending) || !actions.onUndo || undoCount <= 0;
  const redoDisabled = Boolean(pending) || !actions.onRedo || redoCount <= 0;
  const undoTitle = pending ? "正在恢复历史" : undoDisabled ? "没有可撤销操作" : `撤销${label}`;
  const redoTitle = pending ? "正在恢复历史" : redoDisabled ? "没有可重做操作" : `重做${label}`;
  const stateKey = `visible|${pending || "idle"}|${undoDisabled}|${redoDisabled}|${undoTitle}|${redoTitle}`;
  if (
    record.headerStateKey === stateKey &&
    undo.hidden === false &&
    redo.hidden === false &&
    undo.disabled === undoDisabled &&
    redo.disabled === redoDisabled &&
    undo.title === undoTitle &&
    redo.title === redoTitle
  ) {
    return;
  }
  record.headerStateKey = stateKey;
  undo.hidden = false;
  redo.hidden = false;
  undo.disabled = undoDisabled;
  redo.disabled = redoDisabled;
  undo.title = undoTitle;
  redo.title = redoTitle;
}

function runPanelHistoryAction(record, action) {
  let result;
  try {
    result = action === "undo"
      ? record.historyActions?.onUndo?.()
      : record.historyActions?.onRedo?.();
  } catch (error) {
    refreshHeaderActions(record);
    throw error;
  }
  if (!result || typeof result.then !== "function") {
    refreshHeaderActions(record);
    return;
  }
  record.historyActionPending = action;
  refreshHeaderActions(record);
  void Promise.resolve(result).then(
    () => {
      record.historyActionPending = null;
      refreshHeaderActions(record);
    },
    error => {
      record.historyActionPending = null;
      refreshHeaderActions(record);
      queueMicrotask(() => { throw error; });
    }
  );
}

function installDrag(manager, panel, handle) {
  let drag = null;

  handle.addEventListener("pointerdown", event => {
    if (event.target.closest("button")) return;
    event.preventDefault();
    event.stopPropagation();
    drag?.session.cancel("restart");
    drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startLeft: Number.parseFloat(panel.style.left) || 0,
      startTop: Number.parseFloat(panel.style.top) || 0
    };
    panel.dataset.directManipulationActive = "true";
    manager.activate(panel.dataset.panelId);
    handle.setPointerCapture(event.pointerId);
    const clearDirectManipulationMarker = () => {
      delete panel.dataset.directManipulationActive;
    };
    drag.session = beginDirectManipulationSession({
      kind: "panel-manager",
      pointerId: event.pointerId,
      captureTarget: handle,
      onCommit: () => {
        clearDirectManipulationMarker();
        const endLeft = Number.parseFloat(panel.style.left) || 0;
        const endTop = Number.parseFloat(panel.style.top) || 0;
        if (panelDragHasMoved(drag.startLeft, drag.startTop, endLeft, endTop)) manager.commitManualPosition(panel.dataset.panelId);
      },
      onRollback: () => {
        clearDirectManipulationMarker();
        manager.constrain(panel, {left: drag.startLeft, top: drag.startTop, reachableOnly: true});
        manager.reflowPanels();
      },
      onCleanup: () => {
        clearDirectManipulationMarker();
        if (drag?.pointerId === event.pointerId) drag = null;
      }
    });
  });

  handle.addEventListener("pointermove", event => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    event.preventDefault();
    panel.style.left = `${drag.startLeft + event.clientX - drag.startX}px`;
    panel.style.top = `${drag.startTop + event.clientY - drag.startY}px`;
    manager.constrain(panel, {reachableOnly: true});
  });

  handle.addEventListener("pointerup", event => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    drag.session.commit(event);
  });

  handle.addEventListener("pointercancel", event => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    drag.session.cancel("pointercancel", event);
  });
  handle.addEventListener("lostpointercapture", event => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    drag.session.cancel("lostpointercapture", event);
  });
  return reason => drag?.session.cancel(reason);
}

function writePanelRuntimePosition(panel, position) {
  const left = `${position.left}px`;
  const top = `${position.top}px`;
  if (panel.style.left !== left) panel.style.left = left;
  if (panel.style.top !== top) panel.style.top = top;
}

function writePanelAvailableHeight(panel, availableHeight) {
  const value = `${availableHeight}px`;
  const current = panel.style.getPropertyValue?.("--floating-panel-available-height") || panel.style["--floating-panel-available-height"];
  if (current === value) return;
  if (typeof panel.style.setProperty === "function") panel.style.setProperty("--floating-panel-available-height", value);
  else panel.style["--floating-panel-available-height"] = value;
}

function finiteCoordinate(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function panelWidth(panel) {
  return panel?.offsetWidth || panel?.getBoundingClientRect?.().width || Number.parseFloat(panel?.style?.width) || 320;
}

function rectanglesOverlap(a, b) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function captureFocusState(root) {
  const active = root.ownerDocument.activeElement;
  if (!active || !root.contains(active)) return null;
  return {
    path: childPath(root, active),
    tagName: active.tagName,
    type: active.getAttribute("type"),
    selectionStart: Number.isInteger(active.selectionStart) ? active.selectionStart : null,
    selectionEnd: Number.isInteger(active.selectionEnd) ? active.selectionEnd : null
  };
}

function restoreFocusState(root, state) {
  if (!state) return;
  const target = nodeFromPath(root, state.path);
  if (!target || target.tagName !== state.tagName || target.getAttribute("type") !== state.type) return;
  target.focus({preventScroll: true});
  if (state.selectionStart === null || typeof target.setSelectionRange !== "function") return;
  try {
    target.setSelectionRange(state.selectionStart, state.selectionEnd ?? state.selectionStart);
  } catch {
    // Some focusable controls do not allow text selection ranges.
  }
}

function childPath(root, node) {
  const path = [];
  let current = node;
  while (current && current !== root) {
    const parent = current.parentElement;
    if (!parent) return [];
    path.unshift(Array.prototype.indexOf.call(parent.children, current));
    current = parent;
  }
  return path;
}

function nodeFromPath(root, path) {
  let current = root;
  for (const index of path) {
    current = current?.children?.[index];
    if (!current) return null;
  }
  return current;
}
