// 同步脚本导出不能在调用中让出主线程。在大图换入时分段准备几何列。
// 随列释放，只保留一份已接入的缓存。超出预算或格式不匹配的列仍走通常的 JSON 编码。
let columns = new WeakMap();
let pending = new WeakMap();
const MAX_BYTES = 96 * 1024 * 1024;
const BLOCK_ROWS = 16384;

export async function prepareMapJsonGeometry(map, scheduler = globalThis.scheduler, signal = null) {
  if (signal?.aborted) return;
  if (!pending.has(map)) await stageMapJsonGeometry(map, scheduler, signal);
  if (signal?.aborted || !pending.has(map)) return;
  columns = pending.get(map);
  pending.delete(map);
}

// 提前到达的生成数据可以和画面准备并行处理。交接校验前，新列只跟随候选地图。
export async function stageMapJsonGeometry(map, scheduler = globalThis.scheduler, signal = null) {
  if (!(map?.grid?.cells?.i?.length >= 50000) || typeof scheduler?.yield !== "function" || signal?.aborted) return;
  const batch = pending = new WeakMap();
  const cache = new WeakMap();
  try {
    await prepareColumns(map, scheduler, cache, signal, batch);
    if (batch === pending && !signal?.aborted) batch.set(map, cache);
  } catch {
    // 预编码中断时仍可按实时内容导出。取消和换图事务由调用方处理。
  }
}

async function prepareColumns(map, scheduler, cache, signal, batch) {
  let bytes = 0;
  let deadline = performance.now() + 6;
  for (const section of [map.grid, map.pack]) {
    if (!section) continue;
    const {cells, vertices} = section;
    for (const rows of [vertices?.p, vertices?.c, vertices?.v, cells?.c, cells?.v, section.points ?? cells?.p]) {
      if (!Array.isArray(rows) || !rows.length || rows.toJSON || cache.has(rows)) continue;
      const Type = rows === vertices?.p || rows === section.points || rows === cells?.p ? Float64Array : Int32Array;
      const blocks = [];
      let text = "";
      for (let i = 0; i < rows.length; i += BLOCK_ROWS) {
        if (pending !== batch || signal?.aborted) return;
        const part = rows.slice(i, i + BLOCK_ROWS);
        const ends = new Uint32Array(part.length);
        let count = 0;
        for (let k = 0; k < part.length; k++) {
          const row = part[k];
          if (!Array.isArray(row) || row.toJSON || row.length > 256) return;
          ends[k] = count += row.length;
        }
        const data = new Type(count);
        let at = 0;
        for (const row of part) {
          data.set(row, at);
          at += row.length;
        }
        // 在异步阶段按导出时相同的行表示校验转换是否无损，包含从压缩档恢复的行。
        if (!matchesBlock(rows, i, ends, data)) return;
        const chunk = JSON.stringify(part);
        bytes += chunk.length + ends.byteLength + data.byteLength;
        if (bytes > MAX_BYTES) return;
        text += (i ? "," : "[") + chunk.slice(1, -1);
        blocks.push({ends, data});
        if (performance.now() >= deadline) {
          await scheduler.yield();
          deadline = performance.now() + 6;
        }
      }
      if (pending !== batch || signal?.aborted) return;
      cache.set(rows, {blocks, text: text + "]"});
    }
  }
}

export function currentGeometryJson(rows) {
  const record = columns.get(rows);
  if (!record || rows.toJSON) return null;
  // 编辑器允许原地修改甚至替换一行。逐值验证，不能以数组引用或版本代替内容。
  let index = 0;
  for (const {ends, data} of record.blocks) {
    if (!matchesBlock(rows, index, ends, data)) return null;
    index += ends.length;
  }
  return index === rows.length ? record.text : null;
}

function matchesBlock(rows, index, ends, data) {
  // 压缩档恢复的坐标和邻接行使用不同的数字表示。分开遍历，避免混合读取数百万个元素。
  let at = 0;
  if (data instanceof Float64Array) {
    for (let i = 0; i < ends.length; i++) {
      const row = rows[index++], end = ends[i];
      if (!Array.isArray(row) || row.toJSON || row.length !== end - at) return false;
      for (let j = 0; at < end; j++) {
        const value = row[j];
        if (!Number.isFinite(value) || value !== data[at++]) return false;
      }
    }
    return true;
  }
  for (let i = 0; i < ends.length; i++) {
    const row = rows[index++], end = ends[i];
    if (!Array.isArray(row) || row.toJSON || row.length !== end - at) return false;
    // 原值必须可由 Int32 精确表示，不能截断后再比较。
    for (let j = 0; at < end; j++) if (row[j] !== data[at++]) return false;
  }
  return true;
}
