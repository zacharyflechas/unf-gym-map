// Tests for the machine info checker (src/machineSchema.js). Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateMachines } from '../src/machineSchema.js';

const machine = {
  id: 'leg-press',
  name: 'Leg Press',
  short: 'LP',
  zone: 'machines',
  muscles: { primary: ['Quads'], secondary: [] },
  steps: ['Sit, feet on the plate, push.'],
  tips: [],
};
const file = (machines, zones = [{ id: 'machines', name: 'Machines' }]) => ({ zones, machines });
const errorsFor = (changes) => validateMachines(file([{ ...machine, ...changes }])).errors;

test('the real machines.json passes', () => {
  const data = JSON.parse(readFileSync(new URL('../src/data/machines.json', import.meta.url), 'utf8'));
  assert.deepEqual(validateMachines(data).errors, []);
});

test('a minimal valid machine passes (empty secondary muscles and tips are fine)', () => {
  assert.deepEqual(validateMachines(file([machine])), { errors: [], warnings: [] });
});

test('wrong file shape', () => {
  assert.equal(validateMachines([machine]).errors.length, 1);
  assert.equal(validateMachines(null).errors.length, 1);
});

test('ids: required, lowercase-with-dashes, unique', () => {
  assert.match(errorsFor({ id: '' })[0], /missing "id"/);
  assert.match(errorsFor({ id: 'Leg Press' })[0], /lowercase-with-dashes/);
  assert.match(validateMachines(file([machine, { ...machine, short: 'L2' }])).errors[0], /duplicate id/);
});

test('name and 2-letter short', () => {
  assert.match(errorsFor({ name: '  ' })[0], /missing "name"/);
  assert.match(errorsFor({ short: 'LPX' })[0], /2 characters/);
});

test('a repeated short is only a warning', () => {
  const r = validateMachines(file([machine, { ...machine, id: 'leg-press-2' }]));
  assert.deepEqual(r.errors, []);
  assert.match(r.warnings[0], /also used by leg-press/);
});

test('zone must be one of the zones', () => {
  assert.match(errorsFor({ zone: 'roof' })[0], /zone "roof"/);
});

test('muscles: at least one primary, only known names (Calves is known)', () => {
  assert.match(errorsFor({ muscles: { primary: [], secondary: [] } })[0], /primary muscle/);
  assert.match(errorsFor({ muscles: { primary: ['Quadz'], secondary: [] } })[0], /muscle "Quadz"/);
  assert.deepEqual(errorsFor({ muscles: { primary: ['Calves'], secondary: ['Full Body'] } }), []);
});

test('steps: at least one, none empty; tips must be a list', () => {
  assert.match(errorsFor({ steps: [] })[0], /at least one step/);
  assert.match(errorsFor({ steps: ['ok', ''] })[0], /at least one step/);
  assert.match(errorsFor({ tips: 'not a list' })[0], /"tips"/);
});
