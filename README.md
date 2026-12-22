# UNF Gym Map

A free, phone-first map and guide to the 2nd floor of the UNF rec center (Dottie Dorion Fitness Center, Student Wellness Complex) for people who are new to the gym. Tap a machine to see what muscles it works and how to use it.

Live site: https://zacharyflechas.github.io/unf-gym-map/

![The map on a phone](screenshots/map.png)

> This is an unofficial student project. It is not affiliated with or endorsed by the University of North Florida (UNF). Machine positions are approximate.

## Run it on your computer

You need Node 20.19+ (or 22+).

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

Other commands: `npm run build` (build the site into `dist/`), `npm run preview` (view that build), `npm run validate` (check the layout files), `npm test`.

## Update the layout (dev-only editor)

The editor only works with `npm run dev`. It is never part of the live site.

1. Run `npm run dev` and open http://localhost:5173/?edit=1.
2. Drag items to move them. Click an item to change its name, type, zone, status, linked machine, size or notes. A gold **● Unsaved changes** marker shows until you save.
3. Click **Save** (or press Ctrl+S). This writes `src/data/layout-2f.json` directly. It refuses to save while there are errors, and it refuses if the file changed on disk since you opened the editor (reload the page first).
4. If the tab closes or crashes before you save, your edits come back next time you open the editor, with a banner to keep or discard them.

**Naming an item on the map creates its machine** (unique by default). Duplicate (Ctrl+D) shares the machine instead, for rows of the same thing (treadmills, rowers). A machine you haven't filled in yet can be saved, but `npm run build` refuses it until it has muscles and steps.

The **Machine info** tab (top bar) edits what each machine is: name, category, kind, model, muscles, steps, tips and focus notes. It saves with the same Save button into `src/data/machines.json`, and Ctrl+Z undoes edits on either tab. Open a machine directly with `?edit=1&tab=machines&machine=leg-press`.
5. Run `npm run validate`. Errors must be fixed before the site will build; warnings are OK.
6. Commit on a new branch and open a pull request.

**Export JSON** still downloads a copy of the layout, if you want a backup. `npm run build` also checks that no editor code ended up in `dist/`.

## Where things live

- `src/data/layout-2f.json`: where each item sits on the map (in feet), and the floor's named areas (the labels on the map).
- `src/data/base-2f.json`: the floor itself (walls, rooms, stairs, columns).
- `src/data/machines.json`: what each machine is (category, muscles, steps, tips), the equipment categories (the map legend and colors), and the muscle list (body region, everyday name, search words). `src/data/gymData.js` loads it and holds the gym's name and feedback link.
- `docs/research/`: research notes and sources.

Pushing to `main` publishes the site automatically with GitHub Actions.
