import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { COLLECTIVE, asksForCollective, factLine, factRows } from '../src/lib/collective.ts';
import { OC_PATH, ocSvg } from '../src/lib/landmark.ts';
import { CITIES } from '../src/data/cities.ts';
import { PLACE_BY_ID } from '../src/data/places.ts';
import { GROUPS_ENABLED } from '../src/lib/features.ts';
import { labOpen } from '../src/lib/private-access.ts';
import { softPlace } from '../src/lib/soft-place.ts';
import { RESERVED } from '../src/server/usernames.ts';

const read = (p: string) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const none = { members: 0, countries: 0, birmingham: 0, online: 0, live: 0 };

test('the landmark stands on the city itself, never on an address', () => {
  const c = CITIES.find((x) => x.name === 'Birmingham' && x.region === 'AL')!;
  assert.equal(COLLECTIVE.founded.lat, c.lat);
  assert.equal(COLLECTIVE.founded.lng, c.lng);
  assert.ok(PLACE_BY_ID.get(COLLECTIVE.founded.metroId));
});

test('a number that says nothing is not said', () => {
  assert.deepEqual(factRows(none), []);
  assert.equal(factLine(none), '');
  assert.deepEqual(factRows({ ...none, members: 1, countries: 1, online: 1, birmingham: 1 }).map((r) => r.key), ['members']);
  assert.equal(factLine({ ...none, members: 1, online: 1 }), '1 creative worldwide');
  assert.equal(factLine({ ...none, members: 1204, online: 31 }), '1,204 creatives worldwide · 31 online now');
  assert.deepEqual(factRows({ members: 9, countries: 3, birmingham: 4, online: 2, live: 1 }).map((r) => r.key), ['members', 'countries', 'online', 'live']);
});

test('who lives in Birmingham is never given as membership', () => {
  assert.ok(!factRows({ ...none, members: 9, birmingham: 4 }).some((r) => /birmingham/i.test(r.key + r.label)));
});

test('searching for the Collective finds it, and ordinary searches do not', () => {
  for (const q of ['opus', 'Opus Coll', 'opus collective', ' collective ']) assert.ok(asksForCollective(q), q);
  for (const q of ['', 'op', 'producer', 'collectively', 'opus studio']) assert.ok(!asksForCollective(q), q);
});

test('membership is a record: once per person, no role, and nothing reads access from it', () => {
  const sql = read('migrations/0058_org_memberships.sql');
  assert.match(sql, /PRIMARY KEY \(org_id, user_id\)/);
  assert.match(sql, /ON DELETE CASCADE/);
  assert.ok(!/^\s*(role|admin|permission)/im.test(sql.replace(/--.*$/gm, '')));
  assert.ok(!/\b(DROP|DELETE|UPDATE|ALTER)\b/.test((sql + read('scripts/collective-backfill.sql')).replace(/--.*$/gm, '').replace('ON DELETE CASCADE', '')));
  const users = fs.readdirSync(new URL('../src/server/', import.meta.url)).filter((f) => /\.ts$/.test(f) && read('src/server/' + f).includes('org_memberships'));
  assert.deepEqual(users, ['collective.ts']);
});

test('one drawing of the monogram', () => {
  assert.ok(read('src/components/ui/OpusMark.astro').includes(OC_PATH));
  assert.match(ocSvg(), /aria-hidden="true"/);
});

test('Groups are hidden, and the code is still there', () => {
  assert.equal(GROUPS_ENABLED, false);
  for (const p of ['src/server/clans.ts', 'src/pages/clans/new.astro', 'src/pages/c/[handle].astro', 'src/server/group-chat.ts']) assert.ok(read(p).length > 200, p);
});

test('the page is its own place and nobody can take its name', () => {
  assert.ok(softPlace('/collective'));
  for (const n of ['collective', 'opus-collective', 'opuscollective']) assert.ok(RESERVED.has(n), n);
  assert.ok(labOpen('/lab/collective', 'GET', 'preview'));
  assert.ok(!labOpen('/lab/collective', 'GET', 'production'));
  assert.ok(!labOpen('/data/countries-50m.json', 'GET', 'production'));
});
