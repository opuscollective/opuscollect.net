import { test } from 'node:test';
import assert from 'node:assert/strict';
import { andList, botMissing, botPermissions, discordProblem, liveFor, maskMark, maySeeActivity, presenceLabel, roomState, voiceFlags, type SessionMark } from '../src/lib/session-room.ts';

const G = '100';
const bit = (n: number) => String(1n << BigInt(n));

test('bot permissions: everyone role plus its own roles; administrator is everything', () => {
  const roles = [{ id: G, permissions: String((1n << 10n) | (1n << 20n)) }, { id: '7', permissions: String((1n << 4n) | 1n) }, { id: '8', permissions: bit(28) }];
  assert.deepEqual(botMissing(botPermissions(roles, ['7'], G)), ['Manage Roles', 'Move Members']);
  assert.deepEqual(botMissing(botPermissions(roles, ['7', '8'], G)), ['Move Members']);
  assert.deepEqual(botMissing(botPermissions([{ id: '9', permissions: bit(3) }], ['9'], G)), []);
  assert.deepEqual(botMissing(botPermissions([{ id: '9', permissions: 'x' }], ['9'], G)).length, 6);
});

test('a refusal from Discord is said in plain words', () => {
  assert.match(discordProblem(0), /didn’t answer/);
  assert.match(discordProblem(429), /busy/);
  assert.match(discordProblem(404, 10003), /no longer in Discord/);
  assert.match(discordProblem(403, 50013), /isn’t allowed/);
  assert.match(discordProblem(403, 60003), /two-step/);
  assert.match(discordProblem(502), /trouble/);
  assert.equal(andList(['A']), 'A');
  assert.equal(andList(['A', 'B']), 'A and B');
  assert.equal(andList(['A', 'B', 'C']), 'A, B and C');
});

test('who may see that a member is in a Session', () => {
  assert.equal(maySeeActivity('all', false, false), true);
  assert.equal(maySeeActivity('connections', false, false), false);
  assert.equal(maySeeActivity('connections', false, true), true);
  assert.equal(maySeeActivity('none', false, true), false);
  assert.equal(maySeeActivity('none', true, false), true);
});

test('a private Session tells an outsider nothing but that it is happening', () => {
  const m: SessionMark = { s: 'abc', t: 'Late Night Recording', n: 3, r: 1, h: 1, k: 1, p: 1 };
  const out = maskMark(m);
  assert.deepEqual(out, { s: '', t: '', n: 0, r: 1, h: 0, k: 0, p: 1 });
  assert.equal(JSON.stringify(out).includes('Late'), false);
  assert.equal(presenceLabel(out), 'In a private Session');
  assert.equal(presenceLabel(m), 'Hosting · Late Night Recording');
  assert.equal(presenceLabel({ t: 'Late Night Recording', h: 0, p: 0 }), 'In Session · Late Night Recording');
  assert.equal(roomState({ k: 1, p: 0 }), 'Locked');
  assert.equal(roomState({ k: 1, p: 1 }), 'Private');
  assert.equal(roomState({ k: 0, p: 0 }), 'Open');
});

test('running time and voice flags', () => {
  assert.equal(liveFor(0, 12 * 60_000), '12m');
  assert.equal(liveFor(0, 65 * 60_000), '1h 05m');
  assert.equal(liveFor(10, 0), '0m');
  assert.deepEqual(voiceFlags({ self_mute: true }), { muted: true, deaf: false });
  assert.deepEqual(voiceFlags({ deaf: true }), { muted: true, deaf: true });
  assert.deepEqual(voiceFlags({}), { muted: false, deaf: false });
});
