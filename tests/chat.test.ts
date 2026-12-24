import test from 'node:test';
import assert from 'node:assert/strict';
import { dayLabel, emojiOnly, inboxOrder, matches, parsePlace, pieces, pointerOf, previewLine, shapes, stamp, threadPath, wordsOf, type InboxRow } from '../src/lib/chat.ts';

const O = 'https://opuscollect.net';

test('addresses are read back the way they are written', () => {
  for (const ref of [{ kind: 'global', id: 'global' }, { kind: 'dm', id: 'abc123def' }, { kind: 'grp', id: 'grp-12345' }] as const) assert.deepEqual(parsePlace(threadPath(ref)), { view: 'thread', ref });
  assert.deepEqual(parsePlace('/messages/'), { view: 'inbox' });
  assert.deepEqual(parsePlace('/messages/requests'), { view: 'requests' });
  for (const p of ['/messages/a b', '/messages/g/', '/messages/x/y/z', '/messagesx', '/messages/../account']) assert.equal(parsePlace(p), null, p);
});

test('a preview never shows an address or an id', () => {
  assert.equal(previewLine(O + '/sessions/a1b2c3d4', false), 'Invited you to a Session');
  assert.equal(previewLine(O + '/sessions/a1b2c3d4', true), 'You shared a Session');
  assert.equal(previewLine(O + '/dre/sounds/late-night-a1b2c3d4?k=secret', true), 'You sent a sound');
  assert.equal(previewLine('https://example.com/x?y=1', false), 'Sent a link');
  assert.equal(previewLine('listen to this ' + O + '/r/abc', false), 'listen to this');
  assert.equal(previewLine('  hello\n there ', true), 'You: hello there');
  assert.equal(previewLine('hello', false, 'Dre Halston'), 'Dre: hello');
  assert.equal(previewLine('', true), '');
});

test('only Opus links become cards', () => {
  assert.equal(pointerOf('https://evil.example/sessions/abc'), null);
  assert.equal(pointerOf('https://opuscollect.net.evil.com/sessions/abc'), null);
  assert.equal(pointerOf(O + '/account'), null);
  assert.equal(pointerOf(O + '/sessions/new'), null);
  assert.deepEqual(pointerOf('see ' + O + '/bogo.'), { kind: 'profile', id: 'bogo', url: O + '/bogo' });
  assert.equal(wordsOf('come through ' + O + '/sessions/abc'), 'come through');
});

test('runs and days', () => {
  const d = new Date(2026, 11, 24, 10, 0).getTime();
  const s = shapes([{ at: d - 86_400_000, mine: true }, { at: d, mine: true }, { at: d + 1000, mine: true }, { at: d + 2000, mine: false }, { at: d + 600_000, mine: false }]);
  assert.deepEqual(s.map((x) => [x.day, x.first, x.last]), [[true, true, true], [true, true, false], [false, false, true], [false, true, true], [false, true, true]]);
});

test('times read naturally', () => {
  const t = new Date(2026, 11, 24, 15, 0).getTime();
  assert.equal(stamp(t - 5_000, t), 'now');
  assert.equal(stamp(t - 4 * 60_000, t), '4m');
  assert.equal(stamp(t - 2 * 3_600_000, t), '2h');
  assert.equal(stamp(t - 26 * 3_600_000, t), 'Yesterday');
  assert.equal(dayLabel(t, t), 'Today');
  assert.equal(dayLabel(t - 86_400_000, t), 'Yesterday');
});

test('emoji and links', () => {
  assert.equal(emojiOnly('🔥🔥'), true);
  assert.equal(emojiOnly('👨‍👩‍👧'), true);
  assert.equal(emojiOnly('🔥 yes'), false);
  assert.equal(emojiOnly('808'), false);
  assert.equal(emojiOnly('🔥🔥🔥🔥'), false);
  assert.deepEqual(pieces('go https://a.com/x. ok'), [{ text: 'go ' }, { text: 'a.com/x', href: 'https://a.com/x' }, { text: '. ok' }]);
  assert.deepEqual(pieces('javascript:alert(1)'), [{ text: 'javascript:alert(1)' }]);
});

test('order and search', () => {
  const r = (name: string, at: number, pinned = false) => ({ name, at, pinned }) as InboxRow;
  assert.deepEqual([r('a', 1), r('b', 3), r('c', 2, true)].sort(inboxOrder).map((x) => x.name), ['c', 'b', 'a']);
  assert.ok(matches('beyonce', 'Beyoncé Knowles', 'bey'));
  assert.ok(matches('@dre hal', 'Dre Halston', 'dre'));
  assert.ok(!matches('zed', 'Dre'));
});
