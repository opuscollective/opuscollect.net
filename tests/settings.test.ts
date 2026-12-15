import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEGACY_ANCHORS, SETTINGS, isSettingsKey, maySee, visibleSettings } from '../src/lib/settings.ts';
import { integrationStatus } from '../src/lib/integration-status.ts';

test('a member never gets Administration; staff do', () => {
  assert.ok(!visibleSettings({ admin: false, connectable: true }).some((c) => c.key === 'admin'));
  assert.ok(visibleSettings({ admin: true, connectable: true }).some((c) => c.key === 'admin'));
  assert.equal(maySee('admin', { admin: false, connectable: true }), false);
  assert.equal(maySee('admin', { admin: true, connectable: false }), true);
});

test('Connected accounts is listed only when there is something to connect or remove', () => {
  assert.ok(!visibleSettings({ admin: false, connectable: false }).some((c) => c.key === 'connected'));
  assert.ok(visibleSettings({ admin: false, connectable: true }).some((c) => c.key === 'connected'));
});

test('categories: unique keys and addresses, nothing for places that are not settings', () => {
  assert.equal(new Set(SETTINGS.map((c) => c.key)).size, SETTINGS.length);
  assert.equal(new Set(SETTINGS.map((c) => c.href)).size, SETTINGS.length);
  for (const c of SETTINGS) assert.ok(c.href.startsWith('/account/'), c.href);
  assert.ok(!SETTINGS.some((c) => /event|works|studio|booking|cit/i.test(c.label + c.href)));
  assert.equal(isSettingsKey('privacy'), true);
  assert.equal(isSettingsKey('events'), false);
});

test('old anchors lead to a category, and never name the staff page to everyone', () => {
  for (const to of Object.values(LEGACY_ANCHORS)) assert.ok(SETTINGS.some((c) => c.href === to), to);
  assert.ok(!Object.values(LEGACY_ANCHORS).some((to) => to.includes('admin')));
});

test('integration status names what is missing and never a value', () => {
  const none = integrationStatus({});
  assert.deepEqual(none.find((i) => i.name === 'Discord')!.missing, ['DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET', 'DISCORD_BOT_TOKEN']);
  assert.ok(none.every((i) => !i.on));
  const wiped = integrationStatus({ DISCORD_CLIENT_SECRET: 's3cret', DISCORD_BOT_TOKEN: 't0ken' });
  assert.deepEqual(wiped.find((i) => i.name === 'Discord')!.missing, ['DISCORD_CLIENT_ID']);
  assert.ok(!JSON.stringify(wiped).includes('s3cret') && !JSON.stringify(wiped).includes('t0ken'));
  const bad = integrationStatus({ DISCORD_CLIENT_ID: 'not-an-id', DISCORD_CLIENT_SECRET: 'a', DISCORD_BOT_TOKEN: 'b' });
  assert.equal(bad.find((i) => i.name === 'Discord')!.on, false);
  const on = integrationStatus({ DISCORD_CLIENT_ID: '123456789012345678', DISCORD_CLIENT_SECRET: 'a', DISCORD_BOT_TOKEN: 'b', SPOTIFY_CLIENT_ID: '0123456789abcdef0123456789abcdef', SPOTIFY_CLIENT_SECRET: 'c' });
  assert.equal(on.find((i) => i.name === 'Discord')!.on, true);
  assert.equal(on.find((i) => i.name === 'Spotify catalogue')!.on, true);
  assert.deepEqual(on.find((i) => i.name === 'Sign in with Spotify')!.missing, ['SPOTIFY_LOGIN']);
});
