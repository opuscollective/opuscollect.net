import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveMotion, dur } from '../src/lib/motion.ts';
import { cityGuideHeader, nowLine, popWords } from '../src/lib/city-guide-html.ts';
import { CITY_GUIDES } from '../src/data/city-guides.ts';
import { PLACE_BY_ID } from '../src/data/places.ts';

test('motion: an explicit choice wins over the device setting', () => {
  assert.equal(resolveMotion('fluid', true), 'fluid');
  assert.equal(resolveMotion('off', false), 'off');
  assert.equal(resolveMotion('reduced', false), 'reduced');
});
test('motion: auto follows the device, and a struggling session stays reduced', () => {
  assert.equal(resolveMotion('auto', false), 'fluid');
  assert.equal(resolveMotion('auto', true), 'reduced');
  assert.equal(resolveMotion('auto', false, 'reduced'), 'reduced');
});
test('motion: durations scale by mode', () => {
  assert.equal(dur(400, 'fluid'), 400);
  assert.equal(dur(400, 'reduced'), 200);
  assert.equal(dur(400, 'off'), 0);
});
test('city guides: every entry points at a real metro and has a licensed, credited photo', () => {
  for (const g of Object.values(CITY_GUIDES)) {
    const p = PLACE_BY_ID.get(g.id);
    assert.ok(p && p.kind === 'metro', `${g.id} is a metro`);
    assert.equal(p!.name, g.name);
    if (g.photo) { assert.ok(g.photo.credit && g.photo.license && g.photo.licenseUrl.startsWith('https://')); assert.ok(g.photo.alt.length > 10); }
  }
});
test('city card: one Opus Population, never a count of people or residents, escaped text', () => {
  assert.deepEqual(popWords(1240), { n: '1,240', label: 'Opus Population', short: 'Opus Pop.' });
  assert.equal(popWords(0).n, '');
  assert.equal(nowLine({ online: 0, studios: 1 }), '1 studio');
  assert.equal(nowLine({ online: 3, studios: 2 }), '3 online · 2 studios');
  const html = cityGuideHeader({ name: '<b>', total: 0, musicians: 0, studios: 0, organizations: 0 }, { followId: 'us-al-birmingham' });
  assert.ok(!html.includes('<b>') && html.includes('&lt;b&gt;'));
  assert.ok(!/People|> Population/.test(html) && !html.includes('/account/invite'));
  assert.ok(html.includes('data-follow="us-al-birmingham"'));
});
