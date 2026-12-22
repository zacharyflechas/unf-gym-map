/**
 * Search + category legend, combined. Pure functions (no React) so they are easy to test:
 * see scripts/filters.test.mjs (`npm test`).
 *
 * An item is highlighted when it passes BOTH filters that are switched on:
 *   - search text (machineMatches / itemMatches in matching.js), and
 *   - the tapped legend group (an equipment category, or "Not identified yet").
 * Clearing both shows everything.
 */
import { itemMatches, machineMatches } from './matching.js';
import { legendGroupOf } from './legend.js';

export function applyFilters({ items, machines, query, groupId }) {
  const hasQuery = query.trim() !== '';
  const filtering = hasQuery || groupId !== null;
  const machineById = (id) => machines.find((m) => m.id === id) ?? null;

  const itemIds = new Set(
    items
      .filter((it) => groupId === null || legendGroupOf(it).id === groupId)
      .filter((it) => !hasQuery || itemMatches(it, machineById(it.machineId), query))
      .map((it) => it.id),
  );

  // Machines for the list: match the search, and (with a legend group picked) have an item in that group.
  const machinesInGroup = new Set(items.filter((it) => itemIds.has(it.id)).map((it) => it.machineId));
  const machineList = machines
    .filter((m) => !hasQuery || machineMatches(m, query))
    .filter((m) => groupId === null || machinesInGroup.has(m.id));

  return { filtering, itemIds, machineList };
}

/** The sentence read out by screen readers (and shown under the search box). */
export function matchSummary({ query, groupLabel, machineCount, itemCount, totalMachines }) {
  const q = query.trim();
  const machines = (n) => `${n} ${n === 1 ? 'machine' : 'machines'}`;
  const where = groupLabel ? ` in ${groupLabel}` : '';
  if (q) return `${machines(machineCount)} ${machineCount === 1 ? 'matches' : 'match'} “${q}”${where} · ${itemCount} on the map`;
  if (groupLabel) return `${groupLabel}: ${itemCount} on the map · ${machines(machineCount)}`;
  return `${machines(totalMachines)}`;
}
