/**
 * Machine photos: files in public/machines/, listed on a machine in machines.json as
 *   photos: [{ file, alt, width, height }]
 * Each photo is two WebP files: <file>.webp (large, for zooming in on placards) and <file>-sm.webp (the panel).
 * width / height are the large file's size, so the page can save the space before the image loads.
 */
export const PHOTO_MAX = { large: 2000, small: 800 }; // longest side, in pixels
export const PHOTO_FILE_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Scale (w, h) down so the longest side is at most `max` (never up). */
export function fitSize(width, height, max) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** URL of a photo file; size 'large' or 'small'. Works under the site's base path (GitHub Pages). */
export function photoUrl(file, size = 'large') {
  const base = import.meta.env?.BASE_URL ?? '/';
  return `${base}machines/${file}${size === 'small' ? '-sm' : ''}.webp`;
}
