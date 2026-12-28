import {stableHash} from "../generator/random.js";
import {routeAdministrativePriority} from "../generator/settlements.js";

// Grid 和 Pack 的省界可以不同。两层分别以自己的归属列为准，不沿映射扩张写入范围。
export function provinceDeletionTargets(map, ids) {
  const targets = new Set(ids);
  const grid = matchingCells(map.grid?.cells?.province, targets);
  const pack = matchingCells(map.pack?.cells?.province, targets);
  const cities = [], burgs = [];
  const relatedBurgIds = new Set();
  for (const id of ids) {
    for (const province of [map.politics?.provinces?.[id], map.pack?.provinces?.[id]]) {
      if (Number(province?.burg) > 0) relatedBurgIds.add(Number(province.burg));
    }
  }
  // 旧城镇可能缺归属列，仍要按省会指针或配对记录释放角色。已有其他归属的记录不动。
  const records = map.pack?.burgs || [];
  for (const [i, city] of (map.settlements?.cities || []).entries()) {
    if (!city || city.removed) continue;
    const burgId = Number(city.burgId);
    if (targets.has(Number(city.province))) {
      cities.push(i);
      if (burgId > 0) relatedBurgIds.add(burgId);
    } else if (!Number(city.province) && city.provincial
      && (relatedBurgIds.has(burgId) || targets.has(Number(records[burgId]?.province)))) cities.push(i);
  }
  for (const [i, burg] of records.entries()) {
    if (!burg || burg.removed) continue;
    if (targets.has(Number(burg.province)) || (!Number(burg.province) && burg.provincial && relatedBurgIds.has(i))) burgs.push(i);
  }
  const links = provinceLinks(map, targets, cities);
  return {grid, pack, cities, burgs, links};
}

// 主表与镜像可能共享行，也可能独立且顺序不同。按实际行写入，预检按逻辑对象计数。
function provinceLinks(map, targets, cities) {
  const cityRows = map.settlements?.cities || [];
  const affected = new Set(cities.map(i => Number(cityRows[i].id)));
  const byCity = affected.size ? new Map(cityRows.filter(c => c && !c.removed).map(c => [Number(c.id), c])) : null;
  const routes = new Set(), markers = new Set(), edits = [];
  const roles = new Map();
  for (const section of ["settlements", "pack"]) {
    for (const [index, route] of (map[section]?.routes || []).entries()) {
      if (!route || route.removed) continue;
      const id = Number(route.id ?? route.i ?? index);
      const fromId = Number(route.from ?? -1), toId = Number(route.to ?? -1);
      const fromLost = affected.has(fromId) && (route.fromProvincial || byCity.get(fromId)?.provincial);
      const toLost = affected.has(toId) && (route.toProvincial || byCity.get(toId)?.provincial);
      if ((fromLost || toLost) && !roles.has(id)) {
        const from = byCity.get(fromId), to = byCity.get(toId);
        const fromProvincial = !fromLost && Boolean(from?.provincial);
        const toProvincial = !toLost && Boolean(to?.provincial);
        roles.set(id, {fromProvincial, toProvincial,
          administrativePriority: routeAdministrativePriority(from, to, fromProvincial, toProvincial)});
      }
      const clearProvince = targets.has(Number(route.province));
      if (!clearProvince && !roles.has(id)) continue;
      routes.add(id);
      edits.push({section, table: "routes", index, next: {...roles.get(id), ...(clearProvince && {province: 0})}});
    }
  }
  for (const section of ["markers", "pack"]) {
    for (const [index, marker] of (map[section]?.markers || []).entries()) {
      if (!marker || marker.removed || !targets.has(Number(marker.data?.province))) continue;
      markers.add(Number(marker.id ?? marker.i ?? index));
      edits.push({section, table: "markers", index, nested: "data", next: {province: 0}});
    }
  }
  return {routes, markers, edits};
}

function matchingCells(column, targets) {
  const cells = [];
  for (let i = 0; i < (column?.length || 0); i++) if (targets.has(Number(column[i]))) cells.push(i);
  return cells;
}

export function planProvinceDeletion(map, id) {
  const {grid, pack, cities, burgs, links} = provinceDeletionTargets(map, [id]);
  const rows = {"grid.cells.province": grid, "pack.cells.province": pack};
  const fields = [];
  const changes = [];
  // 只保存会写入的字段，撤销时重新定位行，以兼容后续命令替换整张表的情况。
  function patch(section, table, index, next, nested) {
    const record = deletionRecord(map, section, table, index, nested);
    if (!record) return;
    const before = {};
    for (const key of Object.keys(next)) {
      if (Object.hasOwn(record, key)) before[key] = record[key];
    }
    changes.push({section, table, index, before, next, nested});
    const path = table ? section + "." + table : section;
    if (!table) fields.push(...Object.keys(next).map(key => path + "." + key));
    else if (index === null) fields.push(nested ? path + "." + nested : path);
    else (rows[path] ??= []).push(index);
  }
  for (const {section, table, index, next, nested} of links.edits) patch(section, table, index, next, nested);
  for (const [section, table, indices] of [["settlements", "cities", cities], ["pack", "burgs", burgs]]) {
    for (const index of indices) {
      const item = map[section][table][index];
      const next = {};
      if (Number(item.province) === id) next.province = 0;
      if (item.provincial) next.provincial = false;
      patch(section, table, index, next);
    }
  }
  const withoutTarget = list => list.filter(value => Number(value) !== id);
  for (const section of ["politics", "pack"]) {
    const provinces = map[section]?.provinces || [];
    patch(section, "provinces", id, {
      removed: true, burg: 0, cells: 0, area: 0, burgs: 0, rural: 0, urban: 0, neighbors: [], pole: null
    });
    for (const [i, item] of provinces.entries()) {
      if (!item || i === id || item.removed || !Array.isArray(item.neighbors)) continue;
      if (item.neighbors.some(n => Number(n) === id)) patch(section, "provinces", i, {neighbors: withoutTarget(item.neighbors)});
    }
    for (const [i, state] of (map[section]?.states || []).entries()) {
      if (Array.isArray(state?.provinces) && state.provinces.some(n => Number(n) === id)) {
        patch(section, "states", i, {provinces: withoutTarget(state.provinces)});
      }
    }
  }
  const provinces = map.politics?.provinces || map.pack.provinces;
  const active = provinces.filter((p, i) => p && i > 0 && i !== id && !p.removed);
  for (const [section, key] of [["politics", "metadata"], ["pack", "politicsMetadata"]]) {
    const meta = map[section]?.[key];
    if (!meta) continue;
    const next = {provinces: active.length};
    if (Array.isArray(meta.provinceNames)) {
      // 历史摘要可能使用简称或全称，保留其它省份原来的显示方式。
      const names = [...meta.provinceNames];
      const index = names.length === active.length + 1
        ? provinces.slice(1, id).filter(p => p && !p.removed).length
        : names.findIndex(name => name === provinces[id].fullName || name === provinces[id].name);
      if (index >= 0) names.splice(index, 1);
      next.provinceNames = names;
    }
    patch(section, key, null, next);
  }
  if (map.settlements?.metadata && cities.length) {
    const provincialCapitals = map.settlements.cities.filter(c => c && !c.removed && c.provincial).length
      - cities.filter(i => map.settlements.cities[i].provincial).length;
    patch("settlements", "metadata", null, {provincialCapitals});
  }
  let summaryEconomy = map.summary?.economy;
  if (Number(map.pack?.provinces?.[id]?.resourcePotential) > 0) {
    const provincesWithResources = map.pack.provinces.filter(p => p && !p.removed && Number(p.i ?? p.id) !== id && p.resourcePotential > 0).length;
    for (const [section, table, key] of [["pack", "metadata", "markerResourceEconomy"],
      ["economy", "metadata", "markerEconomy"], ["summary", "economy", "markerEconomy"]]) {
      const meta = map[section]?.[table]?.[key];
      if (!meta || !Object.hasOwn(meta, "provincesWithResources")) continue;
      patch(section, table, null, {provincesWithResources}, key);
      if (section === "summary") summaryEconomy = {...summaryEconomy, [key]: {...meta, provincesWithResources}};
    }
  }
  if (map.summary?.politics) {
    const {checksum, ...payload} = map.summary;
    const politics = {provinceCount: active.length};
    const sample = payload.politics.provinces;
    if (sample?.includes(id)) politics.provinces = sample.map(value => value === id ? 0 : value);
    patch("summary", "politics", null, politics);
    if (checksum !== undefined) {
      const next = stableHash(JSON.stringify({...payload, politics: {...payload.politics, ...politics}, economy: summaryEconomy}));
      patch("summary", null, null, {checksum: next});
      patch("metadata", null, null, {checksum: next});
    }
  }
  if (map.regenerationLocks) fields.push("regenerationLocks");
  return {id, grid, pack, cities, changes, rows, fields};
}

function deletionRecord(map, section, table, index, nested) {
  const parent = table ? map[section]?.[table] : map[section];
  const row = index === null ? parent : parent?.[index];
  return nested ? row?.[nested] : row;
}

export function writeProvinceDeletion(map, plan, undo) {
  for (const [section, cells] of [["grid", plan.grid], ["pack", plan.pack]]) {
    for (const cell of cells) map[section].cells.province[cell] = undo ? plan.id : 0;
  }
  for (const {section, table, index, before, next, nested} of plan.changes) {
    const item = deletionRecord(map, section, table, index, nested);
    const values = undo ? before : next;
    for (const key of Object.keys(next)) {
      if (!Object.hasOwn(values, key)) delete item[key];
      else item[key] = Array.isArray(values[key]) || ArrayBuffer.isView(values[key]) ? values[key].slice() : values[key];
    }
  }
}
