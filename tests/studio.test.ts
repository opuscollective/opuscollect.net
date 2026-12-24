import { test } from 'node:test';
import assert from 'node:assert/strict';
import { studioApp, studioFact, studioLabel, hasPresenceIntent, isStudioShare, shouldAskStudio, STUDIO_APPS, STUDIO_IDLE_MS, STUDIO_HIT_MS } from '../src/lib/studio.ts';
import { cleanStatus, compose, freshStatus, isAuto, statusLabel, statusShort } from '../src/lib/online.ts';
import { intentsFor, INTENTS } from '../src/lib/discord-gateway.ts';

const play = (name: string, extra: object = {}) => ({ type: 0, name, ...extra });
const U = '100000000000000001';

test('a music app is recognised by the name Discord shows, and given Opus’s own label', () => {
  assert.equal(studioApp([play('FL Studio 21')]), 'FL Studio');
  assert.equal(studioApp([play('Ableton Live 12 Suite')]), 'Ableton Live');
  assert.equal(studioApp([play('Logic Pro')]), 'Logic Pro');
  assert.equal(studioApp([play('Pro Tools')]), 'Pro Tools');
  assert.equal(studioApp([play('REAPER')]), 'REAPER');
  assert.equal(studioApp([play('Reason 12')]), 'Reason');
  assert.equal(studioApp([play('Fortnite'), play('Studio One 6')]), 'Studio One');
});

test('games, look-alikes and other kinds of activity are never the studio', () => {
  for (const n of ['Fortnite', 'Reason to Live', 'Luna Online', 'Logic World', 'MPC Hunter', 'Flight Simulator', 'Spotify', 'Grim Reaper']) assert.equal(studioApp([play(n)]), null, n);
  assert.equal(studioApp([{ type: 2, name: 'FL Studio' }]), null, 'listening is not playing');
  assert.equal(studioApp([{ type: 4, name: 'Custom Status', state: 'in FL Studio' }]), null, 'a custom status is their words, not a fact');
  assert.equal(studioApp(null), null);
  assert.equal(studioApp([null, 4, { type: 0 }, { type: 0, name: 7 }]), null);
});

test('only the app’s label survives: details, state and project names are never carried', () => {
  const f = studioFact({ user: { id: U, username: 'bogo' }, status: 'online', activities: [play('FL Studio 21', { details: 'Editing: secret-song.flp', state: 'Unreleased album', assets: { large_text: 'x' } })] });
  assert.deepEqual(f, { id: U, app: 'FL Studio', live: true });
  assert.deepEqual(Object.keys(f!).sort(), ['app', 'id', 'live']);
});

test('idle or offline on Discord is not “in the studio”, even with the app open', () => {
  assert.deepEqual(studioFact({ user: { id: U }, status: 'idle', activities: [play('FL Studio')] }), { id: U, app: null, live: false });
  assert.deepEqual(studioFact({ user: { id: U }, status: 'offline', activities: [] }), { id: U, app: null, live: false });
  assert.deepEqual(studioFact({ user: { id: U }, status: 'dnd', activities: [play('Logic Pro')] }), { id: U, app: 'Logic Pro', live: true });
  assert.equal(studioFact({ user: { id: 'nope' }, status: 'online' }), null);
  assert.equal(studioFact(null), null);
});

test('labels are a closed list', () => {
  assert.equal(studioLabel('FL Studio'), 'FL Studio');
  assert.equal(studioLabel('<b>FL Studio</b>'), '');
  assert.equal(studioLabel('Fortnite'), '');
  assert.equal(new Set(STUDIO_APPS.map((a) => a.label)).size, STUDIO_APPS.length);
  assert.ok(isStudioShare('app') && isStudioShare('off') && !isStudioShare('yes') && !isStudioShare(true));
});

test('the Presence intent is asked for only when wanted, and read from the application’s flags', () => {
  assert.equal(intentsFor(false), INTENTS);
  assert.equal(intentsFor(true), INTENTS | 256);
  assert.ok(hasPresenceIntent(1 << 13) && hasPresenceIntent(1 << 12));
  assert.ok(!hasPresenceIntent(0) && !hasPresenceIntent(1 << 14) && !hasPresenceIntent(undefined));
});

test('a page that is not beating asks only while it can be true', () => {
  const now = 1_000_000_000;
  assert.equal(shouldAskStudio({ on: false, idleFor: 0, lastHit: now }, now), false, 'never without the switch');
  assert.equal(shouldAskStudio({ on: true, idleFor: 60_000, lastHit: 0 }, now), true);
  assert.equal(shouldAskStudio({ on: true, idleFor: STUDIO_IDLE_MS + 1, lastHit: 0 }, now), false, 'left open overnight');
  assert.equal(shouldAskStudio({ on: true, idleFor: STUDIO_IDLE_MS + 1, lastHit: now - 60_000 }, now), true, 'still in the studio');
  assert.equal(shouldAskStudio({ on: true, idleFor: STUDIO_IDLE_MS + 1, lastHit: now - STUDIO_HIT_MS - 1 }, now), false);
});

test('“In the studio” is a status nobody can claim by hand, and it reads right', () => {
  const now = 1_000_000;
  assert.equal(cleanStatus({ kind: 'studio' }, now), null);
  const plain = freshStatus({ k: 'studio', t: '', at: now, until: now + 60_000 }, now)!;
  assert.ok(isAuto(plain));
  assert.equal(statusShort(plain), 'In the studio');
  assert.equal(statusLabel(plain), 'In the studio');
  const named = freshStatus({ k: 'studio', t: 'FL Studio', at: now, until: now + 60_000 }, now)!;
  assert.equal(statusShort(named), 'FL Studio');
  assert.equal(statusLabel(named), 'In the studio · FL Studio');
  assert.equal(freshStatus({ k: 'studio', t: 'secret-song.flp', at: now, until: now + 60_000 }, now)!.t, '', 'free text never comes through');
  assert.equal(freshStatus({ k: 'studio', t: '', at: now, until: now - 1 }, now), null, 'it ends by itself');
  const base = { pid: 'p', handle: 'h', name: 'N', photo: null, verified: false };
  const p = compose(base, { session: null, status: named, listening: null });
  assert.deepEqual([p.state, p.line, p.long], ['activity', 'FL Studio', 'In the studio · FL Studio']);
  const s = compose(base, { session: { id: 's', title: 'T', hosting: true, people: 2, private: false, locked: false }, status: named, listening: null });
  assert.equal(s.line, 'Hosting', 'a Session still comes first');
});
