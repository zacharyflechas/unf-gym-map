/**
 * Item edits the layout editor does on several items at once: multi-select, moving a group, duplicating.
 * Pure functions, so scripts/editing.test.mjs can test them.
 */
const round1 = (n) => Math.round(n * 10) / 10;

export const DUPLICATE_OFFSET = 2; // feet right and down, so a copy doesn't hide exactly on top of the original

/** Next free id with the given prefix, e.g. "i172" when the highest id is "i171". */
export function nextId(items, prefix) {
  const numbers = items.map((it) => Number(it.id.replace(/\D/g, '')) || 0);
  return `${prefix}${String(Math.max(0, ...numbers) + 1).padStart(3, '0')}`;
}

/** Shift-click: add the id to the selection, or take it out if it's already in. */
export const toggleId = (selection, id) => (selection.includes(id) ? selection.filter((s) => s !== id) : [...selection, id]);

/**
 * Move a group of items by (dx, dy) feet from where they were when the drag started.
 *   starts – [{ id, x, y }] at the start of the drag
 * The offset is rounded once (to 0.1 ft) and added to every item, so the group keeps its exact spacing.
 * Returns `items` itself when nothing moves (so no undo step is added).
 */
export function moveItems(items, starts, dx, dy) {
  const ddx = round1(dx);
  const ddy = round1(dy);
  const from = new Map(starts.map((s) => [s.id, s]));
  let changed = false;
  const next = items.map((it) => {
    const s = from.get(it.id);
    if (!s) return it;
    const x = round1(s.x + ddx);
    const y = round1(s.y + ddy);
    if (x === it.x && y === it.y) return it;
    changed = true;
    return { ...it, x, y };
  });
  return changed ? next : items;
}

/**
 * Copy the items with these ids (in id order), DUPLICATE_OFFSET feet right and down, with new ids.
 * Everything else is copied as-is (name, shape, area, size, rotation, status, machine link, notes).
 * Returns { items: the list with the copies added at the end, newIds }.
 */
export function duplicateItems(items, ids) {
  const originals = items.filter((it) => ids.includes(it.id)).sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
  const next = [...items];
  const newIds = [];
  for (const it of originals) {
    const copy = { ...it, id: nextId(next, 'i'), x: round1(it.x + DUPLICATE_OFFSET), y: round1(it.y + DUPLICATE_OFFSET) };
    next.push(copy);
    newIds.push(copy.id);
  }
  return { items: next, newIds };
}

/** Bulk edit: the value every one of these items has for `field`, or MIXED when they differ. */
export const MIXED = Symbol('mixed');
export function commonValue(items, field) {
  if (items.length === 0) return MIXED;
  const first = items[0][field];
  return items.every((it) => it[field] === first) ? first : MIXED;
}

/**
 * Bulk edit: set the same fields on every item with one of these ids (e.g. { status: 'verified' }).
 * Returns `items` itself when nothing actually changes (so no undo step is added).
 */
export function setFields(items, ids, changes) {
  let changed = false;
  const next = items.map((it) => {
    if (!ids.includes(it.id) || Object.entries(changes).every(([k, v]) => it[k] === v)) return it;
    changed = true;
    return { ...it, ...changes };
  });
  return changed ? next : items;
}
