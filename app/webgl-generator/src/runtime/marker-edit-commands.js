import {createMarkerAtPackCell, createMarkerResult, regenerateResourceMarkers, refreshMarkerResourceEconomy} from "../generator/markers.js";
import {buildEconomy, refreshPoliticalEconomicPower} from "../generator/economy.js";
import {cloneObjectNote, deleteObjectNote, objectNoteId, readObjectNote, restoreObjectNote} from "./object-notes.js";
import {OBJECT_KIND} from "./object-kinds.js";
import {captureLocalFields, localFieldPaths, restoreLocalFields} from "./local-edit-fields.js";
import {refreshResourcePopulation} from "./suitability-edit-commands.js";
import {newObjectAffected, objectAffected, systemAffected} from "./edit-command-effects.js";
import {
  allRegenerationObjectsLocked,
  assignReservedNumericIds,
  assertLockedRegenerationSnapshots,
  captureLockedRegenerationObjects
} from "./regeneration-lock-protection.js";

const MARKER_VISUAL_EFFECTS = Object.freeze({
  render: "draw",
  selection: "refresh",
  runtimeStats: true,
  pickPanel: true,
  derived: Object.freeze(["point-layers", "labels", "object-panels"])
});

const MARKER_COLLECTION_EFFECTS = Object.freeze({
  render: "draw",
  selection: "refresh",
  runtimeStats: true,
  pickPanel: true,
  pointsOnlyPicking: true,
  derived: Object.freeze(["point-layers", "labels", "marker-icons", "object-panels", "object-index"])
});

const MARKER_NOTE_EFFECTS = Object.freeze({
  render: "none",
  selection: "refresh",
  runtimeStats: true,
  pickPanel: true,
  derived: Object.freeze(["object-panels"])
});

export function createSetMarkerVisualCommand(markerId, patch = {}) {
  const normalizedMarkerId = Number(markerId);
  const nextPatch = normalizeVisualPatch(patch);
  let previous = null;

  return {
    label: `调整标记图标 #${normalizedMarkerId}`,
    domain: OBJECT_KIND.MARKER,
    effects: {
      ...MARKER_VISUAL_EFFECTS,
      affected: objectAffected(OBJECT_KIND.MARKER, normalizedMarkerId)
    },
    apply(context) {
      const marker = readMarker(context.map, normalizedMarkerId);
      previous ??= cloneVisual(marker.visual || marker.data?.visual || {});
      const next = {
        ...defaultMarkerVisual(marker),
        ...cloneVisual(marker.visual || marker.data?.visual || {}),
        ...nextPatch,
        manual: true
      };
      writeMarkerVisual(marker, next);
    },
    revert(context) {
      const marker = readMarker(context.map, normalizedMarkerId);
      writeMarkerVisual(marker, previous || defaultMarkerVisual(marker));
    },
    isNoop(context) {
      const marker = findMarker(context.map, normalizedMarkerId);
      if (!marker || !Object.keys(nextPatch).length) return true;
      const current = marker.visual || marker.data?.visual || {};
      return Object.entries(nextPatch).every(([key, value]) => current[key] === value);
    }
  };
}

export function createSetMarkerNoteCommand(markerId, body, {name = ""} = {}) {
  const normalizedMarkerId = Number(markerId);
  const target = {kind: OBJECT_KIND.MARKER, id: normalizedMarkerId};
  const normalizedBody = normalizeNoteBody(body);
  let previous = null;
  let next = null;

  return {
    label: normalizedBody ? `编辑标记备注 #${normalizedMarkerId}` : `清空标记备注 #${normalizedMarkerId}`,
    domain: OBJECT_KIND.MARKER,
    effects: {
      ...MARKER_NOTE_EFFECTS,
      affected: objectAffected(OBJECT_KIND.MARKER, normalizedMarkerId)
    },
    apply(context) {
      const marker = readMarker(context.map, normalizedMarkerId);
      previous ??= cloneObjectNote(readObjectNote(context.map, target));
      if (!normalizedBody) {
        deleteObjectNote(context.map, target);
        return;
      }
      next ??= createMarkerNoteSnapshot(target, normalizedBody, {
        name: name || marker.name || marker.label || `标记 #${normalizedMarkerId}`,
        previous
      });
      restoreObjectNote(context.map, next);
    },
    revert(context) {
      if (previous) restoreObjectNote(context.map, previous);
      else deleteObjectNote(context.map, target);
    },
    isNoop(context) {
      const marker = findMarker(context.map, normalizedMarkerId);
      if (!marker) return true;
      const current = readObjectNote(context.map, target)?.body || "";
      return current === normalizedBody;
    }
  };
}

export function inspectMarkerCreation(map, {id, type, packCell, name = ""} = {}) {
  const normalizedPackCell = normalizeCellId(packCell);
  const count = map?.pack?.cells?.i?.length || 0;
  if (!Number.isInteger(normalizedPackCell) || normalizedPackCell < 0 || normalizedPackCell >= count) {
    return {valid: false, code: "invalid-pack-cell", reason: "标记 pack cell 无效"};
  }
  const requestedId = id === undefined ? null : Number(id);
  if (id !== undefined && (!Number.isInteger(requestedId) || requestedId < 0)) return {valid: false, code: "invalid-id", reason: "标记 id 必须是非负整数"};
  if (requestedId !== null && findMarker(map, requestedId)) return {valid: false, code: "duplicate-id", reason: `标记 #${requestedId} 已存在`};
  return {
    valid: true,
    code: "ok",
    reason: "",
    id: requestedId,
    type: normalizeMarkerType(type),
    packCell: normalizedPackCell,
    name: normalizeMarkerName(name)
  };
}

export function createAddMarkerCommand({id, type, packCell, name = ""} = {}) {
  const normalizedPackCell = normalizeCellId(packCell);
  const normalizedType = normalizeMarkerType(type);
  const normalizedName = normalizeMarkerName(name);
  const requestedId = id === undefined ? null : Number(id);
  let previous = null;
  let created = null;

  return {
    label: `新增标记 ${normalizedType}`,
    domain: OBJECT_KIND.MARKER,
    effects: {
      ...MARKER_COLLECTION_EFFECTS,
      affected: newObjectAffected(OBJECT_KIND.MARKER)
    },
    apply(context) {
      const preview = inspectMarkerCreation(context.map, {id, type, packCell, name});
      if (!preview.valid) throw markerCreationError(preview);
      const markers = markerRows(context.map);
      created ??= createMarkerAtPackCell(markers, context.map.pack, context.map.grid, normalizedType, normalizedPackCell, {
        ...(requestedId === null ? {} : {id: requestedId}),
        ...(normalizedName ? {name: normalizedName} : {})
      });
      const resources = created.category === "resource";
      previous ??= captureMarkerSnapshot(context.map, {resources});
      writeMarkerCollection(context.map, [...markers, cloneMarker(created)], {resources, effects: this.effects});
      this.effects.affected = [{kind: OBJECT_KIND.MARKER, id: created.id}];
    },
    revert(context) {
      restoreMarkerSnapshot(context.map, previous);
    },
    isNoop(context) {
      const preview = inspectMarkerCreation(context.map, {id, type, packCell, name});
      if (!preview.valid) throw markerCreationError(preview);
      return false;
    },
    getCreatedMarker() {
      return created ? cloneMarker(created) : null;
    }
  };
}

export function createMoveMarkerCommand(markerId, packCell) {
  const normalizedMarkerId = Number(markerId);
  const normalizedPackCell = normalizeCellId(packCell);
  let previous = null;

  return {
    label: `移动标记 #${normalizedMarkerId}`,
    domain: OBJECT_KIND.MARKER,
    effects: {
      ...MARKER_COLLECTION_EFFECTS,
      affected: objectAffected(OBJECT_KIND.MARKER, normalizedMarkerId)
    },
    apply(context) {
      const markers = markerRows(context.map);
      const marker = markers.find(item => item.id === normalizedMarkerId);
      if (!marker) throw new Error(`找不到标记 #${normalizedMarkerId}`);
      const moved = createMarkerAtPackCell(markers, context.map.pack, context.map.grid, marker.type, normalizedPackCell, {
        id: marker.id,
        name: marker.name,
        visual: marker.visual || marker.data?.visual || null,
        pinned: marker.pinned,
        lock: marker.lock
      });
      const resources = marker.category === "resource" || moved.category === "resource";
      previous ??= captureMarkerSnapshot(context.map, {resources});
      writeMarkerCollection(context.map, replaceMarker(markers, normalizedMarkerId, moved), {resources, effects: this.effects});
    },
    revert(context) {
      restoreMarkerSnapshot(context.map, previous);
    },
    isNoop(context) {
      const marker = findMarker(context.map, normalizedMarkerId);
      return !marker || !Number.isInteger(normalizedPackCell) || normalizedPackCell < 0 || marker.packCell === normalizedPackCell;
    }
  };
}

export function createDeleteMarkerCommand(markerId) {
  const normalizedMarkerId = Number(markerId);
  let previous = null;

  return {
    label: `删除标记 #${normalizedMarkerId}`,
    domain: OBJECT_KIND.MARKER,
    effects: {
      ...MARKER_COLLECTION_EFFECTS,
      affected: objectAffected(OBJECT_KIND.MARKER, normalizedMarkerId)
    },
    apply(context) {
      const markers = markerRows(context.map);
      const marker = markers.find(item => item.id === normalizedMarkerId);
      if (!marker) throw new Error(`找不到标记 #${normalizedMarkerId}`);
      const resources = marker.category === "resource";
      previous ??= captureMarkerSnapshot(context.map, {resources});
      writeMarkerCollection(context.map, markers.filter(item => item !== marker), {resources, effects: this.effects});
      deleteObjectNote(context.map, {kind: OBJECT_KIND.MARKER, id: normalizedMarkerId});
    },
    revert(context) {
      restoreMarkerSnapshot(context.map, previous);
    },
    isNoop(context) {
      return !findMarker(context.map, normalizedMarkerId);
    }
  };
}

export function createRegenerateResourceMarkersCommand({salt = 0, constraintBundle = null, deferPopulation = false} = {}) {
  let previous = null;
  let lockCapture = null;
  let featureCapture = null;

  return {
    label: `重生成资源点 #${salt}`,
    domain: OBJECT_KIND.MARKER,
    effects: {
      ...MARKER_COLLECTION_EFFECTS,
      affected: systemAffected("markers", objectAffected(OBJECT_KIND.MARKER, "resources"))
    },
    apply(context) {
      previous ??= captureMarkerSnapshot(context.map, {deferPopulation});
      try {
        lockCapture ??= constraintBundle
          ? {snapshots: constraintBundle.lockedMarkers, ids: new Set(constraintBundle.ids(OBJECT_KIND.MARKER))}
          : captureLockedRegenerationObjects(context.map, OBJECT_KIND.MARKER);
        featureCapture ??= captureFeatureLocks(context.map, constraintBundle);
        const lockedIds = lockCapture.ids;
        const preserved = markerRows(context.map).filter(marker =>
          marker.category !== "resource"
          || lockedIds.has(String(marker.id))
          || markerTouchesLockedFeature(context.map, marker, featureCapture.ids)
        );
        const resources = regenerateResourceMarkers(context.map.grid, context.map.pack, context.map.politics, context.map.rivers, {
          ...context.map.options,
          lockedFeatures: featureCapture.snapshots,
          resourceRegenerationSalt: salt
        }, preserved);
        const identifiedResources = assignReservedNumericIds(resources.map(cloneMarker), new Set(preserved.map(marker => marker.id)));
        writeMarkerCollection(context.map, [...preserved, ...identifiedResources], {constraintBundle, featureCapture, deferPopulation, effects: this.effects});
        if (constraintBundle) constraintBundle.assertDomain(context.map, "markers-economy", "marker-command");
        else assertLockedRegenerationSnapshots(context.map, lockCapture);
      } catch (error) {
        restoreMarkerSnapshot(context.map, previous, constraintBundle, featureCapture);
        throw error;
      }
    },
    revert(context) {
      restoreMarkerSnapshot(context.map, previous, constraintBundle, featureCapture);
    },
    isNoop(context) {
      const resources = markerRows(context.map).filter(marker => marker.category === "resource");
      return !context.map?.pack?.cells?.i?.length
        || !Array.isArray(context.map?.markers?.markers)
        || resources.length > 0 && allRegenerationObjectsLocked(context.map, OBJECT_KIND.MARKER, resources);
    }
  };
}

export async function regenerateResourceMarkersInChunks(
  map,
  {salt = 0, yieldToMain = async () => {}, now = currentTime, constraintBundle = null} = {}
) {
  const currentResources = markerRows(map).filter(marker => marker.category === "resource");
  if (!map?.pack?.cells?.i?.length
    || !Array.isArray(map?.markers?.markers)
    || currentResources.length > 0 && allRegenerationObjectsLocked(map, OBJECT_KIND.MARKER, currentResources)) {
    return {executed: false, timings: {chunks: []}};
  }
  const snapshot = captureMarkerResourceDomains(map);
  try {
    const chunks = [];
    const marketCapture = constraintBundle
      ? {snapshots: mergeLockedDealMarkets(map, constraintBundle.lockedMarkets, constraintBundle.lockedDeals)}
      : captureLockedRegenerationObjects(map, OBJECT_KIND.ECONOMY_MARKET);
    const dealCapture = constraintBundle
      ? {snapshots: constraintBundle.lockedDeals}
      : captureLockedRegenerationObjects(map, OBJECT_KIND.TRADE_FLOW);
    const lockCapture = constraintBundle
      ? {snapshots: constraintBundle.lockedMarkers, ids: new Set(constraintBundle.ids(OBJECT_KIND.MARKER))}
      : captureLockedRegenerationObjects(map, OBJECT_KIND.MARKER);
    const featureCapture = captureFeatureLocks(map, constraintBundle);
    const preserved = markerRows(map).filter(marker =>
      marker.category !== "resource"
      || lockCapture.ids.has(String(marker.id))
      || markerTouchesLockedFeature(map, marker, featureCapture.ids)
    );
    const resources = await markerRegenerationChunk("generate-resources", () => regenerateResourceMarkers(map.grid, map.pack, map.politics, map.rivers, {
      ...map.options,
      lockedFeatures: featureCapture.snapshots,
      resourceRegenerationSalt: salt
    }, preserved), {chunks, now, yieldToMain});
    const normalized = await markerRegenerationChunk("write-markers", () => {
      const identifiedResources = assignReservedNumericIds(resources.map(cloneMarker), new Set(preserved.map(marker => marker.id)));
      const collection = normalizeMarkerIds([...preserved, ...identifiedResources]);
      const previousMetadata = map.markers?.metadata || {};
      map.markers = createMarkerResult(collection);
      map.markers.metadata = {...previousMetadata, ...map.markers.metadata, stale: false};
      map.pack.markers = collection;
      assertFeatureLocks(map, constraintBundle, featureCapture, "marker-write");
      if (constraintBundle) constraintBundle.assertDomain(map, "marker", "marker-write");
      else assertLockedRegenerationSnapshots(map, lockCapture);
      return collection;
    }, {chunks, now, yieldToMain});
    await markerRegenerationChunk("resource-economy", () => refreshMarkerResourceEconomy(map.pack, normalized, {
      lockedStates: constraintBundle?.lockedStates || [],
      lockedProvinces: constraintBundle?.lockedProvinces || []
    }), {chunks, now, yieldToMain});
    await markerRegenerationChunk("build-economy", () => {
      if (map.options) {
        map.economy = buildEconomy(map.pack, {
          ...map.options,
          replaceMarkerResources: true,
          lockedMarkets: marketCapture.snapshots,
          lockedDeals: dealCapture.snapshots,
          lockedStates: constraintBundle?.lockedStates || [],
          lockedProvinces: constraintBundle?.lockedProvinces || []
        });
        if (constraintBundle) constraintBundle.assertDomain(map, "markers-economy", "economy-build");
        else {
          assertLockedRegenerationSnapshots(map, marketCapture);
          assertLockedRegenerationSnapshots(map, dealCapture);
        }
      }
      else refreshPoliticalEconomicPower(map.pack);
    }, {chunks, now, yieldToMain});
    syncMarkerPoliticalEconomyMirrors(map);
    if (map.options) refreshResourcePopulation(map);
    return {executed: true, timings: {chunks}};
  } catch (error) {
    restoreMarkerResourceDomains(map, snapshot);
    throw error;
  }
}

function mergeLockedDealMarkets(map, lockedMarkets = [], lockedDeals = []) {
  const byId = new Map((lockedMarkets || []).map(market => [Number(market?.i ?? market?.id), market]));
  const current = new Map((map?.pack?.markets || []).filter(Boolean).map(market => [Number(market.i ?? market.id), market]));
  for (const deal of lockedDeals || []) {
    for (const [type, value] of [[deal?.sellerType, deal?.seller], [deal?.buyerType, deal?.buyer]]) {
      if (type !== "market") continue;
      const id = Number(value);
      const market = current.get(id);
      if (market && !byId.has(id)) byId.set(id, structuredClone(market));
    }
  }
  return [...byId.values()];
}

function readMarker(map, markerId) {
  const marker = findMarker(map, markerId);
  if (!marker) throw new Error(`找不到标记 #${markerId}`);
  return marker;
}

function writeMarkerVisual(marker, visual) {
  marker.visual = cloneVisual(visual);
  if (!marker.data || typeof marker.data !== "object") marker.data = {};
  marker.data.visual = cloneVisual(visual);
}

function normalizeVisualPatch(patch) {
  const next = {};
  if (typeof patch.symbol === "string" && patch.symbol.trim()) next.symbol = patch.symbol.trim();
  if (typeof patch.palette === "string" && patch.palette.trim()) {
    next.palette = patch.palette.trim();
    next.categoryColor = null;
  }
  if (typeof patch.shape === "string" && patch.shape.trim()) next.shape = patch.shape.trim();
  if (typeof patch.cultureStyle === "string" && patch.cultureStyle.trim()) next.cultureStyle = patch.cultureStyle.trim();
  return next;
}

function defaultMarkerVisual(marker) {
  return {
    shape: "pin",
    symbol: marker?.visual?.symbol || marker?.data?.visual?.symbol || "marker",
    palette: marker?.visual?.palette || marker?.data?.visual?.palette || marker?.category || "mystery",
    cultureStyle: marker?.visual?.cultureStyle || marker?.data?.visual?.cultureStyle || "default",
    manual: Boolean(marker?.visual?.manual || marker?.data?.visual?.manual),
    categoryColor: marker?.visual?.categoryColor || marker?.data?.visual?.categoryColor || marker?.color || null
  };
}

function cloneVisual(visual) {
  return visual ? {...visual} : {};
}

function createMarkerNoteSnapshot(target, body, {name, previous = null} = {}) {
  const now = new Date().toISOString();
  return {
    id: objectNoteId(target),
    kind: target.kind,
    objectId: target.id,
    name,
    body,
    format: "plain",
    pinned: previous?.pinned || false,
    createdAt: previous?.createdAt || now,
    updatedAt: now
  };
}

function captureMarkerSnapshot(map, options) {
  return {
    resourceDomains: captureMarkerResourceDomains(map, options),
    notes: (map?.notes?.notes || []).filter(note => note?.kind === OBJECT_KIND.MARKER).map(cloneObjectNote)
  };
}

function restoreMarkerSnapshot(map, snapshot) {
  // 重做还会原地改写 Pack，历史里的旧列不能成为下一次写入的目标。
  restoreMarkerResourceDomains(map, structuredClone(snapshot?.resourceDomains));
  for (const note of [...(map?.notes?.notes || [])]) if (note?.kind === OBJECT_KIND.MARKER) deleteObjectNote(map, note.id);
  for (const note of snapshot?.notes || []) restoreObjectNote(map, note);
}

function capturePopulationFields(map) {
  const paths = ["grid.cells.s", "grid.cells.pop", "climate.metadata", "settlements.populationPoints", "settlements.metadata"];
  for (const section of ["pack", "society"]) for (const field of ["cultures", "religions"]) {
    map[section]?.[field]?.forEach((item, id) => {
      if (item && !item.removed) paths.push(`${section}.${field}.${id}.rural`);
    });
  }
  return captureLocalFields(map, localFieldPaths(map, paths));
}

function captureMarkerResourceDomains(map, {resources = true, deferPopulation = false} = {}) {
  const {markers, pack, politics, economy} = map;
  const fields = {markers, politics: {states: politics?.states, provinces: politics?.provinces},
    pack: {markers: pack?.markers, states: pack?.states, provinces: pack?.provinces}};
  if (!resources) {
    const snapshot = structuredClone(fields);
    snapshot.extra = captureLocalFields(map, localFieldPaths(map, ["pack.metadata.markerResourceEconomy", "economy.metadata.markerEconomy"]));
    return snapshot;
  }
  fields.economy = economy;
  Object.assign(fields.pack, {goods: pack?.goods, markets: pack?.markets, deals: pack?.deals, burgs: pack?.burgs, metadata: pack?.metadata});
  fields.cells = Object.fromEntries(["good", "goodSupply", "goodSource", "market", "pop", "s", "suitabilityBase", "suitabilityOverride"]
    .map(key => [key, pack?.cells?.[key]]));
  const snapshot = structuredClone(fields);
  if (!deferPopulation && map.options) snapshot.extra = capturePopulationFields(map);
  return snapshot;
}

function restoreMarkerResourceDomains(map, snapshot) {
  if (!snapshot || !map?.pack?.cells) return;
  map.markers = snapshot.markers;
  Object.assign(map.pack, snapshot.pack);
  if (map.politics) Object.assign(map.politics, snapshot.politics);
  if (snapshot.cells) {
    map.economy = snapshot.economy;
    Object.assign(map.pack.cells, snapshot.cells);
  }
  if (snapshot.extra) restoreLocalFields(map, snapshot.extra);
}

function writeMarkerCollection(map, markers, {resources = true, constraintBundle = null, featureCapture = null, deferPopulation = false, effects} = {}) {
  const marketCapture = !resources ? null : constraintBundle
    ? {snapshots: mergeLockedDealMarkets(map, constraintBundle.lockedMarkets, constraintBundle.lockedDeals)}
    : captureLockedRegenerationObjects(map, OBJECT_KIND.ECONOMY_MARKET);
  const dealCapture = !resources ? null : constraintBundle
    ? {snapshots: constraintBundle.lockedDeals}
    : captureLockedRegenerationObjects(map, OBJECT_KIND.TRADE_FLOW);
  const previousMetadata = map.markers?.metadata || {};
  const normalized = normalizeMarkerIds(markers.map(cloneMarker));
  map.markers = createMarkerResult(normalized);
  map.markers.metadata = {
    ...previousMetadata,
    ...map.markers.metadata,
    stale: false
  };
  if (map.pack) {
    map.pack.markers = normalized;
    if (featureCapture || constraintBundle) assertFeatureLocks(map, constraintBundle, featureCapture, "marker-write");
    refreshMarkerResourceEconomy(map.pack, normalized, {
      lockedStates: constraintBundle?.lockedStates || [],
      lockedProvinces: constraintBundle?.lockedProvinces || []
    });
    // 普通标记只影响经济潜力。重抽市场和资源会覆盖旧档的手调值。
    if (!resources) {
      const markerEconomy = refreshPoliticalEconomicPower(map.pack);
      if (map.economy?.metadata) map.economy.metadata.markerEconomy = markerEconomy;
      syncMarkerPoliticalEconomyMirrors(map);
      return;
    }
    if (map.options) {
      map.economy = buildEconomy(map.pack, {
        ...map.options,
        replaceMarkerResources: true,
        lockedMarkets: marketCapture.snapshots,
        lockedDeals: dealCapture.snapshots,
        lockedStates: constraintBundle?.lockedStates || [],
        lockedProvinces: constraintBundle?.lockedProvinces || []
      });
      if (constraintBundle) constraintBundle.assertDomain(map, "markers-economy", "marker-write");
      else {
        assertLockedRegenerationSnapshots(map, marketCapture);
        assertLockedRegenerationSnapshots(map, dealCapture);
      }
    }
    else refreshPoliticalEconomicPower(map.pack);
    syncMarkerPoliticalEconomyMirrors(map);
    if (map.options && !deferPopulation) {
      const before = map.grid?.cells?.pop;
      refreshResourcePopulation(map);
      const after = map.grid?.cells?.pop;
      const changed = [];
      for (let i = 0; i < after?.length; i++) if (before?.[i] !== after[i]) changed.push(i);
      effects.changedGridCells = changed;
      effects.cellAttributePatch = changed.length > 0;
      effects.derived = changed.length ? [...MARKER_COLLECTION_EFFECTS.derived, "cell-colors"] : MARKER_COLLECTION_EFFECTS.derived;
    }
  }
}

function syncMarkerPoliticalEconomyMirrors(map) {
  if (!map?.pack || !map?.politics) return;
  if (Array.isArray(map.pack.states)) map.politics.states = map.pack.states;
  if (Array.isArray(map.pack.provinces)) map.politics.provinces = map.pack.provinces;
}

function captureFeatureLocks(map, constraintBundle = null) {
  if (!constraintBundle) return captureLockedRegenerationObjects(map, OBJECT_KIND.FEATURE);
  const snapshots = constraintBundle.lockedFeatures || [];
  return {
    snapshots,
    ids: new Set(snapshots.map(feature => String(feature?.i ?? feature?.id)))
  };
}

function markerTouchesLockedFeature(map, marker, lockedFeatureIds) {
  const packCell = Number(marker?.packCell ?? marker?.data?.packCell);
  return [
    marker?.feature,
    marker?.data?.feature,
    Number.isInteger(packCell) ? map?.pack?.cells?.f?.[packCell] : null
  ].some(value => lockedFeatureIds.has(String(value)));
}

function assertFeatureLocks(map, constraintBundle, featureCapture, phase) {
  if (constraintBundle) constraintBundle.assertDomain(map, "feature", phase);
  else if (featureCapture) assertLockedRegenerationSnapshots(map, featureCapture);
}

async function markerRegenerationChunk(id, task, {chunks, now, yieldToMain}) {
  const startedAt = now();
  const result = task();
  const blockingMs = Math.max(0, now() - startedAt);
  chunks.push({id, blockingMs: Math.round(blockingMs * 100) / 100});
  await yieldToMain({id, blockingMs});
  return result;
}

function currentTime() {
  return globalThis.performance?.now?.() ?? Date.now();
}

function normalizeMarkerIds(markers) {
  const used = new Set();
  return markers.map(marker => {
    const next = cloneMarker(marker);
    const id = Number(next.id ?? next.i);
    if (!Number.isInteger(id) || id < 0) throw new Error("标记 id 必须是非负整数");
    if (used.has(id)) throw new Error(`标记 id 重复：#${id}`);
    used.add(id);
    next.id = id;
    next.i = id;
    if (!next.data || typeof next.data !== "object") next.data = {};
    return next;
  });
}

function replaceMarker(markers, markerId, nextMarker) {
  return markers.map(marker => marker.id === markerId ? nextMarker : marker);
}

function markerRows(map) {
  return (map?.markers?.markers || []).filter(marker => marker && Number.isInteger(marker.id));
}

function findMarker(map, markerId) {
  return markerRows(map).find(marker => marker.id === Number(markerId)) || null;
}

function cloneMarker(marker) {
  return marker ? JSON.parse(JSON.stringify(marker)) : marker;
}

function normalizeMarkerType(type) {
  return typeof type === "string" && type.trim() ? type.trim() : "mines";
}

function normalizeMarkerName(name) {
  return typeof name === "string" ? name.trim().replace(/\s+/g, " ") : "";
}

function normalizeNoteBody(body) {
  return typeof body === "string" ? body.trim() : "";
}

function normalizeCellId(value) {
  if (value === null || value === undefined || value === "") return -1;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.trunc(numeric) : -1;
}

function markerCreationError(preview) {
  const error = new Error(preview.reason);
  error.code = preview.code;
  return error;
}
