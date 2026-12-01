const MIN_NAVIGABLE_FLUX = 100;

export function isNavigableRiverCell(cells, cell) {
  return Boolean(cells.r?.[cell]) && (cells.fl?.[cell] || 0) >= MIN_NAVIGABLE_FLUX;
}
