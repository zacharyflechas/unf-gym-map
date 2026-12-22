/**
 * DEV-ONLY: the layout editor's "Machine info" tab. Edits src/data/machines.json: what each machine type is
 * (name, category, kind, model, muscles, steps, tips, focus notes).
 *
 * It never changes data itself: every edit goes through `onChange(update, group)`, which runs `update` on the
 * editor's whole document ({ items, source, machines }) inside the one undo history, and Save writes both files.
 * The pure edit functions live in machineEdits.js (tested in scripts/machineEdits.test.mjs).
 * The preview on the right is the site's real panel content (MachineCard), so it shows exactly what visitors see.
 */
import { useEffect, useState } from 'react';
import { addMachine, moveInList, newMachine, removeFromList, removeMachine, renameMachine, replaceInList, setMuscleLevel, updateMachine } from './machineEdits.js';
import { MACHINE_ID_PATTERN } from '../machineSchema.js';
import { idNumber } from './itemList.js';
import { MachineCard } from '../components/MachineDetail.jsx';
import { photoUrl } from '../photos.js';
import { uploadPhoto } from './photoUpload.js';

const PREVIEW_KEY = 'editor-machine-preview'; // remembers Preview on/off in this browser (a convenience only)
const readPreview = () => {
  try {
    return localStorage.getItem(PREVIEW_KEY) !== 'off';
  } catch {
    return true;
  }
};

const FILTERS = { all: 'All machines', unused: 'Not on the map yet', problems: 'With problems', nophoto: 'No photo yet (shot list)' };

function Field({ label, children, wide = false }) {
  return (
    <label className={`field ${wide ? 'field-wide' : ''}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}

/** Steps / tips / focus notes: one text box per row, with ↑ ↓ ✕, and "+ add". */
function ListEditor({ label, rows, placeholder, onRows, group }) {
  return (
    <fieldset className="mt-list">
      <legend>{label}</legend>
      {rows.length === 0 && <p className="hint-dark">None yet.</p>}
      <ol>
        {rows.map((text, i) => (
          <li key={i}>
            <textarea rows="2" value={text} placeholder={placeholder} onChange={(e) => onRows(replaceInList(rows, i, e.target.value), `${group}-${i}`)} />
            <span className="mt-row-buttons">
              <button onClick={() => onRows(moveInList(rows, i, -1))} disabled={i === 0} aria-label={`Move ${label} ${i + 1} up`}>
                ↑
              </button>
              <button onClick={() => onRows(moveInList(rows, i, 1))} disabled={i === rows.length - 1} aria-label={`Move ${label} ${i + 1} down`}>
                ↓
              </button>
              <button onClick={() => onRows(removeFromList(rows, i))} aria-label={`Remove ${label} ${i + 1}`}>
                ✕
              </button>
            </span>
          </li>
        ))}
      </ol>
      <button className="mt-add" onClick={() => onRows([...rows, ''])}>
        + add
      </button>
    </fieldset>
  );
}

/**
 * Photos: thumbnail, alt text (required: what the photo shows), ↑ ↓ ✕, and "+ Add photos".
 * Adding one makes the two WebP sizes in the browser and saves the files right away (public/machines/);
 * the list itself saves with Save, like everything else.
 */
function PhotoEditor({ machine, group, onPhotos, onAdd }) {
  const photos = machine.photos ?? [];
  const [busy, setBusy] = useState(null);
  async function add(e) {
    const files = [...e.target.files];
    e.target.value = '';
    const added = [];
    try {
      for (const [i, f] of files.entries()) {
        setBusy(`Processing ${i + 1} of ${files.length}…`);
        added.push(await uploadPhoto(machine.id, f));
      }
    } catch (err) {
      window.alert(`Photo not added.\n\n${err.message}`);
    } finally {
      setBusy(null);
      if (added.length) onAdd(added);
    }
  }
  return (
    <fieldset className="mt-list mt-photos">
      <legend>Photos</legend>
      {photos.length === 0 && <p className="hint-dark">None yet.</p>}
      <ol>
        {photos.map((photo, i) => (
          <li key={photo.file}>
            <img src={photoUrl(photo.file, 'small')} alt="" />
            <textarea
              rows="2"
              value={photo.alt}
              placeholder="What it shows, e.g. Leg press from the front"
              onChange={(e) => onPhotos(replaceInList(photos, i, { ...photo, alt: e.target.value }), `${group}-${i}`)}
            />
            <span className="mt-row-buttons">
              <button onClick={() => onPhotos(moveInList(photos, i, -1))} disabled={i === 0} aria-label={`Move photo ${i + 1} up`}>
                ↑
              </button>
              <button onClick={() => onPhotos(moveInList(photos, i, 1))} disabled={i === photos.length - 1} aria-label={`Move photo ${i + 1} down`}>
                ↓
              </button>
              <button onClick={() => onPhotos(removeFromList(photos, i))} aria-label={`Remove photo ${i + 1}`}>
                ✕
              </button>
            </span>
          </li>
        ))}
      </ol>
      <label className={`mt-add ${busy ? 'is-busy' : ''}`}>
        {busy ?? '+ Add photos'}
        <input type="file" accept="image/*" multiple onChange={add} disabled={!!busy} hidden />
      </label>
    </fieldset>
  );
}

/** Primary or secondary muscles: chips with ✕, and a dropdown grouped by body region to add one. */
function MusclePicker({ label, level, machine, data, onMuscles }) {
  const chosen = machine.muscles[level];
  const taken = [...machine.muscles.primary, ...machine.muscles.secondary];
  const plainOf = (name) => data.muscles.find((m) => m.name === name)?.plain;
  return (
    <div className="mt-muscles">
      <span className="mt-label">{label}</span>
      <ul className="mt-chips">
        {chosen.map((name) => (
          <li key={name} className={`mt-chip mt-chip-${level}`}>
            {name}
            {plainOf(name) && <small> ({plainOf(name)})</small>}
            <button onClick={() => onMuscles(setMuscleLevel(machine.muscles, name, 'none'))} aria-label={`Remove ${name}`}>
              ✕
            </button>
          </li>
        ))}
        <li>
          <select value="" onChange={(e) => e.target.value && onMuscles(setMuscleLevel(machine.muscles, e.target.value, level))} aria-label={`Add a ${level} muscle`}>
            <option value="">+ add…</option>
            {data.regions.map((r) => (
              <optgroup key={r.id} label={r.name}>
                {data.muscles
                  .filter((m) => m.region === r.id && !taken.includes(m.name))
                  .map((m) => (
                    <option key={m.name} value={m.name}>
                      {m.name}
                      {m.plain ? ` (${m.plain})` : ''}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </li>
      </ul>
    </div>
  );
}

/** A not-yet-saved machine's id: edited in a box, applied when you leave the box (so links move once). */
function IdField({ machine, takenIds, onRename }) {
  const [draft, setDraft] = useState(machine.id);
  useEffect(() => setDraft(machine.id), [machine.id]);
  const problem = !MACHINE_ID_PATTERN.test(draft) ? 'lowercase-with-dashes, e.g. leg-press-45' : draft !== machine.id && takenIds.includes(draft) ? 'already used' : null;
  const apply = () => (problem ? setDraft(machine.id) : onRename(draft));
  return (
    <Field label="id (locked after the first save)">
      <input value={draft} onChange={(e) => setDraft(e.target.value.trim())} onBlur={apply} onKeyDown={(e) => e.key === 'Enter' && apply()} />
      {problem && <small className="bad">{problem}</small>}
    </Field>
  );
}

export default function MachineTab({ doc, savedIds, check, selectedId, onSelect, onChange, onJumpToItem }) {
  const data = doc.machines;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [showPreview, setShowPreview] = useState(readPreview);
  function togglePreview() {
    setShowPreview(!showPreview);
    try {
      localStorage.setItem(PREVIEW_KEY, showPreview ? 'off' : 'on');
    } catch {
      // storage blocked: the toggle still works for this visit
    }
  }

  const usage = (id) => doc.items.filter((it) => it.machineId === id);
  const FILTER_TESTS = {
    all: () => true,
    unused: (m) => usage(m.id).length === 0,
    problems: (m) => problemsOf(m.id).length > 0,
    nophoto: (m) => !m.photos?.length,
  };
  // errors and warnings (e.g. "unfinished") for one machine: its to-do list
  const problemsOf = (id) =>
    [...check.errors, ...check.warnings].filter((e) => e.startsWith(`Machine ${id}:`)).map((e) => e.slice(`Machine ${id}: `.length));
  const q = query.trim().toLowerCase();
  const listed = data.machines
    .filter((m) => !q || [m.name, m.id, m.short].some((v) => v.toLowerCase().includes(q)))
    .filter((m) => FILTER_TESTS[filter](m));
  const machine = data.machines.find((m) => m.id === selectedId) ?? null;
  const category = machine && data.categories.find((c) => c.id === machine.category);

  /** Change fields of the machine being edited; `group` merges typing into one undo step. */
  const set = (changes, group = null) => onChange((d) => ({ ...d, machines: updateMachine(d.machines, machine.id, changes) }), group);
  const setText = (field) => (e) => set({ [field]: e.target.value }, `m-${machine.id}-${field}`);

  function add() {
    const name = window.prompt('Machine name:');
    if (!name?.trim()) return;
    const m = newMachine(data, name.trim());
    onChange((d) => ({ ...d, machines: addMachine(d.machines, m) }));
    onSelect(m.id);
    setFilter('all');
    setQuery('');
  }

  function remove() {
    onChange((d) => ({ ...d, machines: removeMachine(d.machines, machine.id) })); // Ctrl+Z brings it back
    onSelect(null);
  }

  return (
    <div className="machine-tab">
      <aside className="editor-list" aria-label="Machines">
        <input type="search" placeholder="Search name, id or code…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search machines" />
        <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter machines">
          {Object.entries(FILTERS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <button className="next-unlabeled" onClick={add}>
          + Add machine
        </button>
        <p className="list-count">{listed.length === data.machines.length ? `${data.machines.length} machines` : `${listed.length} of ${data.machines.length} machines`}</p>
        <ul>
          {listed.map((m) => (
            <li key={m.id}>
              <button className={m.id === selectedId ? 'is-selected' : ''} onClick={() => onSelect(m.id)}>
                <span className="num">{m.short}</span>
                <span className="name">{m.name}</span>
                {filter === 'nophoto' && usage(m.id).length > 0 && (
                  <span className="mt-shots">{usage(m.id).map((it) => `#${idNumber(it)}`).join(' ')}</span>
                )}
                {problemsOf(m.id).length > 0 && (
                  <span className="mt-bad-dot" title={problemsOf(m.id).join('\n')}>
                    !
                  </span>
                )}
                <span className="mt-count" title="Items on the map">
                  {usage(m.id).length}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section className="mt-form" aria-label="Machine info">
        {!machine ? (
          <p className="hint-dark">Pick a machine, or add one.</p>
        ) : (
          <>
            <div className="mt-title">
              <h2>{machine.name || '(no name)'}</h2>
              <button className="mt-preview-toggle" onClick={togglePreview} aria-pressed={showPreview}>
                {showPreview ? 'Hide preview' : 'Show preview'}
              </button>
            </div>
            {problemsOf(machine.id).length > 0 && (
              <ul className="mt-problems" role="alert">
                {problemsOf(machine.id).map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}

            <div className="mt-grid">
              <Field label="Name" wide>
                <input value={machine.name} onChange={setText('name')} />
              </Field>
              <Field label="Short code">
                <input value={machine.short} maxLength={2} onChange={(e) => set({ short: e.target.value.toUpperCase() }, `m-${machine.id}-short`)} />
              </Field>
              {savedIds.includes(machine.id) ? (
                <Field label="id (locked)">
                  <input value={machine.id} readOnly />
                </Field>
              ) : (
                <IdField
                  machine={machine}
                  takenIds={data.machines.map((m) => m.id)}
                  onRename={(newId) => {
                    onChange((d) => renameMachine(d, machine.id, newId));
                    onSelect(newId);
                  }}
                />
              )}
              <Field label="Category">
                <select
                  value={machine.category}
                  onChange={(e) => {
                    const next = data.categories.find((c) => c.id === e.target.value);
                    // a kind only belongs to one category: drop it if the new category doesn't have it
                    set({ category: e.target.value, kind: next?.kinds.some((k) => k.id === machine.kind) ? machine.kind : undefined });
                  }}
                >
                  {data.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Kind">
                <select value={machine.kind ?? ''} onChange={(e) => set({ kind: e.target.value || undefined })} disabled={!category?.kinds.length}>
                  <option value="">{category?.kinds.length ? 'not set' : 'none for this category'}</option>
                  {category?.kinds.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Model" wide>
                <input value={machine.model ?? ''} placeholder="e.g. Hammer Strength ISO-Lateral Leg Press" onChange={setText('model')} />
              </Field>
            </div>

            <MusclePicker label="Primary muscles" level="primary" machine={machine} data={data} onMuscles={(muscles) => set({ muscles })} />
            <MusclePicker label="Secondary muscles" level="secondary" machine={machine} data={data} onMuscles={(muscles) => set({ muscles })} />

            <ListEditor label="Steps" rows={machine.steps} placeholder="One step" group={`m-${machine.id}-steps`} onRows={(steps, group) => set({ steps }, group)} />
            <ListEditor label="Tips" rows={machine.tips} placeholder="One tip" group={`m-${machine.id}-tips`} onRows={(tips, group) => set({ tips }, group)} />
            <ListEditor
              label="Focus"
              rows={machine.focus ?? []}
              placeholder="e.g. Feet high and wide → more glutes"
              group={`m-${machine.id}-focus`}
              onRows={(focus, group) => set({ focus }, group)}
            />

            <PhotoEditor
              machine={machine}
              group={`m-${machine.id}-photo-alt`}
              onPhotos={(photos, group) => set({ photos }, group)}
              onAdd={(added) => {
                const id = machine.id;
                onChange((d) => {
                  const now = d.machines.machines.find((m) => m.id === id)?.photos ?? [];
                  return { ...d, machines: updateMachine(d.machines, id, { photos: [...now, ...added.filter((a) => !now.some((p) => p.file === a.file))] }) };
                });
              }}
            />

            <div className="mt-usage">
              <span className="mt-label">Used by {usage(machine.id).length} item(s) on the map</span>
              <div className="mt-usage-list">
                {usage(machine.id).map((it) => (
                  <button key={it.id} onClick={() => onJumpToItem(it)}>
                    #{idNumber(it)} {it.name}
                  </button>
                ))}
              </div>
            </div>

            <button className="mt-delete" onClick={remove} disabled={usage(machine.id).length > 0}>
              Delete machine
            </button>
            {usage(machine.id).length > 0 && <small className="hint-dark"> Unlink its items first.</small>}
          </>
        )}
      </section>

      {machine && showPreview && (
        <aside className="mt-preview" aria-label="Preview">
          <p className="mt-preview-label">Preview</p>
          <div className="detail">
            <MachineCard machine={machine} />
          </div>
        </aside>
      )}
    </div>
  );
}
