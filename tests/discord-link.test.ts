import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safeNext, roomName, roomUntil, inviteUrl } from '../src/lib/discord-link.ts';

test('after connecting, people only ever land on an Opus path', () => {
  assert.equal(safeNext('/sessions/abc123'), '/sessions/abc123');
  assert.equal(safeNext('/sessions/new?where=remote'), '/sessions/new?where=remote');
  for (const bad of ['//evil.example', 'https://evil.example', '/\\evil', '', null, '/a b', '/' + 'x'.repeat(300)]) assert.equal(safeNext(bad), '/account/discord');
});

test('a session title becomes a plain voice channel name', () => {
  assert.equal(roomName('  Late night   R&B writing  '), 'Late night R&B writing');
  assert.equal(roomName('@everyone #general `x`'), 'everyone general x');
  assert.equal(roomName('***'), 'Opus session');
  assert.equal(roomName('a'.repeat(200)).length, 90);
});

test('a voice channel outlives its session by an hour', () => {
  const h = 3_600_000;
  assert.equal(roomUntil(0, 2 * h), 3 * h);
  assert.equal(roomUntil(0, null), 7 * h);
  assert.equal(roomUntil(5 * h, 1 * h), 12 * h);
});

test('only a plain invite code becomes a link', () => {
  assert.equal(inviteUrl('QudUMNB5yP'), 'https://discord.gg/QudUMNB5yP');
  assert.equal(inviteUrl('a/b'), null);
  assert.equal(inviteUrl(undefined), null);
});
