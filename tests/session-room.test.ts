import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROOM_MAX, plainName, roomChanges, roomNews, spotsOf, waitWords, andList, botMissing, botPermissions, discordProblem, liveFor, maskMark, maySeeActivity, presenceLabel, roomState, voiceFlags, type SessionMark } from '../src/lib/session-room.ts';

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

// ---- the host's controls (2026-12-25) ----
const facts = { title: 'Late Night', spots: 5, locked: false, own: true, priv: false, plain: false };
const same = (t: string) => t;

test('a change made in Discord is followed: name, size and lock', () => {
  assert.deepEqual(roomChanges(facts, { name: 'Late Night', limit: 6, locked: false }, same), {});
  assert.deepEqual(roomChanges(facts, { name: 'New Name', limit: 8, locked: true }, same), { title: 'New Name', spots: 7, locked: true });
});
test('a private room never opens from Discord, and its cover name never becomes the title', () => {
  assert.deepEqual(roomChanges({ ...facts, priv: true, locked: true }, { name: 'Late Night', limit: 6, locked: false }, same), {});
  assert.deepEqual(roomChanges({ ...facts, plain: true }, { name: 'Private Session', limit: 6, locked: false }, same), {});
});
test('a channel someone else made keeps its own name and size', () => {
  assert.deepEqual(roomChanges({ ...facts, own: false }, { name: 'General', limit: 0, locked: false }, same), {});
  // A channel closed by the server's own team is not this Session's lock; Opus's own lock, opened there, is over.
  assert.deepEqual(roomChanges({ ...facts, own: false }, { name: 'Staff', limit: 0, locked: true }, same), {});
  assert.deepEqual(roomChanges({ ...facts, own: false, locked: true }, { name: 'General', limit: 0, locked: false }, same), { locked: false });
});
test('Discord sizes become spots, with no limit read as the most Opus holds', () => {
  assert.equal(spotsOf(6), 5); assert.equal(spotsOf(0), ROOM_MAX - 1); assert.equal(spotsOf(99), ROOM_MAX - 1); assert.equal(spotsOf(1), 1);
});
test('a name in a bot message can’t ping, format or link', () => {
  const bad = plainName('@everyone **Bo\ngo** [x](https://evil.example) <@123> discord.gg/abc');
  assert.ok(!/[@*[\]()<>\n]|https?:|discord\.gg/i.test(bad), bad);
  assert.equal(plainName('  '), 'The host'); assert.ok(plainName('x'.repeat(200)).length <= 40);
});
test('the bot’s four lines', () => {
  assert.equal(roomNews('Bogo', { do: 'lock' }), '🔒 Bogo locked the session.');
  assert.equal(roomNews('Bogo', { do: 'unlock' }), '🔓 Bogo unlocked the session.');
  assert.equal(roomNews('Bogo', { do: 'size', to: 6 }), '👥 Session capacity changed to 6.');
  assert.equal(roomNews('Bogo', { do: 'host', to: 'Meadow' }), '🎙️ Bogo transferred host to Meadow.');
});
test('Discord’s wait in words', () => { assert.equal(waitWords(10), 'a few seconds'); assert.equal(waitWords(60), 'a minute'); assert.equal(waitWords(421), '8 minutes'); });
