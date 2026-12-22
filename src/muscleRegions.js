/**
 * The muscle taxonomy, read from src/data/machines.json, plus how muscles light up the body diagram
 * (components/MuscleDiagram.jsx). Plain JS so it can be tested: scripts/muscles.test.mjs.
 *
 *   regions: [{ id, name }]                              e.g. Lower body, Upper body, Core
 *   muscles: [{ name, plain?, region, diagram, aliases }]  e.g. Erectors (plain: "lower back"), region "core"
 *
 * A machine lists muscle *names* (machines.json → machines[].muscles). The body region is looked up from
 * the muscle, never tagged on the machine. "Diagram areas" are the shapes the body diagram can fill.
 */
import machineData from './data/machines.json' with { type: 'json' };

/** The shapes in MuscleDiagram.jsx. A muscle's `diagram` list may only use these. */
export const DIAGRAM_AREAS = ['shoulders', 'chest', 'core', 'arms', 'hips', 'quads', 'calves', 'back', 'lats', 'glutes', 'hamstrings'];
/** This muscle lightly fills the whole body diagram. */
export const FULL_BODY = 'Full body';

export const REGIONS = machineData.regions;
export const MUSCLES = machineData.muscles;
const byName = new Map(MUSCLES.map((m) => [m.name, m]));

/** The taxonomy entry for a muscle name, or null. */
export const muscleInfo = (name) => byName.get(name) ?? null;
/** Every muscle name a machine may list. The editor offers these; the checker refuses others. */
export const KNOWN_MUSCLES = MUSCLES.map((m) => m.name);
/** Muscles the body diagram can't show (Cardio, Mobility): the detail panel lists them as text. */
export const notOnDiagram = (name) => name !== FULL_BODY && (muscleInfo(name)?.diagram.length ?? 0) === 0;

/** Words a search can match a muscle by: its name, everyday name, aliases and body region. */
export function muscleSearchWords(name) {
  const m = muscleInfo(name);
  if (!m) return [name];
  return [m.name, m.plain ?? '', ...m.aliases, REGIONS.find((r) => r.id === m.region)?.name ?? ''];
}

/**
 * diagram area → 'primary' | 'secondary'. "Full body" lightly fills every area; muscles that are
 * named directly still get their own level (so a squat shows quads and glutes strongest).
 */
export function muscleLevels(muscles) {
  const levels = {};
  const fullBody = muscles.primary.includes(FULL_BODY) || muscles.secondary.includes(FULL_BODY);
  if (fullBody) DIAGRAM_AREAS.forEach((a) => (levels[a] = 'secondary'));
  muscles.secondary.forEach((m) => (muscleInfo(m)?.diagram ?? []).forEach((a) => (levels[a] ??= 'secondary')));
  muscles.primary.forEach((m) => (muscleInfo(m)?.diagram ?? []).forEach((a) => (levels[a] = 'primary')));
  return levels;
}
