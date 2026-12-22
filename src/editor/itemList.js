/**
 * The layout editor's item list: search, status filter, and "Next unlabeled".
 * Pure functions, so scripts/itemList.test.mjs can test them.
 */

/** "i012" → 12. Items are listed and stepped through in this order. */
export const idNumber = (item) => Number(item.id.replace(/\D/g, '')) || 0;

/** Placeholder names from the sketch import, e.g. "Unlabeled machine 12". */
export const isUnlabeled = (item) => /^Unlabeled machine \d+$/.test(item.name);

/** Status filter values beyond the real statuses. */
export const ALL = 'all';
export const UNLABELED = 'unlabeled';

/**
 * Items matching the search and status filter, in id order.
 *   query  – matched against the name and the id, ignoring case ("12" finds i012 and "Unlabeled machine 12")
 *   status – ALL, UNLABELED, or one of STATUS_VALUES
 */
export function filterItems(items, { query = '', status = ALL } = {}) {
  const q = query.trim().toLowerCase();
  return items
    .filter((it) => !q || it.name.toLowerCase().includes(q) || it.id.toLowerCase().includes(q))
    .filter((it) => status === ALL || (status === UNLABELED ? isUnlabeled(it) : it.status === status))
    .sort((a, b) => idNumber(a) - idNumber(b));
}

/**
 * The next unlabeled item after `currentId` in id order, wrapping around to the start.
 * Works even when the current item was just renamed (it's no longer unlabeled, but its id still says where we are).
 * Returns null when nothing is unlabeled.
 */
export function nextUnlabeled(items, currentId) {
  const unlabeled = items.filter(isUnlabeled).sort((a, b) => idNumber(a) - idNumber(b));
  const current = items.find((it) => it.id === currentId);
  if (!current) return unlabeled[0] ?? null;
  return unlabeled.find((it) => idNumber(it) > idNumber(current)) ?? unlabeled[0] ?? null;
}
