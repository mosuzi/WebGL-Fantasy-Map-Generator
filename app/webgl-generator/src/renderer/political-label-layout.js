import {homelandAnchorBands} from "./homeland-label-scan.js";
import {homelandLabelSites, horizontalHomelandCorridors} from "./state-label-footprint.js";

const STATE_MIN_LETTER_SPACING = 2.4;
const PROVINCE_MIN_LETTER_SPACING = 0.7;
const NO_BANKS = [];

export const PROVINCE_COLLISION_OPACITY = 0.76;

export function automaticPoliticalLabelOrder(items = []) {
  const order = {city: 0, custom: 1, state: 2, province: 3};
  return [...items].sort((left, right) => (
    (order[left?.targetKind] ?? 4) - (order[right?.targetKind] ?? 4)
    || Number(right?.priority || 0) - Number(left?.priority || 0)
    || Number(left?.targetId || 0) - Number(right?.targetId || 0)
  ));
}

export function createPoliticalLabelGlyphLayout(text, style, {targetKind = "province", rotation = 0, bend = 0, extraSpacing = 0, upright = false} = {}) {
  const characters = Array.from(String(text || ""));
  if (!characters.length) return {glyphs: [], box: emptyBox(), spacing: 0, bend: 0, rotation: 0};
  const fontSize = positive(style?.fontSize, targetKind === "state" ? 30 : 18);
  const spacing = Math.max(finite(style?.letterSpacing), targetKind === "state" ? STATE_MIN_LETTER_SPACING : PROVINCE_MIN_LETTER_SPACING) + extraSpacing;
  const advances = characters.map(character => upright ? fontSize : characterAdvance(character, fontSize));
  const totalWidth = advances.reduce((sum, width) => sum + width, 0) + spacing * Math.max(0, characters.length - 1);
  const halfSpan = Math.max(fontSize / 2, totalWidth / 2);
  const glyphHeight = fontSize * 1.28 + labelDecorationSize(style);
  const baseRadians = finite(rotation) * Math.PI / 180;
  const cos = Math.cos(baseRadians);
  const sin = Math.sin(baseRadians);
  let cursor = -totalWidth / 2;
  let box = null;
  const glyphs = characters.map((character, index) => {
    const width = advances[index] + labelDecorationSize(style);
    const centerX = cursor + advances[index] / 2;
    const unit = characters.length <= 1 ? 0 : centerX / halfSpan;
    const curveY = characters.length <= 1 ? 0 : finite(bend) * ((upright ? 0.5 : 1) - unit * unit);
    const tangentRadians = characters.length <= 1 ? 0 : Math.atan2(-2 * finite(bend) * unit, halfSpan);
    const x = centerX * cos - curveY * sin;
    const y = centerX * sin + curveY * cos;
    const angle = upright ? 0 : finite(rotation) + tangentRadians * 180 / Math.PI;
    const bounds = upright ? uprightInkBox(x, y, fontSize, style) : rotatedGlyphBox(x, y, width, glyphHeight, angle);
    box = unionBoxes(box, bounds);
    cursor += advances[index] + spacing;
    return {character, x: round(x), y: round(y), angle: round(angle), width: round(width), height: round(glyphHeight), box: roundBox(bounds)};
  });
  return {
    glyphs,
    box: roundBox(box || emptyBox()),
    spacing: round(spacing),
    bend: round(bend),
    rotation: round(rotation)
  };
}

function uprightInkBox(x, y, fontSize, style) {
  const stroke = Math.max(0, finite(style?.strokeWidth));
  const blur = 2 * Math.max(0, finite(style?.shadowBlur));
  const shadowX = finite(style?.shadowOffsetX), shadowY = finite(style?.shadowOffsetY);
  const halfWidth = fontSize * (style?.italic ? 0.67 : 0.5) + stroke;
  const halfHeight = fontSize * 0.64 + stroke;
  return {
    left: x - halfWidth + Math.min(0, shadowX - blur),
    right: x + halfWidth + Math.max(0, shadowX + blur),
    top: y - halfHeight + Math.min(0, shadowY - blur),
    bottom: y + halfHeight + Math.max(0, shadowY + blur)
  };
}

// Lay out the name once at the overview projection. A camera gesture changes
// only the projection of those glyphs, never the chosen site or line breaks.
export function placeHomelandLabel({item, screen, scale, sx, sy, sites, banks = NO_BANKS, outline, fits, obstacles, peers, padding}) {
  const short = item.state?.name?.trim() || item.text;
  const key = [sx, sy, item.x, item.y, item.rotation, item.text, short].join("|");
  let cached = item.homelandLayout;
  if (!cached || cached.key !== key || cached.style !== item.resolvedStyle || cached.outline !== outline || cached.sites !== sites || cached.banks !== banks) {
    const original = fitHomelandName({item, short, sx, sy, sites: sites ?? [item], banks, outline, fits});
    const result = avoidSeatLabels(original, item, sites, sx, sy, fits);
    cached = item.homelandLayout = {key, style: item.resolvedStyle, outline, sites, banks, result};
  }
  if (!cached.result) return null;
  const {layout, site, fontSize, candidateIndex} = cached.result;
  const size = fontSize * scale;
  if (size < 6) return null;
  const anchor = {x: screen.x + (site.x - item.x) * sx * scale, y: screen.y + (site.y - item.y) * sy * scale};
  if (cached.projection?.scale !== scale) {
    const box = scaleBox(layout.box, scale);
    const glyphs = layout.glyphs.map(g => ({
      ...g, x: g.x * scale, y: g.y * scale, width: g.width * scale, height: g.height * scale, box: scaleBox(g.box, scale)
    }));
    cached.projection = {scale, box, glyphs, rootSize: symmetricRootSize(box, size)};
  }
  const projected = cached.projection;
  const box = translateBox(projected.box, anchor.x, anchor.y);
  box.parts = [];
  const glyphs = projected.glyphs.map(g => {
    const bounds = translateBox(g.box, anchor.x, anchor.y);
    if (g.character.trim()) box.parts.push(bounds);
    return {...g, box: bounds};
  });
  const cityCollides = overlapSummary(glyphs, box, obstacles, padding).count > 0;
  // 自动国名已经逐字缩进本土。远景仍用城名的 9–14 像素间隔会让窄国无故消失。
  const peerPadding = Math.min(padding, Math.max(5, (item.resolvedStyle?.strokeWidth || 0) * 2));
  const peerCollides = overlapSummary(glyphs, box, peers, peerPadding).count > 0;
  return {...layout, anchor, box, glyphs, fontSize: size, mapScale: scale, candidateIndex, rootSize: projected.rootSize,
    cityCollides, peerCollides, collides: cityCollides || peerCollides};
}

// 国名只在全图坐标中排一次。固定字号的城名随镜头放大向城市靠近，预留这段范围。
// 小省缺少能平移的余地，在国名首次定位时给它们留下一个字的净空。
function avoidSeatLabels(result, item, sites, sx, sy, fits) {
  if (!result || !(item.homelandSeats?.length || item.homelandProvinces?.length)) return result;
  const {layout, site, fontSize} = result;
  const margin = Math.max(2, fontSize * 0.12);
  const tiny = item.homelandProvinces?.some(p => p.area * sx * sy < p.size ** 2);
  const obstacles = [];
  for (const s of item.homelandSeats || []) {
    const scale = s.capital ? 1 : 1.55;
    const x = (s.x - site.x) * sx, y = (s.y - site.y) * sy;
    const half = (s.width / 2 + 1) / scale;
    obstacles.push({left: x - half, right: x + half, top: y - (s.gap + s.height + 1) / scale,
      bottom: y + 1, weight: s.capital ? 40 : 8});
    // 小省挤占净空时，仍先保护两倍至国名淡出前实际显示的城名字面。
    if (tiny) obstacles.push({left: x - s.width / 4, right: x + s.width / 4, top: y - (s.gap + s.height) / 2,
      bottom: y - s.gap / 2.8, weight: 160});
  }
  for (const p of item.homelandProvinces || []) {
    const room = Math.sqrt(p.area * sx * sy);
    if (!(room < 2.5 * p.size)) continue;
    const x = (p.x - site.x) * sx, y = (p.y - site.y) * sy;
    const r = Math.max(2, p.size * 0.86 - room / 4);
    obstacles.push({left: x - r, right: x + r, top: y - r, bottom: y + r, weight: room < p.size ? 32 : 1});
  }
  const ink = row => row.glyphs.filter(g => g.character.trim()).map(g => g.box);
  const cost = (dx, dy, boxes, limit) => {
    let sum = 0;
    for (const rect of obstacles) for (const b of boxes) {
      const w = Math.min(rect.right, b.right + dx) - Math.max(rect.left, b.left + dx);
      if (w <= 0) continue;
      const h = Math.min(rect.bottom, b.bottom + dy) - Math.max(rect.top, b.top + dy);
      if (h > 0) sum += w * h * rect.weight;
      if (sum >= limit) return sum;
    }
    return sum;
  };
  let score = cost(0, 0, ink(layout), Infinity);
  if (score === 0) return result;
  let winner = result;
  const place = (row, penalty) => {
    const boxes = ink(row);
    const sample = (x, y) => {
      const distance = Math.hypot(x, y);
      const offset = distance * 0.5 + penalty;
      if (distance > fontSize * 3 || offset >= score) return;
      const value = cost(x, y, boxes, score - offset) + offset;
      if (value >= score) return;
      const candidate = {x: site.x + x / sx, y: site.y + y / sy};
      if (!boxes.every(box => fits(box, margin, candidate))) return;
      score = value;
      winner = {...result, site: candidate, layout: row};
    };
    const b = row.box;
    for (const rect of obstacles) {
      if (!boxesOverlap(b, rect, 0)) continue;
      for (const delta of [0, -1, 1, -2, 2, -4, 4]) {
        const shift = delta * fontSize / 5;
        sample(rect.left - b.right - 1, shift);
        sample(rect.right - b.left + 1, shift);
        sample(shift, rect.top - b.bottom - 1);
        sample(shift, rect.bottom - b.top + 1);
      }
    }
    if (score > fontSize) {
      const divisions = row.spacing > fontSize * 0.6 ? 12 : 5;
      const step = fontSize / divisions;
      for (let radius = 1; radius <= divisions * 1.8 && score > radius * step / 2; radius++) {
        for (let i = -radius; i < radius; i++) {
          sample(i * step, -radius * step);
          sample(-i * step, radius * step);
          sample(-radius * step, -i * step);
          sample(radius * step, i * step);
        }
      }
    }
    for (const candidate of sites || []) sample((candidate.x - site.x) * sx, (candidate.y - site.y) * sy);
  };
  place(layout, 0);
  // 平移不能同时避开城名和边界时，只在原轴附近微调。跨海排字、手调及缩写保留原形。
  if (layout.lines && !layout.splitAt && score > fontSize && /^[\p{Script=Han}]{2,}$/u.test(item.text)
    && layout.glyphs.map(g => g.character).join("") === item.text) {
    const rows = splitHomelandName(item.text, item.state?.name?.trim() || item.text);
    const variants = rows?.every(line => Array.from(line).length >= 2) ? [rows, [item.text]] : [[item.text]];
    const axis = item.rotation;
    for (const tilt of axis ? [0, axis, axis - 8, axis + 8] : [0]) {
      const angle = tilt < -45 ? tilt + 180 : tilt;
      for (const lines of variants) {
        if (score <= fontSize || (Math.abs(angle - layout.rotation) < 0.05 && lines.length === layout.lines)) continue;
        place(homelandLineLayout(lines, item.resolvedStyle, fontSize, angle, true), fontSize);
        // 两字之间留出缝隙，让单格省名仍有落点。
        if (!tiny || item.text.length !== 2 || score <= fontSize) continue;
        for (const gap of [0.5, 0.75]) {
          place(homelandLineLayout(lines, item.resolvedStyle, fontSize, angle, true, fontSize * gap), fontSize * (1 + gap));
        }
      }
    }
  }
  return winner;
}

function scaleBox(box, scale) {
  return {left: box.left * scale, right: box.right * scale, top: box.top * scale, bottom: box.bottom * scale};
}

function fitHomelandName({item, short, sx, sy, sites, banks, outline, fits}) {
  const radians = item.rotation * Math.PI / 180;
  const dx = sx * Math.cos(radians), dy = sy * Math.sin(radians);
  const frame = outline?.frame;
  const base = positive(item.resolvedStyle.fontSize, 22);
  const width = frame ? frame.width * sx : Infinity, height = frame ? frame.height * sy : Infinity;
  const size = frame ? base * Math.min(1.15, Math.max(0.55, Math.sqrt(width * height) / 180)) : base;
  const axisScale = Math.hypot(dx, dy);
  const span = frame ? (Math.abs(dx) * width + Math.abs(dy) * height) / axisScale : Infinity;
  const horizontalSites = frame && item.rotation && Array.from(item.text).length > 1
    ? horizontalHomelandCorridors(outline, item.x, item.y, item.rotation) : [];
  const core = horizontalSites[0];
  const horizontalCore = core && core === homelandLabelSites(outline, item.x, item.y, 0).corridors[0];
  const fitsGlyphs = (layout, site, margin) => layout.glyphs.every(g => !g.character.trim() || fits(g.box, margin, site));
  let candidateIndex = 0;
  for (const name of new Set([item.text, short])) {
    const length = Array.from(name).length;
    const rows = splitHomelandName(name, short);
    const upright = /\p{Script=Han}/u.test(name);
    if (horizontalCore && length > 1) {
      const row = fitHorizontalCore({name, style: item.resolvedStyle, size, upright, core, outline, sx, sy, fitsGlyphs});
      if (row) return {...row, candidateIndex: ++candidateIndex};
    }
    const direction = (upright && Math.abs(dy) > Math.abs(dx) ? dy : dx) < 0 ? -1 : 1;
    const rotation = Math.atan2(direction * dy, direction * dx) * 180 / Math.PI;
    // Compact countries have room across the axis. An elongated country
    // naturally reads as a single line unless that line will crowd its ends.
    const preferRows = rows && length >= 4 && (length * size > span * 0.54
      || (frame && Math.max(width, height) < 1.8 * Math.min(width, height)));
    const tryHorizontalBeforeWrap = preferRows && upright && rows.some(line => Array.from(line.trim()).length === 1);
    const variants = !rows ? [[name]] : preferRows ? [rows, [name]] : [[name], rows];
    const factors = name === short ? [1, 0.82, 0.66, 0.51, 0.38] : [1, 0.82, 0.66];
    for (const factor of factors) {
      const fontSize = size * factor;
      const margin = Math.max(2, fontSize * 0.12);
      const inside = (layout, site, gap = margin) => fitsGlyphs(layout, site, gap);
      if ((horizontalSites.length && length > 1) || tryHorizontalBeforeWrap) {
        const layout = homelandLineLayout([name], item.resolvedStyle, fontSize, 0, upright);
        let site = horizontalSites.find(site => inside(layout, site));
        if (!site && tryHorizontalBeforeWrap) {
          site = sites.find(site => inside(layout, site)) ?? inlandSite(outline, layout, fontSize, sx, sy, inside);
        }
        if (site) return {layout, site, fontSize, candidateIndex: ++candidateIndex};
      }
      let compact = null;
      for (const lines of variants) {
        // A wrapped Chinese name reads across each row, then down to the next.
        // Rotating the whole block with a steep coast can put its ending above its beginning.
        const rowAngle = upright && lines.length > 1 ? 0 : rotation;
        const layout = homelandLineLayout(lines, item.resolvedStyle, fontSize, rowAngle, upright);
        candidateIndex++;
        const site = sites.find(site => inside(layout, site)) ?? inlandSite(outline, layout, fontSize, sx, sy, inside);
        if (site) {
          compact = {layout, site, fontSize, candidateIndex};
          break;
        }
      }
      if (frame && banks.length && upright && length > 1) {
        const offset = compact ? Math.hypot((compact.site.x - frame.cx) * sx, (compact.site.y - frame.cy) * sy) : Infinity;
        if (offset > fontSize / 2) {
          // A modest reduction may fit a narrower shore and bring the full
          // name back towards the centre. Keep the larger lettering on a tie.
          for (const ratio of compact ? [1, 0.875, 0.75, 0.66] : [1]) {
            if (ratio < 1 && fontSize * ratio < 12) break; // Keep the 6px visibility threshold at half zoom.
            const spread = fitAcrossShores({name, fontSize: fontSize * ratio, style: item.resolvedStyle,
              rotation, direction, sx, sy, frame, banks, inside});
            if (spread && spread.distance + fontSize / 2 + (fontSize - spread.fontSize) < offset) return spread;
          }
        }
      }
      if (compact) return compact;
      if (upright && banks.length && length > 1) {
        const bank = bankLabelLayout({name, fontSize, style: item.resolvedStyle, sx, sy, rotation, banks, inside, axisScale});
        if (bank) return {...bank, fontSize};
      }
    }
  }
  return null;
}

function inlandSite(outline, layout, fontSize, sx, sy, inside, region = outline?.frame) {
  if (!region) return null;
  for (const {left, right, y} of homelandAnchorBands(outline, layout, fontSize, sx, sy, region)) {
    const site = {x: Math.max(left, Math.min(right, region.cx)), y};
    if (inside(layout, site)) return site;
    site.x = (left + right) / 2;
    if (inside(layout, site)) return site;
  }
  return null;
}

function fitHorizontalCore({name, style, size, upright, core, outline, sx, sy, fitsGlyphs}) {
  // The midpoint of a wide transect can graze a cape. Search the rest of
  // that lobe for a legal translation before changing direction or wrapping.
  const region = {cx: core.x, cy: core.y, x0: core.x - core.span / 2, x1: core.x + core.span / 2,
    y0: core.y - core.room, y1: core.y + core.room};
  const atSize = fontSize => {
    const layout = homelandLineLayout([name], style, fontSize, 0, upright);
    const margin = Math.max(2, fontSize * 0.12);
    const inside = (row, site) => fitsGlyphs(row, site, margin);
    const site = inside(layout, core) ? core : inlandSite(outline, layout, fontSize, sx, sy, inside, region);
    return site ? {site, layout, fontSize} : null;
  };
  const fullSize = atSize(size);
  if (fullSize) return fullSize;
  // Use the existing full-name reduction limit and retain the largest fit.
  const minimum = Math.max(6, size * 0.66);
  if (minimum >= size) return null;
  let best = atSize(minimum);
  if (!best) return null;
  let upper = size;
  for (let i = 0; i < 3; i++) {
    const middle = (best.fontSize + upper) / 2;
    const trial = atSize(middle);
    if (trial) best = trial;
    else upper = middle;
  }
  return best;
}

function splitHomelandName(name, short) {
  const chars = Array.from(name);
  const han = /\p{Script=Han}/u.test(name);
  if (chars.length < (han ? 3 : 6) || (han && name === short)) return null;
  const stemStart = han ? name.indexOf(short) : -1;
  const breaks = [];
  for (let i = 1; i < chars.length; i++) {
    const left = chars.slice(0, i).join(""), right = chars.slice(i).join("");
    if (stemStart >= 0 && left.length > stemStart && left.length < stemStart + short.length) continue;
    if (!left.trim() || !right.trim()) continue;
    const wordBreak = /[\s-]$/u.test(left);
    if (!wordBreak && !(han && /\p{Script=Han}/u.test(chars[i - 1]) && /\p{Script=Han}/u.test(chars[i]))) continue;
    const polity = /^(联邦共和国|共和国|联合王国|王国|帝国|部盟|邦联|联邦|公国|汗国|国)$/.test(right);
    if (!wordBreak && left !== short && right !== short && !polity) continue;
    breaks.push({lines: [left, right], score: Math.abs(2 * i - chars.length)});
  }
  return breaks.sort((a, b) => a.score - b.score)[0]?.lines;
}

function homelandLineLayout(lines, style, fontSize, rotation, upright, extraSpacing = 0) {
  const angle = rotation * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const diagonal = upright ? 1 / Math.max(Math.abs(cos), Math.abs(sin)) : 1;
  const options = {targetKind: "state", upright, rotation, extraSpacing: fontSize * (diagonal - 1) + extraSpacing};
  const glyphs = [];
  let box = null;
  const fittedStyle = homelandStyleAtSize(style, fontSize);
  for (const [row, line] of lines.entries()) {
    const offset = (row - (lines.length - 1) / 2) * fontSize * 1.28 * diagonal;
    const lineLayout = createPoliticalLabelGlyphLayout(line, fittedStyle, options);
    for (const glyph of lineLayout.glyphs) {
      const bounds = translateBox(glyph.box, -sin * offset, cos * offset);
      glyphs.push({...glyph, x: glyph.x - sin * offset, y: glyph.y + cos * offset, box: bounds});
      box = unionBoxes(box, bounds);
    }
  }
  return {glyphs, box, lines: lines.length, bend: 0, rotation, spacing: Math.max(STATE_MIN_LETTER_SPACING, finite(style.letterSpacing)) + options.extraSpacing};
}

function homelandStyleAtSize(style, fontSize) {
  const ratio = fontSize / positive(style.fontSize, 22);
  return {...style, fontSize, strokeWidth: finite(style.strokeWidth) * ratio};
}

function fitAcrossShores({name, fontSize, style, rotation, direction, sx, sy, frame, banks, inside}) {
  const normal = homelandLineLayout([name], style, fontSize, rotation, true);
  const count = normal.glyphs.length;
  const margin = Math.max(2, fontSize * 0.12);
  // A sloping coast can clip one corner of a glyph centred on the scanline.
  // Try translations within its existing margin before reducing the type.
  const shifts = [0, -margin / 2, margin / 2];
  let best = null;
  for (const [index, bank] of banks.entries()) {
    if (!bank.shores) continue;
    const [a, b] = bank.shores;
    const first = direction > 0 ? a : b;
    // The centres of two consecutive groups are half the character count
    // apart, measured in advances, regardless of which pair surrounds the bay.
    const step = 2 * Math.hypot((a.x - b.x) * sx, (a.y - b.y) * sy) / count;
    const extra = step - fontSize - normal.spacing;
    if (extra < 0) continue;
    const layout = homelandLineLayout([name], style, fontSize, rotation, true, extra);
    for (let i = 1; i < count; i++) {
      const firstGlyph = layout.glyphs[0], lastOnShore = layout.glyphs[i - 1];
      const x = first.x - (firstGlyph.x + lastOnShore.x) / (2 * sx);
      const y = first.y - (firstGlyph.y + lastOnShore.y) / (2 * sy);
      for (const dx of shifts) for (const dy of shifts) {
        const site = {x: x + dx / sx, y: y + dy / sy};
        const distance = Math.hypot((site.x - frame.cx) * sx, (site.y - frame.cy) * sy);
        if ((!best || distance < best.distance) && inside(layout, site, margin)) {
          best = {layout: {...layout, splitAt: i}, site, fontSize, distance, candidateIndex: -1 - index};
        }
      }
    }
  }
  return best;
}

function bankLabelLayout({name, fontSize, style, sx, sy, rotation, banks, inside, axisScale}) {
  // Try the smallest tracking first. Any adjacent pair may straddle the water.
  for (const extraEm of [0, 0.125, 0.25, 0.375, 0.5]) {
    const layout = homelandLineLayout([name], style, fontSize, rotation, true, fontSize * extraEm);
    const {glyphs} = layout;
    for (const [bankIndex, bank] of banks.entries()) {
      if (bank.gap * axisScale >= fontSize + layout.spacing) continue;
      for (let i = 1; i < glyphs.length; i++) {
        const a = glyphs[i - 1], b = glyphs[i];
        const site = {x: bank.x - (a.x + b.x) / (2 * sx), y: bank.y - (a.y + b.y) / (2 * sy)};
        if (inside(layout, site)) {
          return {layout: {...layout, splitAt: i}, site, candidateIndex: -1 - bankIndex};
        }
      }
    }
  }
  return null;
}

// 先排的大省名不能独占邻省的落点。只查询附近尚未排版的中心，作为软约束。
export function provinceLabelSites(items, project) {
  const sites = [];
  for (const [order, item] of items.entries()) {
    if (item.targetKind !== "province" || item.manualPath || !Number(item.resolvedStyle?.opacity ?? 1)) continue;
    const {x, y} = project(item);
    const radius = positive(item.resolvedStyle?.fontSize, 18) * 0.8;
    sites.push({order, x, y, left: x - radius, top: y - radius, right: x + radius, bottom: y + radius});
  }
  sites.sort((a, b) => a.x - b.x);
  return (order, screen, reach) => {
    let first = 0, end = sites.length;
    while (first < end) {
      const mid = (first + end) >>> 1;
      if (sites[mid].x < screen.x - reach) first = mid + 1;
      else end = mid;
    }
    const nearby = [];
    for (let i = first; i < sites.length && sites[i].x <= screen.x + reach; i++) {
      const site = sites[i];
      if (site.order > order && Math.abs(site.y - screen.y) <= reach) nearby.push(site);
    }
    return nearby;
  };
}

// 常规排版已经重叠或跑到邻省时，才在原有两字左右的半径内细找空位。
const localOffsets = [];
for (let x = -3; x <= 3; x++) {
  for (let y = -3; y <= 3; y++) {
    if ((!x && !y) || x * x + y * y > 10) continue;
    localOffsets.push({x: x * 2 / 3, y: y * 2 / 3});
  }
}
// 初轮仍有遮挡时，交错取相邻候选之间的空隙，搜索半径不变。
for (let x = -5; x <= 5; x += 2) {
  for (let y = -5; y <= 5; y += 2) {
    if (x * x + y * y <= 40) localOffsets.push({x: x / 3, y: y / 3});
  }
}

export function provinceCandidateReach(item) {
  const style = item?.resolvedStyle;
  const fontSize = positive(style?.fontSize, 18);
  return fontSize * 4 + labelDecorationSize(style)
    + String(item?.text || "").length * (fontSize + Math.max(1, finite(style?.letterSpacing)));
}

export function resolvePoliticalLabelPlacement({item, screen, obstacles = [], peers = [], provinceSites = null, order = 0, viewport, padding = 0, locked = false, anchorAllowed = null, provinceAnchorRank = null, preferredCandidateIndex = null, retainPreferred = false} = {}) {
  const targetKind = item?.targetKind === "state" ? "state" : "province";
  const fontSize = positive(item?.resolvedStyle?.fontSize, targetKind === "state" ? 30 : 18);
  const rotation = finite(item?.rotation);
  const candidates = politicalCandidateSpecs(fontSize, rotation, locked);
  const autoProvince = targetKind === "province" && !locked;
  const vertical = targetKind === "province" && !rotation && !item?.manualPath && /^[\p{Script=Han}]+$/u.test(item?.text);
  // 位置锁只固定世界锚点。纯汉字仍可在同一点竖排，不能因此压住已有的城名。
  if (locked && vertical) candidates.push({x: 0, y: 0, bend: 0, upright: true});
  const compareInk = autoProvince || vertical;
  let reserved = [];
  if (autoProvince) {
    const reach = provinceCandidateReach(item);
    if (viewport && screen && !retainPreferred && (screen.x + reach < viewport.left || screen.y + reach < viewport.top
      || screen.x - reach > viewport.right || screen.y - reach > viewport.bottom)) {
      return fallbackPlacement(item, screen, targetKind, rotation);
    }
    if (screen) {
      const nearby = {left: screen.x - reach, right: screen.x + reach, top: screen.y - reach, bottom: screen.y + reach};
      const close = box => boxesOverlap(nearby, box, padding);
      if (obstacles.length > 16) obstacles = obstacles.filter(close);
      if (peers.length > 16) peers = peers.filter(close);
      if (provinceSites) reserved = provinceSites(order, screen, reach);
    }
    for (const dx of [-fontSize, fontSize]) {
      for (const dy of [-fontSize, fontSize]) candidates.push({x: dx, y: dy, bend: 0});
    }
    for (const offset of [-fontSize / 2, fontSize / 2]) {
      candidates.push({x: offset, y: 0, bend: 0}, {x: 0, y: offset, bend: 0});
    }
    if (vertical) {
      for (const x of [0, -fontSize, fontSize]) candidates.push({x, y: 0, bend: 0, upright: true});
    }
  }
  const layouts = new Map();
  const count = candidates.length + (autoProvince ? localOffsets.length * (vertical ? 2 : 1) : 0);
  const candidateOrder = preferredCandidateIndex == null ? null : preferredCandidateOrder(count, preferredCandidateIndex);
  let best = null;
  let refine = false;

  for (let cursor = 0; cursor < count; cursor++) {
    const index = candidateOrder ? candidateOrder[cursor] : cursor;
    let spec = candidates[index];
    if (!spec) {
      if (!refine && !candidateOrder && best) break;
      const local = index - candidates.length;
      const offset = localOffsets[vertical ? local >> 1 : local];
      spec = {x: offset.x * fontSize, y: offset.y * fontSize, bend: 0, upright: vertical && local % 2 === 1};
    }
    const key = spec.upright ? "vertical" : spec.bend;
    if (!layouts.has(key)) layouts.set(key, createPoliticalLabelGlyphLayout(item?.text, item?.resolvedStyle, {
      targetKind, rotation: spec.upright ? 90 : rotation, upright: spec.upright, bend: spec.bend
    }));
    const layout = layouts.get(key);
    const anchor = {x: finite(screen?.x) + spec.x, y: finite(screen?.y) + spec.y};
    if (!locked && typeof anchorAllowed === "function" && !anchorAllowed(anchor)) continue;
    const box = translateBox(layout.box, anchor.x, anchor.y);
    const limit = autoProvince && best && !retainPreferred ? best.score : Infinity;
    // 只要已有遮挡超过最佳得分就无需再采样地块或分配整套字形。
    const obstacleOverlap = overlapSummary(layout.glyphs, box, obstacles, padding, compareInk, anchor, limit / 4);
    const cityCost = obstacleOverlap.ink * 4;
    if (cityCost >= limit) continue;
    const peerOverlap = overlapSummary(layout.glyphs, box, peers, padding, compareInk, anchor, (limit - cityCost) / 1.5);
    const inkCost = cityCost + peerOverlap.ink * 1.5;
    if (inkCost >= limit) continue;
    const overflow = viewportOverflow(box, viewport, 8);
    const reservedArea = reserved.length ? overlapSummary(layout.glyphs, box, reserved, 0, true, anchor).area : 0;
    const overlapCost = inkCost + reservedArea * 0.45
      + (obstacleOverlap.area + peerOverlap.area) * 0.007 + overflow * fontSize
      + Math.min(index, candidates.length) * 0.1 + Math.hypot(spec.x, spec.y) * 0.2;
    if (overlapCost >= limit) continue;
    const glyphs = layout.glyphs.map(glyph => ({...glyph, box: translateBox(glyph.box, anchor.x, anchor.y)}));
    const location = autoProvince && provinceAnchorRank ? provinceAnchorRank(box, glyphs) : 0;
    // 省名必须保留。避让无解时优先减少字形实际遮挡，不能只数碰到了几个外框。
    const score = compareInk
      ? location * fontSize ** 2 + overlapCost
      : (obstacleOverlap.count + peerOverlap.count) * 1e7 + (obstacleOverlap.area + peerOverlap.area) * 100 + overflow * 1000 + index;
    const candidate = {
      anchor,
      glyphs,
      box,
      rootSize: symmetricRootSize(layout.box, fontSize),
      bend: layout.bend,
      rotation: layout.rotation,
      spacing: layout.spacing,
      candidateIndex: index,
      cityCollides: obstacleOverlap.count > 0,
      peerCollides: peerOverlap.count > 0,
      collides: obstacleOverlap.count > 0 || peerOverlap.count > 0,
      onScreen: overflow === 0,
      score
    };
    if (retainPreferred && index === Number(preferredCandidateIndex)) return candidate;
    if (!candidate.collides && candidate.onScreen && !location && !reservedArea) return candidate;
    if (!best || candidate.score < best.score) {
      best = candidate;
      refine = location >= 0.75 || obstacleOverlap.ink + peerOverlap.ink > 2;
    }
  }

  return best || fallbackPlacement(item, screen, targetKind, rotation);
}

export function restorePoliticalLabelPlacementSnapshot(item, screen) {
  const snapshot = item?.politicalPlacementSnapshot;
  const offsetX = Number(item?.politicalOffsetX);
  const offsetY = Number(item?.politicalOffsetY);
  const boxOffset = snapshot?.boxOffset;
  const rootSize = snapshot?.rootSize;
  if (!snapshot
    || !Number.isFinite(offsetX)
    || !Number.isFinite(offsetY)
    || !Number.isInteger(snapshot.candidateIndex)
    || !Number.isFinite(snapshot.bend)
    || !rootSize
    || !Number.isFinite(rootSize.width)
    || !Number.isFinite(rootSize.height)
    || !Array.isArray(snapshot.glyphs)
    || !boxOffset
    || ![boxOffset.left, boxOffset.right, boxOffset.top, boxOffset.bottom].every(Number.isFinite)
    || typeof snapshot.collides !== "boolean"
    || typeof snapshot.cityCollides !== "boolean") return null;
  const anchor = {x: finite(screen?.x) + offsetX, y: finite(screen?.y) + offsetY};
  const dx = anchor.x - (snapshot.anchor?.x ?? anchor.x);
  const dy = anchor.y - (snapshot.anchor?.y ?? anchor.y);
  return {
    anchor,
    fontSize: snapshot.fontSize,
    candidateIndex: snapshot.candidateIndex,
    splitAt: snapshot.splitAt,
    bend: snapshot.bend,
    rootSize: snapshot.rootSize,
    glyphs: dx || dy ? snapshot.glyphs.map(glyph => ({...glyph, box: translateBox(glyph.box, dx, dy)})) : snapshot.glyphs,
    box: {
      left: anchor.x + boxOffset.left,
      right: anchor.x + boxOffset.right,
      top: anchor.y + boxOffset.top,
      bottom: anchor.y + boxOffset.bottom
    },
    collides: snapshot.collides,
    cityCollides: snapshot.cityCollides,
    peerCollides: false
  };
}

function fallbackPlacement(item, screen, targetKind, rotation) {
  const layout = createPoliticalLabelGlyphLayout(item?.text, item?.resolvedStyle, {targetKind, rotation, bend: 0});
  const anchor = {x: finite(screen?.x), y: finite(screen?.y)};
  return placePoliticalGlyphs(layout, anchor, positive(item?.resolvedStyle?.fontSize, targetKind === "state" ? 30 : 18));
}

export function placePoliticalGlyphs(layout, anchor, fontSize, obstacles = [], peers = [], padding = 0) {
  const glyphs = layout.glyphs.map(glyph => ({...glyph, box: translateBox(glyph.box, anchor.x, anchor.y)}));
  const box = translateBox(layout.box, anchor.x, anchor.y);
  const cityCollides = overlapSummary(glyphs, box, obstacles, padding).count > 0;
  const peerCollides = overlapSummary(glyphs, box, peers, padding).count > 0;
  return {...layout, anchor, glyphs, box, rootSize: symmetricRootSize(layout.box, fontSize), candidateIndex: 0,
    cityCollides, peerCollides, collides: cityCollides || peerCollides, onScreen: true, score: Infinity};
}

function politicalCandidateSpecs(fontSize, rotation, locked) {
  if (locked) return [{x: 0, y: 0, bend: 0}];
  const radians = rotation * Math.PI / 180;
  const tangent = {x: Math.cos(radians), y: Math.sin(radians)};
  const normal = {x: -tangent.y, y: tangent.x};
  const curve = Math.min(18, Math.max(7, fontSize * 0.58));
  const near = fontSize * 1.2;
  const far = fontSize * 2.15;
  const along = fontSize * 1.45;
  return [
    candidateOffset(tangent, normal, 0, 0, 0),
    candidateOffset(tangent, normal, 0, 0, -curve),
    candidateOffset(tangent, normal, 0, 0, curve),
    candidateOffset(tangent, normal, 0, -near, 0),
    candidateOffset(tangent, normal, 0, near, 0),
    candidateOffset(tangent, normal, 0, -near, -curve),
    candidateOffset(tangent, normal, 0, near, curve),
    candidateOffset(tangent, normal, -along, 0, 0),
    candidateOffset(tangent, normal, along, 0, 0),
    candidateOffset(tangent, normal, 0, -far, 0),
    candidateOffset(tangent, normal, 0, far, 0),
    candidateOffset(tangent, normal, 0, -far, curve),
    candidateOffset(tangent, normal, 0, far, -curve)
  ];
}

function candidateOffset(tangent, normal, along, across, bend) {
  return {
    x: tangent.x * along + normal.x * across,
    y: tangent.y * along + normal.y * across,
    bend
  };
}

function overlapSummary(glyphs, candidateBox, boxes, padding, measureInk = false, anchor = null, inkLimit = Infinity) {
  let ink = 0;
  let count = 0;
  let area = 0;
  const dx = anchor?.x ?? 0, dy = anchor?.y ?? 0;
  const start = Math.max(0, boxes.length - 900);
  for (let index = start; index < boxes.length; index++) {
    const obstacle = boxes[index];
    if (!boxesOverlap(candidateBox, obstacle, padding)) continue;
    for (const glyph of glyphs) {
      if (!glyph.character.trim()) continue;
      const left = glyph.box.left + dx, right = glyph.box.right + dx;
      const top = glyph.box.top + dy, bottom = glyph.box.bottom + dy;
      let overlap = 0;
      let covered = 0;
      const parts = obstacle.parts;
      for (let i = 0; i < (parts ? parts.length : 1); i++) {
        const part = parts ? parts[i] : obstacle;
        if (right + padding <= part.left || left - padding >= part.right
          || bottom + padding <= part.top || top - padding >= part.bottom) continue;
        const width = Math.min(right + padding, part.right) - Math.max(left - padding, part.left);
        const height = Math.min(bottom + padding, part.bottom) - Math.max(top - padding, part.top);
        overlap += width * height;
        if (measureInk && padding) {
          const w = Math.min(right, part.right) - Math.max(left, part.left);
          const h = Math.min(bottom, part.bottom) - Math.max(top, part.top);
          if (w > 0 && h > 0) covered += w * h;
        }
      }
      if (overlap <= 0) continue;
      count++;
      area += overlap;
      if (!measureInk) break;
      ink += padding ? covered : overlap;
      if (ink > inkLimit) return {count, area, ink};
    }
  }
  return {count, area, ink};
}

function viewportOverflow(box, viewport, margin) {
  if (!viewport) return 0;
  const left = finite(viewport.left);
  const top = finite(viewport.top);
  const right = Number.isFinite(Number(viewport.right)) ? Number(viewport.right) : finite(viewport.width);
  const bottom = Number.isFinite(Number(viewport.bottom)) ? Number(viewport.bottom) : finite(viewport.height);
  return Math.max(0, left + margin - box.left)
    + Math.max(0, top + margin - box.top)
    + Math.max(0, box.right - (right - margin))
    + Math.max(0, box.bottom - (bottom - margin));
}

function preferredCandidateOrder(length, preferredCandidateIndex) {
  const preferred = Number(preferredCandidateIndex);
  const order = Array.from({length}, (_, index) => index);
  if (!Number.isInteger(preferred) || preferred < 0 || preferred >= length) return order;
  return [preferred, ...order.filter(index => index !== preferred)];
}

function symmetricRootSize(box, fontSize) {
  return {
    width: round(Math.max(fontSize, Math.max(Math.abs(box.left), Math.abs(box.right)) * 2)),
    height: round(Math.max(fontSize, Math.max(Math.abs(box.top), Math.abs(box.bottom)) * 2))
  };
}

function characterAdvance(character, fontSize) {
  if (/\s/u.test(character)) return fontSize * 0.42;
  if (/[\u2E80-\u9FFF]/u.test(character)) return fontSize * 0.96;
  if (/[A-ZMW]/.test(character)) return fontSize * 0.72;
  return fontSize * 0.57;
}

function labelDecorationSize(style) {
  return Math.max(0, finite(style?.strokeWidth)) * 2
    + Math.abs(finite(style?.shadowOffsetX))
    + Math.abs(finite(style?.shadowOffsetY))
    + Math.max(0, finite(style?.shadowBlur));
}

function rotatedGlyphBox(x, y, width, height, angle) {
  const radians = angle * Math.PI / 180;
  const cos = Math.abs(Math.cos(radians)), sin = Math.abs(Math.sin(radians));
  const boxWidth = width * cos + height * sin;
  const boxHeight = width * sin + height * cos;
  return {left: x - boxWidth / 2, right: x + boxWidth / 2, top: y - boxHeight / 2, bottom: y + boxHeight / 2};
}

function unionBoxes(left, right) {
  if (!left) return {...right};
  return {
    left: Math.min(left.left, right.left),
    right: Math.max(left.right, right.right),
    top: Math.min(left.top, right.top),
    bottom: Math.max(left.bottom, right.bottom)
  };
}

function translateBox(box, x, y) {
  return {left: box.left + x, right: box.right + x, top: box.top + y, bottom: box.bottom + y};
}

function boxesOverlap(a, b, padding) {
  return a.left - padding < b.right && a.right + padding > b.left && a.top - padding < b.bottom && a.bottom + padding > b.top;
}

function emptyBox() {
  return {left: 0, right: 0, top: 0, bottom: 0};
}

function roundBox(box) {
  return {left: round(box.left), right: round(box.right), top: round(box.top), bottom: round(box.bottom)};
}

function finite(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function positive(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}

function round(value) {
  return Math.round(finite(value) * 1000) / 1000;
}
