// Tests for machine photos: the upload checks (scripts/layout-save-plugin.mjs) and sizes (src/photos.js). Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPhoto, webpChunks, PHOTO_LIMITS } from './layout-save-plugin.mjs';
import { fitSize, photoUrl } from '../src/photos.js';

/** A minimal WebP file with the given chunks (contents are padding; only the container is checked). */
function webp(...chunkNames) {
  const chunks = chunkNames.map((name) => Buffer.concat([Buffer.from(name, 'ascii'), Buffer.from([4, 0, 0, 0]), Buffer.alloc(4)]));
  const body = Buffer.concat([Buffer.from('WEBP', 'ascii'), ...chunks]);
  const size = Buffer.alloc(4);
  size.writeUInt32LE(body.length);
  return Buffer.concat([Buffer.from('RIFF', 'ascii'), size, body]);
}
const b64 = (buffer) => buffer.toString('base64');
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0]);

test('webpChunks reads the container, and rejects other formats', () => {
  assert.deepEqual(webpChunks(webp('VP8 ')), ['VP8 ']);
  assert.deepEqual(webpChunks(webp('VP8X', 'VP8 ', 'EXIF')), ['VP8X', 'VP8 ', 'EXIF']);
  assert.equal(webpChunks(jpeg), null);
});

test('a clean WebP photo is saved as two files named after the machine and the image', () => {
  const r = checkPhoto({ machineId: 'leg-press', large: b64(webp('VP8 ')), small: b64(webp('VP8L')) });
  assert.equal(r.status, 200);
  assert.match(r.reply.file, /^leg-press-[0-9a-f]{8}$/);
  assert.deepEqual(r.writes.map((w) => w.name), [`${r.reply.file}.webp`, `${r.reply.file}-sm.webp`]);
  // the same image gets the same name, so adding it twice doesn't pile up copies
  assert.equal(checkPhoto({ machineId: 'leg-press', large: b64(webp('VP8 ')), small: b64(webp('VP8L')) }).reply.file, r.reply.file);
});

test('photos with EXIF / XMP metadata (GPS, camera) are refused', () => {
  for (const meta of ['EXIF', 'XMP ']) {
    const r = checkPhoto({ machineId: 'leg-press', large: b64(webp('VP8X', 'VP8 ', meta)), small: b64(webp('VP8 ')) });
    assert.equal(r.status, 422, meta);
    assert.equal(r.writes, undefined);
  }
});

test('photo uploads: bad machine id, not WebP, too big', () => {
  assert.equal(checkPhoto({ machineId: '../x', large: b64(webp('VP8 ')), small: b64(webp('VP8 ')) }).status, 400);
  assert.equal(checkPhoto({ machineId: 'x', large: b64(jpeg), small: b64(webp('VP8 ')) }).status, 422);
  const huge = Buffer.concat([webp('VP8 '), Buffer.alloc(PHOTO_LIMITS.small)]);
  assert.equal(checkPhoto({ machineId: 'x', large: b64(webp('VP8 ')), small: b64(huge) }).status, 413);
});

test('fitSize shrinks the longest side to the limit, never enlarges', () => {
  assert.deepEqual(fitSize(4032, 3024, 2000), { width: 2000, height: 1500 });
  assert.deepEqual(fitSize(3024, 4032, 800), { width: 600, height: 800 });
  assert.deepEqual(fitSize(640, 480, 2000), { width: 640, height: 480 });
});

test('photoUrl points at public/machines (large and small)', () => {
  assert.equal(photoUrl('leg-press-1a2b3c4d'), '/machines/leg-press-1a2b3c4d.webp');
  assert.equal(photoUrl('leg-press-1a2b3c4d', 'small'), '/machines/leg-press-1a2b3c4d-sm.webp');
});
