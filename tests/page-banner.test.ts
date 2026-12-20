import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanBannerY } from '../src/lib/banner.ts';

test('banner position is a whole number from 0 to 100, else 50', () => {
  for (const [v, want] of [[null, 50], ['', 50], [NaN, 50], [undefined, 50], ['x', 50], ['50%;background:url(x)', 50], [101, 100], [-5, 0], ['12.6', 13], [70, 70], [0, 0]] as const) {
    assert.equal(cleanBannerY(v), want, String(v));
  }
});
