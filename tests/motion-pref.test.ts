import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { MOTION_CHOICES, resolveMotion } from '../src/lib/motion.ts';

test('the member’s own choice wins over the device, both ways', () => {
  for (const os of [true, false]) {
    assert.equal(resolveMotion('fluid', os), 'fluid');
    assert.equal(resolveMotion('reduced', os), 'reduced');
    assert.equal(resolveMotion('off', os), 'off');
  }
  assert.equal(resolveMotion('auto', true), 'reduced');
  assert.equal(resolveMotion('auto', false), 'fluid');
});

test('four choices, System default first', () => {
  assert.deepEqual(MOTION_CHOICES.map((c) => c.label), ['System default', 'Full motion', 'Reduced motion', 'No motion']);
});

/** Only the setting itself may ask the device. Everything else reads the setting, or a member's choice would miss it. */
const OWNERS = ['src/lib/motion.ts', 'src/scripts/motion-control.ts', 'src/layouts/BaseLayout.astro', 'src/scripts/legacy-site.js', 'src/components/entrance/Entrance.astro'];
const files = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? files(p) : /\.(css|astro|ts|js)$/.test(f) ? [p] : []; });
test('nothing asks the device about motion except the setting', () => {
  const bad = files('src').filter((f) => !OWNERS.includes(f) && !/\/lab\//.test(f) && /prefers-reduced-motion/.test(readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')));
  assert.deepEqual(bad, []);
});
test('a scroll started by a script reads the setting', () => {
  const bad = files('src').filter((f) => !/\/lab\/|legacy-site|lib\/motion\.ts/.test(f) && /behavior: *'smooth'/.test(readFileSync(f, 'utf8')));
  assert.deepEqual(bad, []);
});
