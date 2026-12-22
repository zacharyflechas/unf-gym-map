/**
 * The machine info file (src/data/machines.json): one shape, one checker.
 *
 *   { "regions":  [{ id, name }],                                   body regions: Lower body, Upper body, …
 *     "muscles":  [{ name, plain?, region, diagram, aliases }],       the muscle taxonomy (see muscleRegions.js)
 *     "categories": [{ id, name, kinds: [{ id, name }] }],   Cardio, Machines (Selectorized, …), …
 *     "machines": [{ id, name, short, category, kind?, model?, muscles: { primary, secondary }, steps, tips, focus? }] }
 *       model – brand + model from the machine's plate (helps tell similar machines apart)
 *       focus – short notes on biasing muscles, e.g. "Feet high and wide → more glutes"
 *       photos – [{ file, alt, width, height }], see src/photos.js (files are checked in scripts/validate-layout.mjs)
 *
 * validateMachines() returns human-readable { errors, warnings }. It runs in `npm run validate`,
 * `npm run build` (prebuild), the editor's save endpoint, and the editor itself.
 * A machine's muscles are checked against the "muscles" list in the same file.
 *
 * "Unfinished" machines (no primary muscle yet, or no steps yet) are errors by default, so `npm run validate`
 * and the build refuse them: they never reach the site. The editor and its save endpoint pass
 * { allowUnfinished: true }, which makes them warnings, so work in progress can be saved.
 * Links from the map (an item's machineId) are checked by validateLayout() in layoutSchema.js.
 */
import { DIAGRAM_AREAS } from './muscleRegions.js';
import { PHOTO_FILE_PATTERN } from './photos.js';

export const MACHINE_ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/; // lowercase-with-dashes, e.g. "leg-press"

/** The whole file as one string, so "file on disk" and "editor's copy" compare exactly (like layoutKey). */
export const machinesKey = (data) => JSON.stringify(data);

const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isTextList = (v) => Array.isArray(v) && v.every(isText);

export function validateMachines(data, { allowUnfinished = false } = {}) {
  const errors = [];
  const warnings = [];
  const unfinished = (message) =>
    allowUnfinished
      ? warnings.push(`${message} Unfinished: saves, but won't build.`)
      : errors.push(`${message} Finish it before building.`);
  const lists = ['regions', 'muscles', 'categories', 'machines'];
  if (!data || typeof data !== 'object' || !lists.every((k) => Array.isArray(data[k]))) {
    errors.push('The file must be an object with "regions", "muscles", "categories" and "machines" lists.');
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

  // ---------- categories (map color + legend) and their kinds (shown in the panel) ----------
  const kindsOf = new Map(); // category id → its kind ids
  data.categories.forEach((c, i) => {
    const label = c?.id ? `Category ${c.id}` : `Category #${i + 1}`;
    if (!isText(c?.id)) return errors.push(`${label}: missing "id".`);
    if (kindsOf.has(c.id)) errors.push(`${label}: duplicate id.`);
    if (!isText(c.name)) errors.push(`${label}: missing "name".`);
    if (!Array.isArray(c.kinds)) return errors.push(`${label}: "kinds" must be a list (it can be empty).`);
    const kinds = [];
    c.kinds.forEach((k, j) => {
      const kLabel = `${label}, kind ${k?.id ?? `#${j + 1}`}`;
      if (!isText(k?.id)) return errors.push(`${kLabel}: missing "id".`);
      if (kinds.includes(k.id)) errors.push(`${kLabel}: duplicate id.`);
      kinds.push(k.id);
      if (!isText(k.name)) errors.push(`${kLabel}: missing "name".`);
    });
    kindsOf.set(c.id, kinds);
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

    if (!kindsOf.has(m.category)) errors.push(`${label}: category "${m.category}" is not one of: ${[...kindsOf.keys()].join(', ')}.`);
    else if (m.kind !== undefined && !kindsOf.get(m.category).includes(m.kind)) {
      errors.push(`${label}: kind "${m.kind}" is not a kind of ${m.category} (${kindsOf.get(m.category).join(', ') || 'it has none'}).`);
    }

    const { primary, secondary } = m.muscles ?? {};
    if (!isTextList(primary)) errors.push(`${label}: "muscles.primary" must be a list of muscles.`);
    else if (primary.length === 0) unfinished(`${label}: needs at least one primary muscle.`);
    if (!isTextList(secondary)) errors.push(`${label}: "muscles.secondary" must be a list (it can be empty).`);
    for (const name of [...(isTextList(primary) ? primary : []), ...(isTextList(secondary) ? secondary : [])]) {
      if (!knownMuscles.includes(name)) errors.push(`${label}: muscle "${name}" is not one of: ${knownMuscles.join(', ')}.`);
    }

    if (!Array.isArray(m.steps)) errors.push(`${label}: "steps" must be a list.`);
    else if (m.steps.length === 0 || !isTextList(m.steps)) unfinished(`${label}: needs at least one step (no empty steps).`);
    if (!isTextList(m.tips)) errors.push(`${label}: "tips" must be a list of text (it can be empty).`);
    if (m.model !== undefined && !isText(m.model)) errors.push(`${label}: "model" must be text if it's there.`);
    if (m.focus !== undefined && !isTextList(m.focus)) errors.push(`${label}: "focus" must be a list of text if it's there.`);
    if (m.photos !== undefined) {
      if (!Array.isArray(m.photos)) errors.push(`${label}: "photos" must be a list.`);
      else
        m.photos.forEach((p, j) => {
          const pLabel = `${label}: photo ${j + 1}`;
          if (!PHOTO_FILE_PATTERN.test(p?.file ?? '')) errors.push(`${pLabel}: "file" must be a file name like "leg-press-1a2b3c4d".`);
          if (!Number.isInteger(p?.width) || !Number.isInteger(p?.height) || p.width <= 0 || p.height <= 0) {
            errors.push(`${pLabel}: needs its "width" and "height" in pixels.`);
          }
          if (!isText(p?.alt)) unfinished(`${pLabel}: needs alt text (what the photo shows, for screen readers).`);
        });
    }
  });

  return { errors, warnings };
}
