import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collageRows, ratioOf, DEFAULT_RATIO } from '../src/lib/collage.ts';
import { imageSize } from '../src/lib/image-size.ts';

const flat = (rows: number[][]) => rows.flat();

test('every picture appears once, in order', () => {
  for (let n = 0; n <= 24; n++) {
    const ratios = Array.from({ length: n }, (_, i) => [1.5, 0.67, 1, 1.78, 0.8][i % 5]!);
    assert.deepEqual(flat(collageRows(ratios, 3)), Array.from({ length: n }, (_, i) => i));
  }
});

test('no lone narrow picture when there are several', () => {
  for (let n = 2; n <= 24; n++) {
    const ratios = Array.from({ length: n }, (_, i) => (i % 2 ? 0.67 : 1.5));
    for (const row of collageRows(ratios, 3)) if (row.length === 1) assert.ok(ratios[row[0]!]! >= 1.6, `n=${n}`);
  }
});

test('rows stay close to the target shape', () => {
  const ratios = [1.5, 1.5, 0.67, 0.67, 1, 1.5, 1.78, 0.75, 1];
  for (const row of collageRows(ratios, 3)) {
    const sum = row.reduce((s, i) => s + ratios[i]!, 0);
    assert.ok(sum > 1.4 && sum < 5.5, String(sum));
  }
});

test('phones get fewer per row', () => {
  const ratios = Array(6).fill(1.5);
  assert.ok(collageRows(ratios, 1.6).every((r) => r.length <= 2));
});

test('a single picture is one row; bad ratios fall back', () => {
  assert.deepEqual(collageRows([0.5], 3), [[0]]);
  assert.equal(ratioOf(null), DEFAULT_RATIO);
  assert.equal(ratioOf({ w: 3000, h: 2000 }), 1.5);
});

test('reads JPEG, PNG and WebP sizes', () => {
  const png = new Uint8Array(32); png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0x07, 0xd0, 0, 0, 0x05, 0x35]);
  assert.deepEqual(imageSize(png), { w: 2000, h: 1333 });
  // JPEG: SOI, an APP0 segment of length 16, then SOF0 with height 1500 and width 1000.
  const jpg = new Uint8Array(40); jpg.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]); jpg.set([0xff, 0xc0, 0x00, 0x11, 0x08, 0x05, 0xdc, 0x03, 0xe8], 20);
  assert.deepEqual(imageSize(jpg), { w: 1000, h: 1500 });
  const webp = new Uint8Array(32); webp.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x58]); webp.set([0xff, 0x07, 0x00, 0x2b, 0x02, 0x00], 24);
  assert.deepEqual(imageSize(webp), { w: 2048, h: 556 });
  assert.equal(imageSize(new Uint8Array(30)), null);
});
