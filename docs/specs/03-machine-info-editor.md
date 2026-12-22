# Spec 03: Machine info as data + a gym-shaped data model + a "Machine info" tab in the editor

Status: **Approved 2026-12-22 (by Zach)**, revised the same day after a data-model review (steps 5–7 added) · Builds on the editor upgrades (save to disk, zoom, undo, item list, multi-select) on `editor-upgrades`

## Goal
Edit what each machine *is* (category, muscles, how-to steps, tips) in the dev-only editor, the same way positions are edited now: changes save straight to a data file, with checks, undo, and crash recovery. And before real data entry starts, give the data a shape that fits a gym, so it doesn't have to be entered twice.

## Why JSON
The editor can only safely write data files, not code. Positions already live in JSON (`layout-2f.json`) for this reason; machine info gets the same treatment.

## How it worked before this spec
- `src/data/gymData.js` exported FACILITY (gym name, feedback link), ZONES (9 areas), MACHINES (30 machine *types*: id, name, short, zone, muscles { primary, secondary }, steps, tips).
- A map item (a *placement*, in `layout-2f.json`) links to a type with `machineId`. 53 items link to 11 types; 19 types are not linked yet.
- Read by: the site (search, detail panel, muscle diagram), `validate-layout`, the editor's "Machine info" dropdown, the save endpoint, tests.

## Data-model review (why steps 5–7 exist)
Four fields each did part of the job of describing equipment, and they overlapped:

| Field | Used for | Problem |
|---|---|---|
| `item.zone` (free text, 14 values) | map color, legend filter (via `legend.js`, code), area labels on the map | mixes *where* with *what*; internal names shown to visitors; new zones need a code edit |
| `item.type` (free text, 16 values) | only round vs. rectangle | a second, inconsistent name for the equipment |
| `machine.zone` (ZONES ids) | List-view subtitle, search | a *type* has no single location; disagrees with `item.zone` |
| `machine.muscles` (14 broad names) | search, muscle diagram | too coarse: "Arms" hides biceps vs. triceps; no rear delts, adductors, abs vs. obliques |

The new model uses **facets** (separate tags), not one tree, because one machine is several things at once (lower body *and* glutes *and* plate-loaded *and* by the back wall):
1. **Category** (what it is): one per machine type. Drives map color and the legend.
2. **Muscles, 2 levels**: body region → muscle. The region is looked up from the muscle, never tagged by hand. Each muscle has aliases for search ("abs", "pecs", "bum").
3. **Focus notes**: bias (e.g. "feet high and wide → more glutes") is a note, not a third taxonomy level, because bias comes from how a machine is used, not the machine itself.
4. **Area** (where it is): on map items, for wayfinding only; visitor-friendly names from a data list.

## Steps (one commit each)
1. ✅ **Data: move MACHINES and ZONES to `src/data/machines.json`.** `gymData.js` keeps FACILITY and re-exports the rest. Proven identical.
2. ✅ **Pipeline: a machine-info checker** (`validateMachines`) in `npm run validate`, the build, and (step 8) the editor. Adds **Calves**.
3. ✅ **Pipeline: the save endpoint writes `machines.json` too**, both files checked together, all-or-nothing; deleting a machine that items link to is refused.
4. ✅ **Editor: bulk edit** of machine / zone / status for multi-selected items; "(mixed)" fields untouched; one undo step.
5. **Data + pipeline: muscle taxonomy as data.** In `machines.json`: `regions` (Lower body, Upper body, Core, Cardio & conditioning, Full body / mobility) and `muscles` (e.g. Glutes, Quads, Hamstrings, Adductors, Calves, Chest, Lats, Upper back, Front / Side / Rear delts, Biceps, Triceps, Forearms, Abs, Obliques, Erectors, Hip flexors), each with its region, an optional everyday name (`plain`, e.g. Erectors → "lower back"), its muscle-diagram regions, and search aliases. The 30 machines' muscles are converted (I draft, Zach reviews; e.g. "Arms" split into Biceps / Triceps per machine). The checker, search and diagram read the taxonomy from data.
6. **Data + site + editor: categories replace ZONES; areas become a data list.** `categories` in `machines.json`, 5 beginner-friendly ones: **Cardio**, **Machines**, **Free weights**, **Bodyweight & functional**, **Stretch & mobility**, each with a legend color (reusing today's colors). Categories can have **kinds**, shown in the panel header (e.g. "Machines · Plate-loaded"): Machines → Selectorized, Plate-loaded, Cable; Free weights → Dumbbells, Barbells & racks, Benches. Every machine type gets a category; kinds stay blank until Zach fills them in. The site's map color and legend come from the linked machine's category; unlinked items show grey as "Not identified yet". Item `zone` is renamed `area`, picked from an `areas` list in the layout file (moved as-is), still drawn as labels on the map. `legend.js` stops holding data. **Site change:** before/after screenshots for Zach before committing. Muscles are *not* a category level: "Free weights → Lower body" is the category filter combined with a region filter (Spec 04).
7. **Data + editor: `type` → `shape`; add `model` and `focus`; status becomes `guess | verified`.** Items keep only `shape` (rectangle or round). Machine types gain optional `model` (brand + model) and `focus` (short bias notes, e.g. "Feet high and wide → more glutes"; shown on the site). Item status is binary: `guess` or `verified` (old "sketch" → guess; "photo-verified" / "scan-verified" → verified). The layout-wide Source dropdown is removed from the editor.
8. **Editor: Layout | Machine info tabs** (built on steps 5–7). Machine info tab: searchable machine list (filter: not used on the map); form for name, short, category, kind, model, muscles (picker grouped by region; primary / secondary), steps, tips and focus notes (editable lists: add, remove, ↑/↓ reorder); "Used by N items on the map" with a jump to each item; Add machine, Delete machine. Live error count. Undo/redo switch to the tab where the undone change happened.
9. **Editor: live preview** of the site's real detail panel (`MachineDetail`) next to the form.
10. **Data + site + editor: machine photos** (needed before the early spring 2027 gym visit; can be built on the laptop). In the Machine info tab, "Add photo": the browser resizes and compresses it (WebP; a panel size and a ~2000 px size for tap-to-zoom, so placards stay readable), which also strips GPS/device data; Save writes it to `public/machines/`. `photos: [{ file, alt }]` on the machine type, alt text required. On the site: shown in the detail panel, loaded only when the panel opens, tap to view full screen and zoom. Editor: a **shot list** (machine types with no photo yet, with their item numbers) and a "no photo yet" filter.

## Decisions (Zach, 2026-12-22)
- **One Save, one undo.** Ctrl+S saves whatever changed (layout, machines, or both). Ctrl+Z undoes the last edit on either tab. One "unsaved changes" marker, one crash-recovery draft.
- **Machine ids are locked once created.** Names can change freely; links from map items can never break.
- **Live preview: yes** (step 9).
- **Bulk edit for multi-selected items: yes** (step 4).
- **Calves** is a known muscle (the diagram already has a calves region).
- **Undo switches tabs** to wherever the undone change was, so an undo is never invisible.
- **Grouping: facets** (category, 2-level muscles, area), not one tree.
- **Muscle depth: 2 levels + focus notes**, not a third level.
- **Exercises per machine: later**, in Spec 04.
- **Site change in step 6: yes**, with before/after screenshots first.
- **Erectors, not "Lower back"**: real names teach; the everyday name is shown next to it on the site ("Erectors (lower back)") and is a search word. Same pattern for Quads, Hamstrings, Lats, delts, Adductors, Abductors, Obliques, Hip flexors.
- **Hip flexors** added (stretch area; a common myth topic).
- **Categories: 5 for beginners, with kinds underneath** (Machines → Selectorized / Plate-loaded / Cable; Free weights → Dumbbells / Barbells & racks / Benches). Racks and benches are free weights.
- **Each different machine is its own type** (e.g. several leg presses with different modalities → several types, each with its own kind and model).
- **Status is binary: guess or verified.** Everything Zach enters over break is verified from Zach's own photos and videos; machines Zach isn't sure of aren't added. No "reviewed" flag.
- **Grey map is fine:** work stays on the branch until most items are identified, then merges to main.
- **Photos: yes** (step 10), for identifying machines at the gym.
- **Unique by default (map-first):** naming a map item creates its own machine type and links it; renaming the item renames its own machine (and, until the first save, its id). Sharing is on purpose: Duplicate (Ctrl+D) keeps the same machine (rows of treadmills, cable stacks, rowers), or pick one from the dropdown. "Make this its own machine" splits a shared item off, starting as a copy.
- **Unfinished machines can be saved, not published:** no primary muscle / no steps yet is a warning in the editor and its save, and an error in `npm run validate` and the build.
- **Plain copy (2026-12-22):** no disclaimers or "approximate / being verified" notices on the site, no kind explanations; footer is "Not affiliated with UNF · Report a mistake".
- **Involvement:** before each step, a plain explanation of what changes and why, then approval; after each step, test steps to click through.

## Timeline
| When | What | Needs |
|---|---|---|
| Dec 22–23, 2026 (desktop) | Finish the editor: steps 6–8 essential, 9 if time allows | — |
| Before leaving (~Dec 24) | **Push `editor-upgrades`** (backup; doesn't deploy). Save all editor edits first (drafts live in the browser). Copy `dev-assets/` to the laptop by hand (git-ignored on purpose) | — |
| Winter break (laptop) | Enter every machine: placement, name, category, kind, model, muscles, steps, tips, focus; status verified | steps 6–8 |
| Before spring semester | Build step 10 (photos) on the laptop | — |
| Early spring 2027 (gym visit) | Photograph every machine: approach view + model plate / placard; staff permission first | step 10 |
| After the visit | Import photos, **redo the areas (TODO)**, merge to main → live | — |

## TODO (later)
- [ ] **Redo all the map areas** once every machine is added (they were moved as-is in step 6). Before going live.
- [ ] Fill in each machine's **kind**, and split catch-all types (e.g. several leg presses, "Plate-loaded Machines", "Cable station") into real machines.
- [ ] Photo shoot checklist: ask staff for permission; no people, faces or screens in frame; no UNF logos (equipment brand logos are fine); no flash; don't shoot toward windows; per machine, shoot the model plate first, then the approach view.

## Defaults (change any of these by saying so)
- Muscle names come from the taxonomy list, so a typo can't break the muscle diagram or search.
- A machine can't be deleted while map items link to it; the editor names the items to unlink first.
- FACILITY stays in `gymData.js` (rarely edited).
- New machine ids are typed once at creation (lowercase-with-dashes, e.g. `leg-press`) and checked for clashes. A typo is fixed by deleting and re-adding the machine (allowed while nothing links to it).
- Steps, tips and focus notes reorder with ↑/↓ buttons (no drag-and-drop).
- Catalog rule of thumb: **one machine type per thing a visitor would look up** (catch-alls like "Plate-loaded" or "Cable station" get split once the real machines are identified).

## What can be done in the editor during this spec
- **Safe now:** positions, naming unlabeled items, linking items to existing machine types (bulk edit makes this fast). Machine ids are stable, so links survive steps 5–7.
- **Wait for steps 5–7:** zones/areas, item types, muscles, machine info text.

## Later: Spec 04 (not part of this spec)
- **Exercises per machine type**, each with its own muscles, steps, tips and focus notes (a cable station: pushdown, face pull, …; single-purpose machines have one). Focus notes move from the machine to its exercises.
- **Muscle pages (education):** tap a muscle (on the body diagram or a muscle chip) to learn what it does, which machines train it, and **common myths, corrected**. Each muscle in the taxonomy gains `about` and `myths` text, edited in the editor.
- **Site browsing by region → muscle** (e.g. Lower body → Glutes) and by category, as a public-site design change with its own review.

## Non-goals
Videos (removed in cuts-v1), per-machine source/confidence notes in the UI (removed in Spec 02; sources stay in docs/), editing FACILITY, a second floor, exercises (Spec 04).

## Known debt
- ~~Two zone systems~~ → fixed by step 6.
- JSON has no comments, so the `// CARDIO`-style section headers from gymData.js are gone (machines stay grouped). The first save from the editor reformats `machines.json` once.

## Acceptance checklist
- [x] After step 1, the site is unchanged (same machines, search results, panel, muscle diagram)
- [x] `npm run validate` reports machine-info errors with a clear message, and the build stops on them
- [x] Saving machine info writes `src/data/machines.json`; a bad or stale save is refused and writes nothing
- [x] Bulk edit sets machine / zone / status on all selected items in one undo step; "(mixed)" fields are untouched
- [ ] Every muscle belongs to one region; searching an alias ("abs", "triceps") finds the right machines; the muscle diagram still matches
- [ ] Map color and legend come from categories; unlinked items are grey; area labels still show; screenshots approved
- [ ] Items have `shape` only and status guess | verified; machine types can hold `model` and `focus`
- [ ] One Ctrl+S saves both files when both changed; the unsaved marker covers both
- [ ] Ctrl+Z / Ctrl+Shift+Z work across both tabs and switch to the tab the change was on; crash recovery restores both
- [ ] A machine id can't be changed after creation; deleting a linked machine is blocked with the item list
- [ ] The preview matches the site's detail panel
- [ ] Photos: resized, GPS stripped, alt text required; tap to zoom keeps placards readable; shot list shows machines without photos
- [ ] `npm run build` still passes the dist check: no editor code, no save endpoint, no plan image in `dist/`
- [ ] `npm run validate` and `npm test` pass after every step

## Risks
- Converting 30 machines' muscles can introduce mistakes → I draft, Zach reviews the full before/after table before it's committed
- Step 6 changes what visitors see → before/after screenshots, approved before committing
- One undo history across two files is more state to get right → the history module already handles one document; it grows to `{ items, source, machines }`, with tests
- The preview pulls site code into the editor → it reuses `MachineDetail` as-is, and the dist check proves nothing editor-only leaks into the build
