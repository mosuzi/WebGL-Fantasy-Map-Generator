import assert from "node:assert/strict";
import {buildPopulationPoints} from "../app/webgl-generator/src/generator/settlements.js";
import {normalizeSuitabilityMap} from "../app/webgl-generator/src/runtime/suitability-edit-commands.js";

export function populationFacts(map) {
  const rural = rows => rows.map(item => item?.rural);
  const {pack, grid, society, politics, settlements, climate} = map;
  return structuredClone({
    grid: [grid.cells.s, grid.cells.pop], pack: [pack.cells.s, pack.cells.pop, pack.cells.suitabilityBase, pack.cells.suitabilityOverride],
    rural: [pack.states, politics.states, pack.provinces, politics.provinces, pack.cultures, society.cultures, pack.religions, society.religions].map(rural),
    points: settlements.populationPoints, count: settlements.metadata.populationCells, visible: settlements.metadata.ruralPopulationPoints,
    climate: Object.fromEntries(["manualCells", "manualSuitabilityCells", "positiveSuitabilityCells", "positivePopulationCells", "maxSuitability", "maxPopulation"].map(key => [key, climate.metadata[key]]))
  });
}

export function assertResourcePopulation(map, stage) {
  const {pack, grid, features, settlements} = map;
  const expected = {s: new Array(grid.points.length).fill(0), pop: new Array(grid.points.length).fill(0)};
  for (const id of pack.cells.i) {
    const target = pack.cells.g[id];
    expected.s[target] = Math.max(expected.s[target], pack.cells.s[id]);
    expected.pop[target] = Math.max(expected.pop[target], Math.round(pack.cells.pop[id] * 1000) / 1000);
  }
  for (const name of ["s", "pop"]) {
    assert.equal(grid.cells[name].length, expected[name].length);
    const cell = expected[name].findIndex((v, i) => v !== grid.cells[name][i]);
    assert.equal(cell, -1, `${stage} Grid.${name} 与最终 Pack 不一致，首格 #${cell}，应为 ${expected[name][cell]}，实为 ${grid.cells[name][cell]}`);
  }
  assert.equal(settlements.metadata.populationCells, expected.pop.filter(v => v > 0).length, `${stage} 人口格数`);
  assert.deepEqual(settlements.populationPoints, buildPopulationPoints(grid, features, expected.pop), `${stage} 人口点`);
  assert.equal(settlements.metadata.ruralPopulationPoints, settlements.populationPoints.length);
  const snapshot = populationFacts(map);
  const reopened = structuredClone(map);
  normalizeSuitabilityMap(reopened);
  assert.deepEqual(populationFacts(reopened), snapshot, `${stage} 重新接管不应改变适居度、人口和乡村统计`);
}
