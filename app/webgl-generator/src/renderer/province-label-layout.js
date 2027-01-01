import {gridCellForLabel, pointInGridCell} from "../geometry/grid-point.js";
import {colorForHeight, hexToRgba, isLandCell} from "./color-modes.js";
import {createPoliticalLabelGlyphLayout, placePoliticalGlyphs, restorePoliticalLabelPlacementSnapshot} from "./political-label-layout.js";

// 只在默认高度图的近景调用。按整词的中位底色选一种墨色，避免逐字变色或向存档写入显示样式。
export function provinceInkSampler(map, origin, rect, scale, viewOptions) {
  const {grid, metadata} = map;
  const luminance = new Map();
  const sx = rect.width * scale / metadata.graphWidth, sy = rect.height * scale / metadata.graphHeight;
  const linear = c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  return ({anchor, glyphs}) => {
    const levels = [];
    for (const glyph of glyphs) {
      if (!glyph.character.trim()) continue;
      const x = (anchor.x - origin.x + glyph.x) / sx, y = (anchor.y - origin.y + glyph.y) / sy;
      if (x < 0 || y < 0 || x > metadata.graphWidth || y > metadata.graphHeight) continue;
      const height = grid.cells.h?.[gridCellForLabel(grid, x, y, metadata)];
      if (!Number.isFinite(height)) continue;
      if (!luminance.has(height)) {
        const rgb = colorForHeight(height, map.layers || {}, viewOptions);
        if (!rgb) continue;
        luminance.set(height, 0.2126 * linear(rgb[0]) + 0.7152 * linear(rgb[1]) + 0.0722 * linear(rgb[2]));
      }
      levels.push(luminance.get(height));
    }
    if (!levels.length) return null;
    levels.sort((a, b) => a - b);
    return levels[levels.length >> 1] < 0.174 ? "#fff3ea" : "#310e1d";
  };
}

// 省名只在排版期间查询当前归属。Pack 的极点可能落在海上，两个格网的省份也不一定相同。
function landSites(map, origin, rect, scale, owners, heightOptions, previousGroups) {
  const {grid, metadata} = map;
  const sx = rect.width * scale / metadata.graphWidth, sy = rect.height * scale / metadata.graphHeight;
  const ids = grid.cells.province;
  const groups = previousGroups ?? new Map();
  if (!previousGroups) for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const land = isLandCell(i, map);
    if (owners) owners[i] = land ? id || 0 : -1;
    if (!id || !land) continue;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(i);
  }
  function at(x, y) {
    const wx = (x - origin.x) / sx, wy = (y - origin.y) / sy;
    if (wx < 0 || wy < 0 || wx > metadata.graphWidth || wy > metadata.graphHeight) return -1;
    const i = gridCellForLabel(grid, wx, wy, metadata);
    return i !== null && (owners ? owners[i] >= 0 : isLandCell(i, map)) ? i : -1;
  }
  function owner(x, y, site) {
    if (site?.owner !== undefined) return site.owner;
    // 均值点也可能落到凹多边形外，确认包含关系后才能省掉完整查找。
    const cell = site?.cell !== undefined && pointInGridCell(grid, site.cell, (x - origin.x) / sx, (y - origin.y) / sy)
      ? site.cell : at(x, y);
    if (site) site.owner = cell < 0 ? -1 : ids[cell] || 0;
    return cell < 0 ? -1 : ids[cell] || 0;
  }
  // 山地可能和字色相近。仅在高度视图为自动省名择位，不改变字色、描边或透明度。
  const heightColors = new Map();
  function contrastCost(cell, ink) {
    if (!ink || cell < 0) return 0;
    const height = grid.cells.h[cell];
    let color = heightColors.get(height);
    if (!color) {
      color = colorForHeight(height, map.layers || {}, heightOptions);
      heightColors.set(height, color);
    }
    const delta = Math.max(Math.abs(color[0] - ink[0]), Math.abs(color[1] - ink[1]), Math.abs(color[2] - ink[2]));
    return Math.max(0, 0.18 - delta) * 65;
  }
  // 细分后的母格站点不一定还在子格内。从实际多边形内部向各个顶点取样。
  function centers(cells) {
    const out = [];
    for (const i of cells) {
      const ring = grid.cells.v[i];
      if (!ring?.length) continue;
      let x = 0, y = 0;
      for (const v of ring) {
        const p = grid.vertices.p[v];
        x += p[0];
        y += p[1];
      }
      out.push({cell: i, x: origin.x + sx * x / ring.length, y: origin.y + sy * y / ring.length, ring});
    }
    return out;
  }
  function inset({x, y, ring, cell}, visit) {
    for (const v of ring) {
      const p = grid.vertices.p[v];
      visit(x * 0.1 + (origin.x + p[0] * sx) * 0.9, y * 0.1 + (origin.y + p[1] * sy) * 0.9, {cell});
    }
  }
  return {groups, owner, at, contrastCost, centers, inset};
}

function overlaps(a, b, padding = 0) {
  return a.left < b.right + padding && a.right > b.left - padding && a.top < b.bottom + padding && a.bottom > b.top - padding;
}

// 行框上下各有约 0.14em 留白，字面重叠优先于行间净空。拾取、导出仍使用完整字框。
function inkBox(box, em) {
  const inset = (box.bottom - box.top) * 0.105;
  const pad = Math.max(0, (em * 1.05 - (box.right - box.left)) / 2);
  return {left: box.left - pad, top: box.top + inset, right: box.right + pad, bottom: box.bottom - inset};
}

// 放大预览沿用屏幕偏移。地块中心的候选序号相同，不代表新旧像素偏移相同。
// 只在最终排版完成后尝试保留原位，避免改变其它省名和后排城镇的避让顺序。
function keepZoomAnchor(row, sites, rect, obstacles, peers, padding, zoomChangesIcons) {
  const {item, screen, size, position} = row;
  if (!item.politicalPlacementSnapshot?.projection) return;
  const saved = restorePoliticalLabelPlacementSnapshot(item, screen);
  if (!saved || sites.owner(saved.anchor.x, saved.anchor.y) !== item.targetId) return;
  const visible = b => b.right > 8 && b.bottom > 8 && b.left < rect.width - 8 && b.top < rect.height - 8;
  if (!visible(saved.box) || !visible(position.box)) return;
  const layout = row.layouts.find(({glyphs}) => glyphs.length === saved.glyphs.length && glyphs.every((g, i) =>
    g.character === saved.glyphs[i].character && g.x === saved.glyphs[i].x && g.y === saved.glyphs[i].y));
  if (!layout) return;
  const land = glyphs => glyphs.reduce((n, g) => n + Number(sites.at((g.box.left + g.box.right) / 2, (g.box.top + g.box.bottom) / 2) >= 0), 0);
  if (land(saved.glyphs) < land(position.glyphs)) return;
  for (const glyph of saved.glyphs) {
    const ink = inkBox(glyph.box, size);
    if (row.fixed.some(b => overlaps(ink, b)) || peers.some(b => overlaps(ink, b)
      && (b.parts ?? [b]).some(p => overlaps(ink, inkBox(p, size))))) return;
  }
  const placed = placePoliticalGlyphs(layout, saved.anchor, size, obstacles, peers, padding);
  placed.box.parts = placed.glyphs.filter(g => g.character.trim()).map(g => g.box);
  if (zoomChangesIcons?.(placed.box, position.box)) return;
  placed.candidateIndex = saved.candidateIndex;
  placed.projection = position.projection;
  return placed;
}

// 新障碍只能增加代价。首选字框未碰到任何新增障碍时，次优位置不会超过它。
function unaffectedSite(row, fixed, reserved) {
  const match = row.initial;
  if (!match) return;
  const {anchor, layout} = match;
  const box = {left: anchor.x + layout.box.left - 0.5, right: anchor.x + layout.box.right + 0.5,
    top: anchor.y + layout.box.top + row.size * 0.13, bottom: anchor.y + layout.box.bottom - row.size * 0.13};
  for (let i = row.fixed.length; i < fixed.length; i++) if (overlaps(box, fixed[i], 4)) return;
  if (!reserved.some(b => overlaps(box, b))) return match;
}

function bestSite(row, sites, fixed, reserved) {
  const {item, screen, size, cells, layouts} = row;
  let best = Infinity, winner;
  let cursor = 0;
  function visit(x, y, site) {
    const candidate = cursor;
    cursor += layouts.length;
    const dx = x - screen.x, dy = y - screen.y;
    if (Math.abs(dx) > best * 5 || Math.abs(dy) > best * 5) return;
    const offset = Math.hypot(dx, dy) * 0.2;
    if (offset >= best) return;
    for (let i = 0; i < layouts.length; i++) {
      const layout = layouts[i];
      let score = offset + i * 4;
      if (score >= best) continue;
      const left = x + layout.box.left - 0.5, right = x + layout.box.right + 0.5;
      const top = y + layout.box.top + size * 0.13, bottom = y + layout.box.bottom - size * 0.13;
      for (let j = 0; j < fixed.length; j++) {
        const b = fixed[j];
        if (left >= b.right + 4 || right <= b.left - 4 || top >= b.bottom + 4 || bottom <= b.top - 4) continue;
        const w = Math.min(right, b.right) - Math.max(left, b.left);
        const h = Math.min(bottom, b.bottom) - Math.max(top, b.top);
        score += 0.016 * (4 + w) * (4 + h);
        if (w > 0 && h > 0) score += w * h * 10;
        if (score >= best) break;
      }
      if (score >= best) continue;
      for (const b of reserved) {
        if (left >= b.right || right <= b.left || top >= b.bottom || bottom <= b.top) continue;
        const w = Math.min(right, b.right) - Math.max(left, b.left);
        const h = Math.min(bottom, b.bottom) - Math.max(top, b.top);
        if (w > 0 && h > 0) score += w * h * 0.08;
      }
      if (score >= best) continue;
      let geography = site?.cost?.[i];
      if (geography == null) {
        const owner = sites.owner(x, y, site);
        if (owner < 0 || (cells.length && owner !== item.targetId)) continue;
        const {glyphs} = layout;
        const cell = g => sites.at(x + g.x, y + g.y);
        const first = cell(glyphs[0]);
        if (first < 0 && score + 14 >= best) continue;
        const last = glyphs.length === 1 ? first : cell(glyphs.at(-1));
        const ends = Number(first < 0) + Number(last < 0);
        geography = ends * 14;
        if (score + geography >= best) continue;
        let contrast = Math.max(sites.contrastCost(first, row.inkColor), sites.contrastCost(last, row.inkColor));
        if (score + (geography + contrast) >= best) continue;
        if (ends === 2 || row.inkColor) {
          let allAtSea = ends === 2;
          for (let j = 1; j < glyphs.length - 1; j++) {
            const middle = cell(glyphs[j]);
            if (middle >= 0) allAtSea = false;
            contrast = Math.max(contrast, sites.contrastCost(middle, row.inkColor));
          }
          if (allAtSea) geography += size ** 2 * 3;
        }
        geography += contrast;
        if (site) (site.cost ??= [])[i] = geography;
      }
      score += geography;
      if (score < best) {
        best = score;
        winner = {layout, anchor: {x, y}, score, candidateIndex: candidate + i};
      }
    }
  }
  visit(screen.x, screen.y, screen);
  if (best > 1 && cells.length) {
    row.centers ??= sites.centers(cells);
    for (const p of row.centers) {
      if (Math.abs(p.x - screen.x) <= size * 3.5 && Math.abs(p.y - screen.y) <= size * 3.5) visit(p.x, p.y, p);
    }
    if (best > 24) for (const p of row.centers) {
      if (cells.length <= 12 || Math.hypot(p.x - screen.x, p.y - screen.y) <= size * 4.5) sites.inset(p, visit);
    }
    if (!winner) for (const p of row.centers) visit(p.x, p.y, p);
  }
  // 只有 Pack 归属时仍保留省名，在极点附近找陆地，不回写任何归属。
  if (best > 20 && !cells.length) {
    for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) visit(screen.x + i * size / 3, screen.y + j * size / 3);
  }
  return winner;
}

// 同一张图的选中框与详情刷新可能连续触发多次绘制。仅在标签、投影、遮挡和实际陆格归属
// 均未改变时复用上次排版。格子列会被画笔原地改写，不能只检查数组引用。
const lastLayouts = new WeakMap();
// 锁定后仍需复用排版，但不能覆盖撤销时要恢复的缩放落点。每份标签列表各保留一份。
const lockedLayouts = new WeakMap();

// 局部编辑会替换列表，但保留其余标签。让缓存跟随列表释放，避免整图历史长期持有旧 DOM。
export function retainProvinceLayout(previous, next) {
  for (const layouts of [lastLayouts, lockedLayouts]) {
    const cached = layouts.get(previous);
    if (cached) layouts.set(next, cached);
  }
}

function layoutInputs(items, origin, rect, scale, viewport, obstacles, states, padding) {
  const values = [origin.x, origin.y, rect.width, rect.height, scale, padding,
    viewport.left, viewport.right, viewport.top, viewport.bottom, obstacles.length, states.length];
  for (const item of items) {
    if (item.targetKind !== "province") continue;
    if (item.manualPath || item.rotation) return null;
    const style = item.resolvedStyle;
    values.push(item, item.text, item.targetId, item.x, item.y, item.minScale, Boolean(item.layout?.locked), style.italic, style.color, style.opacity, style.fontSize,
      style.letterSpacing, style.strokeWidth, style.shadowOffsetX, style.shadowOffsetY, style.shadowBlur);
  }
  for (const group of [obstacles, states]) for (const box of group) {
    values.push(box.left, box.top, box.right, box.bottom, box.parts?.length);
    for (const p of box.parts || []) values.push(p.left, p.top, p.right, p.bottom);
  }
  return values;
}

// 高度、陆海或几何改变会影响邻省字形，整批失效。单纯改归属只影响转出和转入两省的候选点。
function changedOwners(map, owners, heights) {
  const changed = new Set();
  const ids = map.grid.cells.province;
  if (owners.length !== ids.length) return null;
  for (let i = 0; i < ids.length; i++) {
    if (heights && heights[i] !== map.grid.cells.h?.[i]) return null;
    const owner = isLandCell(i, map) ? ids[i] || 0 : -1;
    if (owners[i] === owner) continue;
    if (owners[i] < 0 || owner < 0) return null;
    changed.add(owners[i]);
    changed.add(owner);
  }
  return changed;
}

function equalInputs(a, b) {
  return a?.length === b.length && b.every((value, i) => a[i] === value);
}

// 每次仍按全局顺序安放。仅在本省的字形、候选区域及本轮所有局部障碍完全相同时复用搜索结果。
function searchSite(row, sites, fixed, reserved, phase) {
  if (!row.memo) return bestSite(row, sites, fixed, reserved);
  const boxes = [fixed.length];
  for (const group of [fixed, reserved]) for (const b of group) boxes.push(b.left, b.top, b.right, b.bottom);
  const prior = row.previous?.[phase];
  const match = prior && equalInputs(prior.boxes, boxes) ? prior.match : bestSite(row, sites, fixed, reserved);
  row.memo[phase] = {boxes, match};
  return match;
}

export function placeProvinceLabels({map, items, project, rect, scale, viewport, obstacles, states, padding, pan = false, zoomIn = false, holdPositions = false, zoomChangesIcons, fixedPlacement, cacheKey, heightOptions = null}) {
  const result = new Map();
  const {grid} = map;
  if (!grid?.metadata || !grid.cells?.province || !grid.cells.v || !grid.vertices?.p || !rect.width || !rect.height) return result;
  const origin = project(0, 0);
  const inputs = cacheKey && layoutInputs(items, origin, rect, scale, viewport, obstacles, states, padding);
  const height = heightOptions && grid.cells.h;
  const projection = inputs && [origin.x, origin.y, rect.width, rect.height, scale, map.metadata.graphWidth, map.metadata.graphHeight,
    Boolean(height), heightOptions?.visualTheme, grid.cells.v, grid.vertices.p];
  if (inputs) inputs.push(...projection);
  const layouts = inputs && items.some(item => item.targetKind === "province" && item.layout?.locked) ? lockedLayouts : lastLayouts;
  const cached = inputs && layouts.get(cacheKey);
  if (holdPositions && cached?.grid === grid && equalInputs(cached.inputs, inputs)) return cached.result;
  const changed = cached?.grid === grid && Boolean(height) === Boolean(cached.heights)
    ? changedOwners(map, cached.owners, cached.heights) : null;
  const sameLand = changed?.size === 0;
  if (sameLand && equalInputs(cached.inputs, inputs)) return cached.result;
  const searches = inputs && new Map();
  const previous = changed && equalInputs(cached.projection, projection) ? cached.searches : null;
  const owners = sameLand ? cached.owners : inputs && new Int32Array(grid.cells.province.length);
  const sites = landSites(map, origin, rect, scale, owners, heightOptions, sameLand ? cached.groups : null);
  const rows = [];
  const blockers = [...obstacles, ...states];
  const stamp = [rect.width, rect.height, scale].join("/");
  const pending = [];
  for (const item of items) {
    if (item.targetKind !== "province" || scale < item.minScale || !Number(item.resolvedStyle.opacity ?? 1) || !item.text) continue;
    const size = item.resolvedStyle.fontSize;
    const screen = project(item.x, item.y);
    const reach = size * (5 + item.text.length * 0.54);
    const near = {left: screen.x - reach, top: screen.y - reach, right: screen.x + reach, bottom: screen.y + reach};
    if (!overlaps(near, viewport)) continue;
    if (item.layout?.locked || item.manualPath || item.rotation) {
      const position = fixedPlacement?.(item, screen, obstacles, blockers.slice(obstacles.length));
      if (position) {
        position.box.parts ??= position.glyphs.filter(g => g.character.trim()).map(g => g.box);
        result.set(item, position);
        blockers.push(position.box);
      }
      continue;
    }
    pending.push({item, size, screen, near});
  }
  for (const {item, size, screen, near} of pending) {
    // 纯平移不因远处新出现的城名改变本地字位。相邻文字确实挡住时才重新选位。
    if (pan && (item.visible || item.buffered) && item.politicalPlacementSnapshot?.projection === stamp) {
      const saved = restorePoliticalLabelPlacementSnapshot(item, screen);
      if (saved && (!sites.groups.has(item.targetId) || sites.owner(saved.anchor.x, saved.anchor.y) === item.targetId)
        && !blockers.some(b => overlaps(saved.box, b) && saved.glyphs.some(g => (b.parts ?? [b]).some(p => overlaps(g.box, p, -1))))) {
        saved.projection = stamp;
        saved.box.parts = saved.glyphs.filter(g => g.character.trim()).map(g => g.box);
        result.set(item, saved);
        blockers.push(saved.box);
        continue;
      }
    }
    const inkColor = height && !item.resolvedStyle.strokeWidth ? hexToRgba(item.resolvedStyle.color) : null;
    rows.push({item, size, screen, near, inkColor, cells: sites.groups.get(item.targetId) || []});
  }
  for (const row of rows) {
    const {item, size, near} = row;
    const fixed = [];
    for (const b of blockers) {
      if (!overlaps(near, b)) continue;
      if (b.parts) for (const part of b.parts) fixed.push(inkBox(part, size));
      else fixed.push(b);
    }
    const layouts = [createPoliticalLabelGlyphLayout(item.text, item.resolvedStyle)];
    if (/^[\p{Script=Han}]+$/u.test(item.text)) {
      layouts.push(createPoliticalLabelGlyphLayout(item.text, item.resolvedStyle, {rotation: 90, upright: true}));
    }
    Object.assign(row, {fixed, layouts});
    if (searches) {
      const style = item.resolvedStyle;
      const signature = [item.targetId, item.text, row.screen.x, row.screen.y, size, style.color, style.letterSpacing, style.italic,
        style.strokeWidth, style.shadowOffsetX, style.shadowOffsetY, style.shadowBlur];
      const prior = previous?.get(item);
      if (prior && !changed.has(item.targetId) && equalInputs(prior.signature, signature)) row.previous = prior;
      row.memo = {signature};
      searches.set(item, row.memo);
    }
    const initial = searchSite(row, sites, fixed, [], "initial");
    row.initial = initial;
    row.difficulty = Math.log1p(row.cells.length) - (initial?.score || 0) * 0.2;
  }
  // 先给没有平移余地的小省和受国名遮挡的省份选位，再处理较宽裕的区域。
  rows.sort((a, b) => (a.cells.length <= 3 || b.cells.length <= 3
    ? a.cells.length - b.cells.length : a.difficulty - b.difficulty));
  function place(row) {
    const {item, near, size} = row;
    const fixed = [...row.fixed], peers = blockers.slice(obstacles.length), reserved = [];
    for (const other of rows) {
      if (other === row) continue;
      if (other.position) {
        if (!overlaps(near, other.position.box)) continue;
        peers.push(other.position.box);
        fixed.push(...other.ink);
      } else {
        const {x, y} = other.screen;
        if (x > near.left && y > near.top && x < near.right && y < near.bottom) {
          reserved.push({left: x - size / 2, right: x + size / 2, top: y - size / 2, bottom: y + size / 2});
        }
      }
    }
    const match = unaffectedSite(row, fixed, reserved) ?? searchSite(row, sites, fixed, reserved, "placement");
    if (!match) return;
    const placement = placePoliticalGlyphs(match.layout, match.anchor, size, obstacles, peers, padding);
    placement.candidateIndex = match.candidateIndex;
    placement.score = match.score;
    placement.projection = stamp;
    placement.box.parts = placement.glyphs.filter(g => g.character.trim()).map(g => g.box);
    row.ink = placement.box.parts.map(b => inkBox(b, size));
    row.position = placement;
    result.set(item, placement);
  }
  for (const row of rows) place(row);
  // 早放的省名也可以让位。只重试字面确有交叠的邻居，避免整图反复迭代。
  for (let pass = 0; pass < 3; pass++) {
    const retry = new Set();
    for (const row of rows) {
      if (!row.position?.collides) continue;
      if (row.fixed.some(b => row.ink.some(a => overlaps(a, b, -1)))) retry.add(row);
      for (const other of rows) {
        if (other === row || !other.position || !overlaps(row.position.box, other.position.box, 1)) continue;
        if (row.ink.some(a => other.ink.some(b => overlaps(a, b, -1)))) {
          retry.add(row);
          retry.add(other);
        }
      }
    }
    if (!retry.size) break;
    for (const row of retry) place(row);
  }
  if (zoomIn) for (const row of rows) {
    if (!row.item.visible || !row.position) continue;
    const peers = blockers.slice(obstacles.length);
    for (const other of rows) if (other !== row && other.position) peers.push(other.position.box);
    const saved = keepZoomAnchor(row, sites, rect, obstacles, peers, padding, zoomChangesIcons);
    if (!saved) continue;
    row.position = saved;
    result.set(row.item, saved);
  }
  if (inputs) layouts.set(cacheKey, {inputs, projection, searches, grid, owners, groups: sites.groups, heights: sameLand ? cached.heights : height?.slice(), result});
  return result;
}
