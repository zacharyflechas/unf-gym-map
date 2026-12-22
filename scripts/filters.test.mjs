// Tests for the search + category legend logic. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyFilters, matchSummary } from '../src/filters.js';
import { LEGEND, categoryLabel, kindOf, legendGroupOf } from '../src/legend.js';

// Real machine ids, so the legend (built from machines.json) puts them in their real categories.
const machines = [
  { id: 'half-racks', name: 'Half Racks', short: 'HR', category: 'free-weights', muscles: { primary: ['Quads', 'Glutes'], secondary: [] } },
  { id: 'treadmill', name: 'Treadmills', short: 'TM', category: 'cardio', muscles: { primary: ['Cardio'], secondary: ['Glutes'] } },
];
const items = [
  { id: 'r1', name: 'Rack r1', area: 'Rack row (r1-r13)', machineId: 'half-racks' },
  { id: 't1', name: 'Treadmill 1', area: 'Treadmills', machineId: 'treadmill' },
  { id: 'x1', name: 'Mystery bench', area: 'DB racks / free weights' },
];
const run = (query, groupId) => applyFilters({ items, machines, query, groupId });

test('no filters: nothing is filtered, every machine listed', () => {
  const r = run('', null);
  assert.equal(r.filtering, false);
  assert.equal(r.itemIds.size, 3);
  assert.equal(r.machineList.length, 2);
});

test('search only: muscle text matches linked items', () => {
  const r = run('glutes', null);
  assert.deepEqual([...r.itemIds].sort(), ['r1', 't1']);
});

test('category only: just the items whose machine is in that category', () => {
  const r = run('', 'free-weights');
  assert.deepEqual([...r.itemIds], ['r1']);
  assert.deepEqual(r.machineList.map((m) => m.id), ['half-racks']);
});

test('search + category combine (AND)', () => {
  const r = run('glutes', 'cardio');
  assert.deepEqual([...r.itemIds], ['t1']);
  assert.deepEqual(r.machineList.map((m) => m.id), ['treadmill']);
});

test('unlinked items match by name or area', () => {
  assert.deepEqual([...run('mystery', null).itemIds], ['x1']);
  assert.deepEqual([...run('db racks', null).itemIds], ['x1']);
});

test('unlinked items are "Not identified yet"', () => {
  assert.equal(legendGroupOf(items[2]).id, 'none');
  assert.deepEqual([...run('', 'none').itemIds], ['x1']);
  assert.equal(LEGEND.at(-1).label, 'Not identified yet');
});

test('category label shows the kind when there is one', () => {
  assert.equal(categoryLabel(machines[1]), 'Cardio');
  const legPress = { id: 'x', category: 'machines', kind: 'plate-loaded' };
  assert.equal(categoryLabel(legPress), 'Machines · Plate-loaded');
  assert.equal(kindOf(legPress).name, 'Plate-loaded');
  assert.equal(kindOf(machines[0]), null);
});

test('summary sentence', () => {
  assert.equal(
    matchSummary({ query: 'glutes ', groupLabel: null, machineCount: 6, itemCount: 20, totalMachines: 30 }),
    '6 machines match “glutes” · 20 on the map',
  );
  assert.equal(matchSummary({ query: '', groupLabel: null, machineCount: 0, itemCount: 0, totalMachines: 30 }), '30 machines');
  assert.equal(matchSummary({ query: '', groupLabel: 'Cardio', machineCount: 7, itemCount: 35, totalMachines: 30 }), 'Cardio: 35 on the map · 7 machines');
});
