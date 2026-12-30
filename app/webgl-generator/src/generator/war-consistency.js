export function isActiveEnemyPair(states, leftId, rightId) {
  const left = states?.[Number(leftId)];
  const right = states?.[Number(rightId)];
  if (!left?.i || !right?.i || left.removed || right.removed || left.i === right.i) return false;
  return left.diplomacy?.[right.i] === "Enemy" && right.diplomacy?.[left.i] === "Enemy";
}

export function reconcileWarDerivedData(mapOrPack, {protectedPairs = []} = {}) {
  const map = mapOrPack?.pack ? mapOrPack : null;
  const pack = map?.pack || mapOrPack;
  const states = pack?.states || map?.politics?.states || [];
  const protectedPairKeys = new Set([...protectedPairs].map(String));
  const result = {
    removedStateCampaigns: pruneStateCampaigns(states, protectedPairKeys),
    removedMilitaryCampaigns: 0,
    removedFronts: 0,
    removedWarzones: 0,
    backfilledWarzones: 0,
    removedWarzoneIds: []
  };

  const military = map?.military || pack?.military;
  if (military) {
    const campaigns = Array.isArray(military.campaigns) ? military.campaigns : [];
    const fronts = Array.isArray(military.fronts) ? military.fronts : [];
    military.campaigns = campaigns.filter(campaign => protectedPairKeys.has(statePairKey(campaign?.attacker, campaign?.defender))
      || isActiveEnemyPair(states, campaign?.attacker, campaign?.defender));
    military.fronts = fronts.filter(front => protectedPairKeys.has(statePairKey(front?.attacker, front?.defender))
      || isActiveEnemyPair(states, front?.attacker, front?.defender));
    result.removedMilitaryCampaigns = campaigns.length - military.campaigns.length;
    result.removedFronts = fronts.length - military.fronts.length;
    if (military.metadata) {
      military.metadata.campaigns = military.campaigns.length;
      military.metadata.fronts = military.fronts.length;
    }
    if (pack) pack.military = military;
    if (map) map.military = military;
  }

  const zoneStore = map?.zones;
  const zones = Array.isArray(zoneStore?.zones) ? zoneStore.zones : Array.isArray(pack?.zones) ? pack.zones : [];
  const nextZones = [];
  for (const zone of zones) {
    if (zone?.type !== "Warzone") {
      nextZones.push(zone);
      continue;
    }
    const pair = resolveWarzoneStatePair(pack, zone);
    if (pair && protectedPairKeys.has(statePairKey(pair.attacker, pair.defender))) {
      nextZones.push(zone);
      continue;
    }
    if (!pair || !isActiveEnemyPair(states, pair.attacker, pair.defender)) {
      result.removedWarzones += 1;
      result.removedWarzoneIds.push(zone?.i ?? zone?.id);
      continue;
    }
    if (Number(zone.attacker) !== pair.attacker || Number(zone.defender) !== pair.defender) {
      nextZones.push({...zone, ...pair});
      result.backfilledWarzones += 1;
    } else {
      nextZones.push(zone);
    }
  }
  if (pack) pack.zones = nextZones;
  if (zoneStore) {
    zoneStore.zones = nextZones;
    updateZoneMetadata(zoneStore.metadata, nextZones, pack?.cells);
  }
  return result;
}

export function resolveWarzoneStatePair(pack, zone) {
  const explicitAttacker = Number(zone?.attacker);
  const explicitDefender = Number(zone?.defender);
  if (explicitAttacker > 0 && explicitDefender > 0 && explicitAttacker !== explicitDefender) {
    return {attacker: explicitAttacker, defender: explicitDefender};
  }

  const stateIds = [...new Set((zone?.cells || [])
    .map(cell => Number(pack?.cells?.state?.[cell]) || 0)
    .filter(Boolean))];
  if (stateIds.length !== 2 || !isActiveEnemyPair(pack?.states, stateIds[0], stateIds[1])) return null;
  return {attacker: stateIds[0], defender: stateIds[1]};
}

function pruneStateCampaigns(states, protectedPairs = new Set()) {
  let removed = 0;
  for (const state of states || []) {
    if (!state || !Array.isArray(state.campaigns)) continue;
    const previous = state.campaigns;
    // 合并国家会在双方战史上保留已结束的战役。载入时只清理活动战争的失效引用。
    state.campaigns = previous.filter(campaign => (campaign?.ended === true && campaign.endReason === "state-merged")
      || protectedPairs.has(statePairKey(campaign?.attacker, campaign?.defender))
      || isActiveEnemyPair(states, campaign?.attacker, campaign?.defender));
    removed += previous.length - state.campaigns.length;
  }
  return removed;
}

function statePairKey(leftId, rightId) {
  const left = Number(leftId);
  const right = Number(rightId);
  if (!Number.isInteger(left) || !Number.isInteger(right) || left <= 0 || right <= 0 || left === right) return "";
  return left < right ? `${left}:${right}` : `${right}:${left}`;
}

export function updateZoneMetadata(metadata, zones, cells) {
  if (!metadata) return;
  const activeZones = (zones || []).filter(zone => zone && !zone.removed);
  const types = {};
  let cellCount = 0;
  let invalidCells = 0;
  for (const zone of activeZones) {
    types[zone.type] = (types[zone.type] || 0) + 1;
    cellCount += zone.cells?.length || 0;
    for (const cell of zone.cells || []) {
      if (!Number.isInteger(cell) || cell < 0 || cell >= (cells?.i?.length || 0)) invalidCells += 1;
    }
  }
  metadata.zones = activeZones.length;
  metadata.types = types;
  metadata.cells = cellCount;
  metadata.hidden = activeZones.filter(zone => zone.hidden).length;
  metadata.invalidCells = invalidCells;
}
