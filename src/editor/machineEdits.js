/**
 * Edits the editor's Machine info tab makes to machines.json data ({ regions, muscles, categories, machines }).
 * Pure functions, so scripts/machineEdits.test.mjs can test them. Every function returns new objects
 * (never changes its input), and returns its input itself when nothing changes (so no undo step is added).
 */

/** "Leg Press 45°" → "leg-press-45" (lowercase-with-dashes, the shape machineSchema.js requires). */
export const slugify = (name) =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/** A machine id for this name that no other machine uses: "leg-press", then "leg-press-2", … */
export function suggestId(name, takenIds) {
  const base = slugify(name) || 'machine';
  let id = base;
  for (let n = 2; takenIds.includes(id); n++) id = `${base}-${n}`;
  return id;
}

/** A 2-letter code for the List view badge: initials ("Leg Press" → "LP"), else another free pair. */
export function suggestShort(name, takenShorts) {
  const words = name.toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').trim().split(/\s+/).filter(Boolean);
  const letters = words.join('');
  const candidates = [];
  if (words.length >= 2) candidates.push(words[0][0] + words[1][0]);
  for (let i = 1; i < letters.length; i++) candidates.push(letters[0] + letters[i]);
  for (const c of candidates) if (c.length === 2 && !takenShorts.includes(c)) return c;
  for (let n = 1; n <= 9; n++) if (!takenShorts.includes(`M${n}`)) return `M${n}`;
  return 'MM';
}

/** A new machine type: category "Machines", nothing else filled in yet (the editor lists it as unfinished). */
export function newMachine(data, name) {
  const ids = data.machines.map((m) => m.id);
  const shorts = data.machines.map((m) => m.short);
  return {
    id: suggestId(name, ids),
    name,
    short: suggestShort(name, shorts),
    category: 'machines',
    muscles: { primary: [], secondary: [] },
    steps: [],
    tips: [],
  };
}

/** Optional fields are left out of the file when empty, so the JSON stays tidy. */
const OPTIONAL = { kind: (v) => !v, model: (v) => !v || !v.trim(), focus: (v) => !v || v.length === 0, photos: (v) => !v || v.length === 0 };
function tidy(machine) {
  const m = { ...machine };
  for (const [key, isEmpty] of Object.entries(OPTIONAL)) if (key in m && isEmpty(m[key])) delete m[key];
  return m;
}

/** Change some fields of one machine. `undefined` (or an empty optional field) removes the field. */
export function updateMachine(data, id, changes) {
  const old = data.machines.find((m) => m.id === id);
  if (!old || Object.entries(changes).every(([k, v]) => old[k] === v)) return data;
  return { ...data, machines: data.machines.map((m) => (m === old ? tidy({ ...m, ...changes }) : m)) };
}

export const addMachine = (data, machine) => ({ ...data, machines: [...data.machines, machine] });
export const removeMachine = (data, id) => ({ ...data, machines: data.machines.filter((m) => m.id !== id) });

/**
 * Change a (not yet saved) machine's id, and move every map item that links to it along with it.
 * `doc` is the editor's whole document: { items, source, machines }.
 */
export function renameMachine(doc, oldId, newId) {
  if (oldId === newId || !doc.machines.machines.some((m) => m.id === oldId)) return doc;
  return {
    ...doc,
    machines: { ...doc.machines, machines: doc.machines.machines.map((m) => (m.id === oldId ? { ...m, id: newId } : m)) },
    items: doc.items.map((it) => (it.machineId === oldId ? { ...it, machineId: newId } : it)),
  };
}

/** Put a muscle in "primary" or "secondary" (taking it out of the other), or take it out ("none"). */
export function setMuscleLevel(muscles, name, level) {
  const primary = muscles.primary.filter((m) => m !== name);
  const secondary = muscles.secondary.filter((m) => m !== name);
  if (level === 'primary') primary.push(name);
  if (level === 'secondary') secondary.push(name);
  return { primary, secondary };
}

/** List rows (steps, tips, focus notes): move one up (-1) or down (+1), or remove it. */
export function moveInList(list, index, direction) {
  const to = index + direction;
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}
export const removeFromList = (list, index) => list.filter((_, i) => i !== index);
export const replaceInList = (list, index, value) => list.map((v, i) => (i === index ? value : v));

// ---------- machines made from map items (unique by default) ----------
// The editor's document is { items, source, machines }. A map item usually has its own machine type;
// items share one only on purpose (Duplicate, or picking it from the dropdown): e.g. rows of treadmills.

/** Names that are placeholders, not real machine names: they never create a machine. */
export const isPlaceholderName = (name) => !name.trim() || name.trim() === 'New item' || /^Unlabeled\b/i.test(name.trim());

/** How many map items link to this machine. */
export const usageCount = (doc, machineId) => doc.items.filter((it) => it.machineId === machineId).length;

/**
 * Give this item its own new machine type, named after the item, and link it. If the item was linked to a
 * (shared) machine, the new one starts as a copy of that machine's info. Returns { doc, machineId }.
 */
export function machineFromItem(doc, itemId) {
  const item = doc.items.find((it) => it.id === itemId);
  if (!item || isPlaceholderName(item.name)) return { doc, machineId: null };
  const blank = newMachine(doc.machines, item.name.trim());
  const shared = doc.machines.machines.find((m) => m.id === item.machineId);
  const machine = shared ? { ...shared, id: blank.id, name: blank.name, short: blank.short } : blank;
  return {
    doc: {
      ...doc,
      machines: addMachine(doc.machines, machine),
      items: doc.items.map((it) => (it.id === itemId ? { ...it, machineId: machine.id } : it)),
    },
    machineId: machine.id,
  };
}

/**
 * An item was renamed from `oldName`. If it has its own machine (no other item links to it) that still has
 * the old name, the machine is renamed too; and if that machine was never saved (`savedIds`), its id follows
 * the new name, so a typo doesn't end up locked in the id. Shared machines keep their name.
 * Returns { doc, machineId } (the machine's id afterwards, or null).
 */
export function syncMachineName(doc, itemId, oldName, savedIds) {
  const item = doc.items.find((it) => it.id === itemId);
  const machine = item && doc.machines.machines.find((m) => m.id === item.machineId);
  const name = item?.name.trim();
  if (!machine || usageCount(doc, machine.id) !== 1 || machine.name !== oldName.trim() || !name || name === machine.name) {
    return { doc, machineId: machine?.id ?? null };
  }
  let next = { ...doc, machines: updateMachine(doc.machines, machine.id, { name }) };
  let id = machine.id;
  if (!savedIds.includes(id)) {
    id = suggestId(name, next.machines.machines.filter((m) => m.id !== machine.id).map((m) => m.id));
    next = renameMachine(next, machine.id, id);
  }
  return { doc: next, machineId: id };
}
