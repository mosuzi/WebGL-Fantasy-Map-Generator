// 完整存档始终从当前地图取值。市场笔刷直接画在归属列上，只有这一列需要隔离。
export function createMapArchiveInput(state) {
  if (state.workerAtomicCommitGuard) {
    const error = new Error("地图正在更新，请稍后再试。");
    error.code = "operation_busy";
    throw error;
  }
  const map = {...state.map};
  const originals = state.economyEdit?.originals;
  if (originals?.size) {
    const market = map.pack.cells.market.slice();
    for (const [cell, before] of originals) market[cell] = before;
    map.pack = {...map.pack, cells: {...map.pack.cells, market}};
  }
  return map;
}
