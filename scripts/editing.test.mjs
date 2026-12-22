// Tests for the layout editor's group edits (src/editor/editing.js). Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DUPLICATE_OFFSET, MIXED, commonValue, duplicateItems, moveItems, nextId, setFields, toggleId } from '../src/editor/editing.js';

const items = [
  { id: 'i001', name: 'Bench', x: 10, y: 20, rotation: 90, width: 4, depth: 5, status: 'sketch', notes: 'by the wall' },
  { id: 'i002', name: 'Rack', x: 30.3, y: 40.7, rotation: 0, width: 6, depth: 8, status: 'guess', notes: '' },
  { id: 'i010', name: 'Desk', x: 0, y: 0, rotation: 0, width: 4, depth: 2, status: 'guess', notes: '' },
];
const starts = (ids) => items.filter((it) => ids.includes(it.id)).map(({ id, x, y }) => ({ id, x, y }));

test('nextId: one past the highest number, zero-padded', () => {
  assert.equal(nextId(items, 'i'), 'i011');
  assert.equal(nextId([], 'i'), 'i001');
});

test('toggleId adds and removes', () => {
  assert.deepEqual(toggleId(['i001'], 'i002'), ['i001', 'i002']);
  assert.deepEqual(toggleId(['i001', 'i002'], 'i001'), ['i002']);
});

test('moveItems moves only the group, and keeps its spacing exactly', () => {
  const moved = moveItems(items, starts(['i001', 'i002']), 5.04, -2.96);
  assert.deepEqual(
    moved.map(({ x, y }) => [x, y]),
    [
      [15, 17],
      [35.3, 37.7],
      [0, 0],
    ],
  );
  assert.equal(moved[2], items[2]); // untouched items stay the same object
  // spacing between the two is unchanged (no drift from rounding each item separately)
  assert.equal(Math.round((moved[1].x - moved[0].x) * 10), Math.round((items[1].x - items[0].x) * 10));
});

test('moveItems with no real movement returns the same list (no undo step)', () => {
  assert.equal(moveItems(items, starts(['i001']), 0.01, -0.02), items);
});

test('duplicateItems copies everything but id and position, and returns the new ids', () => {
  const { items: next, newIds } = duplicateItems(items, ['i002', 'i001']);
  assert.deepEqual(newIds, ['i011', 'i012']);
  assert.equal(next.length, items.length + 2);
  const copy = next.find((it) => it.id === 'i011');
  assert.deepEqual(
    { ...copy, id: 'i001', x: copy.x - DUPLICATE_OFFSET, y: copy.y - DUPLICATE_OFFSET },
    items[0], // copies are made in id order: i001 → i011, i002 → i012
  );
  assert.equal(next.find((it) => it.id === 'i012').x, 32.3);
});

test('duplicateItems with nothing selected changes nothing', () => {
  const { items: next, newIds } = duplicateItems(items, []);
  assert.deepEqual(next, items);
  assert.deepEqual(newIds, []);
});

test('commonValue: the shared value, or MIXED', () => {
  assert.equal(commonValue(items.slice(1), 'status'), 'guess');
  assert.equal(commonValue(items, 'status'), MIXED);
  assert.equal(commonValue([items[0], { ...items[1], machineId: undefined }], 'machineId'), undefined); // both unlinked
  assert.equal(commonValue([], 'status'), MIXED);
});

test('setFields sets the fields on the chosen items only', () => {
  const next = setFields(items, ['i001', 'i010'], { status: 'photo-verified', area: 'Treadmills' });
  assert.deepEqual(next.map((it) => it.status), ['photo-verified', 'guess', 'photo-verified']);
  assert.equal(next[1], items[1]);
  assert.equal(next[0].name, 'Bench'); // other fields untouched
});

test('setFields with nothing to change returns the same list (no undo step)', () => {
  assert.equal(setFields(items, ['i002', 'i010'], { status: 'guess' }), items);
});
