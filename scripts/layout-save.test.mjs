// Tests for the editor's save endpoint rules (scripts/layout-save-plugin.mjs). Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkSave } from './layout-save-plugin.mjs';
import { layoutKey, normalizeLayout, validateLayout } from '../src/layoutSchema.js';

const item = { id: 'i001', name: 'Bench', type: 'machine', zone: '', x: 10, y: 10, rotation: 0, width: 4, depth: 5, status: 'sketch', notes: '' };
const meta = { version: 1, updated: '2026-12-22', source: 'sketch', units: 'ft', floor: '2F' };
const onDisk = JSON.stringify({ meta, items: [item] });
const deps = { validateLayout, normalizeLayout, layoutKey, machineIds: ['half-racks'], base: null, knownZones: null };
const body = (items, base = layoutKey([item], 'sketch')) => ({ level: '2f', layout: { meta, items }, base });

test('a valid layout is saved as pretty JSON with a final newline', () => {
  const moved = { ...item, x: 12 };
  const r = checkSave(body([moved]), onDisk, deps);
  assert.equal(r.status, 200);
  assert.deepEqual(JSON.parse(r.text).items, [moved]);
  assert.ok(r.text.endsWith('}\n') && r.text.includes('\n  "meta"'));
});

test('a layout with errors is refused and nothing is written', () => {
  const r = checkSave(body([{ ...item, name: '' }]), onDisk, deps);
  assert.equal(r.status, 422);
  assert.equal(r.text, undefined);
  assert.match(r.reply.errors[0], /missing "name"/);
});

test('an unknown machineId is refused', () => {
  assert.equal(checkSave(body([{ ...item, machineId: 'nope' }]), onDisk, deps).status, 422);
});

test('refused if the file changed on disk since the editor loaded it', () => {
  const changedOnDisk = JSON.stringify({ meta, items: [{ ...item, name: 'Changed by git pull' }] });
  const r = checkSave(body([{ ...item, x: 12 }]), changedOnDisk, deps);
  assert.equal(r.status, 409);
  assert.equal(r.text, undefined);
});

test('older Stage A files on disk (no meta block) still match the editor copy', () => {
  const stageA = JSON.stringify({ floor: '2F', units: 'feet', items: [item] });
  assert.equal(checkSave(body([{ ...item, x: 12 }]), stageA, deps).status, 200);
});

test('a body without a layout is a bad request', () => {
  assert.equal(checkSave({ level: '2f' }, onDisk, deps).status, 400);
  assert.equal(checkSave({ level: '2f', layout: [item] }, onDisk, deps).status, 400);
});
