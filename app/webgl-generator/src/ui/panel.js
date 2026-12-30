import {TERRAIN_CLASSES} from "../renderer/terrain-classes.js";
import {patchGlobalConfigPreferences, readGlobalConfigPreferences, setGlobalConfigLayerVisible} from "./vue/state-bridge.js";
import {bindLabelNamingPanelTrigger} from "./label-naming-panel-trigger.js";
import {OBJECT_KIND} from "../runtime/object-kinds.js";
import {DIPLOMACY_RELATIONS} from "../generator/diplomacy.js";
import {colorForPrecipitation, colorForTemperature, GOVERNMENT_FAMILY_LEGEND} from "../renderer/color-modes.js";
import {ancientDisplayColor, ancientDisplayHex, isAncientTheme} from "../renderer/ancient-colors.js";
import {normalizeVisualThemeId} from "../renderer/themes.js";
import {windDirectionLabelFromAngle} from "../generator/climate-options.js";
import {listBiomeDescriptors} from "../generator/biome-registry.js";
import {
  formatDistance as formatDisplayDistance,
  formatHeight as formatDisplayHeight,
  formatMilitary as formatDisplayMilitary,
  mapUnitsToKm,
  formatNumber as formatDisplayNumber,
  formatPopulation as formatDisplayPopulation,
  formatPrecipitation as formatDisplayPrecipitation,
  formatRiverFlow as formatDisplayRiverFlow,
  formatScaleLabel,
  normalizeUnitPreferences
} from "./display-units.js";
import {formatHistoryStats} from "./history-format.js";
import {buildHoverRowEntries, formatHoverObjectTitle, hoverViewTitle, isNamedHoverRoute} from "./hover-overlay-content.js";
import {updateStartupLoadingStatus} from "./startup-loading.js";
import {regenerationPanelCopy} from "./regeneration-user-copy.js";
import {buildShortcutDisplayModel} from "../runtime/keyboard-shortcuts.js";
import {DEFAULT_LAYER_VISIBILITY, DEFAULT_MAX_CITY_LABELS} from "../runtime/display-defaults.js";
import {MAP_CELLS_MAX, MAP_CELLS_MIN, normalizeMapCellTarget} from "../generator/map-size.js";

export const CONTROL_PREFERENCES_KEY = "webgl-generator-control-preferences";
export const VIEW_MODE_SELECTOR = ".ui-segmented-mode-bridge[data-mode]";
const CRITICAL_CONTROL_CHANGE_DEBOUNCE_MS = 180;

const OBJECT_TITLE_FORMATTERS = Object.freeze({
  [OBJECT_KIND.CITY]: object => `城市 ${object.name}`,
  [OBJECT_KIND.LABEL]: object => `标签 ${object.text}`,
  [OBJECT_KIND.MARKER]: object => `标记 ${object.name}`,
  [OBJECT_KIND.ROUTE]: object => `路线 ${object.from} -> ${object.to}`,
  [OBJECT_KIND.TRADE_FLOW]: object => `贸易流 ${object.goodName || `#${object.id}`}`,
  [OBJECT_KIND.DIPLOMACY_RELATION]: object => `外交 ${object.subjectName || `#${object.subjectId}`} -> ${object.objectName || `#${object.objectId}`}`,
  [OBJECT_KIND.RIVER]: object => `河流 #${object.id}`,
  [OBJECT_KIND.STATE]: object => `国家 ${object.name}`,
  [OBJECT_KIND.PROVINCE]: object => `省份 ${object.name}`,
  [OBJECT_KIND.CULTURE]: object => `文化 ${object.name}`,
  [OBJECT_KIND.RELIGION]: object => `宗教 ${object.name}`,
  [OBJECT_KIND.REGION]: object => `区域 ${object.name}`,
  [OBJECT_KIND.ZONE]: object => `地区 ${object.name}`
});

const OBJECT_DETAIL_FORMATTERS = Object.freeze({
  [OBJECT_KIND.CITY]: (object, units) => `${object.type} / pop ${formatDisplayPopulation(object.population, units)} / ${object.state}`,
  [OBJECT_KIND.LABEL]: object => `${object.targetKind} / ${object.targetName}`,
  [OBJECT_KIND.MARKER]: (object, units) => formatMarkerObjectSummary(object, units),
  [OBJECT_KIND.ROUTE]: (object, units) => `${object.type} / ${object.level} / distance ${formatDisplayDistance(object.distance, units)}`,
  [OBJECT_KIND.TRADE_FLOW]: (object, units) => `${object.sellerName || "卖方"} -> ${object.buyerName || "买方"} / 金额 ${formatDisplayNumber(object.value, units)} / 价差 ${formatSignedDisplayNumber(object.priceDelta, units)}`,
  [OBJECT_KIND.DIPLOMACY_RELATION]: object => `${object.relationLabel || object.relation || "未知"} / ${object.subjectName || `#${object.subjectId}`} -> ${object.objectName || `#${object.objectId}`}`,
  [OBJECT_KIND.RIVER]: (object, units) => `${object.type} / 流量 ${formatDisplayRiverFlow(object.flux, units)} / 长度 ${formatDisplayDistance(object.length, units)}`,
  [OBJECT_KIND.LAKE]: (object, units) => `${object.type || "湖泊"} / 面积 ${formatDisplayNumber(object.area, units)} / cells ${formatDisplayNumber(object.cells, units)}`,
  [OBJECT_KIND.STATE]: object => `${object.culture} / ${object.religion}`,
  [OBJECT_KIND.MILITARY]: (object, units) => `${object.state || "国家"} / ${object.name || "军团"} / ${object.statusLabel || object.status || "待命"} / ${formatDisplayMilitary(object.troops, units)}`,
  [OBJECT_KIND.PROVINCE]: object => `${object.state}`,
  [OBJECT_KIND.CULTURE]: (object, units) => `${object.type} / cells ${formatDisplayNumber(object.cells, units)} / pop ${formatDisplayPopulation(object.population, units)}`,
  [OBJECT_KIND.RELIGION]: (object, units) => `${object.type} / ${object.form} / cells ${formatDisplayNumber(object.cells, units)}`,
  [OBJECT_KIND.REGION]: object => `region #${object.id}`,
  [OBJECT_KIND.ZONE]: (object, units) => `${object.typeLabel || object.type || "地区"} / ${object.pattern || "纹理"} / cells ${formatDisplayNumber(object.cells, units)}`
});

export const DERIVED_STALE_LABELS = Object.freeze({
  cities: "城镇",
  provinces: "省份",
  states: "国家",
  religions: "宗教",
  markers: "标记",
  zones: "区域",
  military: "军事",
  economy: "经济",
  diplomacy: "外交",
  "state-markers": "国家中心标记"
});

export function bindRuntimePanel(documentRef, handlers) {
  applyControlPreferences(documentRef);
  bindMapCellTargetInput(documentRef.getElementById("cells-input"));
  documentRef.getElementById("map-name-input")?.addEventListener("input", event => handlers.onMapName?.(event.target.value));
  documentRef.getElementById("map-filename-template-input")?.addEventListener("input", event => handlers.onMapFilenameTemplate?.(event.target.value, false));
  documentRef.getElementById("map-filename-template-input")?.addEventListener("change", event => handlers.onMapFilenameTemplate?.(event.target.value, true));
  documentRef.defaultView?.addEventListener("webgl-generator-debug-change", () => handlers.onDebugModeChange?.());
  documentRef.getElementById("generate-map").addEventListener("click", handlers.onGenerate);
  documentRef.getElementById("generate-map-template")?.addEventListener("click", handlers.onGenerateMapTemplate);
  documentRef.getElementById("random-seed").addEventListener("click", handlers.onRandomSeed);
  documentRef.getElementById("open-generation-panel")?.addEventListener("click", handlers.onOpenGenerationPanel);
  documentRef.getElementById("fit-view").addEventListener("click", handlers.onFitView);
  documentRef.getElementById("show-ocean-height")?.addEventListener("change", event => {
    updateControlPreferences(documentRef, {showOceanHeight: event.target.checked});
    handlers.onShowOceanHeight?.(event.target.checked);
  });
  documentRef.getElementById("smooth-cell-borders")?.addEventListener("change", event => {
    updateControlPreferences(documentRef, {smoothCellBorders: event.target.checked});
    handlers.onSmoothCellBorders?.(event.target.checked);
  });
  documentRef.getElementById("map-edge-fade")?.addEventListener("change", event => {
    updateControlPreferences(documentRef, {mapEdgeFade: event.target.checked});
    handlers.onMapEdgeFade?.(event.target.checked);
  });
  documentRef.getElementById("visual-theme-preset")?.addEventListener("change", event => {
    const visualTheme = normalizeVisualThemeId(event.target.value);
    updateControlPreferences(documentRef, {visualTheme});
    handlers.onVisualTheme?.(visualTheme);
  });
  documentRef.getElementById("create-user-visual-theme")?.addEventListener("click", () => handlers.onCreateVisualTheme?.());
  documentRef.getElementById("export-visual-theme")?.addEventListener("click", () => handlers.onExportVisualTheme?.());
  documentRef.addEventListener("webgl-generator-delete-visual-theme", () => handlers.onDeleteVisualTheme?.());
  documentRef.getElementById("import-visual-theme-file")?.addEventListener("change", event => {
    const file = event.target.files?.[0];
    if (file) handlers.onImportVisualTheme?.(file);
    event.target.value = "";
  });
  documentRef.addEventListener("webgl-generator-visual-theme-color", event => {
    handlers.onUpdateVisualTheme?.(event.detail?.token, event.detail?.color);
  });
  documentRef.addEventListener("webgl-generator-state-border-blend", event => {
    handlers.onStateBorderBlend?.(event.detail?.patch || {});
  });
  documentRef.addEventListener("webgl-generator-label-style-patch", event => {
    handlers.onPatchLabelStyle?.(event.detail?.styleType, event.detail?.patch || {});
  });
  documentRef.addEventListener("webgl-generator-label-style-reset", event => {
    handlers.onResetLabelStyle?.(event.detail?.styleType);
  });
  documentRef.addEventListener("webgl-generator-label-styles-reset-all", () => handlers.onResetAllLabelStyles?.());
  bindBooleanPreferenceButton(documentRef, "show-hover-info", "showHoverInfo", handlers.onShowHoverInfo);
  documentRef.getElementById("max-city-labels")?.addEventListener("change", event => {
    const value = normalizeMaxCityLabels(event.target.value);
    setLabelLimitControlValue(documentRef, value);
    updateControlPreferences(documentRef, {maxCityLabels: value});
    handlers.onMaxCityLabels?.(value);
  });
  bindUnitPreferenceControls(documentRef, handlers.onUnitPreferences);
  bindClimateControls(documentRef, handlers.onClimateControls);
  bindDelegatedButton(documentRef, "open-height-panel", handlers.onOpenHeightPanel);
  bindDelegatedButton(documentRef, "open-state-panel", handlers.onOpenStatePanel);
  documentRef.getElementById("open-government-panel")?.addEventListener("click", handlers.onOpenGovernmentPanel);
  documentRef.getElementById("open-province-panel")?.addEventListener("click", handlers.onOpenProvincePanel);
  documentRef.getElementById("open-city-panel")?.addEventListener("click", handlers.onOpenCityPanel);
  documentRef.getElementById("open-climate-panel")?.addEventListener("click", handlers.onOpenClimatePanel);
  documentRef.getElementById("open-biome-panel")?.addEventListener("click", handlers.onOpenBiomePanel);
  documentRef.getElementById("open-population-panel")?.addEventListener("click", handlers.onOpenPopulationPanel);
  documentRef.getElementById("open-emblem-panel")?.addEventListener("click", handlers.onOpenEmblemPanel);
  documentRef.getElementById("open-feature-panel")?.addEventListener("click", handlers.onOpenFeaturePanel);
  documentRef.getElementById("open-culture-panel")?.addEventListener("click", handlers.onOpenCulturePanel);
  documentRef.getElementById("open-religion-panel")?.addEventListener("click", handlers.onOpenReligionPanel);
  documentRef.getElementById("open-diplomacy-panel")?.addEventListener("click", handlers.onOpenDiplomacyPanel);
  documentRef.getElementById("open-economy-panel")?.addEventListener("click", handlers.onOpenEconomyPanel);
  documentRef.getElementById("open-military-panel")?.addEventListener("click", handlers.onOpenMilitaryPanel);
  documentRef.getElementById("open-route-panel")?.addEventListener("click", handlers.onOpenRoutePanel);
  documentRef.getElementById("open-river-panel")?.addEventListener("click", handlers.onOpenRiverPanel);
  documentRef.getElementById("open-ocean-current-panel")?.addEventListener("click", handlers.onOpenOceanCurrentPanel);
  documentRef.getElementById("open-lake-panel")?.addEventListener("click", handlers.onOpenLakePanel);
  documentRef.getElementById("open-zone-panel")?.addEventListener("click", handlers.onOpenZonePanel);
  documentRef.getElementById("open-marker-panel")?.addEventListener("click", handlers.onOpenMarkerPanel);
  bindLabelNamingPanelTrigger(documentRef, handlers.onOpenLabelNamingPanel);
  documentRef.getElementById("open-notes-panel")?.addEventListener("click", handlers.onOpenNotesPanel);
  documentRef.getElementById("open-measurement-panel")?.addEventListener("click", handlers.onOpenMeasurementPanel);
  documentRef.getElementById("open-namebase-panel")?.addEventListener("click", handlers.onOpenNamebasePanel);
  documentRef.addEventListener("project-map-save", event => {
    if (event.detail?.target === "local-file") handlers.onSaveLocalFile?.();
    if (event.detail?.target === "browser-storage") handlers.onSaveBrowserStorage?.();
    if (event.detail?.target === "cloud-storage") handlers.onOpenCloudStorage?.(event.detail?.mode === "import" ? "import" : "save");
  });
  documentRef.getElementById("export-map-image")?.addEventListener("click", () => handlers.onExportImage?.());
  documentRef.getElementById("export-heightmap-image")?.addEventListener("click", () => handlers.onExportHeightmapImage?.());
  documentRef.getElementById("export-map-data")?.addEventListener("click", () => handlers.onExportMapData?.());
  documentRef.getElementById("export-map-data-compressed")?.addEventListener("click", () => handlers.onExportCompressedMapData?.());
  documentRef.getElementById("export-map-geojson")?.addEventListener("click", () => handlers.onExportGeoJson?.());
  documentRef.getElementById("export-map-features-geojson")?.addEventListener("click", () => handlers.onExportFeatureGeoJson?.());
  documentRef.getElementById("export-map-import-diagnostic")?.addEventListener("click", () => handlers.onExportMapImportDiagnostic?.());
  documentRef.getElementById("import-map-file")?.addEventListener("change", event => {
    const file = event.target.files?.[0];
    if (file) handlers.onImportMapData?.(file);
    event.target.value = "";
  });
  documentRef.getElementById("import-geo-file")?.addEventListener("change", event => {
    const file = event.target.files?.[0];
    if (file) handlers.onImportGeoData?.(file);
    event.target.value = "";
  });
  documentRef.addEventListener("heightmap-import-apply", event => {
    const file = event.detail?.file;
    if (file) handlers.onImportHeightmapImage?.(event.detail);
  });
  const zoneGroup = documentRef.querySelector('[data-layer-group^="zones,"]');
  const zoneMembers = layerGroupMembers(zoneGroup);

  function toggleLayers(members, visible) {
    const layers = {};
    for (const layer of members) Object.assign(layers, layerVisibilityPreferencePatch(layer, visible));
    if (members.length === 1 && zoneMembers.includes(members[0])) {
      // 总开关和分项共用一次完整选择。连续点击时后一次选择包含前面尚未绘制的分项。
      const children = zoneMembers.slice(1);
      for (const layer of children) {
        const control = documentRef.querySelector(`[data-layer="${layer}"]`);
        layers[layer] ??= control?.getAttribute("aria-pressed") === "true";
      }
      layers.zones = children.some(layer => layers[layer]);
      members = zoneMembers;
    }
    // 同一帧的下一次点击也应读到新的选中状态。
    if (members.length > 1) {
      for (const layer of members) {
        const control = documentRef.querySelector(`[data-layer="${layer}"]`);
        if (control) setLayerControlState(control, layers[layer]);
      }
      if (members === zoneMembers) setLayerGroupControlState(zoneGroup, members.map(layer => layers[layer]));
    }
    if ((!handlers.onLayerVisible && !handlers.onLayerGroupVisible) || !patchGlobalConfigPreferences({layers})) {
      updateControlPreferences(documentRef, {layers});
    }
    if (members.length > 1 && handlers.onLayerGroupVisible) handlers.onLayerGroupVisible(members, visible, layers);
    else for (const layer of members) handlers.onLayerVisible?.(layer, layers[layer]);
  }

  for (const control of documentRef.querySelectorAll("[data-layer]")) {
    if (control.tagName === "BUTTON") {
      control.addEventListener("click", () => {
        const visible = control.getAttribute("aria-pressed") !== "true";
        setLayerControlState(control, visible);
        toggleLayers([control.dataset.layer], visible);
      });
    } else {
      control.addEventListener("change", () => {
        toggleLayers([control.dataset.layer], control.checked);
      });
    }
  }
  for (const control of documentRef.querySelectorAll("[data-layer-group]")) {
    control.addEventListener("click", () => {
      const visible = control.getAttribute("aria-pressed") !== "true";
      const members = layerGroupMembers(control);
      toggleLayers(members, visible);
      setLayerGroupControlState(control, members.map(() => visible));
    });
  }
  documentRef.addEventListener("click", event => {
    const button = event.target?.closest?.(VIEW_MODE_SELECTOR);
    if (!button || !documentRef.contains(button)) return;
    handlers.onMode(button.dataset.mode);
  });
}

function bindMapCellTargetInput(input) {
  if (!input) return;
  input.min = String(MAP_CELLS_MIN);
  input.max = String(MAP_CELLS_MAX);
  input.step = "1";
  const normalize = () => {
    input.value = String(normalizeMapCellTarget(input.value, {fallback: 10_000}));
  };
  input.addEventListener("input", () => {
    const value = Number(input.value);
    if (Number.isFinite(value) && (value < MAP_CELLS_MIN || value > MAP_CELLS_MAX)) normalize();
  });
  input.addEventListener("change", normalize);
  input.addEventListener("blur", normalize);
}

function bindDelegatedButton(documentRef, id, handler) {
  if (typeof handler !== "function") return;
  documentRef.addEventListener("click", event => {
    const button = event.target?.closest?.(`#${id}`);
    if (!button || !documentRef.contains(button)) return;
    handler({target: event.target, currentTarget: button});
  });
}

export function setActiveModeButton(documentRef, mode) {
  documentRef.querySelectorAll(VIEW_MODE_SELECTOR).forEach(item => item.classList.toggle("active", item.dataset.mode === mode));
  updateControlPreferences(documentRef, {colorMode: mode});
}

export function readControlPreferences(documentRef) {
  const storePreferences = readGlobalConfigPreferences();
  if (storePreferences) return storePreferences;
  try {
    const raw = documentRef.defaultView?.localStorage?.getItem(CONTROL_PREFERENCES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return normalizeControlPreferences(parsed);
  } catch {
    return {};
  }
}

export function setEditingInteractionLock(documentRef, locked, {allowedPanelIds = []} = {}) {
  documentRef.body.classList.toggle("editing-locked", locked);
  for (const control of editLockControls(documentRef)) {
    // 固定启动按钮还会被快捷键或菜单用 click() 触发，inert 只拦截真实输入。
    if (control.matches(".management-panel-actions button")) {
      if (locked && !control.disabled) {
        control.disabled = true;
        control.dataset.editLockDisabled = "true";
      } else if (!locked && control.dataset.editLockDisabled === "true") {
        control.disabled = false;
        delete control.dataset.editLockDisabled;
      }
      continue;
    }
    if (control.closest(".floating-panel-body")) continue;
    if (locked && !control.inert) {
      control.inert = true;
      control.dataset.editLockDisabled = "true";
    } else if (!locked && control.dataset.editLockDisabled === "true") {
      control.inert = false;
      delete control.dataset.editLockDisabled;
    }
  }
  // 保留组件自己的禁用条件。面板体还会在编辑中换行、重建或虚拟滚动。
  for (const panel of documentRef.querySelectorAll(".floating-panel[data-panel-id]")) {
    const allowed = !locked || allowedPanelIds.includes(panel.dataset.panelId);
    panel.classList.toggle("editing-panel-disabled", !allowed);
    const body = panel.querySelector(":scope > .floating-panel-body");
    if (body && body.inert !== !allowed) body.inert = !allowed;
  }
}

function editLockControls(documentRef) {
  return documentRef.querySelectorAll([
    "#generate-map",
    "#random-seed",
    "#open-generation-panel",
    "#open-development-panel",
    "#toggle-measurement",
    "#measurement-save",
    "#measurement-objects",
    "#fit-view",
    "#open-height-panel",
    "#open-state-panel",
    "#open-government-panel",
    "#open-province-panel",
    "#open-city-panel",
    "#open-climate-panel",
    "#open-biome-panel",
    "#open-population-panel",
    "#open-emblem-panel",
    "#open-feature-panel",
    "#open-culture-panel",
    "#open-religion-panel",
    "#open-diplomacy-panel",
    "#open-military-panel",
    "#open-route-panel",
    "#open-river-panel",
    "#open-ocean-current-panel",
    "#open-lake-panel",
    "#open-marker-panel",
    "#open-label-naming-panel",
    "#open-notes-panel",
    "#open-measurement-panel",
    "#open-namebase-panel",
    "#open-export-panel",
    "#export-map-image",
    "#export-heightmap-image",
    "#export-png-scale",
    "#export-png-crop-mode",
    "#export-png-crop-x",
    "#export-png-crop-y",
    "#export-png-crop-width",
    "#export-png-crop-height",
    "#export-png-overlays",
    "#export-png-transparent",
    "#export-png-overlay-labels",
    "#export-png-overlay-city-icons",
    "#export-png-overlay-markers",
    "#export-png-overlay-military",
    "#export-png-overlay-measurements",
    "#export-png-overlay-legend",
    "#export-png-overlay-scale-bar",
    "#export-map-data",
    "#export-map-data-compressed",
    "#export-map-geojson",
    "#export-map-features-geojson",
    "#feature-export-layer-state",
    "#feature-export-layer-province",
    "#feature-export-layer-city",
    "#feature-export-layer-route",
    "#feature-export-layer-river",
    "#feature-export-layer-marker",
    "#feature-export-layer-zone",
    "#feature-export-dissolve-political",
    "#geojson-export-range-mode",
    "#geojson-export-bbox-min-x",
    "#geojson-export-bbox-min-y",
    "#geojson-export-bbox-max-x",
    "#geojson-export-bbox-max-y",
    "#import-map-file",
    "#heightmap-image-file",
    "#heightmap-import-min",
    "#heightmap-import-max",
    "#heightmap-import-invert",
    "#heightmap-import-fit",
    "[data-regenerate-kind]",
    "#seed-input",
    "#cells-input",
    "#width-input",
    "#height-input",
    "#heightmap-template",
    "#auto-random-seed",
    "#show-ocean-height",
    "#smooth-cell-borders",
    "#visual-theme-preset",
    "#show-hover-info",
    "#max-city-labels",
    "#distance-unit",
    "#area-unit",
    "#number-abbreviation",
    "#map-scale-km-per-cm",
    "#population-scale",
    "#military-scale",
    "#precipitation-scale",
    "[data-layer]",
    "[data-mode]"
  ].join(", "));
}

function bindClimateControls(documentRef, handler) {
  if (!handler) return;
  const schedule = createDebouncedControlHandler(documentRef, () => {
    handler(readOptionsFromPanel(documentRef, {}));
  });

  for (const id of ["temperature-equator", "temperature-north-pole", "temperature-south-pole", "climate-latitude-range-percent-slider", "climate-longitude-range-percent-slider", "climate-map-size-percent-slider", "climate-latitude-center-slider"]) {
    documentRef.getElementById(id)?.addEventListener("change", schedule);
  }
  documentRef.addEventListener("climate-controls-change", schedule);
}

function createDebouncedControlHandler(documentRef, handler, delay = CRITICAL_CONTROL_CHANGE_DEBOUNCE_MS) {
  const view = documentRef.defaultView || window;
  let pending = 0;
  return () => {
    if (pending) view.clearTimeout(pending);
    pending = view.setTimeout(() => {
      pending = 0;
      handler();
    }, delay);
  };
}

function applyControlPreferences(documentRef) {
  const preferences = readControlPreferences(documentRef);
  if (typeof preferences.colorMode === "string") {
    documentRef.querySelectorAll(VIEW_MODE_SELECTOR).forEach(item => item.classList.toggle("active", item.dataset.mode === preferences.colorMode));
  }
  if (typeof preferences.showOceanHeight === "boolean") {
    const input = documentRef.getElementById("show-ocean-height");
    if (input) input.checked = preferences.showOceanHeight;
  }
  if (typeof preferences.smoothCellBorders === "boolean") {
    const input = documentRef.getElementById("smooth-cell-borders");
    if (input) input.checked = preferences.smoothCellBorders;
  }
  if (typeof preferences.mapEdgeFade === "boolean") {
    const input = documentRef.getElementById("map-edge-fade");
    if (input) input.checked = preferences.mapEdgeFade;
  }
  if (typeof preferences.visualTheme === "string") {
    const input = documentRef.getElementById("visual-theme-preset");
    if (input) input.value = normalizeVisualThemeId(preferences.visualTheme);
  }
  if (typeof preferences.showHoverInfo === "boolean") {
    const control = documentRef.getElementById("show-hover-info");
    if (control) setBooleanControlState(control, preferences.showHoverInfo);
  }
  if (typeof preferences.maxCityLabels === "number") {
    setLabelLimitControlValue(documentRef, preferences.maxCityLabels);
  }
  applyUnitPreferences(documentRef, preferences.units);
  for (const [layer, visible] of Object.entries(preferences.layers || {})) {
    const control = documentRef.querySelector(`[data-layer="${cssEscape(layer)}"]`);
    if (!control) continue;
    if (control.tagName === "BUTTON") setLayerControlState(control, visible);
    else control.checked = Boolean(visible);
  }
  syncLayerGroupControls(documentRef, preferences.layers);
}

function setLabelLimitControlValue(documentRef, value) {
  const normalized = normalizeMaxCityLabels(value);
  const input = documentRef.getElementById("max-city-labels");
  const output = documentRef.getElementById("max-city-labels-value");
  if (input) input.value = String(normalized);
  if (output) output.textContent = "";
}

function bindUnitPreferenceControls(documentRef, handler) {
  const controls = ["number-abbreviation", "distance-unit", "area-unit", "map-scale-km-per-cm", "population-scale", "military-scale", "precipitation-scale"]
    .map(id => documentRef.getElementById(id))
    .filter(Boolean);
  const commit = () => {
    const units = readUnitPreferencesFromControls(documentRef);
    applyUnitPreferences(documentRef, units);
    updateControlPreferences(documentRef, {units});
    handler?.(units);
  };
  const commitDebounced = createDebouncedControlHandler(documentRef, commit);
  for (const control of controls) {
    control.addEventListener("change", control.type === "range" ? commitDebounced : commit);
  }
}

function readUnitPreferencesFromControls(documentRef) {
  const current = readControlPreferences(documentRef).units || {};
  return normalizeUnitPreferences({
    ...current,
    numberAbbreviation: documentRef.getElementById("number-abbreviation")?.value ?? current.numberAbbreviation,
    distanceUnit: documentRef.getElementById("distance-unit")?.value ?? current.distanceUnit,
    areaUnit: documentRef.getElementById("area-unit")?.value ?? current.areaUnit,
    mapScaleKmPerCm: documentRef.getElementById("map-scale-km-per-cm")?.value ?? current.mapScaleKmPerCm,
    populationScale: documentRef.getElementById("population-scale")?.value ?? current.populationScale,
    militaryScale: documentRef.getElementById("military-scale")?.value ?? current.militaryScale,
    precipitationScale: documentRef.getElementById("precipitation-scale")?.value ?? current.precipitationScale
  });
}

function applyUnitPreferences(documentRef, preferences = {}) {
  const units = normalizeUnitPreferences(preferences);
  setControlValue(documentRef, "distance-unit", units.distanceUnit);
  setControlValue(documentRef, "area-unit", units.areaUnit);
  setControlValue(documentRef, "number-abbreviation", units.numberAbbreviation);
  setControlValue(documentRef, "map-scale-km-per-cm", units.mapScaleKmPerCm);
  setControlValue(documentRef, "population-scale", units.populationScale);
  setControlValue(documentRef, "military-scale", units.militaryScale);
  setControlValue(documentRef, "precipitation-scale", units.precipitationScale);
  setOutputText(documentRef, "map-scale-km-per-cm-value", "km/cm");
  setOutputText(documentRef, "population-scale-value", "x");
  setOutputText(documentRef, "military-scale-value", "x");
  setOutputText(documentRef, "precipitation-scale-value", "x");
}

function setControlValue(documentRef, id, value) {
  const control = documentRef.getElementById(id);
  if (!control) return;
  control.value = String(value);
}

function setOutputText(documentRef, id, value) {
  const output = documentRef.getElementById(id);
  if (output) output.textContent = String(value);
}

function normalizeMaxCityLabels(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return DEFAULT_MAX_CITY_LABELS;
  return Math.max(8, Math.min(5000, Math.round(number)));
}

function setLayerControlState(control, visible) {
  setBooleanControlState(control, visible);
}

export function syncLayerGroupControls(documentRef, visibility = {}) {
  for (const control of documentRef.querySelectorAll("[data-layer-group]")) {
    const members = layerGroupMembers(control);
    setLayerGroupControlState(control, members.map(layer => typeof visibility[layer] === "boolean" ? visibility[layer] : DEFAULT_LAYER_VISIBILITY[layer] !== false));
  }
}

function layerGroupMembers(control) {
  return String(control?.dataset?.layerGroup || "").split(",").map(value => value.trim()).filter(Boolean);
}

function setLayerGroupControlState(control, states) {
  const enabled = states.filter(Boolean).length;
  const state = enabled === 0 ? "false" : enabled === states.length ? "true" : "mixed";
  control.classList.toggle("active", state === "true");
  control.classList.toggle("mixed", state === "mixed");
  control.setAttribute("aria-pressed", state);
}

function setBooleanControlState(control, visible) {
  const enabled = Boolean(visible);
  if (control.tagName === "BUTTON") {
    control.classList.toggle("active", enabled);
    control.setAttribute("aria-pressed", enabled ? "true" : "false");
    return;
  }
  control.checked = enabled;
}

function bindBooleanPreferenceButton(documentRef, id, preferenceKey, handler) {
  const control = documentRef.getElementById(id);
  if (!control) return;
  if (control.tagName === "BUTTON") {
    control.addEventListener("click", () => {
      const enabled = control.getAttribute("aria-pressed") !== "true";
      setBooleanControlState(control, enabled);
      updateControlPreferences(documentRef, {[preferenceKey]: enabled});
      handler?.(enabled);
    });
    return;
  }
  control.addEventListener("change", event => {
    updateControlPreferences(documentRef, {[preferenceKey]: event.target.checked});
    handler?.(event.target.checked);
  });
}

export function updateLayerPreference(documentRef, layer, visible) {
  if (!layer) return;
  const patch = layerVisibilityPreferencePatch(layer, visible);
  const globalPreferences = setGlobalConfigLayerVisible(layer, visible);
  if (globalPreferences) {
    writeControlPreferences(documentRef, globalPreferences);
    return;
  }
  const preferences = readControlPreferences(documentRef);
  updateControlPreferences(documentRef, {layers: {...(preferences.layers || {}), ...patch}});
}

function layerVisibilityPreferencePatch(layer, visible) {
  const value = Boolean(visible);
  return layer === "coastline" ? {coastline: value, lakeShore: value} : {[layer]: value};
}

export function updateControlPreferences(documentRef, patch) {
  const globalPreferences = patchGlobalConfigPreferences(patch);
  if (globalPreferences) {
    writeControlPreferences(documentRef, globalPreferences);
    return;
  }
  const current = readControlPreferences(documentRef);
  const preferences = normalizeControlPreferences({
    ...current,
    ...patch,
    units: patch.units ? {...(current.units || {}), ...patch.units} : current.units || {},
    layers: patch.layers ? {...(current.layers || {}), ...patch.layers} : current.layers || {}
  });
  writeControlPreferences(documentRef, preferences);
}

function writeControlPreferences(documentRef, preferences) {
  try {
    const storage = documentRef.defaultView?.localStorage;
    if (!storage) return;
    storage.setItem(CONTROL_PREFERENCES_KEY, JSON.stringify(normalizeControlPreferences(preferences)));
  } catch {
    // localStorage may be unavailable in restricted browser modes.
  }
}

function normalizeControlPreferences(preferences) {
  if (!preferences || typeof preferences !== "object") return {};
  const normalized = {...preferences};
  delete normalized.navigationInputMode;
  normalized.visualTheme = normalizeVisualThemeId(normalized.visualTheme);
  normalized.units = normalizeUnitPreferences(normalized.units);
  if (normalized.layers && typeof normalized.layers === "object") {
    normalized.layers = {...normalized.layers};
    if (Object.prototype.hasOwnProperty.call(normalized.layers, "coastline")) {
      normalized.layers.lakeShore = normalized.layers.coastline;
    }
  }
  return normalized;
}

function cssEscape(value) {
  if (globalThis.CSS?.escape) return CSS.escape(value);
  return String(value).replace(/["\\]/g, "\\$&");
}

export function updateRegenerationSection(documentRef, result = {}) {
  const status = documentRef.getElementById("regeneration-status");
  const constraint = documentRef.getElementById("regeneration-constraint");
  const defaultConstraint = constraint?.dataset.defaultConstraint || "选择目标领域后查看本次替换范围。";
  const debugEnabled = Boolean(documentRef.defaultView?.__webglGeneratorDebug?.enabled);
  const copy = regenerationPanelCopy(result, {debug: debugEnabled, defaultConstraint});
  if (status) status.textContent = copy.status;
  if (constraint) constraint.textContent = copy.constraint;
  const appStatus = documentRef.getElementById("app-status");
  if (appStatus && copy.appStatus !== null) appStatus.textContent = copy.appStatus;
}

export function setGenerationLoading(documentRef, visible, message = "山海初开") {
  const bubble = documentRef.getElementById("generation-loading");
  if (!bubble) return;
  const text = documentRef.getElementById("generation-loading-text");
  if (text) text.textContent = message;
  bubble.hidden = !visible;
  if (visible) updateStartupLoadingStatus(documentRef, message);
}

export function readOptionsFromPanel(documentRef, previousOptions) {
  return {
    ...previousOptions,
    mapName: documentRef.getElementById("map-name-input")?.value || previousOptions?.mapName,
    seed: documentRef.getElementById("seed-input").value,
    randomSeed: documentRef.getElementById("auto-random-seed").checked,
    heightmapTemplate: documentRef.getElementById("heightmap-template").value,
    climateLatitudeMode: documentRef.getElementById("climate-latitude-mode")?.value || previousOptions?.climateLatitudeMode,
    climateLatitudeCenter: documentRef.getElementById("climate-latitude-center-slider")?.value || documentRef.getElementById("climate-latitude-center")?.value || previousOptions?.climateLatitudeCenter,
    climateLatitudeSpan: documentRef.getElementById("climate-latitude-span")?.value || previousOptions?.climateLatitudeSpan,
    climateLatitudeRangePercent: documentRef.getElementById("climate-latitude-range-percent-slider")?.value || documentRef.getElementById("climate-latitude-range-percent")?.value || documentRef.getElementById("climate-map-size-percent-slider")?.value || documentRef.getElementById("climate-map-size-percent")?.value || previousOptions?.climateLatitudeRangePercent || previousOptions?.climateMapSizePercent,
    climateLongitudeRangePercent: documentRef.getElementById("climate-longitude-range-percent-slider")?.value || documentRef.getElementById("climate-longitude-range-percent")?.value || previousOptions?.climateLongitudeRangePercent || previousOptions?.climateMapSizePercent,
    climateMapSizePercent: documentRef.getElementById("climate-latitude-range-percent-slider")?.value || documentRef.getElementById("climate-latitude-range-percent")?.value || documentRef.getElementById("climate-map-size-percent-slider")?.value || documentRef.getElementById("climate-map-size-percent")?.value || previousOptions?.climateMapSizePercent,
    atmosphereDirection: documentRef.getElementById("atmosphere-direction")?.value || previousOptions?.atmosphereDirection,
    winds: parseWindProfileInput(documentRef.getElementById("atmosphere-winds")?.value, previousOptions?.winds),
    temperatureEquator: documentRef.getElementById("temperature-equator")?.value || previousOptions?.temperatureEquator,
    temperatureNorthPole: documentRef.getElementById("temperature-north-pole")?.value || previousOptions?.temperatureNorthPole,
    temperatureSouthPole: documentRef.getElementById("temperature-south-pole")?.value || previousOptions?.temperatureSouthPole,
    cultureInheritanceMode: previousOptions?.cultureInheritanceMode,
    religionInheritanceMode: previousOptions?.religionInheritanceMode,
    cellsTarget: documentRef.getElementById("cells-input").value,
    graphWidth: documentRef.getElementById("width-input").value,
    graphHeight: documentRef.getElementById("height-input").value
  };
}

function parseWindProfileInput(value, fallback) {
  const values = String(value || "")
    .split(",")
    .map(item => Number(item.trim()))
    .filter(Number.isFinite);
  return values.length ? values : fallback;
}

export function setSeedInput(documentRef, seed) {
  documentRef.getElementById("seed-input").value = seed;
}

export function updateRuntimePanel(documentRef, state) {
  const {map, renderer} = state;
  if (!map || !renderer) return;
  const development = state.panels?.development;
  const visible = !development || (development.enabled && !development.collapsed);
  // 常驻控件只读相机、画布尺寸和当前显示选项，无须汇总所有绘制和缓存统计。
  const stats = visible ? renderer.getStats() : renderer;
  const unitPreferences = readControlPreferences(documentRef).units;
  syncLabelLimitControlBounds(documentRef, map, stats);
  documentRef.getElementById("app-status").textContent = map.status.message;
  const mapBadge = documentRef.getElementById("map-badge");
  if (mapBadge) {
    mapBadge.textContent = `${formatDisplayDistance(map.metadata.graphWidth, unitPreferences)} x ${formatDisplayDistance(map.metadata.graphHeight, unitPreferences)}`;
    mapBadge.hidden = stats.layerVisibility?.mapBadge === false;
  }
  updateMapLegend(documentRef, map, stats, unitPreferences);
  updateMapScaleBar(documentRef, map, stats, unitPreferences);
  dispatchRegenerationTargets(documentRef, map);
  // 只在开发面板可见时创建诊断行，重新打开时按当前修订刷新。
  if (!visible) return;
  const revision = state.mapRevision?.getSnapshot?.() || {};
  const longTaskThresholdMs = state.healthMonitor?.thresholds?.longTaskMs;
  documentRef.getElementById("runtime-stats").replaceChildren(
    statRow(documentRef, "阶段", map.metadata.generatorStage),
    statRow(documentRef, "生成耗时", formatGenerationTiming(map.metadata.generationTiming)),
    statRow(documentRef, "WebGL 加载", formatGenerationTiming(stats.loadMap)),
    statRow(documentRef, "Seed", map.metadata.seed),
    statRow(documentRef, "地图版本", `${revision.mapIdentity || "none"} / r${revision.mapRevision ?? 0}`),
    statRow(documentRef, "LongTask 门", Number.isFinite(longTaskThresholdMs) ? `${longTaskThresholdMs}ms` : "unknown"),
    statRow(documentRef, "自动随机", map.options.randomSeed ? "是" : "否"),
    statRow(documentRef, "地形模板", map.heightmap.name),
    statRow(documentRef, "目标 cells", map.metadata.cellsTarget),
    statRow(documentRef, "实际 grid cells", map.metadata.gridCells),
    statRow(documentRef, "pack cells", map.metadata.packCells),
    statRow(documentRef, "地图比例", formatScaleLabel(unitPreferences)),
    statRow(documentRef, "地图尺寸", `${formatDisplayDistance(map.metadata.graphWidth, unitPreferences)} x ${formatDisplayDistance(map.metadata.graphHeight, unitPreferences)}`),
    statRow(documentRef, "grid 布局", `${formatDisplayNumber(map.grid.metadata.columns, unitPreferences)} x ${formatDisplayNumber(map.grid.metadata.rows, unitPreferences)}`),
    statRow(documentRef, "grid 邻接", `${map.grid.metadata.neighborMode} / avg ${map.grid.metadata.averageNeighborDegree}`),
    statRow(documentRef, "Voronoi 顶点", map.grid.metadata.vertexCount),
    statRow(documentRef, "cell 三角形", map.grid.metadata.triangles),
    statRow(documentRef, "grid 构建", `${map.grid.metadata.buildMs}ms`),
    statRow(documentRef, "feature 数", map.features.metadata.featureCount),
    statRow(documentRef, "海洋/陆地/湖泊", `${map.features.metadata.oceanFeatures} / ${map.features.metadata.landFeatures} / ${map.features.metadata.lakeFeatures}`),
    statRow(documentRef, "海岸线段", map.features.metadata.coastlineSegments),
    statRow(documentRef, "湖岸线段", map.features.metadata.lakeShoreSegments),
    statRow(documentRef, "温度范围", `${map.climate.metadata.temperatureMin}°C .. ${map.climate.metadata.temperatureMax}°C`),
    statRow(documentRef, "降水范围", `${formatDisplayPrecipitation(map.climate.metadata.precipitationMin, unitPreferences)} .. ${formatDisplayPrecipitation(map.climate.metadata.precipitationMax, unitPreferences)}`),
    statRow(documentRef, "气候纬度", formatClimateLatitude(map.climate)),
    statRow(documentRef, "大气方向", formatAtmosphereDirection(map.climate)),
    statRow(documentRef, "biome 数", Object.keys(map.climate.metadata.biomeCounts).length),
    statRow(documentRef, "河流", `${map.rivers.metadata.rivers} / ${map.rivers.metadata.segments}`),
    statRow(documentRef, "文化/宗教", `${map.society.metadata.cultures} / ${map.society.metadata.religions}`),
    statRow(documentRef, "文化继承", formatInheritanceStats(map.options.cultureInheritanceMode, map.society.metadata.cultureTree, unitPreferences)),
    statRow(documentRef, "宗教继承", formatInheritanceStats(map.options.religionInheritanceMode, map.society.metadata.religionTree, unitPreferences)),
    statRow(documentRef, "国家/省份/区域", `${map.politics.metadata.states} / ${map.politics.metadata.provinces} / ${map.politics.metadata.regions}`),
    statRow(documentRef, "外交", formatDiplomacyStats(map.diplomacy?.metadata, unitPreferences)),
    statRow(documentRef, "城市/首都/港口", `${map.settlements.metadata.cities} / ${map.settlements.metadata.capitals} / ${map.settlements.metadata.ports}`),
    statRow(documentRef, "道路", `${map.settlements.metadata.routes} / ${map.settlements.metadata.routeSegments}`),
    statRow(documentRef, "军事", `${map.military?.metadata?.statesWithMilitary || 0} / ${map.military?.metadata?.regiments || 0}`),
    statRow(documentRef, "人口点", `${map.settlements.metadata.ruralPopulationPoints} / ${map.settlements.metadata.populationCells}`),
    statRow(documentRef, "摘要校验", map.summary.checksum),
    statRow(documentRef, "随机预览", map.summary.randomPreview.join(", ")),
    statRow(documentRef, "视图", stats.colorMode),
    statRow(documentRef, "海底高度", stats.viewOptions?.showOceanHeight ? "显示" : "隐藏", {statKey: "show-ocean-height"}),
    statRow(documentRef, "疆界柔化", stats.cellSurfaceMode === "visual-cells" ? "开启" : "关闭", {statKey: "cell-surface-mode"}),
    statRow(documentRef, "整图外框柔化", stats.viewOptions?.mapEdgeFade === true ? "开启" : "关闭", {statKey: "map-edge-fade"}),
    statRow(documentRef, "边界线来源", formatBoundaryLineMode(stats.boundaryLineMode), {statKey: "boundary-line-mode"}),
    statRow(documentRef, "边界资源", stats.boundaryPresentation?.canonical
      ? `${stats.boundaryPresentation.state} / canonical`
      : `${stats.boundaryPresentation?.state || "unknown"} / mismatch`, {statKey: "boundary-resource"}),
    statRow(documentRef, "边界刷新", formatBoundaryRefreshTimings(renderer.lastBoundaryRefreshTimings), {statKey: "boundary-refresh-timings"}),
    statRow(documentRef, "图层", formatLayerVisibility(stats.layerVisibility)),
    statRow(documentRef, "GPU 顶点", stats.vertexCount),
    statRow(documentRef, "道路三角形", stats.routeTriangleCount),
    statRow(documentRef, "道路 mesh", `${stats.routeWidthMode}, ${stats.routeBuildMs}ms`),
    statRow(documentRef, "道路样式", stats.routeStyleMode),
    statRow(documentRef, "河流三角形", stats.riverTriangleCount),
    statRow(documentRef, "河流 mesh", `${stats.riverWidthMode}, ${stats.riverBuildMs}ms`),
    statRow(documentRef, "河流宽度", `${stats.riverWidthStats.minWidthPx} - ${stats.riverWidthStats.maxWidthPx}px / ${stats.riverWidthStats.rivers} 条`),
    statRow(documentRef, "河流流量", `${formatDisplayRiverFlow(stats.riverWidthStats.minFlux, unitPreferences)} - ${formatDisplayRiverFlow(stats.riverWidthStats.maxFlux, unitPreferences)}`),
    statRow(documentRef, "选中高亮", `${stats.selectionHighlightMode}, ${stats.selectionTriangleCount} tris, ${stats.selectionBuildMs}ms`),
    statRow(documentRef, "定位状态", stats.locateStatus),
    statRow(documentRef, "编辑历史", formatEditHistory(state.editHistory?.getStats())),
    statRow(documentRef, "历史动作耗时", formatHistoryPerformance(state.lastHistoryPerformance)),
    statRow(documentRef, "编辑刷新", formatEditRefresh(state.lastEditRefresh)),
    statRow(documentRef, "派生过期", formatDerivedStale(map)),
    statRow(documentRef, "对象索引", stats.objectPickingIndex ? `${stats.objectPickingIndex.buckets} buckets / ${stats.objectPickingIndex.markers} markers / ${stats.objectPickingIndex.routeSegments} routes / ${stats.objectPickingIndex.riverSegments} rivers` : "none"),
    statRow(documentRef, "轮廓三角形", stats.lineTriangleCount ?? Math.round((stats.lineVertexCount || 0) / 3)),
    statRow(documentRef, "点顶点", stats.pointVertexCount),
    statRow(documentRef, "城市图标", `${stats.visibleCityIconCount} / ${stats.cityIconCount}，阈值 x${stats.cityIconScaleThreshold}`),
    statRow(documentRef, "marker", stats.markerCount),
    statRow(documentRef, "marker 图标", `${stats.visibleMarkerIconCount} / ${stats.markerIconCount}，阈值 x${stats.markerIconScaleThreshold}`),
    statRow(documentRef, "marker 资源", formatMarkerResources(map, unitPreferences)),
    statRow(documentRef, "标签", `城市 ${stats.visibleCityLabelCount} / ${stats.cityLabelCount} / 上限 ${formatCityLabelLimit(map, stats)}；国家 ${stats.visibleStateLabelCount} / ${stats.stateLabelCount}`),
    statRow(documentRef, "相机", `x ${stats.camera.scale.toFixed(2)}, ${stats.camera.offsetX.toFixed(2)}, ${stats.camera.offsetY.toFixed(2)}`),
    statRow(documentRef, "绘制耗时", `${stats.draw.drawMs}ms`),
    statRow(documentRef, "WebGL error", stats.draw.glError),
    statRow(documentRef, "source 依赖", map.status.sourceDependency ? "是" : "否"),
    statRow(documentRef, "快照依赖", map.status.snapshotDependency ? "是" : "否"),
    statRow(documentRef, "生成日志", map.generationLog.join("\n"), {className: "development-generation-log"})
  );
}

export function updateRuntimeDisplayPreferenceStats(documentRef, state, key) {
  const display = state.renderer?.getDisplayState?.();
  if (!display) return;
  if (key === "smoothCellBorders") {
    setRuntimeStatValue(documentRef, "cell-surface-mode", display.cellSurfaceMode === "visual-cells" ? "平滑" : "硬边界");
    setRuntimeStatValue(documentRef, "boundary-line-mode", formatBoundaryLineMode(display.boundaryLineMode));
    setRuntimeStatValue(documentRef, "boundary-resource", display.boundaryPresentation?.canonical
      ? `${display.boundaryPresentation.state} / canonical`
      : `${display.boundaryPresentation?.state || "unknown"} / mismatch`);
    setRuntimeStatValue(documentRef, "boundary-refresh-timings", formatBoundaryRefreshTimings(state.renderer?.lastBoundaryRefreshTimings));
  }
  if (key === "mapEdgeFade") {
    setRuntimeStatValue(documentRef, "map-edge-fade", display.viewOptions?.mapEdgeFade === true ? "开启" : "关闭");
    setRuntimeStatValue(documentRef, "boundary-line-mode", formatBoundaryLineMode(display.boundaryLineMode));
    setRuntimeStatValue(documentRef, "boundary-refresh-timings", formatBoundaryRefreshTimings(state.renderer?.lastBoundaryRefreshTimings));
  }
}

function dispatchRegenerationTargets(documentRef, map) {
  const states = (map?.politics?.states || [])
    .filter(state => state && !state.removed && Number(state.i ?? state.id) > 0)
    .map(state => ({
      value: String(state.i ?? state.id),
      label: state.fullName || state.name || `国家 #${state.i ?? state.id}`
    }));
  const stateNames = new Map(states.map(state => [Number(state.value), state.label]));
  const provinces = (map?.politics?.provinces || [])
    .filter(province => province && !province.removed && Number(province.i ?? province.id) > 0)
    .map(province => ({
      value: String(province.i ?? province.id),
      stateId: Number(province.state) || 0,
      label: `${province.fullName || province.name || `省份 #${province.i ?? province.id}`}（${stateNames.get(Number(province.state)) || `国家 #${province.state}`}）`
    }));
  const CustomEventConstructor = documentRef.defaultView?.CustomEvent || CustomEvent;
  documentRef.dispatchEvent(new CustomEventConstructor("webgl-generator-regeneration-targets", {
    detail: {states, provinces}
  }));
}

function syncLabelLimitControlBounds(documentRef, map, stats) {
  const input = documentRef.getElementById("max-city-labels");
  const output = documentRef.getElementById("max-city-labels-value");
  if (!input) return;
  const cityTotal = map.settlements?.metadata?.cities ?? ((map.settlements?.cities || []).filter(Boolean).length || 48);
  const max = Math.max(8, Math.min(5000, cityTotal));
  input.max = String(max);
  const current = normalizeMaxCityLabels(stats.labelOptions?.maxCityLabels ?? input.value);
  const displayValue = Math.min(current, max);
  input.value = String(displayValue);
  if (output) output.textContent = "";
}

function formatCityLabelLimit(map, stats) {
  const cityTotal = map.settlements?.metadata?.cities ?? (map.settlements?.cities || []).filter(Boolean).length;
  const configured = normalizeMaxCityLabels(stats.labelOptions?.maxCityLabels ?? DEFAULT_MAX_CITY_LABELS);
  return String(cityTotal ? Math.min(configured, cityTotal) : configured);
}

function updateMapLegend(documentRef, map, stats, unitPreferences) {
  const legend = documentRef.getElementById("map-legend");
  if (!legend) return;
  const colorMode = stats.colorMode;
  const ancient = isAncientTheme(stats.viewOptions?.visualTheme);

  if (colorMode === "temperature" || colorMode === "precipitation") {
    const temperature = colorMode === "temperature";
    const min = Number(map.climate.metadata[colorMode + "Min"]);
    const max = Number(map.climate.metadata[colorMode + "Max"]);
    const format = temperature ? value => `${value}°C` : value => formatDisplayPrecipitation(value, unitPreferences);
    const ticks = min === max ? [format(min)] : [min, (min + max) / 2, max].map(format);
    legend.hidden = false;
    const previous = legend.querySelector(".legend-bar");
    const key = JSON.stringify([colorMode, ancient, min, max, ticks]);
    if (previous?.dataset.scale === key) return;
    const bar = legendBar(documentRef, colorMode, ancient, min, max);
    bar.dataset.scale = key;
    legend.replaceChildren(
      legendTitle(documentRef, temperature ? "温度" : "降水"),
      bar,
      legendTicks(documentRef, ticks)
    );
    return;
  }

  if (colorMode === "terrain") {
    const list = documentRef.createElement("div");
    list.className = "legend-list biomes";
    for (const terrain of TERRAIN_CLASSES.slice(1)) {
      const color = ancient ? ancientDisplayColor(terrain.color) : terrain.color;
      list.append(legendSwatch(documentRef, biomeColorCss(color), terrain.label));
    }
    legend.hidden = false;
    legend.replaceChildren(legendTitle(documentRef, "地形"), list);
    return;
  }
  if (colorMode === "biomes") {
    legend.hidden = false;
    legend.replaceChildren(
      legendTitle(documentRef, "生物群系"),
      biomeLegendList(documentRef, map, ancient)
    );
    return;
  }

  if (colorMode === "diplomacy") {
    const subjectId = Number(stats.viewOptions?.diplomacySubjectId) || firstDiplomacyStateId(map);
    const subject = map.politics.states?.[subjectId];
    legend.hidden = false;
    legend.replaceChildren(
      legendTitle(documentRef, `外交：${subject?.fullName || subject?.name || "未选主体"}`),
      diplomacyLegendList(documentRef, ancient)
    );
    return;
  }

  if (colorMode === "governments") {
    legend.hidden = false;
    legend.replaceChildren(
      legendTitle(documentRef, "政体"),
      governmentLegendList(documentRef, map, ancient)
    );
    return;
  }

  legend.hidden = true;
  legend.replaceChildren();
}

export function updateMapScaleBar(documentRef, map, stats, unitPreferences) {
  const scaleBar = documentRef.getElementById("map-scale-bar");
  const line = scaleBar?.querySelector(".map-scale-line");
  const label = scaleBar?.querySelector(".map-scale-label");
  const canvas = documentRef.getElementById("map-canvas");
  if (!scaleBar || !line || !label || !canvas || !map || stats.layerVisibility?.scaleBar === false) {
    if (scaleBar) scaleBar.hidden = true;
    return;
  }

  // 比例尺和渲染器共用画布的 CSS 尺寸，避免标签刚归位时同步刷新布局。
  const cssWidth = stats.canvasSize?.cssWidth || canvas.getBoundingClientRect().width;
  const cameraScale = Math.max(0.001, Number(stats.camera?.scale) || 1);
  const worldPerPixel = map.metadata.graphWidth / Math.max(1, cssWidth * cameraScale);
  const minPixels = 82;
  const maxPixels = Math.max(minPixels, Math.min(220, cssWidth * 0.2));
  const distance = niceScaleDistance(worldPerPixel * minPixels, worldPerPixel * maxPixels, unitPreferences);
  const widthPx = distance / worldPerPixel;

  line.style.width = `${Math.round(widthPx)}px`;
  label.textContent = formatDisplayDistance(distance, unitPreferences);
  scaleBar.hidden = false;
}

function niceScaleDistance(minMapUnits, maxMapUnits, unitPreferences) {
  const minKm = mapUnitsToKm(minMapUnits, unitPreferences);
  const maxKm = mapUnitsToKm(maxMapUnits, unitPreferences);
  const distanceKm = niceDistanceBetween(minKm, maxKm);
  const scale = normalizeUnitPreferences(unitPreferences).mapScaleKmPerCm;
  return distanceKm * (96 / 2.54) / Math.max(0.0001, scale);
}

function niceDistanceBetween(min, max) {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= 0) return 1;
  const lower = Math.max(0.000001, Math.min(min, max));
  const upper = Math.max(lower, max);
  const minExponent = Math.floor(Math.log10(lower)) - 1;
  const maxExponent = Math.ceil(Math.log10(upper)) + 1;
  let fallback = upper;
  for (let exponent = minExponent; exponent <= maxExponent; exponent++) {
    const base = 10 ** exponent;
    for (const factor of [1, 2, 5]) {
      const candidate = factor * base;
      if (candidate >= lower && candidate <= upper) return candidate;
      if (candidate > upper) fallback = Math.min(fallback, candidate);
    }
  }
  return fallback;
}

function legendTitle(documentRef, text) {
  const title = documentRef.createElement("div");
  title.className = "legend-title";
  title.textContent = text;
  return title;
}

function legendBar(documentRef, type, ancient, min, max) {
  // 复用地块的实际色映射。图例与 PNG 共用这一行像素，避免首次 CSS 渐变阻塞下一帧。
  const colorFor = type === "temperature" ? colorForTemperature : colorForPrecipitation;
  const bar = documentRef.createElement("canvas");
  bar.className = `legend-bar ${type}`;
  bar.setAttribute("aria-hidden", "true");
  bar.width = 257;
  bar.height = 1;
  const context = bar.getContext("2d", {willReadFrequently: true});
  const row = context.createImageData(bar.width, 1);
  for (let x = 0; x < bar.width; x++) {
    const color = colorFor(min + (max - min) * x / (bar.width - 1));
    const rgb = ancient ? ancientDisplayColor(color) : color;
    for (let ch = 0; ch < 3; ch++) row.data[4 * x + ch] = Math.round(rgb[ch] * 255);
    row.data[4 * x + 3] = 255;
  }
  context.putImageData(row, 0, 0);
  return bar;
}

function legendTicks(documentRef, values) {
  const ticks = documentRef.createElement("div");
  ticks.className = "legend-ticks";
  for (const value of values) {
    const item = documentRef.createElement("span");
    item.textContent = value;
    ticks.append(item);
  }
  return ticks;
}

function diplomacyLegendList(documentRef, ancient = false) {
  const list = documentRef.createElement("div");
  list.className = "legend-list diplomacy";
  list.append(legendSwatch(documentRef, "#ffbf42", "主体", ancient));
  for (const key of ["Ally", "Friendly", "Neutral", "Suspicion", "Rival", "Enemy", "Vassal", "Suzerain", "Unknown"]) {
    const relation = DIPLOMACY_RELATIONS[key];
    list.append(legendSwatch(documentRef, relation.color, relation.label, ancient));
  }
  return list;
}

function governmentLegendList(documentRef, map, ancient = false) {
  const list = documentRef.createElement("div");
  list.className = "legend-list governments";
  const rows = governmentFamilyCounts(map);
  if (!rows.length) {
    list.append(legendSwatch(documentRef, GOVERNMENT_FAMILY_LEGEND.unknown.color, "未归类", ancient));
    return list;
  }
  for (const row of rows) {
    list.append(legendSwatch(documentRef, row.color, `${row.label} ${row.count}`, ancient));
  }
  return list;
}

function biomeLegendList(documentRef, map, ancient = false) {
  const list = documentRef.createElement("div");
  list.className = "legend-list biomes";
  for (const biome of listBiomeDescriptors(map?.climate?.biomes)) {
    list.append(legendSwatch(documentRef, biomeColorCss(ancient ? ancientDisplayColor(biome.color) : biome.color), biome.name));
  }
  return list;
}

function biomeColorCss(color) {
  if (!Array.isArray(color)) return "#808080";
  const [red, green, blue, alpha = 1] = color;
  return `rgba(${Math.round(Number(red || 0) * 255)}, ${Math.round(Number(green || 0) * 255)}, ${Math.round(Number(blue || 0) * 255)}, ${Number(alpha) || 0})`;
}

function governmentFamilyCounts(map) {
  const counts = new Map();
  for (const state of map?.politics?.states || map?.pack?.states || []) {
    if (!state?.i || state.removed) continue;
    const family = state.governmentFamily || state.government?.family || "unknown";
    counts.set(family, (counts.get(family) || 0) + 1);
  }
  return Array.from(counts, ([family, count]) => {
    const entry = GOVERNMENT_FAMILY_LEGEND[family] || GOVERNMENT_FAMILY_LEGEND.unknown;
    return {family, count, label: entry.label, color: entry.color};
  }).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "zh-CN"));
}

function legendSwatch(documentRef, color, label, ancient = false) {
  const item = documentRef.createElement("span");
  item.className = "legend-swatch-item";
  const swatch = documentRef.createElement("i");
  swatch.style.background = ancient ? ancientDisplayHex(color) : color;
  item.append(swatch, documentRef.createTextNode(label));
  return item;
}

function firstDiplomacyStateId(map) {
  return (map?.politics?.states || []).find(state => state?.i && !state.removed)?.i || 0;
}

export function updatePickPanel(documentRef, state) {
  const pick = state.pick;
  const unitPreferences = readControlPreferences(documentRef).units;
  const selectionRows = state.selection?.object
    ? [
        statRow(documentRef, "选中对象", formatObjectTitle(state.selection.object)),
        statRow(documentRef, "选中详情", formatObjectDetails(state.selection.object, unitPreferences)),
        statRow(documentRef, "编辑对象", state.editingObject ? formatObjectTitle(state.editingObject) : "none")
      ]
    : [statRow(documentRef, "选中对象", "none"), statRow(documentRef, "编辑对象", state.editingObject ? formatObjectTitle(state.editingObject) : "none")];
  documentRef.getElementById("pick-stats").replaceChildren(...selectionRows);
  updateHoverOverlay(documentRef, pick, state);
}

function updateHoverOverlay(documentRef, pick, state) {
  const overlay = documentRef.getElementById("hover-overlay");
  if (!overlay) return;
  const structure = ensureHoverOverlayStructure(documentRef, overlay);
  const preferences = readControlPreferences(documentRef);
  const heightBrush = state?.panels?.height?.getBrush?.();
  const forcedHeightCell = heightBrush?.active && Number.isInteger(pick?.gridCell) && pick.gridCell >= 0 ? pick.gridCell : null;
  const visible = pick && (pick.invalidMapArea || pick.gridCell !== null) && (preferences.showHoverInfo !== false || forcedHeightCell !== null);
  overlay.hidden = !visible;
  if (!visible) return;

  const debugEnabled = Boolean(documentRef.defaultView?.__webglGeneratorDebug?.enabled);
  const rendererStats = state?.renderer?.getStats?.() || {};
  const colorMode = rendererStats.colorMode || preferences.colorMode || "height";
  structure.title.textContent = preferences.showHoverInfo === false && forcedHeightCell !== null ? `高度画笔 · ${heightBrush.action === "lower" ? "降低" : "抬升"}` : formatHoverTitle(pick, preferences.units, debugEnabled, colorMode);
  let entries = preferences.showHoverInfo === false
    ? []
    : buildHoverRowEntries(pick, preferences.units, {
      debugEnabled,
      colorMode,
      map: state?.map,
      viewOptions: rendererStats.viewOptions,
      gridCellsVisible: rendererStats.layerVisibility?.gridCells === true
    });
  if (forcedHeightCell !== null) {
    const currentHeight = state?.map?.grid?.cells?.h?.[forcedHeightCell] ?? pick.packHeight ?? pick.height;
    entries = [{label: "画笔落点", value: formatDisplayHeight(currentHeight, preferences.units)}, ...entries.filter(entry => entry.label !== "高度")];
  }
  structure.rows.replaceChildren(...entries.map(entry => hoverRow(documentRef, entry.label, entry.value)));
}

function ensureHoverOverlayStructure(documentRef, overlay) {
  const existingTitle = overlay.querySelector?.(".hover-overlay-title");
  const existingRows = overlay.querySelector?.(".hover-overlay-list");
  const existingHelp = overlay.querySelector?.(".hover-shortcut-help");
  if (existingTitle && existingRows && existingHelp) return {title: existingTitle, rows: existingRows};

  overlay.dataset.canvasTextId = "hover-details";
  const title = documentRef.createElement("div");
  title.className = "hover-overlay-title";
  const rows = documentRef.createElement("dl");
  rows.className = "hover-overlay-list";

  const help = documentRef.createElement("div");
  help.className = "hover-shortcut-help";
  const trigger = documentRef.createElement("button");
  trigger.type = "button";
  trigger.className = "hover-shortcut-trigger";
  trigger.textContent = "i";
  trigger.setAttribute("aria-label", "查看全部快捷键");
  const popover = documentRef.createElement("div");
  const popoverId = "hover-shortcut-popover";
  popover.id = popoverId;
  popover.className = "hover-shortcut-popover";
  popover.setAttribute("role", "tooltip");
  trigger.setAttribute("aria-describedby", popoverId);

  const model = buildShortcutDisplayModel({navigatorRef: documentRef.defaultView?.navigator});
  const heading = documentRef.createElement("strong");
  heading.className = "hover-shortcut-heading";
  heading.textContent = "快捷键";
  popover.append(heading);
  for (const group of model.groups) {
    const section = documentRef.createElement("section");
    section.className = "hover-shortcut-group";
    const groupTitle = documentRef.createElement("h3");
    groupTitle.textContent = group.label;
    const list = documentRef.createElement("dl");
    for (const item of group.items) {
      const row = documentRef.createElement("div");
      row.className = "hover-shortcut-item";
      const term = documentRef.createElement("dt");
      term.textContent = item.context ? `${item.context} · ${item.label}` : item.label;
      const description = documentRef.createElement("dd");
      for (const bindingLabel of item.bindingLabels) {
        const key = documentRef.createElement("kbd");
        key.textContent = bindingLabel;
        description.append(key);
      }
      row.append(term, description);
      list.append(row);
    }
    section.append(groupTitle, list);
    popover.append(section);
  }
  help.append(trigger, popover);
  overlay.append(title, rows, help);
  return {title, rows};
}

function formatHoverTitle(pick, unitPreferences = {}, debugEnabled = false, colorMode = "") {
  if (pick.invalidMapArea) return "未开发区域";
  if (colorMode) return hoverViewTitle(colorMode);
  if (pick.label) return `标签 ${pick.label.text}`;
  if (pick.city && pick.city !== "none") return `城市 ${pick.city}`;
  if (pick.marker) return `标记 ${debugEnabled ? formatMarkerObjectSummary(pick.marker, unitPreferences) : formatMarkerTitle(pick.marker)}`;
  if (pick.river) return debugEnabled ? `河流 #${pick.river.id}` : "河流";
  if (isNamedHoverRoute(pick.route)) return `路线 ${pick.route.from} -> ${pick.route.to}`;
  if (pick.object && pick.object.kind !== OBJECT_KIND.ROUTE) return debugEnabled ? formatObjectTitle(pick.object) : formatHoverObjectTitle(pick.object);
  if (pick.politicalObject) return debugEnabled ? formatObjectTitle(pick.politicalObject) : formatHoverObjectTitle(pick.politicalObject);
  return pick.featureLand ? "陆地" : "水域";
}

function hoverRow(documentRef, label, value) {
  const row = documentRef.createElement("div");
  const term = documentRef.createElement("dt");
  const desc = documentRef.createElement("dd");
  term.textContent = label;
  desc.textContent = String(value);
  row.append(term, desc);
  return row;
}

function formatObjectTitle(object) {
  return OBJECT_TITLE_FORMATTERS[object?.kind]?.(object) || "unknown";
}

function formatObjectDetails(object, unitPreferences) {
  return OBJECT_DETAIL_FORMATTERS[object?.kind]?.(object, unitPreferences) || "unknown";
}

function formatMarkerTitle(marker = {}) {
  const icon = marker.icon ? `${marker.icon} ` : "";
  return `${icon}${marker.name || marker.label || marker.type || "unknown"}`;
}

function formatMarkerObjectSummary(marker = {}, unitPreferences = {}) {
  const label = marker.label || marker.type || "标记";
  const category = marker.categoryLabel || marker.category || "未知";
  const resource = marker.resourceLabel ? ` / ${marker.resourceLabel}` : "";
  const economic = Number(marker.economicValue || 0) > 0 ? ` / 潜力 ${formatDisplayNumber(marker.economicValue, unitPreferences)}` : "";
  return `${label} / ${category}${resource}${economic} / cell ${marker.cell}`;
}

function formatSignedDisplayNumber(value, unitPreferences = {}) {
  const numeric = Number(value || 0);
  return `${numeric > 0 ? "+" : ""}${formatDisplayNumber(numeric, unitPreferences)}`;
}

function formatMarkerResources(map, unitPreferences = {}) {
  const metadata = map.markers?.metadata || {};
  const resourceMarkers = Number(metadata.resourceMarkers || 0);
  const resourcePotential = Number(metadata.resourcePotential || 0);
  const economicPotential = Number(metadata.economicPotential || 0);
  return `${formatDisplayNumber(resourceMarkers, unitPreferences)} 处 / 资源潜力 ${formatDisplayNumber(resourcePotential, unitPreferences)} / 经济潜力 ${formatDisplayNumber(economicPotential, unitPreferences)}`;
}

function formatEditHistory(stats) {
  return formatHistoryStats(stats);
}

function formatEditRefresh(refresh) {
  if (!refresh) return "none";
  const pending = refresh.pendingDerived && refresh.pendingDerived !== "none" ? ` / 待派生 ${refresh.pendingDerived}` : "";
  return `${refresh.render} / ${refresh.selection} / ${refresh.derived} / ${refresh.affected}${pending}`;
}

function formatHistoryPerformance(profile) {
  if (!profile?.timings) return "none";
  const timings = profile.timings;
  return `${profile.action || "history"} / mutation ${timings.mutationMs || 0}ms / refresh ${timings.refreshMs || 0}ms / total ${timings.totalMs || 0}ms`;
}

function formatDerivedStale(map) {
  const systems = map.metadata?.derivedStale?.systems || [];
  return systems.length ? systems.map(system => DERIVED_STALE_LABELS[system] || system).join("、") : "none";
}

function formatGenerationTiming(timing) {
  if (!timing) return "none";
  const slowest = timing.slowest ? ` / 最慢 ${timing.slowest.label} ${timing.slowest.ms}ms` : "";
  return `${timing.totalMs}ms${slowest}`;
}

function formatClimateLatitude(climate = {}) {
  const coordinates = climate.mapCoordinates || {};
  const metadata = climate.metadata || {};
  const label = metadata.latitudeLabel || coordinates.latitudeLabel || "自动纬度";
  if (!Number.isFinite(coordinates.latS) || !Number.isFinite(coordinates.latN)) return label;
  const latitudeRange = metadata.latitudeRangePercent ?? coordinates.latitudeRangePercent ?? metadata.mapSizePercent ?? coordinates.mapSizePercent;
  const longitudeRange = metadata.longitudeRangePercent ?? coordinates.longitudeRangePercent ?? latitudeRange;
  const size = Number.isFinite(latitudeRange) || Number.isFinite(longitudeRange)
    ? ` / 纬 ${latitudeRange ?? "?"}% / 经 ${longitudeRange ?? "?"}%`
    : "";
  return `${label}${size} / ${formatLatitude(coordinates.latS)} .. ${formatLatitude(coordinates.latN)}`;
}

function formatAtmosphereDirection(climate = {}) {
  const metadata = climate.metadata || {};
  const label = metadata.atmosphereLabel || climate.mapCoordinates?.atmosphereLabel || "自动风带";
  const angle = Number.isFinite(metadata.windAngle) ? ` / ${metadata.windAngle}°` : "";
  const profile = Array.isArray(metadata.windProfile) && metadata.windProfile.length
    ? ` / ${metadata.windProfile.map(windDirectionLabelFromAngle).join("、")}`
    : "";
  return `${label}${angle}${profile}`;
}

function formatInheritanceStats(mode, tree = {}, unitPreferences = {}) {
  const labels = {
    flat: "平铺",
    regional: "区域浅树",
    branching: "分支树"
  };
  return `${labels[mode] || mode || "分支树"} / 根 ${formatDisplayNumber(tree.roots || 0, unitPreferences)} / 派生 ${formatDisplayNumber(tree.derived || 0, unitPreferences)} / 深 ${formatDisplayNumber(tree.maxDepth || 0, unitPreferences)}`;
}

function formatDiplomacyStats(metadata = {}, unitPreferences = {}) {
  return `关系 ${formatDisplayNumber(metadata.pairs || 0, unitPreferences)} / 盟友 ${formatDisplayNumber(metadata.allies || 0, unitPreferences)} / 宿敌 ${formatDisplayNumber(metadata.rivals || 0, unitPreferences)} / 战争 ${formatDisplayNumber(metadata.enemies || 0, unitPreferences)} / 附庸 ${formatDisplayNumber(metadata.vassals || 0, unitPreferences)}`;
}

function formatLatitude(value) {
  if (value > 0) return `北纬 ${Math.abs(value)}°`;
  if (value < 0) return `南纬 ${Math.abs(value)}°`;
  return "赤道 0°";
}

function formatLayerVisibility(visibility = {}) {
  const labels = {
    routes: "道路",
    rivers: "河流",
    cities: "城市",
    resources: "资源点",
    markers: "标记",
    scaleBar: "比例尺",
    mapBadge: "地图总尺寸",
    labels: "标签",
    stateLabels: "国家名",
    stateBorders: "国界",
    provinceBorders: "省界",
    gridCells: "网格单元",
    coastline: "水陆线"
  };
  return Object.entries(labels)
    .filter(([key]) => visibility[key] !== false)
    .map(([, label]) => label)
    .join(", ") || "none";
}

function formatBoundaryLineMode(mode) {
  if (mode === "original-coastline + round-join-political") return "原版海岸 / 圆角政区";
  if (mode === "visual-cell-curves") return "平滑共享边";
  if (mode === "hard-cell-edges") return "硬共享边";
  if (mode === "legacy-visual-paths") return "兼容路径";
  return mode || "未知";
}

function formatBoundaryRefreshTimings(timings) {
  if (!timings || typeof timings !== "object") return "none";
  return ["surface", "line", "draw"]
    .filter(key => Number.isFinite(timings[key]))
    .map(key => `${key} ${timings[key]}ms`)
    .join(" / ") || "none";
}

function statRow(documentRef, label, value, options = {}) {
  const row = documentRef.createElement("div");
  if (options.className) row.className = options.className;
  if (options.statKey) row.dataset.statKey = options.statKey;
  const term = documentRef.createElement("dt");
  const desc = documentRef.createElement("dd");
  term.textContent = label;
  desc.textContent = formatStatValue(documentRef, value);
  row.append(term, desc);
  return row;
}

function setRuntimeStatValue(documentRef, key, value) {
  const description = documentRef.querySelector(`#runtime-stats [data-stat-key="${key}"] dd`);
  if (description) description.textContent = formatStatValue(documentRef, value);
}

function formatStatValue(documentRef, value) {
  if (typeof value !== "number") return String(value);
  return formatDisplayNumber(value, readControlPreferences(documentRef).units);
}
