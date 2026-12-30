// 同步脚本导出不能在调用中让出主线程。仅脚本异步换入大图时分段准备几何列。
// 随列释放，最多保留一张图，超出预算或格式不匹配的列仍走通常的 JSON 编码。
let columns = new WeakMap();
const MAX_BYTES = 96 * 1024 * 1024;
const BLOCK_ROWS = 16384;

export async function prepareMapJsonGeometry(map, scheduler = globalThis.scheduler) {
  if (!(map?.grid?.cells?.i?.length >= 50000) || typeof scheduler?.yield !== "function") return;
  const cache = columns = new WeakMap();
  try {
    await prepareColumns(map, scheduler, cache);
  } catch {
    // 地图已提交。预编码中断时仍可按实时内容导出，不能让换图回执误报失败。
    if (columns === cache) columns = new WeakMap();
  }
}

async function prepareColumns(map, scheduler, cache) {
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
        if (columns !== cache) return;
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
        for (const row of part) for (const number of row) {
          if (!Number.isFinite(number)) return;
          data[at] = number;
          if (data[at++] !== number) return;
        }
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
    let at = 0;
    for (let i = 0; i < ends.length; i++) {
      const row = rows[index++];
      if (!Array.isArray(row) || row.toJSON || row.length !== ends[i] - at) return null;
      for (let j = 0; j < row.length; j++) if (row[j] !== data[at++]) return null;
    }
  }
  return index === rows.length ? record.text : null;
}
