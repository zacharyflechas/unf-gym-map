// Tests for the layout checker's areas (src/layoutSchema.js). Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLayout, validateLayout } from '../src/layoutSchema.js';

const item = { id: 'i001', name: 'Bench', shape: 'rect', area: 'Machines center', x: 1, y: 1, rotation: 0, width: 4, depth: 5, status: 'guess', notes: '' };
const layout = (items, areas = ['Machines center', 'Treadmills']) => ({ meta: { version: 1, units: 'ft' }, areas, items });

test('the areas list comes through normalizeLayout (and is empty for older files)', () => {
  assert.deepEqual(normalizeLayout(layout([item])).areas, ['Machines center', 'Treadmills']);
  assert.deepEqual(normalizeLayout({ floor: '2F', items: [item] }).areas, []);
  assert.equal(normalizeLayout({ floor: '2F', areas: ['A'], items: [] }).meta.areas, undefined); // not mistaken for meta
});

test("an item's area must be in the areas list; empty is fine", () => {
  assert.deepEqual(validateLayout(layout([item])).errors, []);
  assert.deepEqual(validateLayout(layout([{ ...item, area: '' }])).errors, []);
  assert.match(validateLayout(layout([{ ...item, area: 'Roof' }])).errors[0], /area "Roof" is not in the "areas" list/);
});

test('the old "zone" field is reported', () => {
  const { area, ...old } = item;
  assert.match(validateLayout(layout([{ ...old, zone: 'Machines center' }])).errors[0], /old "zone" field/);
});

test('the areas list must be unique names', () => {
  assert.match(validateLayout(layout([item], ['Machines center', 'Machines center'])).errors[0], /same name twice/);
  assert.match(validateLayout(layout([item], ['Machines center', ''])).errors[0], /list of area names/);
});

test('shape is rect or round; the old "type" field is reported', () => {
  assert.deepEqual(validateLayout(layout([{ ...item, shape: 'round' }])).errors, []);
  assert.match(validateLayout(layout([{ ...item, shape: 'oval' }])).errors[0], /shape "oval"/);
  const { shape, ...old } = item;
  const errors = validateLayout(layout([{ ...old, type: 'machine' }])).errors;
  assert.match(errors[0], /old "type" field/);
});

test('status is guess or verified', () => {
  assert.deepEqual(validateLayout(layout([{ ...item, status: 'verified' }])).errors, []);
  assert.match(validateLayout(layout([{ ...item, status: 'sketch' }])).errors[0], /status "sketch"/);
});
