/**
 * Runs after `npm run build` (the "postbuild" script): fails the build if any dev-only editor code
 * or the official plan image ended up in dist/. The editor carries the LAYOUT_EDITOR_MARKER string;
 * its save endpoint path (scripts/layout-save-plugin.mjs) must never be in the site either.
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const FORBIDDEN = ['LAYOUT_EDITOR_MARKER', '__layout-editor'];
const TEXT = /\.(html|js|mjs|css|json|map|txt|svg)$/i;

if (!existsSync(DIST)) {
  console.log('dist/ not found: run `npm run build` first.');
  process.exit(1);
}

const problems = [];
const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return walk(path);
    const rel = path.slice(DIST.length);
    // (machine photos are named after machines, so "plank-…" in machines/ is fine)
    if (/plan/i.test(entry.name) && !rel.startsWith('machines')) problems.push(`${rel}: looks like a floor-plan image (dev-assets/ must stay out of dist/).`);
    if (TEXT.test(entry.name)) {
      const text = readFileSync(path, 'utf8');
      for (const word of FORBIDDEN) if (text.includes(word)) problems.push(`${rel}: contains "${word}" (dev-only editor code).`);
    }
  });
walk(DIST);

if (problems.length) {
  console.log(`\ndist/ check failed:\n${problems.map((p) => `  ✖ ${p}`).join('\n')}\n`);
  process.exit(1);
}
console.log('dist/ check passed: no editor code or plan image in the build.');
