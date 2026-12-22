/**
 * Checks src/data/machines.json (machine info), then every src/data/layout-<level>.json against its
 * base-<level>.json and the machine ids in machines.json.
 * Runs automatically before `npm run build` (the "prebuild" script) and by hand with `npm run validate`.
 * Errors stop the build; warnings are printed but don't.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { validateLayout, validateBase } from '../src/layoutSchema.js';
import { validateMachines } from '../src/machineSchema.js';

const DATA = new URL('../src/data/', import.meta.url);

function readJson(name) {
  try {
    return JSON.parse(readFileSync(new URL(name, DATA), 'utf8'));
  } catch (err) {
    return { parseError: `src/data/${name} is not valid JSON: ${err.message}` };
  }
}

let errorCount = 0;

function report(title, errors, warnings) {
  console.log(`\n${title} · ${errors.length} error(s) · ${warnings.length} warning(s)`);
  errors.forEach((e) => console.log(`  ✖ ${e}`));
  warnings.forEach((w) => console.log(`  ⚠ ${w}`));
  errorCount += errors.length;
}

// Machine info first: the layouts' machineId links are checked against it.
const machineData = readJson('machines.json');
const machineCheck = machineData.parseError ? { errors: [machineData.parseError], warnings: [] } : validateMachines(machineData);
const machineIds = (machineData.machines ?? []).map((m) => m?.id);
report(`machines.json: ${machineIds.length} machines`, machineCheck.errors, machineCheck.warnings);

// Photo files: every photo a machine lists must exist (both sizes); files no machine lists are reported.
const PHOTOS = new URL('../public/machines/', import.meta.url);
const photoFiles = existsSync(PHOTOS) ? readdirSync(PHOTOS).filter((f) => f.endsWith('.webp')) : [];
const listedPhotos = new Set();
const photoErrors = [];
for (const m of machineData.machines ?? []) {
  for (const p of m.photos ?? []) {
    for (const name of [`${p.file}.webp`, `${p.file}-sm.webp`]) {
      listedPhotos.add(name);
      if (!photoFiles.includes(name)) photoErrors.push(`Machine ${m.id}: public/machines/${name} is missing.`);
    }
  }
}
const unusedPhotos = photoFiles.filter((f) => !listedPhotos.has(f)).map((f) => `public/machines/${f} isn't used by any machine. Delete it if you don't need it.`);
report(`public/machines: ${photoFiles.length} photo files`, photoErrors, unusedPhotos);
const layoutFiles = readdirSync(DATA).filter((f) => /^layout-.+\.json$/.test(f)).sort();

for (const file of layoutFiles) {
  const level = file.replace(/^layout-|\.json$/g, '');
  const baseFile = `base-${level}.json`;
  const errors = [];
  const warnings = [];

  const layout = readJson(file);
  const base = existsSync(new URL(baseFile, DATA)) ? readJson(baseFile) : null;
  if (!base) errors.push(`missing src/data/${baseFile} (every layout needs a base map).`);

  for (const data of [layout, base]) if (data?.parseError) errors.push(data.parseError);
  if (base && !base.parseError) {
    const b = validateBase(base);
    errors.push(...b.errors.map((e) => `${baseFile}: ${e}`));
    warnings.push(...b.warnings.map((w) => `${baseFile}: ${w}`));
  }
  if (!layout.parseError) {
    const r = validateLayout(layout, { machineIds, base: base?.parseError ? null : base });
    errors.push(...r.errors);
    warnings.push(...r.warnings);
  }

  const count = Array.isArray(layout) ? layout.length : layout.items?.length ?? 0;
  report(`${file}: ${count} items`, errors, warnings);
}

if (errorCount > 0) {
  console.log(`\nData check failed with ${errorCount} error(s). Fix them, then run \`npm run validate\` again.\n`);
  process.exit(1);
}
console.log('\nData check passed (machines + layouts).\n');
