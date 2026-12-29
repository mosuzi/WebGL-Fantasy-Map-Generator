// 隐藏的省份归还后和旧档读入时，按省份自己的国家归属重建同一份有序索引。
export function syncStateProvinceLists(states, provinces, lockedStates) {
  const provincesByState = new Map();
  for (const province of provinces) {
    if (!province || province.removed) continue;
    const stateId = Number(province.state);
    const provinceId = Number(province.i ?? province.id);
    if (!Number.isInteger(stateId) || stateId <= 0 || !Number.isInteger(provinceId) || provinceId <= 0) continue;
    if (!provincesByState.has(stateId)) provincesByState.set(stateId, []);
    provincesByState.get(stateId).push(provinceId);
  }
  for (const state of states) {
    if (!state || state.removed) continue;
    const stateId = Number(state.i ?? state.id);
    if (lockedStates.has(stateId) && Array.isArray(state.provinces)) continue;
    const actual = (provincesByState.get(stateId) || []).sort((left, right) => left - right);
    if (!sameNumericList(state.provinces, actual)) state.provinces = actual;
  }
}

function sameNumericList(left, right) {
  if (!Array.isArray(left) || left.length !== right.length) return false;
  return left.every((value, index) => Number(value) === right[index]);
}
