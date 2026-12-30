import {createSampledHeightmap} from "../generator/heightmap.js";

const PALETTE_MAPPING_MODES = Object.freeze(["grayscale", "luminance", "hue", "fmg-scheme", "manual"]);
const UNASSIGNED_STRATEGIES = Object.freeze(["fixed-height", "nearest-palette", "mark-pending"]);
const FMG_HEIGHT_COLOR_STOPS = Object.freeze([
  {height: 8, color: [38, 92, 145]},
  {height: 18, color: [63, 126, 174]},
  {height: 24, color: [88, 142, 76]},
  {height: 42, color: [135, 157, 82]},
  {height: 58, color: [158, 127, 72]},
  {height: 76, color: [128, 118, 106]},
  {height: 92, color: [232, 228, 212]}
]);

export async function createGrayscaleHeightmapFromImage(documentRef, file, options, settings = {}) {
  return createImageHeightmap(documentRef, file, options, settings, false);
}

export async function createPaletteHeightmapFromImage(documentRef, file, options, settings = {}) {
  return createImageHeightmap(documentRef, file, options, settings, true);
}

async function createImageHeightmap(documentRef, file, options, settings, usePalette) {
  const raster = await readHeightmapRaster(documentRef, file, options, settings.fitMode, {usePalette});
  const {width, height, stats, fitMode, pixels} = raster;
  const palette = usePalette ? resolveHeightmapPalette(raster, settings) : null;
  if (palette?.unassignedStrategy === "mark-pending" && palette.unassignedPixels) {
    throw new Error(`还有 ${palette.unassignedPixels} 个像素待处理，请先为这些颜色指定高度`);
  }
  const {minHeight, maxHeight, invert} = heightRange(settings);
  const sampledHeights = new Uint8Array(width * height);
  await scanPixels(pixels, (start, end) => sampleHeightmapPixels(pixels, stats, settings, palette, sampledHeights, start, end));
  const heightmap = createSampledHeightmap(options, {
    template: "grayscale-import",
    name: usePalette ? "彩色高度图" : "灰度高度图",
    kind: usePalette ? "image-palette" : "image-grayscale",
    filename: file.name,
    width: raster.imageWidth,
    height: raster.imageHeight,
    brightnessMin: stats.min,
    brightnessMax: stats.max,
    heightMin: minHeight,
    heightMax: maxHeight,
    invert,
    fitMode,
    ...(palette && {
      mappingMode: palette.mappingMode,
      colorLimit: palette.colorLimit,
      unassignedHeight: palette.unassignedHeight,
      unassignedStrategy: palette.unassignedStrategy,
      unassignedBuckets: palette.unassigned.length,
      unassignedPixels: palette.unassignedPixels,
      assignments: palette.assignments
    }),
    normalization: usePalette ? "palette-assignment" : "image-min-max",
    sampleHeight: point => {
      const x = clampInteger(Math.round(point[0]), 0, width - 1);
      const y = clampInteger(Math.round(point[1]), 0, height - 1);
      return sampledHeights[y * width + x];
    }
  });
  attachSampledHeightmapPayload(heightmap, width, height, sampledHeights);
  return heightmap;
}

// 预览和正式导入都按目标图幅统计。预览只保留缩略像素和统计结果，调整色板不再重采样图片。
export async function readHeightmapRaster(documentRef, file, options, fit, {usePalette = true, thumbnail, signal} = {}) {
  if (!file) throw new Error("请选择一张高度图");
  if (!isSupportedImageFile(file)) throw new Error("请选择浏览器可读取的图片文件");
  const width = Math.max(1, Number(options.graphWidth) || 1);
  const height = Math.max(1, Number(options.graphHeight) || 1);
  const fitMode = normalizeFitMode(fit);
  const image = await loadImage(file, documentRef);
  const imageWidth = image.width || image.naturalWidth || 0;
  const imageHeight = image.height || image.naturalHeight || 0;
  let data;
  const canvas = documentRef.createElement("canvas");
  try {
    signal?.throwIfAborted();
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", {willReadFrequently: true});
    if (!context) throw new Error("当前浏览器无法读取图片像素");
    drawImageToHeightmapCanvas(context, image, width, height, fitMode);
    data = context.getImageData(0, 0, width, height).data;
  } finally {
    image.close?.();
    canvas.width = 0;
  }
  const buckets = usePalette ? new Map() : null;
  const stats = {min: Infinity, max: -Infinity, histogram: new Array(24).fill(0), invertedHistogram: new Array(24).fill(0)};
  await scanPixels(data, (start, end) => {
    for (let offset = start; offset < end; offset += 4) {
      const value = pixelBrightness(data, offset);
      if (value < stats.min) stats.min = value;
      if (value > stats.max) stats.max = value;
      if (thumbnail) {
        stats.histogram[Math.floor(value * 24 / 256)]++;
        stats.invertedHistogram[Math.max(0, Math.floor((255 - value) * 24 / 256))]++;
      }
      if (!buckets) continue;
      const color = compositedRgb(data, offset);
      const key = colorBucketKey(color.red, color.green, color.blue);
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {key, pixels: 0, red: 0, green: 0, blue: 0, brightness: 0, first: color};
        buckets.set(key, bucket);
      }
      bucket.pixels++;
      bucket.red += color.red;
      bucket.green += color.green;
      bucket.blue += color.blue;
      bucket.brightness += color.brightness;
    }
  }, signal);
  const bucketList = buckets ? Array.from(buckets.values()).sort((a, b) => b.pixels - a.pixels) : [];
  const pixels = thumbnail ? sampleThumbnail(data, width, height, thumbnail) : data;
  return {imageWidth, imageHeight, width, height, fitMode, pixels, stats, bucketList};
}

async function scanPixels(data, scan, signal) {
  let started = performance.now();
  for (let start = 0; start < data.length; start += 262144) {
    if (performance.now() - started >= 6) {
      if (globalThis.scheduler?.yield) await globalThis.scheduler.yield();
      else await new Promise(resolve => setTimeout(resolve, 0));
      started = performance.now();
    }
    signal?.throwIfAborted();
    scan(start, Math.min(start + 262144, data.length));
  }
}

function sampleThumbnail(data, width, height, size) {
  const output = new Uint8ClampedArray(size.width * size.height * 4);
  const inputPixels = new Uint32Array(data.buffer, data.byteOffset, data.length / 4);
  const outputPixels = new Uint32Array(output.buffer);
  for (let y = 0; y < size.height; y++) {
    const row = Math.floor((y + 0.5) * height / size.height) * width;
    for (let x = 0; x < size.width; x++) {
      outputPixels[y * size.width + x] = inputPixels[row + Math.floor((x + 0.5) * width / size.width)];
    }
  }
  return output;
}

function heightRange(settings) {
  const minHeight = clampNumber(settings.minHeight, 0, 99, 0);
  const maxHeight = clampNumber(settings.maxHeight, minHeight + 1, 100, 100);
  return {minHeight, maxHeight, invert: Boolean(settings.invert)};
}

export function resolveHeightmapPalette({stats, bucketList}, settings) {
  const range = heightRange(settings);
  const mappingMode = normalizeMappingMode(settings.mappingMode);
  const colorLimit = clampInteger(Number(settings.colorLimit) || 32, 1, 128);
  const unassignedHeight = clampInteger(Number(settings.unassignedHeight) || 0, 0, 100);
  const unassignedStrategy = normalizeUnassignedStrategy(settings.unassignedStrategy);
  const manualAssignments = normalizeManualAssignments(settings.assignments);
  const topBuckets = selectPaletteBuckets(bucketList, colorLimit, manualAssignments);
  const selectedKeys = new Set(topBuckets.map(bucket => bucket.key));
  const unassigned = bucketList.filter(bucket => !selectedKeys.has(bucket.key));
  const unassignedPixels = unassigned.reduce((sum, bucket) => sum + bucket.pixels, 0);
  const brightnessRange = Math.max(1e-6, stats.max - stats.min);
  const describe = bucket => {
    const color = averageBucketColor(bucket);
    const autoHeight = automaticPaletteHeight(color, stats, brightnessRange, {mappingMode, ...range});
    const manualHeight = manualAssignments.get(String(bucket.key));
    return {
      key: bucket.key,
      color: rgbToHex(color.red, color.green, color.blue),
      height: manualHeight ?? autoHeight,
      autoHeight,
      pixels: bucket.pixels,
      manual: manualHeight !== undefined
    };
  };
  const assignments = topBuckets.map(describe);
  const heightByKey = new Map(assignments.map(entry => [entry.key, entry.height]));
  if (unassignedStrategy === "nearest-palette") {
    // 保留原图每个色桶首次命中时的最近色，缩略图中最先出现的像素可能不同。
    const paletteBuckets = topBuckets.map(bucket => ({color: averageBucketColor(bucket), height: heightByKey.get(bucket.key)}));
    for (const bucket of unassigned) {
      heightByKey.set(bucket.key, nearestPaletteBucketHeight(bucket.first, paletteBuckets, unassignedHeight));
    }
  }
  return {mappingMode, colorLimit, unassignedHeight, unassignedStrategy, unassigned, unassignedPixels, assignments, heightByKey, describe};
}

export function sampleHeightmapPixels(data, stats, settings, palette, heights, start = 0, end = data.length) {
  const range = heightRange(settings);
  const brightnessRange = Math.max(1e-6, stats.max - stats.min);
  for (let offset = start; offset < end; offset += 4) {
    if (palette) {
      const color = compositedRgb(data, offset);
      const key = colorBucketKey(color.red, color.green, color.blue);
      heights[offset / 4] = palette.heightByKey.get(key) ?? palette.unassignedHeight;
    } else {
      const base = (Math.fround(pixelBrightness(data, offset)) - stats.min) / brightnessRange;
      heights[offset / 4] = scaledHeight(range.invert ? 1 - base : base, range);
    }
  }
}

export function readHeightmapImportSettings(documentRef) {
  const minHeight = readNumberInput(documentRef, "heightmap-import-min", 0);
  const maxHeight = readNumberInput(documentRef, "heightmap-import-max", 100);
  const invert = Boolean(documentRef.getElementById("heightmap-import-invert")?.checked);
  const fitMode = documentRef.getElementById("heightmap-import-fit")?.value || "stretch";
  const unassignedHeight = readNumberInput(documentRef, "heightmap-unassigned-height", 0);
  const colorLimit = readNumberInput(documentRef, "heightmap-color-limit", 32);
  const mappingMode = documentRef.getElementById("heightmap-mapping-mode")?.value || "grayscale";
  const unassignedStrategy = documentRef.getElementById("heightmap-unassigned-strategy")?.value || "fixed-height";
  return {minHeight, maxHeight, invert, fitMode, colorLimit, mappingMode, unassignedHeight, unassignedStrategy};
}

export function normalizeHeightmapImportPayload(payload, documentRef) {
  if (typeof File !== "undefined" && payload instanceof File) return {file: payload, settings: readHeightmapImportSettings(documentRef)};
  const file = payload?.file || null;
  const settings = {...readHeightmapImportSettings(documentRef), ...(payload?.settings || {})};
  return {file, settings};
}

function drawImageToHeightmapCanvas(context, image, width, height, fitMode) {
  if (fitMode !== "crop") {
    context.drawImage(image, 0, 0, width, height);
    return;
  }
  const imageWidth = Math.max(1, image.width || image.naturalWidth || width);
  const imageHeight = Math.max(1, image.height || image.naturalHeight || height);
  const targetRatio = width / height;
  const imageRatio = imageWidth / imageHeight;
  let sourceX = 0;
  let sourceY = 0;
  let sourceWidth = imageWidth;
  let sourceHeight = imageHeight;
  if (imageRatio > targetRatio) {
    sourceWidth = imageHeight * targetRatio;
    sourceX = (imageWidth - sourceWidth) / 2;
  } else if (imageRatio < targetRatio) {
    sourceHeight = imageWidth / targetRatio;
    sourceY = (imageHeight - sourceHeight) / 2;
  }
  context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, width, height);
}

function normalizeFitMode(value) {
  return value === "crop" ? "crop" : "stretch";
}

async function loadImage(file, documentRef) {
  const view = documentRef.defaultView || window;
  if (typeof view.createImageBitmap === "function") {
    try {
      return await view.createImageBitmap(file);
    } catch {
      // Fall back to HTMLImageElement below for formats not supported by createImageBitmap.
    }
  }

  return new Promise((resolve, reject) => {
    const url = view.URL.createObjectURL(file);
    const image = new view.Image();
    image.onload = () => {
      view.URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      view.URL.revokeObjectURL(url);
      reject(new Error("图片读取失败"));
    };
    image.src = url;
  });
}

function pixelBrightness(data, offset) {
  const alpha = data[offset + 3] / 255;
  const red = data[offset] * alpha + 255 * (1 - alpha);
  const green = data[offset + 1] * alpha + 255 * (1 - alpha);
  const blue = data[offset + 2] * alpha + 255 * (1 - alpha);
  return red * 0.2126 + green * 0.7152 + blue * 0.0722;
}

function averageBucketColor(bucket) {
  const pixels = Math.max(1, bucket.pixels);
  return {
    red: bucket.red / pixels,
    green: bucket.green / pixels,
    blue: bucket.blue / pixels,
    brightness: bucket.brightness / pixels
  };
}

function selectPaletteBuckets(bucketList, colorLimit, manualAssignments) {
  const selected = bucketList.slice(0, colorLimit);
  const selectedKeys = new Set(selected.map(bucket => bucket.key));
  if (!manualAssignments.size) return selected;
  for (const bucket of bucketList.slice(colorLimit)) {
    if (!manualAssignments.has(String(bucket.key)) || selectedKeys.has(bucket.key)) continue;
    selected.push(bucket);
    selectedKeys.add(bucket.key);
  }
  return selected;
}


function nearestPaletteBucketHeight(color, paletteBuckets, fallback) {
  let best = null;
  let bestDistance = Infinity;
  for (const bucket of paletteBuckets) {
    const distance = colorDistance(color, bucket.color);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = bucket;
    }
  }
  return best?.height ?? fallback;
}

function automaticPaletteHeight(color, brightnessStats, brightnessRange, settings) {
  if (settings.mappingMode === "manual") return 0;
  if (settings.mappingMode === "hue") return hueMappedHeight(color, settings);
  if (settings.mappingMode === "fmg-scheme") return nearestFmgHeight(color, settings);
  const base = (color.brightness - brightnessStats.min) / brightnessRange;
  const normalized = clampNumber(settings.invert ? 1 - base : base, 0, 1, 0);
  if (settings.mappingMode === "luminance") {
    const adjusted = normalized < 0.18 ? normalized * 0.7 : 0.2 + Math.pow((normalized - 0.18) / 0.82, 0.92) * 0.8;
    return scaledHeight(adjusted, settings);
  }
  return scaledHeight(normalized, settings);
}

function scaledHeight(normalized, settings) {
  return Math.round(settings.minHeight + clampNumber(normalized, 0, 1, 0) * (settings.maxHeight - settings.minHeight));
}

function hueMappedHeight(color, settings) {
  const hsl = rgbToHsl(color.red, color.green, color.blue);
  if (hsl.saturation < 0.12) return scaledHeight(Math.pow(hsl.lightness, 1.25), settings);
  const hue = hsl.hue;
  if (hue >= 185 && hue <= 255) return scaledHeight(0.04 + clampNumber((hsl.lightness - 0.18) / 0.7, 0, 1, 0) * 0.16, settings);
  if (hue >= 70 && hue < 185) return scaledHeight(0.24 + clampNumber(hsl.lightness, 0, 1, 0) * 0.32, settings);
  if (hue >= 25 && hue < 70) return scaledHeight(0.42 + clampNumber(hsl.lightness, 0, 1, 0) * 0.3, settings);
  return scaledHeight(0.52 + clampNumber(hsl.lightness, 0, 1, 0) * 0.42, settings);
}

function nearestFmgHeight(color, settings) {
  let best = FMG_HEIGHT_COLOR_STOPS[0];
  let bestDistance = Infinity;
  for (const stop of FMG_HEIGHT_COLOR_STOPS) {
    const distance = colorDistance(color, stop.color);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = stop;
    }
  }
  return clampInteger(Math.round(best.height), settings.minHeight, settings.maxHeight);
}

function normalizeManualAssignments(assignments) {
  const manualAssignments = new Map();
  if (!Array.isArray(assignments)) return manualAssignments;
  for (const assignment of assignments) {
    if (!assignment?.manual) continue;
    const key = String(assignment.key);
    const height = Number(assignment.height);
    if (key && Number.isFinite(height)) manualAssignments.set(key, clampInteger(Math.round(height), 0, 100));
  }
  return manualAssignments;
}

function normalizeMappingMode(value) {
  return PALETTE_MAPPING_MODES.includes(value) ? value : "grayscale";
}

function normalizeUnassignedStrategy(value) {
  return UNASSIGNED_STRATEGIES.includes(value) ? value : "fixed-height";
}

export function compositedRgb(data, offset) {
  const alpha = data[offset + 3] / 255;
  const red = Math.round(data[offset] * alpha + 255 * (1 - alpha));
  const green = Math.round(data[offset + 1] * alpha + 255 * (1 - alpha));
  const blue = Math.round(data[offset + 2] * alpha + 255 * (1 - alpha));
  return {
    red,
    green,
    blue,
    brightness: red * 0.2126 + green * 0.7152 + blue * 0.0722
  };
}

export function colorBucketKey(red, green, blue) {
  return ((red >> 3) << 10) | ((green >> 3) << 5) | (blue >> 3);
}

function rgbToHex(red, green, blue) {
  return `#${hexByte(red)}${hexByte(green)}${hexByte(blue)}`;
}

function rgbToHsl(red, green, blue) {
  const r = clampNumber(red, 0, 255, 0) / 255;
  const g = clampNumber(green, 0, 255, 0) / 255;
  const b = clampNumber(blue, 0, 255, 0) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const lightness = (max + min) / 2;
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1));
  let hue = 0;
  if (delta !== 0) {
    if (max === r) hue = 60 * (((g - b) / delta) % 6);
    else if (max === g) hue = 60 * ((b - r) / delta + 2);
    else hue = 60 * ((r - g) / delta + 4);
  }
  return {hue: hue < 0 ? hue + 360 : hue, saturation, lightness};
}

function colorDistance(color, target) {
  const targetRed = target.red ?? target[0];
  const targetGreen = target.green ?? target[1];
  const targetBlue = target.blue ?? target[2];
  const dr = color.red - targetRed;
  const dg = color.green - targetGreen;
  const db = color.blue - targetBlue;
  return dr * dr * 0.3 + dg * dg * 0.5 + db * db * 0.2;
}

function hexByte(value) {
  return clampInteger(Math.round(value), 0, 255).toString(16).padStart(2, "0");
}

function attachSampledHeightmapPayload(heightmap, sampleWidth, sampleHeight, samples) {
  Object.defineProperty(heightmap, "workerPayload", {
    value: {
      source: heightmap.source,
      sampleWidth,
      sampleHeight,
      samples
    },
    enumerable: false
  });
}

function isSupportedImageFile(file) {
  if (file.type?.startsWith("image/")) return true;
  return /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(file.name || "");
}

function readNumberInput(documentRef, id, fallback) {
  const value = Number(documentRef.getElementById(id)?.value);
  return Number.isFinite(value) ? value : fallback;
}

function clampInteger(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function clampNumber(value, min, max, fallback) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.max(min, Math.min(max, numeric));
}
