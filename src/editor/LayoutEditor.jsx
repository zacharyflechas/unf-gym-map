/**
 * DEV-ONLY layout editor. Opened with ?edit=1 while running `npm run dev`.
 * It is loaded through a dynamic import in main.jsx behind import.meta.env.DEV, so it is never
 * part of the production build (the build check greps dist/ for LAYOUT_EDITOR_MARKER).
 *
 * Two tabs: Layout (where items are: src/data/layout-2f.json) and Machine info (what machines are:
 * src/data/machines.json, see MachineTab.jsx). Both edit one document, { items, source, machines }, with one
 * undo history; Save (Ctrl+S) writes whichever file changed through the dev server (scripts/layout-save-plugin.mjs).
 * Then `npm run validate` → commit / open a PR. See README → "Update the layout".
 * Unsaved edits are also kept in localStorage, only so a crash or closed tab doesn't lose them.
 */
import { useEffect, useReducer, useRef, useState } from 'react';
import machineFile from '../data/machines.json';
import BaseMap from '../components/BaseMap.jsx';
import { LEVEL as level } from '../levels.js';
import { itemTransform } from '../layout.js';
import { usePanZoom } from '../usePanZoom.js';
import { historyReducer, initialHistory } from './history.js';
import { ALL, UNLABELED, filterItems, idNumber, isUnlabeled, nextUnlabeled } from './itemList.js';
import { MIXED, commonValue, duplicateItems, moveItems, nextId, setFields, toggleId } from './editing.js';
import { FORMAT_VERSION, SHAPE_VALUES, STATUS_VALUES, layoutKey, validateLayout } from '../layoutSchema.js';
import { machinesKey, validateMachines } from '../machineSchema.js';
import MachineTab from './MachineTab.jsx';
import { isPlaceholderName, machineFromItem, syncMachineName, usageCount } from './machineEdits.js';
import './editor.css';

// The build check searches dist/ for this exact string; it must only ever exist in editor code.
const LAYOUT_EDITOR_MARKER = 'LAYOUT_EDITOR_MARKER';

// Underlay images: every .jpg/.png/.webp in dev-assets/ shows up in the underlay dropdown.
// dev-assets/ is git-ignored and NOT in public/, so only the dev server can serve these files;
// they are never copied into dist/. You can also pick any image file from disk (e.g. a LiDAR top-down export).
const DEV_IMAGES = import.meta.glob('../../dev-assets/*.{jpg,jpeg,png,webp}', { query: '?url', import: 'default', eager: true });
const fileName = (path) => path.split('/').pop();
// Known placements (feet). The straightened official plan is 5 px per foot with the base map's origin.
const KNOWN_PLACEMENTS = { 'plan-2f-straightened.jpg': { x: 0, y: 0, width: 2774 / 5 } };

const NUDGE = 0.5; // feet per arrow-key press
const BIG_NUDGE = 5; // feet per Shift + arrow-key press
const EDITOR_MAX_ZOOM = 25; // × the whole-floor view; more than the site allows, for fine placement
const HANDLE_PX = 6; // rotate handle radius on screen, at every zoom
const ARM_PX = 22; // rotate handle distance from the item's edge on screen
const NAME_PX = 11; // item names on the map (when shown) stay this size on screen
const FOCUS_ZOOM = 4; // zoom in at least this far (× whole floor) when jumping to an item from the list

const round1 = (n) => Math.round(n * 10) / 10;
const today = () => new Date().toISOString().slice(0, 10);
const DRAFT_KEY = `layout-${level.id}-draft`; // unsaved edits, kept in localStorage for crash recovery only
const SAVE_PATH = '/__layout-editor/save'; // must match SAVE_PATH in scripts/layout-save-plugin.mjs
const URL_PARAMS = new URLSearchParams(window.location.search);
const timeOf = (date) => date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** Turn a pointer position (screen pixels) into map coordinates (feet) using the SVG's own transform. */
function toFeet(svg, event) {
  const point = svg.createSVGPoint();
  point.x = event.clientX;
  point.y = event.clientY;
  return point.matrixTransform(svg.getScreenCTM().inverse());
}

/**
 * Drafts saved by older versions of the editor use old fields: "zone" (now "area", Spec 03 step 6),
 * "type" (now "shape") and the old statuses (step 7). Bring them up to date so a recovered draft passes the checks.
 */
const OLD_STATUS = { sketch: 'guess', 'photo-verified': 'verified', 'scan-verified': 'verified' };
const withAreas = (items) =>
  items.map(({ zone, type, ...it }) => ({
    ...it,
    ...(zone !== undefined && it.area === undefined ? { area: zone } : {}),
    ...(type !== undefined && it.shape === undefined ? { shape: type === 'round-item' ? 'round' : 'rect' } : {}),
    status: OLD_STATUS[it.status] ?? it.status,
  }));

function readDraft() {
  try {
    const draft = JSON.parse(localStorage.getItem(DRAFT_KEY));
    if (Array.isArray(draft)) return { items: withAreas(draft), source: level.meta.source ?? 'sketch', machines: null }; // older drafts: just the items
    return Array.isArray(draft?.items) ? { ...draft, items: withAreas(draft.items), machines: draft.machines ?? null } : null;
  } catch {
    return null;
  }
}

/** The whole document as one string, for "is anything different?" checks. */
const docKey = (doc) => layoutKey(doc.items, doc.source) + machinesKey(doc.machines);

/** Start from the files, unless a draft with different edits survived a crash/closed tab: then start from that. */
function loadStart() {
  const file = { items: level.items, source: level.meta.source ?? 'sketch', machines: machineFile };
  const draft = readDraft();
  const edits = draft && { items: draft.items, source: draft.source, machines: draft.machines ?? machineFile };
  if (!edits || docKey(edits) === docKey(file)) return { file, edits: file, recovered: null };
  // stale: a file itself changed after the draft was made (git pull?), so saving would replace that change
  const stale =
    draft.base !== layoutKey(file.items, file.source) || (draft.machinesBase !== undefined && draft.machinesBase !== machinesKey(file.machines));
  return { file, edits, recovered: { at: draft.at ? new Date(draft.at) : null, stale } };
}

/** Where an underlay image sits on the map, in feet. Height follows the image's own aspect ratio. */
function defaultPlacement(name, view) {
  return KNOWN_PLACEMENTS[name] ?? { x: view.x, y: view.y, width: view.width };
}

/** The floor's named areas (layout file → "areas"), plus "none". */
function AreaOptions() {
  return (
    <>
      <option value="">none</option>
      {level.areas.map((a) => (
        <option key={a}>{a}</option>
      ))}
    </>
  );
}

function Field({ label, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

export default function LayoutEditor() {
  const view = level.base.view;

  const [start] = useState(loadStart);
  // The document being edited ({ items, source, machines }) plus its undo/redo history. See history.js.
  const [history, dispatch] = useReducer(historyReducer, start.edits, initialHistory);
  const { items, source, machines } = history.doc;
  const MACHINES = machines.machines;
  const MACHINE_IDS = MACHINES.map((m) => m.id);
  /** Change the document. `group` merges related changes into one undo step (see history.js). */
  const change = (update, group = null) => dispatch({ type: 'change', update, group, now: Date.now() });
  const changeItems = (update, group) =>
    change((doc) => {
      const next = update(doc.items);
      return next === doc.items ? doc : { ...doc, items: next };
    }, group);
  const [saved, setSaved] = useState(start.file); // what the two files hold, as far as we know
  // ?edit=1&tab=machines&machine=leg-press opens straight to a machine (handy as a bookmark)
  const [tab, setTab] = useState(() => (URL_PARAMS.get('tab') === 'machines' ? 'machines' : 'layout')); // 'layout' | 'machines'
  const [machineId, setMachineId] = useState(() => URL_PARAMS.get('machine')); // the machine open on the Machine info tab
  const [recovered, setRecovered] = useState(start.recovered);
  const [saveState, setSaveState] = useState({ kind: 'idle' }); // idle | saving | saved (at) | error (message)
  const [selection, setSelection] = useState([]); // selected item ids; Shift+click adds/removes, the last one is "current"
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState(ALL);
  const [showNames, setShowNames] = useState(false);
  const listRef = useRef(null);

  const devImageNames = Object.keys(DEV_IMAGES).map(fileName);
  const [underlay, setUnderlay] = useState(() => {
    const name = devImageNames.find((n) => n.includes(level.id)) ?? devImageNames[0];
    return name ? { name, url: DEV_IMAGES[`../../dev-assets/${name}`], ...defaultPlacement(name, view) } : null;
  });
  const [aspect, setAspect] = useState(null); // image height / width, read when the image loads
  const [showUnderlay, setShowUnderlay] = useState(true);
  const [underlayOpacity, setUnderlayOpacity] = useState(0.5);

  // Pan & zoom only change the svg's viewBox, and toFeet() reads the svg's live transform,
  // so dragging stays exact at every zoom.
  const pz = usePanZoom(view, { maxZoom: EDITOR_MAX_ZOOM });
  const svgRef = pz.svgRef;
  const drag = useRef(null); // while dragging: { mode: 'move', from, starts, … } or { mode: 'rotate', id }

  const selectedItems = items.filter((it) => selection.includes(it.id)); // (an undo may have removed some)
  const selected = selectedItems.length === 1 ? selectedItems[0] : null; // the right panel edits one item at a time
  const currentId = selection.at(-1) ?? null;
  const select = (id) => setSelection(id ? [id] : []);
  const listed = filterItems(items, { query, status: statusFilter });
  const unlabeledCount = items.filter(isUnlabeled).length;
  const savedKey = layoutKey(saved.items, saved.source);
  const savedMachinesKey = machinesKey(saved.machines);
  const layoutDirty = layoutKey(items, source) !== savedKey;
  const machinesDirty = machinesKey(machines) !== savedMachinesKey;
  const dirty = layoutDirty || machinesDirty;
  const check = validateLayout({ meta: level.meta, areas: level.areas, items }, { machineIds: MACHINE_IDS, base: level.base });
  const machineCheck = validateMachines(machines, { allowUnfinished: true }); // unfinished machines: warnings, not errors
  const allErrors = [...machineCheck.errors.map((e) => `machines.json: ${e}`), ...check.errors];

  // Crash recovery: keep unsaved edits in localStorage; once they are saved (or discarded) the draft goes away.
  useEffect(() => {
    try {
      if (dirty) {
        const draft = { items, source, machines, at: Date.now(), base: savedKey, machinesBase: savedMachinesKey };
        localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      } else localStorage.removeItem(DRAFT_KEY);
    } catch {
      // storage full or blocked: the editor still works, just without crash recovery
    }
  }, [items, source, machines, savedKey, savedMachinesKey, dirty]);

  // After an undo / redo, show the tab where the undone change happened, so it's never invisible.
  const lastStep = history.lastStep;
  useEffect(() => {
    if (!lastStep) return;
    const onMachines = lastStep.keys.includes('machines');
    const onLayout = lastStep.keys.includes('items') || lastStep.keys.includes('source');
    if (onMachines && !onLayout) setTab('machines');
    if (onLayout && !onMachines) setTab('layout');
  }, [lastStep]);
  const tabRef = useRef(tab);
  tabRef.current = tab;

  // Unsaved changes: a dot in the tab title, and the browser asks before closing/reloading the tab.
  useEffect(() => {
    document.title = `${dirty ? '● ' : ''}Layout editor`;
    if (!dirty) return;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // Read the underlay image's real size so its height in feet keeps the right proportions.
  const underlayUrl = underlay?.url;
  useEffect(() => {
    if (!underlayUrl) return;
    const img = new Image();
    img.onload = () => setAspect(img.naturalHeight / img.naturalWidth);
    img.src = underlayUrl;
  }, [underlayUrl]);

  function chooseDevImage(name) {
    if (!name) return setUnderlay(null);
    setUnderlay({ name, url: DEV_IMAGES[`../../dev-assets/${name}`], ...defaultPlacement(name, view) });
  }

  function chooseImageFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    // A blob: URL only lives in this tab; nothing is uploaded or saved anywhere.
    setUnderlay({ name: file.name, url: URL.createObjectURL(file), ...defaultPlacement(file.name, view) });
  }

  /** Change some fields of one item. Values that are already the same add no undo step. */
  const updateItem = (id, changes, group) =>
    changeItems((prev) => {
      const old = prev.find((it) => it.id === id);
      if (!old || Object.entries(changes).every(([k, v]) => old[k] === v)) return prev;
      return prev.map((it) => (it === old ? { ...it, ...changes } : it));
    }, group);
  const edit = (field, value) => updateItem(selected.id, { [field]: value }, `field-${selected.id}-${field}`);
  const editNumber = (field) => (e) => edit(field, e.target.value === '' ? 0 : Number(e.target.value));

  // ---------- map items and their machines: unique by default ----------
  // Finishing an item's name (leave the box, or Enter) gives an unlinked item its own new machine type with that
  // name, or renames the item's own machine to match. Items share a machine only on purpose: Duplicate (Ctrl+D)
  // or picking one from the dropdown (rows of treadmills, cable stacks, rowers…).
  const savedMachineIds = saved.machines.machines.map((m) => m.id);
  const nameAtFocus = useRef(null); // { id, name } when the name box got focus
  function commitName() {
    const before = nameAtFocus.current;
    nameAtFocus.current = null;
    const item = before && items.find((it) => it.id === before.id);
    if (!item || item.name === before.name) return;
    const result = item.machineId ? syncMachineName(history.doc, item.id, before.name, savedMachineIds) : machineFromItem(history.doc, item.id);
    if (result.doc !== history.doc) change(() => result.doc);
    if (result.machineId) setMachineId(result.machineId);
  }
  /** Give the selected item its own machine (a copy of the shared one's info, if it was sharing). */
  function makeOwnMachine() {
    const { doc, machineId: id } = machineFromItem(history.doc, selected.id);
    if (!id) return;
    change(() => doc);
    setMachineId(id);
  }
  function openMachine(id) {
    setMachineId(id);
    setTab('machines');
  }

  // ---------- drag to move, drag the handle to rotate ----------
  // Shift+click adds/removes an item. Dragging any selected item moves the whole selection together.
  function startMove(e, item) {
    e.stopPropagation(); // don't let the map background deselect it
    let ids;
    if (e.shiftKey) {
      ids = toggleId(selection, item.id);
      setSelection(ids);
      if (!ids.includes(item.id)) return; // it was just taken out: nothing to drag
    } else {
      ids = selection.includes(item.id) ? selection : [item.id];
      if (ids !== selection) setSelection(ids);
    }
    drag.current = {
      mode: 'move',
      from: toFeet(svgRef.current, e), // where the pointer went down, in feet
      starts: items.filter((it) => ids.includes(it.id)).map(({ id, x, y }) => ({ id, x, y })),
      group: `drag-${e.timeStamp}`, // a whole drag = one undo step
      // a plain click (no drag) on one item of a group selects just that item, on pointer up
      clickSelects: !e.shiftKey && ids.length > 1 ? item.id : null,
      moved: false,
    };
    svgRef.current.setPointerCapture(e.pointerId); // keep getting moves even if the pointer leaves the item
  }

  function startRotate(e, item) {
    e.stopPropagation();
    drag.current = { mode: 'rotate', id: item.id, group: `drag-${e.timeStamp}` }; // a whole drag = one undo step
    svgRef.current.setPointerCapture(e.pointerId);
  }

  // A press on an item (or the rotate handle) drags it; a press on empty map pans (the pan/zoom hook).
  // Items stop their pointerdown from reaching the svg, so the hook only ever sees background presses.
  function onPointerMove(e) {
    const d = drag.current;
    if (!d) return pz.handlers.onPointerMove(e);
    const p = toFeet(svgRef.current, e);
    if (d.mode === 'move') {
      d.moved ||= Math.abs(p.x - d.from.x) >= 0.05 || Math.abs(p.y - d.from.y) >= 0.05;
      changeItems((prev) => moveItems(prev, d.starts, p.x - d.from.x, p.y - d.from.y), d.group);
    } else {
      const item = items.find((it) => it.id === d.id);
      // Angle from the item's center to the pointer. +90 because the handle sits straight "up" (-y) at 0°.
      let degrees = (Math.atan2(p.y - item.y, p.x - item.x) * 180) / Math.PI + 90;
      if (e.shiftKey) degrees = Math.round(degrees / 15) * 15;
      updateItem(d.id, { rotation: (Math.round(degrees) + 360) % 360 }, d.group);
    }
  }

  function onPointerUp(e) {
    const d = drag.current;
    if (d) {
      if (d.mode === 'move' && !d.moved && d.clickSelects) select(d.clickSelects);
      drag.current = null;
      return;
    }
    pz.handlers.onPointerUp(e);
    if (!pz.wasDrag() && !e.shiftKey) select(null); // a click (not a pan) on empty map deselects
  }

  // ---------- select an item and glide the map to it (list rows, "Next unlabeled") ----------
  function focusItem(item) {
    select(item.id);
    const fitScale = pz.scale / pz.zoomFactor;
    pz.animateTo({ cx: item.x, cy: item.y, scale: Math.max(pz.scale, fitScale * FOCUS_ZOOM) });
  }

  function goNextUnlabeled() {
    const next = nextUnlabeled(items, currentId);
    if (next) focusItem(next);
  }

  // Keep the selected row visible in the list, also when it was picked on the map.
  useEffect(() => {
    listRef.current?.querySelector(`[data-id="${currentId}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [currentId]);

  // ---------- + / - zoom, 0 fits the whole floor, N = next unlabeled (when not typing in a field) ----------
  const shortcuts = useRef(null);
  shortcuts.current = { '+': pz.zoomIn, '=': pz.zoomIn, '-': pz.zoomOut, 0: pz.reset, n: goNextUnlabeled };
  useEffect(() => {
    function onKey(e) {
      if (tabRef.current !== 'layout' || e.ctrlKey || e.metaKey || e.altKey || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      const run = shortcuts.current[e.key.toLowerCase()];
      if (!run) return;
      e.preventDefault();
      run();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ---------- arrow keys nudge the selected item(s) ----------
  useEffect(() => {
    function onKey(e) {
      if (tabRef.current !== 'layout' || selection.length === 0 || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      const step = e.shiftKey ? BIG_NUDGE : NUDGE;
      const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      const move = moves[e.key];
      if (!move) return;
      e.preventDefault(); // stop the page from scrolling
      // quick repeated nudges of the same selection are one undo step
      changeItems(
        (prev) => prev.map((it) => (selection.includes(it.id) ? { ...it, x: round1(it.x + move[0]), y: round1(it.y + move[1]) } : it)),
        `nudge-${selection.join()}`,
      );
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selection]);

  // ---------- Ctrl+Z undo, Ctrl+Shift+Z (or Ctrl+Y) redo, Ctrl+D duplicate. Also inside text fields, so one history covers everything. ----------
  const duplicateRef = useRef(null);
  useEffect(() => {
    function onKey(e) {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === 'd') {
        e.preventDefault(); // (the browser's own Ctrl+D is "bookmark this page")
        return tabRef.current === 'layout' && duplicateRef.current();
      }
      const type = key === 'z' ? (e.shiftKey ? 'redo' : 'undo') : key === 'y' ? 'redo' : null;
      if (!type) return;
      e.preventDefault();
      dispatch({ type });
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ---------- toolbar actions ----------
  function addItem() {
    const item = {
      id: nextId(items, 'i'),
      name: 'New item',
      shape: 'rect',
      area: selected?.area ?? '',
      x: round1(view.x + view.width / 2),
      y: round1(view.y + view.height / 2),
      rotation: 0,
      width: 4,
      depth: 5,
      status: 'guess',
      notes: '',
    };
    changeItems((prev) => [...prev, item]);
    select(item.id);
  }

  /** Copy the selected item(s) a little to the right and down; the copies become the selection, ready to drag. */
  function duplicateSelected() {
    if (selectedItems.length === 0) return;
    const { items: next, newIds } = duplicateItems(items, selection);
    changeItems(() => next);
    setSelection(newIds);
  }
  duplicateRef.current = duplicateSelected;

  // ---------- bulk edit: set machine / area / status on every selected item ----------
  const MIXED_OPTION = '__mixed__'; // a select's value while the selected items disagree
  const bulkValue = (field) => commonValue(selectedItems, field);
  /** One change to many items is one undo step (quick repeated changes of one field merge, like any field). */
  const bulkSet = (field, value) =>
    changeItems((prev) => setFields(prev, selection, { [field]: value }), `bulk-${field}-${selection.join()}`);

  function deleteSelected() {
    if (selectedItems.length === 0) return; // no "are you sure?": Ctrl+Z brings them back
    changeItems((prev) => prev.filter((it) => !selection.includes(it.id)));
    select(null);
  }

  function discardChanges() {
    if (!window.confirm(`Throw away all unsaved edits (layout and machine info) and go back to the saved files?`)) return;
    change(() => saved); // undoable too
    setRecovered(null);
    select(null);
  }

  /** The whole layout file: a meta block with today's date, plus the items. */
  const buildLayout = () => ({
    areas: level.areas,
    meta: { ...level.meta, version: FORMAT_VERSION, updated: today(), source, units: 'ft', floor: level.label },
    items,
  });

  /**
   * Write whichever files changed (src/data/layout-<level>.json and/or src/data/machines.json) through the
   * dev server, which checks both together again before writing either.
   */
  async function save() {
    if (saveState.kind === 'saving' || !dirty) return;
    if (allErrors.length > 0) {
      setSaveState({ kind: 'error', message: `${allErrors.length} error(s) to fix first` });
      window.alert(`Not saved. Fix these first:\n\n${allErrors.join('\n')}`);
      return;
    }
    const layout = layoutDirty ? buildLayout() : null;
    const sentMachines = machinesDirty ? machines : null;
    setSaveState({ kind: 'saving' });
    try {
      const res = await fetch(SAVE_PATH, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          level: level.id,
          ...(layout ? { layout, base: savedKey } : {}),
          ...(sentMachines ? { machines: sentMachines, machinesBase: savedMachinesKey } : {}),
        }),
      });
      const reply = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(reply.errors?.join('\n') ?? `${res.status} ${res.statusText}`);
      // Record exactly what was sent, so edits made while the request was in flight still count as unsaved.
      setSaved((prev) => ({
        items: layout ? layout.items : prev.items,
        source: layout ? layout.meta.source : prev.source,
        machines: sentMachines ?? prev.machines,
      }));
      setRecovered(null);
      setSaveState({ kind: 'saved', at: new Date() });
    } catch (err) {
      setSaveState({ kind: 'error', message: 'not saved' });
      window.alert(`Not saved.\n\n${err.message}`);
    }
  }

  // Ctrl+S / Cmd+S saves, even while typing in a field (and never opens the browser's "Save page" dialog).
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    function onKey(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveRef.current();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /** Download the current layout as layout-2f.json (a backup copy; Save is the normal way). */
  function exportJson() {
    const json = JSON.stringify(buildLayout(), null, 2) + '\n';
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `layout-${level.id}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const counts = STATUS_VALUES.map((s) => `${items.filter((it) => it.status === s).length} ${s}`).join(' · ');

  return (
    <div className="editor" data-marker={LAYOUT_EDITOR_MARKER}>
      <header className="editor-bar">
        <strong>Editor (dev only)</strong>
        <span className="ed-tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'layout'} onClick={() => setTab('layout')}>
            Layout{layoutDirty ? ' ●' : ''}
          </button>
          <button role="tab" aria-selected={tab === 'machines'} onClick={() => setTab('machines')}>
            Machine info{machinesDirty ? ' ●' : ''}
          </button>
        </span>
        <button onClick={() => dispatch({ type: 'undo' })} disabled={history.past.length === 0} title="Undo (Ctrl+Z)">
          Undo
        </button>
        <button onClick={() => dispatch({ type: 'redo' })} disabled={history.future.length === 0} title="Redo (Ctrl+Shift+Z)">
          Redo
        </button>
        {tab === 'layout' && (
          <>
            <button onClick={addItem}>Add item</button>
            <button onClick={duplicateSelected} disabled={selectedItems.length === 0} title="Ctrl+D">
              Duplicate
            </button>
            <button onClick={deleteSelected} disabled={selectedItems.length === 0}>
              Delete{selectedItems.length > 1 ? ` ${selectedItems.length} items` : ' item'}
            </button>
          </>
        )}
        <button onClick={discardChanges} disabled={!dirty}>
          Discard changes
        </button>
        <button className="primary" onClick={save} disabled={!dirty || saveState.kind === 'saving'} title="Ctrl+S">
          {saveState.kind === 'saving' ? 'Saving…' : 'Save'}
        </button>
        <span className={`save-status ${dirty ? 'is-dirty' : ''}`} role="status">
          {dirty ? '● Unsaved changes' : saveState.kind === 'saved' ? `✓ Saved ${timeOf(saveState.at)}` : '✓ Same as the file'}
          {saveState.kind === 'error' && <span className="bad"> · {saveState.message}</span>}
        </span>
        <button onClick={exportJson}>Export JSON</button>
        <span className="hint">
          {counts} ·{' '}
          <span className={check.errors.length ? 'bad' : ''} title={[...check.errors, ...check.warnings].join('\n')}>
            layout: {check.errors.length} errors, {check.warnings.length} warnings
          </span>{' '}
          ·{' '}
          <span className={machineCheck.errors.length ? 'bad' : ''} title={[...machineCheck.errors, ...machineCheck.warnings].join('\n')}>
            machines: {machineCheck.errors.length} errors, {machineCheck.warnings.length} warnings
          </span>
        </span>
      </header>

      {recovered && (
        <div className="recover-bar" role="alert">
          Recovered unsaved edits from your last session{recovered.at ? ` (${recovered.at.toLocaleString()})` : ''}. Save to keep
          them, or <button onClick={discardChanges}>discard them</button>.
          {recovered.stale && <strong> A data file has changed since then (git pull?): saving will replace that version.</strong>}
        </div>
      )}

      {tab === 'layout' && (
      <div className="editor-bar underlay-bar">
        <label>
          <input type="checkbox" checked={showUnderlay} onChange={(e) => setShowUnderlay(e.target.checked)} /> Underlay
        </label>
        <select value={devImageNames.includes(underlay?.name) ? underlay.name : ''} onChange={(e) => chooseDevImage(e.target.value)} aria-label="Underlay image">
          <option value="">{underlay && !devImageNames.includes(underlay.name) ? underlay.name : 'none'}</option>
          {devImageNames.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
        <label className="file-pick">
          Pick image file… <input type="file" accept="image/*" onChange={chooseImageFile} />
        </label>
        <input
          type="range"
          min="0.1"
          max="0.9"
          step="0.1"
          value={underlayOpacity}
          disabled={!showUnderlay}
          onChange={(e) => setUnderlayOpacity(Number(e.target.value))}
          aria-label="Underlay opacity"
        />
        {underlay &&
          ['x', 'y', 'width'].map((f) => (
            <label key={f}>
              {f} ft{' '}
              <input
                className="small-num"
                type="number"
                step="0.5"
                value={round1(underlay[f])}
                onChange={(e) => setUnderlay({ ...underlay, [f]: Number(e.target.value) })}
              />
            </label>
          ))}
        <span className="hint">
          Ctrl+S saves · naming an item creates its machine · Ctrl+Z undo, Ctrl+Shift+Z redo · Ctrl+D duplicate (shares the machine) · Shift+click multi-select · drag an item to move · drag empty space to pan · wheel or + / − zooms, 0 fits · drag the dot to rotate (Shift =
          15° steps) · arrow keys nudge 0.5 ft (Shift = 5 ft) · N = next unlabeled
        </span>
      </div>
      )}

      <div className="editor-main">
        {tab === 'machines' && (
          <MachineTab
            doc={history.doc}
            savedIds={saved.machines.machines.map((m) => m.id)}
            check={machineCheck}
            selectedId={machineId}
            onSelect={setMachineId}
            onChange={change}
            onJumpToItem={(item) => {
              setTab('layout');
              focusItem(item);
            }}
          />
        )}
        <aside className="editor-list" aria-label="Items">
          <input type="search" placeholder="Search name or id…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search items" />
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status">
            <option value={ALL}>All statuses</option>
            <option value={UNLABELED}>Unlabeled only</option>
            {STATUS_VALUES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <button
            className="next-unlabeled"
            onClick={goNextUnlabeled}
            disabled={unlabeledCount === 0}
            title="Select and center the next unlabeled machine (N)"
          >
            Next unlabeled ({unlabeledCount} left)
          </button>
          <label className="show-names">
            <input type="checkbox" checked={showNames} onChange={(e) => setShowNames(e.target.checked)} /> Show names on map
          </label>
          <p className="list-count">
            {listed.length === items.length ? `${items.length} items` : `${listed.length} of ${items.length} items`}
          </p>
          <ul ref={listRef}>
            {listed.map((it) => (
              <li key={it.id}>
                <button
                  data-id={it.id}
                  className={selection.includes(it.id) ? 'is-selected' : ''}
                  onClick={(e) => (e.shiftKey ? setSelection(toggleId(selection, it.id)) : focusItem(it))}
                >
                  <span className={`dot status-${it.status}`} title={it.status} />
                  <span className="num">{idNumber(it)}</span>
                  <span className="name">{it.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </aside>

        <div className="editor-map-wrap">
          <svg
            ref={svgRef}
            className="editor-map"
            viewBox={pz.viewBox}
            onPointerDown={pz.handlers.onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          >
            <BaseMap base={level.base} />
            {showUnderlay && underlay && aspect && (
              <image
                href={underlay.url}
                x={underlay.x}
                y={underlay.y}
                width={underlay.width}
                height={underlay.width * aspect}
                opacity={underlayOpacity}
                pointerEvents="none"
              />
            )}

            {items.map((item) => (
              <g
                key={item.id}
                data-id={item.id}
                className={`ed-item status-${item.status} ${selection.includes(item.id) ? 'is-selected' : ''}`}
                transform={itemTransform(item)}
                onPointerDown={(e) => startMove(e, item)}
              >
                {item.shape === 'round' ? (
                  <ellipse rx={item.width / 2} ry={item.depth / 2} />
                ) : (
                  <rect x={-item.width / 2} y={-item.depth / 2} width={item.width} height={item.depth} />
                )}
                <text className="ed-num" textAnchor="middle" dy="0.35em">
                  {Number(item.id.replace(/\D/g, '')) || item.id}
                </text>
              </g>
            ))}

            {showNames &&
              items.map((item) => (
                <text
                  key={item.id}
                  className="ed-name"
                  x={item.x}
                  y={item.y + Math.max(item.width, item.depth) / 2 + 2 / pz.scale}
                  fontSize={NAME_PX / pz.scale}
                  textAnchor="middle"
                  dominantBaseline="hanging"
                >
                  {item.name}
                </text>
              ))}

            {selected && (
              <g transform={itemTransform(selected)}>
                {/* sized in screen pixels (÷ scale), so the handle stays easy to grab at every zoom */}
                <line className="rotate-arm" x1="0" y1={-selected.depth / 2} x2="0" y2={-selected.depth / 2 - ARM_PX / pz.scale} />
                <circle
                  className="rotate-handle"
                  cy={-selected.depth / 2 - ARM_PX / pz.scale}
                  r={HANDLE_PX / pz.scale}
                  onPointerDown={(e) => startRotate(e, selected)}
                />
              </g>
            )}
          </svg>
          <div className="ed-zoom" aria-label="Zoom">
            <button onClick={pz.zoomOut} aria-label="Zoom out" title="Zoom out (−)">
              −
            </button>
            <span>{Math.round(pz.zoomFactor * 100)}%</span>
            <button onClick={pz.zoomIn} aria-label="Zoom in" title="Zoom in (+)">
              +
            </button>
            <button onClick={pz.reset} title="Fit the whole floor (0)">
              Fit
            </button>
          </div>
        </div>

        <aside className="editor-panel">
          {selectedItems.length > 1 ? (
            <>
              <h2>{selectedItems.length} items selected</h2>
              <p className="hint-dark">Drag any of them to move them together. Arrow keys nudge all of them. Shift+click adds or removes one.</p>
              <p className="hint-dark">
                Changing a field below sets it on all {selectedItems.length}. <em>(mixed)</em> means they differ now; it stays that way
                unless you change it.
              </p>
              <Field label="Machine info (muscles, how-to)">
                <select
                  value={bulkValue('machineId') === MIXED ? MIXED_OPTION : (bulkValue('machineId') ?? '')}
                  onChange={(e) => bulkSet('machineId', e.target.value || undefined)}
                >
                  {bulkValue('machineId') === MIXED && (
                    <option value={MIXED_OPTION} disabled>
                      (mixed)
                    </option>
                  )}
                  <option value="">none</option>
                  {MACHINES.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Area">
                <select
                  value={bulkValue('area') === MIXED ? MIXED_OPTION : (bulkValue('area') ?? '')}
                  onChange={(e) => bulkSet('area', e.target.value)}
                >
                  {bulkValue('area') === MIXED && (
                    <option value={MIXED_OPTION} disabled>
                      (mixed)
                    </option>
                  )}
                  <AreaOptions />
                </select>
              </Field>
              <Field label="Status">
                <select
                  value={bulkValue('status') === MIXED ? MIXED_OPTION : bulkValue('status')}
                  onChange={(e) => bulkSet('status', e.target.value)}
                >
                  {bulkValue('status') === MIXED && (
                    <option value={MIXED_OPTION} disabled>
                      (mixed)
                    </option>
                  )}
                  {STATUS_VALUES.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </Field>
              <div className="multi-actions">
                <button onClick={duplicateSelected}>Duplicate (Ctrl+D)</button>
                <button onClick={deleteSelected}>Delete {selectedItems.length} items</button>
              </div>
              <ul className="multi-list">
                {selectedItems.map((it) => (
                  <li key={it.id}>
                    {idNumber(it)} · {it.name}
                  </li>
                ))}
              </ul>
            </>
          ) : !selected ? (
            <p>Click an item to edit it. Shift+click to select more than one. Numbers match questions-2f.md.</p>
          ) : (
            <>
              <h2>{selected.id}</h2>
              <Field label="Name (required)">
                <input
                  value={selected.name}
                  required
                  onChange={(e) => edit('name', e.target.value)}
                  onFocus={() => (nameAtFocus.current = { id: selected.id, name: selected.name })}
                  onBlur={commitName}
                  onKeyDown={(e) => e.key === 'Enter' && e.target.blur()}
                />
                {!selected.name.trim() && <small className="bad">A name is required.</small>}
              </Field>
              <Field label="Shape">
                <select value={selected.shape} onChange={(e) => edit('shape', e.target.value)}>
                  {SHAPE_VALUES.map((s) => (
                    <option key={s} value={s}>
                      {s === 'rect' ? 'rectangle' : 'round'}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Area">
                <select value={selected.area ?? ''} onChange={(e) => edit('area', e.target.value)}>
                  <AreaOptions />
                </select>
              </Field>
              <Field label="Status">
                <select value={selected.status} onChange={(e) => edit('status', e.target.value)}>
                  {STATUS_VALUES.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </Field>
              <Field label="Machine info (muscles, how-to)">
                <select value={selected.machineId ?? ''} onChange={(e) => edit('machineId', e.target.value || undefined)}>
                  <option value="">none</option>
                  {MACHINES.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="item-machine">
                {selected.machineId ? (
                  <>
                    <small className="hint-dark">
                      {usageCount(history.doc, selected.machineId) === 1
                        ? 'Its own machine (only this item).'
                        : `Shared by ${usageCount(history.doc, selected.machineId)} items (e.g. a row of the same machine).`}
                    </small>
                    <button onClick={() => openMachine(selected.machineId)}>Open in Machine info →</button>
                    {usageCount(history.doc, selected.machineId) > 1 && !isPlaceholderName(selected.name) && (
                      <button onClick={makeOwnMachine} title="Unshare: a new machine named after this item, starting as a copy">
                        Make this its own machine
                      </button>
                    )}
                  </>
                ) : isPlaceholderName(selected.name) ? (
                  <small className="hint-dark">Name it to create its machine.</small>
                ) : (
                  <button onClick={makeOwnMachine}>Create machine “{selected.name.trim()}”</button>
                )}
              </div>
              <div className="field-row">
                {['x', 'y', 'rotation', 'width', 'depth'].map((f) => (
                  <Field key={f} label={f === 'rotation' ? 'rot °' : `${f} ft`}>
                    <input type="number" step="0.5" value={selected[f]} onChange={editNumber(f)} />
                  </Field>
                ))}
              </div>
              <Field label="Notes">
                <textarea rows="5" value={selected.notes} onChange={(e) => edit('notes', e.target.value)} />
              </Field>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
