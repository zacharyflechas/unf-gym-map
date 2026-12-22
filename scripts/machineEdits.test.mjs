// Tests for the editor's Machine info tab edits (src/editor/machineEdits.js). Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addMachine,
  moveInList,
  newMachine,
  removeFromList,
  removeMachine,
  renameMachine,
  setMuscleLevel,
  slugify,
  suggestId,
  suggestShort,
  updateMachine,
} from '../src/editor/machineEdits.js';
import { MACHINE_ID_PATTERN } from '../src/machineSchema.js';

const legPress = { id: 'leg-press', name: 'Leg Press', short: 'LP', category: 'machines', muscles: { primary: ['Quads'], secondary: [] }, steps: ['Push.'], tips: [] };
const data = { regions: [], muscles: [], categories: [], machines: [legPress] };

test('slugify / suggestId make valid, unused ids', () => {
  assert.equal(slugify('Leg Press 45°'), 'leg-press-45');
  assert.equal(slugify('  Hip Ab/Adductor! '), 'hip-ab-adductor');
  assert.equal(suggestId('Leg Press', ['leg-press']), 'leg-press-2');
  assert.equal(suggestId('Leg Press', ['leg-press', 'leg-press-2']), 'leg-press-3');
  assert.equal(suggestId('°°°', []), 'machine');
  assert.ok(MACHINE_ID_PATTERN.test(suggestId('Seated Leg Press (Selectorized)', [])));
});

test('suggestShort: initials first, then another free pair', () => {
  assert.equal(suggestShort('Seated Row', []), 'SR');
  assert.equal(suggestShort('Leg Press', ['LP']), 'LE');
  assert.equal(suggestShort('Rower', []), 'RO');
  assert.equal(suggestShort('X', []), 'M1');
});

test('newMachine: category Machines, a suggested id and short, no muscles or steps yet', () => {
  const m = newMachine(data, 'Leg Press');
  assert.equal(m.id, 'leg-press-2');
  assert.equal(m.short, 'LE');
  assert.equal(m.category, 'machines');
  assert.deepEqual(m.muscles, { primary: [], secondary: [] });
  assert.deepEqual(m.steps, []);
});

test('updateMachine changes one machine; same values add no undo step', () => {
  const next = updateMachine(data, 'leg-press', { name: 'Leg Press (45°)' });
  assert.equal(next.machines[0].name, 'Leg Press (45°)');
  assert.equal(data.machines[0].name, 'Leg Press'); // input untouched
  assert.equal(updateMachine(data, 'leg-press', { name: 'Leg Press' }), data);
  assert.equal(updateMachine(data, 'nope', { name: 'X' }), data);
});

test('empty optional fields (kind, model, focus) are left out of the file', () => {
  const withAll = updateMachine(data, 'leg-press', { kind: 'plate-loaded', model: 'Hammer', focus: ['Feet high'] });
  assert.deepEqual([withAll.machines[0].kind, withAll.machines[0].model], ['plate-loaded', 'Hammer']);
  const cleared = updateMachine(withAll, 'leg-press', { kind: '', model: '  ', focus: [] });
  for (const k of ['kind', 'model', 'focus']) assert.equal(k in cleared.machines[0], false, k);
});

test('add / remove a machine', () => {
  const added = addMachine(data, { ...legPress, id: 'hack-squat' });
  assert.deepEqual(added.machines.map((m) => m.id), ['leg-press', 'hack-squat']);
  assert.deepEqual(removeMachine(added, 'leg-press').machines.map((m) => m.id), ['hack-squat']);
});

test('renameMachine moves linked map items along with the id', () => {
  const doc = { items: [{ id: 'i001', machineId: 'leg-press' }, { id: 'i002' }], source: 'sketch', machines: data };
  const next = renameMachine(doc, 'leg-press', 'leg-press-45');
  assert.equal(next.machines.machines[0].id, 'leg-press-45');
  assert.equal(next.items[0].machineId, 'leg-press-45');
  assert.equal(next.items[1], doc.items[1]);
  assert.equal(renameMachine(doc, 'leg-press', 'leg-press'), doc);
});

test('setMuscleLevel: a muscle is primary, secondary, or neither, never both', () => {
  const m = { primary: ['Quads'], secondary: ['Glutes'] };
  assert.deepEqual(setMuscleLevel(m, 'Glutes', 'primary'), { primary: ['Quads', 'Glutes'], secondary: [] });
  assert.deepEqual(setMuscleLevel(m, 'Quads', 'secondary'), { primary: [], secondary: ['Glutes', 'Quads'] });
  assert.deepEqual(setMuscleLevel(m, 'Quads', 'none'), { primary: [], secondary: ['Glutes'] });
});

test('list rows move up / down (not past the ends) and can be removed', () => {
  assert.deepEqual(moveInList(['a', 'b', 'c'], 0, 1), ['b', 'a', 'c']);
  assert.deepEqual(moveInList(['a', 'b', 'c'], 2, -1), ['a', 'c', 'b']);
  const list = ['a', 'b'];
  assert.equal(moveInList(list, 0, -1), list);
  assert.deepEqual(removeFromList(['a', 'b', 'c'], 1), ['a', 'c']);
});

// ---------- machines made from map items ----------
import { isPlaceholderName, machineFromItem, syncMachineName, usageCount } from '../src/editor/machineEdits.js';

const item = (id, name, machineId) => ({ id, name, ...(machineId ? { machineId } : {}) });
const docWith = (items, machines = [legPress]) => ({ items, source: 'sketch', machines: { ...data, machines } });

test('placeholder names never create a machine', () => {
  for (const n of ['New item', 'Unlabeled machine 12', 'Unlabeled round item 7', '  ']) assert.equal(isPlaceholderName(n), true, n);
  assert.equal(isPlaceholderName('Donkey Calf Raise'), false);
  const doc = docWith([item('i001', 'Unlabeled machine 1')]);
  assert.equal(machineFromItem(doc, 'i001').doc, doc);
});

test('naming an unlinked item creates its own machine and links it', () => {
  const doc = docWith([item('i001', 'Donkey Calf Raise')]);
  const { doc: next, machineId } = machineFromItem(doc, 'i001');
  assert.equal(machineId, 'donkey-calf-raise');
  assert.equal(next.items[0].machineId, 'donkey-calf-raise');
  const m = next.machines.machines.at(-1);
  assert.deepEqual([m.name, m.short, m.category], ['Donkey Calf Raise', 'DC', 'machines']);
  assert.deepEqual(m.muscles, { primary: [], secondary: [] });
});

test('"make this its own machine" on a shared item starts from a copy of the shared machine', () => {
  const doc = docWith([item('i001', 'Leg Press', 'leg-press'), item('i002', 'Leg Press 45', 'leg-press')]);
  const { doc: next, machineId } = machineFromItem(doc, 'i002');
  assert.equal(machineId, 'leg-press-45');
  const copy = next.machines.machines.find((m) => m.id === 'leg-press-45');
  assert.deepEqual([copy.name, copy.steps, copy.muscles], ['Leg Press 45', legPress.steps, legPress.muscles]);
  assert.equal(next.items[0].machineId, 'leg-press'); // the other item still shares the original
  assert.equal(usageCount(next, 'leg-press'), 1);
});

test('renaming an item renames its own machine; an unsaved machine id follows the name', () => {
  const created = machineFromItem(docWith([item('i001', 'Donky Calf Raise')]), 'i001');
  const renamed = { ...created.doc, items: created.doc.items.map((it) => ({ ...it, name: 'Donkey Calf Raise' })) };
  const { doc, machineId } = syncMachineName(renamed, 'i001', 'Donky Calf Raise', ['leg-press']);
  assert.equal(machineId, 'donkey-calf-raise');
  assert.equal(doc.items[0].machineId, 'donkey-calf-raise');
  assert.equal(doc.machines.machines.at(-1).name, 'Donkey Calf Raise');
});

test('a saved machine keeps its id when renamed; a shared machine keeps its name', () => {
  const own = docWith([item('i001', 'Leg Press (45°)', 'leg-press')]);
  const r1 = syncMachineName(own, 'i001', 'Leg Press', ['leg-press']);
  assert.equal(r1.machineId, 'leg-press');
  assert.equal(r1.doc.machines.machines[0].name, 'Leg Press (45°)');
  const shared = docWith([item('i001', 'Leg Press A', 'leg-press'), item('i002', 'Leg Press', 'leg-press')]);
  assert.equal(syncMachineName(shared, 'i001', 'Leg Press', ['leg-press']).doc, shared);
});
