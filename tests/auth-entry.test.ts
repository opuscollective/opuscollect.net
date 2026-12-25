import test from 'node:test';
import assert from 'node:assert/strict';
import { discordFirst, entryFor, inviteState } from '../src/lib/auth-entry.ts';

test('the line under the card follows the access policy', () => {
  assert.equal(entryFor({ gated: true }).label, 'Request early access');
  assert.equal(entryFor({ gated: true }).href, '/sign-up?ask=1');
  assert.equal(entryFor({ gated: true, holdsInvite: true }).label, 'Claim your invitation');
  assert.equal(entryFor({ gated: false }).label, 'Create an account');
  assert.equal(entryFor({ gated: false, holdsInvite: true }).label, 'Create an account');
  assert.equal(entryFor({ gated: false, next: '/world?x=1' }).href, '/sign-up?next=%2Fworld%3Fx%3D1');
  assert.equal(entryFor({ gated: true, groupInvite: 'abcdefgh' }).href, '/sign-up?invite=abcdefgh&join=1');
});

test('an invitation says why it does not work', () => {
  const i = { live: false, revoked: false, uses: 0, maxUses: 1, expiresAt: null as number | null };
  assert.equal(inviteState(null), 'unknown');
  assert.equal(inviteState({ ...i, live: true }), 'live');
  assert.equal(inviteState({ ...i, uses: 1 }), 'used');
  assert.equal(inviteState({ ...i, expiresAt: 5 }, 10), 'expired');
  assert.equal(inviteState({ ...i, revoked: true, uses: 1 }), 'ended');
});

test('Discord comes first only for people who came through Discord', () => {
  assert.equal(discordFirst({}), false);
  assert.equal(discordFirst({ from: 'discord' }), true);
  assert.equal(discordFirst({ from: 'elsewhere' }), false);
  assert.equal(discordFirst({ remembered: 'discord' }), true);
  assert.equal(discordFirst({ referrer: 'https://discord.com/channels/1' }), true);
  assert.equal(discordFirst({ referrer: 'https://notdiscord.com/' }), false);
  assert.equal(discordFirst({ referrer: 'https://discord.com/oauth2', note: 'Cancelled' }), false);
  assert.equal(discordFirst({ referrer: 'nonsense' }), false);
});
