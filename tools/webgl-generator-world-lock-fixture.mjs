import assert from "node:assert/strict";
import {REGENERATION_LOCK_KINDS} from "../app/webgl-generator/src/runtime/regeneration-locks.js";

export function sampleReferences(value) {
  const states = active(value.politics.states, true);
  const regimentalState = states.find(state => active(state.military).length);
  const regiment = active(regimentalState?.military)[0];
  const left = states[0];
  const right = states[1];
  const samples = [
    ["state", active(value.politics.states, true)[0]],
    ["province", active(value.politics.provinces, true)[0]],
    ["city", active(value.settlements.cities)[0]],
    ["route", active(value.settlements.routes)[0]],
    ["river", active(value.rivers.rivers)[0]],
    ["marker", active(value.markers.markers)[0]],
    ["religion", active(value.society.religions, true)[0]],
    ["culture", active(value.society.cultures, true)[0]],
    ["zone", active(value.zones.zones)[0]],
    ["feature", active(value.pack.features)[0]],
    ["ocean-current", active(value.oceanCurrents.currents)[0]],
    ["economy-market", active(value.pack.markets, true)[0]],
    ["trade-flow", active(value.pack.deals)[0]]
  ];
  const references = samples.map(([kind, object]) => {
    assert(object, `固定图缺少 ${kind} 样本`);
    return {kind, id: object.id ?? object.i};
  });
  assert(left && right, "固定图缺少外交国家对");
  references.push({
    kind: "diplomacy-relation",
    id: `${Math.min(left.i, right.i)}:${Math.max(left.i, right.i)}`
  });
  assert(regimentalState && regiment, "固定图缺少军团");
  references.push({
    kind: "military",
    id: `${regimentalState.i}:${regiment.i}`
  });
  return REGENERATION_LOCK_KINDS.map(kind => references.find(reference => reference.kind === kind));
}

export function active(rows, positive = false) {
  return (rows || []).filter(object => object && !object.removed && (!positive || Number(object.i ?? object.id) > 0));
}

export function allReferences(value) {
  const states = active(value.politics?.states, true);
  const references = [
    ...active(value.politics?.states, true).map(object => ({kind: "state", id: object.i})),
    ...active(value.politics?.provinces, true).map(object => ({kind: "province", id: object.i})),
    ...active(value.settlements?.cities).map(object => ({kind: "city", id: object.id ?? object.i})),
    ...active(value.settlements?.routes).map(object => ({kind: "route", id: object.id ?? object.i})),
    ...active(value.rivers?.rivers).map(object => ({kind: "river", id: object.id ?? object.i})),
    ...active(value.markers?.markers).map(object => ({kind: "marker", id: object.id ?? object.i})),
    ...active(value.society?.religions, true).map(object => ({kind: "religion", id: object.i})),
    ...active(value.society?.cultures, true).map(object => ({kind: "culture", id: object.i})),
    ...active(value.zones?.zones).map(object => ({kind: "zone", id: object.id ?? object.i})),
    ...active(value.pack?.features).map(object => ({kind: "feature", id: object.id ?? object.i})),
    ...active(value.oceanCurrents?.currents).map(object => ({kind: "ocean-current", id: object.id})),
    ...active(value.pack?.markets, true).map(object => ({kind: "economy-market", id: object.i})),
    ...active(value.pack?.deals).map(object => ({kind: "trade-flow", id: object.id ?? object.i}))
  ];
  for (let left = 0; left < states.length; left++) {
    for (let right = left + 1; right < states.length; right++) {
      references.push({kind: "diplomacy-relation", id: `${states[left].i}:${states[right].i}`});
    }
  }
  for (const state of states) {
    for (const regiment of active(state.military)) references.push({kind: "military", id: `${state.i}:${regiment.i}`});
  }
  return references;
}
