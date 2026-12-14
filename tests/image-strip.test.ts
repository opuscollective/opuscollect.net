import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ImageFileError, stripJpeg, stripWebp } from '../src/lib/image-strip.ts';

const u8 = (...parts: (number[] | string)[]) => new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)));
const le32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
const chunk = (id: string, body: number[]) => [...[...id].map((c) => c.charCodeAt(0)), ...le32(body.length), ...body, ...(body.length & 1 ? [0] : [])];
const webp = (...chunks: number[][]) => { const body = chunks.flat(); return u8('RIFF', le32(4 + body.length), 'WEBP', body); };

test('webp: EXIF and XMP chunks are dropped, image data kept, flags cleared', () => {
  const vp8x = [0x0c, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const out = stripWebp(webp(chunk('VP8X', vp8x), chunk('EXIF', [1, 2, 3]), chunk('VP8 ', [9, 9, 9, 9]), chunk('XMP ', [7])));
  const s = String.fromCharCode(...out);
  assert.ok(!s.includes('EXIF') && !s.includes('XMP '));
  assert.ok(s.includes('VP8 '));
  assert.equal(out[20]! & 0x0c, 0);
  assert.equal(out[4]! | (out[5]! << 8), out.length - 8);
});

test('webp: a chunk size with the top bit set or running past the end is refused, never looped on', () => {
  // -8 as a signed size made the reader stand still forever before the fix.
  const bad = u8('RIFF', le32(20), 'WEBP', 'EXIF', [0xf8, 0xff, 0xff, 0xff], [0, 0, 0, 0]);
  assert.throws(() => stripWebp(bad), ImageFileError);
  const huge = u8('RIFF', le32(20), 'WEBP', 'VP8 ', le32(1000), [1, 2, 3, 4]);
  assert.throws(() => stripWebp(huge), ImageFileError);
});

test('webp: a missing pad byte at the very end is tolerated', () => {
  const body = [...'VP8 '].map((c) => c.charCodeAt(0)).concat(le32(3), [1, 2, 3]);
  const out = stripWebp(u8('RIFF', le32(4 + body.length), 'WEBP', body));
  assert.equal(out.length, 12 + body.length);
});

test('jpeg: APPn and comments are dropped, the scan is kept', () => {
  const app1 = [0xff, 0xe1, 0, 6, 0x45, 0x78, 0x69, 0x66]; // "Exif"
  const com = [0xff, 0xfe, 0, 4, 0x68, 0x69];
  const dqt = [0xff, 0xdb, 0, 4, 1, 2];
  const sos = [0xff, 0xda, 0, 2, 5, 5, 0xff, 0xd9];
  const out = stripJpeg(u8([0xff, 0xd8], app1, com, dqt, sos));
  assert.deepEqual([...out], [0xff, 0xd8, ...dqt, ...sos]);
});

test('jpeg: a damaged segment length is refused', () => {
  assert.throws(() => stripJpeg(u8([0xff, 0xd8, 0xff, 0xe1, 0, 0, 0, 0])), ImageFileError);
  assert.throws(() => stripJpeg(u8([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 0, 0])), ImageFileError);
  assert.throws(() => stripJpeg(u8([0x89, 0x50, 0x4e, 0x47])), ImageFileError);
});
