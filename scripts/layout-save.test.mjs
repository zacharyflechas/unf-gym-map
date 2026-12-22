// Tests for the editor's save endpoint rules (scripts/layout-save-plugin.mjs). Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkSave } from './layout-save-plugin.mjs';
import { layoutKey, normalizeLayout, validateLayout } from '../src/layoutSchema.js';
import { machinesKey, validateMachines } from '../src/machineSchema.js';

const item = { id: 'i001', name: 'Bench', shape: 'rect', area: '', x: 10, y: 10, rotation: 0, width: 4, depth: 5, status: 'guess', notes: '' };
const meta = { version: 1, updated: '2026-12-22', source: 'sketch', units: 'ft', floor: '2F' };
const machine = { id: 'leg-press', name: 'Leg Press', short: 'LP', category: 'machines', muscles: { primary: ['Quads'], secondary: [] }, steps: ['Push.'], tips: [] };
const taxonomy = { regions: [{ id: 'lower', name: 'Lower body' }], muscles: [{ name: 'Quads', region: 'lower', diagram: ['quads'], aliases: [] }] };
const machineFile = (list = [machine]) => ({ ...taxonomy, categories: [{ id: 'machines', name: 'Machines', kinds: [] }], machines: list });

const onDisk = (items = [item], machines = machineFile()) => ({
  layoutText: JSON.stringify({ meta, items }),
  machinesText: JSON.stringify(machines),
});
const deps = { validateLayout, normalizeLayout, layoutKey, validateMachines, machinesKey, base: null };
const layoutBody = (items, base = layoutKey([item], 'sketch')) => ({ level: '2f', layout: { meta, items }, base });
const machinesBody = (data, machinesBase = machinesKey(machineFile())) => ({ level: '2f', machines: data, machinesBase });

// ---------- layout ----------
test('a valid layout is saved as pretty JSON with a final newline', () => {
  const moved = { ...item, x: 12 };
  const r = checkSave(layoutBody([moved]), onDisk(), deps);
  assert.equal(r.status, 200);
  assert.deepEqual(r.writes.map((w) => w.file), ['layout']);
  assert.deepEqual(JSON.parse(r.writes[0].text).items, [moved]);
  assert.ok(r.writes[0].text.endsWith('}\n') && r.writes[0].text.includes('\n  "meta"'));
});

test('a layout with errors is refused and nothing is written', () => {
  const r = checkSave(layoutBody([{ ...item, name: '' }]), onDisk(), deps);
  assert.equal(r.status, 422);
  assert.equal(r.writes, undefined);
  assert.match(r.reply.errors[0], /missing "name"/);
});

test('an unknown machineId is refused', () => {
  const r = checkSave(layoutBody([{ ...item, machineId: 'nope' }]), onDisk(), deps);
  assert.equal(r.status, 422);
  assert.match(r.reply.errors[0], /machines\.json/);
});

test('refused if the layout file changed on disk since the editor loaded it', () => {
  const r = checkSave(layoutBody([{ ...item, x: 12 }]), onDisk([{ ...item, name: 'Changed by git pull' }]), deps);
  assert.equal(r.status, 409);
  assert.equal(r.writes, undefined);
});

test('older Stage A files on disk (no meta block) still match the editor copy', () => {
  const stageA = { ...onDisk(), layoutText: JSON.stringify({ floor: '2F', units: 'feet', items: [item] }) };
  assert.equal(checkSave(layoutBody([{ ...item, x: 12 }]), stageA, deps).status, 200);
});

test('a body with neither layout nor machines, or the wrong shapes, is a bad request', () => {
  assert.equal(checkSave({ level: '2f' }, onDisk(), deps).status, 400);
  assert.equal(checkSave({ level: '2f', layout: [item] }, onDisk(), deps).status, 400);
  assert.equal(checkSave({ level: '2f', machines: [machine] }, onDisk(), deps).status, 400);
});

// ---------- machines ----------
test('valid machine info is saved', () => {
  const renamed = machineFile([{ ...machine, name: 'Leg Press (plate-loaded)' }]);
  const r = checkSave(machinesBody(renamed), onDisk(), deps);
  assert.equal(r.status, 200);
  assert.deepEqual(r.writes.map((w) => w.file), ['machines']);
  assert.deepEqual(JSON.parse(r.writes[0].text), renamed);
});

test('machine info with errors is refused, and the message names the file', () => {
  const r = checkSave(machinesBody(machineFile([{ ...machine, muscles: { primary: ['Quadz'], secondary: [] } }])), onDisk(), deps);
  assert.equal(r.status, 422);
  assert.match(r.reply.errors[0], /^machines\.json: .*Quadz/);
});

test('refused if machines.json changed on disk since the editor loaded it', () => {
  const r = checkSave(machinesBody(machineFile()), onDisk([item], machineFile([{ ...machine, name: 'Edited by hand' }])), deps);
  assert.equal(r.status, 409);
});

test('removing a machine that map items still link to is refused, naming the items', () => {
  const linked = [{ ...item, machineId: 'leg-press' }];
  const r = checkSave(machinesBody(machineFile([])), onDisk(linked), deps);
  assert.equal(r.status, 422);
  assert.match(r.reply.errors[0], /"leg-press" is still linked from map items i001/);
});

// ---------- both at once ----------
test('one save can add a machine and link an item to it (checked together)', () => {
  const squat = { ...machine, id: 'hack-squat', short: 'HS' };
  const body = { ...layoutBody([{ ...item, machineId: 'hack-squat' }]), ...machinesBody(machineFile([machine, squat])) };
  const r = checkSave(body, onDisk(), deps);
  assert.equal(r.status, 200);
  assert.deepEqual(r.writes.map((w) => w.file), ['layout', 'machines']);
});

test('if either file has an error, neither is written', () => {
  const body = { ...layoutBody([{ ...item, x: 12 }]), ...machinesBody(machineFile([{ ...machine, muscles: { primary: ['Quadz'], secondary: [] } }])) };
  const r = checkSave(body, onDisk(), deps);
  assert.equal(r.status, 422);
  assert.equal(r.writes, undefined);
});

test('an unfinished machine (made from a map item, not filled in yet) can be saved', () => {
  const unfinished = { ...machine, id: 'donkey-calf-raise', short: 'DC', muscles: { primary: [], secondary: [] }, steps: [] };
  const r = checkSave(machinesBody(machineFile([machine, unfinished])), onDisk(), deps);
  assert.equal(r.status, 200);
  assert.match(r.reply.warnings.join('\n'), /unfinished/);
});
