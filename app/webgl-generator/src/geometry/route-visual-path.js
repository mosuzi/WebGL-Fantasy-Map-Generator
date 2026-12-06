import {centripetalCatmullRomToBezier} from "./cubic-path.js";
import {routeWorldWidth} from "../renderer/line-width-projection.js";
import {isSeaRouteCurveClear, SEA_ROUTE_MAX_DETOUR, seaRouteAnchor, seaRouteDetour, seaRouteLegLength, seaRouteWater} from "./sea-route-water.js";
import {routeRiverPaths, ROUTE_RIVER_MAX_OFFSET} from "./route-river-path.js";

export const ROUTE_CURVE_MAX_OFFSET = 6;
export const ROUTE_CURVE_FINE_TOLERANCE = 0.075;
export const ROUTE_VISUAL_MAX_OFFSET = Math.max(ROUTE_RIVER_MAX_OFFSET, ROUTE_CURVE_MAX_OFFSET + SEA_ROUTE_MAX_DETOUR);
const MAX_SPLITS = 5;
const cache = new WeakMap();
const emptyPath = {points: [], spans: [], sections: [], anchors: 0, invalid: 0, duplicates: 0};

export function routeCurveTolerance(cssPerWorld) {
  // 低倍画面以亚像素误差为界，固定档位便于缩放往返复用。
  if (cssPerWorld <= 0.5) return 1.2;
  if (cssPerWorld <= 1) return 0.6;
  if (cssPerWorld <= 2) return 0.3;
  if (cssPerWorld <= 4) return 0.15;
  return ROUTE_CURVE_FINE_TOLERANCE;
}

export function routeVisualPath(route, tolerance = ROUTE_CURVE_FINE_TOLERANCE, map) {
  const source = route?.points;
  if (!Array.isArray(source)) return emptyPath;
  const sea = route.type === "searoute";
  const water = sea ? seaRouteWater(map) : null;
  const riverPaths = routeRiverPaths(map, route);
  const routeLinks = riverPaths ? map?.pack?.cells?.routes : null;
  const key = water || riverPaths ? route : source;
  let entry = cache.get(key);
  if (entry?.sea !== sea || entry.source !== source || entry.water !== water || entry.riverPaths !== riverPaths || entry.routeLinks !== routeLinks ||
      (water && (entry.cells !== route.cells || shoreChanged(entry, water)))) {
    if (water) water.visited = new Set();
    try {
      entry = createRouteCurve(source, sea, water, route, map, riverPaths);
      entry.riverPaths = riverPaths;
      entry.routeLinks = routeLinks;
      entry.shoreBuckets = water?.visited;
      entry.shoreRevision = water?.revision;
      cache.set(key, entry);
    } finally {
      if (water) water.visited = null;
    }
  }
  const previous = entry.paths.get(tolerance);
  if (previous) return previous;
  const {cubics, indexes, riverLegs, first, anchors, invalid, duplicates} = entry;
  const points = first ? [first] : [];
  const spans = [];
  const sections = [];
  for (const {startIndex: index, p0, p1, p2, p3} of cubics) {
    const start = points.length - 1;
    const river = riverLegs?.[index];
    if (river) {
      appendConnection(points, sections, river[0], river[1], tolerance);
      appendSection(points, sections, river, true);
      if (!samePoint(river.at(-1), riverLegs[index + 1]?.[0])) {
        appendConnection(points, sections, p3, cubics[index + 1]?.p1, tolerance);
      }
    } else {
      appendCurve(points, p0, p1, p2, p3, tolerance ** 2, MAX_SPLITS);
      includeSection(sections, start, points.length - 1, false);
    }
    for (const sourceIndex of indexes[index]) {
      spans[sourceIndex] = [spans[sourceIndex]?.[0] ?? start, points.length - 1];
    }
  }
  const path = {points, spans, sections, anchors, invalid, duplicates};
  entry.paths.set(tolerance, path);
  return path;
}

function appendConnection(points, sections, end, next, tolerance) {
  const start = points.at(-1);
  if (samePoint(start, end)) return;
  const index = points.length - 1;
  const a = joinHandle(start, end, points[index - 1]);
  const b = joinHandle(end, start, next);
  appendCurve(points, start, a, b, end, tolerance ** 2, MAX_SPLITS);
  includeSection(sections, index, points.length - 1, false);
}

function appendSection(points, sections, addition, river) {
  const start = points.length - 1;
  for (const point of addition) if (!samePoint(points.at(-1), point)) points.push(point);
  if (points.length - 1 > start) includeSection(sections, start, points.length - 1, river);
}

function includeSection(sections, start, end, river) {
  const previous = sections.at(-1);
  if (previous?.river === river) previous.end = end;
  else sections.push({start, end, river});
}

function samePoint(a, b) {
  return a && b && a[0] === b[0] && a[1] === b[1];
}

function shoreChanged(entry, water) {
  if (entry.shoreRevision === water.revision) return false;
  // 只检查上次绕行和曲线检测访问过的岸区。
  for (const key of entry.shoreBuckets) {
    if (water.changed.get(key) > entry.shoreRevision) return true;
  }
  entry.shoreRevision = water.revision;
  return false;
}

function createRouteCurve(source, sea, water, route, map, riverPaths) {
  let knots = [];
  let indexes = [];
  let invalid = 0;
  let duplicates = 0;
  for (let index = 0; index < source.length; index++) {
    const point = source[index];
    if (!Array.isArray(point) || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) {
      invalid++;
      continue;
    }
    const last = knots.at(-1);
    if (last && last[0] === point[0] && last[1] === point[1]) {
      duplicates++;
      indexes[indexes.length - 1] = index;
      continue;
    }
    knots.push(point);
    indexes.push(index);
  }

  const anchors = knots.length;
  let wet = [];
  if (water && knots.length) {
    const resolved = knots.map((point, index) => seaRouteAnchor(water, route, indexes[index], point));
    const navigation = [resolved[0]];
    const spans = [];
    let previous = 0;
    for (let index = 1; index < resolved.length; index++) {
      const a = resolved[previous], next = resolved[index + 1];
      let b = resolved[index];
      let detour = null;
      // 旧水路被陆角占用的中间点无需贴着岸边绕回原位。两端、会合点与接岸段仍保留。
      if (b.originalDry && !b.junction && a.water && next?.water) {
        detour = seaRouteDetour(water, a, next, knots[previous], knots[index + 1]);
        if (detour) {
          b = next;
          index++;
          const following = resolved[index + 1];
          // 绕过陆角后紧接着折返的旁侧水点，可以随这次绕岸一起略过。
          if (detour.length && following?.water && !water.junctions.has(knots[index].join(","))) {
            const shorter = seaRouteDetour(water, a, following, knots[previous], knots[index + 1]);
            const withReturn = seaRouteLegLength(a, detour, b) + seaRouteLegLength(b, [], following);
            if (shorter && seaRouteLegLength(a, shorter, following) + 4 < withReturn) {
              detour = shorter;
              b = following;
              index++;
            }
          }
        }
      }
      const sourceIndexes = indexes.slice(previous, index);
      if (a.water && b.water) {
        detour ??= seaRouteDetour(water, a, b, knots[previous], knots[index]);
        for (const point of detour || []) {
          navigation.push({point, water: true});
          spans.push(sourceIndexes);
        }
      }
      navigation.push(b);
      spans.push(sourceIndexes);
      previous = index;
    }
    knots = navigation.map(({point}) => point);
    wet = navigation.map(({water}) => water);
    indexes = spans;
  } else {
    indexes = indexes.map(index => [index]);
  }
  const riverLegs = riverPaths && indexes.slice(0, knots.length - 1).map((original, index) => {
    return original.length === 1 && original !== indexes[index - 1] && original !== indexes[index + 1]
      ? riverPaths.get(original[0]) : null;
  });
  if (riverLegs) {
    const keptAnchors = knots.map((_, index) => {
      if (index === 0 || index === knots.length - 1) return true;
      if (sea) return false;
      const station = riverLegs[index]?.[0];
      const continuousRiver = samePoint(riverLegs[index - 1]?.at(-1), station);
      // If the junction already falls within the continuous stroke, sending the path out and back makes a false spur.
      if (continuousRiver && Math.hypot(knots[index][0] - station[0], knots[index][1] - station[1]) <= routeWorldWidth(route.level) / 2) return false;
      return isRouteJunction(map, route, indexes[index][0], continuousRiver);
    });
    for (const [index, leg] of riverLegs.entries()) {
      if (!leg) continue;
      const enter = keptAnchors[index] && !samePoint(leg[0], knots[index]);
      const leave = keptAnchors[index + 1] && !samePoint(leg.at(-1), knots[index + 1]);
      riverLegs[index] = trimRiverConnection(leg, knots[index], knots[index + 1], enter, leave);
    }
    if (!sea) {
      for (let index = 1; index + 1 < knots.length; index++) {
        const point = riverLegs[index - 1]?.at(-1) || riverLegs[index]?.[0];
        // Regular waypoints can move to the river. Cities and branching roads retain their shared anchor.
        if (point && !keptAnchors[index] && !samePoint(point, knots[index - 1]) && !samePoint(point, knots[index + 1])) knots[index] = point;
      }
    }
  }
  const cubics = centripetalCatmullRomToBezier(knots, {alpha: sea ? 0.5 : 0.1});
  const scales = new Float64Array(knots.length).fill(1);
  // 一个节点两侧共用切线缩放，避免限制外扩时产生新的折角。
  for (const {startIndex: index, p0, p1, p2, p3} of cubics) {
    scales[index] = Math.min(scales[index], handleScale(p0, p1, p3));
    scales[index + 1] = Math.min(scales[index + 1], handleScale(p3, p2, p0));
  }
  for (const segment of cubics) {
    const {startIndex: index, p0, p1, p2, p3} = segment;
    segment.p1 = towards(p0, p1, scales[index]);
    segment.p2 = towards(p3, p2, scales[index + 1]);
    if (!riverLegs?.[index]) {
      const fromRiver = riverLegs?.[index - 1], toRiver = riverLegs?.[index + 1];
      if (samePoint(p0, fromRiver?.at(-1))) segment.p1 = joinHandle(p0, p3, fromRiver.at(-2));
      if (samePoint(p3, toRiver?.[0])) segment.p2 = joinHandle(p3, p0, toRiver[1]);
    }
    if (wet[index] && wet[index + 1] && !isSeaRouteCurveClear(water, p0, segment.p1, segment.p2, p3)) {
      let low = 0, high = 1;
      for (let test = 0; test < 5; test++) {
        const scale = (low + high) / 2;
        if (isSeaRouteCurveClear(water, p0, towards(p0, segment.p1, scale), towards(p3, segment.p2, scale), p3)) low = scale;
        else high = scale;
      }
      segment.p1 = towards(p0, segment.p1, low);
      segment.p2 = towards(p3, segment.p2, low);
    }
  }
  return {sea, source, water, cells: route.cells, cubics, indexes, riverLegs, first: knots[0], anchors, invalid, duplicates, paths: new Map()};
}

function trimRiverConnection(points, start, end, enter, leave) {
  if (!enter && !leave) return points;
  const dx = end[0] - start[0], dy = end[1] - start[1];
  const length = Math.hypot(dx, dy);
  if (!length) return null;
  const along = point => ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / length;
  // Leave room to approach a real junction without first sailing past it and doubling back.
  const clearance = (a, b) => Math.min(length / 4, Math.hypot(a[0] - b[0], a[1] - b[1]) / 2);
  const low = enter ? clearance(start, points[0]) : -Infinity;
  const high = leave ? length - clearance(end, points.at(-1)) : Infinity;
  let first = 0, last = points.length - 1;
  while (first < last && along(points[first]) < low && along(points[first + 1]) <= low) first++;
  while (last > first && along(points[last]) > high && along(points[last - 1]) >= high) last--;
  if (first >= last || along(points[last]) <= low || along(points[first]) >= high) return null;
  const trimmed = points.slice(first, last + 1);
  const a = along(points[first]);
  const b = along(points[last]);
  if (a < low) trimmed[0] = towards(points[first], points[first + 1], (low - a) / (along(points[first + 1]) - a));
  if (b > high) trimmed[trimmed.length - 1] = towards(points[last], points[last - 1], (b - high) / (b - along(points[last - 1])));
  return trimmed;
}

function isRouteJunction(map, route, index, continuousRiver) {
  const cells = map?.pack?.cells;
  const cell = route.packCells[index];
  if (!continuousRiver && cells?.burg?.[cell]) return true;
  const previous = Number(route.packCells[index - 1]), next = Number(route.packCells[index + 1]);
  return Object.keys(cells?.routes?.[cell] || {}).some(key => Number(key) !== previous && Number(key) !== next);
}

function joinHandle(anchor, end, neighbor) {
  if (!neighbor) return towards(anchor, end, 1 / 3);
  const x = anchor[0] - neighbor[0], y = anchor[1] - neighbor[1];
  const dx = end[0] - anchor[0], dy = end[1] - anchor[1];
  if (x * dx + y * dy <= 0) return towards(anchor, end, 1 / 3);
  const scale = Math.min(1, Math.hypot(dx, dy) / (3 * Math.hypot(x, y)));
  const handle = [anchor[0] + x * scale, anchor[1] + y * scale];
  return towards(anchor, handle, handleScale(anchor, handle, end));
}

function handleScale(start, handle, end) {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const hx = handle[0] - start[0];
  const hy = handle[1] - start[1];
  const length = Math.hypot(dx, dy);
  const along = (dx * hx + dy * hy) / length;
  if (along < 0) return 0;
  const across = Math.abs(dx * hy - dy * hx) / length;
  return Math.min(1, length / (2 * along), Math.min(ROUTE_CURVE_MAX_OFFSET, length * 0.25) / across);
}

function appendCurve(points, a, b, c, d, toleranceSquared, splits) {
  const dx = d[0] - a[0];
  const dy = d[1] - a[1];
  const crossB = dx * (b[1] - a[1]) - dy * (b[0] - a[0]);
  const crossC = dx * (c[1] - a[1]) - dy * (c[0] - a[0]);
  const tolerance = toleranceSquared * (dx * dx + dy * dy);
  if (!splits || Math.max(crossB * crossB, crossC * crossC) <= tolerance) {
    points.push(d);
    return;
  }
  const ab = towards(a, b, 0.5), bc = towards(b, c, 0.5), cd = towards(c, d, 0.5);
  const abc = towards(ab, bc, 0.5), bcd = towards(bc, cd, 0.5);
  const middle = towards(abc, bcd, 0.5);
  appendCurve(points, a, ab, abc, middle, toleranceSquared, splits - 1);
  appendCurve(points, middle, bcd, cd, d, toleranceSquared, splits - 1);
}

function towards(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}
