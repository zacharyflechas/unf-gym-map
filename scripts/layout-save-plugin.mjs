/**
 * DEV-ONLY Vite plugin: lets the layout editor (?edit=1) save straight to its data files:
 * src/data/layout-<level>.json (where items are) and src/data/machines.json (what machines are).
 *
 *   POST /__layout-editor/save   body: { level, layout?, base?, machines?, machinesBase? }   (layout and/or machines)
 *     level        – "2f"; the file src/data/layout-<level>.json must already exist
 *     layout       – the full layout file to write: { meta, items }
 *     base         – what the editor thinks the layout file holds now (layoutKey)
 *     machines     – the full machines file to write: { zones, machines }
 *     machinesBase – what the editor thinks machines.json holds now (machinesKey)
 *   If a file changed on disk since the editor loaded it (git pull, a hand edit), the save is refused with 409,
 *   so nothing is overwritten by accident.
 *
 * Both files are checked together, with the same validateLayout() / validateMachines() as `npm run validate`:
 * a new machine plus an item linking to it in one save is fine; removing a machine that items still link to is not.
 * Any error refuses the whole save, and nothing is written.
 * `apply: 'serve'` means Vite only runs this plugin for `npm run dev`. It is never part of `npm run build`.
 */
import { readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs';

export const SAVE_PATH = '/__layout-editor/save';
const MAX_BODY = 2 * 1024 * 1024; // bytes; the real files are well under 100 KB each

const isFileObject = (v) => v && typeof v === 'object' && !Array.isArray(v);
const parseOrNull = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null; // an unreadable file on disk can't be "lost", so a save may replace it
  }
};
const changedOnDisk = (what) =>
  `The ${what} file changed on disk since the editor loaded it (git pull or a hand edit?). Reload the page to pick up the new file. Your edits are kept as a recovered draft.`;
const toText = (data) => JSON.stringify(data, null, 2) + '\n';

/**
 * Decide what a save request should do. Pure (no disk, no server), so scripts/layout-save.test.mjs can test it.
 *   body    – the parsed request body
 *   current – { layoutText, machinesText }: the files' text on disk right now
 *   deps    – { validateLayout, normalizeLayout, layoutKey, validateMachines, machinesKey, base, knownZones }
 * Returns { status, reply, writes? }; writes = [{ file: 'layout' | 'machines', text }], only when status is 200.
 */
export function checkSave(body, current, deps) {
  const { validateLayout, normalizeLayout, layoutKey, validateMachines, machinesKey, base, knownZones } = deps;
  const { layout, machines } = body ?? {};
  if (layout === undefined && machines === undefined) {
    return { status: 400, reply: { errors: ['Request must include "layout" and/or "machines".'] } };
  }
  if (layout !== undefined && !(isFileObject(layout) && layout.meta)) {
    return { status: 400, reply: { errors: ['"layout" must be { meta, items }.'] } };
  }
  if (machines !== undefined && !isFileObject(machines)) {
    return { status: 400, reply: { errors: ['"machines" must be { zones, machines }.'] } };
  }

  const diskLayout = parseOrNull(current.layoutText);
  const diskMachines = parseOrNull(current.machinesText);
  const errors = [];
  const warnings = [];

  // Check the files as they will be after this save: what was sent, or else what's on disk.
  const nextMachines = machines ?? diskMachines;
  if (machines !== undefined) {
    const r = validateMachines(machines);
    errors.push(...r.errors.map((e) => `machines.json: ${e}`));
    warnings.push(...r.warnings.map((w) => `machines.json: ${w}`));
  }
  const machineIds = (nextMachines?.machines ?? []).map((m) => m?.id);
  if (layout !== undefined) {
    const r = validateLayout(layout, { machineIds, base, knownZones });
    errors.push(...r.errors);
    warnings.push(...r.warnings);
  } else if (diskLayout) {
    // Only machines were sent: make sure no item on the map still links to a machine that's gone.
    const missing = new Map();
    for (const it of normalizeLayout(diskLayout).items) {
      if (it.machineId !== undefined && !machineIds.includes(it.machineId)) {
        missing.set(it.machineId, [...(missing.get(it.machineId) ?? []), it.id]);
      }
    }
    for (const [id, itemIds] of missing) errors.push(`Machine "${id}" is still linked from map items ${itemIds.join(', ')}. Unlink them first.`);
  }
  if (errors.length > 0) return { status: 422, reply: { errors } };

  if (layout !== undefined && typeof body.base === 'string' && diskLayout) {
    const now = normalizeLayout(diskLayout);
    if (layoutKey(now.items, now.meta.source ?? 'sketch') !== body.base) return { status: 409, reply: { errors: [changedOnDisk('layout')] } };
  }
  if (machines !== undefined && typeof body.machinesBase === 'string' && diskMachines) {
    if (machinesKey(diskMachines) !== body.machinesBase) return { status: 409, reply: { errors: [changedOnDisk('machines')] } };
  }

  const writes = [];
  if (layout !== undefined) writes.push({ file: 'layout', text: toText(layout) });
  if (machines !== undefined) writes.push({ file: 'machines', text: toText(machines) });
  return { status: 200, reply: { warnings, saved: writes.map((w) => w.file) }, writes };
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) reject(new Error('Request too large.'));
      else chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export default function layoutSavePlugin() {
  return {
    name: 'layout-editor-save',
    apply: 'serve',
    configureServer(server) {
      const dataDir = new URL('../src/data/', import.meta.url);
      server.middlewares.use(SAVE_PATH, async (req, res) => {
        const send = (status, reply) => {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(reply));
        };
        if (req.method !== 'POST') return send(405, { errors: ['Use POST.'] });
        // Only the editor page on this same dev server may save (not some other site open in the browser).
        const origin = req.headers.origin;
        if (origin && new URL(origin).host !== req.headers.host) return send(403, { errors: ['Wrong origin.'] });
        if (!String(req.headers['content-type']).startsWith('application/json')) return send(415, { errors: ['Send JSON.'] });

        try {
          const body = JSON.parse(await readBody(req));
          const level = String(body.level ?? '');
          const files = {
            layout: { url: new URL(`layout-${level}.json`, dataDir), name: `layout-${level}.json` },
            machines: { url: new URL('machines.json', dataDir), name: 'machines.json' },
          };
          if (!/^[a-z0-9-]+$/.test(level) || !existsSync(files.layout.url)) return send(400, { errors: [`No src/data/layout-${level}.json.`] });

          // Load these through Vite each time, so edits to the schema / legend count without a restart.
          const { validateLayout, normalizeLayout, layoutKey } = await server.ssrLoadModule('/src/layoutSchema.js');
          const { validateMachines, machinesKey } = await server.ssrLoadModule('/src/machineSchema.js');
          const { KNOWN_ZONES } = await server.ssrLoadModule('/src/legend.js');
          const baseFile = new URL(`base-${level}.json`, dataDir);
          const base = existsSync(baseFile) ? JSON.parse(readFileSync(baseFile, 'utf8')) : null;
          const read = (f) => (existsSync(f.url) ? readFileSync(f.url, 'utf8') : '');

          const result = checkSave(
            body,
            { layoutText: read(files.layout), machinesText: read(files.machines) },
            { validateLayout, normalizeLayout, layoutKey, validateMachines, machinesKey, base, knownZones: KNOWN_ZONES },
          );
          // Everything was checked above, before anything is written. Each file is written to a temp file,
          // then swapped in, so a crash mid-write can't leave a half-written file.
          const temps = (result.writes ?? []).map((w) => {
            const temp = new URL(`.${files[w.file].name}.saving`, dataDir);
            writeFileSync(temp, w.text);
            return { temp, file: files[w.file] };
          });
          for (const { temp, file } of temps) {
            renameSync(temp, file.url);
            server.config.logger.info(`[layout editor] saved src/data/${file.name}`, { timestamp: true });
          }
          send(result.status, result.reply);
        } catch (err) {
          send(500, { errors: [`Save failed: ${err.message}`] });
        }
      });
    },
  };
}
