import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS, CREATE, MAX_PINS, STARTS, botActions, cleanPins, defaults, findActions, linkOf, resolve, standing, withPins, type ActionKey, type Facts, type Start } from '../src/lib/quick-actions.ts';
import { createHtml, homeHtml, lineHtml } from '../src/lib/quick-actions-html.ts';
import { startFor } from '../src/lib/quick-start.ts';
import { softPlace } from '../src/lib/soft-place.ts';
import { toInt16, wavHeader } from '../src/lib/wav.ts';
import { existsSync } from 'node:fs';

const all: Facts = { confirmed: true, published: true, profile: true, feed: true, sounds: true, services: true, sessions: true, remote: true, shareable: 2, studios: 1 };

test('each action is named once, described, and goes to a page that exists', () => {
  assert.equal(new Set(ACTIONS.map((a) => a.key)).size, ACTIONS.length);
  assert.equal(new Set(ACTIONS.map((a) => a.name)).size, ACTIONS.length);
  for (const a of ACTIONS) {
    assert.ok(a.line && a.line.length < 60 && !/soon/i.test(a.line + a.name), a.key);
    const p = 'src/pages' + a.link.split('?')[0];
    assert.ok(existsSync(p + '.astro') || existsSync(p + '/index.astro'), a.link);
  }
});

test('what this build or this member cannot do is never listed as possible', () => {
  const s = resolve(null, 'none', { ...all, services: false, studios: 0, feed: false, sounds: false });
  const shown = [...s.pins, ...s.rest, ...s.steps.map((x) => x.key)];
  for (const k of ['opportunity', 'studio', 'post', 'share', 'sound', 'idea', 'feedback'] as ActionKey[]) assert.ok(!shown.includes(k), k);
});

test('one step away says which step', () => {
  const s = resolve(null, 'none', { ...all, confirmed: false, published: false });
  assert.ok(s.steps.every((x) => x.why && x.href.startsWith('/')));
  assert.equal((standing('session', { ...all, confirmed: false }) as { href: string }).href, '/verify-email');
  assert.equal((standing('session', { ...all, published: false }) as { href: string }).href, '/start');
  assert.equal(standing('sound', { ...all, published: false }), 'on');
  assert.notEqual(standing('share', { ...all, shareable: 0 }), 'on');
});

test('every start fills four places, even when some of its actions are not possible', () => {
  for (const k of Object.keys(STARTS) as Start[]) {
    assert.deepEqual(defaults(k, all), [...STARTS[k]]);
    assert.equal(defaults(k, { ...all, services: false, sounds: false }).length, MAX_PINS, k);
  }
});

test('the start follows what they do', () => {
  assert.equal(startFor('vocalist'), 'voice'); assert.equal(startFor('producer'), 'producer');
  assert.equal(startFor(null), 'none'); assert.equal(startFor('not-a-specialty'), 'none');
  assert.equal(startFor('photographer'), 'visual');
});

test('a saved list is made safe, and an action that stops working gives its place back later', () => {
  assert.deepEqual(cleanPins(['post', 'post', 'constructor', 7, 'work', 'idea', 'sound', 'people']), ['post', 'work', 'idea', 'sound']);
  assert.equal(cleanPins('post'), null); assert.deepEqual(cleanPins([]), []);
  const saved: ActionKey[] = ['studio', 'post'];
  assert.deepEqual(resolve(saved, 'music', { ...all, studios: 0 }).pins, ['post']);
  assert.deepEqual(resolve(saved, 'music', all).pins, saved);
  assert.deepEqual(resolve([], 'music', all).pins, []); assert.equal(homeHtml(resolve([], 'music', all)), '');
});

test('changing pins on the page matches what the server works out', () => {
  const s = resolve(null, 'voice', all);
  assert.deepEqual(withPins(s, ['work', 'post']), resolve(['work', 'post'], 'voice', all));
  assert.deepEqual(withPins(withPins(s, ['work']), null), s);
});

test('search finds an action by its name or by what people call it', () => {
  const s = resolve(null, 'none', all), top = (q: string) => findActions(q, s)[0];
  assert.equal(top('start'), 'session'); assert.equal(top('upl'), 'sound'); assert.equal(top('voice memo'), 'idea'); assert.equal(top('book'), 'studio');
  assert.deepEqual(findActions('a', s), []); assert.deepEqual(findActions('zzz', s), []); assert.deepEqual(findActions('start zebra', s), []);
  assert.ok(!findActions('studio', resolve(null, 'none', { ...all, studios: 0 })).includes('studio'));
});

test('Start session begins private, and in person where Discord is off', () => {
  assert.match(linkOf('session', { remote: true }), /private=1/); assert.match(linkOf('session', { remote: false }), /kind=place.*private=1/);
});

test('the bot gets addresses for eligible actions only, and never the recorder', () => {
  const s = resolve(['idea', 'work'], 'none', { ...all, services: false }), b = botActions(s, 'https://opuscollect.net/', 25);
  assert.equal(b[0]!.key, 'work'); assert.ok(b.every((x) => x.url.startsWith('https://opuscollect.net/') && x.key !== 'idea' && x.key !== 'opportunity'));
  assert.equal(botActions(s, 'https://x').length, 5); // a Discord row holds five buttons
});

test('Create is the same five, in the same order, whatever is pinned', () => {
  assert.deepEqual([...CREATE], ['session', 'idea', 'sound', 'post', 'work']);
  assert.deepEqual([...createHtml().matchAll(/data-qa="(\w+)"/g)].map((m) => m[1]), [...CREATE]);
  assert.deepEqual([...createHtml().matchAll(/<span>([^<]+)</g)].map((m) => m[1]), ['Start session', 'Record idea', 'Upload sound', 'Create post', 'Add work']);
});

test('Home on one column holds the pins once, then the way to change them, and nothing when none are pinned', () => {
  const s = resolve(null, 'none', all), html = lineHtml(s);
  assert.equal(html.match(/data-qa="/g)!.length, s.pins.length); assert.match(html, /data-qa-edit/); assert.equal(lineHtml({ ...s, pins: [] }), '');
});

test('the pages an action leaves the sheet for: Home, Search and Studios change in place, making something loads', () => {
  for (const p of ['/account/world', '/search', '/studios']) assert.ok(softPlace(p), p);
  for (const p of ['/sounds/new', '/works/add', '/sessions/new']) assert.ok(!softPlace(p), p);
});

test('a recording is a readable WAV', () => {
  const v = new DataView(wavHeader(480, 48_000));
  assert.equal(v.getUint32(24, true), 48_000); assert.equal(v.getUint32(40, true), 960); assert.equal(v.getUint32(4, true), 996);
  assert.deepEqual([...toInt16(new Float32Array([0, 1, -1, 2]))], [0, 32767, -32768, 32767]);
});
