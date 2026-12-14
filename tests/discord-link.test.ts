import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safeNext, roomName, roomUntil, inviteUrl, confirmedEmail, discordLoginPlan, linkTaken } from '../src/lib/discord-link.ts';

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

test('only an email Discord says is verified counts', () => {
  assert.equal(confirmedEmail({ email: ' Ana@Example.COM ', verified: true }), 'ana@example.com');
  assert.equal(confirmedEmail({ email: 'ana@example.com', verified: false }), '');
  assert.equal(confirmedEmail({ email: 'ana@example.com' }), '');
  assert.equal(confirmedEmail({ email: 'ana@example.com', verified: 'true' }), '');
  assert.equal(confirmedEmail({ email: null, verified: true }), '');
  assert.equal(confirmedEmail({ email: 'not an email', verified: true }), '');
});

test('Continue with Discord: the connected account signs in first', () => {
  assert.deepEqual(discordLoginPlan({ linkedAccount: true, email: '', account: null, discordId: '1', consent: false }), { kind: 'linked' });
});

test('Continue with Discord: no confirmed email makes nothing', () => {
  assert.deepEqual(discordLoginPlan({ linkedAccount: false, email: '', account: null, discordId: '1', consent: true }), { kind: 'refuse', reason: 'no-email' });
});

test('Continue with Discord: an existing account by email is linked, unconfirmed ones are taken over', () => {
  assert.deepEqual(discordLoginPlan({ linkedAccount: false, email: 'a@b.co', account: { verified: true, discordId: null }, discordId: '1', consent: false }), { kind: 'existing', takeover: false });
  assert.deepEqual(discordLoginPlan({ linkedAccount: false, email: 'a@b.co', account: { verified: false, discordId: null }, discordId: '1', consent: false }), { kind: 'existing', takeover: true });
  assert.deepEqual(discordLoginPlan({ linkedAccount: false, email: 'a@b.co', account: { verified: true, discordId: '1' }, discordId: '1', consent: false }), { kind: 'existing', takeover: false });
});

test('Continue with Discord: one Discord per account, never a second one by email', () => {
  assert.deepEqual(discordLoginPlan({ linkedAccount: false, email: 'a@b.co', account: { verified: true, discordId: '2' }, discordId: '1', consent: true }), { kind: 'refuse', reason: 'other-discord' });
});

test('Continue with Discord: a new account needs the 18+ and terms yes', () => {
  assert.deepEqual(discordLoginPlan({ linkedAccount: false, email: 'a@b.co', account: null, discordId: '1', consent: false }), { kind: 'refuse', reason: 'consent' });
  assert.deepEqual(discordLoginPlan({ linkedAccount: false, email: 'a@b.co', account: null, discordId: '1', consent: true }), { kind: 'create' });
});

test('connecting: a Discord held by another living account is refused, a stale or own link is not', () => {
  assert.equal(linkTaken('u2', true, 'u1'), true);
  assert.equal(linkTaken('u2', false, 'u1'), false);
  assert.equal(linkTaken('u1', true, 'u1'), false);
  assert.equal(linkTaken(null, false, 'u1'), false);
});

test('withoutMember removes one account from the voice sweep list and keeps the rest in order', async () => {
  const { withoutMember } = await import('../src/lib/discord-link.ts');
  const all: [string, string][] = [['u1', 'd1'], ['u2', 'd2'], ['u3', 'd3']];
  assert.deepEqual(withoutMember(all, 'u2'), [['u1', 'd1'], ['u3', 'd3']]);
  assert.deepEqual(withoutMember(all, 'nobody'), all);
  assert.equal(all.length, 3);
});
