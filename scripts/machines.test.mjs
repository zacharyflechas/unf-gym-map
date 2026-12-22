// Tests for the machine info checker (src/machineSchema.js). Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateMachines } from '../src/machineSchema.js';

const machine = {
  id: 'leg-press',
  name: 'Leg Press',
  short: 'LP',
  category: 'machines',
  muscles: { primary: ['Quads'], secondary: [] },
  steps: ['Sit, feet on the plate, push.'],
  tips: [],
};
const taxonomy = {
  regions: [{ id: 'lower', name: 'Lower body' }],
  muscles: [
    { name: 'Quads', region: 'lower', diagram: ['quads'], aliases: [] },
    { name: 'Calves', region: 'lower', diagram: ['calves'], aliases: [] },
    { name: 'Full body', region: 'lower', diagram: [], aliases: [] },
  ],
};
const CATEGORIES = [
  { id: 'machines', name: 'Machines', kinds: [{ id: 'plate-loaded', name: 'Plate-loaded' }] },
  { id: 'cardio', name: 'Cardio', kinds: [] },
];
const file = (machines, categories = CATEGORIES, tax = taxonomy) => ({ ...tax, categories, machines });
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

test('category must exist; kind is optional but must belong to that category', () => {
  assert.match(errorsFor({ category: 'roof' })[0], /category "roof"/);
  assert.deepEqual(errorsFor({ kind: 'plate-loaded' }), []);
  assert.match(errorsFor({ kind: 'cable' })[0], /kind "cable" is not a kind of machines/);
  assert.match(errorsFor({ category: 'cardio', kind: 'plate-loaded' })[0], /it has none/);
});

test('categories: unique ids and names; kinds is a list', () => {
  const errs = (categories) => validateMachines(file([machine], categories)).errors;
  assert.match(errs([...CATEGORIES, { id: 'cardio', name: 'Again', kinds: [] }])[0], /duplicate id/);
  assert.match(errs([{ id: 'machines', name: 'Machines', kinds: [{ id: 'x' }] }])[0], /missing "name"/);
  assert.match(errs([{ id: 'machines', name: 'Machines' }])[0], /"kinds" must be a list/);
});

test('muscles: at least one primary, only names from the muscle list in the same file', () => {
  assert.match(errorsFor({ muscles: { primary: [], secondary: [] } })[0], /primary muscle/);
  assert.match(errorsFor({ muscles: { primary: ['Quadz'], secondary: [] } })[0], /muscle "Quadz"/);
  assert.deepEqual(errorsFor({ muscles: { primary: ['Calves'], secondary: ['Full body'] } }), []);
});

test('steps: at least one, none empty; tips must be a list', () => {
  assert.match(errorsFor({ steps: [] })[0], /at least one step/);
  assert.match(errorsFor({ steps: ['ok', ''] })[0], /at least one step/);
  assert.match(errorsFor({ tips: 'not a list' })[0], /"tips"/);
});

test('taxonomy: muscles need a known region and real diagram areas; regions and names are unique', () => {
  const bad = (muscles, regions = taxonomy.regions) => validateMachines(file([machine], CATEGORIES, { regions, muscles: [...taxonomy.muscles, ...muscles] })).errors;
  assert.match(bad([{ name: 'Neck', region: 'head', diagram: [], aliases: [] }])[0], /region "head"/);
  assert.match(bad([{ name: 'Neck', region: 'lower', diagram: ['neck'], aliases: [] }])[0], /"diagram"/);
  assert.match(bad([{ name: 'Neck', region: 'lower', diagram: [], aliases: 'neck' }])[0], /"aliases"/);
  assert.match(bad([{ name: 'Quads', region: 'lower', diagram: [], aliases: [] }])[0], /listed twice/);
  assert.match(bad([], [...taxonomy.regions, { id: 'lower', name: 'Again' }])[0], /duplicate id/);
  assert.match(validateMachines({ zones: [], machines: [] }).errors[0], /"regions", "muscles", "categories"/);
});

test('model and focus are optional, but must be text / a list of text', () => {
  assert.deepEqual(errorsFor({ model: 'Hammer Strength ISO-Lateral Leg Press', focus: ['Feet high and wide → more glutes'] }), []);
  assert.match(errorsFor({ model: '' })[0], /"model"/);
  assert.match(errorsFor({ focus: 'feet high' })[0], /"focus"/);
});

test('unfinished machines (no primary muscle / no steps yet): errors for the build, warnings for the editor', () => {
  const unfinished = { ...machine, muscles: { primary: [], secondary: [] }, steps: [] };
  const strict = validateMachines(file([unfinished]));
  assert.equal(strict.errors.length, 2);
  assert.match(strict.errors[0], /Finish it before building/);
  const editor = validateMachines(file([unfinished]), { allowUnfinished: true });
  assert.deepEqual(editor.errors, []);
  assert.equal(editor.warnings.length, 2);
  assert.match(editor.warnings[0], /Unfinished: saves/);
  // a broken shape is still an error either way
  assert.match(validateMachines(file([{ ...machine, steps: 'push' }]), { allowUnfinished: true }).errors[0], /"steps" must be a list/);
});

test('photos: file name, size and alt text (missing alt = unfinished)', () => {
  const photo = { file: 'leg-press-1a2b3c4d', alt: 'Leg press from the front', width: 2000, height: 1500 };
  assert.deepEqual(errorsFor({ photos: [photo] }), []);
  assert.match(errorsFor({ photos: [{ ...photo, file: '../evil' }] })[0], /"file"/);
  assert.match(errorsFor({ photos: [{ ...photo, width: 0 }] })[0], /"width" and "height"/);
  assert.match(errorsFor({ photos: 'x' })[0], /"photos" must be a list/);
  assert.match(errorsFor({ photos: [{ ...photo, alt: '' }] })[0], /alt text/);
  const editor = validateMachines(file([{ ...machine, photos: [{ ...photo, alt: '' }] }]), { allowUnfinished: true });
  assert.deepEqual(editor.errors, []);
  assert.match(editor.warnings[0], /alt text/);
});
