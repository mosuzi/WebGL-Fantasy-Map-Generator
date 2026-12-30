export const WORKER_GRAPH_STREAM_PROTOCOL = "webgl-generator-worker-graph";
export const WORKER_GRAPH_STREAM_VERSION = 1;

const SPECIAL_VALUE = "special";
const REFERENCE_VALUE = "reference";
const DEFAULT_PACKET_UNITS = 4096;
const DEFAULT_RECORD_UNITS = 512;
const DEFAULT_NUMERIC_BATCH_VALUES = 256 * 1024;
const STREAM_CHECKSUM_OFFSET = 0x811c9dc5;
const STREAM_CHECKSUM_MIX_OFFSET = 0x9e3779b9;
const STREAM_CHECKSUM_PRIME = 0x01000193;
const STREAM_CHECKSUM_MIX_PRIME = 0x85ebca6b;

export async function* encodeWorkerGraph(value, options = {}) {
  const streamId = String(options.streamId || createStreamId());
  const signal = options.signal || null;
  const packetUnits = Math.max(16, Number(options.packetUnits) || DEFAULT_PACKET_UNITS);
  const recordUnits = Math.max(8, Math.min(packetUnits, Number(options.recordUnits) || DEFAULT_RECORD_UNITS));
  const sliceBytes = Math.max(16 * 1024, Number(options.sliceBytes) || 256 * 1024);
  const bufferPacketBytes = Math.max(16 * 1024, Number(options.bufferPacketBytes) || 1024 * 1024);
  const bufferChunkBytes = Math.max(0, Number(options.bufferChunkBytes) || 0);
  const budgetMs = Math.max(1, Number(options.budgetMs) || 6);
  const yieldToMain = typeof options.yieldToMain === "function" ? options.yieldToMain : defaultYield;
  const report = typeof options.onProgress === "function" ? options.onProgress : () => {};
  const packReferenceArrays = options.packReferenceArrays === true;
  const streamChecksum = options.checksum === true ? createStreamChecksum() : null;
  const ids = new Map();
  const nodes = [];
  let deadline = now() + budgetMs;
  let discoveredEntries = 0;

  const sliceExpired = () => now() >= deadline;
  const checkpoint = async () => {
    throwIfAborted(signal);
    await yieldToMain();
    throwIfAborted(signal);
    deadline = now() + budgetMs;
  };

  const encodeValue = source => {
    if (source === undefined) return {type: SPECIAL_VALUE, value: "undefined"};
    if (typeof source === "number") {
      if (Number.isNaN(source)) return {type: SPECIAL_VALUE, value: "nan"};
      if (source === Infinity) return {type: SPECIAL_VALUE, value: "infinity"};
      if (source === -Infinity) return {type: SPECIAL_VALUE, value: "-infinity"};
      if (Object.is(source, -0)) return {type: SPECIAL_VALUE, value: "-0"};
      return source;
    }
    if (typeof source === "bigint") return {type: SPECIAL_VALUE, value: "bigint", data: source.toString()};
    if (source === null || typeof source === "string" || typeof source === "boolean") return source;
    if (typeof source !== "object") throw graphError("worker_graph_value_unsupported", `Worker 图不支持 ${typeof source} 值`);
    let id = ids.get(source);
    if (id === undefined) {
      id = nodes.length;
      ids.set(source, id);
      nodes.push({id, source, kind: classifyNode(source)});
    }
    return {type: REFERENCE_VALUE, id};
  };

  throwIfAborted(signal);
  const root = encodeValue(value);
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index];
    const source = node.source;
    if (node.kind === "view") {
      node.buffer = encodeValue(source.buffer).id;
    } else if (node.kind === "object" || node.kind === "array") {
      let denseNumeric = node.kind === "array";
      let denseReferences = denseNumeric && packReferenceArrays && source.length >= recordUnits;
      let denseEntries = 0;
      for (const key in source) {
        if (!Object.prototype.hasOwnProperty.call(source, key)) continue;
        const item = source[key];
        if (denseNumeric || denseReferences) {
          const sequential = key === String(denseEntries++);
          denseNumeric = denseNumeric && sequential && typeof item === "number";
          denseReferences = denseReferences && sequential && item !== null && typeof item === "object";
        }
        if (typeof item !== "number") encodeValue(item);
        discoveredEntries += 1;
        if ((discoveredEntries & 127) === 0 && sliceExpired()) await checkpoint();
      }
      if ((denseNumeric || denseReferences) && denseEntries === source.length) {
        if (denseNumeric) node.kind = "numeric-array";
        else if (denseReferences) node.packedReferences = true;
      }
    } else if (node.kind === "map") {
      for (const [key, item] of source) {
        encodeValue(key);
        encodeValue(item);
        discoveredEntries += 1;
        if ((discoveredEntries & 127) === 0 && sliceExpired()) await checkpoint();
      }
    } else if (node.kind === "set") {
      for (const item of source) {
        encodeValue(item);
        discoveredEntries += 1;
        if ((discoveredEntries & 127) === 0 && sliceExpired()) await checkpoint();
      }
    }
  }
  report("discover", {nodes: nodes.length, entries: discoveredEntries});
  await checkpoint();

  let sequence = 0;
  let records = [];
  let units = 0;
  const makePacket = (transferables = [], done = false) => {
    throwIfAborted(signal);
    const packetSequence = sequence++;
    if (streamChecksum) updateStreamChecksumValue(streamChecksum, ["packet", packetSequence, done, records]);
    const message = {
      protocol: WORKER_GRAPH_STREAM_PROTOCOL,
      version: WORKER_GRAPH_STREAM_VERSION,
      streamId,
      sequence: packetSequence,
      records,
      done,
      ...(done && streamChecksum ? {checksum: finishStreamChecksum(streamChecksum)} : {})
    };
    records = [];
    units = 0;
    return {message, transferables};
  };
  const addRecord = (record, cost = 1) => {
    records.push(record);
    units += Math.max(1, cost);
  };

  let bufferTransfers = [];
  let bufferTransferBytes = 0;
  for (const node of nodes) {
    if (node.kind !== "buffer") continue;
    if (bufferChunkBytes && node.source.byteLength > bufferChunkBytes) {
      if (bufferTransfers.length || records.length) {
        yield makePacket(bufferTransfers);
        bufferTransfers = [];
        bufferTransferBytes = 0;
      }
      addRecord({type: "buffer-start", id: node.id, byteLength: node.source.byteLength});
      yield makePacket();
      for (let offset = 0; offset < node.source.byteLength; offset += bufferChunkBytes) {
        const buffer = node.source.slice(offset, Math.min(node.source.byteLength, offset + bufferChunkBytes));
        addRecord({type: "buffer-chunk", id: node.id, offset, buffer});
        yield makePacket([buffer]);
        if (sliceExpired()) await checkpoint();
      }
    } else {
      const buffer = await copyArrayBuffer(node.source, sliceBytes, sliceExpired, checkpoint);
      addRecord({type: "buffer", id: node.id, buffer});
      bufferTransfers.push(buffer);
      bufferTransferBytes += buffer.byteLength;
      if (bufferTransfers.length >= 64 || bufferTransferBytes >= bufferPacketBytes || units >= packetUnits) {
        yield makePacket(bufferTransfers);
        bufferTransfers = [];
        bufferTransferBytes = 0;
      }
    }
    if (sliceExpired()) await checkpoint();
  }
  if (bufferTransfers.length || records.length) yield makePacket(bufferTransfers);

  const numericBatchValues = Math.max(1024, Number(options.numericBatchValues) || DEFAULT_NUMERIC_BATCH_VALUES);
  let numericBatch = [];
  let numericValues = 0;
  for (const node of nodes) {
    if (node.kind !== "numeric-array") continue;
    if (numericBatch.length && numericValues + node.source.length > numericBatchValues) {
      const packed = await packNumericArrays(numericBatch, sliceExpired, checkpoint);
      addRecord(packed.record, numericBatch.length);
      yield makePacket([packed.buffer]);
      numericBatch = [];
      numericValues = 0;
    }
    numericBatch.push(node);
    numericValues += node.source.length;
    if (numericValues >= numericBatchValues || numericBatch.length >= packetUnits) {
      const packed = await packNumericArrays(numericBatch, sliceExpired, checkpoint);
      addRecord(packed.record, numericBatch.length);
      yield makePacket([packed.buffer]);
      numericBatch = [];
      numericValues = 0;
    }
    if (sliceExpired()) await checkpoint();
  }
  if (numericBatch.length) {
    const packed = await packNumericArrays(numericBatch, sliceExpired, checkpoint);
    addRecord(packed.record, numericBatch.length);
    yield makePacket([packed.buffer]);
  }

  for (const node of nodes) {
    if (node.kind === "buffer" || node.kind === "view" || node.kind === "numeric-array") continue;
    addRecord(createDefinitionRecord(node));
    if (units >= packetUnits) yield makePacket();
    if (sliceExpired()) await checkpoint();
  }
  for (const node of nodes) {
    if (node.kind !== "view") continue;
    addRecord(createViewRecord(node));
    if (units >= packetUnits) yield makePacket();
    if (sliceExpired()) await checkpoint();
  }
  if (records.length) yield makePacket();
  report("definitions", {nodes: nodes.length});

  for (const node of nodes) {
    const source = node.source;
    if (node.packedReferences) {
      // 连续的对象数组只传引用编号，保留别名和循环引用。
      for (let start = 0; start < source.length;) {
        const count = Math.min(recordUnits, source.length - start);
        const references = new Uint32Array(count);
        for (let index = 0; index < count; index++) {
          const reference = ids.get(source[start + index]);
          if (reference === undefined) throw graphError("worker_graph_reference_missing", "Worker 图数组引用尚未定义");
          references[index] = reference;
        }
        addRecord({type: "array-references", id: node.id, start, references}, count);
        start += count;
        if (units >= packetUnits) yield makePacket();
        if (sliceExpired()) await checkpoint();
      }
    } else if (node.kind === "object" || node.kind === "array") {
      let entries = [];
      for (const key in source) {
        if (!Object.prototype.hasOwnProperty.call(source, key)) continue;
        entries.push([key, encodeValue(source[key])]);
        if (entries.length >= recordUnits) {
          addRecord({type: "properties", id: node.id, entries}, entries.length);
          entries = [];
          if (units >= packetUnits) yield makePacket();
          if (sliceExpired()) await checkpoint();
        }
      }
      if (entries.length) addRecord({type: "properties", id: node.id, entries}, entries.length);
    } else if (node.kind === "map") {
      let entries = [];
      for (const [key, item] of source) {
        entries.push([encodeValue(key), encodeValue(item)]);
        if (entries.length >= recordUnits) {
          addRecord({type: "map-entries", id: node.id, entries}, entries.length);
          entries = [];
          if (units >= packetUnits) yield makePacket();
          if (sliceExpired()) await checkpoint();
        }
      }
      if (entries.length) addRecord({type: "map-entries", id: node.id, entries}, entries.length);
    } else if (node.kind === "set") {
      let entries = [];
      for (const item of source) {
        entries.push(encodeValue(item));
        if (entries.length >= recordUnits) {
          addRecord({type: "set-values", id: node.id, entries}, entries.length);
          entries = [];
          if (units >= packetUnits) yield makePacket();
          if (sliceExpired()) await checkpoint();
        }
      }
      if (entries.length) addRecord({type: "set-values", id: node.id, entries}, entries.length);
    }
    if (units >= packetUnits) yield makePacket();
    if (sliceExpired()) await checkpoint();
  }
  throwIfAborted(signal);
  addRecord({type: "root", value: root});
  addRecord({type: "end", nodes: nodes.length, entries: discoveredEntries});
  yield makePacket([], true);
  report("complete", {nodes: nodes.length, entries: discoveredEntries, packets: sequence});
}

export function createWorkerGraphDecoder(options = {}) {
  const expectedStreamId = options.streamId === undefined ? null : String(options.streamId);
  const nodes = new Map();
  const bufferProgress = new Map();
  let streamId = expectedStreamId;
  let nextSequence = 0;
  let root;
  let rootReceived = false;
  let ended = false;
  let expectedNodes = null;
  let decodedEntries = 0;
  let failure = null;
  const streamChecksum = options.checksum === true ? createStreamChecksum() : null;
  let verifiedChecksum = null;

  return Object.freeze({
    push,
    finish,
    get complete() { return ended && !failure; },
    get checksum() { return verifiedChecksum; }
  });

  function push(packet) {
    if (failure) throw poisonedError(failure);
    try {
      assertPacket(packet);
      if (streamId === null) streamId = packet.streamId;
      if (packet.streamId !== streamId) throw graphError("worker_graph_stream_mismatch", "Worker 图数据流标识不匹配");
      if (packet.sequence !== nextSequence) throw graphError("worker_graph_sequence_invalid", "Worker 图数据包乱序或缺失");
      nextSequence += 1;
      if (ended) throw graphError("worker_graph_already_complete", "Worker 图数据流已结束");
      if (streamChecksum) {
        updateStreamChecksumValue(streamChecksum, ["packet", packet.sequence, packet.done, packet.records]);
        if (packet.done) {
          const actual = finishStreamChecksum(streamChecksum);
          if (!isStreamChecksum(packet.checksum) || packet.checksum !== actual) {
            throw graphError("worker_graph_checksum_invalid", "Worker 图数据流 checksum 不一致");
          }
          verifiedChecksum = actual;
        } else if (packet.checksum !== undefined) {
          throw graphError("worker_graph_checksum_invalid", "Worker 图数据流 checksum 出现时机无效");
        }
      }
      for (let index = 0; index < packet.records.length; index += 1) {
        const record = packet.records[index];
        if (record?.type === "end" && index !== packet.records.length - 1) {
          throw graphError("worker_graph_end_not_last", "Worker 图 end 必须是最后一条记录");
        }
        applyRecord(record);
      }
      if (packet.done && !ended) throw graphError("worker_graph_end_missing", "Worker 图结束包缺少 end 记录");
      if (!packet.done && ended) throw graphError("worker_graph_done_flag_missing", "Worker 图 end 记录缺少完成标记");
      return ended;
    } catch (error) {
      failure = error;
      throw error;
    }
  }

  function finish() {
    if (failure) throw poisonedError(failure);
    if (!ended || !rootReceived) throw graphError("worker_graph_incomplete", "Worker 图数据流尚未完整接收");
    if (expectedNodes !== null && nodes.size !== expectedNodes) {
      throw graphError("worker_graph_node_count_invalid", "Worker 图节点数量不匹配");
    }
    if ([...bufferProgress].some(([id, offset]) => offset !== getNode(id).byteLength)) {
      throw graphError("worker_graph_buffer_incomplete", "Worker 图分片 buffer 尚未完整接收");
    }
    return root;
  }

  function applyRecord(record) {
    if (!record || typeof record !== "object") throw graphError("worker_graph_record_invalid", "Worker 图记录必须是对象");
    if (record.type === "buffer") {
      defineNode(record.id, assertArrayBuffer(record.buffer));
      return;
    }
    if (record.type === "buffer-start") {
      const id = assertId(record.id);
      const buffer = new ArrayBuffer(assertLength(record.byteLength));
      defineNode(id, buffer);
      bufferProgress.set(id, 0);
      return;
    }
    if (record.type === "buffer-chunk") {
      const id = assertId(record.id);
      const target = getNode(id);
      const source = assertArrayBuffer(record.buffer);
      const offset = assertLength(record.offset);
      if (!(target instanceof ArrayBuffer) || !bufferProgress.has(id) || bufferProgress.get(id) !== offset || offset + source.byteLength > target.byteLength) {
        throw graphError("worker_graph_buffer_chunk_invalid", "Worker 图 buffer 分片顺序或长度无效");
      }
      new Uint8Array(target, offset, source.byteLength).set(new Uint8Array(source));
      bufferProgress.set(id, offset + source.byteLength);
      return;
    }
    if (record.type === "object") {
      defineNode(record.id, record.prototype === "null" ? Object.create(null) : {});
      return;
    }
    if (record.type === "array") {
      defineNode(record.id, new Array(assertLength(record.length)));
      return;
    }
    if (record.type === "map") {
      defineNode(record.id, new Map());
      return;
    }
    if (record.type === "set") {
      defineNode(record.id, new Set());
      return;
    }
    if (record.type === "date") {
      defineNode(record.id, new Date(Number(record.value)));
      return;
    }
    if (record.type === "regexp") {
      const value = new RegExp(String(record.source || ""), String(record.flags || ""));
      value.lastIndex = Number(record.lastIndex) || 0;
      defineNode(record.id, value);
      return;
    }
    if (record.type === "view") {
      const buffer = getNode(record.buffer);
      if (!(buffer instanceof ArrayBuffer)) throw graphError("worker_graph_view_buffer_invalid", "Worker 图视图缺少 ArrayBuffer");
      if (bufferProgress.has(record.buffer) && bufferProgress.get(record.buffer) !== buffer.byteLength) {
        throw graphError("worker_graph_buffer_incomplete", "Worker 图视图引用的分片 buffer 尚未完整接收");
      }
      defineNode(record.id, createView(record, buffer));
      return;
    }
    if (record.type === "numeric-arrays") {
      const buffer = assertArrayBuffer(record.buffer);
      const entries = record.entries;
      if (!Array.isArray(entries) || entries.length % 3 !== 0) {
        throw graphError("worker_graph_numeric_arrays_invalid", "Worker 图数值数组索引无效");
      }
      const values = new Float64Array(buffer);
      for (let index = 0; index < entries.length; index += 3) {
        const id = assertId(entries[index]);
        const offset = assertLength(entries[index + 1]);
        const length = assertLength(entries[index + 2]);
        if (offset + length > values.length) throw graphError("worker_graph_numeric_arrays_invalid", "Worker 图数值数组越界");
        const target = new Array(length);
        for (let item = 0; item < length; item += 1) target[item] = values[offset + item];
        defineNode(id, target);
        decodedEntries += length;
      }
      return;
    }
    if (record.type === "array-references") {
      const target = getNode(record.id);
      const start = assertLength(record.start);
      const references = record.references;
      if (!Array.isArray(target) || !(references instanceof Uint32Array) || start + references.length > target.length) {
        throw graphError("worker_graph_array_references_invalid", "Worker 图数组引用范围无效");
      }
      for (let index = 0; index < references.length; index++) target[start + index] = getNode(references[index]);
      decodedEntries += references.length;
      return;
    }
    if (record.type === "properties") {
      const target = getNode(record.id);
      if (!Array.isArray(record.entries)) throw graphError("worker_graph_entries_invalid", "Worker 图属性记录无效");
      for (const entry of record.entries) {
        if (!Array.isArray(entry) || entry.length !== 2) throw graphError("worker_graph_entry_invalid", "Worker 图属性项无效");
        defineEnumerableProperty(target, String(entry[0]), decodeValue(entry[1]));
      }
      decodedEntries += record.entries.length;
      return;
    }
    if (record.type === "map-entries") {
      const target = getNode(record.id);
      if (!(target instanceof Map) || !Array.isArray(record.entries)) throw graphError("worker_graph_entries_invalid", "Worker 图 Map 记录无效");
      for (const entry of record.entries) {
        if (!Array.isArray(entry) || entry.length !== 2) throw graphError("worker_graph_entry_invalid", "Worker 图 Map 项无效");
        target.set(decodeValue(entry[0]), decodeValue(entry[1]));
      }
      decodedEntries += record.entries.length;
      return;
    }
    if (record.type === "set-values") {
      const target = getNode(record.id);
      if (!(target instanceof Set) || !Array.isArray(record.entries)) throw graphError("worker_graph_entries_invalid", "Worker 图 Set 记录无效");
      for (const entry of record.entries) target.add(decodeValue(entry));
      decodedEntries += record.entries.length;
      return;
    }
    if (record.type === "root") {
      if (rootReceived) throw graphError("worker_graph_root_duplicate", "Worker 图根记录重复");
      root = decodeValue(record.value);
      rootReceived = true;
      return;
    }
    if (record.type === "end") {
      if (ended) throw graphError("worker_graph_end_duplicate", "Worker 图结束记录重复");
      if (!rootReceived) throw graphError("worker_graph_root_missing", "Worker 图必须在 end 前提供根记录");
      expectedNodes = assertLength(record.nodes);
      if (assertLength(record.entries) !== decodedEntries) {
        throw graphError("worker_graph_entry_count_invalid", "Worker 图条目数量不匹配");
      }
      ended = true;
      return;
    }
    throw graphError("worker_graph_record_type_invalid", `未知 Worker 图记录 ${record.type}`);
  }

  function defineNode(id, value) {
    id = assertId(id);
    if (nodes.has(id)) throw graphError("worker_graph_node_duplicate", "Worker 图节点重复");
    nodes.set(id, value);
  }

  function getNode(id) {
    id = assertId(id);
    if (!nodes.has(id)) throw graphError("worker_graph_reference_missing", `Worker 图引用 ${id} 尚未定义`);
    return nodes.get(id);
  }

  function decodeValue(value) {
    if (!value || typeof value !== "object") return value;
    if (value.type === REFERENCE_VALUE) return getNode(value.id);
    if (value.type !== SPECIAL_VALUE) throw graphError("worker_graph_encoded_value_invalid", "Worker 图编码值无效");
    if (value.value === "undefined") return undefined;
    if (value.value === "nan") return NaN;
    if (value.value === "infinity") return Infinity;
    if (value.value === "-infinity") return -Infinity;
    if (value.value === "-0") return -0;
    if (value.value === "bigint") return BigInt(String(value.data));
    throw graphError("worker_graph_special_value_invalid", "Worker 图特殊值无效");
  }
}

export async function cloneWorkerGraphByPackets(value, options = {}) {
  const decoder = createWorkerGraphDecoder({streamId: options.streamId});
  const packetStats = [];
  for await (const packet of encodeWorkerGraph(value, options)) {
    const startedAt = now();
    const cloned = structuredClone(packet.message, packet.transferables.length ? {transfer: packet.transferables} : undefined);
    decoder.push(cloned);
    packetStats.push({records: packet.message.records.length, durationMs: now() - startedAt});
  }
  return {value: decoder.finish(), packetStats};
}

function classifyNode(value) {
  if (value instanceof ArrayBuffer) return "buffer";
  if (typeof SharedArrayBuffer !== "undefined" && value instanceof SharedArrayBuffer) {
    throw graphError("worker_graph_shared_buffer_unsupported", "Worker 图不支持 SharedArrayBuffer");
  }
  if (ArrayBuffer.isView(value)) return "view";
  if (Array.isArray(value)) return "array";
  if (value instanceof Map) return "map";
  if (value instanceof Set) return "set";
  if (value instanceof Date) return "date";
  if (value instanceof RegExp) return "regexp";
  const prototype = Object.getPrototypeOf(value);
  if (prototype === null || prototype === Object.prototype) return "object";
  throw graphError("worker_graph_prototype_unsupported", `Worker 图不支持 ${prototype?.constructor?.name || "unknown"} 原型`);
}

function createDefinitionRecord(node) {
  if (node.kind === "object") {
    return {type: "object", id: node.id, prototype: Object.getPrototypeOf(node.source) === null ? "null" : "object"};
  }
  if (node.kind === "array") return {type: "array", id: node.id, length: node.source.length};
  if (node.kind === "map") return {type: "map", id: node.id};
  if (node.kind === "set") return {type: "set", id: node.id};
  if (node.kind === "date") return {type: "date", id: node.id, value: node.source.getTime()};
  if (node.kind === "regexp") {
    return {type: "regexp", id: node.id, source: node.source.source, flags: node.source.flags, lastIndex: node.source.lastIndex};
  }
  throw graphError("worker_graph_definition_invalid", `无法定义 Worker 图节点 ${node.kind}`);
}

function createViewRecord(node) {
  const source = node.source;
  if (source instanceof DataView) {
    return {type: "view", id: node.id, constructor: "DataView", buffer: node.buffer, byteOffset: source.byteOffset, byteLength: source.byteLength};
  }
  const constructorName = source.constructor?.name;
  assertTypedArrayConstructor(constructorName);
  return {type: "view", id: node.id, constructor: constructorName, buffer: node.buffer, byteOffset: source.byteOffset, length: source.length};
}

function createView(record, buffer) {
  const byteOffset = assertLength(record.byteOffset);
  if (record.constructor === "DataView") return new DataView(buffer, byteOffset, assertLength(record.byteLength));
  const Constructor = assertTypedArrayConstructor(record.constructor);
  return new Constructor(buffer, byteOffset, assertLength(record.length));
}

function assertTypedArrayConstructor(name) {
  const constructors = {
    Int8Array,
    Uint8Array,
    Uint8ClampedArray,
    Int16Array,
    Uint16Array,
    Int32Array,
    Uint32Array,
    Float32Array,
    Float64Array,
    ...(typeof BigInt64Array === "function" ? {BigInt64Array} : {}),
    ...(typeof BigUint64Array === "function" ? {BigUint64Array} : {})
  };
  const Constructor = constructors[String(name || "")];
  if (!Constructor) throw graphError("worker_graph_view_constructor_invalid", `Worker 图视图类型 ${name} 不受支持`);
  return Constructor;
}

async function copyArrayBuffer(source, sliceBytes, sliceExpired, checkpoint) {
  const output = new ArrayBuffer(source.byteLength);
  const input = new Uint8Array(source);
  const target = new Uint8Array(output);
  for (let offset = 0; offset < input.length; offset += sliceBytes) {
    target.set(input.subarray(offset, Math.min(input.length, offset + sliceBytes)), offset);
    if (sliceExpired()) await checkpoint();
  }
  return output;
}

async function packNumericArrays(nodes, sliceExpired, checkpoint) {
  const entries = [];
  const total = nodes.reduce((sum, node) => sum + node.source.length, 0);
  const values = new Float64Array(total);
  let offset = 0;
  for (const node of nodes) {
    entries.push(node.id, offset, node.source.length);
    for (let index = 0; index < node.source.length; index += 1) {
      values[offset + index] = node.source[index];
      if ((index & 2047) === 2047 && sliceExpired()) await checkpoint();
    }
    offset += node.source.length;
    if (sliceExpired()) await checkpoint();
  }
  return {record: {type: "numeric-arrays", entries, buffer: values.buffer}, buffer: values.buffer};
}

function defineEnumerableProperty(target, key, value) {
  Object.defineProperty(target, key, {value, enumerable: true, configurable: true, writable: true});
}

function assertPacket(packet) {
  if (!packet || typeof packet !== "object") throw graphError("worker_graph_packet_invalid", "Worker 图数据包必须是对象");
  if (packet.protocol !== WORKER_GRAPH_STREAM_PROTOCOL || packet.version !== WORKER_GRAPH_STREAM_VERSION) {
    throw graphError("worker_graph_version_mismatch", "Worker 图数据流版本不匹配");
  }
  if (!packet.streamId || !Number.isSafeInteger(packet.sequence) || packet.sequence < 0 || !Array.isArray(packet.records) || typeof packet.done !== "boolean") {
    throw graphError("worker_graph_packet_invalid", "Worker 图数据包字段无效");
  }
}

function createStreamChecksum() {
  return {hash: STREAM_CHECKSUM_OFFSET, mix: STREAM_CHECKSUM_MIX_OFFSET};
}

function updateStreamChecksumValue(state, value) {
  if (value === null) return updateStreamChecksumText(state, "null;");
  const type = typeof value;
  if (type === "undefined") return updateStreamChecksumText(state, "undefined;");
  if (type === "string") return updateStreamChecksumText(state, `string:${value.length}:${value};`);
  if (type === "boolean") return updateStreamChecksumText(state, value ? "true;" : "false;");
  if (type === "number") {
    if (Number.isNaN(value)) return updateStreamChecksumText(state, "number:nan;");
    if (value === Infinity) return updateStreamChecksumText(state, "number:infinity;");
    if (value === -Infinity) return updateStreamChecksumText(state, "number:-infinity;");
    if (Object.is(value, -0)) return updateStreamChecksumText(state, "number:-0;");
    return updateStreamChecksumText(state, `number:${value};`);
  }
  if (type === "bigint") return updateStreamChecksumText(state, `bigint:${value};`);
  if (value instanceof ArrayBuffer) {
    updateStreamChecksumText(state, `buffer:${value.byteLength}:`);
    updateStreamChecksumBytes(state, new Uint8Array(value));
    return updateStreamChecksumText(state, ";");
  }
  if (ArrayBuffer.isView(value)) {
    updateStreamChecksumText(state, `view:${value.constructor.name}:${value.byteLength}:`);
    updateStreamChecksumBytes(state, new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
    return updateStreamChecksumText(state, ";");
  }
  if (Array.isArray(value)) {
    updateStreamChecksumText(state, `array:${value.length}:`);
    for (const item of value) updateStreamChecksumValue(state, item);
    return updateStreamChecksumText(state, ";");
  }
  if (!value || type !== "object") throw graphError("worker_graph_checksum_value_invalid", "Worker 图 checksum 值无效");
  const keys = Object.keys(value).sort();
  updateStreamChecksumText(state, `object:${keys.length}:`);
  for (const key of keys) {
    updateStreamChecksumText(state, `key:${key.length}:${key}:`);
    updateStreamChecksumValue(state, value[key]);
  }
  updateStreamChecksumText(state, ";");
}

function updateStreamChecksumText(state, value) {
  // 按 UTF-16 低字节、高字节的原顺序累积，避免每个字节来回写两个对象属性。
  let {hash, mix} = state;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    const low = code & 0xff;
    const high = code >>> 8;
    hash = Math.imul(Math.imul(hash ^ low, STREAM_CHECKSUM_PRIME) ^ high, STREAM_CHECKSUM_PRIME);
    mix = Math.imul(Math.imul(mix ^ low, STREAM_CHECKSUM_MIX_PRIME) ^ high, STREAM_CHECKSUM_MIX_PRIME);
  }
  state.hash = hash >>> 0;
  state.mix = mix >>> 0;
}

function updateStreamChecksumBytes(state, bytes) {
  let {hash, mix} = state;
  for (let index = 0; index < bytes.length; index += 1) {
    hash = Math.imul(hash ^ bytes[index], STREAM_CHECKSUM_PRIME);
    mix = Math.imul(mix ^ bytes[index], STREAM_CHECKSUM_MIX_PRIME);
  }
  state.hash = hash >>> 0;
  state.mix = mix >>> 0;
}


function finishStreamChecksum(state) {
  return `s1:${(state.hash >>> 0).toString(16).padStart(8, "0")}${(state.mix >>> 0).toString(16).padStart(8, "0")}`;
}

function isStreamChecksum(value) {
  return typeof value === "string" && /^s1:[0-9a-f]{16}$/u.test(value);
}

function poisonedError(cause) {
  const error = graphError("worker_graph_decoder_poisoned", "Worker 图解码器已因先前错误失效");
  error.cause = cause;
  return error;
}

function assertArrayBuffer(value) {
  if (!(value instanceof ArrayBuffer)) throw graphError("worker_graph_buffer_invalid", "Worker 图 buffer 记录无效");
  return value;
}

function assertId(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw graphError("worker_graph_id_invalid", "Worker 图节点 ID 无效");
  return value;
}

function assertLength(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw graphError("worker_graph_length_invalid", "Worker 图长度无效");
  return value;
}

function throwIfAborted(signal) {
  if (!signal?.aborted) return;
  throw new DOMException(String(signal.reason || "Worker 图数据流已取消"), "AbortError");
}

function graphError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function createStreamId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function defaultYield() {
  if (typeof globalThis.scheduler?.yield === "function") return globalThis.scheduler.yield();
  return new Promise(resolve => setTimeout(resolve, 0));
}

function now() {
  return globalThis.performance?.now?.() ?? Date.now();
}
