/**
 * DEV-ONLY: turn a photo file (JPEG, PNG, WebP from a phone or camera) into the two WebP files the site uses,
 * and send them to the dev server (scripts/layout-save-plugin.mjs → public/machines/).
 *
 * Redrawing the photo on a canvas and encoding it again keeps only the pixels: EXIF data (GPS location,
 * camera, time) is gone. The phone's "rotate" flag is applied first, so the photo stays upright.
 */
import { PHOTO_MAX, fitSize } from '../photos.js';

const PHOTO_PATH = '/__layout-editor/photo'; // must match PHOTO_PATH in scripts/layout-save-plugin.mjs
const QUALITY = { large: 0.82, small: 0.8 };

async function encode(bitmap, max, quality) {
  const { width, height } = fitSize(bitmap.width, bitmap.height, max);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, width, height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', quality));
  if (!blob || blob.type !== 'image/webp') throw new Error("This browser can't make WebP images. Use Chrome or Edge.");
  return { blob, width, height };
}

const toBase64 = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** Make both sizes of one photo, save them, and return the machines.json entry: { file, alt, width, height }. */
export async function uploadPhoto(machineId, file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error(`Couldn't read ${file.name}. iPhone HEIC photos need to be exported as JPEG first.`);
  }
  try {
    const large = await encode(bitmap, PHOTO_MAX.large, QUALITY.large);
    const small = await encode(bitmap, PHOTO_MAX.small, QUALITY.small);
    const res = await fetch(PHOTO_PATH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ machineId, large: await toBase64(large.blob), small: await toBase64(small.blob) }),
    });
    const reply = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(reply.errors?.join('\n') ?? `${res.status} ${res.statusText}`);
    return { file: reply.file, alt: '', width: large.width, height: large.height };
  } finally {
    bitmap.close();
  }
}
