import { test } from 'node:test';
import assert from 'node:assert/strict';
import { askText, byPerson, creditLines, roleSentence, scopeText, type CreditRow } from '../src/lib/credit-lines.ts';
import { matchSong, notYet, parseMbRelease, performers } from '../src/lib/credit-import.ts';
import { creditShows, creditTrust, isAsk } from '../src/lib/credits.ts';

const songs = ['Presonence', 'Neverland', 'Daydream', 'Amazing', 'Interlude'].map((title, i) => ({ id: 's' + (i + 1), position: i + 1, title }));
let n = 0;
const c = (over: Partial<CreditRow>): CreditRow => ({ id: 'c' + ++n, trackId: null, role: 'producer', name: 'Morgan', status: 'unlinked', userId: null, createdBy: 'owner', handle: null, photoKey: null, ...over });

test('a song reads as lines in the order credits are read, each person once per line', () => {
  const lines = creditLines([
    c({ role: 'mastering-engineer', name: 'Bogo', userId: 'b', status: 'confirmed', handle: 'bogo' }), c({ name: 'Morgan' }), c({ name: 'Jstab.mp3' }), c({ name: 'morgan ' }),
    c({ role: 'primary-artist', name: 'Bogo', userId: 'b', status: 'confirmed', handle: 'bogo' }),
  ]);
  assert.deepEqual(lines.map((l) => [l.by, l.people.map((p) => p.name)]), [['Performed by', ['Bogo']], ['Produced by', ['Morgan', 'Jstab.mp3']], ['Mastered by', ['Bogo']]]);
  assert.equal(lines[0]!.people[0]!.handle, 'bogo');
});
test('a name is a link only for a member who confirmed', () => {
  assert.equal(creditLines([c({ userId: 'm', status: 'pending', handle: 'morgan' })])[0]!.people[0]!.handle, null);
  assert.deepEqual(creditLines([c({ status: 'declined' })]), []);
});
test('an instrument is named', () => assert.equal(creditLines([c({ role: 'instrumentalist', detail: 'guitar' })])[0]!.by, 'Guitar by'));
test('a member and a typed name are never the same person because they read alike', () => {
  assert.equal(byPerson([c({ name: 'Keisha Bell' }), c({ name: 'Keisha Bell', userId: 'k', status: 'confirmed', handle: 'keisha' })], songs).length, 2);
});
test('ten roles are one person, said once', () => {
  const roles = ['primary-artist', 'songwriter', 'recording-engineer', 'mixing-engineer', 'mastering-engineer'], all = byPerson(roles.map((role) => c({ role, name: 'Bogo', userId: 'b', createdBy: 'b', status: 'confirmed' })), songs);
  assert.equal(all.length, 1);
  assert.equal(all[0]!.trust, 'self');
  assert.equal(roleSentence(roles), 'Primary artist, songwriter, recording, mixing and mastering engineer');
});
test('where a role applies is said in few words', () => {
  const at = (...k: number[]) => ({ whole: false, songs: k.map((i) => songs[i - 1]!) });
  assert.equal(scopeText({ whole: true, songs: [] }, 5), 'Entire release');
  assert.equal(scopeText(at(4), 5), 'Amazing');
  assert.equal(scopeText(at(1, 2, 3, 5), 5), 'Songs 1–3 and 5');
  assert.equal(scopeText(at(1, 2, 3, 4, 5), 5), 'Every song');
  assert.equal(scopeText({ whole: true, songs: [] }, 0), '');
});
test('a request says what it asks', () => {
  const p = byPerson([c({ trackId: 's4' }), c({ trackId: 's2' }), c({ role: 'mixing-engineer' })], songs)[0]!;
  assert.equal(askText(p, 5), 'Producer on Neverland and Amazing; Mixing engineer');
});

test('a claim on somebody else’s release is seen by its two people only', () => {
  const ask = c({ userId: 'm', createdBy: 'm', status: 'pending' });
  assert.equal(isAsk(ask, 'owner'), true);
  assert.deepEqual([creditShows(ask, 'owner', 'owner'), creditShows(ask, 'owner', 'm'), creditShows(ask, 'owner', 'x'), creditShows(ask, 'owner', null)], [true, true, false, false]);
  assert.equal(creditTrust(c({ source: 'musicbrainz' })), 'imported');
  assert.equal(creditTrust(c({})), 'listed');
});

const artist = (name: string, id: string) => ({ name, id });
const release = {
  relations: [{ type: 'mastering', 'target-type': 'artist', artist: artist('Ada', 'a1'), attributes: [] }],
  media: [{ tracks: [{ title: 'Presonence', recording: { title: 'Presonence', isrcs: ['GXLET2650297'], relations: [
    { type: 'producer', 'target-type': 'artist', artist: artist('Morgan', 'm1'), attributes: ['co'] },
    { type: 'instrument', 'target-type': 'artist', artist: artist('Theo', 't1'), attributes: ['guitar'] },
    { type: 'tea making', 'target-type': 'artist', artist: artist('Nobody', 'z1'), attributes: [] },
    { type: 'performance', 'target-type': 'work', work: { relations: [{ type: 'writer', 'target-type': 'artist', artist: artist('Morgan', 'm1'), attributes: [] }] } },
  ] } }, { title: 'Another song', recording: { relations: [{ type: 'mix', 'target-type': 'artist', artist: artist('Ada', 'a1') }] } }] }],
};
test('MusicBrainz: only roles it names, on the song it names, and a release credit stays on the release', () => {
  const { people, songs: facts } = parseMbRelease(release), by = Object.fromEntries(people.map((p) => [p.name, p.items.map((i) => [i.role, i.n, i.detail])]));
  assert.deepEqual(by, { Morgan: [['co-producer', 1, ''], ['songwriter', 1, '']], Theo: [['instrumentalist', 1, 'guitar']], Ada: [['mixing-engineer', 2, ''], ['mastering-engineer', null, '']] });
  assert.equal(facts[0]!.isrc, 'GXLET2650297');
  // The second song isn't on this release, so its credit is dropped rather than put on another song.
  const left = notYet(people, facts, songs, [{ role: 'co-producer', trackId: 's1', name: 'morgan' }]);
  assert.deepEqual(Object.fromEntries(left.map((p) => [p.name, p.items.map((i) => [i.role, i.trackId])])), { Morgan: [['songwriter', 's1']], Theo: [['instrumentalist', 's1']], Ada: [['mastering-engineer', null]] });
});
test('a song is matched by its title, never by its place alone', () => {
  assert.equal(matchSong(songs, { n: 1, title: 'Something else' }), null);
  assert.equal(matchSong(songs, { n: 9, title: 'Amazing (feat. X)' })?.id, 's4');
  assert.equal(matchSong([...songs, { id: 's6', position: 6, title: 'Amazing' }], { n: 9, title: 'Amazing' }), null);
});
test('a streaming service says who performs, nothing more', () => {
  const p = performers('spotify', [{ n: 1, title: 'Neverland (feat. Odessa)', artists: ['Bogo', 'Odessa'] }], ['Bogo']);
  assert.deepEqual(p.map((x) => [x.name, x.items[0]!.role]), [['Bogo', 'primary-artist'], ['Odessa', 'featured-artist']]);
});
