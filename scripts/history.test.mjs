// Tests for the layout editor's undo/redo (src/editor/history.js). Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { historyReducer, initialHistory, COALESCE_MS, HISTORY_LIMIT } from '../src/editor/history.js';

const setX = (x) => (doc) => ({ ...doc, x });
const change = (state, x, group, now = 0) => historyReducer(state, { type: 'change', update: setX(x), group, now });
const undo = (state) => historyReducer(state, { type: 'undo' });
const redo = (state) => historyReducer(state, { type: 'redo' });

test('undo and redo step back and forth', () => {
  let s = initialHistory({ x: 0 });
  s = change(s, 1);
  s = change(s, 2);
  s = undo(s);
  assert.equal(s.doc.x, 1);
  s = undo(s);
  assert.equal(s.doc.x, 0);
  s = redo(s);
  assert.equal(s.doc.x, 1);
});

test('undo/redo with nothing to undo/redo changes nothing', () => {
  const s = initialHistory({ x: 0 });
  assert.equal(undo(s), s);
  assert.equal(redo(s), s);
});

test('a new change after undo clears redo', () => {
  let s = change(change(initialHistory({ x: 0 }), 1), 2);
  s = change(undo(s), 9);
  assert.equal(redo(s), s);
  assert.equal(undo(s).doc.x, 1);
});

test('"no change" updates add no undo step', () => {
  const s = initialHistory({ x: 0 });
  assert.equal(historyReducer(s, { type: 'change', update: (doc) => doc }), s);
});

test('same group close in time merges into one step (typing, nudges)', () => {
  let s = initialHistory({ x: 0 });
  s = change(s, 1, 'field-i001-name', 0);
  s = change(s, 2, 'field-i001-name', COALESCE_MS - 1);
  assert.equal(undo(s).doc.x, 0);
});

test('same group after a pause, or a different group, is a new step', () => {
  let s = initialHistory({ x: 0 });
  s = change(s, 1, 'nudge-i001', 0);
  s = change(s, 2, 'nudge-i001', COALESCE_MS + 1);
  assert.equal(undo(s).doc.x, 1);
  s = change(s, 3, 'nudge-i002', COALESCE_MS + 2);
  assert.equal(undo(s).doc.x, 2);
});

test('a whole drag is one step, however long it takes', () => {
  let s = initialHistory({ x: 0 });
  for (let i = 1; i <= 50; i++) s = change(s, i, 'drag-1', i * 5000);
  assert.equal(undo(s).doc.x, 0);
  s = change(s, 99, 'drag-2', 1e9);
  assert.equal(undo(s).doc.x, 50);
});

test('history keeps at most HISTORY_LIMIT steps', () => {
  let s = initialHistory({ x: 0 });
  for (let i = 1; i <= HISTORY_LIMIT + 10; i++) s = change(s, i);
  assert.equal(s.past.length, HISTORY_LIMIT);
});

test('undo / redo report which parts of the document they changed (so the editor can switch tabs)', () => {
  const doc = { items: ['a'], machines: { list: [] } };
  let s = initialHistory(doc);
  s = historyReducer(s, { type: 'change', update: (d) => ({ ...d, machines: { list: ['leg-press'] } }) });
  assert.equal(s.lastStep, null);
  s = undo(s);
  assert.deepEqual(s.lastStep, { keys: ['machines'], seq: 1 });
  s = redo(s);
  assert.deepEqual(s.lastStep, { keys: ['machines'], seq: 2 });
  s = historyReducer(s, { type: 'change', update: (d) => ({ ...d, items: ['b'] }) });
  assert.deepEqual(undo(s).lastStep, { keys: ['items'], seq: 3 });
});
