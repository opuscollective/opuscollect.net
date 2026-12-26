import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIGHTS, sayTile } from '../src/lib/say-tile.ts';

test('the shorter the thought, the larger it stands', () => {
  const step = (s: string) => sayTile(s, 'a').step;
  assert.equal(step('New era.'), 'xl');
  assert.equal(step('Still the best take is the first one.'), 'l');
  assert.equal(step('x '.repeat(50)), 'm');
  assert.equal(step('word '.repeat(40)), 's');
  assert.equal(step('word '.repeat(80)), 'xs');
});
test('a long word steps down instead of breaking', () => {
  assert.equal(sayTile('Birmingham.', 'a').step, 'l');
  assert.equal(sayTile('Supercalifragilistic', 'a').step, 'm');
});
test('an announcement keeps its first line as a lead', () => {
  const s = sayTile('Studio night\n\nThursday at eight, bring whatever you have not finished yet.', 'a');
  assert.equal(s.lead, 'Studio night'); assert.match(s.rest, /^Thursday/); assert.equal(s.step, 'm');
  assert.equal(sayTile('One line\nshort', 'a').lead, '');
  assert.equal(sayTile('y'.repeat(80) + '\n' + 'z '.repeat(30), 'a').lead, '');
});
test('a link is said by its site, and nothing else is changed', () => {
  assert.equal(sayTile('Out now https://www.example.com/a/b?c=1', 'a').rest, 'Out now example.com');
  assert.ok(sayTile('w '.repeat(900), 'a').rest.length < 430);
});
test('the light belongs to the post', () => {
  assert.equal(sayTile('a', 'one').light, sayTile('b', 'one').light);
  const all = new Set(Array.from({ length: 60 }, (_, i) => sayTile('a', 'post' + i).light));
  assert.equal(all.size, LIGHTS);
});
