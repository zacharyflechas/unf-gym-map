/**
 * DEV-ONLY Vite plugin: lets the layout editor (?edit=1) save straight to its data files:
 * src/data/layout-<level>.json (where items are) and src/data/machines.json (what machines are).
 *
 *   POST /__layout-editor/save   body: { level, layout?, base?, machines?, machinesBase? }   (layout and/or machines)
 *     level        – "2f"; the file src/data/layout-<level>.json must already exist
 *     layout       – the full layout file to write: { meta, items }
 *     base         – what the editor thinks the layout file holds now (layoutKey)
 *     machines     – the full machines file to write: { regions, muscles, categories, machines }
 *     machinesBase – what the editor thinks machines.json holds now (machinesKey)
 *   If a file changed on disk since the editor loaded it (git pull, a hand edit), the save is refused with 409,
 *   so nothing is overwritten by accident.
 *
 * Both files are checked together, with the same validateLayout() / validateMachines() as `npm run validate`:
 * a new machine plus an item linking to it in one save is fine; removing a machine that items still link to is not.
 * Any error refuses the whole save, and nothing is written.
 *   POST /__layout-editor/photo   body: { machineId, large, small }   (base64 WebP made by the editor)
 *     Writes public/machines/<machineId>-<hash>.webp and …-sm.webp, and replies { file }. The images must be real
 *     WebP with no EXIF / XMP metadata (so no GPS or camera data), and not too big.
 *
 * `apply: 'serve'` means Vite only runs this plugin for `npm run dev`. It is never part of `npm run build`.
 */
import { readFileSync, renameSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

export const SAVE_PATH = '/__layout-editor/save';
export const PHOTO_PATH = '/__layout-editor/photo';
const MAX_BODY = 2 * 1024 * 1024; // bytes; the real files are well under 100 KB each
const MAX_PHOTO_BODY = 6 * 1024 * 1024; // both sizes of one photo, as base64
export const PHOTO_LIMITS = { large: 3 * 1024 * 1024, small: 700 * 1024 }; // bytes per file
const MACHINE_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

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
 *   deps    – { validateLayout, normalizeLayout, layoutKey, validateMachines, machinesKey, base }
 * Returns { status, reply, writes? }; writes = [{ file: 'layout' | 'machines', text }], only when status is 200.
 */
export function checkSave(body, current, deps) {
  const { validateLayout, normalizeLayout, layoutKey, validateMachines, machinesKey, base } = deps;
  const { layout, machines } = body ?? {};
  if (layout === undefined && machines === undefined) {
    return { status: 400, reply: { errors: ['Request must include "layout" and/or "machines".'] } };
  }
  if (layout !== undefined && !(isFileObject(layout) && layout.meta)) {
    return { status: 400, reply: { errors: ['"layout" must be { meta, items }.'] } };
  }
  if (machines !== undefined && !isFileObject(machines)) {
    return { status: 400, reply: { errors: ['"machines" must be { regions, muscles, categories, machines }.'] } };
  }

  const diskLayout = parseOrNull(current.layoutText);
  const diskMachines = parseOrNull(current.machinesText);
  const errors = [];
  const warnings = [];

  // Check the files as they will be after this save: what was sent, or else what's on disk.
  const nextMachines = machines ?? diskMachines;
  if (machines !== undefined) {
    const r = validateMachines(machines, { allowUnfinished: true }); // work in progress may be saved; the build still refuses it
    errors.push(...r.errors.map((e) => `machines.json: ${e}`));
    warnings.push(...r.warnings.map((w) => `machines.json: ${w}`));
  }
  const machineIds = (nextMachines?.machines ?? []).map((m) => m?.id);
  if (layout !== undefined) {
    const r = validateLayout(layout, { machineIds, base });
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

/**
 * The chunk names in a WebP file (RIFF container), or null if it isn't a WebP file.
 * e.g. ['VP8 '] for a plain photo; 'EXIF' / 'XMP ' chunks would hold camera and GPS data.
 */
export function webpChunks(buffer) {
  if (buffer.length < 12 || buffer.toString('ascii', 0, 4) !== 'RIFF' || buffer.toString('ascii', 8, 12) !== 'WEBP') return null;
  const chunks = [];
  for (let at = 12; at + 8 <= buffer.length; ) {
    chunks.push(buffer.toString('ascii', at, at + 4));
    const size = buffer.readUInt32LE(at + 4);
    at += 8 + size + (size % 2); // chunks are padded to an even length
  }
  return chunks;
}

/**
 * Decide what a photo upload should do. Pure (no disk), so scripts/layout-save.test.mjs can test it.
 * Returns { status, reply, writes? }; writes = [{ name, buffer }] for public/machines/, only when status is 200.
 */
export function checkPhoto(body) {
  const { machineId, large, small } = body ?? {};
  if (!MACHINE_ID.test(String(machineId ?? ''))) return { status: 400, reply: { errors: ['Missing or bad "machineId".'] } };
  const files = { large: Buffer.from(String(large ?? ''), 'base64'), small: Buffer.from(String(small ?? ''), 'base64') };
  for (const [size, buffer] of Object.entries(files)) {
    const chunks = webpChunks(buffer);
    if (!chunks) return { status: 422, reply: { errors: [`The ${size} image isn't a WebP file.`] } };
    if (chunks.some((c) => c === 'EXIF' || c === 'XMP ')) return { status: 422, reply: { errors: [`The ${size} image has metadata (EXIF/XMP). It must be stripped.`] } };
    if (buffer.length > PHOTO_LIMITS[size]) return { status: 413, reply: { errors: [`The ${size} image is too big.`] } };
  }
  // The name comes from the image itself: the same photo gets the same name, and a new photo never overwrites an old one.
  const file = `${machineId}-${createHash('sha1').update(files.large).digest('hex').slice(0, 8)}`;
  return {
    status: 200,
    reply: { file },
    writes: [
      { name: `${file}.webp`, buffer: files.large },
      { name: `${file}-sm.webp`, buffer: files.small },
    ],
  };
}

function readBody(req, limit = MAX_BODY) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) reject(new Error('Request too large.'));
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
      const photoDir = new URL('../public/machines/', import.meta.url);
      const replier = (res) => (status, body) => {
        res.statusCode = status;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(body));
      };
      // Only the editor page on this same dev server may write (not some other site open in the browser).
      const refusal = (req) => {
        if (req.method !== 'POST') return [405, 'Use POST.'];
        const origin = req.headers.origin;
        if (origin && new URL(origin).host !== req.headers.host) return [403, 'Wrong origin.'];
        if (!String(req.headers['content-type']).startsWith('application/json')) return [415, 'Send JSON.'];
        return null;
      };

      server.middlewares.use(PHOTO_PATH, async (req, res) => {
        const send = replier(res);
        const refused = refusal(req);
        if (refused) return send(refused[0], { errors: [refused[1]] });
        try {
          const result = checkPhoto(JSON.parse(await readBody(req, MAX_PHOTO_BODY)));
          if (result.writes) {
            mkdirSync(photoDir, { recursive: true });
            for (const w of result.writes) writeFileSync(new URL(w.name, photoDir), w.buffer);
            server.config.logger.info(`[layout editor] saved public/machines/${result.reply.file}.webp (+ -sm)`, { timestamp: true });
          }
          send(result.status, result.reply);
        } catch (err) {
          send(500, { errors: [`Photo not saved: ${err.message}`] });
        }
      });

      server.middlewares.use(SAVE_PATH, async (req, res) => {
        const send = replier(res);
        const refused = refusal(req);
        if (refused) return send(refused[0], { errors: [refused[1]] });

        try {
          const body = JSON.parse(await readBody(req));
          const level = String(body.level ?? '');
          const files = {
            layout: { url: new URL(`layout-${level}.json`, dataDir), name: `layout-${level}.json` },
            machines: { url: new URL('machines.json', dataDir), name: 'machines.json' },
          };
          if (!/^[a-z0-9-]+$/.test(level) || !existsSync(files.layout.url)) return send(400, { errors: [`No src/data/layout-${level}.json.`] });

          // Load these through Vite each time, so edits to the schemas count without a restart.
          const { validateLayout, normalizeLayout, layoutKey } = await server.ssrLoadModule('/src/layoutSchema.js');
          const { validateMachines, machinesKey } = await server.ssrLoadModule('/src/machineSchema.js');
          const baseFile = new URL(`base-${level}.json`, dataDir);
          const base = existsSync(baseFile) ? JSON.parse(readFileSync(baseFile, 'utf8')) : null;
          const read = (f) => (existsSync(f.url) ? readFileSync(f.url, 'utf8') : '');

          const result = checkSave(
            body,
            { layoutText: read(files.layout), machinesText: read(files.machines) },
            { validateLayout, normalizeLayout, layoutKey, validateMachines, machinesKey, base },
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
