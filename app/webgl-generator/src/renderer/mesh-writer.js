import {isWorldPoint, pointsNear, worldDistance} from "./geometry.js";
import {screenPixelToClip, worldToNdcPoint, worldToScreenPixel} from "./render-context.js";

export function pushRect(vertices, left, bottom, right, top, color) {
  pushVertex(vertices, left, bottom, color);
  pushVertex(vertices, right, bottom, color);
  pushVertex(vertices, right, top, color);
  pushVertex(vertices, left, bottom, color);
  pushVertex(vertices, right, top, color);
  pushVertex(vertices, left, top, color);
}

export function pushWorldLine(vertices, context, segment, color) {
  pushWorldVertex(vertices, context, segment[0], color);
  pushWorldVertex(vertices, context, segment[1], color);
}

export function pushWorldPolylineMesh(vertices, context, points, color, widthWorld, {closed = false, joinSegments = 10, maxSegmentWorld = Infinity, joinMode = "round", dashWorld = null} = {}) {
  const source = normalizeWorldPathPoints(points);
  if (source.length < 2) return;
  const ringClosed = closed && source.length > 2;
  const path = ringClosed && pointsNear(source[0], source[source.length - 1]) ? source.slice(0, -1) : source;
  const radius = Math.max(0.05, widthWorld / 2);
  const segmentCount = ringClosed ? path.length : path.length - 1;

  const connected = joinMode === "connected" && maxSegmentWorld === Infinity;
  if (dashWorld && pushDashedWorldPolylineMesh(vertices, context, path, segmentCount, color, radius, maxSegmentWorld, dashWorld, connected)) return;
  if (connected) return pushWorldStrokeStrip(vertices, context, path, color, radius, ringClosed);

  for (let index = 0; index < segmentCount; index++) {
    const start = path[index];
    const end = path[(index + 1) % path.length];
    if (worldDistance(start, end) > maxSegmentWorld) continue;
    pushWorldLineQuad(vertices, context, start, end, color, radius);
  }

  if (joinMode === "none") return;

  for (let index = 0; index < path.length; index++) {
    const isCap = !ringClosed && (index === 0 || index === path.length - 1);
    if (joinMode === "caps" && !isCap) continue;
    pushWorldCircle(vertices, context, path[index], radius, color, isCap ? Math.max(8, joinSegments) : joinSegments);
  }
}

function pushWorldStrokeStrip(vertices, context, path, color, radius, closed) {
  if (path.length === 2) return pushWorldLineQuad(vertices, context, path[0], path[1], color, radius);
  // The stationary buffer is in map units. Normalize with the map extent, independent of zoom and DPR.
  const {graphWidth: width, graphHeight: height} = context.map.metadata;
  pushStrokeStrip(vertices, {canvas: {width, height}}, path.map(([x, y]) => ({x, y})), 2 * radius, color, null, closed);
}

function pushDashedWorldPolylineMesh(vertices, context, path, segmentCount, color, radius, maxSegmentWorld, dash, connected) {
  const dashLength = Math.max(0, Number(dash.dashWorld) || 0);
  const gapLength = Math.max(0, Number(dash.gapWorld) || 0);
  const patternLength = dashLength + gapLength;
  if (!Number.isFinite(patternLength) || patternLength <= 0.0001) return false;

  let phase = 0;
  let run = null, firstRun = null;
  const ring = connected && path.length === segmentCount;
  for (let index = 0; index < segmentCount; index++) {
    const start = path[index];
    const end = path[(index + 1) % path.length];
    const dx = end[0] - start[0];
    const dy = end[1] - start[1];
    const length = Math.hypot(dx, dy);
    if (length <= 0.000001 || length > maxSegmentWorld) continue;
    let position = 0;
    while (position < length) {
      const phaseInPattern = phase % patternLength;
      const drawing = phaseInPattern < dashLength;
      const remainingPattern = (drawing ? dashLength : patternLength) - phaseInPattern;
      const step = Math.min(remainingPattern, length - position);
      if (!Number.isFinite(step) || step <= 0.000001) break;
      if (drawing) {
        const from = position / length;
        const to = (position + step) / length;
        const a = [start[0] + dx * from, start[1] + dy * from], b = [start[0] + dx * to, start[1] + dy * to];
        if (!connected) pushWorldLineQuad(vertices, context, a, b, color, radius);
        else {
          run ??= [a];
          run.push(b);
        }
      }
      position += step;
      phase = (phase + step) % patternLength;
      if (run && step === remainingPattern) {
        if (ring && !firstRun) firstRun = run;
        else pushWorldStrokeStrip(vertices, context, run, color, radius, false);
        run = null;
      }
    }
  }
  if (run && firstRun) run.push(...firstRun.slice(1));
  const tail = run || firstRun;
  if (tail) pushWorldStrokeStrip(vertices, context, tail, color, radius, false);
  return true;
}

function normalizeWorldPathPoints(points) {
  const result = [];
  let previous = null;
  for (const point of points || []) {
    if (!isWorldPoint(point)) continue;
    if (previous && pointsNear(previous, point)) continue;
    result.push(point);
    previous = point;
  }
  if (result.length > 2 && pointsNear(result[0], result[result.length - 1])) result[result.length - 1] = result[0];
  return result;
}

function pushWorldLineQuad(vertices, context, start, end, color, halfWidth) {
  if (!isWorldPoint(start) || !isWorldPoint(end)) return;
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const length = Math.hypot(dx, dy);
  if (length <= 0.000001) return;
  const nx = -dy / length;
  const ny = dx / length;
  const a = [start[0] + nx * halfWidth, start[1] + ny * halfWidth];
  const b = [end[0] + nx * halfWidth, end[1] + ny * halfWidth];
  const c = [end[0] - nx * halfWidth, end[1] - ny * halfWidth];
  const d = [start[0] - nx * halfWidth, start[1] - ny * halfWidth];
  pushWorldVertex(vertices, context, a, color);
  pushWorldVertex(vertices, context, b, color);
  pushWorldVertex(vertices, context, c, color);
  pushWorldVertex(vertices, context, a, color);
  pushWorldVertex(vertices, context, c, color);
  pushWorldVertex(vertices, context, d, color);
}

const unitCircles = new Map();

function pushWorldCircle(vertices, context, center, radius, color, segments = 10) {
  if (!isWorldPoint(center)) return;
  const count = Math.max(6, Math.round(segments));
  let offsets = unitCircles.get(count);
  if (!offsets) {
    offsets = Array.from({length: count + 1}, (_, i) => {
      const angle = (i / count) * Math.PI * 2;
      return [Math.cos(angle), Math.sin(angle)];
    });
    if (count <= 64) unitCircles.set(count, offsets);
  }
  const [cx, cy] = worldToNdcPoint(context, center);
  const {graphWidth, graphHeight} = context.map.metadata;
  let x = ((center[0] + radius) / graphWidth) * 2 - 1;
  let y = 1 - (center[1] / graphHeight) * 2;
  for (let i = 1; i <= count; i++) {
    pushVertex(vertices, cx, cy, color);
    pushVertex(vertices, x, y, color);
    x = ((center[0] + offsets[i][0] * radius) / graphWidth) * 2 - 1;
    y = 1 - ((center[1] + offsets[i][1] * radius) / graphHeight) * 2;
    pushVertex(vertices, x, y, color);
  }
}

export function pushScreenPolyline(vertices, context, points, color, widthPx, dash = null, minimumSpacing = 0.5, capEnds = null) {
  const screenPoints = [];
  for (let index = 0; index < points.length; index++) {
    const point = worldToScreenPixel(context, points[index]);
    const last = screenPoints.at(-1);
    // Compare with the last retained station. Dense samples can otherwise erase a whole bend.
    if (last) {
      const distance = Math.hypot(point.x - last.x, point.y - last.y);
      if (distance <= 1e-6 || (distance <= minimumSpacing && index < points.length - 1)) continue;
    }
    screenPoints.push(point);
  }
  if (screenPoints.length < 2) return;
  if (dash) {
    pushDashedScreenPolyline(vertices, context, screenPoints, color, widthPx, dash);
    return;
  }
  pushSolidScreenPolyline(vertices, context, screenPoints, color, widthPx, false, capEnds);
}

export function pushVariableScreenPolyline(vertices, context, points, widths, color, colors = null) {
  const screenPoints = [];
  const screenWidths = [];
  const screenColors = Array.isArray(colors) ? [] : null;
  for (let index = 0; index < points.length; index++) {
    const screenPoint = worldToScreenPixel(context, points[index]);
    const previous = screenPoints[screenPoints.length - 1];
    if (previous && screenPoint.x === previous.x && screenPoint.y === previous.y) continue;
    screenPoints.push(screenPoint);
    screenWidths.push(widths[index] ?? widths[widths.length - 1] ?? 1);
    if (screenColors) screenColors.push(colors[index] || colors[colors.length - 1] || color);
  }
  if (screenPoints.length < 2) return;
  pushStrokeStrip(vertices, context, screenPoints, screenWidths, color, screenColors);
}

function pushDashedScreenPolyline(vertices, context, screenPoints, color, widthPx, dash) {
  const dashPx = Math.max(0, Number(dash.dashPx) || 0);
  const gapPx = Math.max(0, Number(dash.gapPx) || 0);
  const pattern = dashPx + gapPx;
  if (!Number.isFinite(pattern) || pattern <= 0.5) {
    pushSolidScreenPolyline(vertices, context, screenPoints, color, widthPx);
    return;
  }
  const maxPieces = Math.max(1, Math.round(Number(dash.maxPieces) || 20000));
  const padding = Math.max(0, Number(dash.paddingPx) || 0) + widthPx;
  const canvas = context.canvas;
  let pieces = 0;
  let traveled = 0;
  let dashIndex = -1;
  let run = [];
  const flush = () => {
    if (run.length < 2) return;
    pushSolidScreenPolyline(vertices, context, run, color, widthPx, true);
    pieces++;
    run = [];
  };

  for (let index = 0; index < screenPoints.length - 1; index++) {
    const start = screenPoints[index];
    const end = screenPoints[index + 1];
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.hypot(dx, dy);
    if (!length) continue;
    const [visibleStart, visibleEnd] = visibleSegmentInterval(start, end, canvas, padding);
    if (visibleEnd <= visibleStart) {
      flush();
      traveled += length;
      continue;
    }
    for (let piece = Math.floor((traveled + visibleStart * length) / pattern);
      piece * pattern < traveled + visibleEnd * length; piece++) {
      const low = Math.max(0, piece * pattern - traveled);
      const high = Math.min(length, piece * pattern + dashPx - traveled);
      if (high - low <= 1e-6) continue;
      if (piece !== dashIndex || run.length === 0) {
        flush();
        if (pieces >= maxPieces) return;
        dashIndex = piece;
        run = [interpolateScreenPoint(start, dx, dy, low / length)];
      }
      run.push(interpolateScreenPoint(start, dx, dy, high / length));
    }
    traveled += length;
  }
  flush();
}

function visibleSegmentInterval(start, end, canvas, padding) {
  let low = 0, high = 1;
  for (const [key, max] of [["x", canvas.width], ["y", canvas.height]]) {
    const delta = end[key] - start[key];
    if (delta === 0) {
      if (start[key] < -padding || start[key] > max + padding) return [0, 0];
      continue;
    }
    const a = (-padding - start[key]) / delta;
    const b = (max + padding - start[key]) / delta;
    low = Math.max(low, Math.min(a, b));
    high = Math.min(high, Math.max(a, b));
  }
  return [low, high];
}

function pushSolidScreenPolyline(vertices, context, screenPoints, color, widthPx, roundCaps = false, capEnds = null) {
  const half = widthPx / 2;
  if (!roundCaps) {
    if (capEnds?.start !== false) extendCap(screenPoints[0], screenPoints[1], half);
    if (capEnds?.end !== false) extendCap(screenPoints.at(-1), screenPoints.at(-2), half);
  }
  pushStrokeStrip(vertices, context, screenPoints, widthPx, color);
  if (roundCaps && widthPx >= 1.5) {
    pushRoundScreenCap(vertices, context, screenPoints[0], screenPoints[1], half, color);
    pushRoundScreenCap(vertices, context, screenPoints.at(-1), screenPoints.at(-2), half, color);
  }
}

function extendCap(point, inside, radius) {
  const tangent = normalizeScreenVector(point.x - inside.x, point.y - inside.y);
  point.x += tangent.x * radius;
  point.y += tangent.y * radius;
}

function pushRoundScreenCap(vertices, context, center, inside, radius, color) {
  const angle = Math.atan2(center.y - inside.y, center.x - inside.x) - Math.PI / 2;
  let a = {x: center.x + radius * Math.cos(angle), y: center.y + radius * Math.sin(angle)};
  for (let index = 1; index <= 4; index++) {
    const next = angle + index * Math.PI / 4;
    const b = {x: center.x + radius * Math.cos(next), y: center.y + radius * Math.sin(next)};
    pushScreenTriangle(vertices, context, center, a, b, color);
    a = b;
  }
}

function pushStrokeStrip(vertices, context, screenPoints, widths, color, colors = null, closed = false) {
  const constant = typeof widths === "number";
  let end = null, first = null;
  const count = screenPoints.length;
  for (let index = 0; index < count; index++) {
    const half = Math.max(0, (constant ? widths : widths[index]) / 2);
    const current = screenPoints[index];
    const previous = screenPoints[index - 1] || (closed ? screenPoints[count - 1] : null);
    const next = screenPoints[index + 1] || (closed ? screenPoints[0] : null);
    const stationColor = colors?.[index] || color;
    const {incoming, outgoing, join} = lineStation(current, previous, next, half, constant);
    if (end) {
      const startColor = colors?.[index - 1] || color;
      pushScreenGradientTriangle(vertices, context, end[0], incoming[0], incoming[1], startColor, stationColor, stationColor);
      pushScreenGradientTriangle(vertices, context, end[0], incoming[1], end[1], startColor, stationColor, startColor);
    }
    if (join) pushVariableLineJoin(vertices, context, current, half, join, stationColor);
    if (closed && !index) first = incoming;
    end = outgoing;
  }
  if (first && end) {
    pushScreenTriangle(vertices, context, end[0], first[0], first[1], color);
    pushScreenTriangle(vertices, context, end[0], first[1], end[1], color);
  }
}

function lineStation(point, previous, next, radius, constant) {
  const before = previous && normalizeScreenVector(point.x - previous.x, point.y - previous.y);
  const after = next && normalizeScreenVector(next.x - point.x, next.y - point.y);
  const incoming = perpendicularEnds(point, before || after, radius);
  const outgoing = next && previous ? perpendicularEnds(point, after, radius) : incoming;
  if (!before || !after || !radius) return {incoming, outgoing};
  const dot = before.x * after.x + before.y * after.y;
  const cross = before.x * after.y - before.y * after.x;
  // A short miter is exact on shallow turns; at a tight bend round the outside instead of clipping the width.
  if (constant && dot > 0.94) {
    const inset = radius * cross / (1 + dot);
    if (2 * Math.abs(inset) <= Math.min(Math.hypot(point.x - previous.x, point.y - previous.y), Math.hypot(next.x - point.x, next.y - point.y))) {
      const x = before.x * inset, y = before.y * inset;
      incoming[0].x -= x;
      incoming[0].y -= y;
      incoming[1].x += x;
      incoming[1].y += y;
      return {incoming, outgoing: incoming};
    }
  }
  const angle = Math.atan2(cross, dot);
  if (Math.abs(angle) < 1e-6) return {incoming, outgoing: incoming};

  // Both strips retain their own perpendicular width. Trim the inside overlap when the two banks meet locally.
  const inside = angle > 0 ? 0 : 1;
  const outside = 1 - inside;
  const reach = radius * Math.tan(angle / 2);
  const limit = Math.min(Math.hypot(point.x - previous.x, point.y - previous.y), Math.hypot(next.x - point.x, next.y - point.y)) / 2;
  let base = point;
  if (Math.abs(reach) <= limit) {
    const edge = incoming[inside];
    const inset = Math.abs(reach);
    base = {x: edge.x - before.x * inset, y: edge.y - before.y * inset};
    incoming[inside] = outgoing[inside] = base;
  }
  return {incoming, outgoing, join: {base, angle, start: incoming[outside], end: outgoing[outside]}};
}

function perpendicularEnds(point, tangent, radius) {
  const x = -tangent.y * radius, y = tangent.x * radius;
  return [{x: point.x + x, y: point.y + y}, {x: point.x - x, y: point.y - y}];
}

function pushVariableLineJoin(vertices, context, point, radius, {base, angle, start, end}, color) {
  const initial = Math.atan2(start.y - point.y, start.x - point.x);
  const steps = Math.max(1, Math.ceil(Math.abs(angle) / (Math.PI / 8)));
  let a = start;
  for (let step = 1; step < steps; step++) {
    const direction = initial + angle * step / steps;
    const b = {x: point.x + radius * Math.cos(direction), y: point.y + radius * Math.sin(direction)};
    pushScreenTriangle(vertices, context, base, a, b, color);
    a = b;
  }
  pushScreenTriangle(vertices, context, base, a, end, color);
}

function interpolateScreenPoint(start, dx, dy, t) {
  return {
    x: start.x + dx * t,
    y: start.y + dy * t
  };
}

export function pushScreenTriangle(vertices, context, a, b, c, color) {
  pushScreenVertex(vertices, context, a, color);
  pushScreenVertex(vertices, context, b, color);
  pushScreenVertex(vertices, context, c, color);
}

function pushScreenGradientTriangle(vertices, context, a, b, c, colorA, colorB, colorC) {
  pushScreenVertex(vertices, context, a, colorA);
  pushScreenVertex(vertices, context, b, colorB);
  pushScreenVertex(vertices, context, c, colorC);
}

function pushScreenVertex(vertices, context, point, color) {
  const clip = screenPixelToClip(context, point);
  pushVertex(vertices, clip[0], clip[1], color);
}

function normalizeScreenVector(x, y) {
  const length = Math.hypot(x, y);
  if (length <= 0.000001) return {x: 0, y: 0};
  return {x: x / length, y: y / length};
}

export function pushVertex(vertices, x, y, color) {
  vertices.push(x, y, color[0], color[1], color[2], color[3]);
}

export function writeVertex(vertices, offset, x, y, color) {
  vertices[offset++] = x;
  vertices[offset++] = y;
  vertices[offset++] = color[0];
  vertices[offset++] = color[1];
  vertices[offset++] = color[2];
  vertices[offset++] = color[3];
  return offset;
}

export function pushWorldVertex(vertices, context, point, color) {
  const [x, y] = worldToNdcPoint(context, point);
  pushVertex(vertices, x, y, color);
}
