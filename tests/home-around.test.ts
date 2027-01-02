import { test } from 'node:test';
import assert from 'node:assert/strict';
import { continueHtml, fresh, meetRowHtml, pickContinue, soundsHtml, type ContinueItem } from '../src/lib/home-around.ts';

const item = (key: string, kind: ContinueItem['kind'], at = 1): ContinueItem => ({ key, kind, title: key, line: '', href: '/x', at });
test('what would be lost comes first, then newest, three at most', () => {
  const list = [item('sound', 'sound', 9), item('old', 'session', 1), item('new', 'session', 5), item('rec', 'recording'), item('listen', 'listen')];
  assert.deepEqual(pickContinue(list).map((i) => i.key), ['rec', 'listen', 'new']);
});
test('put away stays away, and nothing is there twice', () => assert.deepEqual(pickContinue([item('a', 'sound'), item('a', 'sound'), item('b', 'sound')], ['b']).map((i) => i.key), ['a']));
test('nothing to say draws nothing, not a heading', () => { assert.equal(continueHtml([]), ''); assert.equal(meetRowHtml([], true), ''); assert.equal(soundsHtml([]), ''); });
test('no button for someone who may not connect yet, and no markup from a name', () => {
  const p = { handle: 'x', name: '<b>x</b>', photo: null, role: '', why: '', verified: false };
  assert.ok(!meetRowHtml([p], false).includes('data-meet="')); assert.ok(meetRowHtml([p], true).includes('data-meet="x"')); assert.ok(!meetRowHtml([p], true).includes('<b><b>x'));
});
test('nobody is offered twice in a visit', () => assert.deepEqual(fresh([1, 2, 3], String, new Set(['2'])), [1, 3]));
