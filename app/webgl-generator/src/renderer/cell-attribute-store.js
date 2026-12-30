import {terrainClassAt} from "./terrain-classes.js";
import {colorForCell, isLandCell, visibleSocialOwnerId} from "./color-modes.js";

export const CELL_ATTRIBUTE_CHANNELS = 4;
export const CELL_ATTRIBUTE_PALETTE_MODES = Object.freeze([
  "states", "provinces", "biomes", "cultures", "religions", "regions", "governments", "diplomacy"
]);
const cellTextures = new WeakSet();
const cellAttributeStoreOwners = new WeakMap();

export function buildCellAttributeSnapshot(map, viewOptions = {}) {
  const cells = map?.grid?.cells;
  const cellCount = Number(cells?.i?.length || cells?.h?.length || 0);
  if (!Number.isInteger(cellCount) || cellCount < 1) throw new TypeError("cell attribute store 缺少有效地图 cells");
  const identities = new Uint32Array(cellCount * CELL_ATTRIBUTE_CHANNELS);
  const terrain = new Uint32Array(cellCount * CELL_ATTRIBUTE_CHANNELS);
  const numeric = new Float32Array(cellCount * CELL_ATTRIBUTE_CHANNELS);
  for (let cell = 0; cell < cellCount; cell++) writeCellAttributes(map, cell, identities, terrain, numeric, cell * CELL_ATTRIBUTE_CHANNELS);
  const palettes = Object.fromEntries(CELL_ATTRIBUTE_PALETTE_MODES.map(mode => [mode, buildPalette(map, mode, cellCount, viewOptions)]));
  return Object.freeze({mapIdentity: String(map.metadata?.mapIdentity || map.metadata?.id || ""), cellCount, identities, terrain, numeric, palettes: Object.freeze(palettes)});
}

export function buildPopulationSurface(map) {
  const pop = map.grid.cells.pop;
  if (pop?.length !== map.grid.cells.i.length) throw new RangeError("人口列长度与地图不符");
  const values = new Float32Array(pop.length);
  for (let cell = 0; cell < pop.length; cell++) values[cell] = finite(pop[cell]);
  return {mode: "population-column", values};
}

// 只接受和本次实际提交逐格一致的结果。新旧纹理快照独立，后续局部编辑和失败回滚不得串写。
export function applyPopulationToSnapshot(snapshot, map, surface) {
  const {cellCount} = assertSnapshot(snapshot);
  const values = surface?.values, cells = map.grid.cells;
  if (surface?.mode !== "population-column" || !(values instanceof Float32Array) || values.length !== cellCount
    || cellCount !== cells.i.length || cellCount !== cells.pop?.length
    || snapshot.mapIdentity !== String(map.metadata?.mapIdentity || map.metadata?.id || "")) {
    throw new RangeError("人口地表与当前地图不符");
  }
  const next = structuredClone(snapshot);
  for (let cell = 0; cell < cellCount; cell++) {
    if (values[cell] !== Math.fround(finite(cells.pop[cell]))) throw new Error("人口地表与当前人口不符");
    next.numeric[cell * CELL_ATTRIBUTE_CHANNELS] = values[cell];
  }
  return Object.freeze({...next, palettes: Object.freeze(next.palettes)});
}

export function createCellAttributeStore(gl, mapOrSnapshot, viewOptions = {}) {
  const snapshot = mapOrSnapshot?.identities instanceof Uint32Array ? assertSnapshot(mapOrSnapshot) : buildCellAttributeSnapshot(mapOrSnapshot, viewOptions);
  const layout = textureLayout(gl, snapshot.cellCount);
  const textures = {};
  try {
    textures.identities = uploadTexture(gl, snapshot.identities, layout, gl.RGBA32UI, gl.RGBA_INTEGER, gl.UNSIGNED_INT);
    textures.terrain = uploadTexture(gl, snapshot.terrain, layout, gl.RGBA32UI, gl.RGBA_INTEGER, gl.UNSIGNED_INT);
    textures.numeric = uploadTexture(gl, snapshot.numeric, layout, gl.RGBA32F, gl.RGBA, gl.FLOAT);
    textures.palettes = Object.fromEntries(CELL_ATTRIBUTE_PALETTE_MODES.map(mode => {
      const palette = snapshot.palettes[mode];
      return [mode, uploadTexture(gl, palette, {width: palette.length / 4, height: 1, texelCount: palette.length / 4}, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE)];
    }));
    return Object.freeze({snapshot, layout: Object.freeze(layout), textures: Object.freeze({...textures, palettes: Object.freeze(textures.palettes)})});
  } catch (error) {
    deleteTextures(gl, collectTextures(textures));
    throw error;
  }
}

export function restoreCellAttributeStore(gl, snapshot) {
  return createCellAttributeStore(gl, assertSnapshot(snapshot));
}

export function prepareCellAttributePatch(store, map, changedCells) {
  const current = assertStore(store);
  const requested = new Set(Array.from(changedCells || [], Number));
  const cells = [...requested];
  if (!cells.length) throw new RangeError("cell attribute patch 不能为空");
  if (cells.some(cell => !Number.isInteger(cell) || cell < 0 || cell >= current.snapshot.cellCount)) throw new RangeError("cell attribute patch 包含越界 cell");
  if (String(map?.metadata?.mapIdentity || map?.metadata?.id || "") !== current.snapshot.mapIdentity) throw new Error("cell attribute patch 地图 identity 已变化");
  // 高度变化也可能使相邻格成为谷底或失去谷壁。
  for (const cell of cells) {
    if (encodeHeight(map.grid.cells.h[cell]) === current.snapshot.terrain[cell * 4]) continue;
    for (const neighbor of map.grid.cells.c?.[cell] || []) {
      if (neighbor < 0 || neighbor >= current.snapshot.cellCount || requested.has(neighbor)) continue;
      if ((current.snapshot.terrain[neighbor * 4 + 3] >>> 1) !== terrainClassAt(map.grid, neighbor)) requested.add(neighbor);
    }
  }
  const affected = [...requested].sort((a, b) => a - b);
  const before = captureCells(current.snapshot, affected);
  const after = createPatchValues(map, affected);
  const changedKeys = Object.freeze(["identities", "terrain", "numeric"].filter(key => !sameAttributeBytes(before[key], after[key])));
  return Object.freeze({store: current, map, cells: Uint32Array.from(affected), before, after, changedKeys, applied: {value: false}});
}

export function applyCellAttributePatch(gl, patch) {
  return writeCellAttributePatch(gl, patch, patch.after, true);
}

export function rollbackCellAttributePatch(gl, patch) {
  return writeCellAttributePatch(gl, patch, patch.before, false);
}

export function refreshCellAttributePalette(gl, store, map, mode, viewOptions = {}, installExpanded = null) {
  const current = assertStore(store);
  if (!CELL_ATTRIBUTE_PALETTE_MODES.includes(mode)) throw new RangeError(`不支持的 cell attribute palette：${mode}`);
  if (String(map?.metadata?.mapIdentity || map?.metadata?.id || "") !== current.snapshot.mapIdentity) throw new Error("cell attribute palette 地图 identity 已变化");
  const previous = current.snapshot.palettes[mode];
  // 新建国家等操作会扩容。撤销后保留纹理容量，空出的编号写回默认颜色。
  const next = buildPalette(map, mode, current.snapshot.cellCount, viewOptions, previous.length / 4);
  if (next.length !== previous.length) {
    if (!installExpanded) throw new RangeError("cell attribute palette 尺寸已变化，必须重建 store");
    installExpanded(replacePaletteTexture(gl, current, mode, next));
    return true;
  }
  gl.bindTexture(gl.TEXTURE_2D, current.textures.palettes[mode]);
  try {
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, next.length / 4, 1, gl.RGBA, gl.UNSIGNED_BYTE, next);
  } catch (error) {
    try { gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, previous.length / 4, 1, gl.RGBA, gl.UNSIGNED_BYTE, previous); } catch {}
    throw error;
  }
  previous.set(next);
  return true;
}

export function ensureCellAttributePaletteEntry(gl, store, map, mode, id, gridCell, viewOptions = {}) {
  const current = assertStore(store);
  if (!CELL_ATTRIBUTE_PALETTE_MODES.includes(mode)) throw new RangeError(`不支持的 cell attribute palette：${mode}`);
  if (String(map?.metadata?.mapIdentity || map?.metadata?.id || "") !== current.snapshot.mapIdentity) throw new Error("cell attribute palette 地图 identity 已变化");
  if (!Number.isInteger(id) || id < 0 || !Number.isInteger(gridCell) || gridCell < 0 || gridCell >= current.snapshot.cellCount) throw new RangeError("cell attribute palette 条目无效");
  const previous = current.snapshot.palettes[mode];
  const offset = (id + 1) * 4;
  const bytes = Uint8Array.from(colorForCell(gridCell, map, mode, viewOptions).map(colorByte));
  if (offset + 4 <= previous.length) {
    if (bytes.every((value, channel) => value === previous[offset + channel])) return current;
    gl.bindTexture(gl.TEXTURE_2D, current.textures.palettes[mode]);
    try {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, id + 1, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    } catch (error) {
      try { gl.texSubImage2D(gl.TEXTURE_2D, 0, id + 1, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, previous.subarray(offset, offset + 4)); } catch {}
      throw error;
    }
    previous.set(bytes, offset);
    return current;
  }
  const next = new Uint8Array(offset + 4);
  next.set(previous);
  next.set(bytes, offset);
  return replacePaletteTexture(gl, current, mode, next);
}

function replacePaletteTexture(gl, current, mode, next) {
  const texture = uploadTexture(gl, next, {width: next.length / 4, height: 1, texelCount: next.length / 4}, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
  return Object.freeze({
    snapshot: Object.freeze({...current.snapshot, palettes: Object.freeze({...current.snapshot.palettes, [mode]: next})}),
    layout: current.layout,
    textures: Object.freeze({...current.textures, palettes: Object.freeze({...current.textures.palettes, [mode]: texture})})
  });
}

export function deleteCellAttributeStore(gl, store, {preserve = null} = {}) {
  if (!store) return 0;
  const protectedTextures = preserve instanceof Set ? preserve : new Set(collectCellAttributeTextures(preserve));
  const textures = collectCellAttributeTextures(store).filter(texture => !protectedTextures.has(texture));
  deleteTextures(gl, textures);
  return textures.length;
}

export function retainCellAttributeStore(store) {
  if (!store) return 0;
  assertStore(store);
  const owners = (cellAttributeStoreOwners.get(store) || 0) + 1;
  cellAttributeStoreOwners.set(store, owners);
  return owners;
}

export function releaseCellAttributeStore(store) {
  if (!store) return 0;
  const owners = Math.max(0, (cellAttributeStoreOwners.get(store) || 0) - 1);
  if (owners) cellAttributeStoreOwners.set(store, owners);
  else cellAttributeStoreOwners.delete(store);
  return owners;
}

export function deleteUnownedCellAttributeStore(gl, store, currentStore = null) {
  if (!store || store === currentStore || (cellAttributeStoreOwners.get(store) || 0) > 0) return 0;
  return deleteCellAttributeStore(gl, store, {preserve: currentStore});
}

export function collectCellAttributeTextures(store) {
  return collectTextures(store?.textures || {});
}

export function summarizeCellAttributeStore(store) {
  const current = assertStore(store);
  const paletteBytes = CELL_ATTRIBUTE_PALETTE_MODES.reduce((total, mode) => total + current.snapshot.palettes[mode].byteLength, 0);
  return {
    cellCount: current.snapshot.cellCount,
    width: current.layout.width,
    height: current.layout.height,
    identityBytes: current.snapshot.identities.byteLength,
    terrainBytes: current.snapshot.terrain.byteLength,
    numericBytes: current.snapshot.numeric.byteLength,
    paletteBytes,
    textureCount: collectCellAttributeTextures(current).length
  };
}

function writeCellAttributePatch(gl, patch, values, applied) {
  const store = assertStore(patch?.store);
  if (patch.applied.value === applied) return false;
  if (applied && patch.applied.value) throw new Error("cell attribute patch 已应用");
  if (!applied && !patch.applied.value) return false;
  const fallback = applied ? patch.before : patch.after;
  try {
    uploadPatchValues(gl, store, patch.cells, values, patch.changedKeys);
  } catch (error) {
    try { uploadPatchValues(gl, store, patch.cells, fallback, patch.changedKeys); } catch {}
    throw error;
  }
  writePatchArrays(store.snapshot, patch.cells, values);
  patch.applied.value = applied;
  return true;
}

function uploadPatchValues(gl, store, cells, values, changedKeys) {
  for (const [key, format, type] of [
    ["identities", gl.RGBA_INTEGER, gl.UNSIGNED_INT],
    ["terrain", gl.RGBA_INTEGER, gl.UNSIGNED_INT],
    ["numeric", gl.RGBA, gl.FLOAT]
  ]) if (changedKeys.includes(key)) uploadPatchRuns(gl, store.textures[key], store.layout, cells, values[key], format, type);
}

function sameAttributeBytes(left, right) {
  if (left.byteLength !== right.byteLength) return false;
  const leftBytes = new Uint8Array(left.buffer, left.byteOffset, left.byteLength);
  const rightBytes = new Uint8Array(right.buffer, right.byteOffset, right.byteLength);
  for (let index = 0; index < leftBytes.length; index++) if (leftBytes[index] !== rightBytes[index]) return false;
  return true;
}

function uploadPatchRuns(gl, texture, layout, cells, values, format, type) {
  gl.bindTexture(gl.TEXTURE_2D, texture);
  let valueOffset = 0;
  for (const run of textureRuns(cells, layout.width)) {
    const length = run.endIndex - run.startIndex;
    const source = values.subarray(valueOffset * CELL_ATTRIBUTE_CHANNELS, (valueOffset + length) * CELL_ATTRIBUTE_CHANNELS);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, run.x, run.y, length, 1, format, type, source);
    valueOffset += length;
  }
}

function textureRuns(cells, width) {
  const runs = [];
  let startIndex = 0;
  while (startIndex < cells.length) {
    const first = cells[startIndex];
    const y = Math.floor(first / width);
    let endIndex = startIndex + 1;
    while (endIndex < cells.length && cells[endIndex] === cells[endIndex - 1] + 1 && Math.floor(cells[endIndex] / width) === y) endIndex++;
    runs.push({startIndex, endIndex, x: first % width, y});
    startIndex = endIndex;
  }
  return runs;
}

function captureCells(snapshot, cells) {
  const result = {identities: new Uint32Array(cells.length * 4), terrain: new Uint32Array(cells.length * 4), numeric: new Float32Array(cells.length * 4)};
  for (let index = 0; index < cells.length; index++) {
    const sourceOffset = cells[index] * 4;
    const targetOffset = index * 4;
    result.identities.set(snapshot.identities.subarray(sourceOffset, sourceOffset + 4), targetOffset);
    result.terrain.set(snapshot.terrain.subarray(sourceOffset, sourceOffset + 4), targetOffset);
    result.numeric.set(snapshot.numeric.subarray(sourceOffset, sourceOffset + 4), targetOffset);
  }
  return Object.freeze(result);
}

function createPatchValues(map, cells) {
  const result = {identities: new Uint32Array(cells.length * 4), terrain: new Uint32Array(cells.length * 4), numeric: new Float32Array(cells.length * 4)};
  for (let index = 0; index < cells.length; index++) writeCellAttributes(map, cells[index], result.identities, result.terrain, result.numeric, index * 4);
  return Object.freeze(result);
}

function writePatchArrays(snapshot, cells, values) {
  for (let index = 0; index < cells.length; index++) {
    const targetOffset = cells[index] * 4;
    const sourceOffset = index * 4;
    snapshot.identities.set(values.identities.subarray(sourceOffset, sourceOffset + 4), targetOffset);
    snapshot.terrain.set(values.terrain.subarray(sourceOffset, sourceOffset + 4), targetOffset);
    snapshot.numeric.set(values.numeric.subarray(sourceOffset, sourceOffset + 4), targetOffset);
  }
}

function writeCellAttributes(map, cell, identities, terrain, numeric, offset) {
  const cells = map.grid.cells;
  identities.set([
    encodeSignedId(cells.state?.[cell]), encodeSignedId(cells.province?.[cell]),
    encodeSignedId(visibleSocialOwnerId(cells.culture?.[cell], map.society?.cultures)),
    encodeSignedId(visibleSocialOwnerId(cells.religion?.[cell], map.society?.religions))
  ], offset);
  const feature = Number(cells.f?.[cell]);
  const land = isLandCell(cell, map);
  terrain.set([encodeHeight(cells.h?.[cell]), toUint(cells.biome?.[cell]), encodeSignedId(feature), (terrainClassAt(map.grid, cell) << 1) | Number(land)], offset);
  numeric.set([
    finite(cells.pop?.[cell]), finite(cells.temp?.[cell]), finite(cells.prec?.[cell]),
    Number.isInteger(cells.region?.[cell]) ? cells.region[cell] : -1
  ], offset);
}

function buildPalette(map, mode, cellCount, viewOptions = {}, capacity = 0) {
  const field = ({
    states: "state", provinces: "province", biomes: "biome", cultures: "culture", religions: "religion",
    regions: "region", governments: "state", diplomacy: "state"
  })[mode];
  const ids = map.grid.cells[field] || [];
  let maxId = Math.max(0, capacity - 2);
  const representative = new Map();
  for (let cell = 0; cell < cellCount; cell++) {
    const id = Number(ids[cell]);
    if (!Number.isInteger(id)) continue;
    maxId = Math.max(maxId, id);
    const previous = representative.get(id);
    if (previous === undefined || (!isLandCell(previous, map) && isLandCell(cell, map))) representative.set(id, cell);
  }
  const palette = new Uint8Array((maxId + 2) * 4);
  for (let id = -1; id <= maxId; id++) {
    const cell = representative.get(id);
    const color = cell === undefined ? [0.5, 0.5, 0.5, 1] : colorForCell(cell, map, mode, viewOptions);
    for (let channel = 0; channel < 4; channel++) palette[(id + 1) * 4 + channel] = colorByte(color[channel]);
  }
  return palette;
}

function uploadTexture(gl, source, layout, internalFormat, format, type) {
  const texture = gl.createTexture();
  if (!texture) throw new Error("无法创建 cell attribute texture");
  try {
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const padded = source.length === layout.width * layout.height * 4 ? source : padTextureSource(source, layout.width * layout.height * 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, layout.width, layout.height, 0, format, type, padded);
    cellTextures.add(texture);
    return texture;
  } catch (error) {
    gl.deleteTexture?.(texture);
    throw error;
  }
}

function padTextureSource(source, length) {
  const padded = new source.constructor(length);
  padded.set(source);
  return padded;
}

function textureLayout(gl, cellCount) {
  const maxSize = Math.max(1, Number(gl.getParameter?.(gl.MAX_TEXTURE_SIZE)) || 2048);
  const width = Math.min(maxSize, Math.max(1, Math.ceil(Math.sqrt(cellCount))));
  const height = Math.ceil(cellCount / width);
  if (height > maxSize) throw new RangeError("cell attribute texture 超出 WebGL2 尺寸上限");
  return {width, height, texelCount: width * height};
}

function assertSnapshot(snapshot) {
  const length = Number(snapshot?.cellCount) * 4;
  if (!Number.isInteger(snapshot?.cellCount) || snapshot.cellCount < 1
    || !(snapshot.identities instanceof Uint32Array) || snapshot.identities.length !== length
    || !(snapshot.terrain instanceof Uint32Array) || snapshot.terrain.length !== length
    || !(snapshot.numeric instanceof Float32Array) || snapshot.numeric.length !== length
    || CELL_ATTRIBUTE_PALETTE_MODES.some(mode => !(snapshot.palettes?.[mode] instanceof Uint8Array) || snapshot.palettes[mode].length < 4 || snapshot.palettes[mode].length % 4)) {
    throw new TypeError("cell attribute snapshot 结构无效");
  }
  return snapshot;
}

function assertStore(store) {
  if (!store?.layout || !store?.textures) throw new TypeError("cell attribute store 结构无效");
  assertSnapshot(store.snapshot);
  if (collectCellAttributeTextures(store).length !== 3 + CELL_ATTRIBUTE_PALETTE_MODES.length) throw new TypeError("cell attribute store texture 不完整");
  return store;
}

function collectTextures(value) {
  const seen = new Set();
  const result = [];
  const visit = current => {
    if (!current || typeof current !== "object") return;
    if (cellTextures.has(current)) {
      if (!seen.has(current)) { seen.add(current); result.push(current); }
      return;
    }
    for (const nested of Object.values(current)) visit(nested);
  };
  visit(value);
  return result;
}

function deleteTextures(gl, textures) {
  for (const texture of new Set(textures || [])) gl?.deleteTexture?.(texture);
}

function encodeSignedId(value) {
  const id = Number(value);
  return Number.isInteger(id) && id >= -1 ? id + 1 : 1;
}

function toUint(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.round(number) >>> 0 : 0;
}

export function encodeHeight(value) {
  const height = Number(value);
  if (!Number.isFinite(height) || height <= 0) return 0;
  const encoded = Math.round(height);
  return height < 20 ? Math.min(19, encoded) : Math.max(20, encoded);
}

function finite(value) {
  return Number.isFinite(Number(value)) ? Number(value) : 0;
}

function colorByte(value) {
  return Math.max(0, Math.min(255, Math.round((Number(value) || 0) * 255)));
}
