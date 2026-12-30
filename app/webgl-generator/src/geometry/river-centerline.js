import {interpolateWorldPoint, isWorldPoint} from "../renderer/geometry.js";
import {isSharedCubicCurve, sampleCentripetalCatmullRom} from "./cubic-path.js";

// Each quadratic stays within 1/4 of its maximum tangent length from one of the two indexed legs.
const MAX_TANGENT = 4;
export const RIVER_BEND_MAX_OFFSET = MAX_TANGENT / 4;

export function sampleRiverCenterline(river, points, widths = null) {
  const source = points.filter(isWorldPoint);
  if (isSharedCubicCurve(river.visualCurve)) {
    const sampled = sampleCentripetalCatmullRom(source, {values: widths});
    return {points: sampled.points, widths: sampled.values};
  }
  if (source.length < 3) return {points: source, widths: widths || []};

  const line = [source[0]], values = widths ? [widths[0]] : [];
  for (let i = 1; i + 1 < source.length; i++) {
    const a = source[i - 1], b = source[i], c = source[i + 1];
    // Keep the midpoint of each original leg straight for distributaries and shared navigation.
    const left = tangentFraction(b, a), right = tangentFraction(b, c);
    const start = interpolateWorldPoint(b, a, left), end = interpolateWorldPoint(b, c, right);
    const curvature = Math.hypot(start[0] + end[0] - 2 * b[0], start[1] + end[1] - 2 * b[1]);
    const steps = Math.min(16, Math.max(1, Math.ceil(Math.sqrt(curvature / (4 * 0.025)))));
    const from = widths && (widths[i - 1] - widths[i]) * left;
    const to = widths && (widths[i + 1] - widths[i]) * right;
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      const previous = interpolateWorldPoint(start, b, t);
      const next = interpolateWorldPoint(b, end, t);
      line.push(interpolateWorldPoint(previous, next, t));
      if (widths) values.push(widths[i] + (1 - t) ** 2 * from + t * t * to);
    }
  }
  line.push(source.at(-1));
  if (widths) values.push(widths.at(-1));
  return {points: line, widths: values};
}

function tangentFraction(a, b) {
  return Math.min(0.4, MAX_TANGENT / Math.hypot(b[0] - a[0], b[1] - a[1]));
}
