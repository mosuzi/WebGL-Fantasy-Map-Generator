import {
  decodeWebfmgV3Document,
  decodeWebfmgV3DocumentChunksAsync,
  encodeWebfmgV3Document,
  inspectWebfmgV3Container
} from "./webfmg-v3-container.js";
import {applyMainThreadMapProjection, applyMainThreadMapProjectionAsync} from "./main-thread-map-projection.js";
import {migrateMapDocument} from "./map-file-io.js";
import {attachGeneratedCellColumns, attachGeneratedGeometry, detachGeneratedCellColumns, detachGeneratedGeometry, restoreGeneratedWorkerColumns} from "./generated-map-geometry-handoff.js";

export const MAP_ADOPTION_HANDOFF_KIND = "map-adoption-v3-sections";
export const MAP_ADOPTION_HANDOFF_CHUNK_BYTES = 256 * 1024;

export function createMapAdoptionHandoff(document) {
  const bytes = encodeWebfmgV3Document(document);
  return createMapAdoptionHandoffFromBytes(bytes);
}

export function createCanonicalMapAdoptionPackage(document) {
  const bytes = encodeWebfmgV3Document(document);
  const canonicalDocument = decodeWebfmgV3Document(bytes);
  applyMainThreadMapProjection(canonicalDocument.map);
  return {
    document: canonicalDocument,
    handoff: createMapAdoptionHandoffFromBytes(bytes)
  };
}

export function createGeneratedMapAdoptionPackage(document, gridGeometry = null) {
  const geometry = detachGeneratedGeometry(document, false, gridGeometry);
  const cells = detachGeneratedCellColumns(geometry.document.map);
  const bytes = encodeWebfmgV3Document(geometry.document, {generatedHandoff: true});
  const handoff = createMapAdoptionHandoffFromBytes(bytes);
  handoff.encoding = "generated-map-columns-v1";
  handoff.geometry = geometry.columns;
  handoff.cells = cells;
  const canonical = decodeWebfmgV3Document(bytes, {generatedHandoff: true});
  restoreGeneratedWorkerColumns(canonical.map, document.map, cells);
  applyMainThreadMapProjection(canonical.map);
  return {document: canonical, handoff};
}

export async function generatedHandoffDigest(handoff, yieldToMain = null) {
  const manifest = handoff.cells.map(({section, key, plain, values}) => [section, key, plain, values.constructor.name]);
  const views = [new TextEncoder().encode(JSON.stringify(manifest)), ...handoff.chunks,
    ...handoff.geometry.flatMap(({ends, values}) => [ends, values]), ...handoff.cells.map(({values}) => values)];
  // 提交摘要时浏览器会同步复制输入。主线程分批提交，仍按原始列顺序汇总全部字节。
  const hashes = [];
  for (let start = 0; start < views.length;) {
    const batch = [];
    const deadline = performance.now() + 6;
    do {
      batch.push(crypto.subtle.digest("SHA-256", views[start++]));
    } while (start < views.length && (!yieldToMain || performance.now() < deadline));
    hashes.push(...await Promise.all(batch));
    if (start < views.length) await yieldToMain();
  }
  const bytes = new Uint8Array(hashes.length * 32);
  hashes.forEach((digest, i) => bytes.set(new Uint8Array(digest), i * 32));
  const aggregate = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(aggregate, value => value.toString(16).padStart(2, "0")).join("");
}

export function createParsedMapAdoptionPackage(document, options = {}) {
  const sourceBytes = options.adoptionBytes;
  const bytes = sourceBytes instanceof Uint8Array
    ? sourceBytes
    : encodeWebfmgV3Document(document);
  applyMainThreadMapProjection(document.map);
  return {
    document,
    handoff: createMapAdoptionHandoffFromBytes(bytes, {
      migrateOnMaterialize: sourceBytes instanceof Uint8Array
    })
  };
}

function createMapAdoptionHandoffFromBytes(bytes, options = {}) {
  const container = inspectWebfmgV3Container(bytes);
  return {
    kind: MAP_ADOPTION_HANDOFF_KIND,
    encoding: "webfmg-v3",
    byteLength: bytes.byteLength,
    chunks: splitBytes(bytes),
    sections: container.sections,
    schemaVersion: container.schemaVersion,
    migrateOnMaterialize: options.migrateOnMaterialize === true
  };
}

export async function materializeMapAdoptionHandoff(handoff, options = {}) {
  const generated = handoff?.encoding === "generated-map-columns-v1";
  if (!handoff || handoff.kind !== MAP_ADOPTION_HANDOFF_KIND || (!generated && handoff.encoding !== "webfmg-v3")) {
    throw handoffError("map_adoption_handoff_invalid", "Worker 地图 adoption handoff 无效");
  }
  if (!Array.isArray(handoff.chunks) || !handoff.chunks.length) {
    throw handoffError("map_adoption_handoff_invalid", "Worker 地图 adoption handoff 缺少分区字节");
  }
  const chunks = handoff.chunks.map(normalizeBytes);
  const byteLength = chunks.reduce((total, chunk) => total + chunk.byteLength, 0);
  if (byteLength !== Number(handoff.byteLength) || chunks.some((chunk, index) => chunk.byteLength > MAP_ADOPTION_HANDOFF_CHUNK_BYTES || (!chunk.byteLength && index < chunks.length - 1))) {
    throw handoffError("map_adoption_handoff_mismatch", "Worker 地图 adoption handoff 分片长度不一致");
  }
  const yieldToMain = typeof options.yieldToMain === "function" ? options.yieldToMain : defaultYield;
  try {
    let document = await decodeWebfmgV3DocumentChunksAsync(handoff.chunks, {
      ...options,
      byteLength,
      expectedSections: Number(handoff.sections),
      expectedSchemaVersion: Number(handoff.schemaVersion),
      consumeChunks: true,
      generatedHandoff: generated,
      yieldToMain
    });
    if (generated) {
      attachGeneratedCellColumns(document.map, handoff.cells);
      await attachGeneratedGeometry(document.map, handoff.geometry, yieldToMain);
    }
    if (handoff.migrateOnMaterialize === true) document = migrateMapDocument(document, {fallbackUnits: options.fallbackUnits});
    await applyMainThreadMapProjectionAsync(document.map, {...options, yieldToMain});
    return document;
  } finally {
    handoff.chunks.fill(null);
  }
}

function splitBytes(bytes) {
  const chunks = [];
  for (let offset = 0; offset < bytes.byteLength; offset += MAP_ADOPTION_HANDOFF_CHUNK_BYTES) {
    chunks.push(bytes.subarray(offset, Math.min(bytes.byteLength, offset + MAP_ADOPTION_HANDOFF_CHUNK_BYTES)));
  }
  return chunks.length ? chunks : [new Uint8Array(0)];
}

function normalizeBytes(value) {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  throw handoffError("map_adoption_handoff_invalid", "Worker 地图 adoption handoff 缺少字节");
}

function handoffError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function defaultYield() {
  if (typeof globalThis.scheduler?.yield === "function") return globalThis.scheduler.yield();
  return new Promise(resolve => setTimeout(resolve, 0));
}
