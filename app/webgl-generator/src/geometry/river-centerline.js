import {isWorldPoint, smoothWorldPathWithValues} from "../renderer/geometry.js";
import {isSharedCubicCurve, sampleCentripetalCatmullRom} from "./cubic-path.js";

export function sampleRiverCenterline(river, points, widths = null) {
  if (!isSharedCubicCurve(river.visualCurve)) return smoothWorldPathWithValues(points, widths);
  const sampled = sampleCentripetalCatmullRom(points.filter(isWorldPoint), {values: widths});
  return {points: sampled.points, widths: sampled.values};
}
