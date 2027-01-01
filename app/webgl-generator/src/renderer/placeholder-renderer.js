import {isActiveLake} from "../geometry/lake-feature.js";
import {GLACIER_BIOME, TERRAIN_CLASSES, TERRAIN_ID} from "./terrain-classes.js";
import {gridCellForLabel} from "../geometry/grid-point.js";
import {buildObjectPickingIndex, CITY_PICK_RADIUS_CSS_PX, pickCity, pickGridCell, pickMarker, pickMilitary, pickPoliticalObject, pickRiver, pickRiverControlPoint, pickRoute, rebuildRoutesInPickingIndex, refreshNonRoutePickingIndexPreservingRoutes, refreshRiversInPickingIndex, refreshRoutesInPickingIndex, relocateCityInPickingIndex} from "./picking.js";
import {goodDisplayName, tradeFlowPriceSignal, tradeFlowPriceSignalLabel} from "../generator/economy-display-properties.js";
import {manualLabelPlacement} from "./manual-label-path.js";
import {routeCurveTolerance, routeVisualPath, ROUTE_VISUAL_MAX_OFFSET} from "../geometry/route-visual-path.js";
import {sampleRiverCenterline} from "../geometry/river-centerline.js";
import {invalidateRouteRiverPaths} from "../geometry/route-river-path.js";
import {invalidateSeaRouteWater, setSeaRouteShoreSurface} from "../geometry/sea-route-water.js";
import {bindVertexBuffer, createProgram, createProgramAsync, drawStableBlend} from "./gl-utils.js";
import {createRenderContext, worldToNdcPoint, worldToScreenPixel} from "./render-context.js";
import {colorForCell, colorForHeight, isLandCell, unassignedLandColor} from "./color-modes.js";
import {ANCIENT_COLOR_PROJECTION_GLSL, ancientDisplayColor, ancientDisplayHex, isAncientTheme} from "./ancient-colors.js";
import {buildCompactGridCellSurfaceGeometry, buildGridCellSurfacePatchFromBase, politicalSurfaceMeshForMode, pushGridCells, pushMeshSurfaceVertices, shouldDrawGridCellUnderPoliticalMesh} from "./cell-surface-layer.js";
import {buildCellVisualGridVertices, buildCellVisualMesh, emptyCellVisualMesh, refreshCellVisualMeshCells, summarizeCellVisualMesh} from "./cell-visual-layer.js";
import {buildSelectionMeshBundle, drawSelectionMeshBatches, emptySelectionDrawRanges, selectionHighlightMode, surfaceAreaSelection, SURFACE_AREA_HIGHLIGHT_VECTORS} from "./selection-layer.js";
import {buildHeightCellSelectionMesh, buildHeightTransformPreviewMesh, emptyHeightCellSelectionStats, emptyHeightTransformPreviewStats} from "./height-transform-preview-layer.js";
import {pushZoneTextureLayer} from "./zone-layer.js";
import {
  pushScreenPolyline,
  pushVariableScreenPolyline,
  pushWorldPolylineMesh,
  pushWorldVertex
} from "./mesh-writer.js";
import {
  clamp,
  isWorldPoint,
  mix,
} from "./geometry.js";
import {
  boundaryLineModeForOptions,
  buildShoreLinePathVertices,
  buildIncrementalShoreVisualPaths,
  buildShoreSurfaceVertexLayers,
  updateShoreSurfaceVertexLayers,
  prepareShoreSurfaceBufferPatch,
  buildShoreVisualPaths,
  emptyShoreVisualPaths,
  patchHardShoreLines,
  planHeightShoreEdit,
  prewarmShorePathIndexes,
  commitShorePathIndexes,
  invalidateShoreProtection,
  pushShoreLineLayers,
  recolorShoreSurfaceVertexLayers,
  recolorShoreSurfaceVertexLayersSync,
  summarizeShoreVisualPaths
} from "./shore-layer.js";
import {stageShoreBufferPatch} from "./shore-buffer-patch.js";
import {drawLandMaskedTriangles, withSurfaceSideAlpha} from "./surface-side-depth.js";
import {
  PROVINCE_VISUAL_STYLE,
  STATE_VISUAL_STYLE,
  buildPoliticalVisualMeshCache,
  buildProvinceVisualPaths,
  buildStateVisualPaths,
  emptyPoliticalVisualMeshes,
  emptyPoliticalVisualPaths,
  normalizePoliticalMeshDebugMode,
  politicalMeshDebugCache,
  pushPoliticalBoundaryStrokes,
  summarizePoliticalVisualMeshes,
  summarizePoliticalVisualPaths
} from "./political-layer.js";
import {LABEL_TARGET_KIND, OBJECT_KIND, POLITICAL_OBJECT_FIELD, isPointObjectKind, isPoliticalObjectKind} from "../runtime/object-kinds.js";
import {resolveObject} from "../runtime/object-resolver.js";
import {markDynamicCanvasTextNode, semanticLabelClassName, setDynamicCanvasTextContent} from "../runtime/canvas-text-contract.js";
import {compositeConnectorPoints, pickCompositeConnector} from "./composite-connectors.js";
import {
  cityRoleKeys,
  cityRoleScaleLabel,
  createCityScaleContext,
  deriveCityScale,
  resolveCityVisual
} from "../runtime/city-visuals.js";
import {isGeneratedLabelHidden} from "../runtime/label-edit-commands.js";
import {estimateLabelTextBox, hasVisibleLabelShadow, labelStyleTypeForTarget, resolveLabelStyle} from "../runtime/label-style-registry.js";
import {createDefaultLayerVisibility, DEFAULT_MAX_CITY_LABELS} from "../runtime/display-defaults.js";
import {hasManualLabelPriorities, resolveLabelLayout, sortLabelItemsByPriority} from "../runtime/label-layout-registry.js";
import {
  PROVINCE_COLLISION_OPACITY,
  automaticPoliticalLabelOrder,
  placeHomelandLabel,
  provinceCandidateReach,
  provinceLabelSites,
  resolvePoliticalLabelPlacement,
  restorePoliticalLabelPlacementSnapshot
} from "./political-label-layout.js";
import {placeProvinceLabels, provinceInkSampler, retainProvinceLayout} from "./province-label-layout.js";
import {resolveStateLabelPlacement} from "./state-label-territory.js";
import {homelandOutline, homelandContainsBox, homelandLabelSites} from "./state-label-footprint.js";
import {formatMilitary, normalizeUnitPreferences} from "../ui/display-units.js";
import {createPreparedDisplayIntent, gpuResidentShoreSurfaceKey} from "./prepared-display-intent.js";
import {MILITARY_ICON_LABELS, regimentIconVariant} from "../generator/regiment-symbols.js";
import {
  markerIconSvg as renderMarkerIconSvg,
  militaryIconDataUrl,
  resolveMarkerIconVisual
} from "./canvas-icon-registry.js";
import {markerPresentationRecords} from "../domains/markers/presentation.js";
import {
  CITY_ICON_BASE_CSS_SIZE,
  CITY_ICON_VERTEX_SHADER_SOURCE,
  CITY_ICON_FRAGMENT_SHADER_SOURCE,
  CITY_ICON_SCALE_FADE_WIDTH,
  CITY_ICON_VISIBILITY_TRANSITION_MS,
  cityIconCssSize,
  cityIconMaxSizeFactor,
  cityIconSpacingLimits,
  cityIconScaleVisibility,
  createCityIconWebglLayer
} from "./city-icon-layer.js";
import {resizeCanvasToDisplaySize, visibleLocateArea} from "./canvas-display-size.js";
import {createStateBorderHazeCompositor} from "./state-border-haze-compositor.js";
import {createCellMetricLayer} from "./cell-metric-layer.js";
import {
  createSurfaceBaseBufferSet,
  createSurfaceBaseBufferSetAsync,
  createSurfaceBaseBufferSetFromCompactGeometryAsync,
  createSurfaceResourceOwner,
  deleteSurfaceBaseBufferSet,
  fingerprintSurfaceCellRanges,
  flattenSurfaceBaseBufferSet,
  isSurfaceBaseBufferSetForVertices,
  rebindSurfaceBaseBufferSetOwner,
  replaceSurfaceBaseBufferSet,
  summarizeSurfaceBaseBufferSet,
  updateSurfaceWaterSides,
  uploadSurfaceBaseBufferSetRanges
} from "./surface-base-buffer-set.js";
import {
  createRenderResourceBinding,
  normalizeRenderSourceBinding,
  normalizeRenderResourceBinding,
  renderResourceBindingFromOwner,
  sameRenderResourceBinding
} from "./render-resource-binding.js";
import {
  adoptObjectPickingResourceBinding,
  adoptOverlayLabelResourceBinding,
  objectPickingResourceBindingMismatch,
  overlayLabelResourceBindingMismatch
} from "./retained-render-resource-binding.js";
import {
  RENDER_CACHE_RESOURCE_FAMILIES,
  adoptRenderCacheResourceBinding,
  assertRenderCacheResourceBindings,
  invalidateRenderCacheResourceBindings
} from "./render-cache-resource-binding.js";
import {
  buildCellVisualSurfaceCorrection,
  buildCellVisualSurfaceCorrectionFromMap,
  updateEditedCellVisualEdges,
  shouldDrawCellVisualCorrection,
  createCellVisualCorrectionBufferSet,
  createCellVisualCorrectionBufferSetAsync,
  deleteCellVisualCorrectionBufferSet,
  flattenCellVisualCorrectionBufferSet,
  rebindCellVisualCorrectionBufferSetOwner,
  replaceCellVisualCorrectionBufferSet,
  summarizeCellVisualCorrectionBufferSet
} from "./cell-visual-surface-correction.js";
import {resolveMilitaryLabelPalette} from "./military-label-palette.js";
import {
  applyCellAttributePatch,
  createCellAttributeStore,
  deleteCellAttributeStore,
  encodeHeight,
  ensureCellAttributePaletteEntry,
  prepareCellAttributePatch,
  refreshCellAttributePalette,
  restoreCellAttributeStore as restoreGpuCellAttributeStore,
  summarizeCellAttributeStore
} from "./cell-attribute-store.js";
import {MILITARY_CITY_LABEL_AVOID_SCALE, militaryLabelBox, resolveMilitaryLabelPlacement} from "./military-label-layout.js";
import {cityLabelAnchorOffset} from "./city-label-icon-layout.js";
import {isLabelTargetHighlighted, matchesLabelTarget, shouldShowDefaultSelectionMarker} from "./selection-marker-policy.js";
import {showListHoverOutline} from "./list-hover-outline.js";
import {DEFAULT_VISUAL_THEME_ID, resolveVisualTheme} from "./themes.js";
import {DEFAULT_STATE_BORDER_BLEND, normalizeStateBorderBlendStyle} from "./state-border-blend-style.js";
import {drawRouteMeshBatches, emptyRouteDrawRanges, resolveRouteStyle, SELECTED_ROUTE_COLOR, WATER_ROUTE_COLOR} from "./route-style.js";
import {emptyOceanCurrentLayerStats, pushOceanCurrentLayer} from "./ocean-current-layer.js";
import {pushMilitaryFrontLayer} from "./military-front-layer.js";
import {snapshotViewportCamera, viewportBufferTransform} from "./viewport-buffer-transform.js";
import {installViewportInputController} from "./viewport-input-controller.js";
import {wildernessLabelAnchor} from "../runtime/zone-wilderness.js";
import {
  buildGridCellDiagnosticHighlight,
  buildGridCellDiagnostics,
  gridCellBounds,
  gridCellCenter
} from "./grid-cell-diagnostics-layer.js";
import {
  ROUTE_SELECTION_HALO_CSS_PX,
  createLineWidthProjection,
  projectWorldLineWidth,
  riverWorldWidth,
  withProjectedLineAlpha
} from "./line-width-projection.js";
import {createRiverBankBudget, prepareRiverBankGeometry, riverGridSpacing} from "./river-banks.js";
import {lakeOutletBank, riverShorePoints} from "../geometry/river-shores.js";
import {riverDeltaBranches} from "../geometry/river-deltas.js";

const MARKER_ICON_MIN_SCALE = 2.15;
const MARKER_ICON_RELAXED_SCALE = 4.4;
const MARKER_ICON_BASE_WIDTH = 28;
const MARKER_ICON_BASE_HEIGHT = 32;
const CITY_ICON_MIN_SCALE = 1.05;
const CITY_ICON_RELAXED_SCALE = 3.8;
const CITY_ICON_BASE_WIDTH = CITY_ICON_BASE_CSS_SIZE.width;
const CITY_ICON_BASE_HEIGHT = CITY_ICON_BASE_CSS_SIZE.height;
const MILITARY_ICON_MIN_SCALE = 0.76;
const MILITARY_ICON_RELAXED_SCALE = 2.6;
const MILITARY_ICON_BASE_WIDTH = 58;
const MILITARY_ICON_BASE_HEIGHT = 24;
const POPULATION_UNIT_PEOPLE = 1000;
const MAX_OVERLAY_COLLISION_BOXES = 900;
const ROUTE_BUILD_SLICE_MS = 5;
const RIVER_BUILD_SLICE_MS = 5;
const GPU_COMPLETION_TIMEOUT_MS = 120_000;
const DEBUG_CONTEXT_RESTORE_TIMEOUT_MS = 120_000;
const MAX_ROUTE_RENDER_POINTS_TOTAL = 90000;
const MAX_ROUTE_RENDER_VERTICES = 900000;
const MAX_ROUTE_DASH_PIECES = 20000;
const MAX_TRADE_FLOW_LINES = 180;
const MAX_TRADE_FLOW_VERTICES = 18000;
const OVERLAY_LABEL_PREWARM_RATIO = 0.5;
const OVERLAY_LABEL_PREWARM_MIN_CSS_PX = 192;
const OVERLAY_LABEL_PREWARM_MAX_CSS_PX = 720;
const PROVINCE_LABEL_PREWARM_MAX_CSS_PX = 384;
const OVERLAY_ICON_PREWARM_RATIO = 0.5;
const OVERLAY_ICON_PREWARM_MIN_CSS_PX = 192;
const OVERLAY_ICON_PREWARM_MAX_CSS_PX = 720;
const CITY_ICON_PREWARM_RATIO = 0.5;
const CITY_ICON_PREWARM_MIN_CSS_PX = 256;
const CITY_ICON_PREWARM_MAX_CSS_PX = 720;
const VIEWPORT_LINE_OVERSCAN_RATIO = 0.5;
const VIEWPORT_LINE_OVERSCAN_MIN_CSS_PX = 256;
const VIEWPORT_LINE_OVERSCAN_MAX_CSS_PX = 720;
const RETIRED_MAP_LAYERS = new Set(["tradeFlows"]);
const GPU_RESIDENT_COLOR_MODES = Object.freeze({
  height: 1, biomes: 2, population: 3, states: 4, provinces: 5, temperature: 6,
  precipitation: 7, cultures: 8, religions: 9, regions: 10, governments: 11, diplomacy: 12, terrain: 13
});
const HEIGHT_COLOR_TABLE_SIZE = 101;

function normalizeRequestedLayerVisibility(layerVisibility, entries) {
  const requested = new Map();
  for (const entry of entries || []) {
    const [layer, visible] = Array.isArray(entry) ? entry : [entry?.layer, entry?.visible];
    if (!(layer in (layerVisibility || {}))) continue;
    const nextVisible = RETIRED_MAP_LAYERS.has(layer) ? false : Boolean(visible);
    requested.set(layer, nextVisible);
    if (layer === "coastline") requested.set("lakeShore", nextVisible);
  }
  return requested;
}

function mergeDeferredLayerVisibility(previous, next) {
  const merged = new Map(previous || []);
  for (const [layer, visible] of next || []) merged.set(layer, visible);
  return [...merged];
}

function hasShallowPresentationChange(current, patch) {
  return Object.entries(patch || {}).some(([key, value]) => presentationValueChanged(current, key, value));
}

function presentationValueChanged(current, key, value) {
  if (key !== "stateBorderBlend") return current?.[key] !== value;
  return !sameStateBorderBlendStyle(current?.stateBorderBlend, value);
}

function sameStringSet(left, right) {
  if (left.size !== right?.size) return false;
  for (const value of left) if (!right.has(value)) return false;
  return true;
}

function createDeferredWorkerRenderEffects() {
  return {
    surface: false,
    surfacePatchScope: "none",
    lines: false,
    points: false,
    labels: false,
    units: false,
    political: false,
    routes: false,
    tradeFlows: false,
    gridDiagnostics: false
  };
}

function requestDeferredSurfaceEffect(effects, patchScope) {
  effects.surface = true;
  if (effects.surfacePatchScope === "unavailable" || patchScope === "unavailable") {
    effects.surfacePatchScope = "unavailable";
    return;
  }
  if (patchScope === "all" || effects.surfacePatchScope === "all") effects.surfacePatchScope = "all";
  else if (patchScope === "water") effects.surfacePatchScope = "water";
}

function cloneDeferredWorkerRenderMutation(mutation) {
  return {
    key: String(mutation.key),
    value: structuredClone(mutation.value),
    sequence: Number(mutation.sequence) || 0
  };
}

function evaluateDeferredWorkerRenderSnapshot(renderer, entries) {
  const presentation = {
    colorMode: renderer.colorMode,
    visualTheme: renderer.visualTheme,
    viewOptions: {...renderer.viewOptions},
    labelOptions: {...renderer.labelOptions},
    unitPreferences: normalizeUnitPreferences(renderer.unitPreferences),
    layerVisibility: {...renderer.layerVisibility, tradeFlows: false},
    oceanCurrentHighlights: new Set((renderer.oceanCurrentHighlights || []).values()),
    politicalMeshDebugMode: normalizePoliticalMeshDebugMode(renderer.politicalMeshDebugMode)
  };
  const effects = createDeferredWorkerRenderEffects();
  for (const mutation of entries) {
    const value = mutation.value;
    if (mutation.key === "color-mode") {
      if (presentation.colorMode === value) continue;
      presentation.colorMode = value;
      requestDeferredSurfaceEffect(effects, "all");
    } else if (mutation.key === "diplomacy-subject") {
      const nextId = normalizePositiveId(value);
      if (presentation.viewOptions.diplomacySubjectId === nextId) continue;
      presentation.viewOptions = {...presentation.viewOptions, diplomacySubjectId: nextId};
      if (presentation.colorMode === "diplomacy") requestDeferredSurfaceEffect(effects, "all");
    } else if (mutation.key === "view-options") {
      const nextOptions = normalizeRendererViewOptionPatch(value);
      if (!hasShallowPresentationChange(presentation.viewOptions, nextOptions)) continue;
      if (Object.prototype.hasOwnProperty.call(nextOptions, "smoothCellBorders")) effects.lines = true;
      presentation.viewOptions = {...presentation.viewOptions, ...nextOptions};
      const changedKeys = Object.keys(nextOptions).filter(key => presentationValueChanged(renderer.viewOptions, key, nextOptions[key]));
      const surfaceKeys = changedKeys.filter(key => !["mapEdgeFade", "stateBorderBlend"].includes(key));
      if (surfaceKeys.length) {
        const patchScope = surfaceKeys.includes("smoothCellBorders")
          ? "unavailable"
          : surfaceKeys.every(key => key === "showOceanHeight") ? "water" : "all";
        requestDeferredSurfaceEffect(effects, patchScope);
      }
    } else if (mutation.key === "visual-theme") {
      const theme = resolveVisualTheme(value?.themeId);
      if (!value?.force && presentation.visualTheme?.id === theme.id) continue;
      presentation.visualTheme = theme;
      presentation.viewOptions = {...presentation.viewOptions, visualTheme: theme};
      requestDeferredSurfaceEffect(effects, "all");
      effects.lines = true;
      effects.labels = true;
      effects.routes = true;
    } else if (mutation.key === "label-options") {
      const maxCityLabels = normalizeMaxCityLabels(value?.maxCityLabels, presentation.labelOptions.maxCityLabels);
      if (maxCityLabels === presentation.labelOptions.maxCityLabels) continue;
      presentation.labelOptions = {...presentation.labelOptions, maxCityLabels};
      effects.labels = true;
    } else if (mutation.key === "unit-preferences") {
      const next = normalizeUnitPreferences(value);
      if (JSON.stringify(next) === JSON.stringify(presentation.unitPreferences)) continue;
      presentation.unitPreferences = next;
      effects.units = true;
    } else if (mutation.key === "ocean-current-highlights") {
      const next = new Set((value?.ids || []).map(String));
      if (sameStringSet(next, presentation.oceanCurrentHighlights)) continue;
      presentation.oceanCurrentHighlights = next;
      effects.lines = true;
    } else if (mutation.key === "political-debug") {
      const nextMode = normalizePoliticalMeshDebugMode(value);
      if (presentation.politicalMeshDebugMode === nextMode) continue;
      presentation.politicalMeshDebugMode = nextMode;
      effects.political = true;
    } else if (mutation.key === "layer-visibility") {
      for (const [layer, visible] of normalizeRequestedLayerVisibility(presentation.layerVisibility, value)) {
        if (presentation.layerVisibility[layer] === visible) continue;
        presentation.layerVisibility[layer] = visible;
        if (layer === "gridCells" && visible) effects.gridDiagnostics = true;
        if (layer === "tradeFlows") effects.tradeFlows = true;
        if (layer === "cities" || layer === "population" || layer === "markers" || layer === "resources" || layer === "military") effects.points = true;
        if (layer === "coastline" || layer === "lakeShore" || layer === "stateBorders" || layer === "provinceBorders"
          || layer === "warFronts" || layer === "zones" || layer === "zoneEvents" || layer === "zoneNatural"
          || layer === "zoneWilderness" || layer === "oceanCurrents") effects.lines = true;
      }
    }
  }
  return {presentation, effects};
}
const MAP_EDGE_FADE_RATIO = 0.055;
const MAP_EDGE_FADE_MIN_WORLD = 28;
const MAP_EDGE_FADE_MAX_WORLD = 96;
const MAP_EDGE_FADE_ALPHA = 0.9;
const MAX_INCREMENTAL_SURFACE_GAP_FLOATS = 4096;
const GRID_CELL_ID_LABEL_BUDGET = 240;
const RENDERER_EVENT_HISTORY_LIMIT = 512;

const MARKER_ICON_PALETTES = Object.freeze({
  natural: {fill: "#7aa35f", stroke: "#203717", symbol: "#f6ffe8"},
  water: {fill: "#3a91d8", stroke: "#12365c", symbol: "#eff9ff"},
  resource: {fill: "#33a96b", stroke: "#123b25", symbol: "#f4ffe9"},
  infrastructure: {fill: "#d18b35", stroke: "#4c2f12", symbol: "#fff5dc"},
  trade: {fill: "#d7a52d", stroke: "#4a3410", symbol: "#fff8d8"},
  hazard: {fill: "#c84b3e", stroke: "#4b1817", symbol: "#fff0e8"},
  culture: {fill: "#8264c5", stroke: "#2d204d", symbol: "#fbf2ff"},
  settlement: {fill: "#cf6f4b", stroke: "#4b271b", symbol: "#fff1e8"},
  mystery: {fill: "#715cc7", stroke: "#271f51", symbol: "#f7f1ff"}
});

const WEBGL_DIRECT_BUFFER_KEYS = Object.freeze([
  "landCorrectionIdentityBuffer", "landCoverIdentityBuffer", "waterCorrectionIdentityBuffer", "waterCoverIdentityBuffer",
  "editedCellEdgesBuffer", "surfacePatchBuffer", "landCorrectionBuffer", "waterCorrectionBuffer", "landCoverBuffer", "waterCoverBuffer",
  "routeBuffer", "tradeFlowBuffer", "riverBuffer", "selectionBuffer", "heightTransformPreviewBuffer",
  "heightCellSelectionBuffer", "oceanCurrentBuffer", "lineBuffer", "shoreLineBuffer", "pointBuffer",
  "politicalMeshDebugBuffer", "gridCellDiagnosticsBuffer", "gridCellDiagnosticFillBuffer", "gridCellDiagnosticLineBuffer"
]);

const WEBGL_INITIALIZED_RESOURCE_KEYS = Object.freeze([
  "program", "surfaceProgram", "cityIconLayer", "cellMetricLayer", "stateBorderHazeCompositor", "locations", "surfaceLocations", "surfaceBaseBufferSet",
  "vertexBuffer", "cellVisualCorrectionBufferSet", ...WEBGL_DIRECT_BUFFER_KEYS
]);

function initializeWebGlProgram(renderer, program) {
  renderer.program = program;
}

function initializeWebGlSurfaceProgram(renderer, program) {
  renderer.surfaceProgram = program;
}

function initializeWebGlCityIcons(renderer, program) {
  const gl = renderer.gl;
  if (program) renderer.cityIconLayer = createCityIconWebglLayer(gl, {program});
  else renderer.cityIconLayer = createCityIconWebglLayer(gl);
}

function initializeWebGlCellMetrics(renderer) {
  const gl = renderer.gl;
  renderer.cellMetricLayer = createCellMetricLayer(gl);
}

function initializeWebGlBorderHaze(renderer) {
  const gl = renderer.gl;
  renderer.stateBorderHazeCompositor = createStateBorderHazeCompositor(gl, renderer.canvas);
}

function initializeWebGlBindingsAndBuffers(renderer) {
  const gl = renderer.gl;
  renderer.multisampled = gl.getParameter?.(gl.SAMPLES) > 1;
  renderer.locations = {
    position: gl.getAttribLocation(renderer.program, "a_position"), color: gl.getAttribLocation(renderer.program, "a_color"),
    scale: gl.getUniformLocation(renderer.program, "u_scale"), offset: gl.getUniformLocation(renderer.program, "u_offset"),
    pointMode: gl.getUniformLocation(renderer.program, "u_pointMode"), surfaceSideMode: gl.getUniformLocation(renderer.program, "u_surfaceSideMode"),
    ancientPalette: gl.getUniformLocation(renderer.program, "u_ancientPalette")
  };
  renderer.surfaceLocations = {
    position: gl.getAttribLocation(renderer.surfaceProgram, "a_position"), identity: gl.getAttribLocation(renderer.surfaceProgram, "a_packedCellIdAndSide"),
    color: gl.getAttribLocation(renderer.surfaceProgram, "a_color"), scale: gl.getUniformLocation(renderer.surfaceProgram, "u_scale"),
    offset: gl.getUniformLocation(renderer.surfaceProgram, "u_offset"), pointMode: gl.getUniformLocation(renderer.surfaceProgram, "u_pointMode"),
    iceOverlay: gl.getUniformLocation(renderer.surfaceProgram, "u_iceOverlay"),
    areaSelected: gl.getUniformLocation(renderer.surfaceProgram, "u_areaSelected"),
    areaColor: gl.getUniformLocation(renderer.surfaceProgram, "u_areaColor"),
    areaHighlightCount: gl.getUniformLocation(renderer.surfaceProgram, "u_areaHighlightCount"),
    areaChannels: gl.getUniformLocation(renderer.surfaceProgram, "u_areaChannels"),
    areaHighlights: gl.getUniformLocation(renderer.surfaceProgram, "u_areaHighlights[0]"),
    areaMultiColor: gl.getUniformLocation(renderer.surfaceProgram, "u_areaMultiColor"),
    surfaceSideMode: gl.getUniformLocation(renderer.surfaceProgram, "u_surfaceSideMode"), cellColorMode: gl.getUniformLocation(renderer.surfaceProgram, "u_cellColorMode"),
    cellCount: gl.getUniformLocation(renderer.surfaceProgram, "u_cellCount"), cellTextureSize: gl.getUniformLocation(renderer.surfaceProgram, "u_cellTextureSize"),
    terrainTexture: gl.getUniformLocation(renderer.surfaceProgram, "u_terrainTexture"), numericTexture: gl.getUniformLocation(renderer.surfaceProgram, "u_numericTexture"),
    identityTexture: gl.getUniformLocation(renderer.surfaceProgram, "u_identityTexture"), paletteTexture: gl.getUniformLocation(renderer.surfaceProgram, "u_paletteTexture"),
    paletteWidth: gl.getUniformLocation(renderer.surfaceProgram, "u_paletteWidth"), heightColors: gl.getUniformLocation(renderer.surfaceProgram, "u_heightColors[0]"),
    maxPopulation: gl.getUniformLocation(renderer.surfaceProgram, "u_maxPopulation"),
    unassignedLandColor: gl.getUniformLocation(renderer.surfaceProgram, "u_unassignedLandColor"),
    ancientPalette: gl.getUniformLocation(renderer.surfaceProgram, "u_ancientPalette")
  };
  renderer.surfaceBaseBufferSet = createSurfaceBaseBufferSet(gl, new Float32Array(), {usage: gl.STATIC_DRAW});
  renderer.vertexBuffer = flattenSurfaceBaseBufferSet(renderer.surfaceBaseBufferSet)[0];
  renderer.cellVisualCorrectionBufferSet = createCellVisualCorrectionBufferSet(gl, new Float32Array(), gl.STATIC_DRAW);
  for (const key of WEBGL_DIRECT_BUFFER_KEYS) renderer[key] = gl.createBuffer();
}

function webGlResourceStages() {
  return [
    {install: initializeWebGlProgram, vertex: vertexShaderSource, fragment: fragmentShaderSource},
    {install: initializeWebGlSurfaceProgram, vertex: surfaceVertexShaderSource, fragment: fragmentShaderSource},
    {install: initializeWebGlCityIcons, vertex: CITY_ICON_VERTEX_SHADER_SOURCE, fragment: CITY_ICON_FRAGMENT_SHADER_SOURCE},
    {install: initializeWebGlCellMetrics},
    {install: initializeWebGlBorderHaze},
    {install: initializeWebGlBindingsAndBuffers}
  ];
}

function initializeWebGlResources(renderer) {
  for (const {install, vertex, fragment} of webGlResourceStages()) {
    const program = vertex && install !== initializeWebGlCityIcons ? createProgram(renderer.gl, vertex, fragment) : null;
    install(renderer, program);
  }
}

function assertStartupWebGlContext(renderer, generation) {
  if (renderer.webGlContextLossGeneration === generation && !renderer.webGlContextLost && !renderer.gl.isContextLost?.()) return;
  const error = new Error("启动期间 WebGL 上下文发生重建");
  error.code = "render-startup-context-retry";
  throw error;
}

async function initializeWebGlResourcesForStartup(renderer, generation) {
  // 只在启动时分步等待编译。恢复上下文仍按同一事务同步安装。
  const checkpoint = () => assertStartupWebGlContext(renderer, generation);
  for (const {install, vertex, fragment} of webGlResourceStages()) {
    await new Promise(resolve => setTimeout(resolve, 0));
    checkpoint();
    const program = vertex ? await createProgramAsync(renderer.gl, vertex, fragment, checkpoint) : null;
    install(renderer, program);
    checkpoint();
  }
}

function waitForStartupWebGlContextRestored(renderer) {
  if (!renderer.webGlContextLost && !renderer.gl.isContextLost?.()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const onRestored = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      renderer.canvas.removeEventListener("webglcontextrestored", onRestored);
      const error = new Error("启动期间 WebGL 上下文未能恢复");
      error.code = "render-startup-context-timeout";
      reject(error);
    }, DEBUG_CONTEXT_RESTORE_TIMEOUT_MS);
    renderer.canvas.addEventListener("webglcontextrestored", onRestored, {once: true});
  });
}

function captureInitializedWebGlResources(renderer) {
  const snapshot = {cellAttributeStore: renderer.cellAttributeStore || null};
  for (const key of WEBGL_INITIALIZED_RESOURCE_KEYS) snapshot[key] = renderer[key] || null;
  return snapshot;
}

function assignInitializedWebGlResources(renderer, source) {
  for (const key of WEBGL_INITIALIZED_RESOURCE_KEYS) renderer[key] = source[key] || null;
}

function cleanupInitializedWebGlResources(gl, resources) {
  if (!resources) return;
  const run = task => {
    try { task(); } catch {}
  };
  run(() => deleteCellAttributeStore(gl, resources.cellAttributeStore));
  run(() => deleteSurfaceBaseBufferSet(gl, resources.surfaceBaseBufferSet));
  run(() => deleteCellVisualCorrectionBufferSet(gl, resources.cellVisualCorrectionBufferSet));
  const seen = new Set();
  for (const key of WEBGL_DIRECT_BUFFER_KEYS) {
    const buffer = resources[key];
    if (!buffer || seen.has(buffer)) continue;
    seen.add(buffer);
    run(() => gl.deleteBuffer(buffer));
  }
  run(() => resources.cityIconLayer?.destroy?.());
  run(() => resources.cellMetricLayer?.destroy?.());
  run(() => resources.stateBorderHazeCompositor?.destroy?.());
  run(() => resources.program && gl.deleteProgram(resources.program));
  run(() => resources.surfaceProgram && gl.deleteProgram(resources.surfaceProgram));
}

function invalidateInitializedWebGlResources(renderer) {
  for (const key of WEBGL_INITIALIZED_RESOURCE_KEYS) renderer[key] = null;
  renderer.cellAttributeStore = null;
  renderer.surfaceResourceOwner = null;
  renderer.surfaceResourceBinding = null;
  renderer.activeRenderResourceBinding = null;
  renderer.objectPickingResourceOwner = null;
  renderer.objectPickingResourceBinding = null;
  renderer.labelLayoutResourceOwner = null;
  renderer.labelLayoutResourceBinding = null;
  renderer.overlayResourceOwner = null;
  renderer.overlayResourceBinding = null;
  invalidateRenderCacheResourceBindings(renderer);
  renderer.retainedResourcePublishSuspended = 0;
  renderer.retainedResourcePublishPendingDraw = false;
  renderer.retainedResourceState = "invalid";
  renderer.lastRetainedResourceOwnerError = "webgl-context-restore-invalid";
  renderer.surfaceVerticesOwner = null;
  renderer.surfaceCellRangesOwner = null;
  renderer.cellVisualCorrectionGeometryOwner = null;
  renderer.cellAttributeStoreOwner = null;
  renderer.lastSurfaceResourceOwnerError = "webgl-context-restore-invalid";
}

export class PlaceholderMapRenderer {
  constructor(canvas, onViewChange = () => {}, onHover = () => {}, onSelect = () => {}, {deferWebGlResources = false} = {}) {
    this.canvas = canvas;
    this.stage = canvas.closest?.(".map-stage") || canvas.parentElement || null;
    this.overlay = canvas.parentElement?.querySelector("#map-overlay") || null;
    this.measurementSvg = this.stage?.querySelector?.("#measurement-svg") || null;
    this.onViewChange = onViewChange;
    this.onHover = onHover;
    this.onSelect = onSelect;
    this.canvasSize = resizeCanvasToDisplaySize(canvas, this.overlay, this.stage).size;
    this.gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: true,
      depth: true,
      powerPreference: "high-performance",
      stencil: false
    });
    if (!this.gl) throw new Error("当前浏览器不支持 WebGL2");

    if (!deferWebGlResources) initializeWebGlResources(this);
    this.cityMovePreviewCanvas = null;
    this.cityMovePreviewGl = null;
    this.cityMovePreviewLayer = null;
    this.cityMovePreviewFallbackElement = canvas.ownerDocument.createElement("div");
    this.cityMovePreviewFallbackElement.dataset.layer = "city-move-preview";
    Object.assign(this.cityMovePreviewFallbackElement.style, {
      position: "absolute",
      left: "0",
      top: "0",
      width: "18px",
      height: "18px",
      display: "none",
      pointerEvents: "none",
      transform: "translate3d(-9999px, -9999px, 0) translate(-50%, -50%)",
      border: "3px solid #fff",
      borderRadius: "50%",
      outline: "2px solid #3d291d",
      background: "rgba(205, 105, 72, 0.82)",
      boxSizing: "border-box",
      contain: "strict",
      willChange: "transform",
      zIndex: "2"
    });
    (this.overlay || canvas.nextSibling)
      ? canvas.parentElement?.insertBefore(this.cityMovePreviewFallbackElement, this.overlay || canvas.nextSibling)
      : canvas.parentElement?.append(this.cityMovePreviewFallbackElement);
    this.cellVisualCorrectionGeometry = new Float32Array();
    this.editedCellEdges = null;
    this.editedHardShore = null;
    this.surfaceResourceOwner = null;
    this.surfaceResourceBinding = null;
    this.activeRenderResourceBinding = null;
    this.objectPickingResourceOwner = null;
    this.objectPickingResourceBinding = null;
    this.labelLayoutResourceOwner = null;
    this.labelLayoutResourceBinding = null;
    this.overlayResourceOwner = null;
    this.overlayResourceBinding = null;
    this.renderCacheResourceOwners = Object.freeze({});
    this.renderCacheResourceBindings = Object.freeze({});
    this.retainedResourcePublishSuspended = 0;
    this.retainedResourcePublishPendingDraw = false;
    this.retainedResourceState = "empty";
    this.lastRetainedResourceOwnerError = null;
    this.renderGeneration = 0;
    this.nextRenderGeneration = 0;
    this.renderPreparationSequence = 0;
    this.latestIssuedRenderBinding = null;
    this.activePreparedRenderInstallTransaction = null;
    this.surfaceVerticesOwner = null;
    this.surfaceCellRangesOwner = null;
    this.cellVisualCorrectionGeometryOwner = null;
    this.cellAttributeStoreOwner = null;
    this.lastSurfaceResourceOwnerError = null;
    this.gpuResidentSmoothShoreSurfaceKey = "";
    this.gpuResidentShoreSurfaceCacheOwnerKey = "";
    this.gpuResidentShoreSurfaceCache = new Map();
    this.cellAttributeStore = null;
    this.surfaceHeightColorTable = null;
    this.surfaceHeightColorTableKey = "";
    this.vertexCount = 0;
    this.surfaceVertices = new Float32Array();
    this.surfaceSourceFloatLength = 0;
    this.surfaceCompactGeometry = new Float32Array();
    this.lineVertices = new Float32Array();
    this.shoreLineVertices = new Float32Array();
    this.oceanCurrentVertices = new Float32Array();
    this.gpuResidentSmoothShoreLineVertices = new Float32Array();
    this.gpuResidentHardShoreLineVertices = new Float32Array();
    this.surfacePatchVertices = new Float32Array();
    this.surfacePatchCellRanges = new Map();
    this.surfacePatchCells = new Set();
    this.surfacePatchVertexCount = 0;
    this.landCorrectionVertices = new Float32Array();
    this.waterCorrectionVertices = new Float32Array();
    this.landCoverVertices = new Float32Array();
    this.waterCoverVertices = new Float32Array();
    this.landCorrectionVertexCount = 0;
    this.waterCorrectionVertexCount = 0;
    this.landCoverVertexCount = 0;
    this.waterCoverVertexCount = 0;
    this.surfaceCellRanges = new Map();
    this.shoreSurfaceCellRanges = {
      landCorrections: new Map(),
      waterCorrections: new Map(),
      landCovers: new Map(),
      waterCovers: new Map()
    };
    this.routeVertexCount = 0;
    this.routeDrawRanges = emptyRouteDrawRanges();
    this.tradeFlowVertexCount = 0;
    this.tradeFlowPickItems = [];
    this.riverVertexCount = 0;
    this.selectionVertexCount = 0;
    this.selectionDrawRanges = emptySelectionDrawRanges();
    this.heightTransformPreviewVertexCount = 0;
    this.heightTransformPreviewBuildMs = 0;
    this.heightTransformPreviewStats = emptyHeightTransformPreviewStats();
    this.heightCellSelectionVertexCount = 0;
    this.heightCellSelectionBuildMs = 0;
    this.heightCellSelectionStats = emptyHeightCellSelectionStats();
    this.oceanCurrentVertexCount = 0;
    this.lineVertexCount = 0;
    this.mapEdgeFadeVertexCount = 0;
    this.shoreLineVertexCount = 0;
    this.shoreLinePathVertices = new Map();
    this.shoreLinePathObjectVertices = new WeakMap();
    this.pointVertexCount = 0;
    this.pointBufferVertexCount = 0;
    this.pointDrawRanges = [];
    this.politicalMeshDebugMode = "none";
    this.politicalMeshDebugVertexCount = 0;
    this.gridCellDiagnosticsVertexCount = 0;
    this.gridCellDiagnosticFillVertexCount = 0;
    this.gridCellDiagnosticLineVertexCount = 0;
    this.gridCellDiagnosticsGeneration = 0;
    this.gridCellDiagnostics = emptyGridCellDiagnosticsStats();
    this.gridCellDiagnosticHighlight = null;
    this.gridCellDiagnosticFrame = 0;
    this.gridCellIdLayer = null;
    this.labelCount = 0;
    this.visibleLabelCount = 0;
    this.cityLabelCount = 0;
    this.visibleCityLabelCount = 0;
    this.stateLabelCount = 0;
    this.visibleStateLabelCount = 0;
    this.provinceLabelCount = 0;
    this.visibleProvinceLabelCount = 0;
    this.labelItems = [];
    this.cityIconItems = [];
    this.cityIconItemsById = new Map();
    this.cityIconCount = 0;
    this.visibleCityIconCount = 0;
    this.cityIconScaleThreshold = CITY_ICON_MIN_SCALE;
    this.cityIconAnimationFrame = 0;
    this.cityIconAnimationUntil = 0;
    this.markerIconItems = [];
    this.markerIconCount = 0;
    this.visibleMarkerIconCount = 0;
    this.markerIconScaleThreshold = MARKER_ICON_MIN_SCALE;
    this.militaryIconItems = [];
    this.militaryIconCount = 0;
    this.visibleMilitaryIconCount = 0;
    this.selection = null;
    this.objectHighlights = [];
    this.riverWaypointPreview = null;
    this.riverWaypointPreviewRevision = 0;
    this.cityMovePreview = null;
    this.selectionMarker = null;
    this.objectPickingIndex = null;
    this.lastObjectCandidateCount = 0;
    this.cityPickCycle = {key: "", index: -1};
    this.routeBuildMs = 0;
    this.routeRenderStats = normalizeRouteRenderStats(emptyRouteRenderStats());
    this.tradeFlowBuildMs = 0;
    this.tradeFlowRenderStats = emptyTradeFlowRenderStats();
    this.riverBuildMs = 0;
    this.selectionBuildMs = 0;
    this.routeWidthMode = "world-space projected";
    this.riverWidthMode = "world-space flux projected";
    this.riverWidthStats = emptyRiverWidthStats();
    this.cellVisualMesh = emptyCellVisualMesh();
    this.shoreVisualPaths = emptyShoreVisualPaths();
    this.stateVisualPaths = emptyPoliticalVisualPaths();
    this.provinceVisualPaths = emptyPoliticalVisualPaths();
    this.politicalVisualMeshes = emptyPoliticalVisualMeshes();
    this.oceanCurrentHighlights = new Set();
    this.oceanCurrentLayerStats = emptyOceanCurrentLayerStats();
    this.locateStatus = "none";
    this.locateFlash = null;
    this.locateFlashFrame = 0;
    this.colorMode = "height";
    this.visualTheme = resolveVisualTheme(DEFAULT_VISUAL_THEME_ID);
    this.viewOptions = {
      showOceanHeight: false,
      smoothCellBorders: true,
      mapEdgeFade: false,
      stateBorderBlend: {...DEFAULT_STATE_BORDER_BLEND},
      diplomacySubjectId: null,
      visualTheme: this.visualTheme
    };
    this.labelOptions = {maxCityLabels: DEFAULT_MAX_CITY_LABELS};
    this.unitPreferences = normalizeUnitPreferences();
    this.layerVisibility = createDefaultLayerVisibility();
    this.camera = {scale: 1, offsetX: 0, offsetY: 0};
    this.routeBufferCamera = snapshotViewportCamera(this.camera);
    this.riverBufferCamera = snapshotViewportCamera(this.camera);
    this.dynamicBuffersDirty = {
      routes: true,
      tradeFlows: false,
      rivers: true,
      selection: true
    };
    this.workerRenderInstallSuspended = 0;
    this.workerRenderInstallPendingDraw = false;
    this.workerRenderInstallViewportChanged = false;
    this.workerRenderInstallApplyingDeferred = false;
    this.workerRenderMutationCaptureDepth = 0;
    this.workerRenderInstallDeferredMutations = new Map();
    this.workerRenderInstallMutationSequence = 0;
    this.workerRenderInstallEnsureGridDiagnostics = false;
    this.lastDraw = {sequence: 0, drawMs: 0};
    this.lastLoad = emptyRendererLoadStats();
    this.lastOverlayUpdate = emptyOverlayUpdateStats();
    this.performanceEvents = createRendererPerformanceEvents();
    this.overlayInteractionSuspended = false;
    this.viewportInteractionKind = null;
    this.viewportPointerInteractionKind = null;
    this.overlayCommittedCamera = snapshotViewportCamera(this.camera);
    this.overlayPreviewTransform = {scale: 1, translateX: 0, translateY: 0};
    this.viewportPreviewFrame = 0;
    this.viewportPreviewRequests = 0;
    this.viewportPreviewCoalesced = 0;
    this.viewportCommitTimer = 0;
    this.viewportCommitVersion = 0;
    this.viewportCommitEvent = null;
    this.routeRefreshTimer = 0;
    this.routeRefreshVersion = 0;
    this.routeRefreshActiveVersion = 0;
    this.viewportInputController = installViewportInputController({
      canvas: this.canvas,
      camera: this.camera,
      onChange: interaction => {
        this.requestViewportPreview(interaction);
      },
      onHover: event => {
        this.onHover(this.pickClientPoint(event.clientX, event.clientY));
      },
      onSelect: event => {
        this.onSelect(this.pickClientPoint(event.clientX, event.clientY, {cycleCities: true}));
      },
      onInteractionStart: interaction => {
        this.beginViewportPointerInteraction(interaction);
      },
      onInteractionEnd: interaction => {
        this.endViewportPointerInteraction(interaction);
      },
      getViewportSize: () => ({width: this.canvasSize.cssWidth, height: this.canvasSize.cssHeight})
    });
    this.webGlContextLost = false;
    this.webGlContextLossGeneration = 0;
    this.startupWebGlResourcesPending = deferWebGlResources;
    this.webGlContextResourceState = deferWebGlResources ? "initializing" : "ready";
    this.webGlContextRestorePromise = null;
    this.debugContextLossPromise = null;
    this.lastWebGlContextRestoreError = null;
    this.webGlContextLifecycleInstalled = false;
    this.installWebGlContextLifecycleHandlers();
    if (!deferWebGlResources) this.installDisplayResizeObserver();
  }

  async initializeWebGlResourcesForStartup() {
    this.startupWebGlResourcesPending = true;
    try {
      for (;;) {
        const generation = this.webGlContextLossGeneration;
        try {
          await initializeWebGlResourcesForStartup(this, generation);
          this.webGlContextResourceState = "ready";
          this.retainedResourceState = "empty";
          this.lastRetainedResourceOwnerError = null;
          this.lastSurfaceResourceOwnerError = null;
          this.installDisplayResizeObserver();
          return;
        } catch (error) {
          const contextChanged = error?.code === "render-startup-context-retry"
            || this.webGlContextLossGeneration !== generation || this.webGlContextLost || this.gl.isContextLost?.();
          cleanupInitializedWebGlResources(this.gl, captureInitializedWebGlResources(this));
          invalidateInitializedWebGlResources(this);
          if (!contextChanged) throw error;
          await waitForStartupWebGlContextRestored(this);
        }
      }
    } finally {
      this.startupWebGlResourcesPending = false;
    }
  }

  installWebGlContextLifecycleHandlers() {
    if (this.webGlContextLifecycleInstalled) return false;
    if (!this.canvas || typeof this.canvas.addEventListener !== "function") {
      const error = new Error("renderer canvas 不支持 context 生命周期监听");
      error.code = "render-context-loss-unsupported";
      throw error;
    }
    this.canvas.addEventListener("webglcontextlost", event => this.handleWebGlContextLost(event));
    this.canvas.addEventListener("webglcontextrestored", () => this.handleWebGlContextRestored());
    this.webGlContextLifecycleInstalled = true;
    return true;
  }

  getNavigationInputState() {
    return this.viewportInputController?.snapshot?.() || {
      pointerCount: 0,
      interactionActive: false,
      spacePanActive: false,
      wheelIntent: null
    };
  }

  handleWebGlContextLost(event) {
    event?.preventDefault?.();
    this.webGlContextLossGeneration += 1;
    this.webGlContextLost = true;
    this.webGlContextResourceState = "lost";
  }

  handleWebGlContextRestored() {
    if (this.startupWebGlResourcesPending) {
      this.webGlContextLost = false;
      this.webGlContextResourceState = "initializing";
      return Promise.resolve();
    }
    if (this.webGlContextRestorePromise) return this.webGlContextRestorePromise;
    const operation = this.restoreWebGlContextUntilCurrent().catch(error => {
      this.lastWebGlContextRestoreError = error;
    }).finally(() => {
      if (this.webGlContextRestorePromise === operation) this.webGlContextRestorePromise = null;
    });
    this.webGlContextRestorePromise = operation;
    return operation;
  }

  beginPerformanceEvent(key, details = {}, startedAt = performance.now()) {
    return beginRendererPerformanceEvent(this.performanceEvents[key], details, startedAt);
  }

  queuePerformanceEvent(key, details = {}, queuedAt = performance.now()) {
    return queueRendererPerformanceEvent(this.performanceEvents[key], details, queuedAt);
  }

  startQueuedPerformanceEvent(token, startedAt = performance.now()) {
    return startQueuedRendererPerformanceEvent(token, startedAt);
  }

  completePerformanceEvent(token, details = {}, completedAt = performance.now()) {
    return completeRendererPerformanceEvent(token, details, completedAt);
  }

  cancelPerformanceEvent(token, reason, details = {}, canceledAt = performance.now()) {
    return cancelRendererPerformanceEvent(token, reason, details, canceledAt);
  }

  failPerformanceEvent(token, error, details = {}, failedAt = performance.now()) {
    return failRendererPerformanceEvent(token, error, details, failedAt);
  }

  recordBufferUpload(action, task, details = {}) {
    const startedAt = performance.now();
    const event = this.beginPerformanceEvent("bufferUpload", {action, timingBoundary: "cpu-webgl-call", ...details}, startedAt);
    try {
      const result = task();
      const completed = this.completePerformanceEvent(event, {}, performance.now());
      return {result, ms: completed.ms};
    } catch (error) {
      this.failPerformanceEvent(event, error, {}, performance.now());
      throw error;
    }
  }

  getPerformanceEvents({includeRecent = false} = {}) {
    return snapshotRendererPerformanceEvents(this.performanceEvents, {includeRecent});
  }

  installDisplayResizeObserver() {
    const view = this.canvas.ownerDocument?.defaultView;
    if (!view) return;
    this.resizeFrame = 0;
    this.handleDisplayResize = () => {
      if (this.resizeFrame) return;
      this.resizeFrame = view.requestAnimationFrame(() => {
        this.resizeFrame = 0;
        this.resizeToDisplaySize();
      });
    };
    const ResizeObserverCtor = view.ResizeObserver;
    if (ResizeObserverCtor && this.stage) {
      this.resizeObserver = new ResizeObserverCtor(this.handleDisplayResize);
      this.resizeObserver.observe(this.stage);
    }
    view.addEventListener("resize", this.handleDisplayResize, {passive: true});
  }

  issueRenderResourceBinding(binding, {replaceResources = false} = {}) {
    const source = normalizeRenderSourceBinding(binding, "renderer.renderRequest");
    const active = this.activeRenderResourceBinding
      || (this.surfaceResourceOwner ? renderResourceBindingFromOwner(this.surfaceResourceOwner) : null);
    const currentGeneration = Math.max(
      Number(this.renderGeneration) || 0,
      Number(active?.renderGeneration) || 0
    );
    const identityChanged = Boolean(active && active.mapIdentity !== source.mapIdentity);
    const shouldAdvance = replaceResources || !active || identityChanged;
    const renderGeneration = shouldAdvance
      ? Math.max(currentGeneration, Number(this.nextRenderGeneration) || 0) + 1
      : Math.max(currentGeneration, Number(this.nextRenderGeneration) || 0);
    this.nextRenderGeneration = Math.max(Number(this.nextRenderGeneration) || 0, renderGeneration);
    this.renderPreparationSequence = Math.max(0, Number(this.renderPreparationSequence) || 0) + 1;
    const issued = createRenderResourceBinding(source, {
      renderGeneration,
      renderPreparationId: `render:${source.mapIdentity}:${source.sourceRevision}:${source.topologyRevision}:${renderGeneration}:${this.renderPreparationSequence}`
    });
    this.latestIssuedRenderBinding = issued;
    return issued;
  }

  async restoreWebGlContextUntilCurrent(options = {}) {
    let retryBinding = options.binding || null;
    while (true) {
      try {
        return await this.restoreWebGlContext({...options, binding: retryBinding});
      } catch (error) {
        if (error?.code !== "render-context-restore-obsolete") throw error;
        await Promise.resolve();
        retryBinding = this.latestIssuedRenderBinding || retryBinding;
      }
    }
  }

  simulateContextLoss({restoreDelayMs = 50} = {}) {
    if (!Number.isSafeInteger(restoreDelayMs) || restoreDelayMs < 0 || restoreDelayMs > 5000) {
      const error = new TypeError("restoreDelayMs 必须是 0～5000 的安全整数");
      error.code = "invalid_argument";
      throw error;
    }
    if (this.debugContextLossPromise || this.webGlContextRestorePromise || this.webGlContextLost || this.webGlContextResourceState !== "ready") {
      const error = new Error("WebGL context loss 模拟正在进行或 renderer 未就绪");
      error.code = "render-context-loss-busy";
      throw error;
    }
    const operation = this.runContextLossSimulation({restoreDelayMs});
    this.debugContextLossPromise = operation;
    return operation.finally(() => {
      if (this.debugContextLossPromise === operation) this.debugContextLossPromise = null;
    });
  }

  async runContextLossSimulation({restoreDelayMs}) {
    if (!this.map) {
      const error = new Error("当前没有可恢复的地图");
      error.code = "render-context-loss-unsupported";
      throw error;
    }
    const extension = this.gl?.getExtension?.("WEBGL_lose_context");
    if (!extension || typeof extension.loseContext !== "function" || typeof extension.restoreContext !== "function") {
      const error = new Error("当前 WebGL2 实现不支持 WEBGL_lose_context");
      error.code = "render-context-loss-unsupported";
      throw error;
    }
    const map = this.map;
    const beforeBinding = assertContextLossSimulationOwners(this);
    const beforeDraw = Number(this.lastDraw?.sequence) || 0;
    const generation = this.webGlContextLossGeneration;
    try {
      await waitForSubmittedDraws(this);
    } catch (cause) {
      throw contextLossReceiptError("准备模拟丢失期间无法完成绘制", cause);
    }
    if (this.map !== map || generation !== this.webGlContextLossGeneration || this.webGlContextLost
      || beforeDraw !== (Number(this.lastDraw?.sequence) || 0)
      || !sameRenderResourceBinding(assertContextLossSimulationOwners(this), beforeBinding)) {
      throw contextLossReceiptError("准备模拟丢失期间地图或画面已更新");
    }
    const lostEvent = createRendererCanvasEventWaiter(this, "webglcontextlost", DEBUG_CONTEXT_RESTORE_TIMEOUT_MS);
    try {
      extension.loseContext();
    } catch (cause) {
      lostEvent.cancel();
      throw contextLossReceiptError("WEBGL_lose_context.loseContext 调用失败", cause);
    }
    await lostEvent.promise;
    if (!this.webGlContextLost && this.gl?.isContextLost?.() !== true) {
      throw contextLossReceiptError("WebGL context loss 事件未进入 lost 状态");
    }
    await waitForRendererDelay(this, restoreDelayMs);
    const restoredEvent = createRendererCanvasEventWaiter(this, "webglcontextrestored", DEBUG_CONTEXT_RESTORE_TIMEOUT_MS);
    try {
      extension.restoreContext();
    } catch (cause) {
      restoredEvent.cancel();
      throw contextLossReceiptError("WEBGL_lose_context.restoreContext 调用失败", cause);
    }
    await restoredEvent.promise;
    const restorePromise = this.webGlContextRestorePromise;
    if (!restorePromise) throw contextLossReceiptError("WebGL context restore 事件没有建立恢复 owner");
    await restorePromise;
    if (this.map !== map) throw contextLossReceiptError("WebGL context restore 期间地图引用发生变化");
    const afterBinding = assertContextLossSimulationOwners(this);
    const drawDelta = (Number(this.lastDraw?.sequence) || 0) - beforeDraw;
    if (afterBinding.mapIdentity !== beforeBinding.mapIdentity
      || afterBinding.sourceRevision !== beforeBinding.sourceRevision
      || afterBinding.topologyRevision !== beforeBinding.topologyRevision
      || afterBinding.renderGeneration !== beforeBinding.renderGeneration + 1
      || drawDelta !== 1
      || this.webGlContextLost
      || this.gl?.isContextLost?.() === true
      || this.webGlContextResourceState !== "ready"
      || this.retainedResourceState !== "ready") {
      throw contextLossReceiptError("WebGL context restore receipt 与资源终态不一致");
    }
    return Object.freeze({
      restored: true,
      beforeBinding: contextLossReceiptBinding(beforeBinding),
      afterBinding: contextLossReceiptBinding(afterBinding),
      drawDelta,
      resourceState: this.webGlContextResourceState,
      retainedState: this.retainedResourceState
    });
  }

  async restoreWebGlContext({yieldToMain = null, binding = null} = {}) {
    const map = this.map;
    const staged = {gl: this.gl, canvas: this.canvas};
    let stagedCommitted = false;
    let restoreBinding = null;
    this.webGlContextLost = true;
    this.webGlContextResourceState = "restoring";
    const isRestoreCurrent = () => this.map === map
      && (!restoreBinding || sameRenderResourceBinding(this.latestIssuedRenderBinding, restoreBinding));
    const assertRestoreCurrent = () => {
      if (isRestoreCurrent()) return true;
      const error = new Error("WebGL context restore 已被更新的地图或资源代际取代");
      error.code = "render-context-restore-obsolete";
      throw error;
    };
    try {
      initializeWebGlResources(staged);
      if (map) {
        restoreBinding = this.issueRenderResourceBinding(binding || this.latestIssuedRenderBinding || this.surfaceResourceOwner || {
          mapIdentity: map?.metadata?.mapIdentity || map?.metadata?.id || map?.metadata?.seed || "local-map",
          mapRevision: 0,
          topologyRevision: 0
        }, {replaceResources: true});
        assertRestoreCurrent();
        const surfaceOwner = createRendererSurfaceResourceOwner(this, map, {
          base: this.surfaceVertices,
          sourceFloatLength: rendererSurfaceFloatLength(this),
          cellVisualCorrection: this.cellVisualCorrectionGeometry,
          surfaceCellRanges: this.surfaceCellRanges
        }, restoreBinding);
        const view = this.canvas.ownerDocument?.defaultView || globalThis;
        const yieldRestore = typeof yieldToMain === "function"
          ? yieldToMain
          : () => new Promise(resolve => view.requestAnimationFrame(() => resolve()));
        const yieldToBrowser = async () => {
          await yieldRestore();
          assertRestoreCurrent();
        };
        const upload = async (buffer, values, usage) => {
          assertRestoreCurrent();
          this.gl.bindBuffer(this.gl.ARRAY_BUFFER, buffer);
          this.gl.bufferData(this.gl.ARRAY_BUFFER, values, usage);
          await yieldToBrowser();
        };
        const surfaceUploadOptions = {
          usage: this.gl.STATIC_DRAW,
          surfaceCellRanges: this.surfaceCellRanges,
          owner: surfaceOwner,
          yieldToMain: yieldToBrowser,
          assertCurrent: assertRestoreCurrent
        };
        installSurfaceBaseBufferSet(staged, this.surfaceVertices.length
          ? await createSurfaceBaseBufferSetAsync(this.gl, this.surfaceVertices, surfaceUploadOptions)
          : await createSurfaceBaseBufferSetFromCompactGeometryAsync(this.gl, this.surfaceCompactGeometry, {
            ...surfaceUploadOptions,
            sourceFloatLength: rendererSurfaceFloatLength(this)
          }));
        installCellVisualCorrectionBufferSet(staged, await createCellVisualCorrectionBufferSetAsync(this.gl, this.cellVisualCorrectionGeometry, {
          usage: this.gl.STATIC_DRAW,
          owner: surfaceOwner,
          yieldToMain: yieldToBrowser,
          assertCurrent: assertRestoreCurrent
        }));
        assertRestoreCurrent();
        staged.cellAttributeStore = createCellAttributeStore(this.gl, map, this.viewOptions);
        await upload(staged.surfacePatchBuffer, this.surfacePatchVertices, this.gl.DYNAMIC_DRAW);
        if (this.editedCellEdges?.base === this.cellVisualCorrectionGeometry) {
          await upload(staged.editedCellEdgesBuffer, this.editedCellEdges.geometry, this.gl.DYNAMIC_DRAW);
        }
        for (const [buffer, values] of [[staged.landCorrectionBuffer, this.landCorrectionVertices], [staged.waterCorrectionBuffer, this.waterCorrectionVertices], [staged.landCoverBuffer, this.landCoverVertices], [staged.waterCoverBuffer, this.waterCoverVertices], [staged.oceanCurrentBuffer, this.oceanCurrentVertices], [staged.lineBuffer, this.lineVertices], [staged.shoreLineBuffer, this.shoreLineVertices]]) await upload(buffer, values, this.gl.STATIC_DRAW);
        const pointLayer = buildPointLayer(map);
        staged.pointDrawRanges = pointLayer.drawRanges;
        staged.pointBufferVertexCount = pointLayer.vertices.length / 6;
        staged.pointVertexCount = countVisiblePointVertices(staged.pointDrawRanges, this.layerVisibility);
        await upload(staged.pointBuffer, pointLayer.vertices, this.gl.STATIC_DRAW);
        staged.cityIconLayer.setInstances(this.cityIconItems);

        const debugVertices = politicalMeshDebugCache(this.politicalVisualMeshes, this.politicalMeshDebugMode)?.vertices || new Float32Array();
        staged.politicalMeshDebugVertexCount = debugVertices.length / 6;
        await upload(staged.politicalMeshDebugBuffer, debugVertices, this.gl.STATIC_DRAW);

        const camera = snapshotCamera(this.camera);
        const selection = this.selection ? {...this.selection} : null;
        const objectHighlights = this.objectHighlights.map(item => ({...item}));
        const routeStartedAt = performance.now();
        const routeLayer = await buildRouteMeshVerticesAsync(map, camera, this.canvas, selection, objectHighlights, {
          yieldToBrowser,
          sliceMs: ROUTE_BUILD_SLICE_MS,
          shouldContinue: isRestoreCurrent
        }, this.visualTheme);
        assertRestoreCurrent();
        if (routeLayer.stats.aborted) assertRestoreCurrent();
        staged.routeVertexCount = routeLayer.vertices.length / 6;
        staged.routeDrawRanges = routeLayer.drawRanges;
        staged.routeRenderStats = routeLayer.stats;
        staged.routeBufferCamera = snapshotViewportCamera(camera);
        staged.routeBuildMs = roundMs(performance.now() - routeStartedAt);
        await upload(staged.routeBuffer, routeLayer.vertices, this.gl.DYNAMIC_DRAW);

        const riverStartedAt = performance.now();
        const riverLayer = buildRiverMeshVertices(map, camera, this.canvas);
        staged.riverVertexCount = riverLayer.vertices.length / 6;
        staged.riverWidthStats = riverLayer.stats;
        staged.riverBufferCamera = snapshotViewportCamera(camera);
        staged.riverBuildMs = roundMs(performance.now() - riverStartedAt);
        await upload(staged.riverBuffer, riverLayer.vertices, this.gl.DYNAMIC_DRAW);

        staged.tradeFlowVertexCount = 0;
        staged.tradeFlowPickItems = [];
        staged.tradeFlowRenderStats = emptyTradeFlowRenderStats();
        staged.tradeFlowBuildMs = 0;
        await upload(staged.tradeFlowBuffer, new Float32Array(), this.gl.DYNAMIC_DRAW);

        const selectionStartedAt = performance.now();
        const selectionLayer = buildSelectionMeshBundle(map, camera, this.canvas, this.selection, this.locateFlash, this.objectHighlights, this.riverWaypointPreview, usesCellIdentitySurface(this));
        staged.selectionVertexCount = selectionLayer.vertices.length / 6;
        staged.selectionDrawRanges = selectionLayer.drawRanges;
        staged.selectionBuildMs = roundMs(performance.now() - selectionStartedAt);
        await upload(staged.selectionBuffer, selectionLayer.vertices, this.gl.DYNAMIC_DRAW);
        assertRestoreCurrent();

        const previous = captureInitializedWebGlResources(this);
        assignInitializedWebGlResources(this, staged);
        this.cellAttributeStore = staged.cellAttributeStore;
        this.pointDrawRanges = staged.pointDrawRanges;
        this.pointBufferVertexCount = staged.pointBufferVertexCount;
        this.pointVertexCount = staged.pointVertexCount;
        this.politicalMeshDebugVertexCount = staged.politicalMeshDebugVertexCount;
        this.routeVertexCount = staged.routeVertexCount;
        this.routeDrawRanges = staged.routeDrawRanges;
        this.routeRenderStats = staged.routeRenderStats;
        this.routeBufferCamera = staged.routeBufferCamera;
        this.routeBuildMs = staged.routeBuildMs;
        this.riverVertexCount = staged.riverVertexCount;
        this.riverWidthStats = staged.riverWidthStats;
        this.riverBufferCamera = staged.riverBufferCamera;
        this.riverBuildMs = staged.riverBuildMs;
        this.tradeFlowVertexCount = staged.tradeFlowVertexCount;
        this.tradeFlowPickItems = staged.tradeFlowPickItems;
        this.tradeFlowRenderStats = staged.tradeFlowRenderStats;
        this.tradeFlowBuildMs = staged.tradeFlowBuildMs;
        this.selectionVertexCount = staged.selectionVertexCount;
        this.selectionDrawRanges = staged.selectionDrawRanges;
        this.selectionBuildMs = staged.selectionBuildMs;
        stagedCommitted = true;
        adoptRendererSurfaceResourceOwner(this, surfaceOwner);
        const restoredBinding = renderResourceBindingFromOwner(surfaceOwner);
        adoptRendererRetainedResourceBindings(this, restoredBinding);
        for (const family of RENDER_CACHE_RESOURCE_FAMILIES) adoptRenderCacheResourceBinding(this, family, restoredBinding);
        this.dynamicBuffersDirty.routes = false;
        this.dynamicBuffersDirty.rivers = false;
        this.dynamicBuffersDirty.tradeFlows = false;
        this.dynamicBuffersDirty.selection = false;
        this.webGlContextLost = false;
        this.webGlContextResourceState = "ready";
        this.draw({updateDynamicBuffers: false});
        this.onViewChange();
        cleanupInitializedWebGlResources(this.gl, previous);
      } else {
        assertRestoreCurrent();
        const previous = captureInitializedWebGlResources(this);
        assignInitializedWebGlResources(this, staged);
        stagedCommitted = true;
        cleanupInitializedWebGlResources(this.gl, previous);
      }
      this.webGlContextLost = false;
      this.webGlContextResourceState = "ready";
      this.lastWebGlContextRestoreError = null;
      return true;
    } catch (error) {
      if (error?.code === "render-context-restore-obsolete") {
        if (!stagedCommitted) cleanupInitializedWebGlResources(this.gl, staged);
        this.webGlContextLost = true;
        this.webGlContextResourceState = "lost";
        this.lastWebGlContextRestoreError = null;
        throw error;
      }
      cleanupInitializedWebGlResources(this.gl, stagedCommitted ? this : staged);
      invalidateInitializedWebGlResources(this);
      this.webGlContextLost = true;
      this.webGlContextResourceState = "invalid";
      this.lastWebGlContextRestoreError = error;
      throw error;
    }
  }

  resizeToDisplaySize({draw = true} = {}) {
    const result = resizeCanvasToDisplaySize(this.canvas, this.overlay, this.stage);
    this.canvasSize = result.size;
    this.resizeCityMovePreviewCanvas();
    if (!result.changed) return false;
    if (this.workerRenderInstallSuspended > 0) this.workerRenderInstallViewportChanged = true;
    this.viewportCommitVersion++;
    this.markViewportBuffersDirty();
    if (draw) {
      // 画布尺寸变动时路河顶点仍可按世界坐标投影。先对齐标签，沿用缩放结束时的分帧重建。
      if (this.map && !this.workerRenderInstallSuspended && (this.selection || this.objectHighlights?.length)) this.updateSelectionBuffer();
      this.draw({updateDynamicBuffers: false, checkGlError: false});
      this.onViewChange();
      if (this.map && !this.viewportPointerInteractionKind) this.scheduleViewportCommit({delayMs: 80});
    }
    return true;
  }

  resizeCityMovePreviewCanvas() {
    if (!this.cityMovePreviewCanvas) return false;
    const width = Math.max(1, this.canvas.width);
    const height = Math.max(1, this.canvas.height);
    if (this.cityMovePreviewCanvas.width === width && this.cityMovePreviewCanvas.height === height) return false;
    this.cityMovePreviewCanvas.width = width;
    this.cityMovePreviewCanvas.height = height;
    return true;
  }

  loadMap(map, binding = null) {
    const profile = createRendererLoadProfile();
    this.cancelCityIconAnimation();
    this.cancelScheduledRouteBufferRefresh();
    this.map = map;
    this.resetPoliticalBrushWorker();
    profile.stage("cell-attribute-store", "建立 cell attribute store", () => installRendererCellAttributeStore(this, createCellAttributeStore(this.gl, map, this.viewOptions)));
    this.invalidateGridCellDiagnostics();
    this.objectHighlights = [];
    this.oceanCurrentHighlights = new Set();
    applyMapStageBackground(this.stage, map, this.visualTheme);
    this.objectPickingIndex = profile.stage("object-picking-index", "构建对象索引", () => buildObjectPickingIndex(map));
    profile.stage("cell-visual-mesh", "构建视觉 cell mesh", () => this.rebuildCellVisualMesh());
    profile.stage("shore-cache", "构建水陆线缓存", () => this.rebuildShoreVisualCache());
    profile.stage("state-boundaries", "构建国家边界缓存", () => this.rebuildStateVisualCache());
    profile.stage("province-boundaries", "构建省份边界缓存", () => this.rebuildProvinceVisualCache());
    profile.stage("political-meshes", "构建政治视觉 mesh", () => this.rebuildPoliticalVisualMeshesIfNeeded());
    const surfaceBundle = profile.stage("surface-vertices", "构建 surface 顶点", () => buildPlaceholderSurfaceBundle(map, this.colorMode, this.viewOptions, this.shoreVisualPaths, this.stateVisualPaths, this.provinceVisualPaths, this.politicalVisualMeshes, this.cellVisualMesh));
    const vertices = surfaceBundle.base;
    const surfaceOwner = createRendererSurfaceResourceOwner(this, map, surfaceBundle, binding);
    const lineLayer = profile.stage("line-vertices", "构建线层顶点", () => buildLineVertices(map, this.layerVisibility, this.colorMode, this.shoreVisualPaths, this.stateVisualPaths, this.provinceVisualPaths, this.cellVisualMesh, this.viewOptions));
    const lineVertices = lineLayer.vertices;
    const shoreLineVertices = lineLayer.shoreVertices;
    this.lineVertices = lineVertices;
    this.politicalLineRange = lineLayer.politicalLineRange;
    this.shoreLineVertices = shoreLineVertices;
    this.gpuResidentSmoothShoreLineVertices = lineLayer.gpuResidentSmoothShoreVertices;
    this.gpuResidentHardShoreLineVertices = lineLayer.gpuResidentHardShoreVertices;
    this.shoreLinePathVertices = lineLayer.shoreLinePathVertices;
    this.shoreLinePathObjectVertices = lineLayer.shoreLinePathObjectVertices;
    const oceanCurrentVertices = lineLayer.oceanCurrentVertices;
    this.oceanCurrentVertices = oceanCurrentVertices;
    this.oceanCurrentLayerStats = lineLayer.oceanCurrents;
    const pointLayer = profile.stage("point-vertices", "构建点图层顶点", () => buildPointLayer(map));
    const pointVertices = pointLayer.vertices;
    this.surfaceVertices = vertices;
    this.surfaceCompactGeometry = new Float32Array();
    this.cellVisualCorrectionGeometry = surfaceBundle.cellVisualCorrection;
    this.editedCellEdges = null;
    this.editedHardShore = null;
    this.gpuResidentSmoothShoreSurfaceKey = surfaceBundle.smoothShoreSurfaceKey;
    this.surfacePatchVertices = new Float32Array();
    this.surfacePatchCellRanges = new Map();
    this.surfacePatchCells = new Set();
    this.surfacePatchVertexCount = 0;
    this.landCorrectionVertices = surfaceBundle.landCorrections;
    this.waterCorrectionVertices = surfaceBundle.waterCorrections;
    this.landCoverVertices = surfaceBundle.landCovers;
    this.waterCoverVertices = surfaceBundle.waterCovers;
    this.surfaceCellRanges = surfaceBundle.surfaceCellRanges;
    this.shoreSurfaceCellRanges = surfaceBundle.shoreSurfaceCellRanges;
    this.shorePathEnds = surfaceBundle.shorePathEnds;
    this.vertexCount = vertices.length / 6;
    this.landCorrectionVertexCount = surfaceBundle.shoreSurfaceEnabled ? surfaceBundle.landCorrections.length / 6 : 0;
    this.waterCorrectionVertexCount = surfaceBundle.shoreSurfaceEnabled ? surfaceBundle.waterCorrections.length / 6 : 0;
    this.landCoverVertexCount = surfaceBundle.shoreSurfaceEnabled ? surfaceBundle.landCovers.length / 6 : 0;
    this.waterCoverVertexCount = surfaceBundle.shoreSurfaceEnabled ? surfaceBundle.waterCovers.length / 6 : 0;
    this.routeVertexCount = 0;
    this.routeDrawRanges = emptyRouteDrawRanges();
    this.riverVertexCount = 0;
    this.selectionVertexCount = 0;
    this.selectionDrawRanges = emptySelectionDrawRanges();
    this.tradeFlowVertexCount = 0;
    this.tradeFlowPickItems = [];
    this.tradeFlowBuildMs = 0;
    this.tradeFlowRenderStats = emptyTradeFlowRenderStats();
    this.heightTransformPreviewVertexCount = 0;
    this.heightTransformPreviewBuildMs = 0;
    this.heightTransformPreviewStats = emptyHeightTransformPreviewStats();
    this.heightCellSelectionVertexCount = 0;
    this.heightCellSelectionBuildMs = 0;
    this.heightCellSelectionStats = emptyHeightCellSelectionStats();
    this.oceanCurrentVertexCount = oceanCurrentVertices.length / 6;
    this.lineVertexCount = lineVertices.length / 6;
    this.mapEdgeFadeVertexCount = lineLayer.mapEdgeFadeVertexCount;
    this.shoreLineVertexCount = shoreLineVertices.length / 6;
    this.pointDrawRanges = pointLayer.drawRanges;
    this.pointBufferVertexCount = pointVertices.length / 6;
    this.pointVertexCount = countVisiblePointVertices(this.pointDrawRanges, this.layerVisibility);
    profile.stage("gpu-upload", "上传静态 GPU buffer", () => {
      this.recordBufferUpload("load-map-static", () => {
        installSurfaceBaseBufferSet(this, createSurfaceBaseBufferSet(this.gl, vertices, {
          usage: this.gl.STATIC_DRAW,
          surfaceCellRanges: this.surfaceCellRanges,
          owner: surfaceOwner
        }));
        installCellVisualCorrectionBufferSet(this, createCellVisualCorrectionBufferSet(this.gl, surfaceBundle.cellVisualCorrection, {usage: this.gl.STATIC_DRAW, owner: surfaceOwner}));
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.surfacePatchBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(), this.gl.DYNAMIC_DRAW);
        uploadShoreSurfaceBuffers(this.gl, this, surfaceBundle);
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.routeBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(), this.gl.DYNAMIC_DRAW);
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.tradeFlowBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(), this.gl.DYNAMIC_DRAW);
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.riverBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(), this.gl.DYNAMIC_DRAW);
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.selectionBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(), this.gl.DYNAMIC_DRAW);
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.heightTransformPreviewBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(), this.gl.DYNAMIC_DRAW);
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.heightCellSelectionBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(), this.gl.DYNAMIC_DRAW);
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.oceanCurrentBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, oceanCurrentVertices, this.gl.STATIC_DRAW);
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.lineBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, lineVertices, this.gl.STATIC_DRAW);
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.shoreLineBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, shoreLineVertices, this.gl.STATIC_DRAW);
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.pointBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, pointVertices, this.gl.STATIC_DRAW);
        this.updatePoliticalMeshDebugBuffer();
      }, {bufferGroup: "static-map"});
    });
    adoptRendererSurfaceResourceOwner(this, surfaceOwner);
    const renderCacheBinding = renderResourceBindingFromOwner(surfaceOwner);
    adoptRenderCacheResourceBinding(this, "line", renderCacheBinding);
    adoptRenderCacheResourceBinding(this, "point", renderCacheBinding);
    adoptRenderCacheResourceBinding(this, "route", renderCacheBinding);
    adoptRenderCacheResourceBinding(this, "river", renderCacheBinding);
    adoptRenderCacheResourceBinding(this, "tradeFlow", renderCacheBinding);
    adoptRenderCacheResourceBinding(this, "selection", renderCacheBinding);
    profile.stage("labels", "构建标签", () => this.buildLabels(map));
    adoptRendererRetainedResourceBindings(this, renderCacheBinding);
    this.markAllDynamicBuffersDirty();
    profile.stage("fit-draw", "适配视图并绘制", () => this.fitToView({quick: true}));
    profile.stage("route-screen-mesh", "构建道路屏幕 mesh", () => {
      if (this.layerVisibility.routes) this.updateRouteBuffer();
      else this.clearRouteBuffer();
    });
    profile.stage("river-screen-mesh", "构建河流屏幕 mesh", () => {
      if (this.layerVisibility.rivers) this.updateRiverBuffer();
    });
    profile.stage("overlay-draw", "刷新标签和图标", () => this.draw({updateDynamicBuffers: false, updateOverlay: true}));
    this.lastLoad = profile.finish();
  }

  async loadMapAsync(map, {onStage = () => {}, onStageEnd = () => {}, yieldToBrowser = () => Promise.resolve(), binding = null} = {}) {
    this.cancelCityIconAnimation();
    this.cancelScheduledRouteBufferRefresh();
    const profile = createRendererLoadProfile();
    const stage = async (id, label, task) => {
      const startedAt = performance.now();
      onStage({id, label});
      await yieldToBrowser({debugDelay: true, stageId: id});
      try {
        const result = await profile.stageAsync(id, label, task);
        onStageEnd({id, label, ms: roundMs(performance.now() - startedAt)});
        await yieldToBrowser({debugDelay: true, stageId: id});
        return result;
      } catch (error) {
        onStageEnd({id, label, ms: roundMs(performance.now() - startedAt), error});
        throw error;
      }
    };

    this.map = map;
    this.resetPoliticalBrushWorker();
    await stage("cell-attribute-store", "建立 cell attribute store", () => installRendererCellAttributeStore(this, createCellAttributeStore(this.gl, map, this.viewOptions)));
    this.invalidateGridCellDiagnostics();
    this.objectHighlights = [];
    this.oceanCurrentHighlights = new Set();
    applyMapStageBackground(this.stage, map, this.visualTheme);
    this.objectPickingIndex = await stage("object-picking-index", "构建对象索引", () => buildObjectPickingIndex(map));
    await stage("cell-visual-mesh", "构建视觉 cell mesh", () => this.rebuildCellVisualMesh());
    await stage("shore-cache", "构建水陆线缓存", () => this.rebuildShoreVisualCache());
    await stage("state-boundaries", "构建国家边界缓存", () => this.rebuildStateVisualCache());
    await stage("province-boundaries", "构建省份边界缓存", () => this.rebuildProvinceVisualCache());
    await stage("political-meshes", "构建政治视觉 mesh", () => this.rebuildPoliticalVisualMeshesIfNeeded());
    const surfaceBundle = await stage("surface-vertices", "构建 surface 顶点", () => buildPlaceholderSurfaceBundle(map, this.colorMode, this.viewOptions, this.shoreVisualPaths, this.stateVisualPaths, this.provinceVisualPaths, this.politicalVisualMeshes, this.cellVisualMesh));
    const vertices = surfaceBundle.base;
    const surfaceOwner = createRendererSurfaceResourceOwner(this, map, surfaceBundle, binding);
    const lineLayer = await stage("line-vertices", "构建线层顶点", () => buildLineVertices(map, this.layerVisibility, this.colorMode, this.shoreVisualPaths, this.stateVisualPaths, this.provinceVisualPaths, this.cellVisualMesh, this.viewOptions));
    const lineVertices = lineLayer.vertices;
    const shoreLineVertices = lineLayer.shoreVertices;
    this.lineVertices = lineVertices;
    this.politicalLineRange = lineLayer.politicalLineRange;
    this.shoreLineVertices = shoreLineVertices;
    this.gpuResidentSmoothShoreLineVertices = lineLayer.gpuResidentSmoothShoreVertices;
    this.gpuResidentHardShoreLineVertices = lineLayer.gpuResidentHardShoreVertices;
    this.shoreLinePathVertices = lineLayer.shoreLinePathVertices;
    this.shoreLinePathObjectVertices = lineLayer.shoreLinePathObjectVertices;
    const oceanCurrentVertices = lineLayer.oceanCurrentVertices;
    this.oceanCurrentVertices = oceanCurrentVertices;
    this.oceanCurrentLayerStats = lineLayer.oceanCurrents;
    const pointLayer = await stage("point-vertices", "构建点图层顶点", () => buildPointLayer(map));
    const pointVertices = pointLayer.vertices;
    this.surfaceVertices = vertices;
    this.surfaceCompactGeometry = new Float32Array();
    this.cellVisualCorrectionGeometry = surfaceBundle.cellVisualCorrection;
    this.editedCellEdges = null;
    this.editedHardShore = null;
    this.gpuResidentSmoothShoreSurfaceKey = surfaceBundle.smoothShoreSurfaceKey;
    this.surfacePatchVertices = new Float32Array();
    this.surfacePatchCellRanges = new Map();
    this.surfacePatchCells = new Set();
    this.surfacePatchVertexCount = 0;
    this.landCorrectionVertices = surfaceBundle.landCorrections;
    this.waterCorrectionVertices = surfaceBundle.waterCorrections;
    this.landCoverVertices = surfaceBundle.landCovers;
    this.waterCoverVertices = surfaceBundle.waterCovers;
    this.surfaceCellRanges = surfaceBundle.surfaceCellRanges;
    this.shoreSurfaceCellRanges = surfaceBundle.shoreSurfaceCellRanges;
    this.shorePathEnds = surfaceBundle.shorePathEnds;
    this.vertexCount = vertices.length / 6;
    this.landCorrectionVertexCount = surfaceBundle.shoreSurfaceEnabled ? surfaceBundle.landCorrections.length / 6 : 0;
    this.waterCorrectionVertexCount = surfaceBundle.shoreSurfaceEnabled ? surfaceBundle.waterCorrections.length / 6 : 0;
    this.landCoverVertexCount = surfaceBundle.shoreSurfaceEnabled ? surfaceBundle.landCovers.length / 6 : 0;
    this.waterCoverVertexCount = surfaceBundle.shoreSurfaceEnabled ? surfaceBundle.waterCovers.length / 6 : 0;
    this.routeVertexCount = 0;
    this.routeDrawRanges = emptyRouteDrawRanges();
    this.riverVertexCount = 0;
    this.selectionVertexCount = 0;
    this.selectionDrawRanges = emptySelectionDrawRanges();
    this.tradeFlowVertexCount = 0;
    this.tradeFlowPickItems = [];
    this.tradeFlowBuildMs = 0;
    this.tradeFlowRenderStats = emptyTradeFlowRenderStats();
    this.heightTransformPreviewVertexCount = 0;
    this.heightTransformPreviewBuildMs = 0;
    this.heightTransformPreviewStats = emptyHeightTransformPreviewStats();
    this.heightCellSelectionVertexCount = 0;
    this.heightCellSelectionBuildMs = 0;
    this.heightCellSelectionStats = emptyHeightCellSelectionStats();
    this.oceanCurrentVertexCount = oceanCurrentVertices.length / 6;
    this.lineVertexCount = lineVertices.length / 6;
    this.mapEdgeFadeVertexCount = lineLayer.mapEdgeFadeVertexCount;
    this.shoreLineVertexCount = shoreLineVertices.length / 6;
    this.pointDrawRanges = pointLayer.drawRanges;
    this.pointBufferVertexCount = pointVertices.length / 6;
    this.pointVertexCount = countVisiblePointVertices(this.pointDrawRanges, this.layerVisibility);
    await stage("gpu-upload", "上传静态 GPU buffer", async () => {
      const surfaceBaseBufferSet = await createSurfaceBaseBufferSetAsync(this.gl, vertices, {
        usage: this.gl.STATIC_DRAW,
        surfaceCellRanges: this.surfaceCellRanges,
        owner: surfaceOwner,
        yieldToMain: () => yieldToBrowser({stageId: "gpu-upload-surface-base"})
      });
      installSurfaceBaseBufferSet(this, surfaceBaseBufferSet);
      const correctionBufferSet = await createCellVisualCorrectionBufferSetAsync(this.gl, surfaceBundle.cellVisualCorrection, {
        usage: this.gl.STATIC_DRAW,
        owner: surfaceOwner,
        yieldToMain: () => yieldToBrowser({stageId: "gpu-upload-cell-visual-correction"})
      });
      installCellVisualCorrectionBufferSet(this, correctionBufferSet);
      this.recordBufferUpload("load-map-static", () => {
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.surfacePatchBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(), this.gl.DYNAMIC_DRAW);
        uploadShoreSurfaceBuffers(this.gl, this, surfaceBundle);
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.routeBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(), this.gl.DYNAMIC_DRAW);
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.tradeFlowBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(), this.gl.DYNAMIC_DRAW);
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.riverBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(), this.gl.DYNAMIC_DRAW);
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.selectionBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(), this.gl.DYNAMIC_DRAW);
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.heightTransformPreviewBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(), this.gl.DYNAMIC_DRAW);
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.heightCellSelectionBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(), this.gl.DYNAMIC_DRAW);
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.oceanCurrentBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, oceanCurrentVertices, this.gl.STATIC_DRAW);
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.lineBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, lineVertices, this.gl.STATIC_DRAW);
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.shoreLineBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, shoreLineVertices, this.gl.STATIC_DRAW);
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.pointBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, pointVertices, this.gl.STATIC_DRAW);
        this.updatePoliticalMeshDebugBuffer();
      }, {bufferGroup: "static-map"});
    });
    adoptRendererSurfaceResourceOwner(this, surfaceOwner);
    const renderCacheBinding = renderResourceBindingFromOwner(surfaceOwner);
    adoptRenderCacheResourceBinding(this, "line", renderCacheBinding);
    adoptRenderCacheResourceBinding(this, "point", renderCacheBinding);
    adoptRenderCacheResourceBinding(this, "route", renderCacheBinding);
    adoptRenderCacheResourceBinding(this, "river", renderCacheBinding);
    adoptRenderCacheResourceBinding(this, "tradeFlow", renderCacheBinding);
    adoptRenderCacheResourceBinding(this, "selection", renderCacheBinding);
    await stage("labels", "构建标签", () => this.buildLabels(map));
    adoptRendererRetainedResourceBindings(this, renderCacheBinding);
    this.markAllDynamicBuffersDirty();
    await stage("fit-draw", "适配视图并绘制", () => this.fitToView({quick: true}));
    await stage("route-screen-mesh", "构建道路屏幕 mesh", () => {
      if (this.layerVisibility.routes) return this.updateRouteBufferAsync({yieldToBrowser});
      this.clearRouteBuffer();
      return null;
    });
    await stage("river-screen-mesh", "构建河流屏幕 mesh", () => {
      if (this.layerVisibility.rivers) this.updateRiverBuffer();
    });
    await stage("overlay-draw", "刷新标签和图标", () => this.updateLabels());
    this.lastLoad = profile.finish();
  }

  async completePreparedMapLoadAsync(map, {
    onStage = () => {},
    onStageEnd = () => {},
    yieldToBrowser = () => Promise.resolve(),
    revealPreparedOverlay = false,
    signal = null,
    isCurrent = null
  } = {}) {
    this.cancelCityIconAnimation();
    this.cancelScheduledRouteBufferRefresh();
    const profile = createRendererLoadProfile();
    const stage = async (id, label, task) => {
      const startedAt = performance.now();
      onStage({id, label});
      await yieldToBrowser({debugDelay: true, stageId: id});
      try {
        const result = await profile.stageAsync(id, label, task);
        onStageEnd({id, label, ms: roundMs(performance.now() - startedAt)});
        await yieldToBrowser({debugDelay: true, stageId: id});
        return result;
      } catch (error) {
        onStageEnd({id, label, ms: roundMs(performance.now() - startedAt), error});
        throw error;
      }
    };

    this.map = map;
    this.resetPoliticalBrushWorker();
    this.invalidateGridCellDiagnostics();
    this.objectHighlights = [];
    this.oceanCurrentHighlights = new Set();
    applyMapStageBackground(this.stage, map, this.visualTheme);
    this.selectionVertexCount = 0;
    this.selectionDrawRanges = emptySelectionDrawRanges();
    this.tradeFlowVertexCount = 0;
    this.tradeFlowPickItems = [];
    this.tradeFlowBuildMs = 0;
    this.tradeFlowRenderStats = emptyTradeFlowRenderStats();
    this.heightTransformPreviewVertexCount = 0;
    this.heightTransformPreviewBuildMs = 0;
    this.heightTransformPreviewStats = emptyHeightTransformPreviewStats();
    this.heightCellSelectionVertexCount = 0;
    this.heightCellSelectionBuildMs = 0;
    this.heightCellSelectionStats = emptyHeightCellSelectionStats();
    const renderCacheBinding = this.activeRenderResourceBinding || this.surfaceResourceOwner;
    adoptRenderCacheResourceBinding(this, "tradeFlow", renderCacheBinding);
    adoptRenderCacheResourceBinding(this, "selection", renderCacheBinding);
    this.dynamicBuffersDirty.routes = false;
    this.dynamicBuffersDirty.rivers = false;
    this.dynamicBuffersDirty.tradeFlows = false;
    this.dynamicBuffersDirty.selection = Boolean(this.selection);
    // 首屏的相机和道路已经就绪。先确定图标和文字，只绘制一次完整地图。
    await stage("overlay-draw", "刷新标签和图标", () => this.updateLabels({instantCityIcons: true}));
    await stage("fit-draw", "适配视图并绘制", async () => {
      const checkpoint = () => assertPreparedOverlayRevealCurrent(signal, isCurrent);
      checkpoint();
      const previous = this.lastDraw;
      this.draw({updateDynamicBuffers: false, updateOverlay: false, checkGlError: false});
      const frame = this.lastDraw;
      if (!frame || frame === previous) throw new Error("地图首帧未绘制");
      await this.checkDisplayFrame(frame, checkpoint);
      this.onViewChange();
    });
    if (revealPreparedOverlay) {
      await stage("overlay-reveal", "呈现标签和图标", async () => {
        const batches = [...(this.overlay?.children || [])].filter(node => node.classList?.contains("map-overlay-install-batch"));
        for (const batch of batches) {
          assertPreparedOverlayRevealCurrent(signal, isCurrent);
          batch.replaceWith(...batch.childNodes);
          void this.overlay?.offsetWidth;
          await yieldToBrowser({stageId: "overlay-reveal"});
        }
        assertPreparedOverlayRevealCurrent(signal, isCurrent);
      });
    }
    this.lastLoad = profile.finish();
  }

  fitToView({quick = false} = {}) {
    this.camera.scale = 1;
    this.camera.offsetX = 0;
    this.camera.offsetY = 0;
    if (quick) {
      this.markViewportBuffersDirty();
      this.draw({updateDynamicBuffers: false, updateOverlay: false});
      this.onViewChange();
      return;
    }
    this.drawViewportPreview();
  }

  async checkDisplayFrame(frame, assertCurrent) {
    const generation = this.webGlContextLossGeneration;
    const checkpoint = () => {
      assertCurrent?.();
      if (this.webGlContextLost || this.webGlContextResourceState !== "ready" || generation !== this.webGlContextLossGeneration || this.gl.isContextLost?.()) {
        throw new Error("地图呈现期间 WebGL 上下文已失效");
      }
    };
    checkpoint();
    await waitForSubmittedDraws(this, checkpoint);
    checkpoint();
    frame.glError = this.gl.getError();
    frame.glErrorChecked = true;
  }

  setColorMode(mode, drawOptions) {
    if (this.deferWorkerRenderMutation("color-mode", mode, {apply: value => this.setColorMode(value)})) return;
    if (this.colorMode === mode) return;
    const previous = this.colorMode;
    if (this.canPresentGpuResidentColorMode(mode)) {
      try {
        if (mode === "diplomacy") refreshCellAttributePalette(this.gl, this.cellAttributeStore, this.map, mode, this.viewOptions);
        this.colorMode = mode;
        if (this.viewOptions.smoothCellBorders !== false) this.refreshGpuResidentShoreSurface(previous);
        this.draw(drawOptions);
      } catch (error) {
        this.colorMode = previous;
        if (this.viewOptions.smoothCellBorders !== false) this.refreshGpuResidentShoreSurface();
        this.draw();
        throw error;
      }
      return;
    }
    this.colorMode = mode;
    if (!this.map) return;
    this.refreshCellSurface({draw: false});
    this.draw();
  }

  canPresentGpuResidentColorMode(mode) {
    const identity = String(this.map?.metadata?.mapIdentity || this.map?.metadata?.id || "");
    return Boolean(GPU_RESIDENT_COLOR_MODES[mode] && this.cellAttributeStore?.snapshot?.mapIdentity === identity
      && !surfaceResourceOwnerMismatch(this)
      && !this.surfacePatchCells?.size && currentCellVisualCorrectionBufferSet(this)
      && this.surfaceCellRanges?.size === this.cellAttributeStore.snapshot.cellCount
    );
  }

  canApplyGpuResidentOceanHeight() {
    return this.canPresentGpuResidentColorMode(this.colorMode);
  }

  canApplyGpuResidentVisualTheme() {
    return this.canPresentGpuResidentColorMode(this.colorMode);
  }

  canApplyGpuResidentSmoothCellBorders() {
    return this.canPresentGpuResidentColorMode(this.colorMode);
  }

  canApplyGpuResidentLayerVisibility(entries = []) {
    const requested = normalizeRequestedLayerVisibility(this.layerVisibility, entries);
    const pointLayers = new Set(["cities", "population", "markers", "resources", "military"]);
    const directLayers = new Set(["iceFields", "routes", "rivers", "labels", "stateLabels", "provinceLabels", "zoneLabels", "measurements", "scaleBar", "mapBadge", ...pointLayers]);
    for (const [layer, visible] of requested) {
      if (!directLayers.has(layer) && this.layerVisibility[layer] === visible) continue;
      if (!directLayers.has(layer)) return false;
      if (pointLayers.has(layer) && (!Array.isArray(this.pointDrawRanges) || !Number.isInteger(this.pointBufferVertexCount) || this.pointBufferVertexCount < 0)) return false;
      if (visible && layer === "routes" && this.dynamicBuffersDirty.routes) return false;
      if (visible && layer === "rivers" && this.dynamicBuffersDirty.rivers) return false;
    }
    return true;
  }

  refreshClimateAttributes() {
    if (!this.map || !this.cellAttributeStore) return false;
    installRendererCellAttributeStore(this, createCellAttributeStore(this.gl, this.map, this.viewOptions));
    this.gpuResidentShoreSurfaceCache.clear();
    if (!this.canPresentGpuResidentColorMode(this.colorMode)) return false;
    // 气候会改变陆地颜色，但不改变海岸几何。未能证明几何可复用时交给完整刷新。
    if (this.viewOptions.smoothCellBorders !== false && shouldDrawShoreVisualBands(this.colorMode)) {
      if (!this.canRecolorGpuResidentShoreSurface()) return false;
      const shore = recolorShoreSurfaceVertexLayersSync(currentShoreSurfaceBundle(this), this.map, this.colorMode, this.viewOptions);
      if (!shore) return false;
      this.installGpuResidentShoreSurface(shore, this.gpuResidentSmoothShoreSurfaceKey);
    }
    return true;
  }

  refreshCellAttributeCells(gridCells, source = this.map) {
    if (!this.map || !this.cellAttributeStore) return false;
    const patch = prepareCellAttributePatch(this.cellAttributeStore, source, gridCells);
    return applyCellAttributePatch(this.gl, patch);
  }

  refreshEditedColorPalette(mode) {
    if (!this.map || !this.cellAttributeStore) return false;
    return refreshCellAttributePalette(this.gl, this.cellAttributeStore, this.map, mode, this.viewOptions);
  }

  refreshEditedPaletteSurface(mode, affected = [], {draw = true, binding = null} = {}) {
    // 外交编辑不改变土地归属。其它视图沿用当前地表，切入外交视图时再按主体取色。
    const otherView = mode === "diplomacy" && this.colorMode !== mode;
    if (!otherView && !this.canPresentGpuResidentColorMode(this.colorMode)) return false;
    if (this.colorMode === mode && this.viewOptions.smoothCellBorders !== false && shouldDrawShoreVisualBands(mode)) {
      const field = ["states", "diplomacy", "governments"].includes(mode) ? "state" : mode === "provinces" ? "province" : null;
      const ids = new Set(affected.filter(item => item.kind === field).map(item => Number(item.id)));
      if (!field || !ids.size) return false;
      const cells = new Set();
      for (const ranges of Object.values(this.shoreSurfaceCellRanges || {})) {
        for (const cell of ranges?.keys?.() || []) {
          if (ids.has(Number(this.map.grid.cells[field]?.[cell]))) cells.add(cell);
        }
      }
      if (cells.size) refreshShoreSurfaceCellColors(this, [...cells]);
    }
    if (binding) this.rebindEditedRendererResources(binding);
    if (draw) this.draw();
    return true;
  }

  ensurePoliticalPaletteEntries({stateId, provinceId, gridCell, rebuildAll = false}) {
    if (!this.map || !this.cellAttributeStore) return false;
    if (rebuildAll) {
      for (const mode of ["states", "governments", "diplomacy", "provinces"]) {
        refreshCellAttributePalette(this.gl, this.cellAttributeStore, this.map, mode, this.viewOptions,
          replacement => installRendererCellAttributeStore(this, replacement));
      }
      return true;
    }
    for (const mode of ["states", "governments", "diplomacy"]) {
      installRendererCellAttributeStore(this, ensureCellAttributePaletteEntry(this.gl, this.cellAttributeStore, this.map, mode, stateId, gridCell, this.viewOptions));
    }
    installRendererCellAttributeStore(this, ensureCellAttributePaletteEntry(this.gl, this.cellAttributeStore, this.map, "provinces", provinceId, gridCell, this.viewOptions));
    return true;
  }

  refreshEditedCellColors(gridCells, {draw = true, binding = null, socialField = null, deferProvinceLabels = false} = {}) {
    if (!gridCells?.length || !this.cellAttributeStore) return false;
    const socialMode = socialField ? `${socialField}s` : null;
    const colorsChanged = !socialMode || this.colorMode === socialMode;
    const resident = colorsChanged && this.canPresentGpuResidentColorMode(this.colorMode);
    if (socialField) {
      // 空文化或宗教可能刚取得第一格，旧调色板中还没有它的陆地颜色。
      const seen = new Set();
      for (const cell of gridCells) {
        const id = this.map.grid.cells[socialField][cell];
        if (id < 0 || seen.has(id) || !isLandCell(cell, this.map)) continue;
        seen.add(id);
        installRendererCellAttributeStore(this, ensureCellAttributePaletteEntry(this.gl, this.cellAttributeStore, this.map, socialMode, id, cell, this.viewOptions));
      }
    } else if (!resident) return false;
    if (!this.refreshCellAttributeCells(gridCells)) return false;
    if (colorsChanged && !resident) return false;
    if (colorsChanged && shouldDrawShoreVisualBands(this.colorMode)) refreshShoreSurfaceCellColors(this, gridCells);
    if (binding) rebindEditedRendererResources(this, binding, null, this.surfaceResourceOwner);
    // 省份增删在首帧后换标签。当前命令和选中框的同步绘制保留旧字位，避免用新领土先排一次旧省名。
    if (deferProvinceLabels && this.layerVisibility.provinceLabels !== false) {
      this.pendingProvinceLabels = this.labelItems;
      queueMicrotask(() => { this.pendingProvinceLabels = null; });
    }
    if (draw) this.draw({updateOverlay: !socialMode});
    return true;
  }

  restoreCellAttributeStore() {
    if (!this.cellAttributeStore) return false;
    installRendererCellAttributeStore(this, restoreGpuCellAttributeStore(this.gl, this.cellAttributeStore.snapshot));
    return true;
  }

  setDiplomacySubjectId(stateId) {
    if (this.deferWorkerRenderMutation("diplomacy-subject", stateId, {apply: value => this.setDiplomacySubjectId(value)})) return;
    const nextId = normalizePositiveId(stateId);
    if (this.viewOptions.diplomacySubjectId === nextId) return;
    const previousOptions = this.viewOptions;
    this.viewOptions = {...previousOptions, diplomacySubjectId: nextId};
    if (!this.map || this.colorMode !== "diplomacy") return;
    if (this.canPresentGpuResidentColorMode("diplomacy")) {
      try {
        refreshCellAttributePalette(this.gl, this.cellAttributeStore, this.map, "diplomacy", this.viewOptions);
        this.draw();
      } catch (error) {
        this.viewOptions = previousOptions;
        try { refreshCellAttributePalette(this.gl, this.cellAttributeStore, this.map, "diplomacy", previousOptions); } catch {}
        throw error;
      }
      return;
    }
    this.refreshCellSurface({draw: false});
    this.draw();
  }

  setViewOptions(options = {}) {
    const normalizedOptions = normalizeRendererViewOptionPatch(options);
    const deferredOptions = structuredClone(normalizedOptions);
    if (this.deferWorkerRenderMutation("view-options", deferredOptions, {
      merge: (previous, next) => ({...(previous || {}), ...(next || {})}),
      apply: value => this.setViewOptions(value)
    })) return;
    const optionKeys = Object.keys(normalizedOptions);
    const gpuResidentOceanHeight = optionKeys.length === 1 && optionKeys[0] === "showOceanHeight" && this.canApplyGpuResidentOceanHeight();
    const gpuResidentSmoothBorders = optionKeys.length === 1 && optionKeys[0] === "smoothCellBorders" && this.canApplyGpuResidentSmoothCellBorders();
    const mapEdgeFadeOnly = optionKeys.length === 1 && optionKeys[0] === "mapEdgeFade";
    const stateBorderBlendOnly = optionKeys.length === 1 && optionKeys[0] === "stateBorderBlend";
    const shouldRefreshLineLayers = ["smoothCellBorders", "mapEdgeFade"].some(key => Object.prototype.hasOwnProperty.call(normalizedOptions, key));
    const stateBorderBlendChanged = Object.prototype.hasOwnProperty.call(normalizedOptions, "stateBorderBlend")
      && !sameStateBorderBlendStyle(this.viewOptions.stateBorderBlend, normalizedOptions.stateBorderBlend);
    this.viewOptions = {...this.viewOptions, ...normalizedOptions};
    if (!this.map) return;
    if (gpuResidentOceanHeight) {
      this.draw();
      return;
    }
    if (gpuResidentSmoothBorders) {
      this.refreshGpuResidentSmoothCellBorders();
      return;
    }
    if (mapEdgeFadeOnly) {
      const startedAt = performance.now();
      this.draw({updateDynamicBuffers: false, updateOverlay: false, drawDirtyDynamicBuffers: false});
      this.lastBoundaryRefreshTimings = {
        draw: Math.round((performance.now() - startedAt) * 10) / 10
      };
      return;
    }
    if (stateBorderBlendOnly) {
      if (!stateBorderBlendChanged) return;
      this.draw({updateDynamicBuffers: false, updateOverlay: false, drawDirtyDynamicBuffers: false});
      return;
    }
    this.refreshCellSurface({draw: false});
    if (shouldRefreshLineLayers) this.refreshLineLayers({draw: false});
    this.draw();
  }

  refreshGpuResidentSmoothCellBorders() {
    const timings = {};
    let startedAt = performance.now();
    this.refreshGpuResidentShoreSurface();
    timings.surface = Math.round((performance.now() - startedAt) * 10) / 10;
    startedAt = performance.now();
    this.refreshShoreLineLayer({draw: false});
    timings.line = Math.round((performance.now() - startedAt) * 10) / 10;
    startedAt = performance.now();
    this.draw({updateDynamicBuffers: false, updateOverlay: false});
    timings.draw = Math.round((performance.now() - startedAt) * 10) / 10;
    this.lastBoundaryRefreshTimings = timings;
  }

  refreshGpuResidentShoreSurface(previousMode = null) {
    if (this.viewOptions.smoothCellBorders === false || !shouldDrawShoreVisualBands(this.colorMode)) {
      this.landCorrectionVertexCount = 0;
      this.waterCorrectionVertexCount = 0;
      this.landCoverVertexCount = 0;
      this.waterCoverVertexCount = 0;
      return null;
    }
    const key = gpuResidentShoreSurfaceKey(this.colorMode, this.viewOptions);
    if (this.gpuResidentSmoothShoreSurfaceKey === key) {
      this.landCorrectionVertexCount = this.landCorrectionVertices.length / 6;
      this.waterCorrectionVertexCount = this.waterCorrectionVertices.length / 6;
      this.landCoverVertexCount = this.landCoverVertices.length / 6;
      this.waterCoverVertexCount = this.waterCoverVertices.length / 6;
      return null;
    }
    const ownerKey = gpuResidentShoreSurfaceOwnerKey(this.surfaceResourceOwner);
    const cached = this.gpuResidentShoreSurfaceCacheOwnerKey === ownerKey
      ? this.gpuResidentShoreSurfaceCache.get(key)
      : null;
    // 只有单纯切换底图且旧面仍对应当前几何时才复用。海岸本身发生变化仍走完整构建。
    const recolored = !cached && previousMode && this.canRecolorGpuResidentShoreSurface(previousMode)
      ? recolorShoreSurfaceVertexLayersSync(currentShoreSurfaceBundle(this), this.map, this.colorMode, this.viewOptions)
      : null;
    const surfaceBundle = cached || recolored || buildShoreSurfaceVertexLayers(createRenderContext(this.map), this.colorMode, this.viewOptions, this.shoreVisualPaths);
    this.installGpuResidentShoreSurface(surfaceBundle, key);
    return surfaceBundle;
  }

  installGpuResidentShoreSurface(surfaceBundle, key, staged = null) {
    this.landCorrectionVertices = surfaceBundle.landCorrections;
    this.waterCorrectionVertices = surfaceBundle.waterCorrections;
    this.landCoverVertices = surfaceBundle.landCovers;
    this.waterCoverVertices = surfaceBundle.waterCovers;
    this.shoreSurfaceCellRanges = surfaceBundle.cellRanges;
    this.shorePathEnds = surfaceBundle.shorePathEnds;
    this.gpuResidentSmoothShoreSurfaceKey = key;
    this.landCorrectionVertexCount = surfaceBundle.landCorrections.length / 6;
    this.waterCorrectionVertexCount = surfaceBundle.waterCorrections.length / 6;
    this.landCoverVertexCount = surfaceBundle.landCovers.length / 6;
    this.waterCoverVertexCount = surfaceBundle.waterCovers.length / 6;
    if (staged) staged.install(this);
    else uploadShoreSurfaceBuffers(this.gl, this, surfaceBundle);
    return surfaceBundle;
  }

  needsGpuResidentShoreSurfacePrewarm(mode, viewOptions = this.viewOptions) {
    if (!shouldDrawShoreVisualBands(mode) || viewOptions?.smoothCellBorders === false || !this.map || !this.surfaceResourceOwner) return false;
    const key = gpuResidentShoreSurfaceKey(mode, viewOptions);
    const ownerKey = gpuResidentShoreSurfaceOwnerKey(this.surfaceResourceOwner);
    return this.gpuResidentShoreSurfaceCacheOwnerKey !== ownerKey || !this.gpuResidentShoreSurfaceCache.has(key);
  }

  canRecolorGpuResidentShoreSurface(sourceMode = this.colorMode) {
    if (!this.map || !this.surfaceResourceOwner) return false;
    if (this.gpuResidentSmoothShoreSurfaceKey !== gpuResidentShoreSurfaceKey(sourceMode, this.viewOptions)) return false;
    return [
      ["landCorrections", this.landCorrectionVertices], ["waterCorrections", this.waterCorrectionVertices],
      ["landCovers", this.landCoverVertices], ["waterCovers", this.waterCoverVertices]
    ].every(([key, vertices]) => this.shoreSurfaceCellRanges?.[key] instanceof Map && vertices instanceof Float32Array);
  }

  async prewarmGpuResidentShoreSurfaceByRecolor(mode, viewOptions = this.viewOptions, {yieldToMain = defaultRendererYield} = {}) {
    if (!this.needsGpuResidentShoreSurfacePrewarm(mode, viewOptions)) return true;
    if (!this.canRecolorGpuResidentShoreSurface()) return false;
    const map = this.map;
    const binding = this.surfaceResourceOwner;
    const paths = this.shoreVisualPaths;
    const recolored = await recolorShoreSurfaceVertexLayers(currentShoreSurfaceBundle(this), map, mode, viewOptions, {yieldToMain});
    if (!recolored || this.map !== map || this.shoreVisualPaths !== paths) return false;
    const key = gpuResidentShoreSurfaceKey(mode, viewOptions);
    return this.installGpuResidentShoreSurfacePrewarm({entries: [{...recolored, key, mode}]}, binding);
  }

  installGpuResidentShoreSurfacePrewarm(prepared, binding) {
    const normalized = normalizeRenderResourceBinding(binding, "renderer.gpuShorePrewarm.binding");
    if (!sameRenderResourceBinding(normalized, this.surfaceResourceOwner)) return false;
    const ownerKey = gpuResidentShoreSurfaceOwnerKey(normalized);
    if (this.gpuResidentShoreSurfaceCacheOwnerKey !== ownerKey) {
      this.gpuResidentShoreSurfaceCache.clear();
      this.gpuResidentShoreSurfaceCacheOwnerKey = ownerKey;
    }
    let installed = 0;
    for (const entry of prepared?.entries || []) {
      if (!entry?.key || !shouldDrawShoreVisualBands(entry.mode)) continue;
      if (![entry.landCorrections, entry.waterCorrections, entry.landCovers, entry.waterCovers].every(value => value instanceof Float32Array)) continue;
      cacheGpuResidentShoreSurface(this, entry.key, entry);
      installed++;
    }
    return installed > 0;
  }

  setVisualTheme(themeId, {force = false} = {}) {
    if (this.deferWorkerRenderMutation("visual-theme", {themeId, force}, {
      apply: value => this.setVisualTheme(value.themeId, {force: value.force})
    })) return;
    const theme = resolveVisualTheme(themeId);
    if (!force && this.visualTheme.id === theme.id) return;
    this.visualTheme = theme;
    this.viewOptions = {...this.viewOptions, visualTheme: theme};
    if (this.map) applyMapStageBackground(this.stage, this.map, theme);
    if (!this.map) return;
    this.refreshCellSurface({draw: false});
    this.refreshLineLayers({draw: false});
    this.dynamicBuffersDirty.routes = true;
    this.refreshLabels();
    this.draw();
  }

  async setVisualThemeGpuResident(themeId, {force = false, yieldToMain = defaultRendererYield} = {}) {
    if (!this.canApplyGpuResidentVisualTheme()) throw new Error("当前显示状态不能直接切换视觉主题");
    const theme = resolveVisualTheme(themeId);
    if (!force && this.visualTheme.id === theme.id) return;
    const map = this.map;
    const previousTheme = this.visualTheme;
    const targetViewOptions = {...this.viewOptions, visualTheme: theme};
    if (!await this.prewarmGpuResidentShoreSurfaceByRecolor(this.colorMode, targetViewOptions, {yieldToMain})
      || this.map !== map || this.visualTheme !== previousTheme) throw new Error("海岸显示已变化，请重新选择主题");
    this.visualTheme = theme;
    this.viewOptions = targetViewOptions;
    applyMapStageBackground(this.stage, map, theme);
    if (this.viewOptions.smoothCellBorders !== false) this.refreshGpuResidentShoreSurface();
    this.refreshVisualThemeLineColors(previousTheme, theme);
    await yieldToMain();
    await this.refreshLabelThemeStyles({yieldToMain});
    if (this.layerVisibility.routes) {
      const ready = await this.updateRouteBufferAsync({
        yieldToBrowser: yieldToMain,
        shouldContinue: () => this.map === map && this.visualTheme === theme
      });
      if (!ready) throw new Error("视觉主题更新期间地图显示状态已变化");
    } else {
      this.dynamicBuffersDirty.routes = true;
    }
    if (!this.gl?.fenceSync) {
      this.draw({updateDynamicBuffers: false});
      return;
    }
    const previousFrame = this.lastDraw;
    this.draw({updateDynamicBuffers: false, checkGlError: false});
    if (this.lastDraw !== previousFrame) await this.checkDisplayFrame(this.lastDraw);
  }

  async refreshLabelThemeStyles({yieldToMain = defaultRendererYield, budgetMs = 6} = {}) {
    if (!this.map || !this.overlay) return;
    const startedAt = performance.now();
    const event = this.beginPerformanceEvent("labelThemeRefresh", {budgetMs}, startedAt);
    let sliceStartedAt = performance.now();
    try {
      for (const item of this.labelItems) {
        const resolvedStyle = resolveLabelStyle(this.map, item.styleType, this.visualTheme);
        item.resolvedStyle = resolvedStyle;
        item.metrics = estimateLabelTextBox(item.text, resolvedStyle);
        applyResolvedLabelStyle(item.node, resolvedStyle);
        if (performance.now() - sliceStartedAt < budgetMs) continue;
        await yieldToMain();
        sliceStartedAt = performance.now();
      }
      for (const item of this.markerIconItems) {
        applyMarkerIconPalette(item.node, item, this.visualTheme);
        if (performance.now() - sliceStartedAt < budgetMs) continue;
        await yieldToMain();
        sliceStartedAt = performance.now();
      }
      this.completePerformanceEvent(event, {ms: roundMs(performance.now() - startedAt), labels: this.labelItems.length}, performance.now());
    } catch (error) {
      this.failPerformanceEvent(event, error, {ms: roundMs(performance.now() - startedAt)}, performance.now());
      throw error;
    }
  }

  refreshVisualThemeLineColors(previousTheme, nextTheme) {
    if (this.lineVertices.length !== this.lineVertexCount * 6 || this.shoreLineVertices.length !== this.shoreLineVertexCount * 6) {
      this.refreshLineLayers({draw: false});
      return {reused: false};
    }
    recolorThemeLineVertices(this.lineVertices, previousTheme, nextTheme, {shore: false});
    for (const vertices of new Set([this.shoreLineVertices, this.gpuResidentSmoothShoreLineVertices, this.gpuResidentHardShoreLineVertices])) {
      if (vertices instanceof Float32Array) recolorThemeLineVertices(vertices, previousTheme, nextTheme, {shore: true});
    }
    const upload = this.recordBufferUpload("theme-line-recolor", () => {
      this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.lineBuffer);
      this.gl.bufferSubData(this.gl.ARRAY_BUFFER, 0, this.lineVertices);
      this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.shoreLineBuffer);
      this.gl.bufferSubData(this.gl.ARRAY_BUFFER, 0, this.shoreLineVertices);
    }, {bufferGroup: "line-and-shore"});
    return {reused: true, uploadMs: upload.ms};
  }

  setPreparedPresentation({visualTheme, unitPreferences} = {}) {
    if (visualTheme !== undefined) {
      const theme = resolveVisualTheme(visualTheme);
      this.visualTheme = theme;
      this.viewOptions = {...this.viewOptions, visualTheme: theme};
    }
    if (unitPreferences !== undefined) this.unitPreferences = normalizeUnitPreferences(unitPreferences);
  }

  setLabelOptions(options = {}) {
    const deferredOptions = structuredClone(options || {});
    if (this.deferWorkerRenderMutation("label-options", deferredOptions, {
      merge: (previous, next) => ({...(previous || {}), ...(next || {})}),
      apply: value => this.setLabelOptions(value)
    })) return;
    const maxCityLabels = normalizeMaxCityLabels(options.maxCityLabels, this.labelOptions.maxCityLabels);
    if (maxCityLabels === this.labelOptions.maxCityLabels) return;
    this.labelOptions = {...this.labelOptions, maxCityLabels};
    if (!this.map) return;
    this.refreshLabels();
  }

  refreshCellSurface({draw = true, binding = null, climateAttributes = false} = {}) {
    if (!this.map) return;
    if (climateAttributes && this.refreshClimateAttributes()) {
      if (binding) rebindEditedRendererResources(this, binding, null, this.surfaceResourceOwner);
      if (draw) this.draw();
      return;
    }
    const previousSurfaceBinding = this.surfaceResourceOwner
      ? renderResourceBindingFromOwner(this.surfaceResourceOwner)
      : null;
    const surfaceBinding = binding
      ? normalizeRenderResourceBinding(binding, "renderer.editedSurface.binding")
      : this.issueRenderResourceBinding({
        mapIdentity: previousSurfaceBinding?.mapIdentity
          || this.map?.metadata?.mapIdentity
          || this.map?.metadata?.id
          || this.map?.metadata?.seed
          || "local-map",
        sourceRevision: previousSurfaceBinding?.sourceRevision ?? 0,
        topologyRevision: previousSurfaceBinding?.topologyRevision ?? 0
      }, {replaceResources: true});
    const startedAt = performance.now();
    const event = this.beginPerformanceEvent("surfaceRefresh", {drawRequested: draw, colorMode: this.colorMode}, startedAt);
    try {
      assertEditedRendererResourcePreflight(this, surfaceBinding, previousSurfaceBinding);
      const geometryReused = canReuseCellVisualSurfaceGeometry(this);
      const surfaceBundle = geometryReused
        ? recolorCellVisualSurfaceBundle(this)
        : buildPlaceholderSurfaceBundle(this.map, this.colorMode, this.viewOptions, this.shoreVisualPaths, this.stateVisualPaths, this.provinceVisualPaths, this.politicalVisualMeshes, this.cellVisualMesh);
      const vertices = surfaceBundle.base;
      const surfaceOwner = createRendererSurfaceResourceOwner(this, this.map, surfaceBundle, surfaceBinding);
      this.surfaceVertices = vertices;
      this.surfaceCompactGeometry = new Float32Array();
      this.cellVisualCorrectionGeometry = surfaceBundle.cellVisualCorrection;
      this.editedCellEdges = null;
      this.editedHardShore = null;
      this.gpuResidentSmoothShoreSurfaceKey = surfaceBundle.smoothShoreSurfaceKey;
      this.surfacePatchVertices = new Float32Array();
      this.surfacePatchCellRanges = new Map();
      this.surfacePatchCells = new Set();
      this.surfacePatchVertexCount = 0;
      this.landCorrectionVertices = surfaceBundle.landCorrections;
      this.waterCorrectionVertices = surfaceBundle.waterCorrections;
      this.landCoverVertices = surfaceBundle.landCovers;
      this.waterCoverVertices = surfaceBundle.waterCovers;
      this.surfaceCellRanges = surfaceBundle.surfaceCellRanges;
      this.shoreSurfaceCellRanges = surfaceBundle.shoreSurfaceCellRanges;
      this.shorePathEnds = surfaceBundle.shorePathEnds;
      this.vertexCount = vertices.length / 6;
      this.landCorrectionVertexCount = surfaceBundle.shoreSurfaceEnabled ? surfaceBundle.landCorrections.length / 6 : 0;
      this.waterCorrectionVertexCount = surfaceBundle.shoreSurfaceEnabled ? surfaceBundle.waterCorrections.length / 6 : 0;
      this.landCoverVertexCount = surfaceBundle.shoreSurfaceEnabled ? surfaceBundle.landCovers.length / 6 : 0;
      this.waterCoverVertexCount = surfaceBundle.shoreSurfaceEnabled ? surfaceBundle.waterCovers.length / 6 : 0;
      const upload = this.recordBufferUpload("surface-refresh", () => {
        installSurfaceBaseBufferSet(this, createSurfaceBaseBufferSet(this.gl, vertices, {
          usage: this.gl.STATIC_DRAW,
          surfaceCellRanges: this.surfaceCellRanges,
          owner: surfaceOwner
        }));
        installCellVisualCorrectionBufferSet(this, createCellVisualCorrectionBufferSet(this.gl, surfaceBundle.cellVisualCorrection, {usage: this.gl.STATIC_DRAW, owner: surfaceOwner}));
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.surfacePatchBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(), this.gl.DYNAMIC_DRAW);
        uploadShoreSurfaceBuffers(this.gl, this, surfaceBundle);
      }, {bufferGroup: "surface"});
      adoptRendererSurfaceResourceOwner(this, surfaceOwner);
      this.rebindEditedRendererResources(renderResourceBindingFromOwner(surfaceOwner), previousSurfaceBinding);
      if (draw) this.draw();
      this.completePerformanceEvent(event, {uploadMs: upload.ms, vertexCount: this.vertexCount, geometryReused}, performance.now());
    } catch (error) {
      this.failPerformanceEvent(event, error, {}, performance.now());
      throw error;
    }
  }

  rebindEditedRendererResources(binding, previousBinding = null) {
    return rebindEditedRendererResources(this, binding, previousBinding);
  }

  refreshCellSurfaceCells(gridCells, {draw = true} = {}) {
    if (!this.map || !(this.surfaceVertices instanceof Float32Array) || !this.surfaceCellRanges.size || !this.cellVisualMesh?.cells?.length) return null;
    const normalizedCells = [...new Set((gridCells || []).map(Number).filter(cell => Number.isInteger(cell) && cell >= 0))];
    const cellMeshes = new Map(this.cellVisualMesh.cells.map(cellMesh => [cellMesh.cell, cellMesh]));
    const updates = [];
    for (const gridCell of normalizedCells) {
      const cellMesh = cellMeshes.get(gridCell);
      const range = this.surfaceCellRanges.get(gridCell);
      if (!cellMesh || !range) return null;
      const span = buildCellVisualGridVertices(createRenderContext(this.map), this.colorMode, this.viewOptions, {cells: [cellMesh]});
      if (span.length !== range.end - range.start) return null;
      for (let offset = 0; offset < span.length; offset += 6) {
        span[offset + 5] = Number(this.map.grid.cells.h[gridCell]) >= 20 ? 0.25 : 0.75;
      }
      updates.push({range, span});
    }
    if (!updates.length) return null;
    const startedAt = performance.now();
    const event = this.beginPerformanceEvent("surfaceRefresh", {drawRequested: draw, colorMode: this.colorMode, incremental: true}, startedAt);
    try {
      const spans = [];
      for (const {range, span} of updates) {
        this.surfaceVertices.set(span, range.start);
        spans.push(range);
      }

      const merged = mergeSurfaceRanges(spans);
      const upload = this.recordBufferUpload("surface-refresh-incremental", () => {
        uploadSurfaceBaseRanges(this, merged);
        const surfaceBundle = shouldDrawShoreVisualBands(this.colorMode)
          ? buildShoreSurfaceVertexLayers(createRenderContext(this.map), this.colorMode, this.viewOptions, this.shoreVisualPaths)
          : emptyShoreSurfaceVertexLayers();
        this.landCorrectionVertices = surfaceBundle.landCorrections;
        this.waterCorrectionVertices = surfaceBundle.waterCorrections;
        this.landCoverVertices = surfaceBundle.landCovers;
        this.waterCoverVertices = surfaceBundle.waterCovers;
        this.landCorrectionVertexCount = surfaceBundle.landCorrections.length / 6;
        this.waterCorrectionVertexCount = surfaceBundle.waterCorrections.length / 6;
        this.landCoverVertexCount = surfaceBundle.landCovers.length / 6;
        this.waterCoverVertexCount = surfaceBundle.waterCovers.length / 6;
        this.shoreSurfaceCellRanges = surfaceBundle.shoreSurfaceCellRanges;
        this.shorePathEnds = surfaceBundle.shorePathEnds;
        uploadShoreSurfaceBuffers(this.gl, this, surfaceBundle);
      }, {bufferGroup: "surface"});
      if (draw) this.draw();
      this.completePerformanceEvent(event, {
        uploadMs: upload.ms,
        vertexCount: this.vertexCount,
        geometryReused: true,
        incremental: true,
        spans: merged.length,
        cells: spans.length
      }, performance.now());
      return {cells: spans.length, spans: merged.length, uploadMs: upload.ms};
    } catch (error) {
      this.failPerformanceEvent(event, error, {}, performance.now());
      throw error;
    }
  }

  refreshCellSurfacePatchCells(gridCells, {draw = true} = {}) {
    if (!this.map || !this.cellVisualMesh?.cells?.length) return null;
    // 拓扑变化先用独立 patch 覆盖受影响 cell，待下一次完整 surface 刷新再回收旧 correction 几何。
    const normalizedCells = new Set((gridCells || []).map(Number).filter(cell => Number.isInteger(cell) && cell >= 0));
    const values = [];
    const ranges = new Map();
    const context = createRenderContext(this.map);
    let offset = 0;
    for (const cellMesh of this.cellVisualMesh.cells) {
      if (!normalizedCells.has(cellMesh.cell)) continue;
      const span = buildCellVisualGridVertices(context, this.colorMode, this.viewOptions, {cells: [cellMesh]});
      for (let index = 0; index < span.length; index += 6) span[index + 5] = Number(this.map.grid.cells.h[cellMesh.cell]) >= 20 ? 0.25 : 0.75;
      values.push(span);
      ranges.set(cellMesh.cell, {start: offset, end: offset + span.length});
      offset += span.length;
    }
    if (!values.length) return null;
    const startedAt = performance.now();
    const event = this.beginPerformanceEvent("surfaceRefresh", {drawRequested: draw, colorMode: this.colorMode, incremental: true, patch: true}, startedAt);
    try {
      const vertices = new Float32Array(offset);
      let writeOffset = 0;
      for (const span of values) {
        vertices.set(span, writeOffset);
        writeOffset += span.length;
      }
      const surfaceBundle = {
        landCorrections: this.landCorrectionVertices,
        waterCorrections: this.waterCorrectionVertices,
        landCovers: this.landCoverVertices,
        waterCovers: this.waterCoverVertices
      };
      this.surfacePatchVertices = vertices;
      this.surfacePatchCellRanges = ranges;
      this.surfacePatchCells = new Set(ranges.keys());
      this.surfacePatchVertexCount = vertices.length / 6;
      if (shouldDrawShoreVisualBands(this.colorMode)) refreshShoreSurfaceCellColors(this, normalizedCells);
      const upload = this.recordBufferUpload("surface-refresh-patch", () => {
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.surfacePatchBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, vertices, this.gl.DYNAMIC_DRAW);
        uploadShoreSurfaceBuffers(this.gl, this, surfaceBundle);
      }, {bufferGroup: "surface"});
      if (draw) this.draw();
      this.completePerformanceEvent(event, {uploadMs: upload.ms, vertexCount: this.vertexCount, patchVertexCount: vertices.length / 6, geometryReused: false, incremental: true, patch: true}, performance.now());
      return {cells: ranges.size, patchVertexCount: vertices.length / 6, uploadMs: upload.ms};
    } catch (error) {
      this.failPerformanceEvent(event, error, {}, performance.now());
      throw error;
    }
  }

  refreshHardCellSurfacePatchCells(gridCells, {draw = true} = {}) {
    if (!this.map || this.viewOptions?.smoothCellBorders !== false || this.colorMode !== "height") return null;
    const cellCount = this.map.grid?.cells?.v?.length || 0;
    const patchCells = new Set([
      ...(this.surfacePatchCells || []),
      ...(gridCells || [])
    ].map(Number).filter(cell => Number.isInteger(cell) && cell >= 0 && cell < cellCount));
    if (!patchCells.size) return null;

    const context = createRenderContext(this.map);
    const reused = buildGridCellSurfacePatchFromBase(
      this.surfaceVertices,
      context,
      this.colorMode,
      this.viewOptions,
      patchCells,
      this.hardCellSurfaceBaseLayout,
      (color, cellIndex) => withSurfaceSideAlpha(color, Number(this.map.grid.cells.h[cellIndex]) >= 20 ? "land" : "water"),
      this.surfaceCellRanges
    );
    let typedVertices = reused?.vertices;
    let ranges = reused?.ranges;
    if (reused) this.hardCellSurfaceBaseLayout = reused.layout;
    if (!reused) {
      const vertices = [];
      ranges = new Map();
      pushGridCells(
        vertices,
        context,
        this.colorMode,
        this.viewOptions,
        cellIndex => patchCells.has(cellIndex),
        (color, cellIndex) => withSurfaceSideAlpha(color, Number(this.map.grid.cells.h[cellIndex]) >= 20 ? "land" : "water"),
        (cellIndex, range) => ranges.set(cellIndex, range)
      );
      typedVertices = new Float32Array(vertices);
    }
    if (!ranges.size || !typedVertices.length) return null;

    const startedAt = performance.now();
    const event = this.beginPerformanceEvent("surfaceRefresh", {
      drawRequested: draw,
      colorMode: this.colorMode,
      surfaceColorMode: GPU_RESIDENT_COLOR_MODES[this.colorMode] && this.cellAttributeStore ? "gpu-cell-attributes" : "legacy-vertex-color",
      incremental: true,
      patch: true,
      hardCells: true
    }, startedAt);
    try {
      this.surfacePatchVertices = typedVertices;
      this.surfacePatchCellRanges = ranges;
      this.surfacePatchCells = new Set(ranges.keys());
      this.surfacePatchVertexCount = typedVertices.length / 6;
      const upload = this.recordBufferUpload("surface-refresh-hard-cell-patch", () => {
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.surfacePatchBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, typedVertices, this.gl.DYNAMIC_DRAW);
      }, {bufferGroup: "surface"});
      if (draw) this.draw();
      this.completePerformanceEvent(event, {
        uploadMs: upload.ms,
        vertexCount: this.vertexCount,
        patchVertexCount: this.surfacePatchVertexCount,
        geometryReused: false,
        incremental: true,
        patch: true,
        hardCells: true
      }, performance.now());
      return {
        cells: ranges.size,
        patchCells: ranges.size,
        patchVertexCount: this.surfacePatchVertexCount,
        uploadMs: upload.ms,
        hardCells: true
      };
    } catch (error) {
      this.failPerformanceEvent(event, error, {}, performance.now());
      throw error;
    }
  }


  prewarmHeightShorePaths() {
    if (!this.map) return;
    const objects = prewarmShorePathIndexes(this.map, this.shoreVisualPaths);
    if (objects && this.warmPoliticalBrushWorker() && objects !== this.heightShoreObjects) {
      this.heightShoreObjects = objects;
      this.politicalBrushWorker.postMessage({type: "shore-objects", objects});
    }
  }

  prepareHeightBrushShore(changedCells, isStrokeCurrent) {
    if (!this.surfaceCellRanges.size || !this.canPresentGpuResidentColorMode(this.colorMode)) return null;
    const map = this.map, before = this.shoreVisualPaths;
    const heights = map.grid.cells.h;
    const crossings = heightSurfaceCrossings(this, changedCells, heights);
    if (!crossings.length) return null;
    if (!this.heightShoreObjects || this.politicalBrushWorkerMap !== map) this.prewarmHeightShorePaths();
    if (!this.heightShoreObjects || !this.politicalBrushWorker) return null;
    const plan = planHeightShoreEdit(map, before, crossings);
    if (!plan) return null;
    const mode = this.colorMode, theme = this.viewOptions.visualTheme, surfaceKey = gpuResidentShoreSurfaceKey(mode, this.viewOptions);
    const smooth = this.viewOptions.smoothCellBorders !== false;
    const protectedObjects = this.heightShoreObjects;
    const isCurrent = () => isStrokeCurrent() && this.map === map && this.shoreVisualPaths === before
      && this.heightShoreObjects === protectedObjects
      && this.viewOptions.visualTheme === theme && gpuResidentShoreSurfaceKey(this.colorMode, this.viewOptions) === surfaceKey
      && (this.viewOptions.smoothCellBorders !== false) === smooth;
    if (!plan.sources.length) return Promise.resolve({
      accept: () => { if (isCurrent()) plan.accept(plan.finish([]).after); }
    });
    const colors = new Map();
    for (const source of plan.sources) for (const cells of [source.landCells, source.waterCells]) {
      for (const cell of cells) if (!colors.has(cell)) colors.set(cell, colorForCell(cell, map, mode, this.viewOptions));
    }
    const id = this.nextHeightShoreId = (this.nextHeightShoreId || 0) + 1;
    const request = {type: "prepare-shore", id, sources: plan.sources, colors, heights: crossings.map(cell => [cell, heights[cell]]), viewOptions: {visualTheme: theme}};
    return new Promise(resolve => {
      this.heightShoreRequests.set(id, resolve);
      if (this.politicalBrushWorkerReady) this.politicalBrushWorker.postMessage(request);
      else this.politicalBrushPendingPatches.push(request);
    }).then(async result => {
      if (!result || !isCurrent()) return null;
      const {after, added} = plan.finish(result.shapes);
      let patch = null;
      if (smooth && shouldDrawShoreVisualBands(mode) && this.gpuResidentSmoothShoreSurfaceKey === surfaceKey) {
        patch = await this.stageHeightShorePatch(before, after, added, result, isCurrent);
      }
      return {
        accept: () => {
          if (!isCurrent()) return;
          plan.accept(after);
          const validPatch = patch?.isCurrent() ? patch : null;
          this.preparedHeightShore = {after, surface: result.surface, patch: validPatch};
          added.forEach((path, index) => this.shoreLinePathObjectVertices.set(path, result.lines[index]));
        },
        discard: () => {
          patch?.staged.discard();
          if (this.preparedHeightShore?.after === after) this.preparedHeightShore = null;
        }
      };
    }).catch(error => {
      this.heightShoreRequests.delete(id);
      this.lastHeightShoreError = error.message;
      return null;
    });
  }

  invalidateHeightShoreProtection() {
    if (this.map) invalidateShoreProtection(this.map);
    this.heightShoreObjects = null;
  }

  async stageHeightShorePatch(before, after, added, geometry, isShoreCurrent) {
    const current = readShoreSurfaceBundle(this);
    const gl = this.gl;
    const buffers = Object.fromEntries(Object.values(SHORE_SURFACE_BUFFER_KEYS).map(key => [key, this[key]]));
    const lineVertices = this.shoreLineVertices;
    const lineBuffer = this.shoreLineBuffer;
    const visibility = {coastline: this.layerVisibility.coastline, lakeShore: this.layerVisibility.lakeShore};
    const isCurrent = () => isShoreCurrent() && this.gl === gl && !gl.isContextLost()
      && this.landCorrectionVertices === current.landCorrections
      && this.shoreLineVertices === lineVertices && this.shoreLineBuffer === lineBuffer
      && this.layerVisibility.coastline === visibility.coastline && this.layerVisibility.lakeShore === visibility.lakeShore
      && Object.entries(buffers).every(([key, buffer]) => this[key] === buffer);
    const gate = createRendererChunkGate({isCurrent, budgetMs: 4});
    try {
      const checkpoint = () => gate.checkpoint("shore-surface-patch", 0, 0);
      const bundle = await prepareShoreSurfaceBufferPatch(before, after, current, added, geometry.surface, checkpoint);
      if (!bundle) return null;
      const entries = Object.entries(SHORE_SURFACE_BUFFER_KEYS).map(([channel, key]) => ({
        key, source: buffers[key], sourceLength: current[channel].length,
        vertices: bundle[channel], moves: bundle.bufferMoves[channel]
      }));
      const visiblePaths = paths => [
        ...(visibility.coastline === false ? [] : paths.coastline),
        ...(visibility.lakeShore === false ? [] : paths.lakeShore)
      ];
      const line = await prepareShoreLineBufferPatch(visiblePaths(before), visiblePaths(after), lineVertices,
        this.shoreLinePathObjectVertices, new Map(added.map((path, index) => [path, geometry.lines[index]])), checkpoint);
      if (line) entries.push({key: "shoreLineBuffer", source: lineBuffer, sourceLength: lineVertices.length, ...line});
      const staged = await stageShoreBufferPatch(gl, entries, checkpoint);
      return {bundle, staged, line, isCurrent};
    } catch (error) {
      if (isCurrent()) this.lastHeightShoreError = error.message;
      return null;
    }
  }

  refreshResidentHeightTopology(crossings, normalizedCells, draw, binding) {
    const before = this.shoreVisualPaths;
    const started = performance.now();
    const after = buildIncrementalShoreVisualPaths(this.map, before, crossings);
    const prepared = this.preparedHeightShore?.after === after ? this.preparedHeightShore : null;
    this.preparedHeightShore = null;
    const shoreBuilt = performance.now();
    if (!after) return null;
    const admin = this.map.grid.cells;
    if (admin.state && admin.province) {
      const flipped = new Set(crossings);
      const boundary = crossings.some(cell => admin.c[cell].some(n => (admin.h[n] >= 20 || flipped.has(n)) &&
        (admin.state[cell] !== admin.state[n] || admin.province[cell] && admin.province[n] && admin.province[cell] !== admin.province[n])));
      if (boundary) this.queuePoliticalBrushRefresh(crossings);
      else if (this.politicalBrushWorker) {
        const patch = {type: "height", cells: crossings.map(i => [i, admin.state[i], admin.province[i], admin.h[i]])};
        if (this.politicalBrushWorkerReady) this.politicalBrushWorker.postMessage(patch);
        else this.politicalBrushPendingPatches.push(patch);
      }
    }
    updateSurfaceWaterSides(this.gl, this.surfaceBaseBufferSet, this.surfaceVertices, this.surfaceCompactGeometry, this.surfaceCellRanges, this.map.grid.cells.h, crossings);
    if (this.editedCellEdges?.base !== this.cellVisualCorrectionGeometry) {
      this.editedCellEdges = {base: this.cellVisualCorrectionGeometry, flipped: new Set(), slots: new Map(),
        free: [], nextSlot: 0, wordsPerEdge: 0, vertexCount: 0, geometry: new Float32Array()};
    }
    updateEditedCellVisualEdges(this.map, this.editedCellEdges, crossings, this.gl, this.editedCellEdgesBuffer);
    if (this.gpuResidentHardShoreLineVertices.length) {
      this.editedHardShore = {paths: before, vertices: this.gpuResidentHardShoreLineVertices, grid: this.map.grid,
        theme: this.viewOptions.visualTheme, coast: this.layerVisibility.coastline, lake: this.layerVisibility.lakeShore};
    }
    this.shoreVisualPaths = after;
    commitShorePathIndexes(this.map, before, after);
    invalidateSeaRouteWater(this.map, crossings);
    invalidateRouteRiverPaths(this.map);
    this.gpuResidentHardShoreLineVertices = new Float32Array();
    this.gpuResidentSmoothShoreLineVertices = new Float32Array();
    this.gpuResidentShoreSurfaceCache.clear();
    const key = gpuResidentShoreSurfaceKey(this.colorMode, this.viewOptions);
    const edgesBuilt = performance.now();
    if (shouldDrawShoreVisualBands(this.colorMode) && this.gpuResidentSmoothShoreSurfaceKey === key) {
      const bundle = prepared?.patch?.bundle || updateShoreSurfaceVertexLayers(createRenderContext(this.map), this.colorMode,
        this.viewOptions, before, after, readShoreSurfaceBundle(this), prepared?.surface);
      this.installGpuResidentShoreSurface(bundle, key, prepared?.patch?.staged);
      if (this.viewOptions.smoothCellBorders === false) this.refreshGpuResidentShoreSurface();
    } else {
      this.gpuResidentSmoothShoreSurfaceKey = "";
      this.refreshGpuResidentShoreSurface();
    }
    const surfaceBuilt = performance.now();
    this.bindSeaRouteShore();
    if (this.layerVisibility.routes) this.scheduleRouteBufferRefresh();
    if (shouldDrawShoreVisualBands(this.colorMode)) refreshShoreSurfaceCellColors(this, normalizedCells);
    if (prepared?.patch?.line) {
      const {vertices} = prepared.patch.line;
      this.shoreLineVertices = vertices;
      this.shoreLineVertexCount = vertices.length / 6;
      this.gpuResidentSmoothShoreLineVertices = vertices;
      this.shoreLinePathVertices = new Map();
      adoptRenderCacheResourceBinding(this, "line", currentRendererRenderCacheBinding(this, binding));
    } else this.refreshShoreLineLayer({draw: false});
    if (binding) rebindEditedRendererResources(this, binding, null, this.surfaceResourceOwner);
    if (draw) this.draw();
    return {incremental: true, topology: "local", cells: normalizedCells.length, crossings: crossings.length, spans: crossings.length,
      localShoreMs: roundMs(shoreBuilt - started), localMeshMs: roundMs(edgesBuilt - shoreBuilt), localSurfaceMs: roundMs(surfaceBuilt - edgesBuilt),
      shoreUploadedBytes: prepared?.patch?.staged.uploadedBytes ?? null, shoreRetainedBytes: prepared?.patch?.staged.retainedBytes ?? null,
      shoreLinePatched: Boolean(prepared?.patch?.line)};
  }

  refreshHeightCells(gridCells, {draw = true, binding = null} = {}) {
    const normalizedCells = [...new Set((gridCells || []).map(Number).filter(cell => Number.isInteger(cell) && cell >= 0))].sort((a, b) => a - b);
    if (!this.map || !normalizedCells.length) return {incremental: false, cells: 0, spans: 0};
    // 底图着色从地形纹理取高度。首次预览、取消和历史回放共用这份数据。
    const terrain = this.cellAttributeStore?.snapshot.terrain;
    const {h: heights, biome} = this.map.grid.cells;
    const textureChanges = terrain ? normalizedCells.filter(cell =>
      terrain[cell * 4] !== encodeHeight(heights[cell]) || terrain[cell * 4 + 1] !== (biome?.[cell] ?? 0)
    ) : [];
    if (textureChanges.length) this.refreshCellAttributeCells(textureChanges);
    const resident = terrain && this.canPresentGpuResidentColorMode(this.colorMode);
    const crossings = this.surfaceCellRanges.size
      ? heightSurfaceCrossings(this, normalizedCells, heights) : [];
    if (resident && crossings.length) {
      const topology = this.refreshResidentHeightTopology(crossings, normalizedCells, draw, binding);
      if (topology) return topology;
    } else if (resident) {
      const shoreSpans = shouldDrawShoreVisualBands(this.colorMode) ? refreshShoreSurfaceCellColors(this, textureChanges) : 0;
      if (binding) rebindEditedRendererResources(this, binding, null, this.surfaceResourceOwner);
      if (draw) this.draw();
      return {incremental: true, cells: normalizedCells.length, spans: 0, shoreSpans};
    }
    if (this.colorMode !== "height" || !(this.surfaceVertices instanceof Float32Array)) {
      this.refreshCellSurface({draw, binding});
      return {incremental: false, cells: normalizedCells.length, spans: 1};
    }
    if (!this.surfaceCellRanges.size) {
      if (this.viewOptions?.smoothCellBorders === false) {
        const patch = this.refreshHardCellSurfacePatchCells(normalizedCells, {draw: false});
        if (patch) {
          if (binding) rebindEditedRendererResources(this, binding);
          if (draw) this.draw();
          return {
            incremental: true,
            cells: normalizedCells.length,
            spans: 1,
            patchCells: patch.patchCells,
            surfacePatch: true,
            hardCells: true,
            patchVertexCount: patch.patchVertexCount,
            uploadMs: patch.uploadMs
          };
        }
      }
      this.refreshCellSurface({draw, binding});
      return {incremental: false, cells: normalizedCells.length, spans: 1};
    }
    if (crossings.length) {
      const localMesh = refreshCellVisualMeshCells(this.map, this.cellVisualMesh, normalizedCells);
      const localShore = buildIncrementalShoreVisualPaths(this.map, this.shoreVisualPaths, crossings);
      if (localMesh && localShore) {
        this.cellVisualMesh = localMesh.mesh;
        this.shoreVisualPaths = localShore;
        const localSurface = this.refreshCellSurfaceCells(localMesh.changedCells, {draw: false});
        const localPatch = localSurface ? null : this.refreshCellSurfacePatchCells(localMesh.changedCells, {draw: false});
        if (!localSurface && !localPatch) {
          // 局部 span 长度不稳定时必须回退完整重建，不能以旧几何冒充已完成视觉更新。
          this.surfaceVertices = null;
          this.surfaceCellRanges = new Map();
          this.refreshCellSurface({draw: false, binding});
        }
        this.refreshShoreLineLayer({draw: false});
        if (binding) rebindEditedRendererResources(this, binding);
        if (draw) this.draw();
        return {
          incremental: true,
          cells: normalizedCells.length,
          spans: 1,
          topology: "local",
          localMeshMs: localMesh.buildMs,
          localShoreMs: localShore.topology?.buildMs || 0,
          localSurfaceMs: localSurface?.cells || localPatch?.cells ? this.performanceEvents.surfaceRefresh?.last?.ms || 0 : null,
          surfaceGeometryReused: Boolean(localSurface),
          surfacePatch: Boolean(localPatch)
        };
      }
      this.rebuildCellVisualMesh();
      this.rebuildShoreVisualCache();
      this.refreshCellSurface({draw, binding});
      return {incremental: false, cells: normalizedCells.length, spans: 1, reason: "shore-or-land-water-change"};
    }

    const spans = [];
    let changedCells = 0;
    for (const gridCell of normalizedCells) {
      const range = this.surfaceCellRanges.get(gridCell);
      if (!range) continue;
      const color = colorForCell(gridCell, this.map, this.colorMode, this.viewOptions);
      for (let offset = range.start; offset < range.end; offset += 6) {
        this.surfaceVertices[offset + 2] = color[0];
        this.surfaceVertices[offset + 3] = color[1];
        this.surfaceVertices[offset + 4] = color[2];
      }
      spans.push(range);
      changedCells++;
    }
    if (!spans.length) {
      if (binding) rebindEditedRendererResources(this, binding);
      return {incremental: true, cells: 0, spans: 0};
    }

    const merged = mergeSurfaceRanges(spans);
    uploadSurfaceBaseRanges(this, merged);
    const patchCells = normalizedCells.filter(gridCell => this.surfacePatchCells.has(gridCell));
    if (patchCells.length) refreshSurfacePatchCellColors(this, patchCells);
    const shoreSpans = refreshShoreSurfaceCellColors(this, normalizedCells);
    if (binding) rebindEditedRendererResources(this, binding);
    if (draw) this.draw();
    return {incremental: true, cells: changedCells, spans: merged.length, shoreSpans};
  }

  prepareBrushStateLabel(id) {
    const state = this.map?.politics?.states?.[id];
    if (!state || state.removed || isGeneratedLabelHidden(this.map, LABEL_TARGET_KIND.STATE, id)) return null;
    const placement = stateLabelPlacement(this.map, state, state.fullName || state.name || `国家 #${id}`);
    if (placement?.componentCellSet.size) {
      const outline = homelandOutline(this.map, placement.componentCellSet);
      homelandLabelSites(outline, placement.x, placement.y, placement.rotation);
    }
    return placement;
  }

  refreshLabels(binding = null, options = {}) {
    if (!this.map) return;
    const startedAt = performance.now();
    const resourceBinding = binding || this.labelLayoutResourceOwner || this.activeRenderResourceBinding || this.surfaceResourceOwner;
    if ((Number.isInteger(options.markerId) && this.refreshMarkerRoster(options.markerId))
      || (options.militaryOnly && this.refreshMilitaryRoster())) {
      if (resourceBinding) adoptOverlayLabelResourceBinding(this, resourceBinding);
      this.refreshCityLayerOverlay();
      return;
    }
    if (!options.positionTarget || !this.refreshLabelPosition(options.positionTarget)) {
      this.buildLabels(this.map, {...options, keepCityVisibility: true});
    }
    const builtAt = performance.now();
    if (resourceBinding) adoptOverlayLabelResourceBinding(this, resourceBinding);
    const layout = () => {
      const layoutAt = performance.now();
      this.updateLabels();
      const finishedAt = performance.now();
      this.lastLabelRefreshProfile = {
        buildMs: roundMs(builtAt - startedAt),
        layoutMs: roundMs(finishedAt - layoutAt),
        totalMs: roundMs(finishedAt - startedAt),
        politicalOnly: options.politicalOnly === true,
        stateIds: options.stateIds?.length || 0
      };
    };
    if (options.deferLayout) return layout;
    layout();
  }

  getLabelLayoutSnapshot(targetKind, targetId) {
    const id = Number(targetId);
    const item = this.labelItems.find(label => label.targetKind === targetKind && label.targetId === id);
    if (!item) return null;
    let {x, y} = item;
    // 锁定玩家看到的落点。自动国名随预览一起缩放，省名和城名的避让距离保持屏幕像素。
    if (item.visible && item.box && !item.layout.locked && !item.manualPath) {
      const {cssWidth: width, cssHeight: height} = this.canvasSize;
      const from = this.overlayInteractionSuspended ? this.overlayCommittedCamera : this.camera;
      const scale = item.targetKind === LABEL_TARGET_KIND.STATE ? from.scale : this.camera.scale;
      if (width > 0 && height > 0 && scale > 0) {
        if (item.targetKind === LABEL_TARGET_KIND.CITY) {
          // 城名只横向避让。距图标的垂直留白仍由图标尺寸计算，不能重复计入存档。
          const base = this.worldToScreen(x, y, {width, height}, from);
          const dx = (item.box.left + item.box.right) / 2 - base.x;
          if (Math.abs(dx) > 1e-6) x += dx * this.map.metadata.graphWidth / (width * scale);
        } else if (item.politicalPlacementSnapshot) {
          x += item.politicalOffsetX * this.map.metadata.graphWidth / (width * scale);
          y += item.politicalOffsetY * this.map.metadata.graphHeight / (height * scale);
        }
      }
    }
    return {
      targetKind: item.targetKind,
      targetId: item.targetId,
      x,
      y,
      priority: item.layout.priority,
      manualPriority: item.layout.manualPriority,
      locked: item.layout.locked,
      minScale: item.minScale,
      visible: item.visible
    };
  }

  refreshLabelPosition({targetKind, targetId}) {
    const item = this.labelItems.find(label => label.targetKind === targetKind && label.targetId === targetId);
    if (!item?.node.isConnected) return false;
    const override = this.map.labels?.layout?.overrides?.[item.layout.key];
    const point = override?.position || item.city || item.custom
      || (item.state && stateLabelPlacement(this.map, item.state, item.text))
      || (item.province && provinceLabelPlacement(this.map, item.province))
      || (item.zone && wildernessLabelAnchor(this.map.pack, item.zone));
    if (!point) return false;
    item.x = point.x;
    item.y = point.y;
    const locked = Boolean(override?.position);
    item.layout = {...item.layout, position: {...item.layout.position, x: point.x, y: point.y}, locked};
    item.manualPath = override?.path;
    item.node.dataset.labelPositionLocked = String(locked);
    item.node.classList.toggle("position-locked", locked);
    applyResolvedLabelStyle(item.node, item.resolvedStyle);
    item.node.replaceChildren();
    Object.assign(item, appendLabelNodeText(item.node, item, item.node.ownerDocument, item.styleType, item.manualPath));
    item.displayText = item.text;
    item.politicalPlacementSnapshot = null;
    return true;
  }

  refreshTerrainCaches({draw = true, refreshSurface = true, refreshLines = true} = {}) {
    if (!this.map) return;
    this.rebuildCellVisualMesh();
    this.rebuildShoreVisualCache();
    this.rebuildStateVisualCache();
    this.rebuildProvinceVisualCache();
    this.rebuildPoliticalVisualMeshesIfNeeded();
    if (refreshSurface) this.refreshCellSurface({draw: false});
    if (refreshLines) this.refreshLineLayers({draw: false});
    if (draw) this.draw();
  }

  setUnitPreferences(preferences = {}) {
    const deferredPreferences = structuredClone(preferences || {});
    if (this.deferWorkerRenderMutation("unit-preferences", deferredPreferences, {
      apply: value => this.setUnitPreferences(value)
    })) return;
    const next = normalizeUnitPreferences(preferences);
    if (JSON.stringify(next) === JSON.stringify(this.unitPreferences)) return;
    this.unitPreferences = next;
    this.refreshMilitaryIconLabels();
  }

  refreshMarkerRoster(id) {
    // 标记在地名、城市之后避让，增删单个标记不需要重新排版它们。
    const end = this.militaryIconItems[0]?.node || this.selectionMarker;
    if (!this.overlay || end?.parentNode !== this.overlay) return false;
    const previous = new Map(this.markerIconItems.map(item => [item.id, item]));
    const sources = getMarkerIconItems(this.map);
    const items = sources.map(source => {
      const item = previous.get(source.id);
      if (!item || source.id === id) return createMarkerIconItem(this.canvas.ownerDocument, source, this.visualTheme);
      previous.delete(source.id);
      return Object.assign(item, source);
    });
    for (const item of previous.values()) item.node.remove();
    let next = end;
    for (let i = items.length - 1; i >= 0; i--) {
      const node = items[i].node;
      if (node.nextSibling !== next) this.overlay.insertBefore(node, next);
      next = node;
    }
    this.markerIconItems = items;
    this.markerIconCount = items.length;
    return true;
  }

  refreshMilitaryRoster() {
    const sources = getMilitaryIconItems(this.map, this.unitPreferences);
    const items = new Map(this.militaryIconItems.map(item => [item.id, item]));
    if (items.size !== sources.length || sources.some(source => !items.has(source.id))) return false;
    const end = this.militaryIconItems.at(-1)?.node.nextSibling;
    // 领土变更会在下一帧排版，期间覆盖层仍绑定这份名册数组。
    sources.forEach((source, index) => {
      const item = items.get(source.id);
      if (item.iconVariant !== source.iconVariant) {
        item.node.classList.replace(`military-map-icon--${item.iconVariant}`, `military-map-icon--${source.iconVariant}`);
        const image = item.node.querySelector("img");
        image.src = militaryIconDataUrl(source.iconVariant);
        image.alt = source.iconLabel;
      }
      if (item.tooltip !== source.tooltip) {
        item.node.title = source.tooltip;
        item.node.setAttribute("aria-label", source.tooltip);
        setDynamicCanvasTextContent(item.node.querySelector(".military-map-icon-count"), "military-count", formatMilitaryTroops(source.troops, this.unitPreferences));
      }
      this.militaryIconItems[index] = Object.assign(item, source);
    });
    // 兵力决定碰撞优先级和同位置标牌的拾取顺序。
    let next = end;
    for (let i = this.militaryIconItems.length - 1; i >= 0; i--) {
      const node = this.militaryIconItems[i].node;
      if (node.nextSibling !== next) node.parentNode.insertBefore(node, next);
      next = node;
    }
    return true;
  }

  refreshMilitaryIconLabels({relayout = true} = {}) {
    if (!this.overlay || !this.map) return;
    for (const item of this.militaryIconItems) {
      const troopLabel = formatMilitaryTroops(item.troops, this.unitPreferences);
      const tooltip = militaryIconTooltip(item.regiment || item, this.map, this.unitPreferences);
      item.rendererUnitPreferences = this.unitPreferences;
      const count = item.node?.querySelector?.(".military-map-icon-count");
      if (count) setDynamicCanvasTextContent(count, "military-count", troopLabel);
      if (item.node) {
        item.node.title = tooltip;
        item.node.setAttribute("aria-label", tooltip);
      }
      item.tooltip = tooltip;
    }
    if (relayout) this.updateLabels();
  }

  updateCustomLabelPosition(labelId, point) {
    if (!this.overlay || !Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return;
    for (const item of this.labelItems) {
      if (item.targetKind !== LABEL_TARGET_KIND.CUSTOM || item.targetId !== labelId) continue;
      item.x = point.x;
      item.y = point.y;
      break;
    }
    this.updateLabels();
  }

  refreshLineLayers({draw = true, binding = null} = {}) {
    if (!this.map) return;
    const startedAt = performance.now();
    const event = this.beginPerformanceEvent("lineRefresh", {drawRequested: draw}, startedAt);
    try {
      const lineLayer = buildLineVertices(this.map, this.layerVisibility, this.colorMode, this.shoreVisualPaths, this.stateVisualPaths, this.provinceVisualPaths, this.cellVisualMesh, this.viewOptions, this.oceanCurrentHighlights);
      const lineVertices = lineLayer.vertices;
      const shoreLineVertices = lineLayer.shoreVertices;
      this.lineVertices = lineVertices;
      this.politicalLineRange = lineLayer.politicalLineRange;
      this.shoreLineVertices = shoreLineVertices;
      this.gpuResidentSmoothShoreLineVertices = lineLayer.gpuResidentSmoothShoreVertices;
      this.gpuResidentHardShoreLineVertices = lineLayer.gpuResidentHardShoreVertices;
      this.shoreLinePathVertices = lineLayer.shoreLinePathVertices;
      this.shoreLinePathObjectVertices = lineLayer.shoreLinePathObjectVertices;
      const oceanCurrentVertices = lineLayer.oceanCurrentVertices;
      this.oceanCurrentVertices = oceanCurrentVertices;
      this.oceanCurrentLayerStats = lineLayer.oceanCurrents;
      this.oceanCurrentVertexCount = oceanCurrentVertices.length / 6;
      this.lineVertexCount = lineVertices.length / 6;
      this.mapEdgeFadeVertexCount = lineLayer.mapEdgeFadeVertexCount;
      this.shoreLineVertexCount = shoreLineVertices.length / 6;
      const upload = this.recordBufferUpload("line-refresh", () => {
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.oceanCurrentBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, oceanCurrentVertices, this.gl.STATIC_DRAW);
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.lineBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, lineVertices, this.gl.STATIC_DRAW);
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.shoreLineBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, shoreLineVertices, this.gl.STATIC_DRAW);
      }, {bufferGroup: "line-and-ocean-current"});
      adoptRenderCacheResourceBinding(this, "line", currentRendererRenderCacheBinding(this, binding));
      if (draw) this.draw();
      this.completePerformanceEvent(event, {uploadMs: upload.ms, lineVertexCount: this.lineVertexCount, oceanCurrentVertexCount: this.oceanCurrentVertexCount}, performance.now());
    } catch (error) {
      this.failPerformanceEvent(event, error, {}, performance.now());
      throw error;
    }
  }

  refreshZoneTextureLayer({draw = true, binding = null, refreshZones = true, refreshFronts = false} = {}) {
    if (!this.map) return false;
    const range = this.politicalLineRange;
    const previous = this.lineVertices;
    const start = this.mapEdgeFadeVertexCount * 6;
    if (!(previous instanceof Float32Array) || !range || !Number.isInteger(start)
      || !Number.isInteger(range.start) || !Number.isInteger(range.end)
      || start < 0 || start > range.start || range.start > range.end || range.end > previous.length) return false;
    const startedAt = performance.now();
    const event = this.beginPerformanceEvent("zoneTextureRefresh", {drawRequested: draw}, startedAt);
    try {
      // 地区纹理在政治边界之前，战线在其后。两者独立变化，保留原有的边界顶点。
      const context = createRenderContext(this.map);
      const zoneVertices = refreshZones ? [] : previous.subarray(start, range.start);
      if (refreshZones) pushZoneTextureLayer(zoneVertices, context, this.map, this.layerVisibility);
      const fronts = refreshFronts ? [] : previous.subarray(range.end);
      if (refreshFronts && this.layerVisibility.warFronts !== false) pushMilitaryFrontLayer(fronts, context, this.map);
      const offset = zoneVertices.length - (range.start - start);
      const next = new Float32Array(range.end + offset + fronts.length);
      next.set(previous.subarray(0, start));
      next.set(zoneVertices, start);
      next.set(previous.subarray(range.start, range.end), range.start + offset);
      next.set(fronts, range.end + offset);
      this.lineVertices = next;
      this.lineVertexCount = next.length / 6;
      this.politicalLineRange = {start: range.start + offset, end: range.end + offset};
      const upload = this.recordBufferUpload("zone-texture-refresh", () => {
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.lineBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, next, this.gl.STATIC_DRAW);
      }, {bufferGroup: "line"});
      adoptRenderCacheResourceBinding(this, "line", currentRendererRenderCacheBinding(this, binding));
      if (draw) this.draw();
      this.completePerformanceEvent(event, {uploadMs: upload.ms, zoneVertexCount: zoneVertices.length / 6}, performance.now());
      return true;
    } catch (error) {
      this.failPerformanceEvent(event, error, {}, performance.now());
      throw error;
    }
  }

  refreshShoreLineLayer({draw = true, binding = null} = {}) {
    if (!this.map) return;
    const startedAt = performance.now();
    const event = this.beginPerformanceEvent("shoreLineRefresh", {drawRequested: draw}, startedAt);
    try {
      const cached = this.viewOptions.smoothCellBorders !== false
        ? this.gpuResidentSmoothShoreLineVertices
        : this.gpuResidentHardShoreLineVertices;
      if (this.canApplyGpuResidentSmoothCellBorders() && cached instanceof Float32Array && cached.length) {
        this.shoreLineVertices = cached;
        this.shoreLineVertexCount = cached.length / 6;
        const upload = this.recordBufferUpload("shore-line-refresh", () => {
          this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.shoreLineBuffer);
          this.gl.bufferData(this.gl.ARRAY_BUFFER, cached, this.gl.STATIC_DRAW);
        }, {bufferGroup: "shore-line"});
        adoptRenderCacheResourceBinding(this, "line", currentRendererRenderCacheBinding(this, binding));
        if (draw) this.draw();
        this.completePerformanceEvent(event, {uploadMs: upload.ms, shoreLineVertexCount: this.shoreLineVertexCount, rebuiltPaths: 0, gpuResidentCache: true}, performance.now());
        return;
      }
      const source = this.editedHardShore;
      const hard = this.viewOptions.smoothCellBorders === false && source?.grid === this.map.grid
        && source.theme === this.viewOptions.visualTheme && source.coast === this.layerVisibility.coastline && source.lake === this.layerVisibility.lakeShore
        ? patchHardShoreLines(this.map, source.paths, this.shoreVisualPaths, source.vertices, this.layerVisibility, this.viewOptions) : null;
      const shoreLineLayer = hard ? {vertices: hard, pathVertices: this.shoreLinePathVertices, pathObjectVertices: this.shoreLinePathObjectVertices, rebuiltPaths: 0}
        : buildShoreLineVerticesCached(this.map, this.layerVisibility, this.colorMode, this.shoreVisualPaths, this.cellVisualMesh, this.viewOptions, this.shoreLinePathVertices, this.shoreLinePathObjectVertices);
      const shoreLineVertices = shoreLineLayer.vertices;
      this.shoreLineVertices = shoreLineVertices;
      this.shoreLinePathVertices = shoreLineLayer.pathVertices;
      this.shoreLinePathObjectVertices = shoreLineLayer.pathObjectVertices;
      if (GPU_RESIDENT_COLOR_MODES[this.colorMode]) {
        if (this.viewOptions.smoothCellBorders !== false) this.gpuResidentSmoothShoreLineVertices = shoreLineVertices;
        else this.gpuResidentHardShoreLineVertices = shoreLineVertices;
      }
      this.shoreLineVertexCount = shoreLineVertices.length / 6;
      const upload = this.recordBufferUpload("shore-line-refresh", () => {
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.shoreLineBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, shoreLineVertices, this.gl.STATIC_DRAW);
      }, {bufferGroup: "shore-line"});
      adoptRenderCacheResourceBinding(this, "line", currentRendererRenderCacheBinding(this, binding));
      if (draw) this.draw();
      this.completePerformanceEvent(event, {uploadMs: upload.ms, shoreLineVertexCount: this.shoreLineVertexCount, rebuiltPaths: shoreLineLayer.rebuiltPaths}, performance.now());
    } catch (error) {
      this.failPerformanceEvent(event, error, {}, performance.now());
      throw error;
    }
  }

  refreshPoliticalVisualCaches() {
    if (!this.map) return;
    this.resetPoliticalBrushWorker();
    this.rebuildStateVisualCache();
    this.rebuildProvinceVisualCache();
    this.rebuildPoliticalVisualMeshesIfNeeded();
  }

  refreshPoliticalLineLayers({draw = true, binding = null, politicalVertices: preparedVertices = null} = {}) {
    if (!this.map) return;
    const startedAt = performance.now();
    const range = this.politicalLineRange;
    if (!range || !(this.lineVertices instanceof Float32Array)) {
      this.refreshLineLayers({draw, binding});
      return;
    }
    const politicalVertices = preparedVertices || [];
    if (!preparedVertices) {
      const context = createRenderContext(this.map);
      const themeLines = this.viewOptions.visualTheme?.lines || {};
      if (this.layerVisibility.provinceBorders !== false) {
        pushPoliticalBoundaryStrokes(politicalVertices, this.provinceVisualPaths, context, themeLines.provinceBorder || PROVINCE_VISUAL_STYLE.borderStroke, PROVINCE_VISUAL_STYLE.borderWidthWorld, PROVINCE_VISUAL_STYLE.borderDashWorld);
      }
      if (this.layerVisibility.stateBorders !== false) {
        pushPoliticalBoundaryStrokes(politicalVertices, this.stateVisualPaths, context, themeLines.stateBorder || STATE_VISUAL_STYLE.borderStroke, STATE_VISUAL_STYLE.borderWidthWorld);
      }
    }
    const previous = this.lineVertices;
    const next = new Float32Array(range.start + politicalVertices.length + previous.length - range.end);
    next.set(previous.subarray(0, range.start));
    next.set(politicalVertices, range.start);
    next.set(previous.subarray(range.end), range.start + politicalVertices.length);
    const assembledAt = performance.now();
    this.lineVertices = next;
    this.lineVertexCount = next.length / 6;
    this.politicalLineRange = {start: range.start, end: range.start + politicalVertices.length};
    this.recordBufferUpload("political-line-refresh", () => {
      this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.lineBuffer);
      this.gl.bufferData(this.gl.ARRAY_BUFFER, next, this.gl.STATIC_DRAW);
    }, {bufferGroup: "line"});
    const uploadedAt = performance.now();
    adoptRenderCacheResourceBinding(this, "line", currentRendererRenderCacheBinding(this, binding));
    if (draw) this.draw({updateOverlay: !preparedVertices, checkGlError: !preparedVertices});
    this.lastPoliticalLineRefresh = {
      assembleMs: Math.round((assembledAt - startedAt) * 10) / 10,
      uploadMs: Math.round((uploadedAt - assembledAt) * 10) / 10,
      drawMs: Math.round((performance.now() - uploadedAt) * 10) / 10,
      totalVertices: this.lineVertexCount,
      politicalVertices: politicalVertices.length / 6
    };
  }

  resetPoliticalBrushWorker() {
    for (const finish of this.heightShoreRequests?.values() || []) finish(null);
    this.heightShoreRequests = new Map();
    this.heightShoreObjects = null;
    this.preparedHeightShore = null;
    this.politicalBrushWorker?.terminate();
    this.politicalBrushWorker = null;
    this.politicalBrushWorkerMap = null;
    this.politicalBrushWorkerReady = false;
    this.politicalBrushPendingPatches = [];
    this.politicalBrushGeneration = (this.politicalBrushGeneration || 0) + 1;
  }

  warmPoliticalBrushWorker() {
    if (!this.map || typeof Worker !== "function") return false;
    if (this.politicalBrushWorker && this.politicalBrushWorkerMap === this.map) return true;
    this.resetPoliticalBrushWorker();
    const source = this.map;
    const worker = new Worker(new URL("./political-brush-worker.js", import.meta.url), {type: "module"});
    const generation = this.politicalBrushGeneration;
    this.politicalBrushWorker = worker;
    this.politicalBrushWorkerMap = source;
    this.politicalBrushWorkerReady = false;
    this.politicalBrushRequest = 0;
    this.politicalBrushAppliedRequest = 0;
    this.politicalBrushLastError = null;
    worker.onmessage = event => {
      const result = event.data;
      if (result.type === "shore-result") {
        if (this.map !== source || this.politicalBrushGeneration !== generation) return;
        this.heightShoreRequests.get(result.id)?.(result.result);
        this.heightShoreRequests.delete(result.id);
        this.lastHeightShoreError = result.error || null;
        return;
      }
      if (this.map !== source || result.generation !== this.politicalBrushGeneration || result.request !== this.politicalBrushRequest) return;
      if (result.type === "error") {
        this.politicalBrushLastError = result.message;
        this.resetPoliticalBrushWorker();
        this.refreshPoliticalVisualCaches();
        this.refreshPoliticalLineLayers({draw: true});
        return;
      }
      if (result.type !== "result") return;
      const startedAt = performance.now();
      this.stateVisualPaths = result.statePaths;
      this.provinceVisualPaths = result.provincePaths;
      this.refreshPoliticalLineLayers({draw: true, politicalVertices: result.politicalVertices});
      this.politicalBrushAppliedRequest = result.request;
      this.onPoliticalBrushRefresh?.({durationMs: performance.now() - startedAt, request: result.request, ...this.lastPoliticalLineRefresh});
    };
    worker.onerror = event => {
      if (this.politicalBrushGeneration !== generation || this.map !== source) return;
      this.politicalBrushLastError = event.message || "政治边界计算失败";
      this.resetPoliticalBrushWorker();
      this.refreshPoliticalVisualCaches();
      this.refreshPoliticalLineLayers({draw: true});
    };
    worker.postMessage({
      type: "init", generation,
      metadata: {graphWidth: source.metadata.graphWidth, graphHeight: source.metadata.graphHeight},
      gridMetadata: source.grid.metadata,
      features: source.features.features.map(feature => ({land: Boolean(feature?.land)})),
      indices: source.grid.cells.i,
      cellCount: source.grid.cells.state.length,
      pointCount: source.grid.points.length,
      vertexCount: source.grid.vertices.p.length
    });
    const sendChunks = async (kind, fields, count) => {
      for (let start = 0; start < count; start += 3000) {
        if (this.politicalBrushGeneration !== generation || this.map !== source) return false;
        const values = Object.fromEntries(Object.entries(fields).map(([field, array]) => [field, array.slice(start, start + 3000)]));
        worker.postMessage({type: "chunk", generation, kind, start, values});
        await defaultRendererYield();
      }
      return true;
    };
    void (async () => {
      try {
        if (!await sendChunks("cells", {
          c: source.grid.cells.c, v: source.grid.cells.v, p: source.grid.cells.p,
          f: source.grid.cells.f, h: source.grid.cells.h, state: source.grid.cells.state, province: source.grid.cells.province
        }, source.grid.cells.state.length)) return;
        if (!await sendChunks("points", {points: source.grid.points}, source.grid.points.length)) return;
        if (!await sendChunks("vertices", {p: source.grid.vertices.p, c: source.grid.vertices.c || []}, source.grid.vertices.p.length)) return;
        if (source.grid.refinement?.children?.length && !await sendChunks("refinement", {children: source.grid.refinement.children}, source.grid.refinement.children.length)) return;
        if (this.politicalBrushGeneration !== generation || this.map !== source) return;
        this.politicalBrushWorkerReady = true;
        for (const patch of this.politicalBrushPendingPatches) worker.postMessage(patch);
        this.politicalBrushPendingPatches = [];
      } catch (error) {
        if (this.politicalBrushGeneration === generation) {
          this.politicalBrushLastError = error?.message || String(error);
          this.resetPoliticalBrushWorker();
          this.refreshPoliticalVisualCaches();
          this.refreshPoliticalLineLayers({draw: true});
        }
      }
    })();
    return true;
  }

  queuePoliticalBrushRefresh(gridCells) {
    if (!this.warmPoliticalBrushWorker()) return false;
    const cells = gridCells.map(cell => [cell, this.map.grid.cells.state[cell], this.map.grid.cells.province[cell], this.map.grid.cells.h[cell]]);
    const patch = {
      type: "refresh", generation: this.politicalBrushGeneration,
      request: ++this.politicalBrushRequest, cells,
      visibility: {
        stateBorders: this.layerVisibility.stateBorders !== false,
        provinceBorders: this.layerVisibility.provinceBorders !== false
      },
      colors: {
        state: this.viewOptions.visualTheme?.lines?.stateBorder || STATE_VISUAL_STYLE.borderStroke,
        province: this.viewOptions.visualTheme?.lines?.provinceBorder || PROVINCE_VISUAL_STYLE.borderStroke
      }
    };
    if (this.politicalBrushWorkerReady) this.politicalBrushWorker.postMessage(patch);
    else this.politicalBrushPendingPatches.push(patch);
    return true;
  }

  refreshPointLayers({draw = true, binding = null, cityIds = null, populationMaximum = false} = {}) {
    if (!this.map) return;
    if (cityIds?.length && this.pointDrawRanges) {
      const {gl, map} = this, context = createRenderContext(map);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.pointBuffer);
      const cityRange = this.pointDrawRanges.find(range => range.layer === "cities");
      if (cityRange) {
        const ids = new Set(cityIds);
        let offset = cityRange.first;
        for (const city of map.settlements.cities) {
          if (!city || city.removed) continue;
          if (ids.has(city.id)) {
            const vertex = [];
            appendCityPoint(vertex, context, city);
            gl.bufferSubData(gl.ARRAY_BUFFER, offset * 24, new Float32Array(vertex));
          }
          offset++;
        }
      }
      const populationRange = populationMaximum && this.pointDrawRanges.find(range => range.layer === "population");
      if (populationRange) {
        const vertices = [];
        appendPopulationPoints(vertices, context, map.settlements);
        gl.bufferSubData(gl.ARRAY_BUFFER, populationRange.first * 24, new Float32Array(vertices));
      }
      adoptRenderCacheResourceBinding(this, "point", currentRendererRenderCacheBinding(this, binding));
      if (draw) this.draw();
      return;
    }
    this.cellMetricLayer?.invalidate();
    const startedAt = performance.now();
    const event = this.beginPerformanceEvent("pointRefresh", {drawRequested: draw}, startedAt);
    try {
      const pointLayer = buildPointLayer(this.map);
      const pointVertices = pointLayer.vertices;
      this.pointDrawRanges = pointLayer.drawRanges;
      this.pointBufferVertexCount = pointVertices.length / 6;
      this.pointVertexCount = countVisiblePointVertices(this.pointDrawRanges, this.layerVisibility);
      const upload = this.recordBufferUpload("point-refresh", () => {
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.pointBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, pointVertices, this.gl.STATIC_DRAW);
      }, {bufferGroup: "point"});
      adoptRenderCacheResourceBinding(this, "point", currentRendererRenderCacheBinding(this, binding));
      if (draw) this.draw();
      this.completePerformanceEvent(event, {uploadMs: upload.ms, pointVertexCount: this.pointVertexCount}, performance.now());
    } catch (error) {
      this.failPerformanceEvent(event, error, {}, performance.now());
      throw error;
    }
  }

  setOceanCurrentHighlights(ids, {draw = true} = {}) {
    const deferredIds = [...(ids || [])];
    if (this.deferWorkerRenderMutation("ocean-current-highlights", {ids: deferredIds, draw}, {
      apply: value => this.setOceanCurrentHighlights(value.ids, {draw: value.draw})
    })) return;
    this.oceanCurrentHighlights = new Set((ids || []).map(String));
    this.refreshLineLayers({draw});
  }

  refreshObjectPickingIndex(binding = null, {pointsOnly = false} = {}) {
    if (!this.map) return;
    const resourceBinding = binding || this.objectPickingResourceOwner || this.activeRenderResourceBinding || this.surfaceResourceOwner;
    if (!pointsOnly || !refreshNonRoutePickingIndexPreservingRoutes(this.objectPickingIndex, this.map, {preserveRivers: true})) {
      this.objectPickingIndex = buildObjectPickingIndex(this.map);
    }
    if (resourceBinding) adoptObjectPickingResourceBinding(this, resourceBinding);
  }

  refreshRiverPickingIndex(binding = null) {
    if (!this.map) return false;
    assertRendererRetainedResourceBindings(this, {picking: true});
    const refreshed = refreshRiversInPickingIndex(this.objectPickingIndex, this.map.rivers?.rivers || [], this.map);
    if (binding) adoptObjectPickingResourceBinding(this, binding);
    return refreshed;
  }

  refreshRouteRiverPaths() {
    if (!this.map) return;
    invalidateRouteRiverPaths(this.map);
    this.dynamicBuffersDirty.routes = true;
    if (this.layerVisibility.routes) this.scheduleRouteBufferRefresh();
  }

  refreshRoutePickingIndex(binding = null) {
    if (!this.map) return false;
    assertRendererRetainedResourceBindings(this, {picking: true});
    const routes = this.map.settlements?.routes || [];
    const refreshed = rebuildRoutesInPickingIndex(this.objectPickingIndex, routes);
    if (binding) adoptObjectPickingResourceBinding(this, binding);
    return refreshed;
  }

  refreshObjectPickingIndexPreservingRoutes(binding = null) {
    if (!this.map) return false;
    assertRendererRetainedResourceBindings(this, {picking: true});
    const refreshed = refreshNonRoutePickingIndexPreservingRoutes(this.objectPickingIndex, this.map);
    if (binding) adoptObjectPickingResourceBinding(this, binding);
    return refreshed;
  }

  rebuildCellVisualMesh() {
    this.cellVisualMesh = this.map ? buildCellVisualMesh(this.map) : emptyCellVisualMesh();
  }

  rebuildShoreVisualCache() {
    this.shoreVisualPaths = this.map ? buildShoreVisualPaths(this.map) : emptyShoreVisualPaths();
  }

  rebuildStateVisualCache() {
    this.stateVisualPaths = this.map ? buildStateVisualPaths(this.map) : emptyPoliticalVisualPaths();
  }

  rebuildProvinceVisualCache() {
    this.provinceVisualPaths = this.map ? buildProvinceVisualPaths(this.map) : emptyPoliticalVisualPaths();
  }

  rebuildPoliticalVisualMeshes() {
    if (!this.map) {
      this.politicalVisualMeshes = emptyPoliticalVisualMeshes();
      this.updatePoliticalMeshDebugBuffer();
      return;
    }
    this.politicalVisualMeshes = {
      states: buildPoliticalVisualMeshCache(this.map, "state", this.stateVisualPaths, this.shoreVisualPaths, STATE_VISUAL_STYLE),
      provinces: buildPoliticalVisualMeshCache(this.map, "province", this.provinceVisualPaths, this.shoreVisualPaths, PROVINCE_VISUAL_STYLE)
    };
    this.updatePoliticalMeshDebugBuffer();
  }

  rebuildPoliticalVisualMeshesIfNeeded() {
    if (!this.map || !this.shouldBuildPoliticalVisualMeshes()) {
      this.politicalVisualMeshes = emptyPoliticalVisualMeshes();
      this.updatePoliticalMeshDebugBuffer();
      return;
    }
    this.rebuildPoliticalVisualMeshes();
  }

  shouldBuildPoliticalVisualMeshes() {
    if (this.politicalMeshDebugMode !== "none") return true;
    return this.viewOptions.smoothCellBorders !== false && !this.cellVisualMesh?.cells?.length;
  }

  setPoliticalMeshDebugMode(mode = "none") {
    if (this.deferWorkerRenderMutation("political-debug", mode, {
      apply: value => this.setPoliticalMeshDebugMode(value)
    })) return;
    const nextMode = normalizePoliticalMeshDebugMode(mode);
    if (this.politicalMeshDebugMode === nextMode) return;
    this.politicalMeshDebugMode = nextMode;
    this.rebuildPoliticalVisualMeshesIfNeeded();
    if (this.map) this.draw();
  }

  updatePoliticalMeshDebugBuffer() {
    if (!this.gl || !this.politicalMeshDebugBuffer) return;
    const cache = politicalMeshDebugCache(this.politicalVisualMeshes, this.politicalMeshDebugMode);
    const vertices = cache?.vertices || new Float32Array();
    this.politicalMeshDebugVertexCount = vertices.length / 6;
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.politicalMeshDebugBuffer);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, vertices, this.gl.STATIC_DRAW);
  }

  setLayerVisible(layer, visible) {
    return this.setLayersVisible([[layer, visible]]);
  }

  async waitForCellMetricLayer() {
    if (!this.map || (!this.layerVisibility.populationColumns && !this.layerVisibility.precipitationDots)) return;
    this.cellMetricLayer.setMap(this.map);
    await this.cellMetricLayer.waitUntilReady();
  }

  setLayersVisible(entries = [], drawOptions) {
    const requested = normalizeRequestedLayerVisibility(this.layerVisibility, entries);
    const deferredEntries = [...requested];
    if (this.deferWorkerRenderMutation("layer-visibility", deferredEntries, {
      merge: mergeDeferredLayerVisibility,
      apply: value => this.setLayersVisible(value)
    })) return [];
    const changed = [];
    for (const [layer, visible] of requested) {
      if (this.layerVisibility[layer] === visible) continue;
      this.layerVisibility[layer] = visible;
      changed.push(layer);
    }
    if (!changed.length) return [];
    if (changed.includes("gridCells") && this.layerVisibility.gridCells) void this.ensureGridCellDiagnosticsBuffer();
    if (changed.includes("tradeFlows")) {
      if (this.layerVisibility.tradeFlows) this.dynamicBuffersDirty.tradeFlows = true;
      else this.clearTradeFlowBuffer();
    }
    if (changed.some(layer => layer === "cities" || layer === "population" || layer === "markers" || layer === "resources" || layer === "military")) this.pointVertexCount = countVisiblePointVertices(this.pointDrawRanges, this.layerVisibility);
    if (changed.some(layer => layer === "coastline" || layer === "lakeShore" || layer === "stateBorders" || layer === "provinceBorders" || layer === "warFronts" || layer === "zones" || layer === "zoneEvents" || layer === "zoneNatural" || layer === "zoneWilderness" || layer === "oceanCurrents")) {
      this.refreshLineLayers({draw: false});
    }
    const canvasPointOnly = changed.every(layer => layer === "cities" || layer === "population" || layer === "populationColumns" || layer === "precipitationDots");
    if (canvasPointOnly && changed.includes("cities")) this.refreshCityLayerOverlay();
    this.draw(canvasPointOnly ? {...drawOptions, updateOverlay: false} : drawOptions);
    return changed;
  }

  refreshCityLayerOverlay() {
    if (!this.overlay || !this.map) return;
    const startedAt = performance.now();
    const event = this.beginPerformanceEvent("overlay", {cityLayerVisibility: true}, startedAt);
    const rect = this.canvas.getBoundingClientRect();
    const renderedLabels = this.labelItems.filter(item => item.box && item.visible && !item.node.classList.contains("scale-entering") && Number(item.resolvedStyle?.opacity) !== 0);
    const politicalBoxes = renderedLabels.filter(item => item.targetKind === LABEL_TARGET_KIND.STATE || item.targetKind === LABEL_TARGET_KIND.PROVINCE).map(item => item.box);
    const ordinaryBoxes = renderedLabels.filter(item => item.targetKind !== LABEL_TARGET_KIND.STATE && item.targetKind !== LABEL_TARGET_KIND.PROVINCE).map(item => item.box);
    const cityLabelBoxes = renderedLabels.filter(item => item.targetKind === LABEL_TARGET_KIND.CITY).slice(-MAX_OVERLAY_COLLISION_BOXES).map(item => item.box);
    const cityStartedAt = performance.now();
    const cityIconBoxes = this.updateCityIcons(rect, politicalBoxes, cityLabelBoxes);
    const cityIconsMs = roundMs(performance.now() - cityStartedAt);
    const markerStartedAt = performance.now();
    this.updateMarkerIcons(rect, [...ordinaryBoxes, ...politicalBoxes, ...cityIconBoxes], cityIconBoxes);
    const markerIconsMs = roundMs(performance.now() - markerStartedAt);
    const militaryStartedAt = performance.now();
    this.updateMilitaryIcons(rect, [...ordinaryBoxes, ...politicalBoxes, ...cityIconBoxes], cityLabelBoxes);
    const militaryIconsMs = roundMs(performance.now() - militaryStartedAt);
    this.updateSelectionMarker(rect);
    this.lastOverlayUpdate = {...this.lastOverlayUpdate, sequence: event.sequence, totalMs: roundMs(performance.now() - startedAt), labelsMs: 0, cityIconsMs, markerIconsMs, militaryIconsMs,
      visibleCityIcons: this.visibleCityIconCount, visibleMarkerIcons: this.visibleMarkerIconCount, visibleMilitaryIcons: this.visibleMilitaryIconCount};
    this.overlayCommittedCamera = snapshotViewportCamera(this.camera);
    this.completePerformanceEvent(event, {...this.lastOverlayUpdate}, performance.now());
  }

  async ensureGridCellDiagnosticsBuffer(options = {}) {
    if (!this.map || this.gridCellDiagnostics.ready) return this.gridCellDiagnostics.ready;
    if (this.gridCellDiagnostics.building) return this.gridCellDiagnostics.buildPromise;
    const map = this.map;
    const generation = this.gridCellDiagnosticsGeneration;
    const buildPromise = buildGridCellDiagnostics(map, {
      yieldToBrowser: options.yieldToBrowser,
      sliceMs: options.sliceMs,
      shouldContinue: () => this.map === map && this.gridCellDiagnosticsGeneration === generation
    }).then(result => {
      if (result.aborted || this.map !== map || this.gridCellDiagnosticsGeneration !== generation) return false;
      this.gridCellDiagnosticsVertexCount = result.vertices.length / 6;
      this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.gridCellDiagnosticsBuffer);
      const uploadStartedAt = performance.now();
      this.gl.bufferData(this.gl.ARRAY_BUFFER, result.vertices, this.gl.STATIC_DRAW);
      this.gridCellDiagnostics = {
        ready: true,
        building: false,
        edges: result.edgeCount,
        vertexCount: this.gridCellDiagnosticsVertexCount,
        buildMs: result.buildMs,
        uploadMs: roundMs(performance.now() - uploadStartedAt),
        maxSliceMs: result.maxSliceMs,
        bufferBytes: result.bufferBytes,
        visibleIds: 0,
        packCounts: result.packCounts,
        buildPromise: null
      };
      this.draw({updateDynamicBuffers: false});
      return true;
    }).catch(error => {
      if (this.gridCellDiagnosticsGeneration === generation) {
        this.gridCellDiagnostics = {...emptyGridCellDiagnosticsStats(), error: String(error?.message || error)};
      }
      throw error;
    });
    this.gridCellDiagnostics = {...this.gridCellDiagnostics, building: true, buildPromise};
    return buildPromise;
  }

  invalidateGridCellDiagnostics() {
    this.gridCellDiagnosticsGeneration++;
    this.gridCellDiagnosticsVertexCount = 0;
    this.gridCellDiagnostics = emptyGridCellDiagnosticsStats();
    this.clearGridCellDiagnosticHighlight({draw: false});
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.gridCellDiagnosticsBuffer);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(), this.gl.STATIC_DRAW);
    if (this.gridCellIdLayer) this.gridCellIdLayer.replaceChildren();
  }

  locateCell(reference, options = {}) {
    if (!this.map) return {found: false, code: "map-not-ready"};
    const space = String(reference?.space || "");
    const id = Number(reference?.id);
    const gridCell = space === "pack" ? Number(this.map.pack?.cells?.g?.[id]) : id;
    const bounds = Number.isInteger(gridCell) ? gridCellBounds(this.map, gridCell) : null;
    if (!bounds) return {found: false, code: "cell-not-found", ref: {space, id}};
    const before = {...this.camera};
    if (options.openLayer !== false) {
      this.layerVisibility.gridCells = true;
      void this.ensureGridCellDiagnosticsBuffer();
    }
    if (options.fit !== false) this.locateBounds(bounds, {status: `grid cell #${gridCell}`, minScale: options.minScale ?? 6});
    if (options.flash !== false) this.startGridCellDiagnosticHighlight(gridCell);
    else this.draw();
    return {
      found: true,
      code: "cell-located",
      ref: {space, id},
      gridRef: {space: "grid", id: gridCell},
      camera: {before, after: {...this.camera}},
      layerVisible: this.layerVisibility.gridCells,
      highlighted: options.flash !== false
    };
  }

  getViewportWorldBounds(marginPx = 0) {
    return this.map ? viewportWorldBounds(this.map, this.camera, this.canvas, marginPx) : null;
  }

  startGridCellDiagnosticHighlight(gridCell) {
    this.gridCellDiagnosticHighlight = {gridCell, until: performance.now() + 2600};
    this.updateGridCellDiagnosticHighlightBuffer();
    if (!this.gridCellDiagnosticFrame) this.animateGridCellDiagnosticHighlight();
  }

  clearGridCellDiagnosticHighlight({draw = true} = {}) {
    const view = this.canvas.ownerDocument?.defaultView || globalThis;
    if (this.gridCellDiagnosticFrame && typeof view.cancelAnimationFrame === "function") view.cancelAnimationFrame(this.gridCellDiagnosticFrame);
    this.gridCellDiagnosticFrame = 0;
    this.gridCellDiagnosticHighlight = null;
    this.gridCellDiagnosticFillVertexCount = 0;
    this.gridCellDiagnosticLineVertexCount = 0;
    for (const buffer of [this.gridCellDiagnosticFillBuffer, this.gridCellDiagnosticLineBuffer]) {
      this.gl.bindBuffer(this.gl.ARRAY_BUFFER, buffer);
      this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(), this.gl.DYNAMIC_DRAW);
    }
    if (draw && this.map) this.draw();
  }

  animateGridCellDiagnosticHighlight() {
    if (!this.gridCellDiagnosticHighlight || performance.now() > this.gridCellDiagnosticHighlight.until) {
      this.clearGridCellDiagnosticHighlight();
      return;
    }
    this.updateGridCellDiagnosticHighlightBuffer();
    this.draw({updateDynamicBuffers: false});
    const view = this.canvas.ownerDocument?.defaultView || globalThis;
    this.gridCellDiagnosticFrame = view.requestAnimationFrame(() => this.animateGridCellDiagnosticHighlight());
  }

  updateGridCellDiagnosticHighlightBuffer() {
    if (!this.map || !this.gridCellDiagnosticHighlight) return;
    const pulse = (Math.sin(performance.now() / 125) + 1) / 2;
    const mesh = buildGridCellDiagnosticHighlight(this.map, this.gridCellDiagnosticHighlight.gridCell, pulse);
    this.gridCellDiagnosticFillVertexCount = mesh.fill.length / 6;
    this.gridCellDiagnosticLineVertexCount = mesh.line.length / 6;
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.gridCellDiagnosticFillBuffer);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, mesh.fill, this.gl.DYNAMIC_DRAW);
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.gridCellDiagnosticLineBuffer);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, mesh.line, this.gl.DYNAMIC_DRAW);
  }

  suspendWorkerRenderInstall() {
    this.workerRenderInstallSuspended++;
    if (this.workerRenderInstallSuspended === 1) {
      this.workerRenderInstallViewportChanged = Boolean(
        this.workerRenderInstallViewportChanged
        || this.overlayInteractionSuspended
        || this.viewportPreviewFrame
        || this.viewportCommitTimer
        || this.viewportCommitEvent
        || this.viewportPointerInteractionKind
      );
      this.cancelViewportCommitForWorkerInstall();
    }
    return this.workerRenderInstallSuspended;
  }

  markWorkerRenderInstallViewportChanged() {
    this.workerRenderInstallViewportChanged = true;
    this.workerRenderInstallPendingDraw = true;
    this.markViewportBuffersDirty();
  }

  beginDeferredWorkerRenderMutationCapture() {
    this.workerRenderMutationCaptureDepth++;
    return this.workerRenderMutationCaptureDepth;
  }

  endDeferredWorkerRenderMutationCapture() {
    if (this.workerRenderMutationCaptureDepth > 0) this.workerRenderMutationCaptureDepth--;
    return this.workerRenderMutationCaptureDepth;
  }

  deferWorkerRenderMutation(key, value, {merge = (_previous, next) => next} = {}) {
    if ((this.workerRenderInstallSuspended <= 0 && this.workerRenderMutationCaptureDepth <= 0) || this.workerRenderInstallApplyingDeferred) return false;
    const normalizedKey = String(key);
    const previous = this.workerRenderInstallDeferredMutations.get(normalizedKey);
    this.workerRenderInstallDeferredMutations.set(normalizedKey, {
      key: normalizedKey,
      value: previous ? merge(previous.value, value) : value,
      sequence: ++this.workerRenderInstallMutationSequence
    });
    this.workerRenderInstallPendingDraw = true;
    return true;
  }

  hasDeferredWorkerRenderMutations() {
    return this.workerRenderInstallDeferredMutations.size > 0;
  }

  captureDeferredWorkerRenderPresentation() {
    return {
      colorMode: this.colorMode,
      visualTheme: this.visualTheme,
      viewOptions: {...this.viewOptions},
      labelOptions: {...this.labelOptions},
      unitPreferences: this.unitPreferences,
      layerVisibility: {...this.layerVisibility},
      oceanCurrentHighlights: new Set(this.oceanCurrentHighlights || []),
      politicalMeshDebugMode: this.politicalMeshDebugMode
    };
  }

  captureDeferredWorkerRenderSnapshot() {
    const entries = [...this.workerRenderInstallDeferredMutations.values()]
      .sort((left, right) => left.sequence - right.sequence)
      .map(cloneDeferredWorkerRenderMutation);
    const {presentation, effects} = evaluateDeferredWorkerRenderSnapshot(this, entries);
    return {
      entries,
      maxSequence: entries.reduce((maximum, entry) => Math.max(maximum, entry.sequence), 0),
      finalPresentation: presentation,
      effects
    };
  }

  canPrepareDeferredSurfaceColorPatch(snapshot) {
    const scope = snapshot?.effects?.surfacePatchScope;
    return this.canPrepareSurfaceColorPatch(scope, snapshot?.finalPresentation?.viewOptions);
  }

  canPrepareSurfaceColorPatch(scope, nextViewOptions = this.viewOptions) {
    if (scope !== "all" && scope !== "water") return false;
    if (this.viewOptions?.smoothCellBorders === false || nextViewOptions?.smoothCellBorders === false) return false;
    if (!this.map || !this.cellVisualMesh?.cells?.length || this.surfacePatchCells?.size) return false;
    if (!(this.surfaceVertices instanceof Float32Array) || !this.surfaceVertices.length) return false;
    if (!(this.surfaceCellRanges instanceof Map) || this.surfaceCellRanges.size !== this.cellVisualMesh.cells.length) return false;
    const lastCell = this.cellVisualMesh.cells.at(-1);
    return Boolean(lastCell && this.surfaceCellRanges.get(lastCell.cell)?.end === this.surfaceVertices.length);
  }

  applyDeferredWorkerRenderPresentationOnly(snapshot) {
    const presentation = snapshot?.finalPresentation;
    if (!presentation || typeof presentation !== "object") return {count: 0, keys: []};
    const visualTheme = resolveVisualTheme(presentation.visualTheme?.id);
    this.colorMode = presentation.colorMode;
    this.visualTheme = visualTheme;
    this.viewOptions = {...(presentation.viewOptions || {}), visualTheme};
    this.labelOptions = {...(presentation.labelOptions || {})};
    if (snapshot.effects?.units) this.unitPreferences = normalizeUnitPreferences(presentation.unitPreferences);
    this.layerVisibility = {...(presentation.layerVisibility || {}), tradeFlows: false};
    this.oceanCurrentHighlights = new Set(presentation.oceanCurrentHighlights || []);
    this.politicalMeshDebugMode = normalizePoliticalMeshDebugMode(presentation.politicalMeshDebugMode);
    if (this.map && this.visualTheme) applyMapStageBackground(this.stage, this.map, this.visualTheme);
    if (snapshot.effects?.routes) this.dynamicBuffersDirty.routes = true;
    if (snapshot.effects?.tradeFlows) this.dynamicBuffersDirty.tradeFlows = true;
    if (snapshot.effects?.gridDiagnostics) this.workerRenderInstallEnsureGridDiagnostics = true;
    if (snapshot.entries?.length) this.workerRenderInstallPendingDraw = true;
    return {
      count: snapshot.entries?.length || 0,
      keys: (snapshot.entries || []).map(entry => entry.key)
    };
  }

  consumeDeferredWorkerRenderMutationsThrough(sequence) {
    const maximum = Number(sequence);
    if (!Number.isFinite(maximum)) return 0;
    let consumed = 0;
    for (const [key, mutation] of this.workerRenderInstallDeferredMutations) {
      if (Number(mutation.sequence) > maximum) continue;
      this.workerRenderInstallDeferredMutations.delete(key);
      consumed++;
    }
    return consumed;
  }

  restoreDeferredWorkerRenderPresentation(snapshot) {
    if (!snapshot) return false;
    this.colorMode = snapshot.colorMode;
    this.visualTheme = snapshot.visualTheme;
    this.viewOptions = {...(snapshot.viewOptions || {})};
    this.labelOptions = {...(snapshot.labelOptions || {})};
    this.unitPreferences = snapshot.unitPreferences || normalizeUnitPreferences();
    this.layerVisibility = {...(snapshot.layerVisibility || {})};
    this.oceanCurrentHighlights = new Set(snapshot.oceanCurrentHighlights || []);
    this.politicalMeshDebugMode = snapshot.politicalMeshDebugMode;
    if (this.map && this.visualTheme) applyMapStageBackground(this.stage, this.map, this.visualTheme);
    return true;
  }

  applyDeferredWorkerRenderMutations() {
    const deferred = [...this.workerRenderInstallDeferredMutations.values()].sort((left, right) => left.sequence - right.sequence);
    if (!deferred.length) return {count: 0, keys: []};
    this.workerRenderInstallApplyingDeferred = true;
    let result;
    try {
      result = this.applyWorkerRenderMutationBatch(deferred);
    } finally {
      this.workerRenderInstallApplyingDeferred = false;
    }
    return {count: deferred.length, keys: deferred.map(mutation => mutation.key), ...result};
  }

  applyWorkerRenderMutationBatch(mutations) {
    let refreshSurface = false;
    let refreshLines = false;
    let refreshPoints = false;
    let refreshLabels = false;
    let refreshUnits = false;
    let refreshPoliticalDebug = false;
    let ensureGridDiagnostics = false;
    let mapEdgeFadeChanged = false;
    let otherPresentationChanged = false;
    for (const mutation of mutations) {
      const value = mutation.value;
      if (mutation.key === "color-mode") {
        if (this.colorMode === value) continue;
        this.colorMode = value;
        refreshSurface = true;
        otherPresentationChanged = true;
      } else if (mutation.key === "diplomacy-subject") {
        const nextId = normalizePositiveId(value);
        if (this.viewOptions.diplomacySubjectId === nextId) continue;
        this.viewOptions = {...this.viewOptions, diplomacySubjectId: nextId};
        if (this.colorMode === "diplomacy") refreshSurface = true;
        otherPresentationChanged = true;
      } else if (mutation.key === "view-options") {
        const nextOptions = normalizeRendererViewOptionPatch(value);
        if (!hasShallowPresentationChange(this.viewOptions, nextOptions)) continue;
        const changedKeys = Object.keys(nextOptions).filter(key => presentationValueChanged(this.viewOptions, key, nextOptions[key]));
        if (changedKeys.includes("smoothCellBorders")) refreshLines = true;
        if (changedKeys.includes("mapEdgeFade")) mapEdgeFadeChanged = true;
        if (changedKeys.includes("stateBorderBlend")) otherPresentationChanged = true;
        if (changedKeys.some(key => !["mapEdgeFade", "stateBorderBlend"].includes(key))) {
          refreshSurface = true;
          otherPresentationChanged = true;
        }
        this.viewOptions = {...this.viewOptions, ...nextOptions};
      } else if (mutation.key === "visual-theme") {
        const theme = resolveVisualTheme(value?.themeId);
        if (!value?.force && this.visualTheme.id === theme.id) continue;
        this.visualTheme = theme;
        this.viewOptions = {...this.viewOptions, visualTheme: theme};
        if (this.map) applyMapStageBackground(this.stage, this.map, theme);
        refreshSurface = true;
        refreshLines = true;
        refreshLabels = true;
        this.dynamicBuffersDirty.routes = true;
        otherPresentationChanged = true;
      } else if (mutation.key === "label-options") {
        const maxCityLabels = normalizeMaxCityLabels(value?.maxCityLabels, this.labelOptions.maxCityLabels);
        if (maxCityLabels === this.labelOptions.maxCityLabels) continue;
        this.labelOptions = {...this.labelOptions, maxCityLabels};
        refreshLabels = true;
        otherPresentationChanged = true;
      } else if (mutation.key === "unit-preferences") {
        const next = normalizeUnitPreferences(value);
        if (JSON.stringify(next) === JSON.stringify(this.unitPreferences)) continue;
        this.unitPreferences = next;
        refreshUnits = true;
        otherPresentationChanged = true;
      } else if (mutation.key === "ocean-current-highlights") {
        const next = new Set((value?.ids || []).map(String));
        if (sameStringSet(next, this.oceanCurrentHighlights)) continue;
        this.oceanCurrentHighlights = next;
        refreshLines = true;
        otherPresentationChanged = true;
      } else if (mutation.key === "political-debug") {
        const nextMode = normalizePoliticalMeshDebugMode(value);
        if (this.politicalMeshDebugMode === nextMode) continue;
        this.politicalMeshDebugMode = nextMode;
        refreshPoliticalDebug = true;
        otherPresentationChanged = true;
      } else if (mutation.key === "layer-visibility") {
        for (const [layer, visible] of value || []) {
          if (this.layerVisibility[layer] === visible) continue;
          this.layerVisibility[layer] = visible;
          otherPresentationChanged = true;
          if (layer === "gridCells" && visible) ensureGridDiagnostics = true;
          if (layer === "tradeFlows") {
            if (visible) this.dynamicBuffersDirty.tradeFlows = true;
            else this.clearTradeFlowBuffer();
          }
          if (layer === "cities" || layer === "population" || layer === "markers" || layer === "resources" || layer === "military") refreshPoints = true;
          if (layer === "coastline" || layer === "lakeShore" || layer === "stateBorders" || layer === "provinceBorders"
            || layer === "warFronts" || layer === "zones" || layer === "zoneEvents" || layer === "zoneNatural"
            || layer === "zoneWilderness" || layer === "oceanCurrents") refreshLines = true;
        }
      }
    }
    if (!this.map) return;
    if (refreshPoliticalDebug) this.rebuildPoliticalVisualMeshesIfNeeded();
    if (refreshSurface) this.refreshCellSurface({draw: false});
    if (refreshLines) this.refreshLineLayers({draw: false});
    if (refreshPoints) this.refreshPointLayers({draw: false});
    if (refreshLabels) this.refreshLabels();
    else if (refreshUnits) this.refreshMilitaryIconLabels();
    if (ensureGridDiagnostics) this.workerRenderInstallEnsureGridDiagnostics = true;
    this.workerRenderInstallPendingDraw = true;
    return {mapEdgeFadeOnly: mapEdgeFadeChanged && !otherPresentationChanged};
  }

  resumeWorkerRenderInstall({draw = true, preserveRoutes = false} = {}) {
    if (this.workerRenderInstallSuspended <= 0) return false;
    if (this.workerRenderInstallSuspended > 1) {
      this.workerRenderInstallSuspended -= 1;
      return false;
    }
    const deferredCount = this.workerRenderInstallDeferredMutations.size;
    const viewportChanged = Boolean(this.workerRenderInstallViewportChanged);
    const pendingDraw = Boolean(this.workerRenderInstallPendingDraw);
    try {
      const deferred = this.applyDeferredWorkerRenderMutations();
      this.workerRenderInstallSuspended = 0;
      if (viewportChanged) {
        this.workerRenderInstallViewportChanged = false;
        this.workerRenderInstallPendingDraw = false;
        this.drawViewportPreview();
      } else {
        if (this.dynamicBuffersDirty.tradeFlows) {
          if (this.layerVisibility.tradeFlows) this.updateTradeFlowBuffer();
          else this.clearTradeFlowBuffer();
        }
        if (this.dynamicBuffersDirty.selection) this.updateSelectionBuffer();
        if (!preserveRoutes && this.dynamicBuffersDirty.routes && this.layerVisibility.routes) this.scheduleRouteBufferRefresh();
        this.workerRenderInstallPendingDraw = false;
        if (draw && (pendingDraw || deferredCount)) {
          const startedAt = performance.now();
          // 路线高亮还会提交一次正式绘制，在那一帧读取错误，避免这里同步等 GPU 两次。
          const checkGlError = !this.routeRefreshTimer;
          this.draw(deferred.mapEdgeFadeOnly
            ? {updateDynamicBuffers: false, updateOverlay: false, drawDirtyDynamicBuffers: false, checkGlError}
            : {updateDynamicBuffers: false, checkGlError});
          if (deferred.mapEdgeFadeOnly) {
            this.lastBoundaryRefreshTimings = {
              draw: Math.round((performance.now() - startedAt) * 10) / 10
            };
          }
        }
      }
      if (deferredCount) this.onViewChange({phase: "worker-render-context"});
      this.workerRenderInstallDeferredMutations.clear();
      if (this.workerRenderInstallEnsureGridDiagnostics) {
        this.workerRenderInstallEnsureGridDiagnostics = false;
        void this.ensureGridCellDiagnosticsBuffer();
      }
      return viewportChanged || pendingDraw || deferredCount > 0;
    } catch (error) {
      this.workerRenderInstallSuspended = 1;
      this.workerRenderInstallViewportChanged = viewportChanged || this.workerRenderInstallViewportChanged;
      this.workerRenderInstallPendingDraw = pendingDraw || this.workerRenderInstallPendingDraw;
      this.cancelViewportCommitForWorkerInstall();
      throw error;
    }
  }

  resumePreparedWorkerRenderInstall(snapshot, {draw = true, preserveRoutes = false} = {}) {
    if (this.workerRenderInstallSuspended <= 0) return false;
    if (this.workerRenderInstallSuspended > 1) {
      this.workerRenderInstallSuspended -= 1;
      return false;
    }
    const deferredCount = snapshot?.entries?.length || 0;
    const maxSequence = Number(snapshot?.maxSequence) || 0;
    const viewportChanged = Boolean(this.workerRenderInstallViewportChanged);
    const pendingDraw = Boolean(this.workerRenderInstallPendingDraw);
    try {
      this.workerRenderInstallSuspended = 0;
      if (snapshot?.effects?.units && !snapshot?.effects?.labels) this.refreshMilitaryIconLabels({relayout: false});
      if (viewportChanged) {
        this.workerRenderInstallViewportChanged = false;
        this.workerRenderInstallPendingDraw = false;
        this.drawViewportPreview();
      } else {
        if (this.dynamicBuffersDirty.tradeFlows) {
          if (this.layerVisibility.tradeFlows) this.updateTradeFlowBuffer();
          else this.clearTradeFlowBuffer();
        }
        if (this.dynamicBuffersDirty.selection) this.updateSelectionBuffer();
        if (!preserveRoutes && this.dynamicBuffersDirty.routes && this.layerVisibility.routes) this.scheduleRouteBufferRefresh();
        this.workerRenderInstallPendingDraw = false;
        if (draw && (pendingDraw || deferredCount)) this.draw({updateDynamicBuffers: false, checkGlError: !this.routeRefreshTimer});
      }
      if (deferredCount) this.onViewChange({phase: "worker-render-context"});
      if (this.workerRenderInstallEnsureGridDiagnostics) {
        this.workerRenderInstallEnsureGridDiagnostics = false;
        void this.ensureGridCellDiagnosticsBuffer();
      }
      this.consumeDeferredWorkerRenderMutationsThrough(maxSequence);
      if (this.workerRenderInstallDeferredMutations.size) {
        this.workerRenderInstallSuspended = 1;
        this.workerRenderInstallPendingDraw = true;
      }
      return viewportChanged || pendingDraw || deferredCount > 0;
    } catch (error) {
      this.workerRenderInstallSuspended = 1;
      this.workerRenderInstallViewportChanged = viewportChanged || this.workerRenderInstallViewportChanged;
      this.workerRenderInstallPendingDraw = pendingDraw || this.workerRenderInstallPendingDraw;
      this.cancelViewportCommitForWorkerInstall();
      throw error;
    }
  }

  abortWorkerRenderInstall() {
    this.workerRenderInstallSuspended = 0;
    this.workerRenderInstallApplyingDeferred = false;
    this.workerRenderMutationCaptureDepth = 0;
    this.workerRenderInstallDeferredMutations.clear();
    this.workerRenderInstallEnsureGridDiagnostics = false;
    this.workerRenderInstallPendingDraw = false;
    this.workerRenderInstallViewportChanged = false;
    this.cancelViewportCommitForWorkerInstall();
    this.resumeOverlayAfterInteraction();
    this.markViewportBuffersDirty();
    return true;
  }

  beginRetainedResourcePublish() {
    this.retainedResourcePublishSuspended = Math.max(0, Number(this.retainedResourcePublishSuspended) || 0) + 1;
    this.retainedResourceState = "suspended";
    return this.retainedResourcePublishSuspended;
  }

  commitRetainedResourcePublish() {
    if (this.retainedResourcePublishSuspended <= 0) return false;
    this.retainedResourcePublishSuspended -= 1;
    if (this.retainedResourcePublishSuspended > 0) return false;
    assertRendererRetainedResourceBindings(this, {picking: true, overlay: true});
    this.retainedResourceState = "ready";
    const pendingDraw = Boolean(this.retainedResourcePublishPendingDraw);
    this.retainedResourcePublishPendingDraw = false;
    return pendingDraw;
  }

  invalidateRetainedResourcePublish(error = null) {
    this.retainedResourcePublishSuspended = 0;
    this.retainedResourcePublishPendingDraw = false;
    this.retainedResourceState = "invalid";
    this.lastRetainedResourceOwnerError = Object.freeze({
      code: "render-retained-resource-publish-invalid",
      message: String(error?.message || error || "retained resource publish 失败")
    });
    return true;
  }

  cancelViewportCommitForWorkerInstall() {
    const view = this.canvas.ownerDocument?.defaultView || globalThis;
    this.viewportCommitVersion += 1;
    if (this.viewportCommitTimer && typeof view.clearTimeout === "function") view.clearTimeout(this.viewportCommitTimer);
    this.viewportCommitTimer = 0;
    if (this.viewportCommitEvent) {
      this.cancelPerformanceEvent(this.viewportCommitEvent, "worker-render-install", {version: this.viewportCommitEvent.details.version}, performance.now());
      this.viewportCommitEvent = null;
    }
  }

  previewListObject(object) {
    return showListHoverOutline(this, object, (map, target) => {
      if (target.kind === OBJECT_KIND.LABEL) {
        const item = this.labelItems.find(label => matchesLabelTarget(target, label.targetKind, label.targetId));
        if (item?.visible && item.box) {
          const rect = this.canvas.getBoundingClientRect();
          return this.screenToWorld(rect.left + (item.box.left + item.box.right) / 2, rect.top + (item.box.top + item.box.bottom) / 2);
        }
      }
      return selectionPoint(map, target);
    });
  }

  draw({updateDynamicBuffers = true, updateOverlay = true, drawDirtyDynamicBuffers = true, drawCityIcons = true, viewportPreview = false, checkGlError = !viewportPreview, trackPerformance = true, lineLayers = this, forExport = false} = {}) {
    this.listHoverOutline?.update();
    if (this.webGlContextLost || this.webGlContextResourceState !== "ready") return;
    if (this.retainedResourcePublishSuspended > 0) {
      this.retainedResourcePublishPendingDraw = true;
      return;
    }
    if (this.retainedResourceState === "invalid") return;
    if (this.workerRenderInstallSuspended > 0) {
      this.workerRenderInstallPendingDraw = true;
      return;
    }
    if (!this.map || !this.vertexCount) return;
    assertRendererRetainedResourceBindings(this, {overlay: true});
    const startedAt = performance.now();
    const event = trackPerformance
      ? this.beginPerformanceEvent("draw", {updateDynamicBuffers, updateOverlay, drawDirtyDynamicBuffers, viewportPreview}, startedAt)
      : {sequence: (this.lastDraw?.sequence || 0) + 1};
    try {
      const ownerMismatch = surfaceResourceOwnerMismatch(this);
      if (ownerMismatch) {
        const error = new Error(`surface resource owner 不一致：${ownerMismatch}`);
        error.code = "surface-resource-owner-mismatch";
        this.lastSurfaceResourceOwnerError = Object.freeze({code: error.code, reason: ownerMismatch});
        throw error;
      }
      this.lastSurfaceResourceOwnerError = null;
    this.bindSeaRouteShore();
    if (lineLayers === this && updateDynamicBuffers && this.dynamicBuffersDirty.routes && this.layerVisibility.routes) this.updateRouteBuffer();
    if (updateDynamicBuffers && this.dynamicBuffersDirty.tradeFlows && this.layerVisibility.tradeFlows) this.updateTradeFlowBuffer();
    if (lineLayers === this && updateDynamicBuffers && this.dynamicBuffersDirty.rivers && this.layerVisibility.rivers) this.updateRiverBuffer();
    const surfaceAreas = usesCellIdentitySurface(this);
    if (this.selectionUsesSurfaceAreas !== surfaceAreas) {
      this.selectionUsesSurfaceAreas = surfaceAreas;
      if (this.selection || this.objectHighlights?.length) this.dynamicBuffersDirty.selection = true;
    }
    this.activeSurfaceAreas = surfaceAreas && (this.selection || this.objectHighlights?.length)
      ? surfaceAreaSelection(this.map, this.selection, this.locateFlash, this.objectHighlights) : null;
    if (updateDynamicBuffers && this.dynamicBuffersDirty.selection) this.updateSelectionBuffer();
    assertRenderCacheResourceBindings(this);

    // Layout uploads city icon selection and visibility for this frame and has its own timing.
    let overlayMs = 0;
    if (updateOverlay) {
      const overlayStartedAt = performance.now();
      this.updateLabels({forExport});
      overlayMs = performance.now() - overlayStartedAt;
    }
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(...(this.visualTheme?.canvas?.background || this.map.layers.background));
    gl.depthMask(true);
    gl.clearDepth(0.5);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.program);
    gl.uniform1i(this.locations.ancientPalette, isAncientTheme(this.visualTheme) ? 1 : 0);
    gl.uniform1i(this.locations.pointMode, 0);
    gl.uniform1i(this.locations.surfaceSideMode, 1);
    gl.uniform1f(this.locations.scale, this.camera.scale);
    gl.uniform2f(this.locations.offset, this.camera.offsetX, this.camera.offsetY);
    gl.enable(gl.DEPTH_TEST);
    drawSurfaceBase(gl, this, gl.ALWAYS);
    drawCellVisualCorrection(gl, this);
    drawSurfaceDepthBatch(gl, this, this.surfacePatchBuffer, this.surfacePatchVertexCount, gl.ALWAYS);
    drawShoreSurface(gl, this, "landCorrection", this.landCorrectionVertexCount, false);
    drawShoreSurface(gl, this, "waterCorrection", this.waterCorrectionVertexCount, true);
    drawShoreSurface(gl, this, "landCover", this.landCoverVertexCount, false);
    drawShoreSurface(gl, this, "waterCover", this.waterCoverVertexCount, true);
    gl.depthMask(false);
    const layerOrder = ["surface"];
    if (this.layerVisibility.iceFields && this.cellAttributeStore) {
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      drawSurfaceBase(gl, this, gl.EQUAL, true);
      gl.disable(gl.BLEND);
      layerOrder.push("iceFields");
    }
    gl.disable(gl.DEPTH_TEST);
    gl.uniform1i(this.locations.surfaceSideMode, 0);
    const stateBorderHaze = this.stateBorderHazeCompositor.render({
      map: this.map,
      paths: this.stateVisualPaths,
      camera: this.camera,
      style: resolveStateBorderBlendStyle(this.colorMode, this.viewOptions.stateBorderBlend)
    });
    gl.useProgram(this.program);
    gl.uniform1i(this.locations.pointMode, 0);
    gl.uniform1i(this.locations.surfaceSideMode, 0);
    gl.uniform1f(this.locations.scale, this.camera.scale);
    gl.uniform2f(this.locations.offset, this.camera.offsetX, this.camera.offsetY);
    if (stateBorderHaze.enabled) layerOrder.push("stateBorderHaze");
    const cellMetricLayer = this.cellMetricLayer;
    const cellMetrics = cellMetricLayer.draw({
      map: this.map,
      camera: this.camera,
      canvas: this.canvas,
      visualTheme: this.visualTheme,
      visibility: this.layerVisibility,
      onReady: () => {
        if (this.cellMetricLayer === cellMetricLayer && this.map === cellMetricLayer.map && !this.webGlContextLost) this.draw({updateOverlay: false});
      }
    });
    gl.useProgram(this.program);
    if (cellMetrics.population) layerOrder.push("populationColumns");
    if (cellMetrics.precipitation) layerOrder.push("precipitationDots");
    if (this.oceanCurrentVertexCount > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.oceanCurrentBuffer);
      gl.uniform1f(this.locations.scale, this.camera.scale);
      gl.uniform2f(this.locations.offset, this.camera.offsetX, this.camera.offsetY);
      bindVertexBuffer(gl, this.locations);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, this.oceanCurrentVertexCount);
      gl.disable(gl.BLEND);
      layerOrder.push("oceanCurrents");
    }
    if (this.heightCellSelectionVertexCount > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.heightCellSelectionBuffer);
      gl.uniform1f(this.locations.scale, this.camera.scale);
      gl.uniform2f(this.locations.offset, this.camera.offsetX, this.camera.offsetY);
      bindVertexBuffer(gl, this.locations);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      drawStableBlend(gl, this.multisampled, () => gl.drawArrays(gl.TRIANGLES, 0, this.heightCellSelectionVertexCount));
      gl.disable(gl.BLEND);
    }
    if (this.heightTransformPreviewVertexCount > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.heightTransformPreviewBuffer);
      gl.uniform1f(this.locations.scale, this.camera.scale);
      gl.uniform2f(this.locations.offset, this.camera.offsetX, this.camera.offsetY);
      bindVertexBuffer(gl, this.locations);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      drawStableBlend(gl, this.multisampled, () => gl.drawArrays(gl.TRIANGLES, 0, this.heightTransformPreviewVertexCount));
      gl.disable(gl.BLEND);
    }
    if (this.politicalMeshDebugVertexCount > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.politicalMeshDebugBuffer);
      gl.uniform1f(this.locations.scale, this.camera.scale);
      gl.uniform2f(this.locations.offset, this.camera.offsetX, this.camera.offsetY);
      bindVertexBuffer(gl, this.locations);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, this.politicalMeshDebugVertexCount);
      gl.disable(gl.BLEND);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.tradeFlowBuffer);
    gl.uniform1f(this.locations.scale, 1);
    gl.uniform2f(this.locations.offset, 0, 0);
    bindVertexBuffer(gl, this.locations);
    if (this.layerVisibility.tradeFlows && (drawDirtyDynamicBuffers || !this.dynamicBuffersDirty.tradeFlows)) gl.drawArrays(gl.TRIANGLES, 0, this.tradeFlowVertexCount);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuffer);
    gl.uniform1f(this.locations.scale, this.camera.scale);
    gl.uniform2f(this.locations.offset, this.camera.offsetX, this.camera.offsetY);
    bindVertexBuffer(gl, this.locations);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    const lineFirst = this.viewOptions.mapEdgeFade === true ? 0 : this.mapEdgeFadeVertexCount;
    const visibleLineVertexCount = Math.max(0, this.lineVertexCount - lineFirst);
    gl.drawArrays(gl.TRIANGLES, lineFirst, visibleLineVertexCount);
    if (visibleLineVertexCount > 0) layerOrder.push("lines");
    gl.bindBuffer(gl.ARRAY_BUFFER, this.shoreLineBuffer);
    bindVertexBuffer(gl, this.locations);
    gl.drawArrays(gl.TRIANGLES, 0, this.shoreLineVertexCount);
    if (this.shoreLineVertexCount > 0 && visibleLineVertexCount === 0) layerOrder.push("lines");
    gl.disable(gl.BLEND);
    const riverPreviewTransform = viewportBufferTransform(lineLayers.riverBufferCamera, this.camera);
    gl.bindBuffer(gl.ARRAY_BUFFER, lineLayers.riverBuffer);
    gl.uniform1f(this.locations.scale, riverPreviewTransform.scale);
    gl.uniform2f(this.locations.offset, riverPreviewTransform.offsetX, riverPreviewTransform.offsetY);
    bindVertexBuffer(gl, this.locations);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    if (this.layerVisibility.rivers && lineLayers.riverVertexCount > 0) {
      drawStableBlend(gl, this.multisampled, () => drawLandMaskedTriangles(gl, {first: 0, count: lineLayers.riverVertexCount}));
      layerOrder.push("rivers");
    }
    gl.disable(gl.BLEND);
    if (this.layerVisibility.routes && lineLayers.routeVertexCount > 0) {
      const routePreviewTransform = viewportBufferTransform(lineLayers.routeBufferCamera, this.camera);
      gl.bindBuffer(gl.ARRAY_BUFFER, lineLayers.routeBuffer);
      gl.uniform1f(this.locations.scale, routePreviewTransform.scale);
      gl.uniform2f(this.locations.offset, routePreviewTransform.offsetX, routePreviewTransform.offsetY);
      bindVertexBuffer(gl, this.locations);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      drawStableBlend(gl, this.multisampled, () => drawRouteMeshBatches(gl, lineLayers.routeDrawRanges));
      gl.disable(gl.BLEND);
      layerOrder.push("routes");
    }
    let gridCellsDrawCalls = 0;
    if (this.layerVisibility.gridCells && this.gridCellDiagnostics.ready && this.gridCellDiagnosticsVertexCount > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.gridCellDiagnosticsBuffer);
      gl.uniform1f(this.locations.scale, this.camera.scale);
      gl.uniform2f(this.locations.offset, this.camera.offsetX, this.camera.offsetY);
      bindVertexBuffer(gl, this.locations);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.lineWidth(1);
      gl.drawArrays(gl.LINES, 0, this.gridCellDiagnosticsVertexCount);
      gl.disable(gl.BLEND);
      gridCellsDrawCalls = 1;
      layerOrder.push("gridCells");
    }
    if (this.gridCellDiagnosticFillVertexCount > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.gridCellDiagnosticFillBuffer);
      gl.uniform1f(this.locations.scale, this.camera.scale);
      gl.uniform2f(this.locations.offset, this.camera.offsetX, this.camera.offsetY);
      bindVertexBuffer(gl, this.locations);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, this.gridCellDiagnosticFillVertexCount);
      gl.disable(gl.BLEND);
    }
    if (this.gridCellDiagnosticLineVertexCount > 0) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.gridCellDiagnosticLineBuffer);
      gl.uniform1f(this.locations.scale, this.camera.scale);
      gl.uniform2f(this.locations.offset, this.camera.offsetX, this.camera.offsetY);
      bindVertexBuffer(gl, this.locations);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.lineWidth(2);
      gl.drawArrays(gl.LINES, 0, this.gridCellDiagnosticLineVertexCount);
      gl.disable(gl.BLEND);
      layerOrder.push("gridCellHighlight");
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.selectionBuffer);
    gl.uniform1f(this.locations.scale, 1);
    gl.uniform2f(this.locations.offset, 0, 0);
    bindVertexBuffer(gl, this.locations);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    if (drawDirtyDynamicBuffers || !this.dynamicBuffersDirty.selection) drawSelectionMeshBatches(gl, this.selectionDrawRanges);
    gl.disable(gl.BLEND);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pointBuffer);
    gl.uniform1i(this.locations.pointMode, 1);
    gl.uniform1f(this.locations.scale, this.camera.scale);
    gl.uniform2f(this.locations.offset, this.camera.offsetX, this.camera.offsetY);
    bindVertexBuffer(gl, this.locations);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    drawPointLayerRanges(gl, this.pointDrawRanges, this.layerVisibility);
    gl.disable(gl.BLEND);
    gl.uniform1i(this.locations.pointMode, 0);

    const cityIconInstances = this.cityIconLayer.draw({
      mapSize: this.map.metadata,
      camera: this.camera,
      canvas: this.canvas,
      canvasSize: this.canvasSize,
      timeMs: performance.now(),
      settled: forExport,
      layerVisible: drawCityIcons && this.layerVisibility.cities !== false,
      visualTheme: this.visualTheme,
      restoreState: false
    });
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pointBuffer);
    gl.useProgram(this.program);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    if (cityIconInstances > 0) layerOrder.push("cityIcons");
    const cityMoveGhostInstances = this.cityMovePreview ? 1 : 0;

    const oceanCurrentProjection = createLineWidthProjection({map: this.map, camera: this.camera, canvas: this.canvas, canvasSize: this.canvasSize});
    const drawMs = roundMs(performance.now() - startedAt - overlayMs);
    const glErrorChecked = checkGlError;
    const glError = glErrorChecked ? gl.getError() : Number(this.lastDraw?.glError || 0);
    this.lastDraw = {
      sequence: event.sequence,
      drawMs,
      glError,
      glErrorChecked,
      layerOrder,
      cellMetrics,
      gridCellsDrawCalls,
      cityIconInstances,
      cityIconDrawCalls: cityIconInstances > 0 ? 1 : 0,
      cityMoveGhostInstances,
      oceanCurrentScale: this.camera.scale,
      oceanCurrentScreenWidth: {
        min: projectWorldLineWidth(this.oceanCurrentLayerStats.minWidth, oceanCurrentProjection).backingWidth,
        max: projectWorldLineWidth(this.oceanCurrentLayerStats.maxWidth, oceanCurrentProjection).backingWidth
      }
    };
    if (trackPerformance) this.completePerformanceEvent(event, {ms: drawMs, glError, layerOrder: [...layerOrder]}, performance.now());
    } catch (error) {
      if (trackPerformance) this.failPerformanceEvent(event, error, {ms: roundMs(performance.now() - startedAt)}, performance.now());
      throw error;
    }
  }

  getStats() {
    const surfaceBaseBuffers = summarizeRendererSurfaceBase(this);
    const cellVisualCorrectionBuffers = summarizeRendererCellVisualCorrection(this);
    const displayState = this.getDisplayState();
    return {
      metadata: this.map?.metadata,
      grid: this.map?.grid?.metadata,
      pack: this.map?.pack?.metadata,
      features: this.map?.features?.metadata,
      vertexCount: this.vertexCount,
      surfaceBaseBuffers,
      cellVisualCorrectionBuffers,
      cellAttributeStore: this.cellAttributeStore ? summarizeCellAttributeStore(this.cellAttributeStore) : null,
      surfaceColorMode: GPU_RESIDENT_COLOR_MODES[this.colorMode] && this.cellAttributeStore ? "gpu-cell-attributes" : "legacy-vertex-color",
      shoreSurfaceDepth: {
        baseVertexCount: this.vertexCount,
        landCorrectionVertexCount: this.landCorrectionVertexCount,
        waterCorrectionVertexCount: this.waterCorrectionVertexCount,
        landCoverVertexCount: this.landCoverVertexCount,
        waterCoverVertexCount: this.waterCoverVertexCount,
        drawCount: surfaceBaseBuffers.segmentCount + cellVisualCorrectionBuffers.segmentCount + 4,
        clearDepth: 0.5
      },
      boundaryPresentation: displayState.boundaryPresentation,
      stateBorderHaze: this.stateBorderHazeCompositor?.getLastReceipt?.() || null,
      cellMetricLayer: this.cellMetricLayer ? {
        ready: this.cellMetricLayer.ready,
        pending: this.cellMetricLayer.pending,
        populationCount: this.cellMetricLayer.populationCount,
        precipitationCount: this.cellMetricLayer.precipitationCount
      } : null,
      routeVertexCount: this.routeVertexCount,
      routeTriangleCount: this.routeVertexCount / 3,
      routeBuildMs: this.routeBuildMs,
      routeRefreshPending: Boolean(this.routeRefreshTimer || this.routeRefreshActiveVersion),
      routeRenderStats: {...this.routeRenderStats},
      routeWidthMode: this.routeWidthMode,
      routeStyleMode: "primary/secondary road + solid trail",
      tradeFlowVertexCount: this.tradeFlowVertexCount,
      tradeFlowTriangleCount: this.tradeFlowVertexCount / 3,
      tradeFlowBuildMs: this.tradeFlowBuildMs,
      tradeFlowRenderStats: {...this.tradeFlowRenderStats},
      tradeFlowPickItemCount: this.tradeFlowPickItems.length,
      riverVertexCount: this.riverVertexCount,
      riverTriangleCount: this.riverVertexCount / 3,
      riverBuildMs: this.riverBuildMs,
      riverWidthMode: this.riverWidthMode,
      riverWidthStats: this.riverWidthStats,
      selectionVertexCount: this.selectionVertexCount,
      selectionTriangleCount: this.selectionVertexCount / 3,
      selectionBuildMs: this.selectionBuildMs,
      selectionHighlightMode: selectionHighlightMode(this.selection, this.locateFlash, this.objectHighlights),
      heightTransformPreview: {
        ...this.heightTransformPreviewStats,
        buildMs: this.heightTransformPreviewBuildMs
      },
      heightCellSelection: {
        ...this.heightCellSelectionStats,
        buildMs: this.heightCellSelectionBuildMs
      },
      objectHighlightCount: this.objectHighlights.length,
      objectHighlights: this.objectHighlights.map(summarizeObjectHighlight),
      locateStatus: this.locateStatus,
      objectPickingIndex: this.objectPickingIndex ? {
        buckets: this.objectPickingIndex.bucketCount,
        bucketSize: roundValue(this.objectPickingIndex.bucketSize),
        cities: this.objectPickingIndex.cityCount,
        markers: this.objectPickingIndex.markerCount,
        routeSegments: this.objectPickingIndex.routeSegmentCount,
        riverSegments: this.objectPickingIndex.riverSegmentCount,
        maxBucketItems: this.objectPickingIndex.maxBucketItems
      } : null,
      objectCandidateCount: this.lastObjectCandidateCount,
      lineVertexCount: this.lineVertexCount,
      lineTriangleCount: this.lineVertexCount / 3,
      oceanCurrentVertexCount: this.oceanCurrentVertexCount,
      cellVisualMesh: summarizeCellVisualMesh(this.cellVisualMesh),
      cellSurfaceMode: displayState.cellSurfaceMode,
      boundaryLineMode: displayState.boundaryLineMode,
      shoreVisual: summarizeShoreVisualPaths(this.shoreVisualPaths),
      stateVisual: summarizePoliticalVisualPaths(this.stateVisualPaths, STATE_VISUAL_STYLE),
      provinceVisual: summarizePoliticalVisualPaths(this.provinceVisualPaths, PROVINCE_VISUAL_STYLE),
      politicalVisualMeshes: summarizePoliticalVisualMeshes(this.politicalVisualMeshes),
      politicalMeshDebug: {
        mode: this.politicalMeshDebugMode,
        vertexCount: this.politicalMeshDebugVertexCount,
        triangleCount: this.politicalMeshDebugVertexCount / 3
      },
      diagnostics: {
        gridCells: summarizeGridCellDiagnostics(this.gridCellDiagnostics)
      },
      pointVertexCount: this.pointVertexCount,
      pointBufferVertexCount: this.pointBufferVertexCount,
      cityIconCount: this.cityIconCount,
      visibleCityIconCount: this.visibleCityIconCount,
      cityIconScaleThreshold: this.cityIconScaleThreshold,
      markerCount: this.map?.markers?.metadata?.markers || 0,
      markerIconCount: this.markerIconCount,
      visibleMarkerIconCount: this.visibleMarkerIconCount,
      markerIconScaleThreshold: this.markerIconScaleThreshold,
      militaryIconCount: this.militaryIconCount,
      visibleMilitaryIconCount: this.visibleMilitaryIconCount,
      labelCount: this.labelCount,
      visibleLabelCount: this.visibleLabelCount,
      cityLabelCount: this.cityLabelCount,
      visibleCityLabelCount: this.visibleCityLabelCount,
      stateLabelCount: this.stateLabelCount,
      visibleStateLabelCount: this.visibleStateLabelCount,
      provinceLabelCount: this.provinceLabelCount,
      visibleProvinceLabelCount: this.visibleProvinceLabelCount,
      colorMode: this.colorMode,
      canvasFilter: this.visualTheme?.effects?.canvasFilter || "none",
      viewOptions: {...this.viewOptions},
      unitPreferences: {...this.unitPreferences},
      labelOptions: {...this.labelOptions},
      layerVisibility: {...this.layerVisibility},
      oceanCurrentLayer: {...this.oceanCurrentLayerStats, minWidth: Number.isFinite(this.oceanCurrentLayerStats.minWidth) ? this.oceanCurrentLayerStats.minWidth : 0},
      canvasSize: {...this.canvasSize},
      camera: {...this.camera},
      performanceEvents: this.getPerformanceEvents(),
      loadMap: this.lastLoad,
      draw: this.lastDraw,
      overlay: {
        childCount: this.overlay?.childElementCount || 0,
        update: {...this.lastOverlayUpdate},
        interactionSuspended: this.overlayInteractionSuspended,
        committedCamera: {...this.overlayCommittedCamera},
        previewTransform: {...this.overlayPreviewTransform}
      },
      cityIconWebgl: this.cityIconLayer.snapshot(),
      cityMoveGhost: {
        active: Boolean(this.cityMovePreview),
        cityId: this.cityMovePreview?.cityId ?? null,
        phase: this.cityMovePreview?.phase || "none",
        target: this.cityMovePreview?.target ? {...this.cityMovePreview.target} : null,
        renderer: "dom-overlay",
        fallbackVisible: this.cityMovePreviewFallbackElement?.style.display !== "none",
        webgl: null
      },
      viewportPreview: {
        pendingFrame: Boolean(this.viewportPreviewFrame),
        requests: this.viewportPreviewRequests,
        coalesced: this.viewportPreviewCoalesced
      },
      navigationInput: this.getNavigationInputState(),
      dynamicMeshCache: {
        routesDirty: this.dynamicBuffersDirty.routes,
        tradeFlowsDirty: this.dynamicBuffersDirty.tradeFlows,
        riversDirty: this.dynamicBuffersDirty.rivers,
        selectionDirty: this.dynamicBuffersDirty.selection,
        routeBufferCamera: {...this.routeBufferCamera},
        routeDrawRanges: structuredClone(this.routeDrawRanges),
        riverBufferCamera: {...this.riverBufferCamera},
        routePreviewTransform: viewportBufferTransform(this.routeBufferCamera, this.camera),
        riverPreviewTransform: viewportBufferTransform(this.riverBufferCamera, this.camera)
      },
      webgl2: true
    };
  }

  getDisplayState() {
    const surfaceBinding = this.surfaceResourceOwner ? renderResourceBindingFromOwner(this.surfaceResourceOwner) : null;
    const boundaryDisplayIntent = surfaceBinding ? createPreparedDisplayIntent({
      binding: surfaceBinding,
      colorMode: this.colorMode,
      viewOptions: this.viewOptions
    }, surfaceBinding) : null;
    const smoothCellBorders = this.viewOptions.smoothCellBorders !== false;
    const gpuResidentBoundaryMode = Boolean(GPU_RESIDENT_COLOR_MODES[this.colorMode] && this.cellAttributeStore);
    const canonical = smoothCellBorders
      ? !gpuResidentBoundaryMode || (
        this.gpuResidentSmoothShoreSurfaceKey === boundaryDisplayIntent?.shoreSurfaceKey
        && this.shoreLineVertices === this.gpuResidentSmoothShoreLineVertices
      )
      : this.landCorrectionVertexCount === 0
        && this.waterCorrectionVertexCount === 0
        && this.landCoverVertexCount === 0
        && this.waterCoverVertexCount === 0
        && (!gpuResidentBoundaryMode || this.shoreLineVertices === this.gpuResidentHardShoreLineVertices);
    return {
      colorMode: this.colorMode,
      viewOptions: {...this.viewOptions},
      layerVisibility: {...this.layerVisibility},
      camera: {...this.camera},
      cellSurfaceMode: smoothCellBorders ? "visual-cells" : "hard-cells",
      boundaryLineMode: boundaryLineModeForOptions(this.viewOptions, this.cellVisualMesh, this.shoreVisualPaths),
      boundaryPresentation: {
        state: smoothCellBorders ? "smooth" : "hard",
        canonical,
        displayFingerprint: boundaryDisplayIntent?.fingerprint || "",
        shoreSurfaceKey: this.gpuResidentSmoothShoreSurfaceKey,
        surfaceRangeFingerprint: this.surfaceResourceOwner?.rangeFingerprint || "",
        correctionWordLength: this.surfaceResourceOwner?.correctionWordLength || 0,
        shoreLineVertexCount: this.shoreLineVertexCount,
        smoothShoreLineVertexCount: this.gpuResidentSmoothShoreLineVertices.length / 6,
        hardShoreLineVertexCount: this.gpuResidentHardShoreLineVertices.length / 6,
        binding: surfaceBinding
      }
    };
  }

  pickCellClientPoint(clientX, clientY) {
    if (!this.map) return null;
    const world = this.screenToWorld(clientX, clientY);
    if (isUndevelopedWorldPoint(this.map, world)) return buildUndevelopedPickResult(this.map, world, "outside-map");
    const result = pickGridCell(this.map, world.x, world.y);
    return result ? {...result, worldX: roundValue(world.x), worldY: roundValue(world.y)} : null;
  }

  pickClientPoint(clientX, clientY, {cycleCities = false, cellOnly = false} = {}) {
    if (!this.map) return null;
    if (this.retainedResourcePublishSuspended > 0 || this.retainedResourceState === "invalid") return null;
    assertRendererRetainedResourceBindings(this, {picking: true, overlay: true});
    if (cellOnly) return this.pickCellClientPoint(clientX, clientY);
    const labelHit = this.pickLabel(clientX, clientY);
    const label = labelHit?.kind === OBJECT_KIND.LABEL ? labelHit : null;
    const markerIcon = this.pickMarkerIcon(clientX, clientY);
    const militaryIcon = this.pickMilitaryIcon(clientX, clientY);
    const rect = this.canvas.getBoundingClientRect();
    const world = this.screenToWorld(clientX, clientY);
    if (isUndevelopedWorldPoint(this.map, world)) {
      this.lastObjectCandidateCount = 0;
      return buildUndevelopedPickResult(this.map, world, "outside-map");
    }
    const result = pickGridCell(this.map, world.x, world.y);
    if (!result) {
      this.lastObjectCandidateCount = 0;
      return buildUndevelopedPickResult(this.map, world, "no-cell", result?.candidates || 0);
    }
    const hasGridCell = Number.isInteger(result.gridCell) && result.gridCell >= 0;
    const cityPickOptions = {
      maxPickDistance: CITY_PICK_RADIUS_CSS_PX,
      distanceToCity: city => {
        const screen = this.worldToScreen(city.x, city.y, rect);
        return Math.hypot(clientX - rect.left - screen.x, clientY - rect.top - screen.y);
      }
    };
    const cityPickRadiusWorld = this.pickThresholdWorld(CITY_PICK_RADIUS_CSS_PX);
    let cityObject = null;
    if (this.layerVisibility.cities || this.layerVisibility.population) {
      cityObject = pickCity(this.map, this.objectPickingIndex, world.x, world.y, cityPickRadiusWorld, cityPickOptions);
    }
    // 岸边城镇的图标可跨越湖面，近景还可能压到相邻城名。只在实际图标范围内提高优先级。
    const icon = cityObject && this.layerVisibility.cities ? this.cityIconItemsById.get(String(cityObject.id)) : null;
    const iconBox = icon && this.overlayInteractionSuspended && (icon.visible || icon.buffered)
      ? cityIconBoxForItem(icon, this.worldToScreen(icon.x, icon.y, rect), displayedCityIconScale(this.camera.scale, icon))
      : icon?.box;
    const iconHit = iconBox && clientX - rect.left >= iconBox.left && clientX - rect.left <= iconBox.right
      && clientY - rect.top >= iconBox.top && clientY - rect.top <= iconBox.bottom;
    if (labelHit?.kind === OBJECT_KIND.CITY && !iconHit && cityObject?.id !== labelHit.id) cityObject = labelHit;
    if (cycleCities && cityObject?.overlapCandidateIds?.length > 1) {
      const key = `${result.gridCell}:${cityObject.overlapCandidateIds.join(",")}`;
      const index = this.cityPickCycle.key === key
        ? (this.cityPickCycle.index + 1) % cityObject.overlapCandidateIds.length
        : 0;
      this.cityPickCycle = {key, index};
      cityObject = pickCity(this.map, this.objectPickingIndex, world.x, world.y, cityPickRadiusWorld, {...cityPickOptions, cycleIndex: index});
    } else if (cycleCities) {
      this.cityPickCycle = {key: "", index: -1};
    }
    const marker = markerIcon || pickMarker(this.map, this.objectPickingIndex, world.x, world.y, this.pickThresholdWorld(8), item => isMarkerLayerVisible(item, this.layerVisibility));
    const military = militaryIcon || (this.layerVisibility.military !== false ? pickMilitary(this.map, this.objectPickingIndex, world.x, world.y, this.pickThresholdWorld(13)) : null);
    const highlightedConnector = this.pickHighlightedConnector(world.x, world.y, this.pickThresholdWorld(9));
    const tradeFlow = this.layerVisibility.tradeFlows
      ? this.pickTradeFlow(world.x, world.y, this.pickThresholdWorld(9))
      : highlightedConnector?.kind === OBJECT_KIND.TRADE_FLOW ? highlightedConnector : null;
    const diplomacyRelation = highlightedConnector?.kind === OBJECT_KIND.DIPLOMACY_RELATION ? highlightedConnector : null;
    const route = this.layerVisibility.routes ? pickRoute(this.map, this.objectPickingIndex, world.x, world.y, this.pickThresholdWorld(7)) : null;
    const river = this.layerVisibility.rivers
      ? pickRiver(this.map, this.objectPickingIndex, world.x, world.y, this.pickThresholdWorld(9), candidate => isRiverVisibleForRendering(this.map, candidate))
      : null;
    const riverControlPoint = pickRiverControlPoint(this.riverWaypointPreview, world.x, world.y, this.pickThresholdWorld(13));
    const lake = hasGridCell ? pickLakeObject(this.map, result) : null;
    const politicalObject = hasGridCell ? pickPoliticalObject(this.map, result, this.colorMode) : null;
    const riverOrRoute = route?.riverNavigation ? route : river || route;
    const labelObject = labelHit?.kind === OBJECT_KIND.CITY ? cityObject : labelHit;
    const object = militaryIcon || markerIcon || labelObject || diplomacyRelation || tradeFlow || (iconHit && cityObject) || lake || cityObject || marker || military || riverControlPoint || riverOrRoute || politicalObject;
    this.lastObjectCandidateCount = (labelHit ? 1 : 0) + (cityObject?.candidateCount || 0) + (marker?.candidateCount || 0) + (military?.candidateCount || 0) + (highlightedConnector?.candidateCount || tradeFlow?.candidateCount || 0) + (route?.candidateCount || 0) + (river?.candidateCount || 0) + (riverControlPoint ? 1 : 0) + (lake ? 1 : 0) + (politicalObject ? 1 : 0);
    const gridPackCellCount = Number.isInteger(result.gridCell)
      ? Number(this.gridCellDiagnostics.packCounts?.[result.gridCell] || 0)
      : 0;
    return result ? {...result, gridPackCellCount, label, cityObject, marker, military, tradeFlow, diplomacyRelation, route, river, riverControlPoint, lake, politicalObject, object, objectCandidates: this.lastObjectCandidateCount, worldX: roundValue(result.worldX), worldY: roundValue(result.worldY)} : null;
  }

  screenToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = 1 - ((clientY - rect.top) / rect.height) * 2;
    const mapX = (((ndcX - this.camera.offsetX) / this.camera.scale + 1) / 2) * this.map.metadata.graphWidth;
    const mapY = ((1 - (ndcY - this.camera.offsetY) / this.camera.scale) / 2) * this.map.metadata.graphHeight;
    return {x: mapX, y: mapY};
  }

  bindSeaRouteShore() {
    setSeaRouteShoreSurface(this.map, this.shoreVisualPaths, this.landCorrectionVertices, this.shorePathEnds?.landCorrections,
      this.waterCorrectionVertices, this.shorePathEnds?.waterCorrections);
  }

  // 用导出尺寸分片准备线层。临时缓冲只供这一次绘制使用，原视口不失效。
  async preparePngLines(camera, dimensions) {
    const {canvas, gl, map, layerVisibility, visualTheme} = this;
    const size = {width: dimensions?.width || canvas.width, height: dimensions?.height || canvas.height,
      clientWidth: canvas.clientWidth, clientHeight: canvas.clientHeight};
    const binding = currentRendererRenderCacheBinding(this);
    const current = () => !this.webGlContextLost && this.map === map && isCurrentRendererRenderCacheBinding(this, binding);
    const yieldToBrowser = async () => {
      await defaultRendererYield();
      if (!current()) throw new Error("地图已变化，请重新导出图片。");
    };
    this.bindSeaRouteShore();
    const route = layerVisibility.routes
      ? await buildRouteMeshVerticesAsync(map, camera, size, this.selection, this.objectHighlights, {yieldToBrowser}, visualTheme)
      : null;
    const river = layerVisibility.rivers ? await buildRiverMeshVerticesAsync(map, camera, size, {yieldToBrowser}) : null;
    await yieldToBrowser();
    const buffers = [];
    const dispose = () => buffers.splice(0).forEach(buffer => gl.deleteBuffer(buffer));
    const upload = (layer, fallback) => {
      if (!layer) return fallback;
      const buffer = gl.createBuffer();
      if (!buffer) throw new Error("无法绘制导出图片，请减小图片尺寸。");
      buffers.push(buffer);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, layer.vertices, gl.STREAM_DRAW);
      return buffer;
    };
    try {
      return {
        routeBuffer: upload(route, this.routeBuffer), riverBuffer: upload(river, this.riverBuffer),
        routeBufferCamera: camera, riverBufferCamera: camera, routeDrawRanges: route?.drawRanges,
        routeVertexCount: (route?.vertices.length || 0) / 6, riverVertexCount: (river?.vertices.length || 0) / 6,
        dispose
      };
    } catch (error) {
      dispose();
      throw error;
    }
  }

  updateRouteBuffer(binding = null) {
    const startedAt = performance.now();
    const event = this.beginPerformanceEvent("routeMesh", {mode: "sync"}, startedAt);
    try {
      this.bindSeaRouteShore();
      const camera = snapshotCamera(this.camera);
      const {vertices: routeVertices, stats, drawRanges} = buildRouteMeshVertices(this.map, camera, this.canvas, this.selection, this.objectHighlights, this.visualTheme);
      this.routeVertexCount = routeVertices.length / 6;
      this.routeDrawRanges = drawRanges;
      this.routeRenderStats = stats;
      const upload = this.recordBufferUpload("route-screen-mesh", () => {
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.routeBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, routeVertices, this.gl.DYNAMIC_DRAW);
      }, {bufferGroup: "route"});
      this.routeBufferCamera = snapshotViewportCamera(camera);
      adoptRenderCacheResourceBinding(this, "route", currentRendererRenderCacheBinding(this, binding));
      this.routeBuildMs = roundMs(performance.now() - startedAt);
      this.dynamicBuffersDirty.routes = false;
      this.completePerformanceEvent(event, {ms: this.routeBuildMs, uploadMs: upload.ms, vertexCount: this.routeVertexCount, aborted: false}, performance.now());
    } catch (error) {
      this.failPerformanceEvent(event, error, {ms: roundMs(performance.now() - startedAt)}, performance.now());
      throw error;
    }
  }

  async updateRouteBufferAsync({yieldToBrowser = () => Promise.resolve(), sliceMs = ROUTE_BUILD_SLICE_MS, shouldContinue = () => true, binding = null} = {}) {
    const startedAt = performance.now();
    const event = this.beginPerformanceEvent("routeMesh", {mode: "async", sliceMs}, startedAt);
    try {
      this.bindSeaRouteShore();
      const camera = snapshotCamera(this.camera);
      const resourceBinding = currentRendererRenderCacheBinding(this, binding);
      const selection = this.selection ? {...this.selection} : null;
      const objectHighlights = this.objectHighlights.map(item => ({...item}));
      const {vertices: routeVertices, stats, drawRanges} = await buildRouteMeshVerticesAsync(this.map, camera, this.canvas, selection, objectHighlights, {
        yieldToBrowser,
        sliceMs,
        shouldContinue
      }, this.visualTheme);
      if (stats.aborted || !shouldContinue() || !isCurrentRendererRenderCacheBinding(this, resourceBinding)) {
        this.cancelPerformanceEvent(event, stats.aborted ? "builder-aborted" : "viewport-superseded", {ms: roundMs(performance.now() - startedAt), aborted: Boolean(stats.aborted)}, performance.now());
        return false;
      }
      this.routeVertexCount = routeVertices.length / 6;
      this.routeDrawRanges = drawRanges;
      this.routeRenderStats = stats;
      const upload = this.recordBufferUpload("route-screen-mesh", () => {
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.routeBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, routeVertices, this.gl.DYNAMIC_DRAW);
      }, {bufferGroup: "route"});
      this.routeBufferCamera = snapshotViewportCamera(camera);
      adoptRenderCacheResourceBinding(this, "route", resourceBinding);
      this.routeBuildMs = roundMs(performance.now() - startedAt);
      this.dynamicBuffersDirty.routes = false;
      this.completePerformanceEvent(event, {ms: this.routeBuildMs, uploadMs: upload.ms, vertexCount: this.routeVertexCount, aborted: false}, performance.now());
      return true;
    } catch (error) {
      this.failPerformanceEvent(event, error, {ms: roundMs(performance.now() - startedAt)}, performance.now());
      throw error;
    }
  }

  scheduleRouteBufferRefresh({delayMs = 0} = {}) {
    const view = this.canvas.ownerDocument?.defaultView || globalThis;
    if (this.routeRefreshTimer) view.clearTimeout?.(this.routeRefreshTimer);
    const version = ++this.routeRefreshVersion;
    const map = this.map;
    this.dynamicBuffersDirty.routes = false;
    const setTimer = typeof view.setTimeout === "function" ? view.setTimeout.bind(view) : setTimeout;
    this.routeRefreshTimer = setTimer(async () => {
      this.routeRefreshTimer = 0;
      this.routeRefreshActiveVersion = version;
      const shouldContinue = () => this.routeRefreshVersion === version && this.map === map;
      try {
        const ready = await this.updateRouteBufferAsync({
          yieldToBrowser: () => this.yieldViewportCommitFrame(),
          sliceMs: ROUTE_BUILD_SLICE_MS,
          shouldContinue
        });
        if (!ready || !shouldContinue()) return;
        this.draw({updateDynamicBuffers: false, updateOverlay: false, drawDirtyDynamicBuffers: false});
      } catch (error) {
        if (shouldContinue()) {
          this.dynamicBuffersDirty.routes = true;
          throw error;
        }
      } finally {
        if (this.routeRefreshActiveVersion === version) this.routeRefreshActiveVersion = 0;
      }
    }, Math.max(0, Number(delayMs) || 0));
    return version;
  }

  cancelScheduledRouteBufferRefresh() {
    const view = this.canvas.ownerDocument?.defaultView || globalThis;
    if (this.routeRefreshTimer) view.clearTimeout?.(this.routeRefreshTimer);
    this.routeRefreshTimer = 0;
    this.routeRefreshActiveVersion = 0;
    this.routeRefreshVersion++;
  }

  clearRouteBuffer(binding = null) {
    this.routeVertexCount = 0;
    this.routeDrawRanges = emptyRouteDrawRanges();
    this.routeRenderStats = normalizeRouteRenderStats(emptyRouteRenderStats());
    this.recordBufferUpload("route-clear", () => {
      this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.routeBuffer);
      this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(), this.gl.DYNAMIC_DRAW);
    }, {bufferGroup: "route"});
    this.routeBufferCamera = snapshotViewportCamera(this.camera);
    adoptRenderCacheResourceBinding(this, "route", currentRendererRenderCacheBinding(this, binding));
    this.routeBuildMs = 0;
    this.dynamicBuffersDirty.routes = false;
  }

  clearTradeFlowBuffer(binding = null) {
    this.tradeFlowVertexCount = 0;
    this.tradeFlowPickItems = [];
    this.tradeFlowRenderStats = emptyTradeFlowRenderStats();
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.tradeFlowBuffer);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(), this.gl.DYNAMIC_DRAW);
    adoptRenderCacheResourceBinding(this, "tradeFlow", currentRendererRenderCacheBinding(this, binding));
    this.tradeFlowBuildMs = 0;
    this.dynamicBuffersDirty.tradeFlows = false;
  }

  updateTradeFlowBuffer(binding = null) {
    const startedAt = performance.now();
    const {vertices, stats, pickItems} = buildTradeFlowMeshVertices(this.map, this.camera, this.canvas);
    this.tradeFlowVertexCount = vertices.length / 6;
    this.tradeFlowPickItems = pickItems;
    this.tradeFlowRenderStats = stats;
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.tradeFlowBuffer);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, vertices, this.gl.DYNAMIC_DRAW);
    adoptRenderCacheResourceBinding(this, "tradeFlow", currentRendererRenderCacheBinding(this, binding));
    this.tradeFlowBuildMs = roundMs(performance.now() - startedAt);
    this.dynamicBuffersDirty.tradeFlows = false;
  }

  pickTradeFlow(worldX, worldY, maxDistance) {
    if (!this.tradeFlowPickItems.length) return null;
    assertRenderCacheResourceBindings(this, ["tradeFlow"]);
    let best = null;
    let candidateCount = 0;
    for (const item of this.tradeFlowPickItems) {
      candidateCount++;
      const distance = distanceToWorldSegment(worldX, worldY, item.from, item.to);
      if (distance > maxDistance || (best && distance >= best.distance)) continue;
      best = {
        kind: OBJECT_KIND.TRADE_FLOW,
        id: item.dealId,
        goodId: item.goodId,
        goodName: item.goodName,
        sellerType: item.sellerType,
        sellerId: item.sellerId,
        sellerName: item.sellerName,
        buyerType: item.buyerType,
        buyerId: item.buyerId,
        buyerName: item.buyerName,
        units: item.units,
        basePrice: item.basePrice,
        price: item.price,
        effectivePrice: item.effectivePrice,
        priceDelta: item.priceDelta,
        pricePressure: item.pricePressure,
        priceSignalLabel: item.priceSignalLabel,
        value: item.value,
        tradeDistance: item.tradeDistance,
        distanceCost: item.distanceCost,
        distanceMultiplier: item.distanceMultiplier,
        source: item.source,
        sourceLabel: item.sourceLabel,
        distance,
        candidateCount
      };
    }
    if (best) best.candidateCount = candidateCount;
    return best;
  }

  pickHighlightedConnector(worldX, worldY, maxDistance) {
    return pickCompositeConnector(this.map, [this.selection, ...this.objectHighlights], worldX, worldY, maxDistance);
  }

  updateRiverBuffer(binding = null) {
    const startedAt = performance.now();
    const event = this.beginPerformanceEvent("riverMesh", {mode: "sync"}, startedAt);
    try {
      const camera = snapshotCamera(this.camera);
      const {vertices, stats} = buildRiverMeshVertices(this.map, camera, this.canvas);
      this.riverVertexCount = vertices.length / 6;
      this.riverWidthStats = stats;
      const upload = this.recordBufferUpload("river-screen-mesh", () => {
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.riverBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, vertices, this.gl.DYNAMIC_DRAW);
      }, {bufferGroup: "river"});
      this.riverBufferCamera = snapshotViewportCamera(camera);
      adoptRenderCacheResourceBinding(this, "river", currentRendererRenderCacheBinding(this, binding));
      this.riverBuildMs = roundMs(performance.now() - startedAt);
      this.dynamicBuffersDirty.rivers = false;
      this.completePerformanceEvent(event, {ms: this.riverBuildMs, uploadMs: upload.ms, vertexCount: this.riverVertexCount, aborted: false}, performance.now());
    } catch (error) {
      this.failPerformanceEvent(event, error, {ms: roundMs(performance.now() - startedAt)}, performance.now());
      throw error;
    }
  }

  async updateRiverBufferAsync({yieldToBrowser = () => Promise.resolve(), sliceMs = RIVER_BUILD_SLICE_MS, shouldContinue = () => true, binding = null} = {}) {
    const startedAt = performance.now();
    const event = this.beginPerformanceEvent("riverMesh", {mode: "async", sliceMs}, startedAt);
    try {
      const camera = snapshotCamera(this.camera);
      const resourceBinding = currentRendererRenderCacheBinding(this, binding);
      const {vertices, stats} = await buildRiverMeshVerticesAsync(this.map, camera, this.canvas, {
        yieldToBrowser,
        sliceMs,
        shouldContinue
      });
      if (stats.aborted || !shouldContinue() || !isCurrentRendererRenderCacheBinding(this, resourceBinding)) {
        this.cancelPerformanceEvent(event, stats.aborted ? "builder-aborted" : "viewport-superseded", {ms: roundMs(performance.now() - startedAt), aborted: Boolean(stats.aborted)}, performance.now());
        return false;
      }
      this.riverVertexCount = vertices.length / 6;
      this.riverWidthStats = stats;
      const upload = this.recordBufferUpload("river-screen-mesh", () => {
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.riverBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, vertices, this.gl.DYNAMIC_DRAW);
      }, {bufferGroup: "river"});
      this.riverBufferCamera = snapshotViewportCamera(camera);
      adoptRenderCacheResourceBinding(this, "river", resourceBinding);
      this.riverBuildMs = roundMs(performance.now() - startedAt);
      this.dynamicBuffersDirty.rivers = false;
      this.completePerformanceEvent(event, {ms: this.riverBuildMs, uploadMs: upload.ms, vertexCount: this.riverVertexCount, aborted: false}, performance.now());
      return true;
    } catch (error) {
      this.failPerformanceEvent(event, error, {ms: roundMs(performance.now() - startedAt)}, performance.now());
      throw error;
    }
  }

  updateSelectionBuffer(binding = null) {
    const startedAt = performance.now();
    const event = this.beginPerformanceEvent("selectionMesh", {mode: "sync"}, startedAt);
    try {
      const {vertices: selectionVertices, drawRanges} = buildSelectionMeshBundle(this.map, this.camera, this.canvas, this.selection, this.locateFlash, this.objectHighlights, this.riverWaypointPreview, usesCellIdentitySurface(this));
      this.selectionVertexCount = selectionVertices.length / 6;
      this.selectionDrawRanges = drawRanges;
      const upload = this.recordBufferUpload("selection-screen-mesh", () => {
        this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.selectionBuffer);
        this.gl.bufferData(this.gl.ARRAY_BUFFER, selectionVertices, this.gl.DYNAMIC_DRAW);
      }, {bufferGroup: "selection"});
      adoptRenderCacheResourceBinding(this, "selection", currentRendererRenderCacheBinding(this, binding));
      this.selectionBuildMs = roundMs(performance.now() - startedAt);
      this.dynamicBuffersDirty.selection = false;
      this.completePerformanceEvent(event, {ms: this.selectionBuildMs, uploadMs: upload.ms, vertexCount: this.selectionVertexCount}, performance.now());
    } catch (error) {
      this.failPerformanceEvent(event, error, {ms: roundMs(performance.now() - startedAt)}, performance.now());
      throw error;
    }
  }

  pickThresholdWorld(pixels) {
    const rect = this.canvas.getBoundingClientRect();
    const worldPerPixelX = this.map.metadata.graphWidth / Math.max(1, rect.width * this.camera.scale);
    const worldPerPixelY = this.map.metadata.graphHeight / Math.max(1, rect.height * this.camera.scale);
    return Math.max(worldPerPixelX, worldPerPixelY) * pixels;
  }

  setSelection(object, {draw = true} = {}) {
    const previous = this.selection;
    const next = object || null;
    if (sameSelectionTarget(previous, next)) {
      const sameReference = previous === next;
      this.selection = next;
      if (!sameReference && !this.overlayInteractionSuspended) this.dynamicBuffersDirty.selection = true;
      if (draw && this.dynamicBuffersDirty.selection && !this.overlayInteractionSuspended) {
        this.draw();
        return true;
      }
      return false;
    }
    this.selection = next;
    this.dynamicBuffersDirty.selection = true;
    if (previous?.kind === OBJECT_KIND.ROUTE || this.selection?.kind === OBJECT_KIND.ROUTE) {
      this.dynamicBuffersDirty.routes = true;
    }
    if (!draw) return true;
    if (this.overlayInteractionSuspended) {
      return true;
    }
    // A city-to-city switch reuses the same pipeline. Let the next regular draw poll GL errors.
    const switchingCities = previous?.kind === OBJECT_KIND.CITY && next?.kind === OBJECT_KIND.CITY;
    this.draw({checkGlError: !switchingCities});
    return true;
  }

  setObjectHighlights(objects, {draw = true} = {}) {
    const previous = this.objectHighlights;
    const next = deduplicateObjectHighlights(objects);
    this.objectHighlights = next;
    this.dynamicBuffersDirty.selection = true;
    if (!sameRouteHighlightMembership(previous, next)) this.dynamicBuffersDirty.routes = true;
    if (!draw) return;
    this.draw();
  }

  clearObjectHighlights(options = {}) {
    this.setObjectHighlights([], options);
  }

  refreshRelocatedCities(cityIds, {draw = true, routeIds = [], binding = null} = {}) {
    if (!this.map) return {updated: 0};
    assertRendererRetainedResourceBindings(this, {picking: true, overlay: true});
    const ids = [...new Set((Array.isArray(cityIds) ? cityIds : [cityIds]).map(Number).filter(Number.isInteger))];
    const iconChanges = [];
    const rect = this.canvas.getBoundingClientRect();
    let updated = 0;
    for (const cityId of ids) {
      const city = (this.map.settlements?.cities || []).find(item => Number(item?.id) === cityId && !item.removed);
      if (!city) continue;
      const icon = this.cityIconItemsById?.get(String(cityId));
      const previousPoint = icon ? {x: icon.x, y: icon.y} : null;
      if (icon) {
        icon.x = Number(city.x);
        icon.y = Number(city.y);
        icon.roles = cityRoleKeys(city);
        iconChanges.push({id: cityId, x: icon.x, y: icon.y, roles: icon.roles});
      }
      for (const label of this.labelItems) {
        if (label.targetKind !== LABEL_TARGET_KIND.CITY || Number(label.targetId) !== cityId) continue;
        label.x = Number(city.x);
        label.y = Number(city.y);
        const screen = this.worldToScreen(label.x, label.y, rect);
        applyFixedScreenLabelPlacement(label.node, screen, overlayLabelAnchor(this, label, screen, this.camera.scale));
      }
      relocateCityInPickingIndex(this.objectPickingIndex, city, previousPoint);
      updated++;
    }
    if (iconChanges.length) {
      this.cityIconLayer.updateInstanceStates(iconChanges, {nowMs: performance.now()});
      this.updateCityIconSpacing(rect, true);
    }
    refreshRoutesInPickingIndex(this.objectPickingIndex, this.map.settlements?.routes || [], routeIds);
    if (binding) {
      adoptObjectPickingResourceBinding(this, binding);
      adoptOverlayLabelResourceBinding(this, binding);
    }
    if (this.dynamicBuffersDirty.routes && this.layerVisibility.routes) {
      if (routeIds.length) this.scheduleRouteBufferRefresh();
      else this.dynamicBuffersDirty.routes = false;
    }
    if (this.dynamicBuffersDirty.selection) this.updateSelectionBuffer();
    if (draw) this.draw({updateDynamicBuffers: false, updateOverlay: false, drawDirtyDynamicBuffers: false});
    return {updated};
  }

  setCityMovePreview(preview, {draw = true} = {}) {
    const point = preview?.target?.point;
    const cityId = Number(preview?.city?.id);
    const source = this.cityIconItemsById?.get(String(cityId));
    const active = Boolean(preview?.valid && source && Number.isFinite(Number(point?.[0])) && Number.isFinite(Number(point?.[1])));
    this.cityMovePreview = active ? {
      cityId,
      phase: preview.phase || "fast",
      target: {gridCell: preview.target.gridCell, packCell: preview.target.packCell, x: Number(point[0]), y: Number(point[1])}
    } : null;
    this.cityMovePreviewFallbackElement.style.display = active ? "block" : "none";
    if (draw && this.map) this.drawCityMovePreview();
    return this.cityMovePreview ? {...this.cityMovePreview, target: {...this.cityMovePreview.target}} : null;
  }

  drawCityMovePreview() {
    this.updateCityMovePreviewFallback();
  }

  updateCityMovePreviewFallback() {
    const element = this.cityMovePreviewFallbackElement;
    if (!element) return false;
    if (!this.cityMovePreview || this.layerVisibility.cities === false) {
      element.style.display = "none";
      return false;
    }
    const {cssWidth: width, cssHeight: height} = this.canvasSize;
    const screen = this.worldToScreen(this.cityMovePreview.target.x, this.cityMovePreview.target.y, {width, height});
    const ready = this.cityMovePreview.phase === "ready";
    element.style.width = ready ? "36px" : "18px";
    element.style.height = ready ? "36px" : "18px";
    element.style.background = ready ? "rgba(205, 105, 72, 0.28)" : "rgba(205, 105, 72, 0.82)";
    element.style.boxShadow = ready ? "0 0 0 3px rgba(205, 105, 72, 0.42)" : "none";
    element.style.transform = `translate3d(${screen.x}px, ${screen.y}px, 0) translate(-50%, -50%)`;
    element.style.display = "block";
    return true;
  }

  activateCityMovePreviewFallback({contextLost = false, draw = true} = {}) {
    this.cityMovePreviewGl = null;
    this.cityMovePreviewLayer = null;
    if (draw) this.updateCityMovePreviewFallback();
    return true;
  }

  clearCityMovePreview(options = {}) {
    return this.setCityMovePreview(null, options);
  }

  setRiverWaypointPreview(preview, {draw = true} = {}) {
    const candidate = preview?.candidatePoint;
    this.riverWaypointPreview = preview?.valid || (Number.isFinite(Number(candidate?.[0])) && Number.isFinite(Number(candidate?.[1]))) ? preview : null;
    this.riverWaypointPreviewRevision++;
    this.dynamicBuffersDirty.selection = true;
    if (draw) this.draw();
  }

  clearRiverWaypointPreview(options = {}) {
    this.setRiverWaypointPreview(null, options);
  }

  setHeightTransformPreview(changes, {draw = true} = {}) {
    const startedAt = performance.now();
    const {vertices, stats} = buildHeightTransformPreviewMesh(this.map, changes);
    this.heightTransformPreviewVertexCount = vertices.length / 6;
    this.heightTransformPreviewStats = stats;
    this.heightTransformPreviewBuildMs = roundMs(performance.now() - startedAt);
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.heightTransformPreviewBuffer);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, vertices, this.gl.DYNAMIC_DRAW);
    if (draw) this.draw();
    return {...stats, buildMs: this.heightTransformPreviewBuildMs};
  }

  clearHeightTransformPreview(options = {}) {
    if (!this.heightTransformPreviewVertexCount && !this.heightTransformPreviewStats.cells) {
      return {...this.heightTransformPreviewStats, buildMs: this.heightTransformPreviewBuildMs};
    }
    return this.setHeightTransformPreview([], options);
  }

  setHeightCellSelection(cellIds, {draw = true, weights = null} = {}) {
    const startedAt = performance.now();
    const {vertices, stats} = buildHeightCellSelectionMesh(this.map, cellIds, weights);
    this.heightCellSelectionVertexCount = vertices.length / 6;
    this.heightCellSelectionStats = stats;
    this.heightCellSelectionBuildMs = roundMs(performance.now() - startedAt);
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.heightCellSelectionBuffer);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, vertices, this.gl.DYNAMIC_DRAW);
    if (draw) this.draw();
    return {...stats, buildMs: this.heightCellSelectionBuildMs};
  }

  clearHeightCellSelection(options = {}) {
    if (!this.heightCellSelectionVertexCount && !this.heightCellSelectionStats.cells) {
      return {...this.heightCellSelectionStats, buildMs: this.heightCellSelectionBuildMs};
    }
    return this.setHeightCellSelection([], options);
  }

  invalidateDynamicBuffers(parts = {}) {
    if (parts.viewport) this.markViewportBuffersDirty();
    if (parts.routes) this.dynamicBuffersDirty.routes = true;
    if (parts.tradeFlows) this.clearTradeFlowBuffer();
    if (parts.rivers) this.dynamicBuffersDirty.rivers = true;
    if (parts.selection) this.dynamicBuffersDirty.selection = true;
  }

  markViewportBuffersDirty() {
    this.dynamicBuffersDirty.routes = true;
    this.dynamicBuffersDirty.tradeFlows = false;
    this.dynamicBuffersDirty.rivers = true;
    this.dynamicBuffersDirty.selection = true;
  }

  markAllDynamicBuffersDirty() {
    this.dynamicBuffersDirty.routes = true;
    this.dynamicBuffersDirty.tradeFlows = false;
    this.dynamicBuffersDirty.rivers = true;
    this.dynamicBuffersDirty.selection = true;
  }

  requestViewportPreview(interaction = null) {
    if (!this.map) return;
    this.viewportPreviewRequests += 1;
    this.prepareViewportPreview(interaction?.kind);
    if (this.viewportPreviewFrame) {
      this.viewportPreviewCoalesced += 1;
      return;
    }
    const view = this.canvas.ownerDocument?.defaultView || globalThis;
    const requestFrame = typeof view.requestAnimationFrame === "function"
      ? view.requestAnimationFrame.bind(view)
      : callback => setTimeout(callback, 0);
    this.viewportPreviewFrame = requestFrame(() => {
      this.viewportPreviewFrame = 0;
      this.flushViewportPreview();
    });
  }

  drawViewportPreview() {
    if (!this.map) return;
    const view = this.canvas.ownerDocument?.defaultView || globalThis;
    if (this.viewportPreviewFrame) {
      if (typeof view.cancelAnimationFrame === "function") view.cancelAnimationFrame(this.viewportPreviewFrame);
      else if (typeof view.clearTimeout === "function") view.clearTimeout(this.viewportPreviewFrame);
      this.viewportPreviewFrame = 0;
    }
    this.viewportPreviewRequests += 1;
    this.prepareViewportPreview();
    this.flushViewportPreview();
  }

  prepareViewportPreview(interactionKind = null) {
    if (this.workerRenderInstallSuspended > 0) {
      this.workerRenderInstallViewportChanged = true;
      this.workerRenderInstallPendingDraw = true;
      this.viewportCommitVersion += 1;
      this.markViewportBuffersDirty();
      return;
    }
    const committedScale = Number(this.overlayCommittedCamera?.scale ?? this.camera.scale);
    const nextKind = interactionKind || (Math.abs(this.camera.scale - committedScale) < 0.000001 ? "pan" : "zoom");
    if (!this.overlayInteractionSuspended) this.viewportInteractionKind = nextKind;
    else if (nextKind === "zoom") this.viewportInteractionKind = "zoom";
    this.viewportCommitVersion += 1;
    this.suspendOverlayForInteraction();
    this.markViewportBuffersDirty();
    if (!this.viewportPointerInteractionKind) {
      this.scheduleViewportCommit({delayMs: nextKind === "zoom" ? 180 : 120});
    }
  }

  beginViewportPointerInteraction(interaction = null) {
    if (interaction?.kind !== "pan" && interaction?.kind !== "city-move") return;
    if (interaction.kind === "city-move" && (!this.overlayInteractionSuspended || this.viewportPointerInteractionKind)) return;
    this.viewportPointerInteractionKind = interaction.kind;
    if (this.workerRenderInstallSuspended > 0) {
      this.workerRenderInstallViewportChanged = true;
      this.viewportCommitVersion += 1;
      return;
    }
    const view = this.canvas.ownerDocument?.defaultView || globalThis;
    if (this.viewportCommitTimer && typeof view.clearTimeout === "function") {
      view.clearTimeout(this.viewportCommitTimer);
      this.viewportCommitTimer = 0;
      if (this.viewportCommitEvent) {
        this.cancelPerformanceEvent(this.viewportCommitEvent, "pointer-interaction", {version: this.viewportCommitEvent.details.version}, performance.now());
        this.viewportCommitEvent = null;
      }
    }
    if (this.overlayInteractionSuspended) this.viewportCommitVersion += 1;
  }

  endViewportPointerInteraction(interaction = null) {
    if (!interaction?.kind || interaction.kind !== this.viewportPointerInteractionKind) return;
    this.viewportPointerInteractionKind = null;
    if (this.workerRenderInstallSuspended > 0) {
      this.workerRenderInstallViewportChanged = true;
      return;
    }
    if (this.overlayInteractionSuspended) this.scheduleViewportCommit({delayMs: 24});
  }

  flushViewportPreview() {
    if (!this.map) return;
    const startedAt = performance.now();
    const event = this.beginPerformanceEvent("viewportPreview", {
      version: this.viewportCommitVersion,
      requests: this.viewportPreviewRequests,
      coalesced: this.viewportPreviewCoalesced
    }, startedAt);
    try {
      this.updateOverlayPreviewTransform();
      this.draw({updateDynamicBuffers: false, updateOverlay: false, drawDirtyDynamicBuffers: false, viewportPreview: true});
      this.onViewChange({phase: "preview"});
      this.completePerformanceEvent(event, {
        version: this.viewportCommitVersion,
        requests: this.viewportPreviewRequests,
        coalesced: this.viewportPreviewCoalesced,
        overlayTransform: {...this.overlayPreviewTransform}
      }, performance.now());
    } catch (error) {
      this.failPerformanceEvent(event, error, {version: this.viewportCommitVersion}, performance.now());
      throw error;
    }
  }

  suspendOverlayForInteraction() {
    if (this.overlayInteractionSuspended) return;
    this.overlayInteractionSuspended = true;
    // 通用 class 选择器会让整棵标签树失效，仅变换两个容器自身。
    this.overlay?.setAttribute("data-viewport-preview", "");
    this.measurementSvg?.setAttribute("data-viewport-preview", "");
  }

  resumeOverlayAfterInteraction() {
    if (!this.overlayInteractionSuspended) return;
    this.overlayInteractionSuspended = false;
    this.overlay?.removeAttribute("data-viewport-preview");
    this.measurementSvg?.removeAttribute("data-viewport-preview");
    this.overlay?.style.removeProperty("transform");
    this.measurementSvg?.style.removeProperty("transform");
    this.stage?.style.removeProperty("--map-interaction-inverse-scale");
    this.stage?.style.removeProperty("--state-label-preview-opacity");
    this.overlayPreviewTransform = {scale: 1, translateX: 0, translateY: 0};
  }

  updateOverlayPreviewTransform() {
    if (!this.overlayInteractionSuspended || !this.stage) return;
    const from = this.overlayCommittedCamera || snapshotViewportCamera(this.camera);
    const to = this.camera;
    const width = Math.max(1, Number(this.canvasSize?.cssWidth) || 1);
    const height = Math.max(1, Number(this.canvasSize?.cssHeight) || 1);
    const scale = to.scale / Math.max(0.000001, from.scale);
    const translateX = width * 0.5 * (1 - scale + to.offsetX - scale * from.offsetX);
    const translateY = height * 0.5 * (1 - scale - to.offsetY + scale * from.offsetY);
    const previous = this.overlayPreviewTransform;
    const preview = {
      scale: roundTransformScale(scale),
      translateX: snapCssPixel(translateX, this.canvasSize?.pixelRatio),
      translateY: snapCssPixel(translateY, this.canvasSize?.pixelRatio)
    };
    if (previous.scale === preview.scale && previous.translateX === preview.translateX && previous.translateY === preview.translateY) return;
    this.overlayPreviewTransform = preview;
    // 位移只属于两个容器。继承到每个标签的自定义属性只在缩放时更新。
    const matrix = `matrix(${preview.scale}, 0, 0, ${preview.scale}, ${preview.translateX}, ${preview.translateY})`;
    if (this.overlay) this.overlay.style.transform = matrix;
    if (this.measurementSvg) this.measurementSvg.style.transform = matrix;
    if (previous.scale !== preview.scale) {
      this.stage.style.setProperty("--map-interaction-inverse-scale", String(roundTransformScale(1 / Math.max(0.000001, preview.scale))));
      this.stage.style.setProperty("--state-label-preview-opacity", String(stateLabelScaleBehavior(to.scale).opacity));
    }
  }

  scheduleViewportCommit({delayMs = 120} = {}) {
    if (this.workerRenderInstallSuspended > 0) {
      this.workerRenderInstallViewportChanged = true;
      this.workerRenderInstallPendingDraw = true;
      return this.viewportCommitVersion;
    }
    const view = this.canvas.ownerDocument?.defaultView || globalThis;
    if (this.viewportCommitTimer && typeof view.clearTimeout === "function") {
      view.clearTimeout(this.viewportCommitTimer);
      this.viewportCommitTimer = 0;
    }
    if (this.viewportCommitEvent) this.cancelPerformanceEvent(this.viewportCommitEvent, "superseded", {version: this.viewportCommitEvent.details.version}, performance.now());
    const setTimer = typeof view.setTimeout === "function" ? view.setTimeout.bind(view) : setTimeout;
    const version = this.viewportCommitVersion;
    const event = this.queuePerformanceEvent("viewportCommit", {version, delayMs}, performance.now());
    this.viewportCommitEvent = event;
    try {
      this.viewportCommitTimer = setTimer(() => {
        this.viewportCommitTimer = 0;
        this.startQueuedPerformanceEvent(event, performance.now());
        void this.commitViewportAfterInteraction(version, event);
      }, delayMs);
    } catch (error) {
      this.viewportCommitTimer = 0;
      if (this.viewportCommitEvent === event) this.viewportCommitEvent = null;
      this.failPerformanceEvent(event, error, {version, phase: "timer-install"}, performance.now());
      throw error;
    }
  }

  async commitViewportAfterInteraction(version, scheduledEvent = null) {
    const event = scheduledEvent || this.beginPerformanceEvent("viewportCommit", {version, delayMs: 0}, performance.now());
    if (this.workerRenderInstallSuspended > 0) {
      this.workerRenderInstallViewportChanged = true;
      this.cancelPerformanceEvent(event, "worker-render-install", {version}, performance.now());
      if (this.viewportCommitEvent === event) this.viewportCommitEvent = null;
      return false;
    }
    if (!this.map) {
      this.cancelPerformanceEvent(event, "map-unavailable", {version}, performance.now());
      if (this.viewportCommitEvent === event) this.viewportCommitEvent = null;
      this.resumeOverlayAfterInteraction();
      return;
    }
    const resourceBinding = currentRendererRenderCacheBinding(this);
    const shouldContinue = () => this.viewportCommitVersion === version
      && isCurrentRendererRenderCacheBinding(this, resourceBinding);
    try {
      const rebuilt = await this.rebuildViewportDynamicBuffersAsync(shouldContinue);
      if (!rebuilt || !shouldContinue()) {
        this.cancelPerformanceEvent(event, "superseded", {version}, performance.now());
        return;
      }
      this.resumeOverlayAfterInteraction();
      this.draw({updateDynamicBuffers: false});
      this.overlayCommittedCamera = snapshotViewportCamera(this.camera);
      this.onViewChange({phase: "commit"});
      if (this.locateFlash && !this.locateFlashFrame) this.animateLocateFlash();
      this.completePerformanceEvent(event, {version}, performance.now());
    } catch (error) {
      this.failPerformanceEvent(event, error, {version}, performance.now());
      throw error;
    } finally {
      if (this.viewportCommitEvent === event) this.viewportCommitEvent = null;
      if (this.viewportCommitVersion === version) this.viewportInteractionKind = null;
    }
  }

  async rebuildViewportDynamicBuffersAsync(shouldContinue) {
    if (!this.map) return false;
    if (!shouldContinue()) return false;
    const view = this.canvas.ownerDocument?.defaultView || globalThis;
    const clock = view.performance || performance;
    const started = clock.now();
    let frameStart = started;
    const yieldToBrowser = async () => {
      // 连续的 scheduler.yield 可能在同一个显示帧内全部恢复。给浏览器机会先呈现已平移的画面。
      if (clock.now() - frameStart >= 10 && view.document?.visibilityState === "visible"
        && typeof view.requestAnimationFrame === "function" && typeof view.scheduler?.yield === "function") {
        await this.yieldViewportPaint(view);
        frameStart = clock.now();
      }
      await this.yieldViewportCommitFrame();
    };
    if (this.dynamicBuffersDirty.routes && this.layerVisibility.routes) {
      const routesReady = await this.updateRouteBufferAsync({
        yieldToBrowser,
        sliceMs: ROUTE_BUILD_SLICE_MS,
        shouldContinue
      });
      if (!routesReady || !shouldContinue()) return false;
      await this.yieldViewportCommitFrame();
    }
    if (!shouldContinue()) return false;
    if (this.dynamicBuffersDirty.rivers && this.layerVisibility.rivers) {
      const riversReady = await this.updateRiverBufferAsync({
        yieldToBrowser,
        sliceMs: RIVER_BUILD_SLICE_MS,
        shouldContinue
      });
      if (!riversReady || !shouldContinue()) return false;
      await this.yieldViewportCommitFrame();
    }
    if (!shouldContinue()) return false;
    // 长距离平移的最后一片路河计算不能和文字重排、样式计算挤在同一帧。
    if (this.viewportInteractionKind === "pan" && clock.now() - started >= 10 && view.document?.visibilityState === "visible") {
      // 先算密集省名的位置，下一帧提交前仍由排版器核对实际归属、视野和障碍。
      if (this.visibleProvinceLabelCount >= 20 && !stateLabelScaleBehavior(this.camera.scale).visible
        && !hasManualLabelPriorities(this.map)
        && !this.labelItems.some(item => item.targetKind !== LABEL_TARGET_KIND.STATE && (item.manualPath || item.layout?.locked || item.rotation))) {
        this.updateLabels({preparePan: true});
      }
      await this.yieldViewportPaint(view);
      if (!shouldContinue()) return false;
      if (typeof view.scheduler?.yield === "function") await view.scheduler.yield();
      if (!shouldContinue()) return false;
    }
    if (this.dynamicBuffersDirty.selection) {
      this.updateSelectionBuffer();
      if (!shouldContinue()) return false;
    }
    return true;
  }

  async yieldViewportPaint(view) {
    if (view.document?.visibilityState !== "visible" || typeof view.requestAnimationFrame !== "function") return;
    await new Promise(resolve => {
      const finish = () => {
        view.document.removeEventListener?.("visibilitychange", finish);
        resolve();
      };
      view.document.addEventListener?.("visibilitychange", finish, {once: true});
      view.requestAnimationFrame(finish);
    });
  }

  async yieldViewportCommitFrame() {
    const view = this.canvas.ownerDocument?.defaultView || globalThis;
    // 顶点构建切片只需交还主线程，不必让每个 5ms 切片独占一个显示帧。
    if (typeof view.scheduler?.yield === "function") {
      await view.scheduler.yield();
      return;
    }
    if (typeof view.requestAnimationFrame === "function") {
      await new Promise(resolve => view.requestAnimationFrame(() => resolve()));
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 0));
  }

  canLocateObject(object) {
    const bounds = getObjectBounds(this.map, object);
    return Boolean(bounds && Object.values(bounds).every(value => typeof value !== "number" || Number.isFinite(value)));
  }

  locateObject(object, options = {}) {
    const bounds = getObjectBounds(this.map, object);
    if (!bounds) {
      this.locateStatus = "not found";
      return false;
    }

    const padding = options.padding ?? 0.22;
    const minScale = options.minScale ?? defaultLocateMinScale(object);
    const maxScale = options.maxScale ?? 18;
    const boundsWidth = Math.max(1, bounds.maxX - bounds.minX);
    const boundsHeight = Math.max(1, bounds.maxY - bounds.minY);
    const ndcWidth = (boundsWidth / this.map.metadata.graphWidth) * 2;
    const ndcHeight = (boundsHeight / this.map.metadata.graphHeight) * 2;
    const available = 2 * (1 - padding);
    const area = visibleLocateArea(this.canvas);
    const fit = isPointObjectKind(object.kind) ? {width: 1, height: 1} : area;
    const nextScale = clamp(available * Math.min(fit.width / ndcWidth, fit.height / ndcHeight), minScale, maxScale);
    const focus = object.kind === OBJECT_KIND.ZONE ? selectionPoint(this.map, object) : null;
    const centerX = focus?.x ?? (bounds.minX + bounds.maxX) / 2;
    const centerY = focus?.y ?? (bounds.minY + bounds.maxY) / 2;
    const [ndcX, ndcY] = worldToNdcPoint(createRenderContext(this.map), [centerX, centerY]);

    this.camera.scale = nextScale;
    this.camera.offsetX = area.offsetX - ndcX * nextScale;
    this.camera.offsetY = area.offsetY - ndcY * nextScale;
    this.locateStatus = `${object.kind} #${object.id}`;
    this.startLocateFlash(object, {deferAnimation: true});
    this.setSelection(object, {draw: false});
    this.drawViewportPreview();
    return true;
  }

  locateBounds(bounds, options = {}) {
    if (!this.map || !bounds) {
      this.locateStatus = "not found";
      return false;
    }

    const padding = options.padding ?? 0.22;
    const minScale = options.minScale ?? 1.4;
    const maxScale = options.maxScale ?? 18;
    const boundsWidth = Math.max(1, Number(bounds.maxX) - Number(bounds.minX));
    const boundsHeight = Math.max(1, Number(bounds.maxY) - Number(bounds.minY));
    const ndcWidth = (boundsWidth / this.map.metadata.graphWidth) * 2;
    const ndcHeight = (boundsHeight / this.map.metadata.graphHeight) * 2;
    const available = 2 * (1 - padding);
    const area = visibleLocateArea(this.canvas);
    const nextScale = clamp(available * Math.min(area.width / ndcWidth, area.height / ndcHeight), minScale, maxScale);
    const centerX = (Number(bounds.minX) + Number(bounds.maxX)) / 2;
    const centerY = (Number(bounds.minY) + Number(bounds.maxY)) / 2;
    const [ndcX, ndcY] = worldToNdcPoint(createRenderContext(this.map), [centerX, centerY]);

    this.camera.scale = nextScale;
    this.camera.offsetX = area.offsetX - ndcX * nextScale;
    this.camera.offsetY = area.offsetY - ndcY * nextScale;
    this.locateStatus = options.status || "bounds";
    this.drawViewportPreview();
    return true;
  }

  startLocateFlash(object, {deferAnimation = false} = {}) {
    this.locateFlash = {
      kind: object.kind,
      id: object.id,
      until: performance.now() + 2600,
      phase: -1
    };
    this.dynamicBuffersDirty.selection = true;
    if (deferAnimation && this.locateFlashFrame) {
      const view = this.canvas.ownerDocument?.defaultView || globalThis;
      if (typeof view.cancelAnimationFrame === "function") view.cancelAnimationFrame(this.locateFlashFrame);
      this.locateFlashFrame = 0;
    }
    if (deferAnimation) return;
    if (!this.locateFlashFrame) this.animateLocateFlash();
  }

  animateLocateFlash() {
    if (this.overlayInteractionSuspended) {
      this.locateFlashFrame = requestAnimationFrame(() => this.animateLocateFlash());
      return;
    }
    if (!this.locateFlash || performance.now() > this.locateFlash.until) {
      this.locateFlash = null;
      this.locateFlashFrame = 0;
      this.dynamicBuffersDirty.selection = true;
      this.draw({updateOverlay: false});
      this.onViewChange({phase: "commit"});
      return;
    }
    const phase = Math.floor((this.locateFlash.until - performance.now()) / 180);
    if (phase !== this.locateFlash.phase) {
      this.locateFlash.phase = phase;
      this.dynamicBuffersDirty.selection = true;
      this.draw({updateOverlay: false});
    }
    this.locateFlashFrame = requestAnimationFrame(() => this.animateLocateFlash());
  }

  async prepareOverlayBundleFromDescriptors(map, descriptors, {
    signal = null, isCurrent = null, yieldToMain = defaultRendererYield, budgetMs = 6, retainUnchangedIcons = false,
    onProgress = null, unitPreferences = null, prewarmStateLabels = false, stateLabelScale = this.camera.scale
  } = {}) {
    if (!this.overlay) return emptyPreparedOverlayBundle();
    const gate = createRendererChunkGate({signal, isCurrent, yieldToMain, budgetMs, onProgress});
    const frozenUnitPreferences = normalizeUnitPreferences(unitPreferences || this.unitPreferences);
    const documentRef = this.overlay.ownerDocument || document;
    const fragment = documentRef.createDocumentFragment();
    const markerSources = getMarkerIconItems(map);
    const militarySources = getMilitaryIconItems(map, frozenUnitPreferences);
    const retainedIconStart = retainUnchangedIcons && this.map === map
      && reusableIconNodes(this.overlay, markerSources, this.markerIconItems)
      && reusableIconNodes(this.overlay, militarySources, this.militaryIconItems)
      && (this.markerIconItems[0]?.node || this.militaryIconItems[0]?.node);
    // 只在旧节点仍按描述顺序连续排列时原位替换。带自定义顺序的覆盖层可以回退整批安装。
    const retainedLabelSlots = retainedIconStart && this.labelItems.length === descriptors?.length
      && this.labelItems.every(({node}, i, items) => node.parentNode === this.overlay
        && node.nextSibling === (items[i + 1]?.node || retainedIconStart)) && this.labelItems;
    const labels = [];
    for (let index = 0; index < (descriptors || []).length; index++) {
      const item = descriptors[index];
      const manualPath = map.labels?.layout?.overrides?.[item.layout.key]?.path;
      const previous = retainedLabelSlots?.[index];
      if (previous && !manualPath && reusableRelocationLabel(previous, item)) {
        // 地图引用、排字与碰撞信息始终来自新结果，复用节点不改变提交前的可见状态。
        const {node, contentNode, glyphNodes, box, visible, buffered} = previous;
        labels.push({...item, manualPath, node, contentNode, glyphNodes, box, visible, buffered, politicalCandidateIndex: null});
        await gate.checkpoint("labels", index + 1, descriptors.length);
        continue;
      }
      const node = documentRef.createElement("span");
      node.className = semanticLabelClassName(item.targetKind, item.city);
      markDynamicCanvasTextNode(node, item.styleType);
      const {contentNode, glyphNodes} = appendLabelNodeText(node, item, documentRef, item.styleType, manualPath);
      node.dataset.labelTargetKind = item.targetKind;
      node.dataset.labelTargetId = String(item.targetId);
      if (item.targetKind === LABEL_TARGET_KIND.ZONE) node.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        this.onSelect({object: {kind: OBJECT_KIND.ZONE, id: item.targetId}});
      });
      node.dataset.labelStyleType = item.styleType;
      node.dataset.labelPriority = String(item.layout.priority);
      node.dataset.labelPriorityMode = item.layout.manualPriority ? "manual" : "auto";
      node.dataset.labelPositionLocked = String(item.layout.locked);
      node.classList.toggle("position-locked", item.layout.locked);
      applyResolvedLabelStyle(node, item.resolvedStyle);
      fragment.append(node);
      const label = {...item, manualPath, node, contentNode, glyphNodes, box: null, visible: false, buffered: false, politicalCandidateIndex: null};
      labels.push(label);
      await gate.checkpoint("labels", index + 1, descriptors.length);
    }

    const cityLabelWidths = new Map(labels
      .filter(item => item.targetKind === LABEL_TARGET_KIND.CITY)
      .map(item => [String(item.targetId), item.metrics?.width]));
    const cityIconItems = getCityIconItems(map).map(item => ({
      ...item,
      nameWidthCss: cityLabelWidths.get(String(item.id)),
      maxSizeFactor: cityIconMaxSizeFactor({
        silhouette: item.silhouette,
        roles: item.roles,
        nameWidthCss: cityLabelWidths.get(String(item.id))
      }),
      box: null,
      visible: false,
      buffered: false,
      visibilityTarget: 0,
      selected: false
    }));
    await gate.checkpoint("city-icons", cityIconItems.length, cityIconItems.length);
    bindHomelandSeats(labels, cityIconItems);
    if (prewarmStateLabels) {
      const rect = {width: this.canvasSize.cssWidth, height: this.canvasSize.cssHeight};
      for (const [index, label] of labels.entries()) {
        if (label.targetKind !== LABEL_TARGET_KIND.STATE || label.manualPath || label.layout.locked) continue;
        layoutStateInHomeland(this, label, {x: 0, y: 0}, rect, [], [], 0, map, stateLabelScale);
        await gate.checkpoint("state-labels", index + 1, labels.length);
      }
    }

    const markerIconItems = retainedIconStart ? this.markerIconItems : [];
    for (let index = 0; !retainedIconStart && index < markerSources.length; index++) {
      const item = markerSources[index];
      const icon = createMarkerIconItem(documentRef, item, this.visualTheme);
      fragment.append(icon.node);
      markerIconItems.push(icon);
      await gate.checkpoint("marker-icons", index + 1, markerSources.length);
    }

    // 军团来源包含本次投影的国家信息。只复用已验证过的图标节点，保留最新的记录。
    const militaryIconItems = retainedIconStart
      ? militarySources.map((item, index) => ({...this.militaryIconItems[index], ...item})) : [];
    for (let index = 0; !retainedIconStart && index < militarySources.length; index++) {
      const item = militarySources[index];
      const node = documentRef.createElement("span");
      node.className = militaryIconClassName(item);
      node.title = item.tooltip;
      node.setAttribute("aria-label", item.tooltip);
      node.dataset.militaryId = String(item.id);
      node.dataset.stateId = String(item.stateId);
      const symbol = documentRef.createElement("span");
      symbol.className = "military-map-icon-symbol";
      const icon = documentRef.createElement("img");
      icon.className = "military-map-icon-image";
      icon.src = militaryIconDataUrl(item.iconVariant);
      icon.alt = item.iconLabel || item.dominantUnitLabel || "军种";
      icon.decoding = "async";
      icon.draggable = false;
      symbol.append(icon);
      const count = documentRef.createElement("span");
      count.className = "military-map-icon-count";
      setDynamicCanvasTextContent(count, "military-count", formatMilitaryTroops(item.troops, frozenUnitPreferences));
      const content = documentRef.createElement("span");
      content.className = "military-map-icon-content map-overlay-fixed-content";
      content.append(symbol, count);
      node.append(content);
      fragment.append(node);
      militaryIconItems.push({...item, node, box: null, visible: false, buffered: false});
      await gate.checkpoint("military-icons", index + 1, militarySources.length);
    }
    const selectionMarker = documentRef.createElement("span");
    selectionMarker.className = "selection-marker";
    selectionMarker.style.display = "none";
    fragment.append(selectionMarker);
    const gridCellIdLayer = documentRef.createElement("div");
    gridCellIdLayer.className = "grid-cell-diagnostic-label-layer";
    markDynamicCanvasTextNode(gridCellIdLayer, "grid-cell-id");
    fragment.append(gridCellIdLayer);
    gate.assertCurrent();
    return {
      fragment,
      retainedIconStart,
      retainedLabelSlots,
      labelItems: labels,
      cityIconItems,
      markerIconItems,
      militaryIconItems,
      selectionMarker,
      gridCellIdLayer
    };
  }

  buildLabels(map, {cityRolesOnly = false, politicalOnly = false, zonesOnly = false, stateIds = [], cityIds = null, provinceIds = null, statePlacements = null, namesOnly = false, keepCityVisibility = false} = {}) {
    if (!this.overlay) {
      this.gridCellIdLayer = null;
      this.labelItems = [];
      this.cityIconItems = [];
      this.cityIconItemsById = new Map();
      this.cityIconLayer.setInstances([]);
      this.markerIconItems = [];
      this.militaryIconItems = [];
      this.labelCount = 0;
      this.visibleLabelCount = 0;
      this.cityLabelCount = 0;
      this.visibleCityLabelCount = 0;
      this.stateLabelCount = 0;
      this.visibleStateLabelCount = 0;
      this.provinceLabelCount = 0;
      this.visibleProvinceLabelCount = 0;
      this.cityIconCount = 0;
      this.visibleCityIconCount = 0;
      this.markerIconCount = 0;
      this.visibleMarkerIconCount = 0;
      this.militaryIconCount = 0;
      this.visibleMilitaryIconCount = 0;
      return;
    }
    // 城市角色改变排名与图标；只有迁都会改变所属国家的领土标签锚点。
    // 保留其他标签和标记，避免每次点击重新遍历全部国家领土并重建整个覆盖层。
    const scoped = (cityRolesOnly || politicalOnly || zonesOnly) && Boolean(this.selectionMarker?.parentNode === this.overlay);
    const replaceZones = scoped && zonesOnly;
    const stateIdSet = new Set(stateIds.map(Number));
    const provinceIdSet = provinceIds ? new Set(provinceIds) : politicalOnly
      ? new Set((map.politics?.provinces || []).filter(province => stateIdSet.has(Number(province?.state))).map(province => Number(province.i ?? province.id)))
      : new Set();
    const sourceLabels = replaceZones ? [
      ...this.labelItems.filter(item => item.targetKind !== LABEL_TARGET_KIND.ZONE && item.targetKind !== LABEL_TARGET_KIND.CUSTOM),
      ...getLabelZones(map),
      ...this.labelItems.filter(item => item.targetKind === LABEL_TARGET_KIND.CUSTOM)
    ] : scoped
      ? politicalOnly ? [
        ...this.labelItems.filter(item => !(item.targetKind === LABEL_TARGET_KIND.STATE && stateIdSet.has(Number(item.targetId))) && !(item.targetKind === LABEL_TARGET_KIND.PROVINCE && provinceIdSet.has(Number(item.targetId))) && !(cityIds?.length && item.targetKind === LABEL_TARGET_KIND.CITY)),
        ...getLabelStates(map, stateIdSet, statePlacements),
        ...getLabelProvinces(map, provinceIdSet),
        ...(cityIds?.length ? getLabelCities(map, this.labelOptions) : [])
      ] : [
        ...[...this.labelItems.filter(item => item.targetKind === LABEL_TARGET_KIND.STATE && !stateIdSet.has(Number(item.targetId))), ...getLabelStates(map, stateIdSet)].sort((a, b) => b.priority - a.priority || a.rank - b.rank),
        ...this.labelItems.filter(item => item.targetKind === LABEL_TARGET_KIND.PROVINCE).sort((a, b) => b.priority - a.priority || a.rank - b.rank),
        ...getLabelCities(map, this.labelOptions),
        ...this.labelItems.filter(item => item.targetKind === LABEL_TARGET_KIND.ZONE).sort((a, b) => a.rank - b.rank),
        ...this.labelItems.filter(item => item.targetKind === LABEL_TARGET_KIND.CUSTOM).sort((a, b) => a.rank - b.rank)
      ]
      : [...getLabelStates(map, null, statePlacements), ...getLabelProvinces(map), ...getLabelCities(map, this.labelOptions), ...getLabelZones(map), ...getCustomLabels(map)];
    const localEdit = scoped && cityIds?.length;
    const cityIdSet = new Set(cityIds || []);
    const retained = new Set();
    if (localEdit) {
      const oldCities = new Map(this.labelItems.filter(item => item.targetKind === LABEL_TARGET_KIND.CITY).map(item => [item.targetId, item]));
      for (const [i, candidate] of sourceLabels.entries()) {
        const old = oldCities.get(candidate.targetId);
        const replaceText = namesOnly && old?.contentNode && !old.manualPath;
        if (candidate.targetKind === LABEL_TARGET_KIND.CITY && old
          && (replaceText || !cityIdSet.has(candidate.targetId) && old.text === candidate.text)) {
          if (replaceText && old.text !== candidate.text) {
            old.text = candidate.text;
            old.metrics = estimateLabelTextBox(old.text, old.resolvedStyle);
            setDynamicCanvasTextContent(old.contentNode, old.styleType, old.text);
          }
          if (old.rank !== candidate.rank) {
            old.rank = candidate.rank;
            old.layout = resolveLabelLayout(map, candidate.targetKind, candidate.targetId, candidate.city, candidate);
            old.minScale = old.layout.minScale;
          }
          sourceLabels[i] = old;
        }
        if (sourceLabels[i].node) retained.add(sourceLabels[i]);
      }
    }
    if (scoped) {
      for (const item of this.labelItems) {
        if (retained.has(item)) continue;
        if (replaceZones) {
          if (item.targetKind === LABEL_TARGET_KIND.ZONE) item.node.remove();
          continue;
        }
        if (politicalOnly
          ? (item.targetKind === LABEL_TARGET_KIND.STATE && stateIdSet.has(Number(item.targetId))) || (item.targetKind === LABEL_TARGET_KIND.PROVINCE && provinceIdSet.has(Number(item.targetId))) || (localEdit && item.targetKind === LABEL_TARGET_KIND.CITY)
          : item.targetKind === LABEL_TARGET_KIND.CITY || (item.targetKind === LABEL_TARGET_KIND.STATE && stateIdSet.has(Number(item.targetId)))) item.node.remove();
      }
    } else this.overlay.replaceChildren();
    const documentRef = this.overlay.ownerDocument || document;
    const fragment = documentRef.createDocumentFragment();
    const labels = sourceLabels.map(item => {
      if (scoped && item.node) {
        if (!localEdit && !politicalOnly && !replaceZones) fragment.append(item.node);
        return item;
      }
      const node = documentRef.createElement("span");
      const styleType = labelStyleTypeForTarget(item.targetKind, item.city);
      node.className = semanticLabelClassName(item.targetKind, item.city);
      markDynamicCanvasTextNode(node, styleType);
      const manualPath = map.labels?.layout?.overrides?.[`${item.targetKind}:${item.targetId}`]?.path;
      const {contentNode, glyphNodes} = appendLabelNodeText(node, item, documentRef, styleType, manualPath);
      node.dataset.labelTargetKind = item.targetKind;
      node.dataset.labelTargetId = String(item.targetId);
      if (item.targetKind === LABEL_TARGET_KIND.ZONE) node.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        this.onSelect({object: {kind: OBJECT_KIND.ZONE, id: item.targetId}});
      });
      const resolvedStyle = resolveLabelStyle(map, styleType, this.visualTheme);
      const layout = resolveLabelLayout(map, item.targetKind, item.targetId, item.city, {
        x: item.x,
        y: item.y,
        priority: item.priority,
        minScale: item.minScale
      });
      node.dataset.labelStyleType = styleType;
      node.dataset.labelPriority = String(layout.priority);
      node.dataset.labelPriorityMode = layout.manualPriority ? "manual" : "auto";
      node.dataset.labelPositionLocked = String(layout.locked);
      node.classList.toggle("position-locked", layout.locked);
      applyResolvedLabelStyle(node, resolvedStyle);
      fragment.append(node);
      return {...item, manualPath, x: layout.position.x, y: layout.position.y, minScale: layout.minScale, styleType, resolvedStyle, layout, metrics: estimateLabelTextBox(item.text, resolvedStyle), node, contentNode, glyphNodes, box: null, visible: false, buffered: false, politicalCandidateIndex: null};
    });
    const nextLabels = hasManualLabelPriorities(map) ? sortLabelItemsByPriority(labels) : labels;
    if (scoped) retainProvinceLayout(this.labelItems, nextLabels);
    this.labelItems = nextLabels;
    const refreshCities = !replaceZones && (!politicalOnly || Boolean(cityIds?.length));
    const cityLabelWidths = !refreshCities ? null : new Map(labels
      .filter(item => item.targetKind === LABEL_TARGET_KIND.CITY)
      .map(item => [String(item.targetId), item.metrics?.width]));
    const retainedIcons = politicalOnly && cityIds?.length && this.cityIconItems.length === (map.settlements?.cities || []).filter(city => city && !city.removed).length
      ? {models: this.cityIconItemsById, changed: cityIdSet} : null;
    const previousIcons = this.cityIconItems;
    if (refreshCities) this.cityIconItems = getCityIconItems(map, retainedIcons).map(item => {
      // 同图编辑保留未变图标的可见目标。首次加载和换图不能按相同编号继承另一张图的状态。
      const old = keepCityVisibility && this.cityIconItemsById.get(String(item.id));
      if (localEdit && old && !cityIdSet.has(item.id) && old.rank === item.rank && old.scale === item.scale
        && old.nameWidthCss === cityLabelWidths.get(String(item.id))) return old;
      return {
        ...item,
        nameWidthCss: cityLabelWidths.get(String(item.id)),
        maxSizeFactor: cityIconMaxSizeFactor({silhouette: item.silhouette, roles: item.roles, nameWidthCss: cityLabelWidths.get(String(item.id))}),
        box: null,
        visible: old?.visible || false,
        buffered: old?.buffered || false,
        visibilityTarget: old?.visibilityTarget || 0,
        selected: old?.selected || false
      };
    });
    if (refreshCities) {
      const sameOrder = keepCityVisibility && previousIcons.length === this.cityIconItems.length
        && this.cityIconItems.every((item, index) => item.id === previousIcons[index].id);
      if (sameOrder) this.cityIconLayer.updateModels(this.cityIconItems.filter((item, index) => item !== previousIcons[index]));
      else this.cityIconLayer.setInstances(this.cityIconItems, {nowMs: performance.now()});
      this.cityIconItemsById = new Map(this.cityIconItems.map(item => [String(item.id), item]));
    }
    if (replaceZones) {
      const custom = this.labelItems.find(item => item.targetKind === LABEL_TARGET_KIND.CUSTOM)?.node;
      this.overlay.insertBefore(fragment, custom || this.markerIconItems[0]?.node || this.militaryIconItems[0]?.node || this.selectionMarker);
      this.labelCount = this.labelItems.length;
      return;
    }
    bindHomelandSeats(this.labelItems, this.cityIconItems);
    if (scoped) {
      const firstMarker = this.markerIconItems[0]?.node || this.militaryIconItems[0]?.node || this.selectionMarker;
      this.overlay.insertBefore(fragment, firstMarker);
      this.labelCount = this.labelItems.length;
      this.cityLabelCount = this.labelItems.filter(item => item.targetKind === LABEL_TARGET_KIND.CITY).length;
      this.stateLabelCount = this.labelItems.filter(item => item.targetKind === LABEL_TARGET_KIND.STATE).length;
      this.provinceLabelCount = this.labelItems.filter(item => item.targetKind === LABEL_TARGET_KIND.PROVINCE).length;
      this.cityIconCount = this.cityIconItems.length;
      return;
    }
    this.markerIconItems = getMarkerIconItems(map).map(item => {
      const icon = createMarkerIconItem(documentRef, item, this.visualTheme);
      fragment.append(icon.node);
      return icon;
    });
    this.militaryIconItems = getMilitaryIconItems(map, this.unitPreferences).map(item => {
      const node = documentRef.createElement("span");
      node.className = militaryIconClassName(item);
      node.title = item.tooltip;
      node.setAttribute("aria-label", item.tooltip);
      node.dataset.militaryId = String(item.id);
      node.dataset.stateId = String(item.stateId);
      const symbol = documentRef.createElement("span");
      symbol.className = "military-map-icon-symbol";
      const icon = documentRef.createElement("img");
      icon.className = "military-map-icon-image";
      icon.src = militaryIconDataUrl(item.iconVariant);
      icon.alt = item.iconLabel || item.dominantUnitLabel || "军种";
      icon.decoding = "async";
      icon.draggable = false;
      symbol.append(icon);
      const count = documentRef.createElement("span");
      count.className = "military-map-icon-count";
      setDynamicCanvasTextContent(count, "military-count", formatMilitaryTroops(item.troops, this.unitPreferences));
      const content = documentRef.createElement("span");
      content.className = "military-map-icon-content map-overlay-fixed-content";
      content.append(symbol, count);
      node.append(content);
      fragment.append(node);
      return {...item, node, box: null, visible: false, buffered: false};
    });
    this.selectionMarker = documentRef.createElement("span");
    this.selectionMarker.className = "selection-marker";
    this.selectionMarker.style.display = "none";
    fragment.append(this.selectionMarker);
    this.gridCellIdLayer = documentRef.createElement("div");
    this.gridCellIdLayer.className = "grid-cell-diagnostic-label-layer";
    markDynamicCanvasTextNode(this.gridCellIdLayer, "grid-cell-id");
    fragment.append(this.gridCellIdLayer);
    this.overlay.append(fragment);
    this.labelCount = this.labelItems.length;
    this.cityLabelCount = this.labelItems.filter(item => item.targetKind === LABEL_TARGET_KIND.CITY).length;
    this.stateLabelCount = this.labelItems.filter(item => item.targetKind === LABEL_TARGET_KIND.STATE).length;
    this.provinceLabelCount = this.labelItems.filter(item => item.targetKind === LABEL_TARGET_KIND.PROVINCE).length;
    this.cityIconCount = this.cityIconItems.length;
    this.markerIconCount = this.markerIconItems.length;
    this.militaryIconCount = this.militaryIconItems.length;
    this.visibleLabelCount = 0;
    this.visibleCityLabelCount = 0;
    this.visibleStateLabelCount = 0;
    this.visibleProvinceLabelCount = 0;
    this.visibleCityIconCount = 0;
    this.visibleMarkerIconCount = 0;
    this.visibleMilitaryIconCount = 0;
  }

  updateLabels({forExport = false, preparePan = false, settlingZoom = false, instantCityIcons = false} = {}) {
    if (!this.overlay || !this.map) {
      this.lastOverlayUpdate = emptyOverlayUpdateStats();
      return;
    }
    const startedAt = performance.now();
    const event = preparePan ? null : this.beginPerformanceEvent("overlay", {interactionSuspended: this.overlayInteractionSuspended}, startedAt);
    try {
    const rect = {left: 0, top: 0, width: this.canvasSize.cssWidth, height: this.canvasSize.cssHeight};
    const occupied = [];
    const occupiedCityLabels = [];
    if (!preparePan) this.updateCityIconSpacing(rect);
    let nearbyCityIcons;
    let zoomIcons;
    let provincePlacements;
    const occupiedStates = [];
    const occupiedProvinces = [];
    const occupiedByPriority = [];
    const visibleObstacleItems = [];
    let hasScaleEnteringLabels = false;
    let visible = 0;
    let visibleCities = 0;
    let visibleStates = 0;
    let visibleProvinces = 0;
    let fallbackProvinces = 0;
    let stateCityOverlaps = 0;
    const scale = this.camera.scale;
    const preservePoliticalCandidate = this.viewportInteractionKind === "pan";
    const zoomIn = settlingZoom || (this.viewportInteractionKind === "zoom" && scale > this.overlayCommittedCamera?.scale);
    const maxVisible = labelLimitForScale(scale, this.labelOptions.maxCityLabels);
    const padding = labelPaddingForScale(scale);
    const labelPrewarm = overlayLabelPrewarmCssPx(rect);
    const stateLabelScale = stateLabelScaleBehavior(scale);
    const provinceInk = !stateLabelScale.visible && this.colorMode === "height" && this.layerVisibility.provinceLabels !== false
      && this.visualTheme?.id === DEFAULT_VISUAL_THEME_ID && !this.map.labels?.styles?.overrides?.province
      ? provinceInkSampler(this.map, this.worldToScreen(0, 0, rect), rect, scale, this.viewOptions) : null;
    const priorityLayout = hasManualLabelPriorities(this.map);
    const labelItems = priorityLayout ? this.labelItems : automaticPoliticalLabelOrder(this.labelItems);

    const labelStartedAt = performance.now();
    const provinceSites = !priorityLayout && this.layerVisibility.provinceLabels !== false
      ? provinceLabelSites(labelItems, item => this.worldToScreen(item.x, item.y, rect)) : null;
    for (const [order, item] of labelItems.entries()) {
      const selected = isLabelTargetHighlighted(this.selection, this.objectHighlights, item.targetKind, item.targetId);
      const zoneLabel = item.targetKind === LABEL_TARGET_KIND.ZONE;
      const forceVisible = selected && (item.targetKind === LABEL_TARGET_KIND.CUSTOM || zoneLabel);
      if (!preparePan) item.node.classList.toggle("selected", selected);
      const stateLabel = item.targetKind === LABEL_TARGET_KIND.STATE;
      const provinceLabel = item.targetKind === LABEL_TARGET_KIND.PROVINCE;
      const politicalLabel = stateLabel || provinceLabel;
      const layerVisible = this.isLabelItemLayerVisible(item);
      const withinLimit = item.targetKind === LABEL_TARGET_KIND.CITY ? visibleCities < maxVisible : true;
      if (!layerVisible || Number(item.resolvedStyle?.opacity) === 0 || (!forceVisible && (!withinLimit || scale < item.minScale || (stateLabel && !stateLabelScale.visible)))) {
        if (preparePan || (!item.visible && !item.buffered)) continue;
        item.node.classList.toggle("visible", false);
        item.node.classList.toggle("buffered", false);
        item.node.classList.toggle("viewport-entering", false);
        item.node.classList.toggle("scale-entering", false);
        item.visible = false;
        item.buffered = false;
        item.box = null;
        item.node.classList.remove("collision-fallback", "city-overlap");
        continue;
      }
      const baseScreen = this.worldToScreen(item.x, item.y, rect);
      const politicalPrewarm = provinceLabel ? Math.min(labelPrewarm, PROVINCE_LABEL_PREWARM_MAX_CSS_PX) : labelPrewarm;
      const autoState = stateLabel && !item.layout?.locked;
      const automaticCity = item.targetKind === LABEL_TARGET_KIND.CITY && !priorityLayout && !item.manualPath && !item.layout?.locked;
      if ((provinceLabel || automaticCity) && !nearbyCityIcons && !zoomIcons && this.layerVisibility.cities !== false
        && (scale >= CITY_ICON_RELAXED_SCALE || (zoomIn && provinceLabel))) {
        const icons = [];
        for (const icon of this.cityIconItems) {
          if (cityIconScaleVisibility(scale, icon.minScale, CITY_ICON_SCALE_FADE_WIDTH) <= 0) continue;
          const point = this.worldToScreen(icon.x, icon.y, rect);
          if (point.x < -labelPrewarm || point.y < -labelPrewarm || point.x > rect.width + labelPrewarm || point.y > rect.height + labelPrewarm) continue;
          icons.push(cityIconBoxForItem(icon, point, displayedCityIconScale(scale, icon)));
        }
        if (scale >= CITY_ICON_RELAXED_SCALE) nearbyCityIcons = icons;
        else zoomIcons = icons;
      }
      if (provinceLabel && provinceSites && !provincePlacements) {
        provincePlacements = placeProvinceLabels({
          map: this.map, items: labelItems, cacheKey: this.labelItems, project: (x, y) => this.worldToScreen(x, y, rect), rect, scale,
          viewport: expandedViewport(rect, politicalPrewarm), obstacles: nearbyCityIcons ? occupied.concat(nearbyCityIcons) : occupied,
          states: occupiedStates, padding, pan: preservePoliticalCandidate, zoomIn,
          holdPositions: !forExport && this.pendingProvinceLabels === this.labelItems,
          zoomChangesIcons: zoomIcons && ((saved, current) => zoomIcons.some(icon =>
            boxesOverlap(icon, saved, 5) !== boxesOverlap(icon, current, 5))),
          heightOptions: this.colorMode === "height" ? this.viewOptions : null,
          fixedPlacement: (label, point, obstacles, peers) => label.manualPath
            ? manualLabelPlacement(label, point, label.manualPath, rect.width * scale / this.map.metadata.graphWidth,
              rect.height * scale / this.map.metadata.graphHeight, scale)
            : resolvePoliticalLabelPlacement({item: label, screen: point, locked: true, obstacles, peers, padding})
        });
      }
      if (preparePan && provinceLabel) return;
      const placed = provincePlacements?.get(item);
      // 距离预热区比最远候选还远时，无需为一直在屏外的条目构造后备字框。
      if (provinceLabel && !placed && !item.visible && !item.buffered && !item.manualPath && !item.layout?.locked) {
        const reach = provinceCandidateReach(item) + politicalPrewarm;
        if (baseScreen.x < -reach || baseScreen.y < -reach || baseScreen.x > rect.width + reach || baseScreen.y > rect.height + reach) continue;
      }
      const unchangedObstacles = !placed && politicalLabel && !autoState && preservePoliticalCandidate && sameLabelPrefix(visibleObstacleItems, item.politicalObstacleSource, item.politicalObstacleLength);
      const politicalSnapshot = unchangedObstacles && (item.visible || item.buffered)
        ? restorePoliticalLabelPlacementSnapshot(item, baseScreen)
        : null;
      const politicalPlacement = placed || (item.manualPath
        ? manualLabelPlacement(item, baseScreen, item.manualPath, rect.width * scale / this.map.metadata.graphWidth,
          rect.height * scale / this.map.metadata.graphHeight, scale)
        : politicalSnapshot || (autoState
        ? layoutStateInHomeland(this, item, baseScreen, rect, occupied, occupiedStates, padding)
        : politicalLabel ? resolvePoliticalLabelPlacement({
        item,
        screen: baseScreen,
        obstacles: provinceLabel && nearbyCityIcons ? occupied.concat(nearbyCityIcons) : occupied,
        peers: stateLabel ? occupiedStates : [...occupiedStates, ...occupiedProvinces],
        provinceSites,
        order,
        provinceAnchorRank: provinceLabel ? provinceLabelAnchorRank(this.map, item, baseScreen, rect, scale) : null,
        viewport: expandedViewport(rect, politicalPrewarm),
        padding,
        locked: item.layout?.locked,
        preferredCandidateIndex: null,
        retainPreferred: false
      }) : null));
      const screen = politicalPlacement?.anchor || baseScreen;
      const labelAnchor = politicalPlacement ? screen : overlayLabelAnchor(this, item, screen, scale, preparePan);
      const box = politicalPlacement?.box || labelBoxForItem(item, screen, labelAnchor);
      if (automaticCity && nearbyCityIcons && box.right > -labelPrewarm && box.left < rect.width + labelPrewarm
        && box.bottom > -labelPrewarm && box.top < rect.height + labelPrewarm) {
        avoidNeighborCityIcons(box, labelAnchor, nearbyCityIcons, occupied, padding);
      }
      if (politicalPlacement) box.parts ??= politicalPlacement.glyphs.filter(g => g.character.trim()).map(g => g.box);
      const onScreen = box.right > 8 && box.bottom > 8 && box.left < rect.width - 8 && box.top < rect.height - 8;
      const prewarm = politicalLabel ? politicalPrewarm : labelPrewarm;
      const canBuffer = box.right > -prewarm && box.bottom > -prewarm && box.left < rect.width + prewarm && box.top < rect.height + prewarm;
      const canRender = (onScreen || canBuffer) && (!autoState || Boolean(politicalPlacement));
      const blocked = canRender && (priorityLayout && !autoState
        ? boxesOverlapAny(occupiedByPriority, box, padding)
        : stateLabel
        ? Boolean(politicalPlacement?.peerCollides)
        : provinceLabel
          ? false
          : (stateLabelScale.blocksCities && boxesOverlapAny(occupiedStates, box, padding)) || boxesOverlapAny(occupiedProvinces, box, padding) || boxesOverlapAny(occupied, box, padding));
      const shouldRender = canRender && (item.manualPath || forceVisible || !blocked);
      const shouldShow = onScreen && shouldRender;
      if (preparePan) {
        // 预排仅遍历自动顺序下排在省名前的城市和自定义标签。预览期间不能更新节点或命中框。
        if (shouldShow) {
          occupied.push(box);
          if (item.targetKind === LABEL_TARGET_KIND.CITY) visibleCities++;
        }
        continue;
      }
      const shouldBuffer = !onScreen && shouldRender;
      const wasRendered = item.visible || item.buffered;
      if (!shouldRender && !wasRendered) continue;
      const entering = shouldShow && !wasRendered;
      const scaleEntering = entering && this.viewportInteractionKind === "zoom";
      const viewportEntering = entering && !scaleEntering;
      if (scaleEntering) hasScaleEnteringLabels = true;
      item.node.classList.toggle("visible", shouldShow);
      item.node.classList.toggle("buffered", shouldBuffer);
      item.node.classList.toggle("viewport-entering", viewportEntering);
      item.node.classList.toggle("scale-entering", scaleEntering);
      if (viewportEntering) clearOverlayEnteringClassNextFrame(item.node, "viewport-entering");
      if (scaleEntering) clearOverlayEnteringClassNextFrame(item.node, "scale-entering");
      item.visible = shouldShow;
      item.buffered = shouldBuffer;
      item.box = shouldRender ? box : null;
      if (politicalLabel) {
        item.politicalObstacleSource = visibleObstacleItems;
        item.politicalObstacleLength = visibleObstacleItems.length;
      }
      if (!shouldRender) {
        if (wasRendered) {
          if (politicalPlacement) applyPoliticalLabelPlacement(item, politicalPlacement, baseScreen);
          else applyFixedScreenLabelPlacement(item.node, baseScreen, labelAnchor);
        }
        continue;
      }
      if (politicalPlacement) {
        item.politicalCandidateIndex = politicalPlacement.candidateIndex;
        applyPoliticalLabelPlacement(item, politicalPlacement, baseScreen);
      }
      else applyFixedScreenLabelPlacement(item.node, baseScreen, labelAnchor);
      setStylePropertyIfChanged(item.node, "--label-rotation", `${politicalPlacement ? 0 : item.rotation || 0}deg`);
      const provinceFallback = provinceLabel && Boolean(politicalPlacement?.collides);
      const stateCityOverlap = stateLabel && Boolean(politicalPlacement?.cityCollides);
      item.node.classList.toggle("collision-fallback", provinceFallback);
      item.node.classList.toggle("city-overlap", stateCityOverlap);
      const path = politicalPlacement?.bend ? "quadratic" : "line";
      const candidate = String(politicalPlacement?.candidateIndex ?? 0);
      if (item.node.dataset.labelPath !== path) item.node.dataset.labelPath = path;
      if (item.node.dataset.labelCandidate !== candidate) item.node.dataset.labelCandidate = candidate;
      if (provinceLabel) {
        const ink = provinceInk && politicalPlacement && !item.manualPath && (!item.layout?.locked || !item.rotation) ? provinceInk(politicalPlacement) : null;
        setStylePropertyIfChanged(item.node, "--label-color", ink ?? item.resolvedStyle.color);
        setStylePropertyIfChanged(item.node, "--province-label-collision-opacity", String(PROVINCE_COLLISION_OPACITY));
      }
      if (stateLabel) setStylePropertyIfChanged(item.node, "--state-label-opacity", String(stateLabelScale.opacity));
      if (shouldShow && !scaleEntering) {
        if (stateLabel) {
          occupiedStates.push(box);
        }
        else if (provinceLabel) {
          occupiedProvinces.push(box);
        }
        else {
          occupied.push(box);
          if (item.targetKind === LABEL_TARGET_KIND.CITY) occupiedCityLabels.push(box);
        }
        visibleObstacleItems.push(item);
        if (priorityLayout) occupiedByPriority.push(box);
      }
      if (shouldShow) visible++;
      if (shouldShow && item.targetKind === LABEL_TARGET_KIND.CITY) visibleCities++;
      if (shouldShow && item.targetKind === LABEL_TARGET_KIND.STATE) visibleStates++;
      if (shouldShow && item.targetKind === LABEL_TARGET_KIND.PROVINCE) {
        visibleProvinces++;
        if (provinceFallback) fallbackProvinces++;
      }
      if (shouldShow && stateCityOverlap) stateCityOverlaps++;
    }

    if (preparePan) return;
    if (hasScaleEnteringLabels) {
      const map = this.map, version = this.viewportCommitVersion;
      const view = this.canvas.ownerDocument?.defaultView || globalThis;
      view.requestAnimationFrame(() => {
        if (this.map === map && this.overlay && version === this.viewportCommitVersion) this.updateLabels({settlingZoom: zoomIn});
      });
    }

    this.visibleLabelCount = visible;
    this.visibleCityLabelCount = visibleCities;
    this.visibleStateLabelCount = visibleStates;
    this.visibleProvinceLabelCount = visibleProvinces;
    const setupMs = roundMs(labelStartedAt - startedAt);
    const labelsMs = roundMs(performance.now() - labelStartedAt);
    const cityStartedAt = performance.now();
    const cityIconBoxes = this.updateCityIcons(rect, [...occupiedStates, ...occupiedProvinces], occupiedCityLabels, forExport || instantCityIcons);
    const cityIconsMs = roundMs(performance.now() - cityStartedAt);
    const markerStartedAt = performance.now();
    this.updateMarkerIcons(rect, [...occupied, ...occupiedStates, ...occupiedProvinces, ...cityIconBoxes], cityIconBoxes);
    const markerIconsMs = roundMs(performance.now() - markerStartedAt);
    const militaryStartedAt = performance.now();
    const cityCollisionBoxes = occupiedCityLabels.slice(-MAX_OVERLAY_COLLISION_BOXES);
    this.updateMilitaryIcons(rect, [...occupied, ...occupiedStates, ...occupiedProvinces, ...cityIconBoxes], cityCollisionBoxes);
    const militaryIconsMs = roundMs(performance.now() - militaryStartedAt);
    const selectionStartedAt = performance.now();
    this.updateSelectionMarker(rect);
    const selectionMs = roundMs(performance.now() - selectionStartedAt);
    const gridCellIdsStartedAt = performance.now();
    this.updateGridCellIdLabels(rect);
    const gridCellIdsMs = roundMs(performance.now() - gridCellIdsStartedAt);
    this.lastOverlayUpdate = {
      sequence: event.sequence,
      totalMs: roundMs(performance.now() - startedAt),
      setupMs,
      labelsMs,
      cityIconsMs,
      markerIconsMs,
      militaryIconsMs,
      selectionMs,
      gridCellIdsMs,
      overlayChildren: this.overlay.childElementCount,
      labelItems: this.labelItems.length,
      visibleLabels: this.visibleLabelCount,
      visibleStateLabels: visibleStates,
      visibleProvinceLabels: visibleProvinces,
      fallbackProvinceLabels: fallbackProvinces,
      stateCityOverlapLabels: stateCityOverlaps,
      cityIconItems: this.cityIconItems.length,
      visibleCityIcons: this.visibleCityIconCount,
      markerIconItems: this.markerIconItems.length,
      visibleMarkerIcons: this.visibleMarkerIconCount,
      militaryIconItems: this.militaryIconItems.length,
      visibleMilitaryIcons: this.visibleMilitaryIconCount
    };
    if (!this.overlayInteractionSuspended) this.overlayCommittedCamera = snapshotViewportCamera(this.camera);
    this.completePerformanceEvent(event, {
      ms: this.lastOverlayUpdate.totalMs,
      setupMs,
      labelsMs,
      cityIconsMs,
      markerIconsMs,
      militaryIconsMs,
      selectionMs,
      gridCellIdsMs,
      interactionSuspended: this.overlayInteractionSuspended,
      overlayChildren: this.overlay.childElementCount
    }, performance.now());
    } catch (error) {
      if (event) this.failPerformanceEvent(event, error, {ms: roundMs(performance.now() - startedAt)}, performance.now());
      throw error;
    }
  }

  updateGridCellIdLabels(rect) {
    if (!this.gridCellIdLayer || !this.map || this.layerVisibility.gridCells !== true) {
      if (this.gridCellIdLayer) this.gridCellIdLayer.replaceChildren();
      this.gridCellDiagnostics.visibleIds = 0;
      return;
    }
    const forcedCell = this.gridCellDiagnosticHighlight?.gridCell;
    const minimumScale = gridCellIdMinimumScale(this.map);
    if (this.camera.scale < minimumScale && !Number.isInteger(forcedCell)) {
      this.gridCellIdLayer.replaceChildren();
      this.gridCellDiagnostics.visibleIds = 0;
      return;
    }
    const documentRef = this.gridCellIdLayer.ownerDocument;
    const fragment = documentRef.createDocumentFragment();
    const cells = this.map.grid?.cells?.i || [];
    let visible = 0;
    for (const value of cells) {
      const gridCell = Number(value);
      const forced = gridCell === forcedCell;
      if (!forced && this.camera.scale < minimumScale) continue;
      const center = gridCellCenter(this.map, gridCell);
      if (!center) continue;
      const screen = this.worldToScreen(center.x, center.y, rect);
      if (!forced && (screen.x < 8 || screen.y < 8 || screen.x > rect.width - 8 || screen.y > rect.height - 8)) continue;
      const node = documentRef.createElement("span");
      node.className = `grid-cell-diagnostic-label${forced ? " forced" : ""}`;
      node.dataset.gridCellId = String(gridCell);
      setDynamicCanvasTextContent(node, "grid-cell-id", `#${gridCell}`);
      setOverlayNodePosition(node, screen.x, screen.y);
      fragment.append(node);
      visible++;
      if (!forced && visible >= GRID_CELL_ID_LABEL_BUDGET) break;
    }
    this.gridCellIdLayer.replaceChildren(fragment);
    this.gridCellDiagnostics.visibleIds = visible;
  }

  isLabelItemLayerVisible(item) {
    if (item.targetKind === LABEL_TARGET_KIND.STATE) return this.layerVisibility.stateLabels !== false;
    if (item.targetKind === LABEL_TARGET_KIND.PROVINCE) return this.layerVisibility.provinceLabels !== false;
    if (item.targetKind === LABEL_TARGET_KIND.ZONE) return this.layerVisibility.zones !== false && this.layerVisibility.zoneLabels !== false && zoneLabelLayerVisible(item.zone, this.layerVisibility);
    if (item.targetKind === LABEL_TARGET_KIND.CUSTOM) return this.layerVisibility.labels !== false;
    return this.layerVisibility.labels !== false;
  }

  updateSelectionMarker(rect) {
    const shouldShow = shouldShowDefaultSelectionMarker(this.selection, {
      labels: this.labelItems,
      cities: this.layerVisibility.cities === false ? [] : this.cityIconItems,
      markers: this.markerIconItems,
      military: this.militaryIconItems
    });
    if (this.selectionMarker) this.selectionMarker.classList.toggle("selection-marker--city", this.selection?.kind === OBJECT_KIND.CITY);
    if (!this.selectionMarker || !shouldShow) {
      if (this.selectionMarker) this.selectionMarker.style.display = "none";
      return;
    }
    const point = selectionPoint(this.map, this.selection);
    if (!point) {
      this.selectionMarker.style.display = "none";
      return;
    }
    const screen = this.worldToScreen(point.x, point.y, rect);
    this.selectionMarker.style.display = "block";
    setOverlayNodePosition(this.selectionMarker, screen.x, screen.y);
  }

  updateCityIconSpacing(rect, force = false) {
    const scale = this.camera.scale;
    const previous = this.cityIconSpacing;
    const icons = this.cityIconItems;
    if (!force && previous?.icons === icons && previous.scale === scale && previous.width === rect.width && previous.height === rect.height) return;
    const limits = scale >= CITY_ICON_RELAXED_SCALE
      ? cityIconSpacingLimits(icons, scale, rect.width * scale / this.map.metadata.graphWidth,
        rect.height * scale / this.map.metadata.graphHeight)
      : null;
    const changes = [];
    for (const icon of icons) {
      const next = limits?.get(icon);
      if (icon.spacingLimit === next) continue;
      icon.spacingLimit = next;
      changes.push({id: icon.id, maxSizeFactor: next ?? icon.maxSizeFactor});
    }
    if (changes.length) this.cityIconLayer.updateInstanceStates(changes);
    this.cityIconSpacing = {icons, scale, width: rect.width, height: rect.height};
  }

  updateCityIcons(rect, occupiedLabels = [], cityLabels = [], instant = false) {
    if (!this.cityIconItems.length) {
      this.visibleCityIconCount = 0;
      return [];
    }

    const scale = this.camera.scale;
    const iconPadding = scale >= CITY_ICON_RELAXED_SCALE ? 2 : 5;
    const occupiedIcons = [];
    const collisionIcons = [];
    const stateChanges = [];
    let visibilityChanged = false;
    const prewarm = cityIconPrewarmCssPx(rect);
    const nowMs = performance.now();
    const layerVisible = this.layerVisibility.cities !== false;
    let visible = 0;

    for (const item of this.cityIconItems) {
      const selected = isLabelTargetHighlighted(this.selection, this.objectHighlights, LABEL_TARGET_KIND.CITY, item.id);
      const screen = this.worldToScreen(item.x, item.y, rect);
      const sizeScale = displayedCityIconScale(scale, item);
      const box = cityIconBoxForItem(item, screen, sizeScale);
      const onScreen = box.right > 4 && box.bottom > 4 && box.left < rect.width - 4 && box.top < rect.height - 4;
      const inPrewarm = box.right > -prewarm && box.bottom > -prewarm && box.left < rect.width + prewarm && box.top < rect.height + prewarm;
      const scaleVisible = cityIconScaleVisibility(scale, item.minScale, CITY_ICON_SCALE_FADE_WIDTH) > 0;
      const canRender = scaleVisible && inPrewarm;
      const blocked = canRender && scale < CITY_ICON_RELAXED_SCALE && (
        boxesOverlapAny(occupiedLabels, box, iconPadding) ||
        boxesOverlapAny(collisionIcons, box, iconPadding) ||
        (!selected && boxesOverlapAny(cityLabels, box, 0))
      );
      const visibilityTarget = canRender && !blocked ? 1 : 0;
      const shouldShow = onScreen && visibilityTarget === 1;
      if (visibilityTarget === 1) collisionIcons.push(box);
      if (visibilityTarget !== item.visibilityTarget || selected !== item.selected) {
        stateChanges.push({id: item.id, visibilityTarget, selected});
      }
      if (visibilityTarget !== item.visibilityTarget) visibilityChanged = true;
      item.visibilityTarget = visibilityTarget;
      item.selected = selected;
      item.visible = shouldShow;
      item.buffered = !onScreen && visibilityTarget === 1;
      item.box = shouldShow ? box : null;
      if (!shouldShow) continue;
      occupiedIcons.push(box);
      visible++;
    }

    if (stateChanges.length) {
      this.cityIconLayer.updateInstanceStates(stateChanges, {nowMs, instant});
      if (visibilityChanged && !instant) this.scheduleCityIconAnimation(nowMs);
    }

    this.visibleCityIconCount = layerVisible ? visible : 0;
    return layerVisible ? occupiedIcons : [];
  }

  scheduleCityIconAnimation(nowMs = performance.now()) {
    this.cityIconAnimationUntil = Math.max(this.cityIconAnimationUntil, nowMs + CITY_ICON_VISIBILITY_TRANSITION_MS + 34);
    this.requestCityIconAnimationFrame();
  }

  cancelCityIconAnimation() {
    const view = this.canvas.ownerDocument?.defaultView || globalThis;
    if (this.cityIconAnimationFrame) {
      if (view.cancelAnimationFrame) view.cancelAnimationFrame(this.cityIconAnimationFrame);
      else clearTimeout(this.cityIconAnimationFrame);
    }
    this.cityIconAnimationFrame = 0;
    this.cityIconAnimationUntil = 0;
  }

  requestCityIconAnimationFrame() {
    if (this.cityIconAnimationFrame) return;
    const map = this.map;
    const view = this.canvas.ownerDocument?.defaultView || globalThis;
    const requestFrame = typeof view.requestAnimationFrame === "function"
      ? view.requestAnimationFrame.bind(view)
      : callback => setTimeout(() => callback(performance.now()), 16);
    this.cityIconAnimationFrame = requestFrame(timestamp => {
      this.cityIconAnimationFrame = 0;
      if (!map || this.map !== map) return;
      this.draw({updateDynamicBuffers: false, updateOverlay: false, drawDirtyDynamicBuffers: false, checkGlError: timestamp >= this.cityIconAnimationUntil});
      if (timestamp < this.cityIconAnimationUntil) this.requestCityIconAnimationFrame();
    });
  }

  updateMarkerIcons(rect, occupiedLabels = [], cityIconBoxes = []) {
    if (!this.markerIconItems.length) {
      this.visibleMarkerIconCount = 0;
      return;
    }

    const scale = this.camera.scale;
    const iconsEnabled = scale >= this.markerIconScaleThreshold;
    const iconPadding = scale >= MARKER_ICON_RELAXED_SCALE ? 2 : 6;
    const prewarm = overlayIconPrewarmCssPx(rect);
    const occupiedIcons = [];
    let visible = 0;

    for (const item of this.markerIconItems) {
      const layerVisible = isMarkerLayerVisible(item, this.layerVisibility);
      if (!iconsEnabled || !layerVisible) {
        item.node.classList.toggle("visible", false);
        item.node.classList.toggle("buffered", false);
        item.node.classList.toggle("viewport-entering", false);
        item.node.classList.toggle("city-overlap", false);
        item.node.classList.toggle("selected", isSelectedOrHighlighted(this.selection, this.objectHighlights, OBJECT_KIND.MARKER, item.id));
        item.visible = false;
        item.buffered = false;
        item.box = null;
        continue;
      }
      const screen = this.worldToScreen(item.x, item.y, rect);
      const box = markerIconBoxForItem(item, screen, scale);
      const onScreen = box.right > 4 && box.bottom > 4 && box.left < rect.width - 4 && box.top < rect.height - 4;
      const canRender = box.right > -prewarm && box.bottom > -prewarm && box.left < rect.width + prewarm && box.top < rect.height + prewarm;
      const blocked = canRender && scale < MARKER_ICON_RELAXED_SCALE && (
        boxesOverlapAny(occupiedLabels, box, iconPadding) ||
        boxesOverlapAny(occupiedIcons, box, iconPadding)
      );
      const shouldRender = canRender && !blocked;
      const shouldShow = onScreen && shouldRender;
      const shouldBuffer = !onScreen && shouldRender;
      const wasRendered = item.visible || item.buffered;
      const entering = shouldShow && !wasRendered;
      const cityOverlap = shouldShow && item.category === "resource" && boxesOverlapAny(cityIconBoxes, box, 0);
      item.node.classList.toggle("visible", shouldShow);
      item.node.classList.toggle("buffered", shouldBuffer);
      item.node.classList.toggle("viewport-entering", entering);
      if (entering) clearOverlayEnteringClassNextFrame(item.node, "viewport-entering");
      item.node.classList.toggle("city-overlap", cityOverlap);
      item.node.classList.toggle("selected", isSelectedOrHighlighted(this.selection, this.objectHighlights, OBJECT_KIND.MARKER, item.id));
      item.visible = shouldShow;
      item.buffered = shouldBuffer;
      item.box = shouldRender ? box : null;
      if (!shouldRender) {
        if (wasRendered) setOverlayNodePosition(item.node, screen.x, screen.y);
        continue;
      }
      setOverlayNodePosition(item.node, screen.x, screen.y);
      item.node.style.setProperty("--marker-icon-scale", String(markerIconScale(scale)));
      occupiedIcons.push(box);
      if (shouldShow) visible++;
    }

    this.visibleMarkerIconCount = visible;
  }

  updateMilitaryIcons(rect, occupiedLabels = [], cityLabelBoxes = []) {
    if (!this.militaryIconItems.length) {
      this.visibleMilitaryIconCount = 0;
      return;
    }

    const scale = this.camera.scale;
    const iconPadding = scale >= MILITARY_ICON_RELAXED_SCALE ? 2 : 6;
    const prewarm = overlayIconPrewarmCssPx(rect);
    const placementViewport = expandedViewport(rect, prewarm);
    const occupiedIcons = [];
    let visible = 0;

    for (const item of this.militaryIconItems) {
      const selected = isSelectedOrHighlighted(this.selection, this.objectHighlights, OBJECT_KIND.MILITARY, item.id);
      applyMilitaryLabelStatePalette(item, this.map, this.visualTheme);
      if (this.layerVisibility.military === false || scale < item.minScale) {
        if (item.visible !== false) item.node.classList.toggle("visible", false);
        item.node.classList.toggle("buffered", false);
        item.node.classList.toggle("viewport-entering", false);
        setOverlayItemClassFlag(item, "selectedClass", "selected", selected);
        setOverlayItemClassFlag(item, "fleetClass", "military-map-icon--fleet", item.type === "fleet");
        item.visible = false;
        item.buffered = false;
        item.box = null;
        continue;
      }
      const screen = this.worldToScreen(item.x, item.y, rect);
      const sizeScale = militaryIconScale(scale, item);
      const width = (item.boxBaseWidth || MILITARY_ICON_BASE_WIDTH) * sizeScale;
      const height = MILITARY_ICON_BASE_HEIGHT * sizeScale;
      const placement = scale >= MILITARY_CITY_LABEL_AVOID_SCALE
        ? resolveMilitaryLabelPlacement({
            screen,
            width,
            height,
            cityLabelBoxes,
            viewport: placementViewport,
            padding: iconPadding,
            item
          })
        : {screen, box: militaryLabelBox(screen, width, height, item), avoided: false, blocked: false};
      const box = placement.box;
      const onScreen = box.right > 4 && box.bottom > 4 && box.left < rect.width - 4 && box.top < rect.height - 4;
      const canRender = box.right > -prewarm && box.bottom > -prewarm && box.left < rect.width + prewarm && box.top < rect.height + prewarm;
      const blocked = canRender && !selected && (
        placement.blocked ||
        scale < MILITARY_ICON_RELAXED_SCALE && (
          boxesOverlapAny(occupiedLabels, box, iconPadding) ||
          boxesOverlapAny(occupiedIcons, box, iconPadding)
        )
      );
      const shouldRender = canRender && !blocked;
      const shouldShow = onScreen && shouldRender;
      const shouldBuffer = !onScreen && shouldRender;
      const wasRendered = item.visible || item.buffered;
      const entering = shouldShow && !wasRendered;
      if (item.visible !== shouldShow) item.node.classList.toggle("visible", shouldShow);
      item.node.classList.toggle("buffered", shouldBuffer);
      item.node.classList.toggle("viewport-entering", entering);
      if (entering) clearOverlayEnteringClassNextFrame(item.node, "viewport-entering");
      setOverlayItemClassFlag(item, "selectedClass", "selected", selected);
      setOverlayItemClassFlag(item, "fleetClass", "military-map-icon--fleet", item.type === "fleet");
      setOverlayItemClassFlag(item, "cityAvoidedClass", "city-label-avoided", placement.avoided);
      item.node.dataset.cityLabelAvoided = String(placement.avoided);
      item.visible = shouldShow;
      item.buffered = shouldBuffer;
      item.box = shouldRender ? box : null;
      if (!shouldRender) {
        if (wasRendered) {
          setOverlayNodePosition(
            item.node,
            screen.x + (item.placementOffsetX || 0),
            screen.y + (item.placementOffsetY || 0)
          );
        }
        continue;
      }
      setOverlayNodePosition(item.node, placement.screen.x, placement.screen.y);
      item.placementOffsetX = placement.screen.x - screen.x;
      item.placementOffsetY = placement.screen.y - screen.y;
      setOverlayItemStyleValue(item, "scaleValue", "--military-icon-scale", String(sizeScale));
      occupiedIcons.push(box);
      if (shouldShow) visible++;
    }

    this.visibleMilitaryIconCount = visible;
  }

  pickLabel(clientX, clientY) {
    if (!this.overlay || !this.labelItems.length) return null;
    const rect = this.canvas.getBoundingClientRect();
    const preview = this.overlayInteractionSuspended && this.overlayPreviewTransform;
    const localX = clientX - rect.left - (preview?.translateX || 0);
    const localY = clientY - rect.top - (preview?.translateY || 0);
    let hit = null;
    for (const item of this.labelItems) {
      if (!item.box || !(item.visible || (preview && item.buffered))) continue;
      if (hit && item.targetKind !== LABEL_TARGET_KIND.CITY) continue;
      let x = localX, y = localY;
      if (preview && preview.scale !== 1) {
        // 预览中的自动国名随图缩放，其余字形仅锚点移动，保持屏幕字号。
        if (item.targetKind === LABEL_TARGET_KIND.STATE && !item.layout?.locked) {
          x /= preview.scale;
          y /= preview.scale;
        } else {
          const base = this.worldToScreen(item.x, item.y, rect, this.overlayCommittedCamera);
          x -= base.x * (preview.scale - 1);
          y -= base.y * (preview.scale - 1);
        }
      }
      if (x < item.box.left || x > item.box.right || y < item.box.top || y > item.box.bottom) continue;
      if (item.box.parts && !item.box.parts.some(part => x >= part.left && x <= part.right && y >= part.top && y <= part.bottom)) continue;
      // 城名画在行政名称上方。图标可能因避让或图层设置隐藏，仍须能点选可见文字。
      if (item.targetKind === LABEL_TARGET_KIND.CITY && !item.manualPath) {
        return resolveObject(this.map, {kind: OBJECT_KIND.CITY, id: item.targetId});
      }
      hit = {
        kind: OBJECT_KIND.LABEL,
        id: item.targetId,
        text: item.text,
        targetKind: item.targetKind,
        targetId: item.targetId,
        targetName: item.text,
        rank: item.rank
      };
      if (item.targetKind !== LABEL_TARGET_KIND.STATE && item.targetKind !== LABEL_TARGET_KIND.PROVINCE) return hit;
    }
    return hit;
  }

  pickMarkerIcon(clientX, clientY) {
    if (!this.overlay || !this.markerIconItems.length) return null;
    for (let index = this.markerIconItems.length - 1; index >= 0; index--) {
      const item = this.markerIconItems[index];
      if (!item.visible || !isMarkerLayerVisible(item, this.layerVisibility)) continue;
      const rect = item.node.getBoundingClientRect();
      if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) continue;
      return markerObjectFromIconItem(item);
    }
    return null;
  }

  pickMilitaryIcon(clientX, clientY) {
    if (!this.overlay || !this.militaryIconItems.length || this.layerVisibility.military === false) return null;
    for (let index = this.militaryIconItems.length - 1; index >= 0; index--) {
      const item = this.militaryIconItems[index];
      if (!item.visible) continue;
      const rect = item.node.getBoundingClientRect();
      if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) continue;
      return militaryObjectFromIconItem(item);
    }
    return null;
  }

  worldToScreen(x, y, rect, camera = this.camera) {
    const ndcX = ((x / this.map.metadata.graphWidth) * 2 - 1) * camera.scale + camera.offsetX;
    const ndcY = (1 - (y / this.map.metadata.graphHeight) * 2) * camera.scale + camera.offsetY;
    return {
      x: ((ndcX + 1) / 2) * rect.width,
      y: ((1 - ndcY) / 2) * rect.height
    };
  }
}

function emptyPreparedOverlayBundle() {
  return {
    fragment: null,
    labelItems: [],
    cityIconItems: [],
    markerIconItems: [],
    militaryIconItems: [],
    selectionMarker: null,
    gridCellIdLayer: null
  };
}

function assertPreparedOverlayRevealCurrent(signal, isCurrent) {
  if (signal?.aborted) throw new DOMException(String(signal.reason || "地图画面呈现已取消"), "AbortError");
  if (typeof isCurrent !== "function" || isCurrent() === true) return;
  const error = new Error("地图画面呈现结果已被新的请求取代");
  error.code = "operation_obsolete";
  throw error;
}

function createRendererChunkGate({signal = null, isCurrent = null, yieldToMain = defaultRendererYield, budgetMs = 6, onProgress = null} = {}) {
  let deadline = performance.now() + Math.max(1, Number(budgetMs) || 6);
  return {checkpoint, assertCurrent};

  async function checkpoint(stage, completed, total) {
    const current = performance.now();
    const finished = Number(total) > 0 && Number(completed) >= Number(total);
    // 一次同步分片内不反复序列化整份显示设置。让步前后以及发布前都要校验。
    if (signal?.aborted || finished || current >= deadline) assertCurrent();
    if (finished || current >= deadline) onProgress?.(stage, {completed, total});
    if (current < deadline) return;
    await yieldToMain();
    assertCurrent();
    deadline = performance.now() + Math.max(1, Number(budgetMs) || 6);
  }

  function assertCurrent() {
    if (!signal?.aborted && (typeof isCurrent !== "function" || isCurrent() === true)) return true;
    const error = new Error(signal?.aborted ? "标签与图标准备已取消" : "标签与图标准备结果已过期");
    error.name = signal?.aborted ? "AbortError" : "Error";
    error.code = signal?.aborted ? "render-overlay-preparation-aborted" : "render-overlay-preparation-obsolete";
    throw error;
  }
}

function defaultRendererYield() {
  if (typeof globalThis.scheduler?.yield === "function") return globalThis.scheduler.yield();
  return new Promise(resolve => setTimeout(resolve, 0));
}

function emptyShoreSurfaceCellRanges() {
  return {
    landCorrections: new Map(),
    waterCorrections: new Map(),
    landCovers: new Map(),
    waterCovers: new Map()
  };
}

function heightSurfaceCrossings(renderer, normalizedCells, heights) {
  // 旧档的常驻底图只保留紧凑顶点：第三个字的最低位记录水陆。
  const compact = renderer.surfaceCompactGeometry;
  const compactWords = !renderer.surfaceVertices?.length && compact?.length
    ? new Uint32Array(compact.buffer, compact.byteOffset, compact.length) : null;
  return normalizedCells.filter(gridCell => {
    const range = renderer.surfaceCellRanges.get(gridCell);
    if (!range) return true;
    const wasWater = compactWords ? Boolean(compactWords[range.start / 2 + 2] & 1) : renderer.surfaceVertices?.[range.start + 5] >= 0.5;
    return wasWater !== (heights[gridCell] < 20);
  });
}

function refreshShoreSurfaceCellColors(renderer, gridCells) {
  const ranges = renderer.shoreSurfaceCellRanges;
  if (!ranges || !renderer.map) return 0;
  const verticesByKey = {
    landCorrections: renderer.landCorrectionVertices,
    waterCorrections: renderer.waterCorrectionVertices,
    landCovers: renderer.landCoverVertices,
    waterCovers: renderer.waterCoverVertices
  };
  const bufferByKey = {
    landCorrections: renderer.landCorrectionBuffer,
    waterCorrections: renderer.waterCorrectionBuffer,
    landCovers: renderer.landCoverBuffer,
    waterCovers: renderer.waterCoverBuffer
  };
  const spansByKey = {
    landCorrections: [],
    waterCorrections: [],
    landCovers: [],
    waterCovers: []
  };
  for (const gridCell of gridCells) {
    let color;
    for (const key of Object.keys(verticesByKey)) {
      const vertices = verticesByKey[key];
      const cellRanges = ranges[key]?.get(gridCell);
      if (!cellRanges?.length) continue;
      color ??= colorForCell(gridCell, renderer.map, renderer.colorMode, renderer.viewOptions);
      for (const range of cellRanges) {
        for (let offset = range.start; offset < range.end; offset += 6) {
          vertices[offset + 2] = color[0];
          vertices[offset + 3] = color[1];
          vertices[offset + 4] = color[2];
        }
        spansByKey[key].push(range);
      }
    }
  }
  let uploadedSpans = 0;
  for (const key of Object.keys(verticesByKey)) {
    const vertices = verticesByKey[key];
    const merged = mergeSurfaceRanges(spansByKey[key]);
    if (!merged.length || !(vertices instanceof Float32Array)) continue;
    renderer.gl.bindBuffer(renderer.gl.ARRAY_BUFFER, bufferByKey[key]);
    for (const range of merged) {
      renderer.gl.bufferSubData(renderer.gl.ARRAY_BUFFER, range.start * Float32Array.BYTES_PER_ELEMENT, vertices.subarray(range.start, range.end));
      uploadedSpans += 1;
    }
  }
  return uploadedSpans;
}

function refreshSurfacePatchCellColors(renderer, gridCells) {
  if (!(renderer.surfacePatchVertices instanceof Float32Array) || !renderer.surfacePatchCellRanges.size) return 0;
  const cells = new Set((gridCells || []).map(Number));
  let changed = 0;
  for (const gridCell of cells) {
    const range = renderer.surfacePatchCellRanges.get(gridCell);
    if (!range) continue;
    const color = colorForCell(gridCell, renderer.map, renderer.colorMode, renderer.viewOptions);
    const side = Number(renderer.map.grid.cells.h[gridCell]) >= 20 ? 0.25 : 0.75;
    for (let offset = range.start; offset < range.end; offset += 6) {
      renderer.surfacePatchVertices[offset + 2] = color[0];
      renderer.surfacePatchVertices[offset + 3] = color[1];
      renderer.surfacePatchVertices[offset + 4] = color[2];
      renderer.surfacePatchVertices[offset + 5] = side;
    }
    changed++;
  }
  if (!changed) return 0;
  renderer.recordBufferUpload("surface-patch-color", () => {
    renderer.gl.bindBuffer(renderer.gl.ARRAY_BUFFER, renderer.surfacePatchBuffer);
    renderer.gl.bufferData(renderer.gl.ARRAY_BUFFER, renderer.surfacePatchVertices, renderer.gl.DYNAMIC_DRAW);
  }, {bufferGroup: "surface"});
  return changed;
}

function isUndevelopedWorldPoint(map, world) {
  const width = Number(map?.metadata?.graphWidth) || 0;
  const height = Number(map?.metadata?.graphHeight) || 0;
  return !Number.isFinite(world?.x)
    || !Number.isFinite(world?.y)
    || world.x < 0
    || world.y < 0
    || world.x > width
    || world.y > height;
}

function buildUndevelopedPickResult(map, world, reason, candidates = 0) {
  return {
    invalidMapArea: true,
    invalidReason: reason,
    gridCell: null,
    packCell: null,
    worldX: roundValue(world?.x ?? 0),
    worldY: roundValue(world?.y ?? 0),
    graphWidth: map?.metadata?.graphWidth || 0,
    graphHeight: map?.metadata?.graphHeight || 0,
    candidates
  };
}

function applyMapStageBackground(stage, map, theme) {
  const background = theme?.canvas?.background || map?.layers?.background;
  if (!stage) return;
  if (stage.dataset) stage.dataset.visualTheme = theme?.id || "default";
  if (background) stage.style.backgroundColor = rgbaCss(background);
  applyVisualThemeCssVariables(stage, theme);
}

function applyVisualThemeCssVariables(stage, theme) {
  const labels = theme?.labels || {};
  const legend = theme?.legend || {};
  const scaleBar = theme?.scaleBar || {};
  const canvasFilter = theme?.effects?.canvasFilter || "none";
  stage.style.setProperty("--theme-canvas-filter", canvasFilter);
  setThemeCssColor(stage, "--theme-legend-bg", legend.background);
  setThemeCssColor(stage, "--theme-legend-border", legend.border);
  setThemeCssColor(stage, "--theme-legend-text", legend.text);
  setThemeCssColor(stage, "--theme-legend-muted", legend.muted);
  setThemeCssColor(stage, "--theme-legend-swatch-border", legend.swatchBorder);
  setThemeCssColor(stage, "--theme-scale-bg", scaleBar.background);
  setThemeCssColor(stage, "--theme-scale-border", scaleBar.border);
  setThemeCssColor(stage, "--theme-scale-line", scaleBar.foreground);
  setThemeCssColor(stage, "--theme-scale-text", scaleBar.text);
  setThemeCssColor(stage, "--theme-city-label", labels.city);
  setThemeCssColor(stage, "--theme-city-label-halo", labels.cityHalo);
  setThemeCssColor(stage, "--theme-city-label-halo-soft", labels.cityHalo);
  setThemeCssColor(stage, "--theme-state-label", labels.state);
  setThemeCssColor(stage, "--theme-state-label-shadow", labels.stateShadow);
  setThemeCssColor(stage, "--theme-state-label-glow", labels.stateShadow);
  setThemeCssColor(stage, "--theme-custom-label", labels.custom);
  setThemeCssColor(stage, "--theme-custom-label-bg", labels.customBackground);
  setThemeCssColor(stage, "--theme-custom-label-border", labels.customBorder);
}

function setThemeCssColor(stage, property, color) {
  if (Array.isArray(color)) stage.style.setProperty(property, rgbaCss(color));
  else stage.style.removeProperty(property);
}

function rgbaCss(color) {
  const channel = value => Math.max(0, Math.min(255, Math.round((Number(value) || 0) * 255)));
  const alpha = Math.max(0, Math.min(1, Number(color?.[3] ?? 1)));
  return `rgba(${channel(color?.[0])}, ${channel(color?.[1])}, ${channel(color?.[2])}, ${alpha})`;
}

function defaultLocateMinScale(object) {
  return isPointObjectKind(object?.kind) ? 1.25 : 0.35;
}

function selectionPoint(map, selection) {
  if (selection?.kind === OBJECT_KIND.ZONE || selection?.kind === OBJECT_KIND.LABEL && selection.targetKind === LABEL_TARGET_KIND.ZONE) {
    const zone = (map?.zones?.zones || map?.pack?.zones || []).find(item => Number(item?.i ?? item?.id) === Number(selection.targetId ?? selection.id));
    return wildernessLabelAnchor(map.pack, zone);
  }
  if (selection?.kind === OBJECT_KIND.LABEL && selection.targetKind === LABEL_TARGET_KIND.STATE) {
    const state = map.politics.states[selection.targetId ?? selection.id];
    const placement = stateLabelPlacement(map, state, state?.fullName || state?.name || "");
    return placement ? {x: placement.x, y: placement.y} : null;
  }
  if (selection?.kind === OBJECT_KIND.LABEL && selection.targetKind === LABEL_TARGET_KIND.PROVINCE) {
    const province = map.politics.provinces[selection.targetId ?? selection.id];
    const placement = provinceLabelPlacement(map, province);
    return placement ? {x: placement.x, y: placement.y} : null;
  }
  if (selection?.kind === OBJECT_KIND.LABEL && selection.targetKind === LABEL_TARGET_KIND.CUSTOM) {
    const label = (map.labels?.custom || []).find(item => item.id === (selection.targetId ?? selection.id));
    return label ? {x: label.x, y: label.y} : null;
  }
  if (selection?.kind === OBJECT_KIND.CITY || selection?.kind === OBJECT_KIND.LABEL) {
    const city = map.settlements.cities[selection.id];
    return city && !city.removed ? {x: city.x, y: city.y} : null;
  }
  if (selection?.kind === OBJECT_KIND.MARKER) {
    const marker = (map.markers?.markers || []).find(item => Number(item?.id) === Number(selection.id));
    return marker ? {x: marker.x, y: marker.y} : null;
  }
  if (selection?.kind === OBJECT_KIND.NOTE) {
    const note = (map?.notes?.notes || []).find(item => item?.kind === OBJECT_KIND.NOTE && String(item.objectId) === String(selection.id));
    return note && Number.isFinite(Number(note.x)) && Number.isFinite(Number(note.y)) ? {x: Number(note.x), y: Number(note.y)} : null;
  }
  if (selection?.kind === OBJECT_KIND.MILITARY) {
    const regiment = findRegiment(map, selection);
    return regiment ? {x: regiment.x, y: regiment.y} : null;
  }
  if (selection?.kind === OBJECT_KIND.LAKE) {
    return lakeFeatureCenter(map, selection.id);
  }
  return null;
}

function getObjectBounds(map, object) {
  if (!map || !object) return null;
  if (object.kind === OBJECT_KIND.FEATURE) {
    const feature = map.pack?.features?.find(item => item && !item.removed && Number(item.i ?? item.id) === Number(object.id));
    const point = map.pack?.cells?.p?.[feature?.firstCell];
    return isWorldPoint(point) ? pointBounds(point[0], point[1], 48) : null;
  }
  if (object.kind === OBJECT_KIND.ECONOMY_MARKET) {
    const market = (map.pack?.markets || map.economy?.markets || []).find(item => item && !item.removed && Number(item.i ?? item.id) === Number(object.id));
    const point = map.pack?.cells?.p?.[market?.cell];
    return isWorldPoint(point) ? pointBounds(point[0], point[1], 48) : null;
  }
  if (object.kind === OBJECT_KIND.OCEAN_CURRENT || object.kind === OBJECT_KIND.MEASUREMENT) {
    const items = object.kind === OBJECT_KIND.OCEAN_CURRENT ? map.oceanCurrents?.currents : map.measurements?.items;
    const item = items?.find(item => String(item?.id) === String(object.id));
    return item?.points?.length ? pointsBounds(item.points, 42) : null;
  }
  if (object.kind === OBJECT_KIND.LABEL && object.targetKind === LABEL_TARGET_KIND.STATE) {
    return politicalBounds(map, {kind: OBJECT_KIND.STATE, id: object.targetId ?? object.id}, 48);
  }
  if (object.kind === OBJECT_KIND.LABEL && object.targetKind === LABEL_TARGET_KIND.PROVINCE) {
    return politicalBounds(map, {kind: OBJECT_KIND.PROVINCE, id: object.targetId ?? object.id}, 42);
  }
  if (object.kind === OBJECT_KIND.LABEL && object.targetKind === LABEL_TARGET_KIND.ZONE) {
    return zoneBounds(map, object.targetId ?? object.id, 42);
  }
  if (object.kind === OBJECT_KIND.LABEL && object.targetKind === LABEL_TARGET_KIND.CUSTOM) {
    const label = (map.labels?.custom || []).find(item => item.id === (object.targetId ?? object.id));
    return label ? pointBounds(label.x, label.y, 42) : null;
  }
  if (object.kind === OBJECT_KIND.CITY || object.kind === OBJECT_KIND.LABEL) {
    const city = map.settlements.cities[object.id];
    return city && !city.removed ? pointBounds(city.x, city.y, 42) : null;
  }
  if (object.kind === OBJECT_KIND.MARKER) {
    const marker = (map.markers?.markers || []).find(item => Number(item?.id) === Number(object.id));
    return marker ? pointBounds(marker.x, marker.y, 42) : null;
  }
  if (object.kind === OBJECT_KIND.NOTE) {
    const note = (map?.notes?.notes || []).find(item => item?.kind === OBJECT_KIND.NOTE && String(item.objectId) === String(object.id));
    return note && Number.isFinite(Number(note.x)) && Number.isFinite(Number(note.y)) ? pointBounds(Number(note.x), Number(note.y), 42) : null;
  }
  if (object.kind === OBJECT_KIND.MILITARY) {
    const regiment = findRegiment(map, object);
    return regiment ? pointBounds(regiment.x, regiment.y, 58) : null;
  }
  if (object.kind === OBJECT_KIND.ROUTE) {
    const route = map.settlements.routes.find(item => item.id === object.id);
    return route ? pointsBounds(route.points, 36) : null;
  }
  if (object.kind === OBJECT_KIND.TRADE_FLOW) {
    const points = tradeFlowBoundsPoints(map, object);
    return points ? pointsBounds(points, 60) : null;
  }
  if (object.kind === OBJECT_KIND.DIPLOMACY_RELATION) {
    const points = compositeConnectorPoints(map, object);
    return points ? pointsBounds(points, 60) : null;
  }
  if (object.kind === OBJECT_KIND.RIVER) {
    const river = map.rivers.rivers.find(item => item.id === object.id);
    if (!isRiverVisibleForRendering(map, river)) return null;
    if (!river) return null;
    const shore = riverShorePoints(map, river);
    const {points} = sampleRiverCenterline(river, shore);
    return pointsBounds(points.concat(...riverDeltaBranches(map, river, shore)), 42);
  }
  if (object.kind === OBJECT_KIND.LAKE) {
    return lakeFeatureBounds(map, object.id, 42);
  }
  if (object.kind === OBJECT_KIND.ZONE) {
    return zoneBounds(map, object.id, 48);
  }
  if (isPoliticalObjectKind(object.kind)) {
    return politicalBounds(map, object, 48);
  }
  return null;
}

function zoneBounds(map, zoneId, padding = 0) {
  const zone = (map?.zones?.zones || map?.pack?.zones || []).find(item => Number(item?.i ?? item?.id) === Number(zoneId));
  const points = (zone?.cells || []).map(cell => map?.pack?.cells?.p?.[cell]).filter(isWorldPoint);
  return points.length ? pointsBounds(points, padding) : null;
}

function pickLakeObject(map, pickResult) {
  const feature = lakeFeatureFromPickResult(map, pickResult);
  if (!feature) return null;
  const id = feature.i ?? feature.id;
  return {
    kind: OBJECT_KIND.LAKE,
    id,
    name: feature.name || `湖泊 #${id}`,
    type: feature.group || feature.type || "lake",
    area: feature.area || 0,
    cells: feature.cells || 0,
    height: feature.height,
    flux: feature.flux,
    evaporation: feature.evaporation,
    firstCell: feature.firstCell,
    packCell: pickResult.packCell,
    gridCell: pickResult.gridCell
  };
}

function lakeFeatureFromPickResult(map, pickResult) {
  if (!pickResult || pickResult.packCell === null || pickResult.packCell === undefined) return null;
  const featureId = map?.pack?.cells?.f?.[pickResult.packCell];
  const feature = map?.pack?.features?.[featureId];
  return isActiveLake(feature) ? feature : null;
}

function lakeFeature(map, featureId) {
  const id = Number(featureId);
  return (map?.pack?.features || []).find(feature => isActiveLake(feature) && Number(feature.i ?? feature.id) === id) || null;
}

function lakeFeaturePoints(map, featureId) {
  const feature = lakeFeature(map, featureId);
  if (!feature) return [];
  const id = Number(feature.i ?? feature.id);
  const cells = map?.pack?.cells;
  const points = [];
  for (let cell = 0; cell < (cells?.p?.length || 0); cell++) {
    if (Number(cells.f?.[cell]) !== id) continue;
    const point = cells.p[cell];
    if (isWorldPoint(point)) points.push(point);
  }
  const fallback = cells?.p?.[feature.firstCell];
  if (!points.length && isWorldPoint(fallback)) points.push(fallback);
  return points;
}

function lakeFeatureCenter(map, featureId) {
  const points = lakeFeaturePoints(map, featureId);
  if (!points.length) return null;
  const sum = points.reduce((total, point) => ({x: total.x + point[0], y: total.y + point[1]}), {x: 0, y: 0});
  return {x: sum.x / points.length, y: sum.y / points.length};
}

function lakeFeatureBounds(map, featureId, padding) {
  const points = lakeFeaturePoints(map, featureId);
  return points.length ? pointsBounds(points, padding) : null;
}

function politicalBounds(map, object, padding) {
  const field = POLITICAL_OBJECT_FIELD[object.kind] || POLITICAL_OBJECT_FIELD[OBJECT_KIND.REGION];
  let bounds = null;
  for (let cellIndex = 0; cellIndex < map.grid.cells.p.length; cellIndex++) {
    if (map.grid.cells[field][cellIndex] !== object.id) continue;
    const point = map.grid.points[map.grid.cells.p[cellIndex]];
    bounds = includePoint(bounds, point[0], point[1]);
  }
  return bounds ? expandBounds(bounds, padding) : null;
}

function pointsBounds(points, padding) {
  let bounds = null;
  for (const point of points) {
    if (!isWorldPoint(point)) continue;
    bounds = includePoint(bounds, point[0], point[1]);
  }
  return bounds ? expandBounds(bounds, padding) : null;
}

function tradeFlowBoundsPoints(map, object) {
  if (isWorldPoint(object.from) && isWorldPoint(object.to)) return [object.from, object.to];
  const deal = (map?.pack?.deals || []).find(item => item?.i === Number(object.id));
  if (!deal) return null;
  const seller = tradePartyInfo(map, deal.sellerType, deal.seller).point;
  const buyer = tradePartyInfo(map, deal.buyerType, deal.buyer).point;
  return isWorldPoint(seller) && isWorldPoint(buyer) ? [seller, buyer] : null;
}

function pointBounds(x, y, padding) {
  return expandBounds({minX: x, minY: y, maxX: x, maxY: y}, padding);
}

function setOverlayNodePosition(node, x, y) {
  setStylePropertyIfChanged(node, "--overlay-x", overlayCoordinateValue(x));
  setStylePropertyIfChanged(node, "--overlay-y", overlayCoordinateValue(y));
}

function clearOverlayEnteringClassNextFrame(node, className) {
  const view = node?.ownerDocument?.defaultView;
  if (!view?.requestAnimationFrame) {
    node?.classList.remove(className);
    return;
  }
  view.requestAnimationFrame(() => node.classList.remove(className));
}

function sameLabelPrefix(current, previous, length) {
  if (!Array.isArray(previous) || current.length !== length) return false;
  for (let index = 0; index < length; index++) {
    if (current[index] !== previous[index]) return false;
  }
  return true;
}

function overlayLabelPrewarmCssPx(rect) {
  return clamp(Math.max(rect.width, rect.height) * OVERLAY_LABEL_PREWARM_RATIO, OVERLAY_LABEL_PREWARM_MIN_CSS_PX, OVERLAY_LABEL_PREWARM_MAX_CSS_PX);
}

function overlayIconPrewarmCssPx(rect) {
  return clamp(Math.max(rect.width, rect.height) * OVERLAY_ICON_PREWARM_RATIO, OVERLAY_ICON_PREWARM_MIN_CSS_PX, OVERLAY_ICON_PREWARM_MAX_CSS_PX);
}

function expandedViewport(rect, padding) {
  return {left: -padding, top: -padding, right: rect.width + padding, bottom: rect.height + padding};
}

function appendLabelNodeText(node, item, documentRef, styleType, manualPath) {
  node.classList.toggle("manual-label-path", Boolean(manualPath));
  const political = manualPath || item.targetKind === LABEL_TARGET_KIND.STATE || item.targetKind === LABEL_TARGET_KIND.PROVINCE;
  const contentNode = documentRef.createElement("span");
  contentNode.className = `map-label-content${political ? " map-label-content--political" : ""}`;
  node.append(contentNode);
  if (!political) {
    setDynamicCanvasTextContent(contentNode, styleType, item.text);
    return {contentNode, glyphNodes: []};
  }
  node.setAttribute("aria-label", item.text);
  const glyphNodes = appendPoliticalGlyphs(contentNode, Array.from(item.text || ""), styleType);
  return {contentNode, glyphNodes};
}

function appendPoliticalGlyphs(contentNode, characters, styleType) {
  return characters.map(character => {
    const glyph = contentNode.ownerDocument.createElement("span");
    glyph.className = "political-label-glyph";
    glyph.setAttribute("aria-hidden", "true");
    setDynamicCanvasTextContent(glyph, styleType, character);
    contentNode.append(glyph);
    return glyph;
  });
}

function applyPoliticalLabelPlacement(item, placement, baseScreen = placement.anchor) {
  const prior = item.politicalPlacementSnapshot;
  applyFixedScreenLabelPlacement(item.node, baseScreen, placement.anchor);
  item.politicalOffsetX = placement.anchor.x - baseScreen.x;
  item.politicalOffsetY = placement.anchor.y - baseScreen.y;
  item.politicalPlacementSnapshot = {
    anchor: placement.anchor,
    projection: placement.projection,
    splitAt: placement.splitAt,
    fontSize: placement.fontSize,
    candidateIndex: placement.candidateIndex,
    bend: placement.bend,
    rootSize: placement.rootSize,
    glyphs: placement.glyphs,
    boxOffset: {
      left: placement.box.left - placement.anchor.x,
      right: placement.box.right - placement.anchor.x,
      top: placement.box.top - placement.anchor.y,
      bottom: placement.box.bottom - placement.anchor.y
    },
    collides: placement.collides,
    cityCollides: placement.cityCollides
  };
  setStylePropertyIfChanged(item.node, "--label-box-width", `${placement.rootSize.width}px`);
  setStylePropertyIfChanged(item.node, "--label-box-height", `${placement.rootSize.height}px`);
  if (item.targetKind === "state") {
    const text = placement.glyphs.map(glyph => glyph.character).join("");
    if ((item.displayText ?? item.text) !== text) {
      item.contentNode.replaceChildren();
      item.glyphNodes = appendPoliticalGlyphs(item.contentNode, placement.glyphs.map(glyph => glyph.character), "state");
    }
    item.displayText = text;
  }
  if (item.targetKind === "state" || item.manualPath) {
    const fontSize = placement.fontSize ?? item.resolvedStyle.fontSize;
    setStylePropertyIfChanged(item.contentNode, "font-size", `${fontSize}px`);
    applyLabelEffectDimensions(item.node, item.resolvedStyle, placement.mapScale ?? 1, fontSize / item.resolvedStyle.fontSize);
  }
  for (let index = 0; index < item.glyphNodes.length; index++) {
    const glyph = item.glyphNodes[index];
    const layout = placement.glyphs[index];
    if (!layout) continue;
    // 纯平移会改变命中框的屏幕坐标，但同一个省名的字形相对位置通常不变。
    const previous = item.targetKind === "province" && prior?.glyphs[index];
    if (previous && previous.x === layout.x && previous.y === layout.y && previous.angle === layout.angle) continue;
    setStylePropertyIfChanged(glyph, "--glyph-x", overlayCoordinateValue(layout.x));
    setStylePropertyIfChanged(glyph, "--glyph-y", overlayCoordinateValue(layout.y));
    setStylePropertyIfChanged(glyph, "--label-rotation", `${layout.angle}deg`);
  }
}

function applyFixedScreenLabelPlacement(node, baseScreen, visualAnchor) {
  setOverlayNodePosition(node, baseScreen.x, baseScreen.y);
  setStylePropertyIfChanged(node, "--label-offset-x", overlayCoordinateValue(visualAnchor.x - baseScreen.x));
  setStylePropertyIfChanged(node, "--label-offset-y", overlayCoordinateValue(visualAnchor.y - baseScreen.y));
}

function setOverlayItemClassFlag(item, cacheKey, className, enabled) {
  if (item[cacheKey] === enabled) return;
  item.node.classList.toggle(className, enabled);
  item[cacheKey] = enabled;
}

function setOverlayItemStyleValue(item, cacheKey, name, value) {
  if (item[cacheKey] === value) return;
  item.node.style.setProperty(name, value);
  item[cacheKey] = value;
}

function setStylePropertyIfChanged(node, name, value) {
  if (node.style.getPropertyValue(name) === value) return;
  node.style.setProperty(name, value);
}

function overlayCoordinateValue(value) {
  const rounded = Math.round(Number(value || 0) * 10) / 10;
  return `${Object.is(rounded, -0) ? 0 : rounded}px`;
}

function includePoint(bounds, x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return bounds;
  if (!bounds) return {minX: x, minY: y, maxX: x, maxY: y};
  bounds.minX = Math.min(bounds.minX, x);
  bounds.minY = Math.min(bounds.minY, y);
  bounds.maxX = Math.max(bounds.maxX, x);
  bounds.maxY = Math.max(bounds.maxY, y);
  return bounds;
}

function expandBounds(bounds, padding) {
  return {
    minX: bounds.minX - padding,
    minY: bounds.minY - padding,
    maxX: bounds.maxX + padding,
    maxY: bounds.maxY + padding
  };
}

function getLabelCities(map, labelOptions = {}) {
  const maxCityLabels = normalizeMaxCityLabels(labelOptions.maxCityLabels, DEFAULT_MAX_CITY_LABELS);
  const manualPriorities = hasManualLabelPriorities(map);
  const candidates = [...map.settlements.cities]
    .filter(city => city && !city.removed && Number.isInteger(city.id))
    .filter(city => !isGeneratedLabelHidden(map, LABEL_TARGET_KIND.CITY, city.id))
    .map(city => {
      const priority = scoreCityLabel(city);
      return {
        city,
        priority,
        layout: manualPriorities ? resolveLabelLayout(map, LABEL_TARGET_KIND.CITY, city.id, city, {x: city.x, y: city.y, priority}) : null
      };
    });
  const ranked = manualPriorities
    ? sortLabelItemsByPriority(candidates)
    : candidates.sort((a, b) => b.priority - a.priority);
  return ranked
    .slice(0, maxCityLabels)
    .map((item, rank) => ({
      targetKind: LABEL_TARGET_KIND.CITY,
      targetId: item.city.id,
      text: item.city.name,
      x: item.city.x,
      y: item.city.y,
      priority: item.priority,
      city: item.city,
      rank,
      minScale: minLabelScale(item.city, rank, maxCityLabels)
    }));
}

function getLabelStates(map, stateIds = null, placements = null) {
  return (map?.politics?.states || [])
    .filter(state => state && (state.i || state.id) && !state.removed)
    .filter(state => !isGeneratedLabelHidden(map, LABEL_TARGET_KIND.STATE, state.i ?? state.id))
    .map((state, rank) => {
      if (stateIds && !stateIds.has(Number(state.i ?? state.id))) return null;
      const text = state.fullName || state.name || `国家 #${state.i ?? state.id}`;
      const id = Number(state.i ?? state.id);
      const placement = placements?.has(id) ? placements.get(id) : stateLabelPlacement(map, state, text);
      return placement ? {
        targetKind: LABEL_TARGET_KIND.STATE,
        targetId: state.i ?? state.id,
        text,
        x: placement.x,
        y: placement.y,
        rotation: placement.rotation,
        componentCells: placement.componentCells,
        componentCellSet: placement.componentCellSet,
        placementSource: placement.source,
        anchorCell: placement.cell,
        priority: Number(state.area || 0) + Number(state.burgs || 0) * 100,
        state,
        rank,
        minScale: 0
      } : null;
    })
    .filter(Boolean)
    .sort((a, b) => b.priority - a.priority);
}

function getLabelProvinces(map, provinceIds = null) {
  return (map?.politics?.provinces || [])
    .filter(province => province && (province.i || province.id) && !province.removed)
    .filter(province => !provinceIds || provinceIds.has(Number(province.i ?? province.id)))
    .filter(province => !isGeneratedLabelHidden(map, LABEL_TARGET_KIND.PROVINCE, province.i ?? province.id))
    .map((province, rank) => {
      const text = province.fullName || province.name || `省份 #${province.i ?? province.id}`;
      const placement = provinceLabelPlacement(map, province);
      return placement ? {
        targetKind: LABEL_TARGET_KIND.PROVINCE,
        targetId: province.i ?? province.id,
        text,
        x: placement.x,
        y: placement.y,
        rotation: 0,
        priority: Number(province.area || 0) + Number(province.burgs || 0) * 40,
        province,
        rank,
        minScale: 0.8
      } : null;
    })
    .filter(Boolean)
    .sort((a, b) => b.priority - a.priority);
}

function getLabelZones(map) {
  return (map?.zones?.zones || map?.pack?.zones || [])
    .filter(zone => zone && !zone.hidden && zone.name)
    .map((zone, rank) => {
      const anchor = wildernessLabelAnchor(map.pack, zone);
      return anchor ? {
        targetKind: LABEL_TARGET_KIND.ZONE,
        targetId: Number(zone.i ?? zone.id),
        text: zone.name,
        x: anchor.x,
        y: anchor.y,
        anchorCell: anchor.cell,
        priority: 80 + Math.min(120, zone.cells?.length || 0),
        zone,
        rank,
        minScale: 0.65
      } : null;
    })
    .filter(Boolean);
}

function zoneLabelLayerVisible(zone, visibility) {
  // 仅打开名称时可单看标注，有填色时只标注选中的类别。
  if (visibility.zoneWilderness === false && visibility.zoneEvents === false && visibility.zoneNatural === false) return true;
  if (zone?.source === "auto-wilderness") return visibility.zoneWilderness !== false;
  if ((zone?.category || "event") === "event") return visibility.zoneEvents !== false;
  return visibility.zoneNatural !== false;
}

function getCustomLabels(map) {
  return (map?.labels?.custom || [])
    .filter(label => label && Number.isFinite(label.x) && Number.isFinite(label.y) && label.text)
    .map((label, rank) => ({
      targetKind: LABEL_TARGET_KIND.CUSTOM,
      targetId: label.id,
      text: label.text,
      x: label.x,
      y: label.y,
      priority: 90000 - rank,
      custom: label,
      rank,
      minScale: 0.25
    }));
}

export function collectLabelLayoutItems(map, {labelOptions = {}, visualTheme = {}} = {}) {
  const source = [
    ...getLabelStates(map),
    ...getLabelProvinces(map),
    ...getLabelCities(map, labelOptions),
    ...getLabelZones(map),
    ...getCustomLabels(map)
  ].map(item => {
    const styleType = labelStyleTypeForTarget(item.targetKind, item.city);
    const resolvedStyle = resolveLabelStyle(map, styleType, visualTheme);
    const layout = resolveLabelLayout(map, item.targetKind, item.targetId, item.city, {
      x: item.x,
      y: item.y,
      priority: item.priority,
      minScale: item.minScale
    });
    return {
      ...item,
      x: layout.position.x,
      y: layout.position.y,
      minScale: layout.minScale,
      styleType,
      resolvedStyle,
      layout,
      metrics: estimateLabelTextBox(item.text, resolvedStyle)
    };
  });
  return hasManualLabelPriorities(map) ? sortLabelItemsByPriority(source) : source;
}

function getCityIconItems(map, retained = null) {
  const cities = [...(map?.settlements?.cities || [])];
  const scaleContext = createCityScaleContext(cities, map?.pack?.burgs);
  return cities
    .filter(city => city && !city.removed && Number.isInteger(city.id) && Number.isFinite(city.x) && Number.isFinite(city.y))
    .map(city => ({city, priority: scoreCityIcon(city)}))
    .sort((a, b) => b.priority - a.priority)
    .map(({city, priority}, rank) => {
      const old = retained?.models.get(String(city.id));
      if (old && !retained.changed.has(city.id) && old.city === city && old.priority === priority) {
        return old.rank === rank ? old : {...old, rank};
      }
      const culture = map?.society?.cultures?.[city.culture] || map?.pack?.cultures?.[city.culture] || null;
      const burg = map?.pack?.burgs?.[city.burgId] || null;
      const scale = deriveCityScale(city, scaleContext, burg);
      const roles = cityRoleKeys(city, burg);
      const visual = resolveCityVisual(city, culture, burg?.visual, scaleContext, burg);
      const silhouette = visual.manual ? visual.silhouette : cityRoleSilhouette(roles, visual.silhouette);
      return {
        id: city.id,
        city,
        name: city.name || `城镇 #${city.id + 1}`,
        kind: scale,
        scale,
        roles,
        silhouette,
        tooltip: cityIconTooltip(city, cityRoleScaleLabel(city, scaleContext, burg)),
        priority,
        rank,
        population: Number(city.population || 0),
        cultureId: Number.isInteger(city.culture) ? city.culture : null,
        visual,
        x: city.x,
        y: city.y,
        minScale: cityIconMinScale(city, scale, rank)
      };
    });
}

function cityRoleSilhouette(roles, fallback) {
  return ["capital", "provincial", "port"].find(role => roles.includes(role)) || fallback;
}

function scoreCityIcon(city) {
  return (city.capital ? 800 : 0) + (city.provincial ? 320 : 0) + (city.port ? 120 : 0) + Number(city.population || 0) * 2;
}

function cityIconMinScale(city, scale, _rank) {
  const scaleThreshold = scale === "city" ? 1.45 : scale === "town" ? 1.9 : scale === "village" ? 2.15 : 2.35;
  const roleThreshold = city.capital ? 0.95 : city.provincial ? 1.2 : city.port ? 1.45 : scaleThreshold;
  return Math.min(scaleThreshold, roleThreshold);
}

function cityIconTooltip(city, roleScaleLabel) {
  const population = Number(city.population || 0);
  const populationText = population > 0 ? `，人口 ${formatPopulationPeople(population)}` : "";
  return `${city.name || "城镇"} / ${roleScaleLabel}${populationText}`;
}

function cityIconBoxForItem(item, screen, sizeScale) {
  const width = CITY_ICON_BASE_WIDTH * sizeScale;
  const height = CITY_ICON_BASE_HEIGHT * sizeScale;
  return {
    left: screen.x - width / 2,
    right: screen.x + width / 2,
    top: screen.y - height * 0.82,
    bottom: screen.y + height * 0.18,
    item
  };
}

function cityIconScale(scale, item) {
  return cityIconCssSize(scale, item.scale, CITY_ICON_BASE_CSS_SIZE, item.maxSizeFactor, item.roles).factor;
}

function displayedCityIconScale(scale, item) {
  if (item.spacingLimit == null) return cityIconScale(scale, item);
  return cityIconCssSize(scale, item.scale, CITY_ICON_BASE_CSS_SIZE, item.spacingLimit, item.roles).factor;
}

function cityIconPrewarmCssPx(rect) {
  return clamp(Math.max(rect.width, rect.height) * CITY_ICON_PREWARM_RATIO, CITY_ICON_PREWARM_MIN_CSS_PX, CITY_ICON_PREWARM_MAX_CSS_PX);
}

function avoidNeighborCityIcons(box, anchor, icons, occupied, padding) {
  let left = 0, right = 0;
  for (const icon of icons) {
    if (!boxesOverlap(icon, box, 1)) continue;
    left = Math.min(left, icon.left - box.right - 2);
    right = Math.max(right, icon.right - box.left + 2);
  }
  if (!left) return;
  // 保持字底到本城图标的净空，且本城锚点须在文字正下方。
  for (const dx of (-left <= right ? [left, right] : [right, left])) {
    if (Math.abs(dx) > (box.right - box.left) / 2) continue;
    const shifted = {...box, left: box.left + dx, right: box.right + dx};
    if (boxesOverlapAny(icons, shifted, 1) || boxesOverlapAny(occupied, shifted, padding)) continue;
    anchor.x += dx;
    box.left = shifted.left;
    box.right = shifted.right;
    return;
  }
}

function overlayLabelAnchor(renderer, item, screen, _scale, preparePan = false) {
  if (item.targetKind !== LABEL_TARGET_KIND.CITY) return {x: screen.x, y: screen.y - 6};
  const cityIcon = renderer.cityIconItemsById?.get(String(item.targetId));
  const iconVisible = Boolean(cityIcon) && renderer.layerVisibility.cities !== false;
  const iconScale = cityIcon ? cityIconScale(12, cityIcon) : 0;
  const offsetY = cityLabelAnchorOffset({
    iconVisible,
    iconHeight: CITY_ICON_BASE_HEIGHT,
    iconScale
  });
  const clearance = String(Math.round(-offsetY * 100) / 100);
  if (!preparePan && item.node.dataset.cityIconClearance !== clearance) item.node.dataset.cityIconClearance = clearance;
  return {x: screen.x, y: screen.y + offsetY};
}

function bindHomelandSeats(labels, icons) {
  // 只在图文数据更新时取全图资料。滚轮、平移、图层开关和当前可见对象均不参与决定字位。
  const iconById = new Map(icons.map(icon => [icon.id, icon]));
  const groups = new Map();
  for (const {targetKind, targetId, city, metrics, layout, manualPath, x, y} of labels) {
    if (targetKind !== LABEL_TARGET_KIND.CITY || !(city?.capital || city?.provincial) || layout.locked || manualPath) continue;
    const icon = iconById.get(targetId);
    if (!icon) continue;
    const gap = -cityLabelAnchorOffset({iconVisible: true, iconHeight: CITY_ICON_BASE_HEIGHT, iconScale: cityIconScale(12, icon)});
    if (!groups.has(city.state)) groups.set(city.state, []);
    groups.get(city.state).push({x, y, width: metrics.width, height: metrics.height, gap, capital: city.capital});
  }
  const provinces = new Map();
  for (const item of labels) {
    if (item.targetKind !== LABEL_TARGET_KIND.PROVINCE || !item.province || item.layout?.locked || item.manualPath) continue;
    const id = item.province.state;
    if (!provinces.has(id)) provinces.set(id, []);
    provinces.get(id).push({x: item.x, y: item.y, area: item.province.area, size: item.resolvedStyle.fontSize});
  }
  for (const item of labels) {
    if (item.targetKind !== LABEL_TARGET_KIND.STATE || item.layout.locked || item.manualPath) continue;
    const seats = groups.get(item.targetId);
    const sites = provinces.get(item.targetId);
    if (item.homelandLayout && (JSON.stringify(seats) !== JSON.stringify(item.homelandSeats)
      || JSON.stringify(sites) !== JSON.stringify(item.homelandProvinces))) item.homelandLayout = null;
    item.homelandSeats = seats;
    item.homelandProvinces = sites;
  }
}

function reusableRelocationLabel(previous, item) {
  if (item.targetKind !== LABEL_TARGET_KIND.CITY && item.targetKind !== LABEL_TARGET_KIND.PROVINCE) return false;
  if (previous.targetKind !== item.targetKind || previous.targetId !== item.targetId || previous.manualPath
    || previous.x !== item.x || previous.y !== item.y || previous.styleType !== item.styleType || previous.text !== item.text
    || previous.layout.priority !== item.layout.priority || previous.layout.locked !== item.layout.locked
    || previous.layout.manualPriority !== item.layout.manualPriority) return false;
  if (item.targetKind === LABEL_TARGET_KIND.CITY && previous.node.classList.contains("capital") !== Boolean(item.city?.capital)) return false;
  const keys = Object.keys(item.resolvedStyle);
  return keys.length === Object.keys(previous.resolvedStyle).length
    && keys.every(key => Object.is(item.resolvedStyle[key], previous.resolvedStyle[key]));
}

function reusableIconNodes(overlay, sources, items) {
  if (sources.length !== items?.length) return false;
  return sources.every((source, index) => {
    const current = items[index];
    if (current?.node?.parentNode !== overlay) return false;
    for (const key of Object.keys(source)) {
      if (key === "regiment" || Object.is(current[key], source[key])) continue;
      if (key !== "visual" && key !== "rendererUnitPreferences") return false;
      if (JSON.stringify(current[key]) !== JSON.stringify(source[key])) return false;
    }
    return true;
  });
}

function createMarkerIconItem(documentRef, item, theme) {
  const node = documentRef.createElement("span");
  node.className = markerIconClassName(item);
  node.title = item.tooltip;
  node.setAttribute("aria-label", item.tooltip);
  node.dataset.markerId = String(item.id);
  node.dataset.markerCategory = item.category || "marker";
  applyMarkerIconPalette(node, item, theme);
  const content = documentRef.createElement("span");
  content.className = "marker-map-icon-content map-overlay-fixed-content";
  content.innerHTML = markerIconSvg(item);
  node.append(content);
  return {...item, node, box: null, visible: false, buffered: false};
}

function getMarkerIconItems(map) {
  return markerPresentationRecords(map)
    .filter(marker => marker && Number.isFinite(marker.x) && Number.isFinite(marker.y))
    .sort((a, b) => markerIconPriority(b) - markerIconPriority(a))
    .map(marker => {
      const visual = resolveMarkerIconVisual(marker.type, marker.visual || marker.data?.visual || {});
      return {
        id: marker.id,
        marker,
        type: marker.type,
        label: marker.label,
        name: marker.name || marker.label || `标记 #${marker.id + 1}`,
        tooltip: markerIconTooltip(marker),
        category: marker.category || visual.category,
        resourceKey: marker.resourceKey || null,
        economicValue: Number(marker.economicValue || 0),
        visual,
        x: marker.x,
        y: marker.y
      };
    });
}

function markerIconPriority(marker) {
  const categoryScore = marker.category === "resource" ? 1000 : marker.category === "infrastructure" || marker.category === "trade" ? 400 : 0;
  return categoryScore + Number(marker.economicValue || 0) * 12 + (marker.type === "water-sources" ? 80 : 0);
}

function markerIconTooltip(marker) {
  const value = Number(marker.economicValue || 0);
  const valueText = value > 0 ? `，潜力 ${roundValue(value)}` : "";
  return `${marker.name || marker.label || "标记"} / ${marker.categoryLabel || marker.category || "标记"}${valueText}`;
}

function markerObjectFromIconItem(item) {
  const marker = item.marker || {};
  return {
    kind: OBJECT_KIND.MARKER,
    id: marker.id ?? item.id,
    type: marker.type || item.type,
    label: marker.label || item.label,
    icon: marker.icon,
    category: marker.category || item.category,
    categoryLabel: marker.categoryLabel,
    resourceKey: marker.resourceKey || item.resourceKey,
    resourceLabel: marker.resourceLabel,
    economicValue: marker.economicValue ?? item.economicValue,
    name: marker.name || item.name,
    cell: marker.cell,
    packCell: marker.packCell,
    data: marker.data,
    distance: 0,
    candidateCount: 1
  };
}

function markerIconClassName(item) {
  const classes = ["marker-map-icon"];
  if (item.category) classes.push(`marker-map-icon--${item.category}`);
  if (item.resourceKey) classes.push("marker-map-icon--resource");
  return classes.join(" ");
}

function getMilitaryIconItems(map, unitPreferences = {}) {
  return militaryRegiments(map)
    .sort((a, b) => Number(b.a || 0) - Number(a.a || 0))
    .map(regiment => {
      const iconVariant = regimentIconVariant(regiment);
      const troops = Number(regiment.a || 0);
      const troopTextWidth = Math.min(18, String(formatMilitaryTroops(troops, unitPreferences)).length * 3);
      return {
        id: regiment.id ?? `${regiment.state}:${regiment.i}`,
        regiment,
        stateId: regiment.state,
        regimentId: regiment.i,
        type: regiment.type,
        name: regiment.name || `军团 #${regiment.i}`,
        stateName: regiment.stateName || map?.politics?.states?.[regiment.state]?.name || "none",
        icon: iconVariant,
        iconVariant,
        iconLabel: MILITARY_ICON_LABELS[iconVariant],
        troops,
        boxBaseWidth: MILITARY_ICON_BASE_WIDTH + troopTextWidth,
        status: regiment.status,
        statusLabel: regiment.statusLabel,
        dominantUnit: regiment.dominantUnit,
        dominantUnitLabel: regiment.dominantUnitLabel,
        tooltip: militaryIconTooltip(regiment, map, unitPreferences),
        rendererUnitPreferences: unitPreferences,
        minScale: regiment.a >= 8000 ? MILITARY_ICON_MIN_SCALE * 0.82 : MILITARY_ICON_MIN_SCALE,
        x: regiment.x,
        y: regiment.y
      };
    });
}

function militaryRegiments(map) {
  return (map?.politics?.states || map?.pack?.states || [])
    .filter(state => state?.i && !state.removed)
    .flatMap(state => (state.military || []).map(regiment => ({
      ...regiment,
      stateName: state.name || state.fullName || `国家 #${state.i}`,
      state: regiment.state ?? state.i
    })))
    .filter(regiment => Number.isFinite(regiment.x) && Number.isFinite(regiment.y));
}

function militaryIconTooltip(regiment, map, unitPreferences = {}) {
  const state = map?.politics?.states?.[regiment.state] || map?.pack?.states?.[regiment.state];
  return `${state?.name || "国家"} / ${regiment.name || "军团"} / ${MILITARY_ICON_LABELS[regimentIconVariant(regiment)]} / ${regiment.statusLabel || "待命"} / ${formatMilitaryTroops(regiment.a, unitPreferences)}`;
}

function militaryIconClassName(item) {
  const classes = ["military-map-icon"];
  if (item.type === "fleet") classes.push("military-map-icon--fleet");
  classes.push(`military-map-icon--${item.iconVariant}`);
  return classes.join(" ");
}

function applyMilitaryLabelStatePalette(item, map, theme) {
  const state = map?.politics?.states?.[item.stateId] || map?.pack?.states?.[item.stateId];
  const ancient = isAncientTheme(theme);
  const palette = resolveMilitaryLabelPalette(state?.color);
  const border = ancient ? ancientDisplayHex(palette.stateColor) : palette.border;
  const colorKey = `${ancient}:${border}`;
  if (item.stateColorValue === colorKey) return;
  item.node.style.setProperty("--military-label-bg", ancient ? "rgba(54, 38, 18, 0.42)" : palette.background);
  item.node.style.setProperty("--military-label-border", border);
  item.node.dataset.stateColor = border;
  item.stateColorValue = colorKey;
}

function militaryObjectFromIconItem(item) {
  const regiment = item.regiment || {};
  return {
    kind: OBJECT_KIND.MILITARY,
    id: item.id,
    regimentId: regiment.i ?? item.regimentId,
    stateId: regiment.state ?? item.stateId,
    name: regiment.name || item.name,
    state: item.stateName,
    type: regiment.type || item.type,
    status: regiment.status || item.status,
    statusLabel: regiment.statusLabel || item.statusLabel,
    dominantUnit: regiment.dominantUnit || item.dominantUnit,
    dominantUnitLabel: regiment.dominantUnitLabel || item.dominantUnitLabel,
    troops: regiment.a ?? item.troops,
    units: regiment.u,
    icon: item.iconVariant || item.icon,
    iconVariant: item.iconVariant,
    iconLabel: item.iconLabel,
    cell: regiment.cell,
    x: regiment.x,
    y: regiment.y,
    distance: 0,
    candidateCount: 1
  };
}

function militaryIconScale(scale, item) {
  const troopBonus = item.troops >= 10000 ? 0.08 : item.troops >= 4000 ? 0.04 : 0;
  return clamp(0.82 + troopBonus + (scale - item.minScale) * 0.04, 0.78, 1.16);
}

function formatMilitaryTroops(value, unitPreferences = {}) {
  return formatMilitary(value, unitPreferences);
}

function colorForRegiment(regiment) {
  if (regiment.type === "fleet" || regiment.dominantUnit === "fleet") return [0.32, 0.68, 0.92, 0.92];
  if (regiment.dominantUnit === "cavalry") return [0.86, 0.66, 0.34, 0.94];
  if (regiment.dominantUnit === "archers") return [0.48, 0.74, 0.46, 0.94];
  if (regiment.dominantUnit === "artillery") return [0.82, 0.46, 0.34, 0.94];
  return [0.86, 0.82, 0.62, 0.94];
}

function findRegiment(map, object) {
  const idParts = String(object.id ?? "").split(":");
  const stateId = Number(object.stateId ?? object.state ?? idParts[0]);
  const regimentId = Number(object.regimentId ?? object.i ?? idParts[1]);
  const state = map?.politics?.states?.[stateId] || map?.pack?.states?.[stateId];
  return (state?.military || []).find(regiment => regiment.i === regimentId || regiment.id === object.id) || null;
}

function applyMarkerIconPalette(node, item, theme) {
  const palette = markerIconPalette(item, theme);
  node.style.setProperty("--marker-fill", palette.fill);
  node.style.setProperty("--marker-stroke", palette.stroke);
  node.style.setProperty("--marker-symbol", palette.symbol);
}

function markerIconPalette(item, theme) {
  const visual = item.visual || {};
  const categoryColor = normalizedCssColor(visual.categoryColor, theme);
  const palette = MARKER_ICON_PALETTES[visual.palette] || MARKER_ICON_PALETTES[item.category] || MARKER_ICON_PALETTES.mystery;
  const source = categoryColor ? {...palette, fill: categoryColor} : palette;
  return isAncientTheme(theme) ? Object.fromEntries(Object.entries(source).map(([key, color]) => [key, ancientDisplayHex(color)])) : source;
}

function normalizedCssColor(color, theme) {
  if (!Array.isArray(color) || color.length < 3) return null;
  const display = isAncientTheme(theme) ? ancientDisplayColor(color) : color;
  const [r, g, b] = display.map(value => Math.round(clamp(value, 0, 1) * 255));
  return `rgb(${r} ${g} ${b})`;
}

function markerIconSvg(item) {
  return renderMarkerIconSvg(item);
}

function markerIconBoxForItem(item, screen, scale) {
  const sizeScale = markerIconScale(scale);
  const width = MARKER_ICON_BASE_WIDTH * sizeScale;
  const height = MARKER_ICON_BASE_HEIGHT * sizeScale;
  return {
    left: screen.x - width / 2,
    right: screen.x + width / 2,
    top: screen.y - height,
    bottom: screen.y + 3 * sizeScale,
    item
  };
}

function markerIconScale(scale) {
  return clamp(0.86 + (scale - MARKER_ICON_MIN_SCALE) * 0.06, 0.86, 1.12);
}

function stateLabelPlacement(map, state, text = "") {
  return resolveStateLabelPlacement(map, state, text);
}

function provinceLabelAnchorRank(map, item, screen, rect, scale) {
  const {grid, metadata} = map;
  if (!grid?.metadata || !rect.width || !rect.height) return null;
  const dx = metadata.graphWidth / (rect.width * scale);
  const dy = metadata.graphHeight / (rect.height * scale);
  const territory = box => {
    const x = item.x + ((box.left + box.right) / 2 - screen.x) * dx;
    const y = item.y + ((box.top + box.bottom) / 2 - screen.y) * dy;
    if (x < 0 || y < 0 || x > metadata.graphWidth || y > metadata.graphHeight) return -1;
    const cell = gridCellForLabel(grid, x, y, metadata);
    return cell !== null && isLandCell(cell, map) ? grid.cells.province?.[cell] || 0 : -1;
  };
  return (box, glyphs) => {
    const center = territory(box);
    if (center < 0) return 1e6;
    let penalty = center === item.targetId ? 0 : 0.75;
    if (glyphs.length > 1) {
      const firstAtSea = territory(glyphs[0].box) < 0;
      const lastAtSea = territory(glyphs.at(-1).box) < 0;
      if (firstAtSea) penalty += 0.25;
      if (lastAtSea) penalty += 0.25;
      // 弯排或偶数字数的小岛省名，中心可能恰好落在两个离岸字之间。
      if (firstAtSea && lastAtSea && !glyphs.some(g => territory(g.box) >= 0)) penalty += 3;
    }
    return penalty;
  };
}

function provinceLabelPlacement(map, province) {
  if (!province) return null;
  if (isWorldPoint(province.pole)) return {x: province.pole[0], y: province.pole[1], rotation: 0};
  const center = Number.isInteger(province.center) ? province.center : null;
  const point = center === null ? null : map?.pack?.cells?.p?.[center];
  return isWorldPoint(point) ? {x: point[0], y: point[1], rotation: 0} : null;
}

function layoutStateInHomeland(renderer, item, screen, rect, obstacles, peers, padding, map = renderer.map, scale = renderer.camera.scale) {
  const sx = rect.width / map.metadata.graphWidth;
  const sy = rect.height / map.metadata.graphHeight;
  const outline = homelandOutline(map, item.componentCellSet);
  const {sites, banks} = homelandLabelSites(outline, item.x, item.y, item.rotation);
  const fits = (box, margin, site) => homelandContainsBox(outline,
    site.x + (box.left - margin) / sx, site.y + (box.top - margin) / sy,
    site.x + (box.right + margin) / sx, site.y + (box.bottom + margin) / sy);
  return placeHomelandLabel({item, screen, scale, sx, sy, sites, banks, outline, fits, obstacles, peers, padding});
}

function isSelectedOrHighlighted(selection, highlights, kind, id) {
  if (selection?.kind === kind && String(selection.id) === String(id)) return true;
  return highlights.some(item => item?.kind === kind && String(item.id) === String(id));
}

function sameSelectionTarget(previous, next) {
  if (previous === next) return true;
  if (!previous || !next || previous.kind !== next.kind) return false;
  if (String(previous.id ?? "") !== String(next.id ?? "")) return false;
  if (String(previous.targetKind ?? "") !== String(next.targetKind ?? "")) return false;
  return String(previous.targetId ?? "") === String(next.targetId ?? "");
}

function deduplicateObjectHighlights(objects) {
  const seen = new Set();
  const highlights = [];
  for (const object of Array.isArray(objects) ? objects : []) {
    if (!object?.kind) continue;
    const key = objectHighlightKey(object);
    if (seen.has(key)) continue;
    seen.add(key);
    highlights.push({...object});
  }
  return highlights;
}

function objectHighlightKey(object) {
  const targetKind = object.targetKind || "";
  const targetId = object.targetId ?? object.id ?? "";
  return `${object.kind}:${targetKind}:${targetId}`;
}

function sameRouteHighlightMembership(previous, next) {
  const previousKeys = new Set(previous.filter(item => item?.kind === OBJECT_KIND.ROUTE).map(objectHighlightKey));
  const nextKeys = new Set(next.filter(item => item?.kind === OBJECT_KIND.ROUTE).map(objectHighlightKey));
  if (previousKeys.size !== nextKeys.size) return false;
  for (const key of previousKeys) if (!nextKeys.has(key)) return false;
  return true;
}

function summarizeObjectHighlight(object) {
  return {
    kind: object.kind,
    id: object.id,
    ...(object.targetKind ? {targetKind: object.targetKind} : {}),
    ...(object.targetId !== undefined ? {targetId: object.targetId} : {}),
    name: object.name || ""
  };
}

export function buildPlaceholderSurfaceBundle(map, colorMode, viewOptions, shoreVisualPaths = null, stateVisualPaths = null, provinceVisualPaths = null, politicalVisualMeshes = null, cellVisualMesh = null) {
  const context = createRenderContext(map);
  const statePaths = colorMode === "states" ? stateVisualPaths || buildStateVisualPaths(map) : stateVisualPaths;
  const provincePaths = colorMode === "provinces" ? provinceVisualPaths || buildProvinceVisualPaths(map) : provinceVisualPaths;
  const politicalSurface = politicalSurfaceMeshForMode(colorMode, politicalVisualMeshes);
  const smoothCellBorders = viewOptions.smoothCellBorders !== false;
  if (smoothCellBorders && Number(cellVisualMesh?.triangulationUnfilledCells) > 0) {
    const error = new Error(`平滑表面仍有 ${cellVisualMesh.triangulationUnfilledCells} 个 cell 未覆盖`);
    error.code = "cell-visual-surface-unfilled";
    throw error;
  }
  const useGpuResidentSurface = Boolean(GPU_RESIDENT_COLOR_MODES[colorMode]);
  const useCellVisualMesh = smoothCellBorders && cellVisualMesh?.cells?.length && !useGpuResidentSurface;
  const usePoliticalSurface = smoothCellBorders && politicalSurface && !useGpuResidentSurface;
  const gridSurfaceCellRanges = new Map();
  const vertices = useCellVisualMesh ? buildCellVisualGridVertices(context, colorMode, viewOptions, cellVisualMesh) : [];
  if (useCellVisualMesh) encodeCellVisualSurfaceSides(vertices, cellVisualMesh, map);

  if (!useCellVisualMesh && usePoliticalSurface) {
    pushGridCells(
      vertices,
      context,
      colorMode,
      viewOptions,
      cellIndex => shouldDrawGridCellUnderPoliticalMesh(map, colorMode, cellIndex),
      (color, cellIndex) => withSurfaceSideAlpha(color, Number(map.grid.cells.h[cellIndex]) >= 20 ? "land" : "water"),
      (cellIndex, range) => gridSurfaceCellRanges.set(cellIndex, range)
    );
    pushMeshSurfaceVertices(vertices, politicalSurface, color => withSurfaceSideAlpha(color, "land"));
  } else if (!useCellVisualMesh) {
    pushGridCells(
      vertices,
      context,
      colorMode,
      viewOptions,
      () => true,
      (color, cellIndex) => withSurfaceSideAlpha(color, Number(map.grid.cells.h[cellIndex]) >= 20 ? "land" : "water"),
      (cellIndex, range) => gridSurfaceCellRanges.set(cellIndex, range)
    );
  }
  const shoreLayers = (smoothCellBorders || useGpuResidentSurface) && shouldDrawShoreVisualBands(colorMode) && shoreVisualPaths
    ? buildShoreSurfaceVertexLayers(context, colorMode, viewOptions, shoreVisualPaths)
    : emptyShoreSurfaceVertexLayers();
  const base = vertices instanceof Float32Array ? vertices : new Float32Array(vertices);
  const {cellRanges: shoreSurfaceCellRanges, ...shoreVertices} = shoreLayers;
  const gridCellIds = map.grid.cells.i;
  const lastGridCell = Number(gridCellIds[gridCellIds.length - 1]);
  const completeGridSurfaceRanges = !usePoliticalSurface
    && gridSurfaceCellRanges.size === gridCellIds.length
    && gridSurfaceCellRanges.get(lastGridCell)?.end === base.length;
  // 紧凑初载不保留逐格三角网。完整刷新仍须与初载使用相同的曲边校正面。
  const cellVisualCorrection = !useGpuResidentSurface ? new Float32Array()
    : cellVisualMesh?.cells?.length ? buildCellVisualSurfaceCorrection(map, cellVisualMesh)
      : buildCellVisualSurfaceCorrectionFromMap(map);
  return {
    base,
    cellVisualCorrection,
    shoreSurfaceEnabled: smoothCellBorders,
    smoothShoreSurfaceKey: useGpuResidentSurface ? gpuResidentShoreSurfaceKey(colorMode, viewOptions) : "",
    ...shoreVertices,
    surfaceCellRangesMode: useCellVisualMesh ? "cell-visual" : completeGridSurfaceRanges ? "grid-cells" : "unavailable",
    surfaceCellRanges: useCellVisualMesh
      ? buildSurfaceCellRanges(colorMode, viewOptions, cellVisualMesh, base.length)
      : completeGridSurfaceRanges ? gridSurfaceCellRanges : new Map(),
    shoreSurfaceCellRanges
  };
}

export function buildPlaceholderCompactSurfaceBundle(map, colorMode, viewOptions) {
  const useGpuResidentSurface = Boolean(GPU_RESIDENT_COLOR_MODES[colorMode]);
  if (!useGpuResidentSurface) return null;
  const context = createRenderContext(map);
  const compact = buildCompactGridCellSurfaceGeometry(context);
  const {cellRanges: shoreSurfaceCellRanges, ...shoreVertices} = emptyShoreSurfaceVertexLayers();
  return {
    mode: "gpu-resident-compact",
    ...compact,
    cellVisualCorrection: buildCellVisualSurfaceCorrectionFromMap(map),
    shoreSurfaceEnabled: viewOptions.smoothCellBorders !== false,
    smoothShoreSurfaceKey: gpuResidentShoreSurfaceKey(colorMode, viewOptions),
    ...shoreVertices,
    surfaceCellRangesMode: "grid-cells",
    shoreSurfaceCellRanges
  };
}

export function buildPlaceholderSurfaceColorPatch(map, colorMode, viewOptions, shoreVisualPaths, cellVisualMesh, scope = "all") {
  if (viewOptions?.smoothCellBorders === false || !cellVisualMesh?.cells?.length) {
    throw new Error("surface color patch 需要稳定的 cell visual geometry");
  }
  const normalizedScope = scope === "water" ? "water" : "all";
  const selected = (normalizedScope === "water"
    ? cellVisualMesh.cells.filter(cellMesh => Number(map.grid.cells.h[cellMesh.cell]) < 20)
    : [...cellVisualMesh.cells]).sort((left, right) => Number(left.cell) - Number(right.cell));
  const cellIds = new Uint32Array(selected.length);
  const colors = new Float32Array(selected.length * 4);
  for (let index = 0; index < selected.length; index++) {
    const cell = selected[index].cell;
    const color = colorForCell(cell, map, colorMode, viewOptions);
    cellIds[index] = cell;
    colors.set([color[0], color[1], color[2], Number(map.grid.cells.h[cell]) >= 20 ? 0.25 : 0.75], index * 4);
  }
  const shoreLayers = shouldDrawShoreVisualBands(colorMode)
    ? buildShoreSurfaceVertexLayers(createRenderContext(map), colorMode, viewOptions, shoreVisualPaths)
    : emptyShoreSurfaceVertexLayers();
  const {cellRanges: shoreSurfaceCellRanges, ...shoreVertices} = shoreLayers;
  return {
    mode: "cell-colors",
    scope: normalizedScope,
    cellIds,
    colors,
    ...shoreVertices,
    shoreSurfaceCellRanges
  };
}

function canReuseCellVisualSurfaceGeometry(renderer) {
  if (renderer.viewOptions?.smoothCellBorders === false || !renderer.cellVisualMesh?.cells?.length) return false;
  if (renderer.surfacePatchCells?.size) return false;
  if (!(renderer.surfaceVertices instanceof Float32Array) || !renderer.surfaceVertices.length) return false;
  if (!(renderer.surfaceCellRanges instanceof Map) || renderer.surfaceCellRanges.size !== renderer.cellVisualMesh.cells.length) return false;
  const lastCell = renderer.cellVisualMesh.cells.at(-1);
  const lastRange = lastCell ? renderer.surfaceCellRanges.get(lastCell.cell) : null;
  return lastRange?.end === renderer.surfaceVertices.length;
}

function recolorCellVisualSurfaceBundle(renderer) {
  const {
    map,
    colorMode,
    viewOptions,
    cellVisualMesh,
    surfaceVertices,
    surfaceCellRanges,
    cellVisualCorrectionGeometry,
    gpuResidentSmoothShoreSurfaceKey
  } = renderer;
  for (const cellMesh of cellVisualMesh.cells) {
    const range = surfaceCellRanges.get(cellMesh.cell);
    if (!range) continue;
    const color = colorForCell(cellMesh.cell, map, colorMode, viewOptions);
    const side = Number(map.grid.cells.h[cellMesh.cell]) >= 20 ? 0.25 : 0.75;
    for (let offset = range.start; offset < range.end; offset += 6) {
      surfaceVertices[offset + 2] = color[0];
      surfaceVertices[offset + 3] = color[1];
      surfaceVertices[offset + 4] = color[2];
      surfaceVertices[offset + 5] = side;
    }
  }
  const shoreLayers = shouldDrawShoreVisualBands(colorMode)
    ? buildShoreSurfaceVertexLayers(createRenderContext(map), colorMode, viewOptions, renderer.shoreVisualPaths)
    : emptyShoreSurfaceVertexLayers();
  const {cellRanges: shoreSurfaceCellRanges, ...shoreVertices} = shoreLayers;
  return {
    base: surfaceVertices,
    cellVisualCorrection: cellVisualCorrectionGeometry,
    smoothShoreSurfaceKey: gpuResidentSmoothShoreSurfaceKey,
    ...shoreVertices,
    surfaceCellRanges,
    shoreSurfaceCellRanges,
    shoreSurfaceEnabled: shouldDrawShoreVisualBands(colorMode)
  };
}

function encodeCellVisualSurfaceSides(vertices, cellVisualMesh, map) {
  let offset = 0;
  for (const cellMesh of cellVisualMesh?.cells || []) {
    const alpha = Number(map.grid.cells.h[cellMesh.cell]) >= 20 ? 0.25 : 0.75;
    const vertexCount = (cellMesh?.ndcTriangles?.length || 0) / 2;
    for (let vertex = 0; vertex < vertexCount; vertex++) vertices[offset + vertex * 6 + 5] = alpha;
    offset += vertexCount * 6;
  }
}

function emptyShoreSurfaceVertexLayers() {
  return {
    landCorrections: new Float32Array(),
    waterCorrections: new Float32Array(),
    landCovers: new Float32Array(),
    waterCovers: new Float32Array(),
    cellRanges: emptyShoreSurfaceCellRanges()
  };
}

function currentShoreSurfaceBundle(renderer) {
  return {
    landCorrections: renderer.landCorrectionVertices,
    waterCorrections: renderer.waterCorrectionVertices,
    landCovers: renderer.landCoverVertices,
    waterCovers: renderer.waterCoverVertices,
    cellRanges: renderer.shoreSurfaceCellRanges,
    shorePathEnds: renderer.shorePathEnds
  };
}

function gpuResidentShoreSurfaceOwnerKey(binding) {
  return binding ? JSON.stringify([
    binding.mapIdentity, Number(binding.sourceRevision), Number(binding.topologyRevision), Number(binding.renderGeneration)
  ]) : "";
}

export function buildGpuResidentShoreSurfacePrewarm(map, modes, viewOptions = {}, shoreVisualPaths = null) {
  const context = createRenderContext(map);
  const shore = shoreVisualPaths || buildShoreVisualPaths(map);
  const entries = [];
  for (const mode of [...new Set((modes || []).map(String))]) {
    if (!shouldDrawShoreVisualBands(mode)) continue;
    const bundle = buildShoreSurfaceVertexLayers(context, mode, viewOptions, shore);
    entries.push({mode, key: gpuResidentShoreSurfaceKey(mode, viewOptions), ...bundle});
  }
  return {entries};
}

function buildSurfaceCellRanges(colorMode, viewOptions, cellVisualMesh, surfaceFloatLength) {
  if (viewOptions?.smoothCellBorders === false || !cellVisualMesh?.cells?.length || !Number.isFinite(surfaceFloatLength)) return new Map();
  const ranges = new Map();
  let start = 0;
  for (const cellMesh of cellVisualMesh.cells) {
    const length = ((cellMesh?.ndcTriangles?.length || 0) / 2) * 6;
    if (!length) continue;
    ranges.set(cellMesh.cell, {start, end: start + length});
    start += length;
  }
  if (start > surfaceFloatLength || !colorMode) return new Map();
  return ranges;
}

function mergeSurfaceRanges(ranges) {
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  const merged = [];
  for (const range of sorted) {
    const previous = merged[merged.length - 1];
    if (previous && range.start - previous.end <= MAX_INCREMENTAL_SURFACE_GAP_FLOATS) {
      previous.end = Math.max(previous.end, range.end);
      continue;
    }
    merged.push({...range});
  }
  return merged;
}

export function shouldDrawShoreVisualBands(colorMode) {
  return Object.hasOwn(GPU_RESIDENT_COLOR_MODES, colorMode);
}

function combineVertexBuffers(primary, extra) {
  const primaryBuffer = primary instanceof Float32Array ? primary : new Float32Array(primary);
  if (!extra?.length) return primaryBuffer;
  const result = new Float32Array(primaryBuffer.length + extra.length);
  result.set(primaryBuffer, 0);
  result.set(extra, primaryBuffer.length);
  return result;
}

const SHORE_SURFACE_BUFFER_KEYS = Object.freeze({
  landCorrections: "landCorrectionBuffer",
  waterCorrections: "waterCorrectionBuffer",
  landCovers: "landCoverBuffer",
  waterCovers: "waterCoverBuffer"
});

function readShoreSurfaceBundle(renderer) {
  return {
    landCorrections: renderer.landCorrectionVertices, waterCorrections: renderer.waterCorrectionVertices,
    landCovers: renderer.landCoverVertices, waterCovers: renderer.waterCoverVertices,
    cellRanges: renderer.shoreSurfaceCellRanges, shorePathEnds: renderer.shorePathEnds
  };
}

async function prepareShoreLineBufferPatch(before, after, oldVertices, oldPathVertices, local, checkpoint) {
  const sources = new Map();
  let oldLength = 0;
  for (const path of before) {
    const vertices = oldPathVertices.get(path);
    if (!vertices) return null;
    sources.set(path, {vertices, source: oldLength, fromPrevious: true});
    oldLength += vertices.length;
  }
  if (oldLength !== oldVertices.length) return null;
  for (const [path, vertices] of local) sources.set(path, {vertices, source: 0, fromPrevious: false});
  const ordered = after.map(path => sources.get(path));
  if (ordered.some(part => !part)) return null;
  const vertices = new Float32Array(ordered.reduce((size, part) => size + part.vertices.length, 0));
  const moves = [];
  let target = 0;
  for (const part of ordered) {
    const {vertices: sourceVertices, source, fromPrevious} = part;
    const length = sourceVertices.length;
    if (!length) continue;
    for (let offset = 0; offset < length; offset += 65536) {
      vertices.set(sourceVertices.subarray(offset, offset + 65536), target + offset);
      await checkpoint();
    }
    const last = moves.at(-1);
    if (fromPrevious && last?.fromPrevious && last.source + last.length === source) last.length += length;
    else moves.push({source, target, fromPrevious, length});
    target += length;
  }
  return {vertices, moves};
}

function uploadShoreSurfaceBuffers(gl, renderer, bundle) {
  for (const [channel, key] of Object.entries(SHORE_SURFACE_BUFFER_KEYS)) {
    gl.bindBuffer(gl.ARRAY_BUFFER, renderer[key]);
    gl.bufferData(gl.ARRAY_BUFFER, bundle[channel], gl.STATIC_DRAW);
  }
}

function cacheGpuResidentShoreSurface(renderer, key, bundle) {
  const cache = renderer.gpuResidentShoreSurfaceCache;
  cache.delete(key);
  cache.set(key, bundle);
  while (cache.size > 12) cache.delete(cache.keys().next().value);
}

function installSurfaceBaseBufferSet(renderer, replacement) {
  const previous = renderer.surfaceBaseBufferSet;
  const previousBuffers = new Set(flattenSurfaceBaseBufferSet(previous));
  const legacyBuffer = renderer.vertexBuffer;
  renderer.surfaceBaseBufferSet = replaceSurfaceBaseBufferSet(renderer.gl, previous, replacement);
  const buffers = flattenSurfaceBaseBufferSet(renderer.surfaceBaseBufferSet);
  renderer.vertexBuffer = buffers[0] || null;
  if (legacyBuffer && !previousBuffers.has(legacyBuffer) && !buffers.includes(legacyBuffer)) {
    renderer.gl.deleteBuffer(legacyBuffer);
  }
  return renderer.surfaceBaseBufferSet;
}

function installCellVisualCorrectionBufferSet(renderer, replacement) {
  renderer.cellVisualCorrectionBufferSet = replaceCellVisualCorrectionBufferSet(
    renderer.gl,
    renderer.cellVisualCorrectionBufferSet,
    replacement
  );
  return renderer.cellVisualCorrectionBufferSet;
}

function installRendererCellAttributeStore(renderer, replacement) {
  const previous = renderer.cellAttributeStore;
  if (previous === replacement) return replacement;
  renderer.cellAttributeStore = replacement;
  if (renderer.surfaceResourceBinding?.cellAttributeStore === previous && renderer.surfaceResourceOwner) {
    renderer.surfaceResourceBinding = Object.freeze({...renderer.surfaceResourceBinding, cellAttributeStore: replacement});
  }
  deleteCellAttributeStore(renderer.gl, previous, {preserve: replacement});
  return replacement;
}

function currentSurfaceBaseBufferSet(renderer) {
  const bufferSet = renderer.surfaceBaseBufferSet;
  const buffers = flattenSurfaceBaseBufferSet(bufferSet);
  if (buffers[0] !== renderer.vertexBuffer || !isSurfaceBaseBufferSetForVertices(bufferSet, renderer.surfaceVertices, renderer.surfaceResourceOwner)) return null;
  return bufferSet;
}

function rendererSurfaceFloatLength(renderer) {
  return renderer.surfaceVertices instanceof Float32Array && renderer.surfaceVertices.length
    ? renderer.surfaceVertices.length
    : Number(renderer.surfaceSourceFloatLength) || 0;
}

function currentCellVisualCorrectionBufferSet(renderer) {
  const bufferSet = renderer.cellVisualCorrectionBufferSet;
  return bufferSet?.owner === renderer.surfaceResourceOwner
    && bufferSet.wordLength === renderer.cellVisualCorrectionGeometry?.length ? bufferSet : null;
}

function currentRendererRenderCacheBinding(renderer, binding = null) {
  return normalizeRenderResourceBinding(
    binding
      || renderer?.objectPickingResourceOwner
      || renderer?.labelLayoutResourceOwner
      || renderer?.activeRenderResourceBinding
      || renderer?.surfaceResourceOwner,
    "renderer.renderCache.binding"
  );
}

function isCurrentRendererRenderCacheBinding(renderer, expected) {
  try {
    return sameRenderResourceBinding(currentRendererRenderCacheBinding(renderer), expected);
  } catch {
    return false;
  }
}

function createRendererSurfaceResourceOwner(renderer, map, bundle, binding = null) {
  const mapIdentity = String(binding?.mapIdentity
    || map?.metadata?.mapIdentity
    || map?.metadata?.id
    || map?.metadata?.seed
    || "local-map");
  const previous = renderer.surfaceResourceOwner;
  const sourceRevision = binding?.sourceRevision ?? binding?.mapRevision
    ?? (previous?.mapIdentity === mapIdentity ? previous.sourceRevision : 0);
  const topologyRevision = binding?.topologyRevision
    ?? (previous?.mapIdentity === mapIdentity ? previous.topologyRevision : 0);
  const resourceBinding = binding
    ? normalizeRenderResourceBinding(binding, "renderer.surface.binding")
    : renderer.issueRenderResourceBinding({mapIdentity, sourceRevision, topologyRevision}, {replaceResources: true});
  return createSurfaceResourceOwner(resourceBinding, {
    surfaceFloatLength: bundle?.base?.length || Number(bundle?.sourceFloatLength) || 0,
    correctionWordLength: bundle?.cellVisualCorrection?.length || 0,
    surfaceCellRanges: bundle?.surfaceCellRanges
  });
}

function adoptRendererSurfaceResourceOwner(renderer, owner, retainedGeometryOwner = null) {
  const surfaceFloatLength = rendererSurfaceFloatLength(renderer);
  if (!owner || owner.surfaceFloatLength !== surfaceFloatLength
    || owner.correctionWordLength !== renderer.cellVisualCorrectionGeometry?.length
    || owner.rangeFingerprint !== (retainedGeometryOwner?.rangeFingerprint ?? fingerprintSurfaceCellRanges(renderer.surfaceCellRanges, surfaceFloatLength))
    || renderer.surfaceBaseBufferSet?.owner !== owner || renderer.cellVisualCorrectionBufferSet?.owner !== owner) {
    throw new Error("surface resource owner 无法接纳当前资源组");
  }
  renderer.surfaceVerticesOwner = owner;
  renderer.surfaceCellRangesOwner = owner;
  renderer.cellVisualCorrectionGeometryOwner = owner;
  renderer.cellAttributeStoreOwner = owner;
  renderer.surfaceResourceOwner = owner;
  renderer.activeRenderResourceBinding = renderResourceBindingFromOwner(owner);
  renderer.renderGeneration = owner.renderGeneration;
  renderer.nextRenderGeneration = Math.max(Number(renderer.nextRenderGeneration) || 0, owner.renderGeneration);
  renderer.surfaceResourceBinding = Object.freeze({
    owner,
    surfaceVertices: renderer.surfaceVertices,
    surfaceCompactGeometry: renderer.surfaceCompactGeometry,
    surfaceCellRanges: renderer.surfaceCellRanges,
    cellVisualCorrectionGeometry: renderer.cellVisualCorrectionGeometry,
    cellAttributeStore: renderer.cellAttributeStore
  });
  renderer.lastSurfaceResourceOwnerError = null;
  return owner;
}

function rebindEditedRendererResources(renderer, binding, previousBinding = null, retainedGeometryOwner = null) {
  const normalized = normalizeRenderResourceBinding(binding, "renderer.editedSurface.binding");
  const current = renderer.surfaceResourceOwner ? renderResourceBindingFromOwner(renderer.surfaceResourceOwner) : null;
  assertEditedRendererResourcePreflight(renderer, normalized, previousBinding);
  // 仅纹理着色时沿用已验证几何的指纹，避免松手时两次遍历全图范围。
  if (retainedGeometryOwner && (renderer.surfaceResourceOwner !== retainedGeometryOwner || surfaceResourceOwnerMismatch(renderer))) {
    throw new Error("高度着色的底图资源已更换");
  }
  const fields = [
    "surfaceBaseBufferSet", "vertexBuffer", "cellVisualCorrectionBufferSet",
    "surfaceVerticesOwner", "surfaceCellRangesOwner", "cellVisualCorrectionGeometryOwner", "cellAttributeStoreOwner",
    "surfaceResourceOwner", "activeRenderResourceBinding", "renderGeneration", "nextRenderGeneration",
    "surfaceResourceBinding", "lastSurfaceResourceOwnerError",
    "objectPickingResourceOwner", "objectPickingResourceBinding",
    "labelLayoutResourceOwner", "labelLayoutResourceBinding",
    "overlayResourceOwner", "overlayResourceBinding", "lastRetainedResourceOwnerError",
    "renderCacheResourceOwners", "renderCacheResourceBindings"
  ];
  const before = new Map(fields.map(field => [field, renderer[field]]));
  try {
    if (!current || !sameRenderResourceBinding(current, normalized)) {
      const owner = retainedGeometryOwner ? Object.freeze({...retainedGeometryOwner, ...normalized}) : createSurfaceResourceOwner(normalized, {
        surfaceFloatLength: rendererSurfaceFloatLength(renderer),
        correctionWordLength: renderer.cellVisualCorrectionGeometry?.length || 0,
        surfaceCellRanges: renderer.surfaceCellRanges
      });
      renderer.surfaceBaseBufferSet = rebindSurfaceBaseBufferSetOwner(renderer.surfaceBaseBufferSet, owner);
      renderer.vertexBuffer = renderer.surfaceBaseBufferSet.segments[0]?.buffer || null;
      renderer.cellVisualCorrectionBufferSet = rebindCellVisualCorrectionBufferSetOwner(renderer.cellVisualCorrectionBufferSet, owner);
      adoptRendererSurfaceResourceOwner(renderer, owner, retainedGeometryOwner);
    }
    adoptRendererRetainedResourceBindings(renderer, normalized);
    for (const family of RENDER_CACHE_RESOURCE_FAMILIES) adoptRenderCacheResourceBinding(renderer, family, normalized);
  } catch (error) {
    for (const [field, value] of before) renderer[field] = value;
    throw error;
  }
  return normalized;
}

function assertEditedRendererResourcePreflight(renderer, targetBinding, previousBinding = null) {
  const previous = previousBinding
    ? normalizeRenderResourceBinding(previousBinding, "renderer.editedSurface.previousBinding")
    : editedRendererPreviousResourceBinding(renderer, targetBinding);
  const mismatches = [];
  const hasTrackedCaches = RENDER_CACHE_RESOURCE_FAMILIES.some(family => (
    renderer.renderCacheResourceOwners?.[family] || renderer.renderCacheResourceBindings?.[family]
  ));
  if (!previous && hasTrackedCaches) mismatches.push("previous:owner-missing");
  else if (previous && String(previous.mapIdentity) !== String(targetBinding.mapIdentity)) mismatches.push("previous:owner-map-identity");

  for (const family of RENDER_CACHE_RESOURCE_FAMILIES) {
    collectEditedResourceWrapperMismatches(
      renderer,
      family,
      renderer.renderCacheResourceOwners?.[family],
      renderer.renderCacheResourceBindings?.[family],
      previous,
      targetBinding,
      mismatches
    );
  }
  if (!mismatches.length) return true;
  const error = new Error(`edited render resource preflight 不一致：${mismatches.join(", ")}`);
  error.code = "render-edited-resource-preflight-mismatch";
  error.mismatches = mismatches;
  throw error;
}

function editedRendererPreviousResourceBinding(renderer, targetBinding) {
  const owners = RENDER_CACHE_RESOURCE_FAMILIES
    .map(family => renderer.renderCacheResourceOwners?.[family])
    .filter(Boolean);
  const candidate = owners.find(owner => !editedResourceOwnerMatchesGeneration(owner, targetBinding)) || owners[0];
  if (!candidate) return null;
  try {
    return normalizeRenderResourceBinding(candidate, "renderer.editedSurface.previousOwner");
  } catch {
    return null;
  }
}

function collectEditedResourceWrapperMismatches(
  renderer,
  family,
  owner,
  wrapper,
  previous,
  target,
  mismatches
) {
  if (!owner && !wrapper) return;
  const ownerMismatch = editedResourceOwnerCompatibilityMismatch(owner, previous, target);
  if (ownerMismatch) mismatches.push(`${family}:${ownerMismatch}`);
  if (!wrapper || wrapper.owner !== owner) {
    mismatches.push(`${family}:wrapper-owner`);
    return;
  }
  const references = Object.fromEntries(Object.keys(wrapper)
    .filter(field => field !== "owner")
    .map(field => [field, field]));
  for (const [wrapperField, rendererField] of Object.entries(references)) {
    if (wrapper[wrapperField] !== renderer[rendererField]) mismatches.push(`${family}:${rendererField}-reference`);
  }
}

function editedResourceOwnerCompatibilityMismatch(owner, previous, target) {
  if (!owner) return "owner-missing";
  if (editedResourceOwnerMatchesGeneration(owner, target)) return "";
  if (previous && editedResourceOwnerMatchesGeneration(owner, previous)) return "";
  if (String(owner.mapIdentity) !== String(target?.mapIdentity)) return "owner-map-identity";
  const allowedTopologies = new Set([target?.topologyRevision, previous?.topologyRevision].filter(Number.isSafeInteger));
  if (!allowedTopologies.has(Number(owner.topologyRevision))) return "owner-topology-revision";
  return "owner-render-generation";
}

function editedResourceOwnerMatchesGeneration(owner, expected) {
  if (!owner || !expected) return false;
  return String(owner.mapIdentity) === String(expected.mapIdentity)
    && Number(owner.topologyRevision) === Number(expected.topologyRevision)
    && Number(owner.renderGeneration) === Number(expected.renderGeneration);
}

function adoptRendererRetainedResourceBindings(renderer, binding) {
  adoptObjectPickingResourceBinding(renderer, binding);
  adoptOverlayLabelResourceBinding(renderer, binding);
  if (renderer.retainedResourcePublishSuspended <= 0) renderer.retainedResourceState = "ready";
  renderer.lastRetainedResourceOwnerError = null;
  return binding;
}

function assertRendererRetainedResourceBindings(renderer, {picking = false, overlay = false} = {}) {
  if (!renderer?.map) return true;
  const mismatches = [];
  if (picking) {
    const reason = objectPickingResourceBindingMismatch(renderer);
    if (reason) mismatches.push(`picking:${reason}`);
  }
  if (overlay) {
    const reason = overlayLabelResourceBindingMismatch(renderer);
    if (reason) mismatches.push(`overlay-label:${reason}`);
  }
  if (!mismatches.length) {
    renderer.lastRetainedResourceOwnerError = null;
    return true;
  }
  const error = new Error(`retained render resource owner 不一致：${mismatches.join(", ")}`);
  error.code = "render-retained-resource-owner-mismatch";
  error.mismatches = mismatches;
  renderer.lastRetainedResourceOwnerError = Object.freeze({code: error.code, mismatches: [...mismatches]});
  throw error;
}

function assertContextLossSimulationOwners(renderer) {
  const surfaceMismatch = surfaceResourceOwnerMismatch(renderer);
  if (surfaceMismatch) throw contextLossReceiptError(`context loss 起点 surface owner 不一致：${surfaceMismatch}`);
  assertRenderCacheResourceBindings(renderer);
  assertRendererRetainedResourceBindings(renderer, {picking: true, overlay: true});
  const binding = renderResourceBindingFromOwner(renderer.surfaceResourceOwner);
  const owners = [
    ...RENDER_CACHE_RESOURCE_FAMILIES.map(family => [`cache:${family}`, renderer.renderCacheResourceOwners?.[family]]),
    ["picking", renderer.objectPickingResourceOwner],
    ["label", renderer.labelLayoutResourceOwner],
    ["overlay", renderer.overlayResourceOwner]
  ];
  const mismatches = owners.filter(([, owner]) => !sameRenderResourceBinding(owner, binding)).map(([name]) => name);
  if (mismatches.length) throw contextLossReceiptError(`context loss resource binding 不一致：${mismatches.join(", ")}`);
  return binding;
}

function createRendererCanvasEventWaiter(renderer, type, timeoutMs) {
  const canvas = renderer?.canvas;
  if (!canvas || typeof canvas.addEventListener !== "function" || typeof canvas.removeEventListener !== "function") {
    const error = new Error("renderer canvas 不支持 context 事件监听");
    error.code = "render-context-loss-unsupported";
    throw error;
  }
  const view = canvas.ownerDocument?.defaultView || globalThis;
  const schedule = typeof view.setTimeout === "function" ? view.setTimeout.bind(view) : globalThis.setTimeout.bind(globalThis);
  const cancel = typeof view.clearTimeout === "function" ? view.clearTimeout.bind(view) : globalThis.clearTimeout.bind(globalThis);
  let settled = false;
  let resolvePromise;
  let timeoutId;
  const cleanup = () => {
    if (timeoutId !== undefined) cancel(timeoutId);
    canvas.removeEventListener(type, onEvent);
  };
  const onEvent = event => {
    if (settled) return;
    settled = true;
    cleanup();
    resolvePromise(event);
  };
  const promise = new Promise((resolve, reject) => {
    resolvePromise = resolve;
    timeoutId = schedule(() => {
      if (settled) return;
      settled = true;
      cleanup();
      const error = new Error(`${type} 等待超过 ${timeoutMs}ms`);
      error.code = "render-context-loss-timeout";
      reject(error);
    }, timeoutMs);
    canvas.addEventListener(type, onEvent, {once: true});
  });
  return Object.freeze({
    promise,
    cancel() {
      if (settled) return false;
      settled = true;
      cleanup();
      resolvePromise(null);
      return true;
    }
  });
}

// 慢设备上直接读回错误或销毁上下文会阻塞主线程。用零超时查询等待已经提交的命令。
async function waitForSubmittedDraws(renderer, checkpoint) {
  const gl = renderer.gl;
  if (!gl.fenceSync) return;
  const deadline = performance.now() + GPU_COMPLETION_TIMEOUT_MS;
  // 有积压时，浏览器交付当前帧可能又提交了合成命令。只在第一次未就绪时多确认一次。
  for (let pass = 0; pass < 2; pass++) {
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!fence) throw new Error("无法跟踪当前画面的绘制进度");
    try {
      gl.flush();
      let pending = false;
      for (;;) {
        await waitForRendererDelay(renderer, pending ? 4 : 1);
        checkpoint?.();
        const status = gl.clientWaitSync(fence, 0, 0);
        if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED) break;
        if (status !== gl.TIMEOUT_EXPIRED || performance.now() >= deadline) throw new Error("等待当前画面绘制失败");
        pending = true;
      }
      if (!pending) return;
    } finally {
      if (!gl.isContextLost?.()) gl.deleteSync(fence);
    }
  }
}

function waitForRendererDelay(renderer, delayMs) {
  if (!delayMs) return Promise.resolve();
  const view = renderer?.canvas?.ownerDocument?.defaultView || globalThis;
  const schedule = typeof view.setTimeout === "function" ? view.setTimeout.bind(view) : globalThis.setTimeout.bind(globalThis);
  return new Promise(resolve => schedule(resolve, delayMs));
}

function contextLossReceiptError(message, cause = undefined) {
  const error = new Error(message);
  error.code = "render-context-loss-receipt-invalid";
  if (cause !== undefined) error.cause = cause;
  return error;
}

function contextLossReceiptBinding(binding) {
  return Object.freeze({
    mapIdentity: binding.mapIdentity,
    sourceRevision: binding.sourceRevision,
    topologyRevision: binding.topologyRevision,
    renderPreparationId: binding.renderPreparationId,
    renderGeneration: binding.renderGeneration
  });
}

function surfaceResourceOwnerMismatch(renderer) {
  const owner = renderer.surfaceResourceOwner;
  const binding = renderer.surfaceResourceBinding;
  if (!owner) return "missing-owner";
  if (!binding || binding.owner !== owner) return "missing-binding";
  if (binding.surfaceVertices !== renderer.surfaceVertices) return "surface-vertices-reference";
  if (binding.surfaceCompactGeometry !== renderer.surfaceCompactGeometry) return "surface-compact-geometry-reference";
  if (binding.surfaceCellRanges !== renderer.surfaceCellRanges) return "surface-cell-ranges-reference";
  if (binding.cellVisualCorrectionGeometry !== renderer.cellVisualCorrectionGeometry) return "cell-visual-correction-reference";
  if (binding.cellAttributeStore !== renderer.cellAttributeStore) return "cell-attribute-store-reference";
  if (renderer.surfaceVerticesOwner !== owner) return "surface-vertices";
  if (renderer.surfaceCellRangesOwner !== owner) return "surface-cell-ranges";
  if (renderer.cellVisualCorrectionGeometryOwner !== owner) return "cell-visual-correction-geometry";
  if (renderer.cellAttributeStoreOwner !== owner) return "cell-attribute-store";
  if (renderer.surfaceBaseBufferSet?.owner !== owner) return "surface-base-buffer-set";
  if (renderer.cellVisualCorrectionBufferSet?.owner !== owner) return "cell-visual-correction-buffer-set";
  if (owner.surfaceFloatLength !== rendererSurfaceFloatLength(renderer)) return "surface-float-length";
  if (owner.correctionWordLength !== renderer.cellVisualCorrectionGeometry?.length) return "correction-word-length";
  return "";
}

function uploadSurfaceBaseRanges(renderer, ranges) {
  const bufferSet = currentSurfaceBaseBufferSet(renderer);
  if (bufferSet) return uploadSurfaceBaseBufferSetRanges(renderer.gl, bufferSet, renderer.surfaceVertices, ranges);
  renderer.gl.bindBuffer(renderer.gl.ARRAY_BUFFER, renderer.vertexBuffer);
  for (const range of ranges) {
    renderer.gl.bufferSubData(
      renderer.gl.ARRAY_BUFFER,
      range.start * Float32Array.BYTES_PER_ELEMENT,
      renderer.surfaceVertices.subarray(range.start, range.end)
    );
  }
  const floats = ranges.reduce((total, range) => total + range.end - range.start, 0);
  return {ranges: ranges.length, uploads: ranges.length, floats, bytes: floats * Float32Array.BYTES_PER_ELEMENT};
}

function drawSurfaceBase(gl, renderer, depthFunction, iceOverlay = false) {
  const bufferSet = currentSurfaceBaseBufferSet(renderer);
  if (!bufferSet) return;
  gl.useProgram(renderer.surfaceProgram);
  gl.uniform1i(renderer.surfaceLocations.pointMode, 0);
  gl.uniform1i(renderer.surfaceLocations.surfaceSideMode, iceOverlay ? 0 : 1);
  gl.uniform1f(renderer.surfaceLocations.scale, renderer.camera.scale);
  gl.uniform2f(renderer.surfaceLocations.offset, renderer.camera.offsetX, renderer.camera.offsetY);
  configureGpuResidentSurfaceColors(gl, renderer);
  gl.uniform1i(renderer.surfaceLocations.iceOverlay, iceOverlay ? 1 : 0);
  gl.depthFunc(depthFunction);
  for (const segment of bufferSet.segments) {
    if (!segment.vertexCount) continue;
    gl.bindBuffer(gl.ARRAY_BUFFER, segment.geometryBuffer);
    gl.enableVertexAttribArray(renderer.surfaceLocations.position);
    gl.vertexAttribPointer(renderer.surfaceLocations.position, 2, gl.FLOAT, false, 3 * Float32Array.BYTES_PER_ELEMENT, 0);
    gl.enableVertexAttribArray(renderer.surfaceLocations.identity);
    gl.vertexAttribIPointer(renderer.surfaceLocations.identity, 1, gl.UNSIGNED_INT, 3 * Float32Array.BYTES_PER_ELEMENT, 2 * Float32Array.BYTES_PER_ELEMENT);
    if (segment.colorBuffer) {
      gl.bindBuffer(gl.ARRAY_BUFFER, segment.colorBuffer);
      gl.enableVertexAttribArray(renderer.surfaceLocations.color);
      gl.vertexAttribPointer(renderer.surfaceLocations.color, 3, gl.FLOAT, false, 3 * Float32Array.BYTES_PER_ELEMENT, 0);
    } else {
      gl.disableVertexAttribArray(renderer.surfaceLocations.color);
      gl.vertexAttrib3f(renderer.surfaceLocations.color, 0, 0, 0);
    }
    gl.drawArrays(gl.TRIANGLES, 0, segment.vertexCount);
  }
  gl.uniform1i(renderer.surfaceLocations.iceOverlay, 0);
  gl.useProgram(renderer.program);
  gl.uniform1i(renderer.locations.pointMode, 0);
  gl.uniform1i(renderer.locations.surfaceSideMode, 1);
  gl.uniform1f(renderer.locations.scale, renderer.camera.scale);
  gl.uniform2f(renderer.locations.offset, renderer.camera.offsetX, renderer.camera.offsetY);
}

function drawCellVisualCorrection(gl, renderer) {
  if (!shouldDrawCellVisualCorrection(renderer.colorMode, renderer.viewOptions) || !GPU_RESIDENT_COLOR_MODES[renderer.colorMode]) return;
  const bufferSet = currentCellVisualCorrectionBufferSet(renderer);
  const editedCount = renderer.editedCellEdges?.base === renderer.cellVisualCorrectionGeometry ? renderer.editedCellEdges.vertexCount : 0;
  if (!bufferSet?.vertexCount && !editedCount) return;
  gl.useProgram(renderer.surfaceProgram);
  gl.uniform1i(renderer.surfaceLocations.pointMode, 0);
  gl.uniform1i(renderer.surfaceLocations.surfaceSideMode, 1);
  gl.uniform1f(renderer.surfaceLocations.scale, renderer.camera.scale);
  gl.uniform2f(renderer.surfaceLocations.offset, renderer.camera.offsetX, renderer.camera.offsetY);
  configureGpuResidentSurfaceColors(gl, renderer);
  gl.depthFunc(gl.ALWAYS);
  gl.disableVertexAttribArray(renderer.surfaceLocations.color);
  gl.vertexAttrib3f(renderer.surfaceLocations.color, 0, 0, 0);
  const segments = editedCount ? [...bufferSet.segments, {buffer: renderer.editedCellEdgesBuffer, vertexCount: editedCount}] : bufferSet.segments;
  for (const segment of segments) {
    if (!segment.vertexCount) continue;
    gl.bindBuffer(gl.ARRAY_BUFFER, segment.buffer);
    gl.enableVertexAttribArray(renderer.surfaceLocations.position);
    gl.vertexAttribPointer(renderer.surfaceLocations.position, 2, gl.FLOAT, false, 3 * Float32Array.BYTES_PER_ELEMENT, 0);
    gl.enableVertexAttribArray(renderer.surfaceLocations.identity);
    gl.vertexAttribIPointer(renderer.surfaceLocations.identity, 1, gl.UNSIGNED_INT, 3 * Float32Array.BYTES_PER_ELEMENT, 2 * Float32Array.BYTES_PER_ELEMENT);
    gl.drawArrays(gl.TRIANGLES, 0, segment.vertexCount);
  }
  gl.useProgram(renderer.program);
  gl.uniform1i(renderer.locations.pointMode, 0);
  gl.uniform1i(renderer.locations.surfaceSideMode, 1);
  gl.uniform1f(renderer.locations.scale, renderer.camera.scale);
  gl.uniform2f(renderer.locations.offset, renderer.camera.offsetX, renderer.camera.offsetY);
}

function configureGpuResidentSurfaceColors(gl, renderer) {
  const area = renderer.activeSurfaceAreas;
  const loc = renderer.surfaceLocations;
  gl.uniform2i(loc.areaSelected, area?.first || 0, area?.second || 0);
  gl.uniform1i(loc.areaHighlightCount, area?.count || 0);
  gl.uniform1i(loc.areaChannels, area?.channels || 0);
  if (area) {
    const ancient = isAncientTheme(renderer.visualTheme);
    gl.uniform4fv(loc.areaColor, ancient ? ancientDisplayColor(area.color) : area.color);
    if (area.count) {
      gl.uniform4iv(loc.areaHighlights, area.packed);
      gl.uniform4fv(loc.areaMultiColor, ancient ? ancientDisplayColor(area.multiColor) : area.multiColor);
    }
  }
  gl.uniform1i(renderer.surfaceLocations.ancientPalette, isAncientTheme(renderer.visualTheme) ? 1 : 0);
  const mode = GPU_RESIDENT_COLOR_MODES[renderer.colorMode] || 0;
  const store = renderer.cellAttributeStore;
  gl.uniform1i(renderer.surfaceLocations.cellColorMode, mode && store ? mode : 0);
  if (!mode || !store) return;
  const paletteMode = ["states", "provinces", "cultures", "religions", "regions", "governments", "diplomacy"].includes(renderer.colorMode)
    ? renderer.colorMode
    : "biomes";
  const palette = store.textures.palettes[paletteMode];
  gl.uniform1ui(renderer.surfaceLocations.cellCount, store.snapshot.cellCount);
  gl.uniform2i(renderer.surfaceLocations.cellTextureSize, store.layout.width, store.layout.height);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, store.textures.terrain);
  gl.uniform1i(renderer.surfaceLocations.terrainTexture, 0);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, store.textures.numeric);
  gl.uniform1i(renderer.surfaceLocations.numericTexture, 1);
  gl.activeTexture(gl.TEXTURE2);
  gl.bindTexture(gl.TEXTURE_2D, palette);
  gl.uniform1i(renderer.surfaceLocations.paletteTexture, 2);
  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(gl.TEXTURE_2D, store.textures.identities);
  gl.uniform1i(renderer.surfaceLocations.identityTexture, 3);
  gl.uniform1ui(renderer.surfaceLocations.paletteWidth, store.snapshot.palettes[paletteMode].length / 4);
  gl.uniform4fv(renderer.surfaceLocations.heightColors, surfaceHeightColorTable(renderer));
  gl.uniform1f(renderer.surfaceLocations.maxPopulation, Math.max(1, Number(renderer.map?.settlements?.metadata?.maxPopulation) || 1));
  gl.uniform4fv(renderer.surfaceLocations.unassignedLandColor, unassignedLandColor(renderer.visualTheme));
  gl.activeTexture(gl.TEXTURE0);
}

function surfaceHeightColorTable(renderer) {
  const key = JSON.stringify([renderer.map?.layers?.ocean, renderer.viewOptions?.showOceanHeight, renderer.visualTheme?.water?.fill, renderer.visualTheme?.land?.fill, renderer.visualTheme?.terrain?.heightRamp]);
  if (renderer.surfaceHeightColorTable && renderer.surfaceHeightColorTableKey === key) return renderer.surfaceHeightColorTable;
  const table = new Float32Array(HEIGHT_COLOR_TABLE_SIZE * 4);
  for (let height = 0; height < HEIGHT_COLOR_TABLE_SIZE; height++) table.set(colorForHeight(height, renderer.map.layers, renderer.viewOptions), height * 4);
  renderer.surfaceHeightColorTable = table;
  renderer.surfaceHeightColorTableKey = key;
  return table;
}

function summarizeRendererSurfaceBase(renderer) {
  const bufferSet = currentSurfaceBaseBufferSet(renderer);
  if (bufferSet) return summarizeSurfaceBaseBufferSet(bufferSet);
  const floatLength = renderer.surfaceVertices instanceof Float32Array ? renderer.surfaceVertices.length : 0;
  return {
    segmentCount: renderer.vertexBuffer ? 1 : 0,
    floatLength,
    byteLength: floatLength * Float32Array.BYTES_PER_ELEMENT,
    vertexCount: renderer.vertexCount,
    triangleCount: renderer.vertexCount / 3,
    maxSegmentBytes: floatLength * Float32Array.BYTES_PER_ELEMENT,
    segmentByteLengths: renderer.vertexBuffer ? [floatLength * Float32Array.BYTES_PER_ELEMENT] : []
  };
}

function summarizeRendererCellVisualCorrection(renderer) {
  const bufferSet = currentCellVisualCorrectionBufferSet(renderer);
  return bufferSet ? summarizeCellVisualCorrectionBufferSet(bufferSet) : {
    segmentCount: 0,
    vertexCount: 0,
    triangleCount: 0,
    byteLength: 0,
    maxSegmentBytes: 0
  };
}

function usesCellIdentitySurface(renderer) {
  return Boolean(renderer.cellAttributeStore && GPU_RESIDENT_COLOR_MODES[renderer.colorMode] && !renderer.surfacePatchVertexCount);
}

const shoreIdentitySources = new WeakMap();

function drawShoreSurface(gl, renderer, kind, count, water) {
  if (!count) return;
  const buffer = renderer[kind + "Buffer"];
  const depth = water ? gl.GREATER : gl.LESS;
  const ranges = renderer.shoreSurfaceCellRanges?.[kind + "s"];
  if (!usesCellIdentitySurface(renderer) || !ranges?.size) return drawSurfaceDepthBatch(gl, renderer, buffer, count, depth);
  const identityBuffer = renderer[kind + "IdentityBuffer"];
  gl.bindBuffer(gl.ARRAY_BUFFER, identityBuffer);
  if (shoreIdentitySources.get(identityBuffer) !== ranges) {
    const owners = new Uint32Array(count);
    for (const [cell, spans] of ranges) {
      for (const {start, end} of spans) owners.fill(cell * 2 + Number(water), start / 6, end / 6);
    }
    gl.bufferData(gl.ARRAY_BUFFER, owners, gl.STATIC_DRAW);
    shoreIdentitySources.set(identityBuffer, ranges);
  }
  const loc = renderer.surfaceLocations;
  gl.useProgram(renderer.surfaceProgram);
  gl.enableVertexAttribArray(loc.identity);
  gl.vertexAttribIPointer(loc.identity, 1, gl.UNSIGNED_INT, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.enableVertexAttribArray(loc.position);
  gl.vertexAttribPointer(loc.position, 2, gl.FLOAT, false, 24, 0);
  gl.enableVertexAttribArray(loc.color);
  gl.vertexAttribPointer(loc.color, 3, gl.FLOAT, false, 24, 8);
  gl.depthFunc(depth);
  gl.drawArrays(gl.TRIANGLES, 0, count);
  gl.useProgram(renderer.program);
}

function drawSurfaceDepthBatch(gl, renderer, buffer, vertexCount, depthFunction) {
  if (!vertexCount) return;
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  bindVertexBuffer(gl, renderer.locations);
  gl.depthFunc(depthFunction);
  gl.drawArrays(gl.TRIANGLES, 0, vertexCount);
}

export function buildLineVertices(map, visibility = {}, colorMode = "height", shoreVisualPaths = null, stateVisualPaths = null, provinceVisualPaths = null, cellVisualMesh = null, viewOptions = {}, oceanCurrentHighlights = new Set(), preparationOptions = {}) {
  const context = createRenderContext(map);
  const vertices = [];
  const oceanCurrentVertices = [];
  const composition = String(preparationOptions.composition || "all");
  const includeShore = composition !== "core";
  const includeCore = composition !== "shore";
  const statePaths = includeCore ? stateVisualPaths || buildStateVisualPaths(map) : null;
  const provincePaths = includeCore ? provinceVisualPaths || buildProvinceVisualPaths(map) : null;
  const themeLines = viewOptions.visualTheme?.lines || {};
  const mapEdgeFadeStart = vertices.length;
  if (includeCore) pushMapEdgeFade(vertices, context, map, viewOptions.visualTheme);
  const mapEdgeFadeVertexCount = (vertices.length - mapEdgeFadeStart) / 6;
  const shoreLineLayer = includeShore
    ? buildShoreLineVerticesCached(map, visibility, colorMode, shoreVisualPaths, cellVisualMesh, viewOptions)
    : {vertices: new Float32Array(), pathVertices: new Map(), pathObjectVertices: new WeakMap()};
  const gpuResidentShoreLines = includeShore
    ? buildGpuResidentShoreLinePair(map, visibility, colorMode, shoreVisualPaths, cellVisualMesh, viewOptions, shoreLineLayer, preparationOptions)
    : {smooth: new Float32Array(), hard: new Float32Array()};
  if (includeCore) pushZoneTextureLayer(vertices, context, map, visibility);
  const oceanCurrents = includeCore
    ? pushOceanCurrentLayer(oceanCurrentVertices, context, map, visibility, oceanCurrentHighlights)
    : 0;
  const politicalLineStart = vertices.length;
  if (includeCore && visibility.provinceBorders !== false) pushPoliticalBoundaryStrokes(vertices, provincePaths, context, themeLines.provinceBorder || PROVINCE_VISUAL_STYLE.borderStroke, PROVINCE_VISUAL_STYLE.borderWidthWorld, PROVINCE_VISUAL_STYLE.borderDashWorld);
  if (includeCore && visibility.stateBorders !== false) pushPoliticalBoundaryStrokes(vertices, statePaths, context, themeLines.stateBorder || STATE_VISUAL_STYLE.borderStroke, STATE_VISUAL_STYLE.borderWidthWorld);
  const politicalLineEnd = vertices.length;
  if (includeCore && visibility.warFronts !== false) pushMilitaryFrontLayer(vertices, context, map);
  return {
    vertices: new Float32Array(vertices),
    politicalLineRange: {start: politicalLineStart, end: politicalLineEnd},
    mapEdgeFadeVertexCount,
    shoreVertices: shoreLineLayer.vertices,
    shoreLinePathVertices: shoreLineLayer.pathVertices,
    shoreLinePathObjectVertices: shoreLineLayer.pathObjectVertices,
    gpuResidentSmoothShoreVertices: gpuResidentShoreLines.smooth,
    gpuResidentHardShoreVertices: gpuResidentShoreLines.hard,
    oceanCurrentVertices: new Float32Array(oceanCurrentVertices),
    oceanCurrents
  };
}

function resolveStateBorderBlendStyle(colorMode, source) {
  if (colorMode !== "states") return null;
  const normalized = normalizeStateBorderBlendStyle(source);
  if (!normalized.enabled || normalized.strength <= 0) return null;
  return normalized;
}

function buildGpuResidentShoreLinePair(map, visibility, colorMode, shoreVisualPaths, cellVisualMesh, viewOptions, current, preparationOptions = {}) {
  if (!GPU_RESIDENT_COLOR_MODES[colorMode]) return {smooth: new Float32Array(), hard: new Float32Array()};
  if (preparationOptions.currentShoreOnly === true) {
    return viewOptions.smoothCellBorders !== false
      ? {smooth: current.vertices, hard: new Float32Array()}
      : {smooth: new Float32Array(), hard: current.vertices};
  }
  const smooth = viewOptions.smoothCellBorders !== false
    ? current.vertices
    : buildShoreLineVerticesCached(map, visibility, colorMode, shoreVisualPaths, cellVisualMesh, {...viewOptions, smoothCellBorders: true}).vertices;
  const hard = viewOptions.smoothCellBorders === false
    ? current.vertices
    : buildShoreLineVerticesCached(map, visibility, colorMode, shoreVisualPaths, cellVisualMesh, {...viewOptions, smoothCellBorders: false}).vertices;
  return {smooth, hard};
}

function buildShoreLineVerticesCached(map, visibility, colorMode, shoreVisualPaths, cellVisualMesh, viewOptions, previousPathVertices = null, previousPathObjectVertices = null) {
  if (!(viewOptions.smoothCellBorders !== false && shoreVisualPaths?.topology)) {
    const vertices = [];
    pushShoreLineLayers(vertices, createRenderContext(map), visibility, cellVisualMesh, viewOptions, shoreVisualPaths);
    return {vertices: new Float32Array(vertices), pathVertices: new Map(), pathObjectVertices: new WeakMap(), rebuiltPaths: 0};
  }
  const pathVertices = new Map();
  const pathObjectVertices = new WeakMap();
  const pathVertexArrays = [];
  let vertexLength = 0;
  let rebuiltPaths = 0;
  for (const [featureType, enabled, paths] of [
    ["coastline", visibility.coastline !== false, shoreVisualPaths.coastline],
    ["lakeShore", visibility.lakeShore !== false, shoreVisualPaths.lakeShore]
  ]) {
    if (!enabled) continue;
    for (const path of paths || []) {
      const key = shoreLinePathKey(featureType, path);
      const cachedPathVertexArray = previousPathObjectVertices?.get(path) || previousPathVertices?.get(key);
      const pathVertexArray = cachedPathVertexArray || buildShoreLinePathVertices(map, path, featureType, viewOptions);
      if (!cachedPathVertexArray) rebuiltPaths++;
      pathVertices.set(key, pathVertexArray);
      pathObjectVertices.set(path, pathVertexArray);
      pathVertexArrays.push(pathVertexArray);
      vertexLength += pathVertexArray.length;
    }
  }
  const vertices = new Float32Array(vertexLength);
  let offset = 0;
  for (const pathVertexArray of pathVertexArrays) {
    vertices.set(pathVertexArray, offset);
    offset += pathVertexArray.length;
  }
  return {vertices, pathVertices, pathObjectVertices, rebuiltPaths};
}

const shoreLinePathKeys = new WeakMap();

export function shoreLinePathKey(featureType, path) {
  const cached = shoreLinePathKeys.get(path);
  if (cached?.featureType === featureType) return cached.key;
  const edges = (path?.sourceEdges || []).map(edge => {
    const a = edge.a?.join(",") || "";
    const b = edge.b?.join(",") || "";
    return `${edge.landCell}:${edge.waterCell}:${a < b ? `${a}:${b}` : `${b}:${a}`}`;
  }).sort().join("|");
  const key = `${featureType}:${edges || (path?.points || []).map(point => point.join(",")).join("|")}`;
  if (path) shoreLinePathKeys.set(path, {featureType, key});
  return key;
}

function pushMapEdgeFade(vertices, context, map, visualTheme) {
  const width = Number(map?.metadata?.graphWidth) || 0;
  const height = Number(map?.metadata?.graphHeight) || 0;
  if (width <= 0 || height <= 0) return;
  const fade = clamp(Math.min(width, height) * MAP_EDGE_FADE_RATIO, MAP_EDGE_FADE_MIN_WORLD, MAP_EDGE_FADE_MAX_WORLD);
  const outer = withAlpha(visualTheme?.canvas?.background || map.layers?.background || [0.36, 0.49, 0.64, 1], 1);
  const edge = withAlpha(outer, MAP_EDGE_FADE_ALPHA);
  const inner = withAlpha(outer, 0);
  pushGradientQuad(vertices, context, [-fade, -fade], [0, -fade], [0, height + fade], [-fade, height + fade], outer, edge, edge, outer);
  pushGradientQuad(vertices, context, [0, -fade], [fade, -fade], [fade, height + fade], [0, height + fade], edge, inner, inner, edge);
  pushGradientQuad(vertices, context, [width, -fade], [width + fade, -fade], [width + fade, height + fade], [width, height + fade], edge, outer, outer, edge);
  pushGradientQuad(vertices, context, [width - fade, -fade], [width, -fade], [width, height + fade], [width - fade, height + fade], inner, edge, edge, inner);
  pushGradientQuad(vertices, context, [-fade, -fade], [width + fade, -fade], [width + fade, 0], [-fade, 0], outer, outer, edge, edge);
  pushGradientQuad(vertices, context, [-fade, 0], [width + fade, 0], [width + fade, fade], [-fade, fade], edge, edge, inner, inner);
  pushGradientQuad(vertices, context, [-fade, height], [width + fade, height], [width + fade, height + fade], [-fade, height + fade], edge, edge, outer, outer);
  pushGradientQuad(vertices, context, [-fade, height - fade], [width + fade, height - fade], [width + fade, height], [-fade, height], inner, inner, edge, edge);
}

function pushGradientQuad(vertices, context, a, b, c, d, colorA, colorB, colorC, colorD) {
  pushGradientTriangle(vertices, context, a, b, c, colorA, colorB, colorC);
  pushGradientTriangle(vertices, context, a, c, d, colorA, colorC, colorD);
}

function pushGradientTriangle(vertices, context, a, b, c, colorA, colorB, colorC) {
  pushWorldVertex(vertices, context, a, colorA);
  pushWorldVertex(vertices, context, b, colorB);
  pushWorldVertex(vertices, context, c, colorC);
}

function viewportWorldBounds(map, camera, canvas, marginPx = 0) {
  if (!map?.metadata || !camera || !canvas) return null;
  const width = Math.max(1, canvas.width || canvas.clientWidth || 1);
  const height = Math.max(1, canvas.height || canvas.clientHeight || 1);
  const points = [
    screenPixelToWorldPoint(map, camera, width, height, 0, 0),
    screenPixelToWorldPoint(map, camera, width, height, width, 0),
    screenPixelToWorldPoint(map, camera, width, height, width, height),
    screenPixelToWorldPoint(map, camera, width, height, 0, height)
  ];
  const marginWorldX = (map.metadata.graphWidth / Math.max(1, width * Math.max(0.0001, camera.scale))) * marginPx;
  const marginWorldY = (map.metadata.graphHeight / Math.max(1, height * Math.max(0.0001, camera.scale))) * marginPx;
  return {
    minX: Math.min(...points.map(point => point[0])) - marginWorldX,
    maxX: Math.max(...points.map(point => point[0])) + marginWorldX,
    minY: Math.min(...points.map(point => point[1])) - marginWorldY,
    maxY: Math.max(...points.map(point => point[1])) + marginWorldY
  };
}

function viewportLineOverscanBackingPx(canvas) {
  const width = Math.max(1, canvas?.width || 1);
  const height = Math.max(1, canvas?.height || 1);
  const cssWidth = Math.max(1, canvas?.clientWidth || width);
  const backingPerCss = width / cssWidth;
  const cssOverscan = clamp(Math.max(cssWidth, canvas?.clientHeight || height / backingPerCss) * VIEWPORT_LINE_OVERSCAN_RATIO, VIEWPORT_LINE_OVERSCAN_MIN_CSS_PX, VIEWPORT_LINE_OVERSCAN_MAX_CSS_PX);
  return cssOverscan * backingPerCss;
}

function screenPixelToWorldPoint(map, camera, width, height, x, y) {
  const clipX = (x / width) * 2 - 1;
  const clipY = 1 - (y / height) * 2;
  const ndcX = (clipX - camera.offsetX) / Math.max(0.0001, camera.scale);
  const ndcY = (clipY - camera.offsetY) / Math.max(0.0001, camera.scale);
  return [
    ((ndcX + 1) / 2) * map.metadata.graphWidth,
    ((1 - ndcY) / 2) * map.metadata.graphHeight
  ];
}

function worldPathIntersectsBounds(points, bounds, padding = 0) {
  if (!bounds || !Array.isArray(points) || points.length < 2) return true;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const point of points) {
    if (!isWorldPoint(point)) continue;
    minX = Math.min(minX, point[0]);
    maxX = Math.max(maxX, point[0]);
    minY = Math.min(minY, point[1]);
    maxY = Math.max(maxY, point[1]);
  }
  if (minX === Infinity) return false;
  return maxX + padding >= bounds.minX && minX - padding <= bounds.maxX
    && maxY + padding >= bounds.minY && minY - padding <= bounds.maxY;
}

export function riverVisualPolicyForRendering(map, riverOrId) {
  const rivers = map?.rivers?.rivers || [];
  const river = riverOrId && typeof riverOrId === "object"
    ? riverOrId
    : rivers.find(item => Number(item?.id ?? item?.i) === Number(riverOrId));
  if (!river) return "preserve";
  const id = Number(river.id ?? river.i);
  const locked = (map?.regenerationLocks?.entries || []).some(entry => entry?.kind === "river" && Number(entry.id) === id);
  if (locked) return "preserve";
  const policy = String(river.displayPolicy?.fragment || "preserve");
  return ["hide-visual-only", "preserve-protected-outlet", "extend-to-confluence", "preserve"].includes(policy) ? policy : "preserve";
}

export function isRiverVisibleForRendering(map, riverOrId) {
  return riverVisualPolicyForRendering(map, riverOrId) !== "hide-visual-only";
}

export function buildRiverMeshVertices(map, camera, canvas) {
  const build = createRiverMeshBuild(map, camera, canvas);
  for (const river of map.rivers.rivers) {
    pushRiverMesh(build, river);
  }
  build.bankBudget?.apply();
  for (const path of build.paths) drawRiverPath(build, path);
  return finalizeRiverMeshBuild(build);
}

async function buildRiverMeshVerticesAsync(map, camera, canvas, {yieldToBrowser = () => Promise.resolve(), sliceMs = RIVER_BUILD_SLICE_MS, shouldContinue = () => true} = {}) {
  const build = createRiverMeshBuild(map, camera, canvas);
  if (map.rivers.rivers.length && !(await prepareRiverBankGeometry(map, build.spacing, {sliceMs, yieldToBrowser, shouldContinue}))) {
    build.stats.aborted = true;
  }
  let sliceStartedAt = performance.now();
  for (const river of map.rivers.rivers) {
    if (build.stats.aborted || !shouldContinue()) {
      build.stats.aborted = true;
      break;
    }
    pushRiverMesh(build, river);
    if (performance.now() - sliceStartedAt < sliceMs) continue;
    await yieldToBrowser();
    if (!shouldContinue()) {
      build.stats.aborted = true;
      break;
    }
    sliceStartedAt = performance.now();
  }
  if (!build.stats.aborted) {
    build.bankBudget?.apply();
    for (const path of build.paths) {
      drawRiverPath(build, path);
      if (performance.now() - sliceStartedAt < sliceMs) continue;
      await yieldToBrowser();
      if (!shouldContinue()) {
        build.stats.aborted = true;
        break;
      }
      sliceStartedAt = performance.now();
    }
  }
  return finalizeRiverMeshBuild(build);
}

// 顶点写入时不再为每条河道扩充装箱数组。每个顶点六个数，按完整顶点分块。
class RiverVertices {
  blocks = [];
  block = new Float32Array(0);
  used = 0;
  length = 0;

  push(x, y, r, g, b, a) {
    if (this.used === this.block.length) {
      this.block = new Float32Array(6 * 8192);
      this.blocks.push(this.block);
      this.used = 0;
    }
    const block = this.block;
    block[this.used++] = x;
    block[this.used++] = y;
    block[this.used++] = r;
    block[this.used++] = g;
    block[this.used++] = b;
    block[this.used++] = a;
    this.length += 6;
  }

  finish() {
    const result = new Float32Array(this.length);
    let offset = 0;
    for (const block of this.blocks) {
      result.set(block === this.block ? block.subarray(0, this.used) : block, offset);
      offset += block.length;
    }
    return result;
  }
}

function createRiverMeshBuild(map, camera, canvas) {
  // 同一次构建用固定像素尺寸，避免在每个顶点上读取 DOM。
  const context = createRenderContext(map, {camera, canvas: canvas && {width: canvas.width, height: canvas.height}});
  const projection = createLineWidthProjection({map, camera, canvas});
  const hiddenRiverIds = new Set((map.rivers?.rivers || [])
    .filter(river => !isRiverVisibleForRendering(map, river))
    .map(river => Number(river.id ?? river.i)));
  const spacing = riverGridSpacing(map);
  return {
    map,
    context,
    projection,
    spacing,
    bankBudget: null,
    paths: [],
    hiddenRiverIds,
    viewportBounds: viewportWorldBounds(map, camera, canvas, viewportLineOverscanBackingPx(canvas)),
    vertices: new RiverVertices(),
    stats: emptyRiverBuildStats(projection)
  };
}

function pushRiverMesh(build, river) {
  if (build.hiddenRiverIds.has(Number(river.id ?? river.i))) {
    build.stats.hiddenFragments++;
    return;
  }
  const sourcePoints = Array.isArray(river.points) ? river.points.filter(isWorldPoint) : [];
  if (sourcePoints.length < 2) return;
  const bank = lakeOutletBank(build.map, river);
  const shorePoints = riverShorePoints(build.map, river, sourcePoints, bank);
  const bounds = build.viewportBounds, mouth = shorePoints.at(-1), margin = 6 * build.spacing;
  const mouthInView = !bounds || (mouth[0] >= bounds.minX - margin && mouth[0] <= bounds.maxX + margin &&
    mouth[1] >= bounds.minY - margin && mouth[1] <= bounds.maxY + margin);
  const branches = mouthInView ? riverDeltaBranches(build.map, river, shorePoints) : [];
  if (!worldPathIntersectsBounds(shorePoints, bounds) && !branches.some(points => worldPathIntersectsBounds(points, bounds))) {
    build.stats.culledRivers++;
    return;
  }
  const path = getRiverRenderPath(river, build, shorePoints, bank);
  if (path.points.length < 2) return;
  if (!build.paths.length) build.bankBudget = createRiverBankBudget(build.map, build.spacing, build.projection);
  if (branches.length) addDeltaChannels(build, path, branches);
  build.bankBudget?.include(path);
  build.paths.push(path);
}

function addDeltaChannels(build, path, branches) {
  const mouthWidth = path.widths.at(-1), fork = branches[0][0];
  // Walk upstream to the smoothed segment containing the fork. This preserves
  // upstream widths even where an older meander comes close to the mouth.
  let fromFork = 0;
  for (let i = path.points.length - 1; i > 0; i--) {
    const a = path.points[i - 1], b = path.points[i];
    const segment = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const toB = Math.hypot(b[0] - fork[0], b[1] - fork[1]);
    if (Math.hypot(a[0] - fork[0], a[1] - fork[1]) + toB > segment + build.spacing * 1e-6) continue;
    fromFork = toB;
    for (let j = i; j < path.widths.length; j++) {
      path.widths[j] *= 1 - 0.17 * branches.length * Math.min(1, fromFork / build.spacing);
      const next = path.points[j + 1];
      if (next) fromFork += Math.hypot(next[0] - path.points[j][0], next[1] - path.points[j][1]);
    }
    break;
  }
  for (const points of branches) {
    const widths = points.map((_, i) => mouthWidth * (0.48 - 0.1 * i / (points.length - 1)));
    const channel = {river: path.river, points, widths, scales: new Float64Array(points.length).fill(1), distributary: true};
    build.bankBudget?.include(channel);
    build.paths.push(channel);
  }
}

function drawRiverPath(build, {river, points, widths, scales, distributary}) {
  const colors = [], color = riverRenderColor(river);
  for (let i = 0; i < widths.length; i++) {
    const projected = projectWorldLineWidth(widths[i] * scales[i], build.projection);
    recordProjectedWidth(build.stats, projected);
    widths[i] = projected.backingWidth;
    colors.push(withProjectedLineAlpha(color, projected.alpha));
  }
  const before = build.vertices.length;
  pushVariableScreenPolyline(build.vertices, build.context, points, widths, color, colors);
  if (build.vertices.length === before) return;
  if (distributary) build.stats.distributaries++;
  else build.stats.rivers++;
  build.stats.segments += points.length - 1;
}

function finalizeRiverMeshBuild(build) {
  const vertices = build.stats.aborted ? new Float32Array(0) : build.vertices.finish();
  return {
    vertices,
    stats: normalizeRiverWidthStats(build.stats)
  };
}

function emptyRiverBuildStats(projection = null) {
  return {
    rivers: 0,
    distributaries: 0,
    hiddenFragments: 0,
    culledRivers: 0,
    segments: 0,
    scale: projection?.scale || 0,
    cssPerWorld: projection?.cssPerWorld || 0,
    backingPerCss: projection?.backingPerCss || 0,
    minWorldWidth: Infinity,
    maxWorldWidth: 0,
    minCssWidth: Infinity,
    maxCssWidth: 0,
    minBackingWidth: Infinity,
    maxBackingWidth: 0,
    minWidthPx: Infinity,
    maxWidthPx: 0,
    minFlux: Infinity,
    maxFlux: 0,
    alphaTotal: 0,
    widthSamples: 0,
    lod: {hidden: 0, faint: 0, subpixel: 0, full: 0},
    aborted: false
  };
}

function getRiverRenderPath(river, {map, spacing, stats}, points, bank) {
  const cells = Array.isArray(river.cells) ? river.cells : [];
  const widths = [];
  let runningFlux = 0;
  let distance = 0;

  for (let index = 0; index < points.length; index++) {
    const cell = sampleRiverCell(cells, index, points.length);
    runningFlux = Math.max(runningFlux, riverPointFlux(points[index], map.pack.cells, cell, river));
    if (index) distance += Math.hypot(points[index][0] - points[index - 1][0], points[index][1] - points[index - 1][1]);
    const rawWidth = riverWorldWidth({
      flux: runningFlux,
      pointIndex: index,
      widthFactor: river.widthFactor,
      sourceWidth: river.sourceWidth
    });
    // The sill stays narrow across a short isthmus and widens gradually inland.
    const recovery = bank ? Math.min(1, Math.max(0, (distance / spacing - 3) / 5)) : 1;
    const limit = spacing * (0.085 + 0.135 * recovery);
    widths.push(limit / (1 + limit / rawWidth));
    stats.minFlux = Math.min(stats.minFlux, runningFlux);
    stats.maxFlux = Math.max(stats.maxFlux, runningFlux);
  }

  const path = sampleRiverCenterline(river, points, widths);
  // Coincident samples must represent one station for both the budget and mesh.
  let count = 0;
  for (let i = 0; i < path.points.length; i++) {
    const p = path.points[i], previous = path.points[count - 1];
    if (previous && p[0] === previous[0] && p[1] === previous[1]) continue;
    path.points[count] = p;
    path.widths[count++] = Math.max(0, path.widths[i]);
  }
  path.points.length = path.widths.length = count;
  return {...path, river, scales: new Float64Array(count).fill(1)};
}

function sampleRiverCell(cells, pointIndex, pointsLength) {
  if (!cells.length) return -1;
  const ratio = pointsLength <= 1 ? 0 : pointIndex / (pointsLength - 1);
  const index = Math.max(0, Math.min(cells.length - 1, Math.round(ratio * (cells.length - 1))));
  return cells[index];
}

function riverCellFlux(cells, cell, river) {
  if (cell === undefined || cell < 0) return river.discharge || river.flux || river.width || 1;
  return cells.fl?.[cell] || river.discharge || river.flux || river.width || 1;
}

function riverPointFlux(point, cells, cell, river) {
  if (Number.isFinite(point?.[2]) && point[2] > 0) return point[2];
  return riverCellFlux(cells, cell, river);
}

function normalizeRiverWidthStats(stats) {
  return {
    rivers: stats.rivers,
    distributaries: stats.distributaries,
    hiddenFragments: stats.hiddenFragments || 0,
    culledRivers: stats.culledRivers || 0,
    segments: stats.segments,
    scale: roundValue(stats.scale),
    cssPerWorld: roundValue(stats.cssPerWorld),
    backingPerCss: roundValue(stats.backingPerCss),
    minWorldWidth: finiteWidthStat(stats.minWorldWidth),
    maxWorldWidth: roundValue(stats.maxWorldWidth),
    minCssWidth: finiteWidthStat(stats.minCssWidth),
    maxCssWidth: roundValue(stats.maxCssWidth),
    minBackingWidth: finiteWidthStat(stats.minBackingWidth),
    maxBackingWidth: roundValue(stats.maxBackingWidth),
    minWidthPx: finiteWidthStat(stats.minCssWidth),
    maxWidthPx: roundValue(stats.maxCssWidth),
    minFlux: stats.minFlux === Infinity ? 0 : roundValue(stats.minFlux),
    maxFlux: roundValue(stats.maxFlux),
    averageAlpha: stats.widthSamples ? roundValue(stats.alphaTotal / stats.widthSamples) : 0,
    lod: {...stats.lod},
    aborted: Boolean(stats.aborted)
  };
}

function emptyRiverWidthStats() {
  return {
    rivers: 0,
    hiddenFragments: 0,
    culledRivers: 0,
    segments: 0,
    scale: 0,
    cssPerWorld: 0,
    backingPerCss: 0,
    minWorldWidth: 0,
    maxWorldWidth: 0,
    minCssWidth: 0,
    maxCssWidth: 0,
    minBackingWidth: 0,
    maxBackingWidth: 0,
    minWidthPx: 0,
    maxWidthPx: 0,
    minFlux: 0,
    maxFlux: 0,
    averageAlpha: 0,
    lod: {hidden: 0, faint: 0, subpixel: 0, full: 0},
    aborted: false
  };
}

function riverRenderColor(river) {
  const width = Math.min(1, Math.max(0, (river.width || 0) / 8));
  return mix([0.36, 0.58, 0.72, 0.82], [0.56, 0.74, 0.82, 0.9], width);
}

function buildTradeFlowMeshVertices(map, camera, canvas) {
  const context = createRenderContext(map, {camera, canvas});
  const pixelRatio = canvas.width / Math.max(1, canvas.clientWidth);
  const vertices = [];
  const pickItems = [];
  const stats = emptyTradeFlowRenderStats();
  const deals = topTradeFlowDeals(map);

  for (const deal of deals) {
    const seller = tradePartyInfo(map, deal.sellerType, deal.seller);
    const buyer = tradePartyInfo(map, deal.buyerType, deal.buyer);
    if (!seller.point || !buyer.point) {
      stats.invalidDeals++;
      continue;
    }
    const distance = Math.hypot(seller.point[0] - buyer.point[0], seller.point[1] - buyer.point[1]);
    if (!Number.isFinite(distance) || distance <= 1) {
      stats.shortDeals++;
      continue;
    }
    const before = vertices.length;
    const widthPx = tradeFlowWidthPx(deal) * pixelRatio;
    const priceSignal = tradeFlowPriceSignal(map, deal);
    pushScreenPolyline(vertices, context, [seller.point, buyer.point], tradeFlowColor(deal, priceSignal), widthPx);
    const addedVertices = (vertices.length - before) / 6;
    if (addedVertices <= 0) continue;
    stats.renderedDeals++;
    if (Math.abs(Number(priceSignal?.priceDelta || 0)) > 0.05) stats.priceSignalDeals++;
    stats.vertices += addedVertices;
    stats.tradeValue = roundValue(stats.tradeValue + tradeDealValue(deal));
    pickItems.push(tradeFlowPickItem(map, deal, seller, buyer, priceSignal));
    if (stats.vertices > MAX_TRADE_FLOW_VERTICES) {
      stats.vertexBudgetExceeded = true;
      break;
    }
  }

  return {
    vertices: new Float32Array(vertices),
    stats,
    pickItems
  };
}

function topTradeFlowDeals(map) {
  return (map?.pack?.deals || [])
    .filter(deal => Number.isInteger(deal?.i) && tradeDealValue(deal) > 0)
    .sort((a, b) => tradeDealValue(b) - tradeDealValue(a) || a.i - b.i)
    .slice(0, MAX_TRADE_FLOW_LINES);
}

function tradePartyInfo(map, type, id) {
  if (type === "burg") {
    const burg = map?.pack?.burgs?.[id] || map?.settlements?.cities?.find(city => city?.burgId === id || city?.id === id);
    return {
      name: burg?.name || `城镇 #${id}`,
      point: Number.isFinite(burg?.x) && Number.isFinite(burg?.y) ? [burg.x, burg.y] : null
    };
  }
  const market = map?.pack?.markets?.[id];
  const center = map?.pack?.burgs?.[market?.centerBurgId];
  const x = Number.isFinite(market?.x) ? market.x : center?.x;
  const y = Number.isFinite(market?.y) ? market.y : center?.y;
  return {
    name: market?.name || `市场 #${id}`,
    point: Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null
  };
}

function tradeFlowPickItem(map, deal, seller, buyer, priceSignal = null) {
  const good = (map?.pack?.goods || []).find(item => item?.i === deal.good) || map?.pack?.goods?.[deal.good];
  return {
    dealId: deal.i,
    goodId: deal.good,
    goodName: good ? goodDisplayName(good) : `商品 #${deal.good}`,
    sellerType: deal.sellerType,
    sellerId: deal.seller,
    sellerName: seller.name,
    buyerType: deal.buyerType,
    buyerId: deal.buyer,
    buyerName: buyer.name,
    units: Number(deal.units || 0),
    basePrice: Number(deal.basePrice ?? deal.price ?? 0),
    price: Number(deal.price || 0),
    effectivePrice: Number(priceSignal?.effectivePrice ?? deal.price ?? 0),
    priceDelta: Number(priceSignal?.priceDelta || 0),
    pricePressure: Number(priceSignal?.pricePressure || 0),
    priceSignalLabel: tradeFlowPriceSignalLabel(priceSignal),
    value: tradeDealValue(deal),
    tradeDistance: Number.isFinite(deal.distance) ? Number(deal.distance) : roundValue(Math.hypot(seller.point[0] - buyer.point[0], seller.point[1] - buyer.point[1]), 2),
    distanceCost: Number(deal.distanceCost || 0),
    distanceMultiplier: Number(deal.distanceMultiplier || 1),
    source: deal.source || "scheduled",
    sourceLabel: tradeSourceLabel(deal.source),
    from: seller.point,
    to: buyer.point
  };
}

function tradeDealValue(deal) {
  return Number(deal?.units || 0) * Number(deal?.price || 0);
}

function tradeFlowWidthPx(deal) {
  return clamp(1.1 + Math.sqrt(tradeDealValue(deal)) * 0.32, 1.2, 5.2);
}

function tradeFlowColor(deal, priceSignal = null) {
  const base = tradeFlowBaseColor(deal);
  const delta = Number(priceSignal?.priceDelta || 0);
  if (delta > 0.05) return mix(base, [0.96, 0.34, 0.24, 0.72], clamp(delta / 4, 0.18, 0.72));
  if (delta < -0.05) return mix(base, [0.26, 0.72, 0.95, 0.66], clamp(Math.abs(delta) / 2, 0.18, 0.64));
  return base;
}

function tradeFlowBaseColor(deal) {
  if (deal.sellerType === "market" && deal.buyerType === "market") return [0.95, 0.66, 0.2, 0.5];
  if (deal.source === "marker-resource") return [0.36, 0.9, 0.5, 0.56];
  if (deal.source === "market-resource") return [0.56, 0.78, 0.38, 0.52];
  return [0.92, 0.8, 0.46, 0.46];
}


function tradeSourceLabel(source) {
  return {
    scheduled: "计划交易",
    "market-resource": "市场资源",
    "marker-resource": "资源点"
  }[source] || source || "计划交易";
}

function distanceToWorldSegment(x, y, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared <= 0.000001) return Math.hypot(x - a[0], y - a[1]);
  const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / lengthSquared, 0, 1);
  return Math.hypot(x - (a[0] + dx * t), y - (a[1] + dy * t));
}

function emptyTradeFlowRenderStats() {
  return {
    renderedDeals: 0,
    invalidDeals: 0,
    shortDeals: 0,
    vertices: 0,
    tradeValue: 0,
    priceSignalDeals: 0,
    maxDeals: MAX_TRADE_FLOW_LINES,
    vertexBudgetExceeded: false
  };
}

export function buildRouteMeshVertices(map, camera, canvas, selection, objectHighlights, visualTheme) {
  const build = createRouteMeshBuild(map, camera, canvas, selection, objectHighlights, visualTheme);
  for (const route of map.settlements.routes) {
    if (!pushRouteMesh(build, route)) break;
  }
  return finalizeRouteMeshBuild(build);
}

async function buildRouteMeshVerticesAsync(map, camera, canvas, selection, objectHighlights, {yieldToBrowser = () => Promise.resolve(), sliceMs = ROUTE_BUILD_SLICE_MS, shouldContinue = () => true} = {}, visualTheme) {
  const build = createRouteMeshBuild(map, camera, canvas, selection, objectHighlights, visualTheme);
  let sliceStartedAt = performance.now();
  for (const route of map.settlements.routes) {
    if (!shouldContinue()) {
      build.stats.aborted = true;
      break;
    }
    if (!pushRouteMesh(build, route)) break;
    if (performance.now() - sliceStartedAt < sliceMs) continue;
    await yieldToBrowser();
    if (!shouldContinue()) {
      build.stats.aborted = true;
      break;
    }
    sliceStartedAt = performance.now();
  }
  return finalizeRouteMeshBuildAsync(build, {yieldToBrowser, sliceMs, shouldContinue});
}

function createRouteMeshBuild(map, camera, canvas, selection, objectHighlights, visualTheme) {
  const context = createRenderContext(map, {camera, canvas});
  const projection = createLineWidthProjection({map, camera, canvas});
  const overscan = viewportLineOverscanBackingPx(canvas);
  return {
    context,
    projection,
    viewportBounds: viewportWorldBounds(map, camera, canvas, overscan),
    overscan,
    visualTheme,
    selection,
    objectHighlights,
    vertices: [],
    seaLandVertices: [],
    seaWaterVertices: [],
    stats: emptyRouteRenderStats(projection)
  };
}

function pushRouteMesh(build, route) {
  if (build.stats.vertexBudgetExceeded || build.stats.pointBudgetExceeded) return false;
  build.stats.routes++;
  if (!Array.isArray(route?.points) || route.points.length < 2) {
    build.stats.skippedRoutes++;
    return true;
  }
  build.stats.sourcePoints += route.points.length;
  if (!worldPathIntersectsBounds(route.points, build.viewportBounds, ROUTE_VISUAL_MAX_OFFSET)) {
    build.stats.culledRoutes++;
    return true;
  }
  if (build.stats.renderPoints + route.points.length > MAX_ROUTE_RENDER_POINTS_TOTAL) {
    build.stats.pointBudgetExceeded = true;
    build.stats.truncatedRoutes++;
    return false;
  }
  const {cssPerWorldX, cssPerWorldY} = build.projection;
  const path = routeVisualPath(route, routeCurveTolerance(Math.max(cssPerWorldX, cssPerWorldY)), build.context.map);
  const points = path.points;
  build.stats.invalidPoints += path.invalid;
  build.stats.duplicatePoints += path.duplicates;
  if (points.length < 2) {
    build.stats.skippedRoutes++;
    return true;
  }
  build.stats.renderPoints += path.anchors;
  build.stats.smoothedPoints += points.length;
  const selected = isSelectedOrHighlighted(build.selection, build.objectHighlights, OBJECT_KIND.ROUTE, route.id);
  const style = resolveRouteStyle(route, build.visualTheme);
  const baseProjection = projectWorldLineWidth(style.worldWidth, build.projection);
  const renderedProjection = selected
    ? projectWorldLineWidth(style.worldWidth, build.projection, {haloCssPx: ROUTE_SELECTION_HALO_CSS_PX})
    : baseProjection;
  const color = selected ? SELECTED_ROUTE_COLOR : withProjectedLineAlpha(style.color, baseProjection.alpha);
  const widthPx = renderedProjection.backingWidth;
  recordProjectedWidth(build.stats, baseProjection);
  if (selected) build.stats.selectedHaloRoutes++;
  const sea = route.type === "searoute";
  const startLength = build.vertices.length + build.seaLandVertices.length + build.seaWaterVertices.length;
  if (selected || (!sea && !path.sections.some(section => section.river))) {
    pushScreenPolyline(build.vertices, build.context, points, color, widthPx, null, 0);
  } else {
    const waterColor = withProjectedLineAlpha(WATER_ROUTE_COLOR, baseProjection.alpha);
    const dash = {
      dashPx: Math.max(8 * build.projection.backingPerCss, 2.5 * widthPx),
      gapPx: Math.max(10 * build.projection.backingPerCss, 3 * widthPx),
      paddingPx: build.overscan,
      maxPieces: MAX_ROUTE_DASH_PIECES
    };
    for (const {start, end, river} of path.sections) {
      const sectionPoints = start === 0 && end === points.length - 1 ? points : points.slice(start, end + 1);
      const capEnds = {start: start === 0, end: end === points.length - 1};
      if (river) {
        pushScreenPolyline(build.vertices, build.context, sectionPoints, waterColor, widthPx, dash, 0);
        build.stats.riverNavigationSections++;
      } else if (sea) {
        pushScreenPolyline(build.seaLandVertices, build.context, sectionPoints, color, widthPx, null, 0, capEnds);
        pushScreenPolyline(build.seaWaterVertices, build.context, sectionPoints, waterColor, widthPx, dash, 0);
      } else {
        pushScreenPolyline(build.vertices, build.context, sectionPoints, color, widthPx, null, 0, capEnds);
      }
    }
    if (sea) build.stats.maskedSeaRoutes++;
  }
  const addedVertices = (build.vertices.length + build.seaLandVertices.length + build.seaWaterVertices.length - startLength) / 6;
  if (addedVertices <= 0) return true;
  build.stats.renderedRoutes++;
  build.stats.vertices += addedVertices;
  if (build.stats.vertices > MAX_ROUTE_RENDER_VERTICES) {
    build.stats.vertexBudgetExceeded = true;
    build.stats.truncatedRoutes++;
    return false;
  }
  return true;
}

function finalizeRouteMeshBuild(build) {
  const ordinaryCount = build.vertices.length / 6;
  const seaLandCount = build.seaLandVertices.length / 6;
  const seaWaterCount = build.seaWaterVertices.length / 6;
  const vertices = new Float32Array(build.vertices.length + build.seaLandVertices.length + build.seaWaterVertices.length);
  vertices.set(build.vertices);
  vertices.set(build.seaLandVertices, build.vertices.length);
  vertices.set(build.seaWaterVertices, build.vertices.length + build.seaLandVertices.length);
  return {
    vertices,
    drawRanges: {
      ordinary: {first: 0, count: ordinaryCount},
      seaLand: {first: ordinaryCount, count: seaLandCount},
      seaWater: {first: ordinaryCount + seaLandCount, count: seaWaterCount}
    },
    stats: normalizeRouteRenderStats(build.stats)
  };
}

async function finalizeRouteMeshBuildAsync(build, {yieldToBrowser, sliceMs, shouldContinue}) {
  const groups = [build.vertices, build.seaLandVertices, build.seaWaterVertices];
  const counts = groups.map(values => values.length / 6);
  const vertices = new Float32Array(groups.reduce((sum, values) => sum + values.length, 0));
  let offset = 0;
  const chunkSize = Math.max(16384, Math.round(65536 * Math.max(1, Number(sliceMs) || ROUTE_BUILD_SLICE_MS) / ROUTE_BUILD_SLICE_MS));
  for (const values of groups) {
    for (let index = 0; index < values.length; index += chunkSize) {
      if (!shouldContinue()) {
        build.stats.aborted = true;
        return {vertices: new Float32Array(), drawRanges: emptyRouteDrawRanges(), stats: normalizeRouteRenderStats(build.stats)};
      }
      const end = Math.min(values.length, index + chunkSize);
      for (let sourceIndex = index; sourceIndex < end; sourceIndex++) vertices[offset++] = values[sourceIndex];
      await yieldToBrowser();
    }
  }
  return {
    vertices,
    drawRanges: {
      ordinary: {first: 0, count: counts[0]},
      seaLand: {first: counts[0], count: counts[1]},
      seaWater: {first: counts[0] + counts[1], count: counts[2]}
    },
    stats: normalizeRouteRenderStats(build.stats)
  };
}

function emptyRouteRenderStats(projection = null) {
  return {
    routes: 0,
    renderedRoutes: 0,
    culledRoutes: 0,
    skippedRoutes: 0,
    truncatedRoutes: 0,
    decimatedRoutes: 0,
    sourcePoints: 0,
    renderPoints: 0,
    smoothedPoints: 0,
    decimatedPoints: 0,
    duplicatePoints: 0,
    invalidPoints: 0,
    vertices: 0,
    scale: projection?.scale || 0,
    cssPerWorld: projection?.cssPerWorld || 0,
    backingPerCss: projection?.backingPerCss || 0,
    minWorldWidth: Infinity,
    maxWorldWidth: 0,
    minCssWidth: Infinity,
    maxCssWidth: 0,
    minBackingWidth: Infinity,
    maxBackingWidth: 0,
    alphaTotal: 0,
    widthSamples: 0,
    lod: {hidden: 0, faint: 0, subpixel: 0, full: 0},
    selectedHaloCssPx: ROUTE_SELECTION_HALO_CSS_PX,
    selectedHaloRoutes: 0,
    maskedSeaRoutes: 0,
    riverNavigationSections: 0,
    pointBudgetExceeded: false,
    vertexBudgetExceeded: false,
    aborted: false
  };
}

function normalizeRouteRenderStats(stats) {
  const normalized = {
    ...stats,
    scale: roundValue(stats.scale),
    cssPerWorld: roundValue(stats.cssPerWorld),
    backingPerCss: roundValue(stats.backingPerCss),
    minWorldWidth: finiteWidthStat(stats.minWorldWidth),
    maxWorldWidth: roundValue(stats.maxWorldWidth),
    minCssWidth: finiteWidthStat(stats.minCssWidth),
    maxCssWidth: roundValue(stats.maxCssWidth),
    minBackingWidth: finiteWidthStat(stats.minBackingWidth),
    maxBackingWidth: roundValue(stats.maxBackingWidth),
    averageAlpha: stats.widthSamples ? roundValue(stats.alphaTotal / stats.widthSamples) : 0,
    lod: {...stats.lod},
    aborted: Boolean(stats.aborted)
  };
  delete normalized.alphaTotal;
  delete normalized.widthSamples;
  return normalized;
}

function recordProjectedWidth(stats, projected) {
  stats.minWorldWidth = Math.min(stats.minWorldWidth, projected.worldWidth);
  stats.maxWorldWidth = Math.max(stats.maxWorldWidth, projected.worldWidth);
  stats.minCssWidth = Math.min(stats.minCssWidth, projected.baseCssWidth);
  stats.maxCssWidth = Math.max(stats.maxCssWidth, projected.baseCssWidth);
  const baseBackingWidth = projected.baseCssWidth * (stats.backingPerCss || 1);
  stats.minBackingWidth = Math.min(stats.minBackingWidth, baseBackingWidth);
  stats.maxBackingWidth = Math.max(stats.maxBackingWidth, baseBackingWidth);
  stats.alphaTotal += projected.alpha;
  stats.widthSamples++;
  stats.lod[projected.lod] = (stats.lod[projected.lod] || 0) + 1;
}

function finiteWidthStat(value) {
  return value === Infinity ? 0 : roundValue(value);
}

function appendPopulationPoints(vertices, context, settlements) {
  const maximum = Math.max(1, settlements.metadata.maxPopulation);
  for (const point of settlements.populationPoints) {
    const alpha = Math.min(0.8, 0.25 + point.population / maximum);
    pushWorldVertex(vertices, context, point.point, [0.25, 0.42, 0.24, alpha]);
  }
}

function appendCityPoint(vertices, context, city) {
  const color = city.capital ? [0.98, 0.82, 0.32, 1] : city.port ? [0.35, 0.72, 0.95, 1] : [0.92, 0.72, 0.38, 1];
  pushWorldVertex(vertices, context, [city.x, city.y], color);
}

export function buildPointLayer(map) {
  const context = createRenderContext(map);
  const vertices = [];
  const drawRanges = [];
  const appendRange = (layer, task) => {
    const first = vertices.length / 6;
    task();
    const count = vertices.length / 6 - first;
    if (count > 0) drawRanges.push({layer, first, count});
  };
  appendRange("population", () => appendPopulationPoints(vertices, context, map.settlements));
  appendRange("cities", () => {
    for (const city of map.settlements.cities) {
      if (!city || city.removed) continue;
      appendCityPoint(vertices, context, city);
    }
  });
  let markerLayer = null;
  for (const marker of markerPresentationRecords(map)) {
    const layer = marker.category === "resource" ? "resources" : "markers";
    if (layer !== markerLayer) {
      markerLayer = layer;
      appendRange(layer, () => pushWorldVertex(vertices, context, [marker.x, marker.y], colorForMarker(marker)));
    } else {
      pushWorldVertex(vertices, context, [marker.x, marker.y], colorForMarker(marker));
      drawRanges[drawRanges.length - 1].count++;
    }
  }
  appendRange("military", () => {
    for (const regiment of militaryRegiments(map)) pushWorldVertex(vertices, context, [regiment.x, regiment.y], colorForRegiment(regiment));
  });
  return {vertices: new Float32Array(vertices), drawRanges};
}

export function buildPointVertices(map, visibility = {}) {
  const layer = buildPointLayer(map);
  const visibleRanges = layer.drawRanges.filter(range => visibility[range.layer] !== false);
  const result = new Float32Array(visibleRanges.reduce((sum, range) => sum + range.count * 6, 0));
  let offset = 0;
  for (const range of visibleRanges) {
    const values = layer.vertices.subarray(range.first * 6, (range.first + range.count) * 6);
    result.set(values, offset);
    offset += values.length;
  }
  return result;
}

function countVisiblePointVertices(drawRanges, visibility) {
  let count = 0;
  for (const range of drawRanges || []) if (visibility[range.layer] !== false) count += range.count;
  return count;
}

function drawPointLayerRanges(gl, drawRanges, visibility) {
  for (const range of drawRanges || []) {
    if (visibility[range.layer] !== false) gl.drawArrays(gl.POINTS, range.first, range.count);
  }
}

function isMarkerLayerVisible(marker, visibility = {}) {
  if (marker.category === "resource") return visibility.resources !== false;
  return visibility.markers !== false;
}

function colorForMarker(marker) {
  if (Array.isArray(marker.color) && marker.color.length >= 4) return marker.color;
  if (marker.category === "resource") return [0.22, 0.74, 0.46, 1];
  if (marker.category === "water") return [0.32, 0.66, 0.95, 1];
  if (marker.category === "natural") return [0.68, 0.78, 0.45, 1];
  if (marker.category === "infrastructure") return [0.9, 0.6, 0.24, 1];
  if (marker.category === "trade") return [0.96, 0.76, 0.26, 1];
  if (marker.category === "hazard") return [0.9, 0.28, 0.22, 1];
  if (marker.category === "culture") return [0.64, 0.48, 0.86, 1];
  if (marker.category === "settlement") return [0.94, 0.56, 0.38, 1];
  if (marker.type === "peak" || marker.type === "volcanoes") return [0.94, 0.94, 0.88, 1];
  if (marker.type === "river-source" || marker.type === "water-sources") return [0.5, 0.82, 1, 1];
  if (marker.type === "state-center" || marker.type === "statues") return [1, 0.68, 0.28, 1];
  return [0.55, 0.44, 0.86, 1];
}

function scoreCityLabel(city) {
  return (city.capital ? 320 : 0) + (city.provincial ? 150 : 0) + (city.port ? 28 : 0) + city.population;
}

function minLabelScale(city, rank, totalLabels = 48) {
  if (city.capital) return 0.45;
  if (city.provincial) return 0.68;
  const total = Math.max(1, totalLabels - 1);
  const rankRatio = Math.max(0, Math.min(1, rank / total));
  if (rank < 12) return 0.72 + rankRatio * 0.22;
  if (city.population >= 72) return 1.02 + rankRatio * 0.82;
  return 0.9 + rankRatio ** 0.72 * 5.2;
}

function labelLimitForScale(scale, maxCityLabels = DEFAULT_MAX_CITY_LABELS) {
  const limit = normalizeMaxCityLabels(maxCityLabels, DEFAULT_MAX_CITY_LABELS);
  const t = smoothStep(0.55, 6.2, scale);
  return Math.min(limit, Math.max(8, Math.round(8 + (limit - 8) * t)));
}

function labelPaddingForScale(scale) {
  if (scale < 0.85) return 14;
  if (scale < 1.6) return 9;
  return 5;
}

function stateLabelScaleBehavior(scale) {
  const opacity = 1 - smootherStep(1.2, 2.8, scale);
  return {
    blocksCities: scale < 1.55,
    visible: opacity > 0,
    opacity
  };
}

function labelBoxForItem(item, screen, anchor = null) {
  const metrics = item.metrics || estimateLabelTextBox(item.text, item.resolvedStyle);
  if (item.targetKind === LABEL_TARGET_KIND.STATE || item.targetKind === LABEL_TARGET_KIND.PROVINCE) {
    const estimatedWidth = metrics.width;
    const estimatedHeight = metrics.height;
    const radians = Math.abs((item.rotation || 0) * Math.PI / 180);
    const boxWidth = estimatedWidth * Math.cos(radians) + estimatedHeight * Math.sin(radians);
    const boxHeight = estimatedWidth * Math.sin(radians) + estimatedHeight * Math.cos(radians);
    return {
      left: screen.x - boxWidth / 2,
      right: screen.x + boxWidth / 2,
      top: screen.y - boxHeight / 2,
      bottom: screen.y + boxHeight / 2
    };
  }
  const estimatedWidth = metrics.width;
  const estimatedHeight = metrics.height;
  if (item.targetKind === LABEL_TARGET_KIND.CITY) {
    const anchorY = anchor?.y ?? screen.y - 6;
    return {
      left: screen.x - estimatedWidth / 2,
      right: screen.x + estimatedWidth / 2,
      top: anchorY - estimatedHeight,
      bottom: anchorY
    };
  }
  return {
    left: screen.x - estimatedWidth / 2,
    right: screen.x + estimatedWidth / 2,
    top: screen.y - estimatedHeight - 8,
    bottom: screen.y + 2
  };
}

function applyResolvedLabelStyle(node, style) {
  node.style.setProperty("--label-font-family", style.fontFamily);
  node.style.setProperty("--label-font-size", `${style.fontSize}px`);
  node.style.setProperty("--label-font-weight", String(style.fontWeight));
  node.style.setProperty("--label-font-style", style.italic ? "italic" : "normal");
  node.style.setProperty("--label-letter-spacing", `${style.letterSpacing}px`);
  node.style.setProperty("--label-color", style.color);
  node.style.setProperty("--label-opacity", String(style.opacity));
  node.style.setProperty("--label-stroke-color", style.strokeColor);
  node.style.setProperty("--label-shadow-color", hasVisibleLabelShadow(style) ? style.shadowColor : "transparent");
  applyLabelEffectDimensions(node, style, 1);
}

function applyLabelEffectDimensions(node, style, scale, strokeScale = scale) {
  setStylePropertyIfChanged(node, "--label-stroke-width", `${style.strokeWidth * strokeScale}px`);
  setStylePropertyIfChanged(node, "--label-shadow-offset-x", `${style.shadowOffsetX * scale}px`);
  setStylePropertyIfChanged(node, "--label-shadow-offset-y", `${style.shadowOffsetY * scale}px`);
  setStylePropertyIfChanged(node, "--label-shadow-blur", `${style.shadowBlur * scale}px`);
}

function normalizeMaxCityLabels(value, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(8, Math.min(5000, Math.round(number)));
}

function normalizePositiveId(value) {
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) return null;
  return number;
}

function smoothStep(edge0, edge1, value) {
  const t = Math.max(0, Math.min(1, (value - edge0) / Math.max(0.000001, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function smootherStep(edge0, edge1, value) {
  const t = Math.max(0, Math.min(1, (value - edge0) / Math.max(0.000001, edge1 - edge0)));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function boxesOverlap(a, b, padding) {
  const intersects = a.left - padding < b.right && a.right + padding > b.left && a.top - padding < b.bottom && a.bottom + padding > b.top;
  if (!intersects) return false;
  if (a.parts) return a.parts.some(part => boxesOverlap(part, b, padding));
  if (b.parts) return b.parts.some(part => boxesOverlap(a, part, padding));
  return true;
}

function boxesOverlapAny(boxes, box, padding) {
  const start = Math.max(0, boxes.length - MAX_OVERLAY_COLLISION_BOXES);
  for (let index = boxes.length - 1; index >= start; index--) {
    if (boxesOverlap(box, boxes[index], padding)) return true;
  }
  return false;
}

function withAlpha(color, alpha) {
  return [color?.[0] ?? 0, color?.[1] ?? 0, color?.[2] ?? 0, alpha];
}

function recolorThemeLineVertices(vertices, previousTheme, nextTheme, {shore = false} = {}) {
  const previousLines = previousTheme?.lines || {};
  const nextLines = nextTheme?.lines || {};
  const replacements = shore
    ? [
        [previousLines.coastline, nextLines.coastline],
        [previousLines.lakeShore, nextLines.lakeShore]
      ]
    : [
        [previousLines.stateBorder, nextLines.stateBorder],
        [previousLines.provinceBorder, nextLines.provinceBorder]
      ];
  const previousBackground = previousTheme?.canvas?.background;
  const nextBackground = nextTheme?.canvas?.background;
  for (let offset = 2; offset < vertices.length; offset += 6) {
    const replacement = replacements.find(([previous]) => themeVertexColorMatches(vertices, offset, previous, true));
    if (replacement) {
      writeThemeVertexColor(vertices, offset, replacement[1], true);
      continue;
    }
    if (!shore && themeVertexColorMatches(vertices, offset, previousBackground, false)) writeThemeVertexColor(vertices, offset, nextBackground, false);
  }
}

function normalizeRendererViewOptionPatch(options = {}) {
  const patch = options && typeof options === "object" ? {...options} : {};
  if (Object.prototype.hasOwnProperty.call(patch, "stateBorderBlend")) {
    patch.stateBorderBlend = normalizeStateBorderBlendStyle(patch.stateBorderBlend);
  }
  return patch;
}

function sameStateBorderBlendStyle(left, right) {
  const a = normalizeStateBorderBlendStyle(left);
  const b = normalizeStateBorderBlendStyle(right);
  return a.enabled === b.enabled && a.widthWorld === b.widthWorld && a.strength === b.strength;
}

function themeVertexColorMatches(vertices, offset, color, includeAlpha) {
  if (!Array.isArray(color)) return false;
  const channels = includeAlpha ? 4 : 3;
  for (let index = 0; index < channels; index++) if (vertices[offset + index] !== Math.fround(Number(color[index]) || 0)) return false;
  return true;
}

function writeThemeVertexColor(vertices, offset, color, includeAlpha) {
  if (!Array.isArray(color)) return;
  const channels = includeAlpha ? 4 : 3;
  for (let index = 0; index < channels; index++) vertices[offset + index] = color[index];
}

function snapshotCamera(camera) {
  return {
    scale: Number(camera?.scale) || 1,
    offsetX: Number(camera?.offsetX) || 0,
    offsetY: Number(camera?.offsetY) || 0
  };
}

function roundMs(value) {
  return Math.round(value * 100) / 100;
}

function createRendererLoadProfile() {
  const startedAt = performance.now();
  const stages = [];
  return {
    stage(id, label, task) {
      const started = performance.now();
      const result = task();
      stages.push({id, label, ms: roundMs(performance.now() - started)});
      return result;
    },
    async stageAsync(id, label, task) {
      const started = performance.now();
      const result = await task();
      stages.push({id, label, ms: roundMs(performance.now() - started)});
      return result;
    },
    finish() {
      const totalMs = roundMs(performance.now() - startedAt);
      const slowest = stages.reduce((best, stage) => stage.ms > (best?.ms ?? -1) ? stage : best, null);
      return {totalMs, stages, slowest: slowest ? {...slowest} : null};
    }
  };
}

function emptyRendererLoadStats() {
  return {totalMs: 0, stages: [], slowest: null};
}

function createRendererPerformanceEvents() {
  return Object.fromEntries([
    "draw",
    "overlay",
    "routeMesh",
    "riverMesh",
    "selectionMesh",
    "surfaceRefresh",
    "lineRefresh",
    "zoneTextureRefresh",
    "labelThemeRefresh",
    "shoreLineRefresh",
    "pointRefresh",
    "bufferUpload",
    "viewportPreview",
    "viewportCommit"
  ].map(key => [key, createRendererPerformanceEventChannel()]));
}

function createRendererPerformanceEventChannel() {
  return {
    sequence: 0,
    pending: false,
    running: false,
    pendingCount: 0,
    runningCount: 0,
    scheduled: 0,
    started: 0,
    completed: 0,
    canceled: 0,
    failed: 0,
    ms: 0,
    last: null,
    recent: []
  };
}

function beginRendererPerformanceEvent(channel, details, startedAt) {
  const token = createRendererPerformanceEventToken(channel, details, startedAt, "running");
  channel.started += 1;
  channel.runningCount += 1;
  updateRendererPerformanceEventState(channel);
  channel.last = rendererPerformanceEventSnapshot(token, "running", startedAt, 0);
  return token;
}

function queueRendererPerformanceEvent(channel, details, queuedAt) {
  const token = createRendererPerformanceEventToken(channel, details, queuedAt, "pending");
  channel.pendingCount += 1;
  updateRendererPerformanceEventState(channel);
  channel.last = rendererPerformanceEventSnapshot(token, "pending", queuedAt, 0);
  return token;
}

function createRendererPerformanceEventToken(channel, details, timestamp, phase) {
  channel.sequence += 1;
  channel.scheduled += 1;
  return {
    channel,
    sequence: channel.sequence,
    details: {...details},
    queuedAt: timestamp,
    startedAt: phase === "running" ? timestamp : null,
    phase,
    finalized: false
  };
}

function startQueuedRendererPerformanceEvent(token, startedAt) {
  if (!token || token.finalized || token.phase !== "pending") return token;
  token.channel.pendingCount = Math.max(0, token.channel.pendingCount - 1);
  token.channel.runningCount += 1;
  token.channel.started += 1;
  token.startedAt = startedAt;
  token.phase = "running";
  updateRendererPerformanceEventState(token.channel);
  if ((token.channel.last?.sequence || 0) <= token.sequence) token.channel.last = rendererPerformanceEventSnapshot(token, "running", startedAt, 0);
  return token;
}

function completeRendererPerformanceEvent(token, details, completedAt) {
  return finalizeRendererPerformanceEvent(token, "completed", details, completedAt);
}

function cancelRendererPerformanceEvent(token, reason, details, canceledAt) {
  return finalizeRendererPerformanceEvent(token, "canceled", {reason, ...details}, canceledAt);
}

function failRendererPerformanceEvent(token, error, details, failedAt) {
  return finalizeRendererPerformanceEvent(token, "failed", {error: error instanceof Error ? error.message : String(error), ...details}, failedAt);
}

function finalizeRendererPerformanceEvent(token, status, details, timestamp) {
  if (!token || token.finalized) return token?.channel?.last || null;
  token.finalized = true;
  if (token.phase === "pending") token.channel.pendingCount = Math.max(0, token.channel.pendingCount - 1);
  if (token.phase === "running") token.channel.runningCount = Math.max(0, token.channel.runningCount - 1);
  token.phase = status;
  token.channel[status] += 1;
  updateRendererPerformanceEventState(token.channel);
  const startedAt = token.startedAt ?? token.queuedAt;
  const event = rendererPerformanceEventSnapshot(token, status, timestamp, roundMs(timestamp - startedAt), details);
  token.channel.ms = event.ms;
  if ((token.channel.last?.sequence || 0) <= token.sequence) token.channel.last = event;
  token.channel.recent.push(event);
  if (token.channel.recent.length > RENDERER_EVENT_HISTORY_LIMIT) token.channel.recent.splice(0, token.channel.recent.length - RENDERER_EVENT_HISTORY_LIMIT);
  return event;
}

function rendererPerformanceEventSnapshot(token, status, timestamp, ms, details = {}) {
  return {
    sequence: token.sequence,
    status,
    queuedAt: roundMs(token.queuedAt),
    startedAt: token.startedAt === null ? null : roundMs(token.startedAt),
    timestamp: roundMs(timestamp),
    pendingMs: token.startedAt === null ? roundMs(timestamp - token.queuedAt) : roundMs(token.startedAt - token.queuedAt),
    ms: Object.prototype.hasOwnProperty.call(details, "ms") ? roundMs(details.ms) : roundMs(ms),
    ...token.details,
    ...details
  };
}

function updateRendererPerformanceEventState(channel) {
  channel.pending = channel.pendingCount > 0;
  channel.running = channel.runningCount > 0;
}

function snapshotRendererPerformanceEvents(events, {includeRecent = false} = {}) {
  return Object.fromEntries(Object.entries(events).map(([key, channel]) => [key, {
    sequence: channel.sequence,
    pending: channel.pending,
    running: channel.running,
    pendingCount: channel.pendingCount,
    runningCount: channel.runningCount,
    scheduled: channel.scheduled,
    started: channel.started,
    completed: channel.completed,
    canceled: channel.canceled,
    failed: channel.failed,
    ms: channel.ms,
    last: channel.last ? {...channel.last} : null,
    historyLimit: RENDERER_EVENT_HISTORY_LIMIT,
    recentCount: channel.recent.length,
    ...(includeRecent ? {recent: channel.recent.map(event => ({...event}))} : {})
  }]));
}

function emptyOverlayUpdateStats() {
  return {
    sequence: 0,
    totalMs: 0,
    labelsMs: 0,
    cityIconsMs: 0,
    markerIconsMs: 0,
    militaryIconsMs: 0,
    selectionMs: 0,
    gridCellIdsMs: 0,
    overlayChildren: 0,
    labelItems: 0,
    visibleLabels: 0,
    visibleStateLabels: 0,
    visibleProvinceLabels: 0,
    fallbackProvinceLabels: 0,
    stateCityOverlapLabels: 0,
    cityIconItems: 0,
    visibleCityIcons: 0,
    markerIconItems: 0,
    visibleMarkerIcons: 0,
    militaryIconItems: 0,
    visibleMilitaryIcons: 0
  };
}

function emptyGridCellDiagnosticsStats() {
  return {
    ready: false,
    building: false,
    edges: 0,
    vertexCount: 0,
    buildMs: 0,
    uploadMs: 0,
    maxSliceMs: 0,
    bufferBytes: 0,
    visibleIds: 0,
    packCounts: new Uint32Array(),
    buildPromise: null
  };
}

function summarizeGridCellDiagnostics(stats = {}) {
  return {
    ready: Boolean(stats.ready),
    building: Boolean(stats.building),
    edges: Number(stats.edges) || 0,
    vertexCount: Number(stats.vertexCount) || 0,
    buildMs: Number(stats.buildMs) || 0,
    uploadMs: Number(stats.uploadMs) || 0,
    maxSliceMs: Number(stats.maxSliceMs) || 0,
    bufferBytes: Number(stats.bufferBytes) || 0,
    visibleIds: Number(stats.visibleIds) || 0,
    ...(stats.error ? {error: String(stats.error)} : {})
  };
}

function gridCellIdMinimumScale(map) {
  const cells = Number(map?.grid?.cells?.i?.length || 0);
  if (cells <= 12000) return 6;
  if (cells <= 55000) return 10;
  return 14;
}

function roundValue(value) {
  return Math.round(value * 10) / 10;
}

function roundTransformScale(value) {
  return Math.round(value * 1e6) / 1e6;
}

function snapCssPixel(value, pixelRatio = 1) {
  const ratio = Math.max(1, Number(pixelRatio) || 1);
  return Math.round(value * ratio) / ratio;
}

function formatPopulationPeople(value) {
  return `${Math.round(Number(value || 0) * POPULATION_UNIT_PEOPLE).toLocaleString("zh-CN")} 人`;
}

const vertexShaderSource = `#version 300 es
in vec2 a_position;
in vec4 a_color;
uniform float u_scale;
uniform vec2 u_offset;
uniform bool u_pointMode;
uniform bool u_surfaceSideMode;
uniform bool u_ancientPalette;
out vec4 v_color;
${ANCIENT_COLOR_PROJECTION_GLSL}

void main() {
  v_color = u_ancientPalette ? projectAncientColor(a_color) : a_color;
  gl_PointSize = 4.0;
  float z = u_surfaceSideMode ? (a_color.a < 0.5 ? -0.5 : 0.5) : 0.0;
  gl_Position = vec4(a_position * u_scale + u_offset, z, 1.0);
}`;

const surfaceVertexShaderSource = `#version 300 es
in vec2 a_position;
in uint a_packedCellIdAndSide;
in vec4 a_color;
uniform float u_scale;
uniform vec2 u_offset;
uniform bool u_pointMode;
uniform bool u_surfaceSideMode;
uniform bool u_ancientPalette;
uniform bool u_iceOverlay;
uniform ivec2 u_areaSelected;
uniform vec4 u_areaColor;
uniform int u_areaHighlightCount;
uniform int u_areaChannels;
uniform ivec4 u_areaHighlights[${SURFACE_AREA_HIGHLIGHT_VECTORS}];
uniform vec4 u_areaMultiColor;
uniform int u_cellColorMode;
uniform uint u_cellCount;
uniform ivec2 u_cellTextureSize;
uniform highp usampler2D u_terrainTexture;
uniform highp sampler2D u_numericTexture;
uniform highp usampler2D u_identityTexture;
uniform highp sampler2D u_paletteTexture;
uniform uint u_paletteWidth;
uniform vec4 u_heightColors[101];
uniform float u_maxPopulation;
uniform vec4 u_unassignedLandColor;
out vec4 v_color;
${ANCIENT_COLOR_PROJECTION_GLSL}

const vec4 terrainColors[${TERRAIN_CLASSES.length}] = vec4[](${TERRAIN_CLASSES.map(({color}) => `vec4(${color.map(v => v.toFixed(6)).join(", ")})`).join(", ")});
ivec2 attributeCoord(uint cellId) {
  uint textureWidth = uint(u_cellTextureSize.x);
  return ivec2(int(cellId % textureWidth), int(cellId / textureWidth));
}

vec4 resolveCellColor(uint cellId) {
  if (u_cellColorMode == 0 || cellId >= u_cellCount) return a_color;
  ivec2 coord = attributeCoord(cellId);
  uvec4 terrain = texelFetch(u_terrainTexture, coord, 0);
  uint height = min(terrain.r, 100u);
  vec4 heightColor = u_heightColors[int(height)];
  vec4 numeric = texelFetch(u_numericTexture, coord, 0);
  if (u_cellColorMode == 6) {
    float amount = clamp((numeric.g + 18.0) / 54.0, 0.0, 1.0);
    return mix(vec4(0.2, 0.38, 0.72, 1.0), vec4(0.82, 0.32, 0.2, 1.0), amount);
  }
  if ((terrain.a & 1u) == 0u || u_cellColorMode == 1) return heightColor;
  if (u_cellColorMode == 13) return height < 20u ? heightColor : terrainColors[int(terrain.a >> 1u)];
  if (u_cellColorMode == 7) {
    float amount = clamp(numeric.b / 100.0, 0.0, 1.0);
    return mix(vec4(0.72, 0.62, 0.36, 1.0), vec4(0.16, 0.48, 0.68, 1.0), amount);
  }
  if (u_cellColorMode == 2) {
    uint paletteIndex = terrain.g + 1u;
    return paletteIndex < u_paletteWidth ? texelFetch(u_paletteTexture, ivec2(int(paletteIndex), 0), 0) : a_color;
  }
  if (u_cellColorMode == 4 || u_cellColorMode == 5 || u_cellColorMode == 8 || u_cellColorMode == 9 || u_cellColorMode == 11 || u_cellColorMode == 12) {
    uvec4 identities = texelFetch(u_identityTexture, coord, 0);
    uint paletteIndex = u_cellColorMode == 5 ? identities.g
      : u_cellColorMode == 8 ? identities.b
      : u_cellColorMode == 9 ? identities.a
      : identities.r;
    if (paletteIndex <= 1u) return u_unassignedLandColor;
    return paletteIndex < u_paletteWidth ? texelFetch(u_paletteTexture, ivec2(int(paletteIndex), 0), 0) : a_color;
  }
  if (u_cellColorMode == 10) {
    uint paletteIndex = uint(max(0.0, round(numeric.a) + 1.0));
    if (paletteIndex == 0u) return u_unassignedLandColor;
    return paletteIndex < u_paletteWidth ? texelFetch(u_paletteTexture, ivec2(int(paletteIndex), 0), 0) : a_color;
  }
  float population = numeric.r;
  if (population <= 0.0) return u_unassignedLandColor;
  float amount = sqrt(min(1.0, population / max(1.0, u_maxPopulation)));
  return mix(vec4(0.2, 0.36, 0.24, 1.0), vec4(0.92, 0.72, 0.34, 1.0), amount);
}

void main() {
  uint cellId = a_packedCellIdAndSide >> 1u;
  if (u_iceOverlay) {
    gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
    v_color = vec4(0.0);
    if (cellId >= u_cellCount || (a_packedCellIdAndSide & 1u) != 0u) return;
    uvec4 terrain = texelFetch(u_terrainTexture, attributeCoord(cellId), 0);
    if (terrain.r < 20u || terrain.g != ${GLACIER_BIOME}u) return;
    vec4 ice = terrainColors[${TERRAIN_ID.ice}];
    v_color = vec4(u_ancientPalette ? projectAncientColor(ice).rgb : ice.rgb, 0.80);
    gl_Position = vec4(a_position * u_scale + u_offset, -0.5, 1.0);
    return;
  }
  vec4 color = resolveCellColor(cellId);
  v_color = u_ancientPalette ? projectAncientColor(color) : color;
  gl_PointSize = 4.0;
  bool water = (a_packedCellIdAndSide & 1u) == 1u;
  if (!water && cellId < u_cellCount && u_areaChannels != 0) {
    ivec2 coord = attributeCoord(cellId);
    ivec4 identities = (u_areaChannels & 15) != 0 ? ivec4(texelFetch(u_identityTexture, coord, 0)) : ivec4(0);
    int region = (u_areaChannels & 16) != 0 ? int(round(texelFetch(u_numericTexture, coord, 0).a)) + 1 : 0;
    int keys[5] = int[5](identities.r * 8 + 1, identities.g * 8 + 2, identities.b * 8 + 3, identities.a * 8 + 4, region * 8 + 5);
    bool selected = false;
    for (int channel = 0; channel < 5; ++channel) {
      if ((u_areaChannels & (1 << channel)) == 0) continue;
      selected = selected || keys[channel] == u_areaSelected.x || keys[channel] == u_areaSelected.y;
    }
    if (selected) {
      v_color.rgb = mix(v_color.rgb, u_areaColor.rgb, u_areaColor.a);
    }
    for (int channel = 0; channel < 5 && u_areaHighlightCount > 0; ++channel) {
      if ((u_areaChannels & (1 << channel)) == 0) continue;
      int low = 0, high = u_areaHighlightCount;
      while (low < high) {
        int mid = (low + high) / 2;
        if (u_areaHighlights[mid / 4][mid % 4] < keys[channel]) low = mid + 1;
        else high = mid;
      }
      if (low < u_areaHighlightCount && u_areaHighlights[low / 4][low % 4] == keys[channel]) {
        v_color.rgb = mix(v_color.rgb, u_areaMultiColor.rgb, u_areaMultiColor.a);
      }
    }
  }
  float z = u_surfaceSideMode ? (water ? 0.5 : -0.5) : 0.0;
  gl_Position = vec4(a_position * u_scale + u_offset, z, 1.0);
}`;

const fragmentShaderSource = `#version 300 es
precision highp float;

in vec4 v_color;
uniform bool u_pointMode;
uniform bool u_surfaceSideMode;
out vec4 outColor;

void main() {
  if (u_pointMode) {
    vec2 coord = gl_PointCoord * 2.0 - 1.0;
    float distanceFromCenter = length(coord);
    if (distanceFromCenter > 1.0) discard;
    float alpha = 1.0 - smoothstep(0.72, 1.0, distanceFromCenter);
    outColor = vec4(v_color.rgb, v_color.a * alpha);
    return;
  }

  outColor = u_surfaceSideMode ? vec4(v_color.rgb, 1.0) : v_color;
}`;
