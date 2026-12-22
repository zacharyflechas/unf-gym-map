/**
 * DEV-ONLY Vite plugin: lets the layout editor (?edit=1) save straight to src/data/layout-<level>.json.
 *
 *   POST /__layout-editor/save   body: { level, layout, base }
 *     level  – "2f"; the file src/data/layout-<level>.json must already exist
 *     layout – the full file contents to write: { meta, items }
 *     base   – what the editor thinks the file holds now (layoutKey); if the file changed on disk
 *              since (git pull, a hand edit) the save is refused with 409 so nothing is overwritten by accident
 *
 * The layout is checked with the same validateLayout() as `npm run validate`; any error refuses the save.
 * `apply: 'serve'` means Vite only runs this plugin for `npm run dev`. It is never part of `npm run build`.
 */
import { readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs';

export const SAVE_PATH = '/__layout-editor/save';
const MAX_BODY = 2 * 1024 * 1024; // bytes; the real file is well under 100 KB

/**
 * Decide what a save request should do. Pure (no disk, no server), so scripts/layout-save.test.mjs can test it.
 *   body        – the parsed request body
 *   currentText – the file's text on disk right now
 *   deps        – { validateLayout, normalizeLayout, layoutKey, machineIds, base, knownZones } (from src/layoutSchema.js etc.)
 * Returns { status, reply, text? }; text is what to write, only when status is 200.
 */
export function checkSave(body, currentText, { validateLayout, normalizeLayout, layoutKey, machineIds, base, knownZones }) {
  const layout = body?.layout;
  if (!layout || typeof layout !== 'object' || Array.isArray(layout) || !layout.meta) {
    return { status: 400, reply: { errors: ['Request must include "layout": { meta, items }.'] } };
  }
  const result = validateLayout(layout, { machineIds, base, knownZones });
  if (result.errors.length > 0) return { status: 422, reply: { errors: result.errors } };

  if (typeof body.base === 'string') {
    let current;
    try {
      current = normalizeLayout(JSON.parse(currentText));
    } catch {
      current = null; // an unreadable file on disk can't be "lost", so let the save fix it
    }
    if (current && layoutKey(current.items, current.meta.source ?? 'sketch') !== body.base) {
      return {
        status: 409,
        reply: { errors: ['The layout file changed on disk since the editor loaded it (git pull or a hand edit?). Reload the page to pick up the new file. Your edits are kept as a recovered draft.'] },
      };
    }
  }
  return { status: 200, reply: { warnings: result.warnings }, text: JSON.stringify(layout, null, 2) + '\n' };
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
          const file = new URL(`layout-${level}.json`, dataDir);
          if (!/^[a-z0-9-]+$/.test(level) || !existsSync(file)) return send(400, { errors: [`No src/data/layout-${level}.json.`] });

          // Load these through Vite each time, so edits to gymData.js / legend.js count without a restart.
          const { validateLayout, normalizeLayout, layoutKey } = await server.ssrLoadModule('/src/layoutSchema.js');
          const { MACHINES } = await server.ssrLoadModule('/src/data/gymData.js');
          const { KNOWN_ZONES } = await server.ssrLoadModule('/src/legend.js');
          const baseFile = new URL(`base-${level}.json`, dataDir);
          const base = existsSync(baseFile) ? JSON.parse(readFileSync(baseFile, 'utf8')) : null;

          const result = checkSave(body, readFileSync(file, 'utf8'), {
            validateLayout,
            normalizeLayout,
            layoutKey,
            machineIds: MACHINES.map((m) => m.id),
            base,
            knownZones: KNOWN_ZONES,
          });
          if (result.text) {
            // Write a temp file, then swap it in, so a crash mid-write can't leave a half-written layout.
            const temp = new URL(`.layout-${level}.json.saving`, dataDir);
            writeFileSync(temp, result.text);
            renameSync(temp, file);
            server.config.logger.info(`[layout editor] saved src/data/layout-${level}.json`, { timestamp: true });
          }
          send(result.status, result.reply);
        } catch (err) {
          send(500, { errors: [`Save failed: ${err.message}`] });
        }
      });
    },
  };
}
