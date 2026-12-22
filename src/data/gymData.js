/**
 * ============================================================
 *  GYM DATA — what each machine is (muscles, how-to)
 * ============================================================
 *
 * WHERE things are does not live here. Positions are in src/data/layout-<level>.json (feet, edited
 * with the dev-only ?edit=1 editor); a layout item points at a machine in machines.json via `machineId`.
 *
 * DDFC (Dottie Dorion Fitness Center), 2nd floor of the UNF Student Wellness Complex (Building 61).
 * Content built from PUBLIC sources; the research notes and links are in docs/machine-sources.md
 * and docs/unf-draft-findings.md (not shown in the app).
 *
 * The machine info itself lives in src/data/machines.json, so the dev-only editor can save it:
 *   zones:    [{ id, name }]  (names shown in the list and panel)
 *   machines: [{ id, name, short, zone, muscles: { primary, secondary }, steps, tips }]
 * This file re-exports them as ZONES and MACHINES, and keeps FACILITY (rarely edited).
 */
import machineData from './machines.json' with { type: 'json' };

export const FACILITY = {
  name: 'Dottie Dorion Fitness Center',
  building: 'Student Wellness Complex (Bldg 61)',
  campus: 'University of North Florida',
  isDraft: true,
  feedbackUrl:
    'https://github.com/zacharyflechas/unf-gym-map/issues/new?title=Layout%20correction&body=What%20is%20wrong%20or%20missing%3F%0A%0AWhere%20is%20it%20actually%3F',
};

export const ZONES = machineData.zones;
export const MACHINES = machineData.machines;
