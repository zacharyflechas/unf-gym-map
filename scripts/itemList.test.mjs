// Tests for the layout editor's item list (src/editor/itemList.js). Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterItems, nextUnlabeled, isUnlabeled, ALL, UNLABELED } from '../src/editor/itemList.js';

const items = [
  { id: 'i012', name: 'Unlabeled machine 12', status: 'guess' },
  { id: 'i003', name: 'Unlabeled machine 3', status: 'verified' },
  { id: 'i076', name: 'Lat pull', status: 'verified' },
  { id: 'i038', name: 'DB rack 1', status: 'guess' },
  { id: 'i112', name: 'Unlabeled machine 112', status: 'guess' },
];
const ids = (list) => list.map((it) => it.id);

test('no search, all statuses: every item, in id order', () => {
  assert.deepEqual(ids(filterItems(items)), ['i003', 'i012', 'i038', 'i076', 'i112']);
});

test('search matches name or id, ignoring case', () => {
  assert.deepEqual(ids(filterItems(items, { query: 'LAT' })), ['i076']);
  assert.deepEqual(ids(filterItems(items, { query: 'i038' })), ['i038']);
  assert.deepEqual(ids(filterItems(items, { query: '12' })), ['i012', 'i112']);
  assert.deepEqual(ids(filterItems(items, { query: '  rack ' })), ['i038']);
});

test('status filter: a real status, or "unlabeled"', () => {
  assert.deepEqual(ids(filterItems(items, { status: 'verified' })), ['i003', 'i076']);
  assert.deepEqual(ids(filterItems(items, { status: UNLABELED })), ['i003', 'i012', 'i112']);
  assert.deepEqual(ids(filterItems(items, { query: 'machine', status: 'guess' })), ['i012', 'i112']);
  assert.equal(filterItems(items, { status: ALL }).length, items.length);
});

test('isUnlabeled only matches the placeholder names', () => {
  assert.equal(isUnlabeled({ name: 'Unlabeled machine 7' }), true);
  assert.equal(isUnlabeled({ name: 'Unlabeled machine 7 (leg press?)' }), false);
  assert.equal(isUnlabeled({ name: 'Leg press' }), false);
});

test('next unlabeled: steps forward in id order and wraps around', () => {
  assert.equal(nextUnlabeled(items, null).id, 'i003');
  assert.equal(nextUnlabeled(items, 'i003').id, 'i012');
  assert.equal(nextUnlabeled(items, 'i012').id, 'i112');
  assert.equal(nextUnlabeled(items, 'i112').id, 'i003');
});

test('next unlabeled after a labeled (or just renamed) item continues from its id', () => {
  assert.equal(nextUnlabeled(items, 'i038').id, 'i112');
  const renamed = items.map((it) => (it.id === 'i012' ? { ...it, name: 'Leg press' } : it));
  assert.equal(nextUnlabeled(renamed, 'i012').id, 'i112');
});

test('next unlabeled is null when everything is labeled', () => {
  assert.equal(nextUnlabeled([{ id: 'i001', name: 'Bench', status: 'guess' }], null), null);
});
