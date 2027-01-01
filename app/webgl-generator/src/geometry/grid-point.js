// 同一套多边形与细分格查找用于地图拾取和城镇落点。
export function locateGridPoint(grid, x, y, bounds = grid.metadata) {
  const {columns, rows} = grid.metadata;
  if (!columns || !rows || !bounds?.graphWidth || !bounds?.graphHeight) return {cell: null, candidates: 0};
  const column = Math.max(0, Math.min(columns - 1, Math.floor(x / bounds.graphWidth * columns)));
  const row = Math.max(0, Math.min(rows - 1, Math.floor(y / bounds.graphHeight * rows)));
  const candidates = expandRefinedCandidateCells(grid, candidateCells(column, row, columns, rows));
  let cell = candidates.find(id => pointInGridCell(grid, id, x, y));
  let count = candidates.length;
  // 细分保留母格编号。边缘子格可能伸到隔两个母格的列，最近站点却在对岸。
  if (cell === undefined && grid.refinement?.children?.length) {
    const outer = expandRefinedCandidateCells(grid, candidateCells(column, row, columns, rows, 2));
    cell = outer.find(id => pointInGridCell(grid, id, x, y));
    count += outer.length;
  }
  return {cell: cell ?? nearestCandidateCell(grid, candidates, x, y), candidates: count};
}

// 排版会密集查询同一小片区域。先用母格内最近站点试探，只有真实多边形命中才可提前返回。
export function gridCellForLabel(grid, x, y, bounds = grid.metadata) {
  const {columns, rows} = grid.metadata;
  const col = Math.max(0, Math.min(columns - 1, Math.floor(x / bounds.graphWidth * columns)));
  const row = Math.max(0, Math.min(rows - 1, Math.floor(y / bounds.graphHeight * rows)));
  const mother = row * columns + col;
  const children = grid.refinement?.children?.[mother];
  let cell = children?.length ? nearestCandidateCell(grid, children, x, y) : mother;
  if (cell !== null && pointInGridCell(grid, cell, x, y)) return cell;
  // 细分后可沿邻接向目标逼近，避免每个字都展开多个母格。站点只带路，命中仍以多边形为准。
  for (let step = 0; step < 5; step++) {
    const neighbors = grid.cells?.c?.[cell];
    if (!neighbors?.length) break;
    for (const neighbor of neighbors) {
      if (pointInGridCell(grid, neighbor, x, y)) return neighbor;
    }
    if (!children?.length) break;
    const next = nearestCandidateCell(grid, neighbors, x, y, cell);
    if (next === cell) break;
    cell = next;
  }
  return locateGridPoint(grid, x, y, bounds).cell;
}

function nearestCandidateCell(grid, candidates, x, y, nearest = null) {
  const points = grid.points;
  const origin = nearest === null ? null : points?.[nearest];
  let distance = origin ? (origin[0] - x) ** 2 + (origin[1] - y) ** 2 : Infinity;
  for (const cell of candidates) {
    const point = points?.[cell];
    if (!point) continue;
    const next = (Number(point[0]) - x) ** 2 + (Number(point[1]) - y) ** 2;
    if (next >= distance) continue;
    nearest = cell;
    distance = next;
  }
  return nearest;
}

function expandRefinedCandidateCells(grid, sourceCandidates) {
  const children = grid?.refinement?.children;
  if (!children?.length) return sourceCandidates;
  const expanded = [];
  const seen = new Set();
  for (const mother of sourceCandidates) {
    const group = children[mother];
    const candidates = group?.length ? group : [mother];
    for (const value of candidates) {
      const cell = Number(value);
      if (!Number.isInteger(cell) || cell < 0 || seen.has(cell)) continue;
      seen.add(cell);
      expanded.push(cell);
    }
  }
  return expanded;
}

function candidateCells(column, row, columns, rows, radius = 1) {
  const cells = [];
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (radius > 1 && Math.max(Math.abs(dx), Math.abs(dy)) < radius) continue;
      const nextColumn = column + dx;
      const nextRow = row + dy;
      if (nextColumn < 0 || nextColumn >= columns || nextRow < 0 || nextRow >= rows) continue;
      cells.push(nextRow * columns + nextColumn);
    }
  }
  return cells;
}

export function pointInGridCell(grid, cell, x, y) {
  const vertexIds = grid?.cells?.v?.[cell];
  const vertices = grid?.vertices?.p;
  if (!vertexIds || vertexIds.length < 3 || !vertices) return false;
  let inside = false;
  let b = vertices[vertexIds[vertexIds.length - 1]];
  if (!b) return false;
  for (let index = 0; index < vertexIds.length; index++) {
    const a = vertices[vertexIds[index]];
    if (!a) return false;
    if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) {
      inside = !inside;
    }
    b = a;
  }
  return inside;
}
