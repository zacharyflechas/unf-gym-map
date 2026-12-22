/**
 * The machine info file (src/data/machines.json): one shape, one checker.
 *
 *   { "zones":    [{ id, name }],
 *     "machines": [{ id, name, short, zone, muscles: { primary, secondary }, steps, tips }] }
 *
 * validateMachines() returns human-readable { errors, warnings }. It runs in `npm run validate`,
 * `npm run build` (prebuild), the editor's save endpoint, and the editor itself.
 * Links from the map (an item's machineId) are checked by validateLayout() in layoutSchema.js.
 */
import { KNOWN_MUSCLES } from './muscleRegions.js';

export const MACHINE_ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/; // lowercase-with-dashes, e.g. "leg-press"

/** The whole file as one string, so "file on disk" and "editor's copy" compare exactly (like layoutKey). */
export const machinesKey = (data) => JSON.stringify(data);

const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isTextList = (v) => Array.isArray(v) && v.every(isText);

export function validateMachines(data, { knownMuscles = KNOWN_MUSCLES } = {}) {
  const errors = [];
  const warnings = [];
  if (!data || typeof data !== 'object' || !Array.isArray(data.zones) || !Array.isArray(data.machines)) {
    errors.push('The file must be an object with a "zones" list and a "machines" list.');
    return { errors, warnings };
  }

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
