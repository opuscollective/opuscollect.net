import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byPerson, byRole, forTrack, sameNamePairs, scopeLine, type CreditRow } from '../src/lib/credit-groups.ts';
import { CREDIT_ROLE_KEYS, CREDIT_ROLES, CREDIT_GROUPS } from '../src/data/music.ts';

const tracks = Array.from({ length: 9 }, (_, i) => ({ id: 't' + (i + 1), position: i + 1, title: 'Track ' + (i + 1) }));
let n = 0;
const row = (over: Partial<CreditRow>): CreditRow => ({ id: 'c' + ++n, trackId: null, role: 'producer', name: 'Bogo', status: 'confirmed', userId: 'u1', createdBy: 'u1', handle: 'bogo', photoKey: null, ...over });

test('one person with ten roles appears once, every role kept', () => {
  const roles = ['primary-artist', 'co-producer', 'songwriter', 'vocalist', 'arranger', 'recording-engineer', 'mixing-engineer', 'mastering-engineer', 'executive-producer', 'artwork'];
  const people = byPerson(roles.map((role) => row({ role })), tracks);
  assert.equal(people.length, 1);
  assert.equal(people[0]!.roles.length, 10);
  assert.deepEqual(people[0]!.groups.map((g) => g.key), ['performance', 'writing', 'production', 'engineering', 'visual']);
  assert.equal(people[0]!.trust, 'self');
  const role = byRole(people);
  assert.equal(role.flatMap((g) => g.roles).length, 10);
  assert.ok(role.flatMap((g) => g.roles).every((r) => r.people.length === 1));
});

test('a member and a typed name that read the same stay two people', () => {
  const people = byPerson([
    row({ role: 'primary-artist' }),
    row({ role: 'producer', userId: null, createdBy: 'u1', handle: null, status: 'unlinked', name: 'bogo' }),
    row({ role: 'producer', userId: 'u2', createdBy: 'u2', handle: 'other-bogo', name: 'Bogo' }),
  ], tracks);
  assert.equal(people.length, 3);
  assert.equal(people.filter((p) => p.handle).length, 2);
  assert.equal(sameNamePairs(people).length, 0, 'two members share the name: nobody is suggested');
  const two = byPerson([row({ role: 'primary-artist', name: 'Ana', userId: 'u9', handle: 'ana' }), row({ userId: null, handle: null, status: 'unlinked', name: 'Dre  Halston' }), row({ userId: 'u3', createdBy: 'u3', handle: 'dre', name: 'Dre Halston', role: 'mixing-engineer' })], tracks);
  const pairs = sameNamePairs(two);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0]!.member.handle, 'dre');
});

test('track credits stay on their tracks; whole-release credits are not copied down', () => {
  const people = byPerson([
    row({ role: 'primary-artist' }),
    row({ role: 'producer', userId: 'u2', createdBy: 'u1', handle: 'noa', name: 'Noa', trackId: 't2' }),
    row({ role: 'producer', userId: 'u2', createdBy: 'u1', handle: 'noa', name: 'Noa', trackId: 't4' }),
    row({ role: 'mixing-engineer', userId: 'u2', createdBy: 'u1', handle: 'noa', name: 'Noa' }),
    row({ role: 'producer', userId: 'u2', createdBy: 'u1', handle: 'noa', name: 'Noa', trackId: 'gone' }),
  ], tracks);
  const noa = people.find((p) => p.name === 'Noa')!;
  assert.equal(noa.roles.length, 2);
  assert.deepEqual(noa.roles.find((r) => r.role === 'producer')!.scope.tracks.map((t) => t.id), ['t2', 't4']);
  assert.equal(forTrack(people, 't2').length, 1);
  assert.deepEqual(forTrack(people, 't2')[0]!.roles.map((r) => r.role), ['producer']);
  assert.equal(forTrack(people, 't1').length, 0, 'the artist and the mixer are not assumed on track 1');
  assert.equal(noa.trust, 'confirmed');
});

test('declined is never shown; pending shows as a name with no link; trust is the least certain', () => {
  const people = byPerson([
    row({ role: 'primary-artist' }),
    row({ role: 'producer', userId: 'u2', createdBy: 'u1', handle: 'noa', name: 'Noa', status: 'declined' }),
    row({ role: 'songwriter', userId: 'u3', createdBy: 'u1', handle: 'kai', name: 'Kai', status: 'pending' }),
    row({ role: 'vocalist', userId: 'u4', createdBy: 'u1', handle: 'imani', name: 'Imani' }),
    row({ role: 'songwriter', userId: 'u4', createdBy: 'u4', handle: 'imani', name: 'Imani' }),
  ], tracks);
  assert.ok(!people.some((p) => p.name === 'Noa'));
  const kai = people.find((p) => p.name === 'Kai')!;
  assert.equal(kai.handle, null);
  assert.equal(kai.trust, 'pending');
  const imani = people.find((p) => p.name === 'Imani')!;
  assert.equal(imani.trust, 'self');
  assert.equal(imani.mixedTrust, true);
});

test('scope in words', () => {
  const s = (ids: number[], whole = false) => scopeLine({ whole, tracks: ids.map((i) => tracks[i - 1]!) }, 9);
  assert.equal(s([], true), '');
  assert.equal(s([2, 4], true), '');
  assert.equal(s([2]), 'Track 2');
  assert.equal(s([2, 4]), 'Track 2 and Track 4');
  assert.equal(s([2, 4, 7]), 'Tracks 2, 4 and 7');
  assert.equal(s([1, 2, 3, 7]), 'Tracks 1–3 and 7');
  assert.equal(s([1, 2, 3, 4, 5, 6, 7, 8, 9]), 'Every track');
  assert.equal(scopeLine({ whole: false, tracks: [tracks[0]!] }, 1), '');
});

test('every role has a group, and an unknown stored role still shows', () => {
  for (const k of CREDIT_ROLE_KEYS) assert.ok(CREDIT_ROLES[k].group in CREDIT_GROUPS, k);
  const p = byPerson([row({ role: 'Whistling' })], tracks)[0]!;
  assert.equal(p.groups[0]!.key, 'other');
  assert.equal(p.roles[0]!.label, 'Whistling');
});
