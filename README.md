# UNF Gym Map

A free, phone-first map and guide to the 2nd floor of the UNF rec center (Dottie Dorion Fitness Center, Student Wellness Complex) for people who are new to the gym. Tap a machine to see what muscles it works and how to use it.

Live site: https://zacharyflechas.github.io/unf-gym-map/

![The map on a phone](screenshots/map.png)

> Unofficial student project, not affiliated with the University of North Florida (UNF).

## Run it on your computer

You need Node 20.19+ (or 22+).

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

Other commands: `npm run build` (build into `dist/`), `npm run preview` (view the build), `npm run validate` (check the data files), `npm test`.

## Editing the map and machines

Run `npm run dev` and open http://localhost:5173/?edit=1. The editor only runs in dev and never ships with the site.

- **Layout tab:** drag items to move them. Name an item and it gets its own machine. Duplicate (Ctrl+D) to make another of the same machine, like a row of treadmills.
- **Machine info tab:** category, kind, model, muscles, steps, tips, focus notes and photos, with a preview of the site's panel. Photos are resized in the browser, stripped of GPS and camera data, and saved to `public/machines/`. iPhone HEIC photos need to be exported as JPEG first.
- **Save** (Ctrl+S) writes `src/data/layout-2f.json` and `src/data/machines.json`. Saving is blocked by errors, or if a file changed on disk since you opened the editor.
- A machine with no muscles or steps yet can be saved, but `npm run build` won't accept it.
- Unsaved edits survive a crash or a closed tab.

Then run `npm run validate`, commit on a branch, and open a pull request.

## Where things live

- `src/data/layout-2f.json`: where each item is on the map (in feet), and the area names shown on the map.
- `src/data/base-2f.json`: the floor itself (walls, rooms, stairs, columns).
- `src/data/machines.json`: each machine (category, muscles, steps, tips), the categories (map legend and colors), and the muscle list.
- `src/data/gymData.js`: the gym's name and the feedback link.
- `docs/research/`: research notes and sources.

Pushing to `main` publishes the site automatically with GitHub Actions.
