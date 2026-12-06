import {isWorldPoint} from "../renderer/geometry.js";
import {sampleRiverCenterline} from "./river-centerline.js";
import {isNavigableRiverCell} from "./river-navigation.js";
import {riverShorePoints} from "./river-shores.js";

// A shared pack edge is the overlap. Merely crossing a river or touching one of its cells does not change a route.
export const ROUTE_RIVER_MAX_OFFSET = 24;
const maxOffsetSquared = ROUTE_RIVER_MAX_OFFSET ** 2;
const indexes = new WeakMap();

export function invalidateRouteRiverPaths(map) {
  indexes.delete(map);
}

export function routeRiverPaths(map, route) {
  const cells = map?.pack?.cells;
  const rivers = map?.rivers?.rivers;
  const packCells = route.packCells;
  if (!cells?.r || !cells.fl || !cells.p || !rivers?.length || packCells?.length !== route.points.length) return null;
  let index = indexes.get(map);
  if (index?.rivers !== rivers || index.cells !== cells || index.ids !== cells.r || index.flux !== cells.fl) {
    index = createRiverIndex(map, cells, rivers);
    indexes.set(map, index);
  }
  const cached = index.routes.get(route);
  if (cached?.points === route.points && cached.packCells === packCells) return cached.sections;

  let sections = null;
  for (let step = 0; step < packCells.length - 1; step++) {
    const from = packCells[step], to = packCells[step + 1];
    const edge = index.edges.get(edgeKey(from, to, index.stride));
    if (!edge) continue;
    const points = readRiverEdge(map, cells, index.centerlines, edge, from);
    const start = route.points[step], end = route.points[step + 1];
    if (!points || !isWorldPoint(start) || !isWorldPoint(end)) continue;
    const offset = Math.min(maxOffsetSquared, pointDistanceSquared(start, end));
    if (pointDistanceSquared(start, points[0]) > offset || pointDistanceSquared(end, points.at(-1)) > offset ||
        points.some(point => distanceToLegSquared(point, start, end) > offset)) continue;
    sections ??= new Map();
    sections.set(step, points);
  }
  index.routes.set(route, {points: route.points, packCells, sections});
  return sections;
}

function createRiverIndex(map, cells, rivers) {
  const stride = cells.r.length + 1;
  const edges = new Map();
  const locks = new Set((map.regenerationLocks?.entries || []).filter(entry => entry?.kind === "river").map(entry => Number(entry.id)));
  for (const river of rivers) {
    if (!river || river.removed || !Array.isArray(river.points) || river.points.length < 2 || !river.cells?.length) continue;
    if (river.displayPolicy?.fragment === "hide-visual-only" && !locks.has(Number(river.id ?? river.i))) continue;
    for (let step = 0; step < river.cells.length - 1; step++) {
      const from = river.cells[step], to = river.cells[step + 1];
      if (from === to || !isNavigableRiverCell(cells, from) || !isNavigableRiverCell(cells, to)) continue;
      const key = edgeKey(from, to, stride);
      if (!edges.has(key) || Number(river.id ?? river.i) === Number(cells.r[from])) {
        edges.set(key, {river, step});
      }
    }
  }
  return {rivers, cells, ids: cells.r, flux: cells.fl, stride, edges, centerlines: new WeakMap(), routes: new WeakMap()};
}

function edgeKey(from, to, stride) {
  return Math.min(from, to) * stride + Math.max(from, to);
}

function readRiverEdge(map, cells, cache, {river, step}, from) {
  let centerline = cache.get(river);
  if (!centerline) {
    const {points} = sampleRiverCenterline(river, riverShorePoints(map, river));
    const stations = [];
    let previous = 0;
    for (const cell of river.cells) {
      const target = cells.p[cell];
      const station = isWorldPoint(target) && projectRiverStation(points, target, previous);
      stations.push(station);
      if (station) previous = station.position;
    }
    centerline = {points, stations};
    cache.set(river, centerline);
  }
  const {points, stations} = centerline;
  const start = stations[step], end = stations[step + 1];
  if (!start || !end || end.position <= start.position) return null;
  const segment = [start.point, ...points.slice(Math.floor(start.position) + 1, Math.ceil(end.position)), end.point];
  return from === river.cells[step] ? segment : segment.reverse();
}

function projectRiverStation(points, target, previous) {
  let best = null;
  let distance = maxOffsetSquared;
  let distancePastMatch = 0;
  // Project in downstream order and stop after the local reach, even if a later meander returns nearby.
  for (let index = Math.floor(previous); index + 1 < points.length; index++) {
    const a = points[index], b = points[index + 1];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const lengthSquared = dx * dx + dy * dy;
    if (!lengthSquared) continue;
    const along = Math.max(previous - index, 0, Math.min(1, ((target[0] - a[0]) * dx + (target[1] - a[1]) * dy) / lengthSquared));
    const x = a[0] + dx * along, y = a[1] + dy * along;
    const squared = (target[0] - x) ** 2 + (target[1] - y) ** 2;
    if (squared < distance) {
      best = {position: index + along, point: [x, y]};
      distance = squared;
      distancePastMatch = 0;
    } else if (best) {
      distancePastMatch += Math.sqrt(lengthSquared);
      if (distancePastMatch > ROUTE_RIVER_MAX_OFFSET) break;
    }
  }
  return best;
}

function distanceToLegSquared(point, start, end) {
  const dx = end[0] - start[0], dy = end[1] - start[1];
  const lengthSquared = dx * dx + dy * dy;
  const along = lengthSquared ? Math.max(0, Math.min(1, ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / lengthSquared)) : 0;
  return (point[0] - start[0] - along * dx) ** 2 + (point[1] - start[1] - along * dy) ** 2;
}

function pointDistanceSquared(a, b) {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
}
