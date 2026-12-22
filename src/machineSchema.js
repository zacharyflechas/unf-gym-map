/**
 * The machine info file (src/data/machines.json): one shape, one checker.
 *
 *   { "regions":  [{ id, name }],                                   body regions: Lower body, Upper body, …
 *     "muscles":  [{ name, plain?, region, diagram, aliases }],       the muscle taxonomy (see muscleRegions.js)
 *     "zones":    [{ id, name }],
 *     "machines": [{ id, name, short, zone, muscles: { primary, secondary }, steps, tips }] }
 *
 * validateMachines() returns human-readable { errors, warnings }. It runs in `npm run validate`,
 * `npm run build` (prebuild), the editor's save endpoint, and the editor itself.
 * A machine's muscles are checked against the "muscles" list in the same file.
 * Links from the map (an item's machineId) are checked by validateLayout() in layoutSchema.js.
 */
import { DIAGRAM_AREAS } from './muscleRegions.js';

export const MACHINE_ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/; // lowercase-with-dashes, e.g. "leg-press"

/** The whole file as one string, so "file on disk" and "editor's copy" compare exactly (like layoutKey). */
export const machinesKey = (data) => JSON.stringify(data);

const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isTextList = (v) => Array.isArray(v) && v.every(isText);

export function validateMachines(data) {
  const errors = [];
  const warnings = [];
  const lists = ['regions', 'muscles', 'zones', 'machines'];
  if (!data || typeof data !== 'object' || !lists.every((k) => Array.isArray(data[k]))) {
    errors.push('The file must be an object with "regions", "muscles", "zones" and "machines" lists.');
    return { errors, warnings };
  }

  // ---------- the muscle taxonomy ----------
  const regionIds = new Set();
  data.regions.forEach((r, i) => {
    const label = r?.id ? `Region ${r.id}` : `Region #${i + 1}`;
    if (!isText(r?.id)) errors.push(`${label}: missing "id".`);
    else if (regionIds.has(r.id)) errors.push(`${label}: duplicate id.`);
    else regionIds.add(r.id);
    if (!isText(r?.name)) errors.push(`${label}: missing "name".`);
  });
  const knownMuscles = [];
  data.muscles.forEach((mu, i) => {
    const label = mu?.name ? `Muscle ${mu.name}` : `Muscle #${i + 1}`;
    if (!isText(mu?.name)) return errors.push(`${label}: missing "name".`);
    if (knownMuscles.includes(mu.name)) errors.push(`${label}: listed twice.`);
    knownMuscles.push(mu.name);
    if (!regionIds.has(mu.region)) errors.push(`${label}: region "${mu.region}" is not one of the regions at the top of the file.`);
    if (mu.plain !== undefined && !isText(mu.plain)) errors.push(`${label}: "plain" (everyday name) must be text if it's there.`);
    if (!Array.isArray(mu.diagram) || mu.diagram.some((a) => !DIAGRAM_AREAS.includes(a))) {
      errors.push(`${label}: "diagram" must be a list of body-diagram areas: ${DIAGRAM_AREAS.join(', ')} (or empty).`);
    }
    if (!isTextList(mu.aliases)) errors.push(`${label}: "aliases" must be a list of search words (it can be empty).`);
  });

  const zoneIds = new Set();
  data.zones.forEach((z, i) => {
    const label = z?.id ? `Zone ${z.id}` : `Zone #${i + 1}`;
    if (!isText(z?.id)) errors.push(`${label}: missing "id".`);
    else if (zoneIds.has(z.id)) errors.push(`${label}: duplicate id.`);
    else zoneIds.add(z.id);
    if (!isText(z?.name)) errors.push(`${label}: missing "name".`);
  });

  const ids = new Set();
  const shorts = new Map();
  data.machines.forEach((m, i) => {
    const label = m?.id ? `Machine ${m.id}` : `Machine #${i + 1} (no id)`;
    if (!m || typeof m !== 'object') return errors.push(`Machine #${i + 1} is not an object.`);

    if (!isText(m.id)) errors.push(`${label}: missing "id".`);
    else if (!MACHINE_ID_PATTERN.test(m.id)) errors.push(`${label}: id must be lowercase-with-dashes (e.g. "leg-press").`);
    else if (ids.has(m.id)) errors.push(`${label}: duplicate id (another machine already uses "${m.id}").`);
    else ids.add(m.id);

    if (!isText(m.name)) errors.push(`${label}: missing "name".`);

    if (typeof m.short !== 'string' || m.short.length !== 2) errors.push(`${label}: "short" must be 2 characters (got ${JSON.stringify(m.short)}).`);
    else if (shorts.has(m.short)) warnings.push(`${label}: short "${m.short}" is also used by ${shorts.get(m.short)}.`);
    else shorts.set(m.short, m.id);

    if (!zoneIds.has(m.zone)) errors.push(`${label}: zone "${m.zone}" is not one of the zones at the top of the file.`);

    const { primary, secondary } = m.muscles ?? {};
    if (!isTextList(primary) || primary.length === 0) errors.push(`${label}: needs at least one primary muscle.`);
    if (!isTextList(secondary)) errors.push(`${label}: "muscles.secondary" must be a list (it can be empty).`);
    for (const name of [...(isTextList(primary) ? primary : []), ...(isTextList(secondary) ? secondary : [])]) {
      if (!knownMuscles.includes(name)) errors.push(`${label}: muscle "${name}" is not one of: ${knownMuscles.join(', ')}.`);
    }

    if (!isTextList(m.steps) || m.steps.length === 0) errors.push(`${label}: needs at least one step (no empty steps).`);
    if (!isTextList(m.tips)) errors.push(`${label}: "tips" must be a list of text (it can be empty).`);
  });

  return { errors, warnings };
}
