import {summarizeAffectedTargets} from "./edit-command-effects.js";
import {measureHeightBrushCommitStage, recordHeightBrushCommitStage} from "./height-brush-performance.js";

const DEFAULT_EDIT_EFFECTS = Object.freeze({
  render: "draw",
  selection: "refresh",
  runtimeStats: true,
  pickPanel: true,
  derived: ["render-mesh", "selection", "panels"]
});

export const EDIT_REFRESH_PRESETS = Object.freeze({
  RIVER_WIDTH_ONLY: Object.freeze({
    render: "draw",
    selection: "refresh",
    runtimeStats: true,
    pickPanel: true,
    derived: Object.freeze(["river-mesh", "river-width-stats", "object-panels"])
  }),
  HEIGHT_SURFACE_ONLY: Object.freeze({
    render: "draw",
    selection: "none",
    runtimeStats: true,
    pickPanel: true,
    derived: Object.freeze(["height-field", "cell-colors", "height-stats"])
  }),
  HEIGHT_BRUSH_PREVIEW: Object.freeze({
    render: "draw",
    reuseResourceBinding: true,
    selection: "none",
    runtimeStats: false,
    pickPanel: false,
    derived: Object.freeze(["height-field", "cell-colors"])
  }),
  STATE_SURFACE_ONLY: Object.freeze({
    render: "draw",
    selection: "refresh",
    runtimeStats: true,
    pickPanel: true,
    derived: Object.freeze(["state-field", "cell-colors", "political-boundaries", "political-selection"])
  }),
  STATE_BRUSH_PREVIEW: Object.freeze({
    render: "draw",
    selection: "none",
    runtimeStats: false,
    pickPanel: false,
    derived: Object.freeze(["state-field", "cell-colors"])
  })
});

export function createEditRefreshScheduler({state, documentRef, updateRuntimePanel, updatePickPanel, applyVisualTheme}) {
  let pendingLabelRefresh = null;
  let editPass = null;

  function flushDraw() {
    const pass = editPass;
    editPass = null;
    if (!pass?.pending || pass.map !== state.map || pass.renderer !== state.renderer) return;
    pass.layout?.();
    pass.renderer.draw({updateOverlay: !pass.layout});
  }

  function drawNow(effects) {
    if (effects.render !== "draw") return false;
    const development = state.panels?.development;
    if (!documentRef?.defaultView || !state.map || (development?.enabled && !development.collapsed)
      || state.workerAtomicCommitGuard || state.renderer.workerRenderInstallSuspended
      || state.renderer.retainedResourcePublishSuspended) return true;
    // 首笔立即呈现。同一调用栈里连续编辑时，只合并浏览器来不及呈现的中间帧。
    if (editPass?.map === state.map && editPass?.renderer === state.renderer) {
      editPass.pending = true;
      return false;
    }
    const pass = editPass = {map: state.map, renderer: state.renderer, pending: false, layout: null};
    queueMicrotask(() => {
      if (editPass === pass) flushDraw();
    });
    return true;
  }

  return {
    flushDraw,
    run(commandOrEffects = null, {binding = null} = {}) {
      // 锁命令的撤销 / 重做也要发布新快照，不能只在点击锁按钮时刷新。
      if (commandOrEffects?.domain === "regeneration-locks") state.regenerationLockUiSession?.refresh();
      const sourceEffects = commandOrEffects?.effects || commandOrEffects;
      const effects = normalizeEditEffects(sourceEffects);
      const retainedBinding = binding || (sourceEffects?.reuseResourceBinding ? null : issueRetainedRefreshBinding(state, effects));
      const changedGridCells = normalizeChangedGridCells(sourceEffects?.changedGridCells);
      const terrainCaches = effects.derived.includes("terrain-caches");
      const politicalPatch = sourceEffects?.cellAttributePatch === true && !terrainCaches && effects.derived.includes("political-boundaries") && changedGridCells.length > 0;
      const stateNameOnly = effects.derived.includes("state-name");
      const stateBrushTrace = state.stateEdit?.activeCommitTrace;
      const measureStateBrush = (name, task) => measureHeightBrushCommitStage(stateBrushTrace, name, task);
      const queuedPoliticalPatch = politicalPatch && measureStateBrush("queuePoliticalPatch", () => state.renderer.queuePoliticalBrushRefresh?.(changedGridCells)) === true;
      state.lastEditRefresh = summarizeEditRefresh(effects);
      measureStateBrush("invalidateBuffers", () => invalidateRendererBuffers(state.renderer, effects, sourceEffects?.socialField));

      if (effects.derived.includes("visual-theme")) {
        applyVisualTheme?.(presentationPresetForRefresh(commandOrEffects, state.map), commandOrEffects);
      }

      const editedPalette = editedColorPaletteMode(effects.derived);
      if (editedPalette) measureStateBrush("editedColorPalette", () => state.renderer.refreshEditedColorPalette?.(editedPalette));
      if (sourceEffects?.politicalPaletteEntries) state.renderer.ensurePoliticalPaletteEntries?.(sourceEffects.politicalPaletteEntries);

      if (!queuedPoliticalPatch && !terrainCaches && effects.derived.includes("political-boundaries") && typeof state.renderer.refreshPoliticalVisualCaches === "function") {
        measureStateBrush("politicalVisualCaches", () => state.renderer.refreshPoliticalVisualCaches());
      }

      if (terrainCaches && typeof state.renderer.refreshTerrainCaches === "function") {
        state.renderer.refreshTerrainCaches({draw: false, refreshSurface: false, refreshLines: false});
      }

      if (!queuedPoliticalPatch && (terrainCaches || effects.derived.includes("political-boundaries") || effects.derived.includes("line-layers")) && typeof state.renderer.refreshLineLayers === "function") {
        measureStateBrush("lineLayers", () => {
          if (politicalPatch && typeof state.renderer.refreshPoliticalLineLayers === "function") {
            state.renderer.refreshPoliticalLineLayers({draw: false, binding: retainedBinding});
          } else {
            state.renderer.refreshLineLayers({draw: false, binding: retainedBinding});
          }
        });
      }

      if (effects.derived.includes("zone-texture") || effects.derived.includes("war-fronts")) {
        measureStateBrush("zoneTexture", () => refreshZoneLines(state.renderer, effects, retainedBinding));
      }

      if (effects.derived.includes("point-layers") && typeof state.renderer.refreshPointLayers === "function") {
        const cityIds = sourceEffects?.brushCityIds;
        const pointOptions = cityIds?.length && !effects.derived.includes("object-index") ? {cityIds} : cityPointOptions(effects);
        state.renderer.refreshPointLayers({draw: false, binding: retainedBinding, ...pointOptions});
      }

      if (effects.derived.includes("object-index") && typeof state.renderer.refreshObjectPickingIndex === "function") {
        state.renderer.refreshObjectPickingIndex(retainedBinding, {pointsOnly: sourceEffects?.pointsOnlyPicking === true});
      }
      if (effects.derived.includes("river-picking") && typeof state.renderer.refreshRiverPickingIndex === "function") {
        state.renderer.refreshRiverPickingIndex(retainedBinding);
      }
      if (effects.derived.includes("route-picking") && typeof state.renderer.refreshRoutePickingIndex === "function") {
        state.renderer.refreshRoutePickingIndex(retainedBinding);
      }

      const draw = drawNow(effects);
      if (editedPalette && !terrainCaches && !changedGridCells.length
        && measureStateBrush("editedPaletteDraw", () => state.renderer.refreshEditedPaletteSurface?.(editedPalette, effects.affected, {draw, binding: retainedBinding}))) {
        // 纯对象改色已由 GPU 调色板与局部平滑边缘覆盖，无须重建整张 cell 表面。
      } else if (sourceEffects?.cellAttributePatch === true && effects.derived.includes("cell-colors") && changedGridCells.length
        && measureStateBrush("cellAttributePatchAndDraw", () => state.renderer.refreshEditedCellColors?.(changedGridCells, {
          draw, binding: retainedBinding, socialField: sourceEffects.socialField,
          deferProvinceLabels: sourceEffects?.scopedProvinceLabels === true && sourceEffects.deferLabels === "after-paint" && effects.derived.includes("labels")
        }))) {
        // GPU 常驻表面只需更新 cell 属性，避免每次涂抹重建整张表面。
      } else if (effects.derived.includes("cell-colors") && changedGridCells.length && typeof state.renderer.refreshHeightCells === "function") {
        const trace = state.heightEdit?.activeCommitTrace;
        if (trace) {
          const startedAt = globalThis.performance?.now?.() ?? Date.now();
          const result = state.renderer.refreshHeightCells(changedGridCells, {draw: false, binding: retainedBinding});
          recordHeightBrushCommitStage(trace, "refreshHeightCells", startedAt, result || {});
          if (draw) {
            const drawStartedAt = globalThis.performance?.now?.() ?? Date.now();
            state.renderer.draw({updateOverlay: false, checkGlError: false});
            recordHeightBrushCommitStage(trace, "heightBrushDraw", drawStartedAt);
          }
        } else {
          state.renderer.refreshHeightCells(changedGridCells, {draw, binding: retainedBinding});
        }
      } else if ((terrainCaches || effects.derived.includes("cell-colors")) && typeof state.renderer.refreshCellSurface === "function") {
        measureStateBrush("refreshCellSurface", () => state.renderer.refreshCellSurface({
          draw, binding: retainedBinding, climateAttributes: sourceEffects?.climateAttributes === true
        }));
      } else if (draw) {
        state.renderer.draw();
      }

      if (effects.derived.includes("labels") && typeof state.renderer.refreshLabels === "function") {
        const map = state.map;
        const politicalLabelsOnly = stateNameOnly || sourceEffects?.scopedNameLabels === true
          || (politicalPatch || sourceEffects?.scopedProvinceLabels) && preparePoliticalLabels(state.renderer, effects, sourceEffects);
        const nextOptions = {
          ...labelRefreshOptions(effects),
          positionTarget: sourceEffects?.labelPositionTarget,
          politicalOnly: politicalLabelsOnly,
          namesOnly: sourceEffects?.scopedNameLabels === true,
          ...(sourceEffects?.brushCityIds?.length ? {cityIds: sourceEffects.brushCityIds} : {}),
          provinceIds: sourceEffects?.brushProvinceIds
        };
        if (politicalLabelsOnly) nextOptions.stateIds = sourceEffects?.brushStateIds ?? effects.affected.filter(target => target.kind === "state").map(target => Number(target.id));
        // 连续落笔可能先于上一笔的标签排版，两笔的变动都须保留。
        const pending = pendingLabelRefresh?.map === map ? pendingLabelRefresh.options : null;
        let options = nextOptions;
        if (pending) {
          if (pending.politicalOnly && nextOptions.politicalOnly) {
            const union = (a, b) => [...new Set([...(a || []), ...(b || [])])];
            options = {...nextOptions, namesOnly: pending.namesOnly && nextOptions.namesOnly,
              stateIds: union(pending.stateIds, nextOptions.stateIds), cityIds: union(pending.cityIds, nextOptions.cityIds),
              provinceIds: pending.provinceIds && nextOptions.provinceIds ? union(pending.provinceIds, nextOptions.provinceIds) : null};
          } else options = {};
        }
        const request = pendingLabelRefresh = {map, options};
        const queuedAt = globalThis.performance?.now?.() ?? Date.now();
        const refreshLabels = () => {
          if (pendingLabelRefresh !== request) return;
          if (state.map !== map) return;
          const startedAt = globalThis.performance?.now?.() ?? Date.now();
          const labelBinding = sourceEffects?.deferLabels
            ? state.renderer.activeRenderResourceBinding || retainedBinding
            : retainedBinding;
          const finished = () => {
            pendingLabelRefresh = null;
            if (sourceEffects?.deferLabels) state.healthMonitor?.recordCanvasSample?.("state-label-refresh", {
              durationMs: Math.round(((globalThis.performance?.now?.() ?? Date.now()) - startedAt) * 10) / 10,
              waitMs: Math.round((startedAt - queuedAt) * 10) / 10,
              queueToReadyMs: Math.round(((globalThis.performance?.now?.() ?? Date.now()) - queuedAt) * 10) / 10,
              cells: changedGridCells.length,
              buildMs: state.renderer.lastLabelRefreshProfile?.buildMs,
              layoutMs: state.renderer.lastLabelRefreshProfile?.layoutMs
            });
          };
          const view = documentRef?.defaultView;
          const splitLayout = options.politicalOnly && sourceEffects?.deferLabels === "after-paint" && view?.requestAnimationFrame;
          // 节点、数据和资源归属立即更新。连续命令只在最后一次绘制前做重叠排版。
          const pass = !sourceEffects?.deferLabels && effects.render === "draw" && !draw ? editPass : null;
          const layout = measureStateBrush("refreshLabels", () => state.renderer.refreshLabels(labelBinding, {...options, deferLayout: Boolean(splitLayout || pass)}));
          if (pass && typeof layout === "function") {
            pass.layout = layout;
            finished();
          } else if (typeof layout === "function") {
            view.requestAnimationFrame(() => view.setTimeout(() => {
              if (pendingLabelRefresh !== request || state.map !== map) return;
              layout();
              finished();
            }, 0));
          } else finished();
        };
        if (sourceEffects?.deferLabels === "after-paint" && documentRef?.defaultView?.requestAnimationFrame) {
          const view = documentRef.defaultView;
          const afterPaint = callback => view.requestAnimationFrame(() => view.setTimeout(callback, 0));
          // 合并、拆分要更新整套标签。先分帧确定国名锚点，保留当前画面直到新标签能一起换上。
          const ids = options.politicalOnly ? options.stateIds : sourceEffects?.prepareStateLabels
            ? map.politics.states.flatMap((item, id) => id > 0 && !item?.removed && Number(item?.i ?? item?.id) === id ? [id] : [])
            : [];
          if (!ids?.length || !state.renderer.prepareBrushStateLabel) afterPaint(refreshLabels);
          else {
            const placements = new Map();
            let next = 0;
            const prepare = () => {
              if (pendingLabelRefresh !== request || state.map !== map) return;
              if (state.stateEdit?.activeStroke || state.provinceEdit?.activeStroke) {
                placements.clear();
                next = 0;
              } else {
                const started = performance.now();
                do {
                  const id = ids[next++];
                  placements.set(id, state.renderer.prepareBrushStateLabel(id));
                } while (next < ids.length && performance.now() - started < 5);
              }
              if (next < ids.length) afterPaint(prepare);
              else {
                options.statePlacements = placements;
                afterPaint(refreshLabels);
              }
            };
            afterPaint(prepare);
          }
        } else if (sourceEffects?.deferLabels === true && documentRef?.defaultView?.requestAnimationFrame) {
          documentRef.defaultView.requestAnimationFrame(refreshLabels);
        } else refreshLabels();
      }

      if (effects.selection === "refresh") {
        measureStateBrush("selectionRefresh", () => state.selectionStore.refresh());
        return state.lastEditRefresh;
      }

      if (effects.runtimeStats) {
        const trace = state.heightEdit?.activeCommitTrace;
        if (trace) {
          const startedAt = globalThis.performance?.now?.() ?? Date.now();
          measureStateBrush("runtimePanel", () => updateRuntimePanel(documentRef, state));
          recordHeightBrushCommitStage(trace, "runtimePanel", startedAt);
        } else {
          updateRuntimePanel(documentRef, state);
        }
      }
      if (effects.pickPanel) {
        const trace = state.heightEdit?.activeCommitTrace;
        if (trace) {
          const startedAt = globalThis.performance?.now?.() ?? Date.now();
          measureStateBrush("pickPanel", () => updatePickPanel(documentRef, state));
          recordHeightBrushCommitStage(trace, "pickPanel", startedAt);
        } else {
          updatePickPanel(documentRef, state);
        }
      }

      return state.lastEditRefresh;
    },
    async runAsync(commandOrEffects = null, {yieldToMain = defaultYieldToMain, assertCurrent = null, binding = null} = {}) {
      const sourceEffects = commandOrEffects?.effects || commandOrEffects;
      const effects = normalizeEditEffects(sourceEffects);
      const retainedBinding = binding || (sourceEffects?.reuseResourceBinding ? null : issueRetainedRefreshBinding(state, effects));
      const changedGridCells = normalizeChangedGridCells(sourceEffects?.changedGridCells);
      const terrainCaches = effects.derived.includes("terrain-caches");
      const politicalPatch = sourceEffects?.cellAttributePatch === true && !terrainCaches && effects.derived.includes("political-boundaries") && changedGridCells.length > 0;
      const stateNameOnly = effects.derived.includes("state-name");
      const queuedPoliticalPatch = politicalPatch && state.renderer.queuePoliticalBrushRefresh?.(changedGridCells) === true;
      const atomicSurfacePublish = Boolean(
        retainedBinding
        && (effects.derived.includes("cell-colors") || terrainCaches)
        && typeof state.renderer?.beginRetainedResourcePublish === "function"
      );
      state.lastEditRefresh = summarizeEditRefresh(effects);
      invalidateRendererBuffers(state.renderer, effects, sourceEffects?.socialField);

      const checkpoint = async () => {
        await yieldToMain();
        if (typeof assertCurrent === "function") assertCurrent();
      };
      const runStep = async task => {
        task();
        await checkpoint();
      };

      const commitAtomicSurfacePublish = () => {
        if (!atomicSurfacePublish) return false;
        const pendingDraw = state.renderer.commitRetainedResourcePublish();
        if (pendingDraw) state.renderer.draw();
        return true;
      };

      if (atomicSurfacePublish) state.renderer.beginRetainedResourcePublish();
      try {
      // 先让命令补丁结束当前任务，再逐段恢复 GPU / DOM 投影，避免完整历史刷新合并成一个 LongTask。
      await checkpoint();
      if (effects.derived.includes("visual-theme")) {
        await runStep(() => applyVisualTheme?.(presentationPresetForRefresh(commandOrEffects, state.map), commandOrEffects));
      }
      const editedPalette = editedColorPaletteMode(effects.derived);
      if (editedPalette) await runStep(() => state.renderer.refreshEditedColorPalette?.(editedPalette));
      if (sourceEffects?.politicalPaletteEntries) await runStep(() => state.renderer.ensurePoliticalPaletteEntries?.(sourceEffects.politicalPaletteEntries));
      if (!queuedPoliticalPatch && !terrainCaches && effects.derived.includes("political-boundaries") && typeof state.renderer.refreshPoliticalVisualCaches === "function") {
        await runStep(() => state.renderer.refreshPoliticalVisualCaches());
      }
      if (terrainCaches && typeof state.renderer.refreshTerrainCaches === "function") {
        await runStep(() => state.renderer.refreshTerrainCaches({draw: false, refreshSurface: false, refreshLines: false}));
      }
      if (!queuedPoliticalPatch && (terrainCaches || effects.derived.includes("political-boundaries") || effects.derived.includes("line-layers")) && typeof state.renderer.refreshLineLayers === "function") {
        await runStep(() => state.renderer.refreshLineLayers({draw: false, binding: retainedBinding}));
      }
      if (effects.derived.includes("zone-texture") || effects.derived.includes("war-fronts")) {
        await runStep(() => refreshZoneLines(state.renderer, effects, retainedBinding));
      }
      if (effects.derived.includes("point-layers") && typeof state.renderer.refreshPointLayers === "function") {
        await runStep(() => state.renderer.refreshPointLayers({draw: false, binding: retainedBinding, ...cityPointOptions(effects)}));
      }
      if (effects.derived.includes("object-index") && typeof state.renderer.refreshObjectPickingIndex === "function") {
        await runStep(() => state.renderer.refreshObjectPickingIndex(retainedBinding, {pointsOnly: sourceEffects?.pointsOnlyPicking === true}));
      }
      if (effects.derived.includes("river-picking") && typeof state.renderer.refreshRiverPickingIndex === "function") {
        await runStep(() => state.renderer.refreshRiverPickingIndex(retainedBinding));
      }
      if (effects.derived.includes("route-picking") && typeof state.renderer.refreshRoutePickingIndex === "function") {
        await runStep(() => state.renderer.refreshRoutePickingIndex(retainedBinding));
      }

      if (editedPalette && !terrainCaches && !changedGridCells.length
        && state.renderer.refreshEditedPaletteSurface?.(editedPalette, effects.affected, {draw: effects.render === "draw", binding: retainedBinding})) {
        await checkpoint();
      } else if (sourceEffects?.cellAttributePatch === true && effects.derived.includes("cell-colors") && changedGridCells.length
        && state.renderer.refreshEditedCellColors?.(changedGridCells, {draw: effects.render === "draw", binding: retainedBinding, socialField: sourceEffects.socialField})) {
        await checkpoint();
      } else if (effects.derived.includes("cell-colors") && changedGridCells.length && typeof state.renderer.refreshHeightCells === "function") {
        await runStep(() => state.renderer.refreshHeightCells(changedGridCells, {draw: effects.render === "draw", binding: retainedBinding}));
      } else if ((terrainCaches || effects.derived.includes("cell-colors")) && typeof state.renderer.refreshCellSurface === "function") {
        await runStep(() => state.renderer.refreshCellSurface({draw: effects.render === "draw", binding: retainedBinding}));
      } else if (effects.render === "draw") {
        await runStep(() => state.renderer.draw());
      }
      if (effects.derived.includes("labels") && typeof state.renderer.refreshLabels === "function") {
        const politicalLabelsOnly = stateNameOnly || sourceEffects?.scopedNameLabels === true
          || (politicalPatch || sourceEffects?.scopedProvinceLabels) && preparePoliticalLabels(state.renderer, effects, sourceEffects);
        await runStep(() => {
          if (pendingLabelRefresh?.map === state.map) {
            pendingLabelRefresh = null;
            return state.renderer.refreshLabels(retainedBinding);
          }
          return state.renderer.refreshLabels(retainedBinding, {
            positionTarget: sourceEffects?.labelPositionTarget,
            ...labelRefreshOptions(effects),
            ...(sourceEffects?.brushCityIds?.length ? {cityIds: sourceEffects.brushCityIds} : {}),
            provinceIds: sourceEffects?.brushProvinceIds,
            politicalOnly: politicalLabelsOnly,
            namesOnly: sourceEffects?.scopedNameLabels === true,
            stateIds: politicalLabelsOnly ? sourceEffects?.brushStateIds ?? effects.affected.filter(target => target.kind === "state").map(target => Number(target.id)) : labelRefreshOptions(effects).stateIds
          });
        });
      }
      if (effects.selection === "refresh") {
        await runStep(() => state.selectionStore.refresh());
        commitAtomicSurfacePublish();
        return state.lastEditRefresh;
      }
      if (effects.runtimeStats) await runStep(() => updateRuntimePanel(documentRef, state));
      if (effects.pickPanel) await runStep(() => updatePickPanel(documentRef, state));
      commitAtomicSurfacePublish();
      return state.lastEditRefresh;
      } catch (error) {
        if (atomicSurfacePublish) state.renderer.invalidateRetainedResourcePublish?.(error);
        throw error;
      }
    }
  };
}

function cityPointOptions(effects) {
  return effects.derived.includes("city-local-edit")
    ? {cityIds: effects.affected.filter(item => item.kind === "city").map(item => Number(item.id)),
      populationMaximum: effects.derived.includes("population-maximum")} : {};
}

function preparePoliticalLabels(renderer, effects, source) {
  // 驻军撤离时复用原有军团节点。灭国等导致名册身份变化时仍回退到完整布局。
  if (source.refreshMilitaryRoster) return renderer.refreshMilitaryRoster?.() === true;
  return !effects.derived.includes("point-layers") || source.brushCityIds?.length > 0;
}

function refreshZoneLines(renderer, effects, binding) {
  const refreshed = renderer.refreshZoneTextureLayer?.({
    draw: false, binding,
    refreshZones: effects.derived.includes("zone-texture"),
    refreshFronts: effects.derived.includes("war-fronts")
  });
  if (!refreshed) renderer.refreshLineLayers?.({draw: false, binding});
}

function labelRefreshOptions(effects) {
  return {
    ...cityPointOptions(effects),
    ...(effects.derived.includes("object-name") && effects.derived.includes("city-role-labels")
      ? {cityIds: effects.affected.filter(item => item.kind === "city").map(item => Number(item.id))} : {}),
    markerId: effects.derived.includes("marker-icons") && effects.affected.length === 1 && effects.affected[0].kind === "marker"
      ? effects.affected[0].id : null,
    militaryOnly: effects.derived.includes("military-roster"),
    zonesOnly: effects.derived.includes("zone-labels"),
    cityRolesOnly: effects.derived.includes("city-role-labels"),
    stateIds: effects.derived.includes("state-capital")
      ? effects.affected.filter(target => target.kind === "state").map(target => Number(target.id))
      : []
  };
}

function presentationPresetForRefresh(commandOrEffects, map) {
  return commandOrEffects?.getPresentationPreset?.()
    || map?.visualTheme?.preset
    || map?.options?.visualTheme
    || "default";
}

function issueRetainedRefreshBinding(state, effects) {
  if (!state?.map || !state.renderer?.issueRenderResourceBinding || !state.mapRevision?.getCoreSnapshot) return null;
  const refreshesSurface = effects.derived.includes("cell-colors") || effects.derived.includes("terrain-caches");
  if (!refreshesSurface && !effects.derived.some(item => item === "object-index" || item === "river-picking" || item === "route-picking" || item === "labels")) return null;
  const source = state.mapRevision.getCoreSnapshot();
  const topologyRevision = refreshesSurface
    ? source.topologyRevision
    : state.renderer.surfaceResourceOwner?.topologyRevision ?? source.topologyRevision;
  return state.renderer.issueRenderResourceBinding({...source, topologyRevision});
}

function defaultYieldToMain() {
  return new Promise(resolve => setTimeout(resolve, 0));
}

function normalizeChangedGridCells(values) {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.map(Number).filter(cell => Number.isInteger(cell) && cell >= 0))].sort((a, b) => a - b);
}

function editedColorPaletteMode(derived) {
  if (derived.includes("diplomacy-color")) return "diplomacy";
  if (derived.includes("state-government")) return "governments";
  if (derived.includes("state-color")) return "states";
  if (derived.includes("province-color")) return "provinces";
  if (derived.includes("culture-color")) return "cultures";
  if (derived.includes("religion-color")) return "religions";
  return null;
}

function invalidateRendererBuffers(renderer, effects, socialField) {
  if ((!socialField && effects.derived.includes("cell-colors")) || effects.derived.includes("terrain-caches")
    || (effects.derived.includes("point-layers") && !effects.derived.includes("city-local-edit"))) renderer?.cellMetricLayer?.invalidate?.();
  if (typeof renderer?.invalidateDynamicBuffers !== "function") return;
  renderer.invalidateDynamicBuffers({
    routes: effects.derived.includes("route-mesh") || effects.derived.includes("render-mesh"),
    rivers: effects.derived.includes("river-mesh") || effects.derived.includes("river-width-stats") || effects.derived.includes("render-mesh"),
    selection: effects.selection === "refresh" || effects.derived.includes("selection") || effects.derived.includes("political-selection")
  });
}

export function normalizeEditEffects(effects = {}) {
  return {
    render: effects.render || DEFAULT_EDIT_EFFECTS.render,
    selection: effects.selection || DEFAULT_EDIT_EFFECTS.selection,
    runtimeStats: effects.runtimeStats ?? DEFAULT_EDIT_EFFECTS.runtimeStats,
    pickPanel: effects.pickPanel ?? DEFAULT_EDIT_EFFECTS.pickPanel,
    derived: Array.isArray(effects.derived) && effects.derived.length ? [...effects.derived] : [...DEFAULT_EDIT_EFFECTS.derived],
    affected: Array.isArray(effects.affected) ? [...effects.affected] : []
  };
}

function summarizeEditRefresh(effects) {
  const affectedSummary = summarizeAffectedTargets(effects.affected);
  const pendingDerived = effects.derived.filter(item => item.startsWith("defer:")).map(item => item.slice("defer:".length));
  return {
    render: effects.render,
    selection: effects.selection,
    derived: effects.derived.join(", "),
    pendingDerived: pendingDerived.join(", ") || "none",
    affected: affectedSummary.text || "none",
    affectedCount: affectedSummary.count,
    affectedPreview: affectedSummary.preview,
    affectedKinds: affectedSummary.kinds
  };
}
