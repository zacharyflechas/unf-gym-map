# Spec 03: Machine info as data + a "Machine info" tab in the editor

Status: **Approved 2026-12-22 (by Zach)** · Builds on the editor upgrades (save to disk, zoom, undo, item list, multi-select) on `editor-upgrades`

## Goal
Edit what each machine *is* (name, muscles, how-to steps, tips) in the dev-only editor, the same way positions are edited now: changes save straight to a data file, with checks, undo, and crash recovery. No hand-editing of `gymData.js`.

## Why JSON
The editor can only safely write data files, not code. Positions already live in JSON (`layout-2f.json`) for this reason; machine info gets the same treatment.

## How it works today
- `src/data/gymData.js` exports FACILITY (gym name, feedback link), ZONES (9 areas), MACHINES (30 machine *types*: id, name, short, zone, muscles { primary, secondary }, steps, tips).
- A map item (a *placement*, in `layout-2f.json`) links to a type with `machineId`. 53 items link to 11 types; 19 types are not linked yet.
- Read by: the site (search, detail panel, muscle diagram), `validate-layout`, the editor's "Machine info" dropdown, the save endpoint, tests.

## Steps (one commit each)
1. **Data: move MACHINES and ZONES to `src/data/machines.json`.** `gymData.js` keeps FACILITY and re-exports MACHINES and ZONES from the JSON, so no other code changes. Proof: the exported data is identical, and site, `npm test`, `npm run validate` and the build behave exactly as before.
2. **Pipeline: a machine-info checker** (`validateMachines`), run by `npm run validate`, the build, and the editor (live error count). Checks: unique ids in lowercase-with-dashes; name; `short` is 2 characters (duplicates are a warning); zone is a known zone; at least one primary muscle; muscle names are known (the muscle diagram's list, now including **Calves**, plus Cardio / Mobility / Full Body); at least one step. The layout check already refuses a `machineId` that isn't a machine.
3. **Pipeline: the save endpoint writes `machines.json` too**, with the layout's safety rules: refused on errors, refused if the file changed on disk since the editor loaded it, written all-or-nothing (temp file + swap). One request can save both files; they are checked *together* (a new machine and an item linking to it in the same save is fine; deleting a machine that items still link to is refused). Dev only, never in the build.
4. **Editor: bulk edit for multi-selected map items.** With several items selected, the right panel can set **Machine info**, **zone** and **status** on all of them at once (one undo step). Fields where the items differ show "(mixed)" and are left alone unless changed.
5. **Editor: Layout | Machine info tabs.** Machine info tab: searchable machine list; form for name, short, zone (dropdown), muscles (pick from the known list; primary / secondary), steps and tips (editable lists: add, remove, ↑/↓ reorder); "Used by N items on the map" with a jump to each item; Add machine, Delete machine. Undo/redo switch to the tab where the undone change happened.
6. **Editor: live preview** of the site's real detail panel (`MachineDetail`) next to the form, so what you see is what visitors see.

## Decisions (Zach, 2026-12-22)
- **One Save, one undo.** Ctrl+S saves whatever changed (layout, machines, or both). Ctrl+Z undoes the last edit on either tab. One "unsaved changes" marker, one crash-recovery draft.
- **Machine ids are locked once created.** Names can change freely; links from map items can never break.
- **Live preview: yes** (step 6).
- **Bulk edit for multi-selected items: yes**, as part of this spec (step 4).
- **Calves** is added to the known muscle names (the diagram already has a calves region).
- **Undo switches tabs** to wherever the undone change was, so an undo is never invisible.
- **Involvement:** before each step, a plain explanation of what changes and why, then approval; after each step, test steps to click through.

## Defaults (change any of these by saying so)
- Muscle names come from a fixed list, so a typo can't break the muscle diagram.
- A machine can't be deleted while map items link to it; the editor names the items to unlink first.
- FACILITY stays in `gymData.js` (rarely edited).
- New machine ids are typed once at creation (lowercase-with-dashes, e.g. `leg-press`) and checked for clashes. A typo is fixed by deleting and re-adding the machine (allowed while nothing links to it).
- Steps and tips reorder with ↑/↓ buttons (no drag-and-drop).

## Non-goals
Videos (removed in cuts-v1), per-machine source/confidence notes in the UI (removed in Spec 02; sources stay in docs/), editing FACILITY, a second floor.

## Known debt (not fixed here)
- **Two zone systems.** Map items use free-text zone names (e.g. "Machines center") grouped by `src/legend.js`; machine types use ZONES ids (e.g. `machines`). They aren't connected. Unifying them is a separate spec.
- JSON has no comments, so the `// CARDIO`-style section headers in gymData.js go away (machines stay grouped by zone). The first save from the editor reformats the file once.

## Acceptance checklist
- [ ] After step 1, the site is unchanged (same machines, search results, panel, muscle diagram)
- [ ] `npm run validate` reports machine-info errors with a clear message, and the build stops on them
- [ ] Saving machine info writes `src/data/machines.json`; a bad or stale save is refused and writes nothing
- [ ] One Ctrl+S saves both files when both changed; the unsaved marker covers both
- [ ] Ctrl+Z / Ctrl+Shift+Z work across both tabs; crash recovery restores both
- [ ] A machine id can't be changed after creation; deleting a linked machine is blocked with the item list
- [ ] Bulk edit sets machine / zone / status on all selected items in one undo step; "(mixed)" fields are untouched
- [ ] Undo/redo switch to the tab the change was on
- [ ] The preview matches the site's detail panel
- [ ] `npm run build` still passes the dist check: no editor code, no save endpoint, no plan image in `dist/`
- [ ] `npm run validate` and `npm test` pass after every step

## Risks
- Moving the data could subtly change the site → step 1 changes nothing else, and is checked against the current site before moving on
- One undo history across two files is more state to get right → the history module already handles one document; it grows to `{ items, source, machines }`, with tests
- The preview pulls site code into the editor → it reuses `MachineDetail` as-is, and the dist check proves nothing editor-only leaks into the build
