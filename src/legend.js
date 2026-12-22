/**
 * Map legend: the equipment categories you can tap to filter the map (Cardio, Machines, …), from
 * src/data/machines.json. A map item takes the category of the machine it links to (machineId);
 * items not linked yet show grey as "Not identified yet". Colors: --cat-<id> in tokens.css.
 */
import { CATEGORIES, MACHINES } from './data/gymData.js';

export const NOT_IDENTIFIED = { id: 'none', label: 'Not identified yet' };
export const LEGEND = [...CATEGORIES.map((c) => ({ id: c.id, label: c.name })), NOT_IDENTIFIED];

const machineById = new Map(MACHINES.map((m) => [m.id, m]));

/** The legend group (category) for a layout item, from the machine it links to. */
export const legendGroupOf = (item) => LEGEND.find((g) => g.id === machineById.get(item.machineId)?.category) ?? NOT_IDENTIFIED;

/** A machine's kind within its category (e.g. Plate-loaded), with its one-line explanation, or null. */
export function kindOf(machine) {
  const category = CATEGORIES.find((c) => c.id === machine.category);
  return category?.kinds.find((k) => k.id === machine.kind) ?? null;
}

/** "Machines · Plate-loaded", or just "Cardio" when there's no kind. */
export function categoryLabel(machine) {
  const name = CATEGORIES.find((c) => c.id === machine.category)?.name ?? '';
  const kind = kindOf(machine);
  return kind ? `${name} · ${kind.name}` : name;
}
