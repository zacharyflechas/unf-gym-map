// Tests for the muscle taxonomy, the body diagram mapping and muscle search. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DIAGRAM_AREAS, KNOWN_MUSCLES, REGIONS, muscleInfo, muscleLevels, notOnDiagram } from '../src/muscleRegions.js';
import { machineMatches } from '../src/matching.js';
import { MACHINES } from '../src/data/gymData.js';

const ids = (query) => MACHINES.filter((m) => machineMatches(m, query)).map((m) => m.id);

test('primary beats secondary, Full body fills the rest lightly', () => {
  const levels = muscleLevels({ primary: ['Quads', 'Full body'], secondary: ['Abs'] });
  assert.equal(levels.quads, 'primary');
  assert.equal(levels.core, 'secondary');
  assert.equal(levels.calves, 'secondary');
});

test('specific muscles light up the right diagram areas', () => {
  assert.deepEqual(muscleLevels({ primary: ['Triceps'], secondary: ['Rear delts'] }), { arms: 'primary', shoulders: 'secondary' });
  assert.deepEqual(muscleLevels({ primary: ['Erectors'], secondary: [] }), { back: 'primary' });
});

test('every muscle has a body region and only uses real diagram areas', () => {
  const regionIds = REGIONS.map((r) => r.id);
  for (const name of KNOWN_MUSCLES) {
    const m = muscleInfo(name);
    assert.ok(regionIds.includes(m.region), name);
    for (const a of m.diagram) assert.ok(DIAGRAM_AREAS.includes(a), `${name}: ${a}`);
  }
});

test('every muscle a machine lists is in the taxonomy', () => {
  for (const m of MACHINES) for (const n of [...m.muscles.primary, ...m.muscles.secondary]) assert.ok(KNOWN_MUSCLES.includes(n), `${m.id}: ${n}`);
});

test('Erectors show their everyday name; Cardio and Mobility are text, not diagram areas', () => {
  assert.equal(muscleInfo('Erectors').plain, 'lower back');
  assert.equal(notOnDiagram('Cardio'), true);
  assert.equal(notOnDiagram('Mobility'), true);
  assert.equal(notOnDiagram('Full body'), false);
  assert.equal(notOnDiagram('Glutes'), false);
});

test('search finds machines by specific muscle, everyday name, alias and region', () => {
  assert.ok(ids('triceps').includes('chest-press'));
  assert.ok(!ids('triceps').includes('lat-pulldown'));
  assert.ok(ids('biceps').includes('lat-pulldown'));
  assert.ok(ids('lower back').includes('deadlift')); // everyday name of Erectors
  assert.ok(ids('erectors').includes('deadlift'));
  assert.ok(ids('abs').includes('trx'));
  assert.ok(ids('shoulders').includes('shoulder-press')); // alias of the delts
  assert.ok(ids('bum').includes('leg-press')); // alias of Glutes
  assert.ok(ids('lower body').includes('leg-curl')); // region name
  assert.ok(ids('inner thigh').includes('leg-press'));
});
