// 第 365 项要求先完成空白生成，再归还锁对象。未确认的请求才应完全不写入。
export function installRegenerationChecks() {
  window.checkRegeneration = async (kind, locked, state, {snapshot, compare} = {}) => {
    const app = window.__webglGeneratorApp, api = window.webglGeneratorApi;
    const require = (condition, label) => {
      if (!condition) throw new Error(`${kind} ${label}`);
    };
    const transaction = () => JSON.stringify([app.map, app.mapRevision.getSnapshot(), app.editHistory.getStats()]);
    const contents = () => JSON.stringify([state(), app.map.regenerationLocks]);
    const lockedBefore = JSON.stringify(locked());
    const original = snapshot ? await snapshot(kind) : transaction();
    const rejected = await api.generate.regenerate(kind, {confirm: false});
    require(rejected?.ok === false && /confirm/.test(rejected.error?.message), "缺少确认仍可提交");
    if (snapshot) compare(original, await snapshot(kind), kind);
    else require(transaction() === original, "未确认时地图、版本或历史变化");
    const revision = () => app.mapRevision.getSnapshot().mapRevision;
    const currentSalt = () => Number(app.map.metadata.regeneration?.[kind]) || 0;
    const history = () => app.editHistory.getStats();
    const oldRevision = revision(), oldHistory = history(), oldSalt = currentSalt(), old = contents();
    const result = await api.generate.regenerate(kind, {confirm: true});
    require(result?.ok && result.data.executed, "锁定后重建未执行 " + JSON.stringify(result.error));
    const next = contents();
    require(JSON.stringify(locked()) === lockedBefore, "重建改变了显式锁对象或其镜像");
    require(revision() === oldRevision + 1 && history().undo === oldHistory.undo + 1 && !history().redo, "未单次提交");
    require(currentSalt() === oldSalt + 1, "扰动编号没有递增一次");
    require((await api.history.undo()).ok && contents() === old, "撤销未恢复完整数据");
    require(history().undo === oldHistory.undo && history().redo === 1 && currentSalt() === oldSalt, "撤销历史或扰动编号异常");
    require((await api.history.redo()).ok && contents() === next, "重做未恢复完整数据");
    require(history().undo === oldHistory.undo + 1 && !history().redo && JSON.stringify(locked()) === lockedBefore, "重做后历史或锁定对象变化");
    return {history: history().undo, salt: currentSalt(), revision: revision()};
  };
  window.politicalContents = () => {
    const {pack, grid, settlements, politics} = window.__webglGeneratorApp.map;
    return [settlements, politics, pack.burgs, pack.states, pack.provinces, pack.routes, pack.cells.routes,
      ...[pack, grid].flatMap(({cells}) => [cells.state, cells.province, cells.burg])];
  };
  window.checkSettlementMirrors = () => {
    const {pack, grid, settlements, politics} = window.__webglGeneratorApp.map;
    const cities = settlements.cities.filter(c => c && !c.removed);
    const burgs = pack.burgs.filter(b => b?.i && !b.removed);
    if (settlements.metadata.cities !== cities.length || settlements.metadata.packBurgs !== burgs.length ||
      cities.length !== burgs.length || new Set(cities.map(c => c.packCell)).size !== cities.length ||
      new Set(cities.map(c => c.cell)).size !== cities.length) throw new Error("实际城镇数、占格或统计异常");
    for (const c of cities) {
      const b = pack.burgs[c.burgId];
      if (!b || b.cityId !== c.id || b.cell !== c.packCell || pack.cells.burg[c.packCell] !== b.i ||
        grid.cells.burg[c.cell] !== c.id || pack.cells.state[b.cell] !== b.state || pack.cells.province[b.cell] !== b.province ||
        c.state !== b.state || c.province !== b.province || Boolean(c.capital) !== Boolean(b.capital) ||
        Boolean(c.provincial) !== Boolean(b.provincial) || Boolean(c.capital) !== (politics.states[c.state]?.capital === b.i) ||
        Boolean(c.provincial) !== (politics.provinces[c.province]?.burg === b.i)) throw new Error(`城镇 #${c.id} 索引、归属或角色错位`);
    }
    for (const key of ["states", "provinces"]) {
      const rows = politics[key].filter(r => r?.i && !r.removed);
      if (politics.metadata[key] !== rows.length) throw new Error(`${key} 实际数量与统计不符`);
    }
  };
}
