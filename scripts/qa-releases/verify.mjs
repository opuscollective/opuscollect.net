/**
 * Who may write, answer and see credits (local only). After seed.sh, with the built site running:
 *   npx wrangler dev --port 4321 --local      then      node scripts/qa-releases/verify.mjs
 * bogo-qa owns Scenic, multi-test owns Night Bus; writer-test and one-test are the other members. Re-seed before a second run.
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const BASE = process.env.BASE || 'http://localhost:4321';
if (!/localhost|127\.0\.0\.1/.test(BASE)) throw new Error('Local only.');
const password = JSON.parse(fs.readFileSync(new URL('../qa-profiles/owner.json', import.meta.url))).owner.password;
const login = async (h) => { const r = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { origin: BASE, 'content-type': 'application/json' }, body: JSON.stringify({ email: h + '@test.local', password }) }); if (!r.ok) throw new Error('login ' + h + ' ' + r.status); return r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; '); };
const sql = (q) => JSON.parse(execFileSync('npx', ['wrangler', 'd1', 'execute', 'opus-db', '--local', '--json', '--command', q], { stdio: ['ignore', 'pipe', 'ignore'] }).toString())[0].results;
sql("UPDATE users SET password_hash = (SELECT password_hash FROM users WHERE id = 'qa-u-bogo-fixture') WHERE id IN ('qa-u-one-test', 'qa-u-writer-test')");
const [O, W, N, M] = await Promise.all(['bogo-qa', 'writer-test', 'one-test', 'multi-test'].map(login));
const call = async (who, path, body) => { const r = await fetch(BASE + path, { method: body ? 'POST' : 'GET', headers: { cookie: who, origin: BASE, 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const page = async (who, path) => { const r = await fetch(BASE + path, { headers: { cookie: who } }); return (await r.text()).replace(/<script[\s\S]*?<\/script>/g, ''); };
const cr = (who, body, id = 'qa-r-scenic') => call(who, `/api/releases/${id}/credits`, body);
let ok = 0, bad = 0; const t = (n, p, x = '') => { p ? ok++ : bad++; if (!p) console.log('FAIL', n, typeof x === 'string' ? x : JSON.stringify(x).slice(0, 400)); };
const of = (d, name) => d.credits.filter((c) => c.name === name);

// 1. Scenic as it stands: ten whole-release roles, nothing moved to a song, one person once.
let r = await call(O, '/api/releases/qa-r-scenic/credits');
t('desk is the owner’s', r.s === 200 && r.j.credits.length === 10 && r.j.credits.every((c) => c.song === null), r);
t('the imported songs stand in', r.j.songs.length === 9 && r.j.songs[3].id === 'p:4', r.j.songs);
t('nobody else opens the desk', (await call(W, '/api/releases/qa-r-scenic/credits')).s === 404);
let h = await page(W, '/r/qa-r-scenic');
t('the artist is listed once under project credits', (h.match(/id="h-project"[\s\S]*?<\/ul>/)?.[0].match(/<li/g) ?? []).length === 1);
t('whole-release credits are not repeated on songs', !/id="cr-4"[\s\S]*?Mixed by[\s\S]*?id="song-5"/.test(h));
t('a song still says who performs it', /id="cr-4"[\s\S]*?Performed by[\s\S]*?Bogo/.test(h));
// 2. Outsiders can't write.
for (const b of [{ do: 'place', name: 'X Y', roles: ['producer'], whole: true }, { do: 'remove', ids: [r.j.credits[0].id] }, { do: 'copy', from: 'p:1', to: ['p:2'] }, { do: 'link', name: 'Bogo', handle: 'writer-test' }, { do: 'find' }, { do: 'take', all: true }, { do: 'ask', ids: ['x'], yes: true }, { do: 'fixed', id: 'x', done: true }, { role: 'producer', name: 'X Y' }])
  t('an outsider can’t ' + (b.do ?? 'add'), (await cr(W, b)).s === 404);
t('signed out can’t', (await cr('', { do: 'place', name: 'X Y', roles: ['producer'], whole: true })).s === 401);
// 3. Several people, several songs, one step each; the songs arrive once.
r = await cr(O, { do: 'place', name: 'Stosh', roles: ['producer', 'co-producer'], add: ['p:4', 'p:5', 'p:6'] });
t('a name on three songs in two roles', r.s === 200 && of(r.j.desk, 'Stosh').length === 6 && of(r.j.desk, 'Stosh').every((c) => c.song && c.status === 'unlinked'), r);
const S = r.j.desk.songs; t('nine songs now on Opus, once', S.length === 9 && !S[0].id.startsWith('p:'), S);
r = await cr(O, { do: 'place', name: 'Stosh', roles: ['producer'], add: [S[3].id, S[3].id] }); t('no duplicates', of(r.j.desk, 'Stosh').length === 6 && r.j.added === 0, r.j.added);
r = await cr(O, { do: 'place', name: 'Stosh', roles: ['co-producer'], remove: [S[5].id] }); t('one song taken off, the rest kept', of(r.j.desk, 'Stosh').length === 5, r.j);
r = await cr(O, { do: 'place', handle: 'bogo-qa', roles: ['mixing-engineer'], add: S.map((s) => s.id) });
t('all nine songs at once, in place of the whole release', of(r.j.desk, 'Bogo').filter((c) => c.role === 'mixing-engineer').length === 9 && !of(r.j.desk, 'Bogo').some((c) => c.role === 'mixing-engineer' && !c.song), r.j);
t('his nine other roles are untouched', of(r.j.desk, 'Bogo').filter((c) => !c.song).length === 9);
t('a stale song is refused', (await cr(O, { do: 'place', name: 'Stosh', roles: ['producer'], add: ['nope'] })).s === 409);
// 4. Crediting a member asks them; until they say yes nobody else sees a link.
r = await cr(O, { do: 'place', handle: 'writer-test', roles: ['songwriter'], add: [S[3].id, S[1].id] });
t('a member is asked', r.s === 200 && r.j.asked && of(r.j.desk, 'Wes Writer').every((c) => c.status === 'pending'), r.j);
h = await page(N, '/r/qa-r-scenic'); t('pending isn’t a link', h.includes('Written by') && !/id="cr-4"[\s\S]*?href="\/writer-test"[\s\S]*?id="song-5"/.test(h));
t('the owner can’t say yes for them', (await cr(O, { do: 'answer', action: 'confirm' })).s === 404);
t('one request in their inbox for two songs', (await page(W, '/works/mine')).match(/data-credit="qa-r-scenic"/g)?.length === 1);
r = await cr(W, { do: 'answer', action: 'confirm' }); t('they confirm it all at once', r.s === 200, r);
h = await page(N, '/r/qa-r-scenic'); t('confirmed is a link', /id="cr-4"[\s\S]*?href="\/writer-test"[\s\S]*?id="song-5"/.test(h));
t('it is on their profile, with the songs', /2 songs/.test(await page(N, '/writer-test')));
// 5. A name pointed at a member who says no goes back to being a name, and they aren't asked again.
await cr(O, { do: 'place', name: 'Odessa', roles: ['vocalist'], add: [S[0].id] });
r = await cr(O, { do: 'link', name: 'Odessa', handle: 'one-test' }); t('link asks', r.j.asked === true && of(r.j.desk, 'Odessa One')[0]?.status === 'pending', r.j);
t('they decline', (await cr(N, { do: 'answer', action: 'decline' })).s === 200);
r = await call(O, '/api/releases/qa-r-scenic/credits'); t('the name is back', of(r.j, 'Odessa')[0]?.status === 'unlinked' && !of(r.j, 'Odessa One').length, r.j.credits.slice(-3));
t('they aren’t asked twice', (await cr(O, { do: 'link', name: 'Odessa', handle: 'one-test' })).s === 409);
// 6. "I worked on this" on somebody else's release waits for its owner.
const claim = (who, b) => call(who, '/api/works/claim', { id: 'qa-r-scenic', ...b });
t('nobody names themselves the artist', (await claim(N, { roles: ['primary-artist'] })).s === 403);
r = await claim(N, { roles: ['producer'], songs: [S[7].id] }); t('a claim is a request', r.s === 200 && r.j.asked === true, r);
t('others don’t see it', !(await page(W, '/r/qa-r-scenic')).includes('Odessa One'));
t('it isn’t on their profile', !(await page(W, '/one-test')).includes('/r/qa-r-scenic'));
t('they can’t approve it', (await cr(N, { do: 'answer', action: 'confirm' })).s === 404);
const own = sql("SELECT id FROM release_credits WHERE release_id = 'qa-r-scenic' AND user_id = 'qa-u-one-test' AND status = 'pending'")[0].id;
t('nor by its own id', (await call(N, '/api/credits/' + own, { action: 'confirm' })).s === 400);
t('nor can anyone else', (await call(W, '/api/credits/' + own, { action: 'confirm' })).s === 404);
t('an answer covers only what was shown', (await cr(O, { do: 'ask', ids: ['nope'], yes: true })).s === 404);
r = await cr(O, { do: 'ask', ids: [own], yes: true }); t('the owner says yes', of(r.j.desk, 'Odessa One')[0]?.status === 'confirmed', r.j);
t('now it shows', /id="cr-8"[\s\S]*?href="\/one-test"/.test(await page(W, '/r/qa-r-scenic')));
// 7. Copying, corrections, saving the tracklist from an old tab.
r = await cr(O, { do: 'copy', from: S[3].id, to: [S[8].id] }); t('copy brings the names, and asks the member', r.j.desk.credits.filter((c) => c.song === S[8].id && c.name === 'Stosh').length === 2 && r.j.desk.credits.some((c) => c.song === S[8].id && c.name === 'Wes Writer' && c.status === 'pending'), r.j);
t('a correction', (await cr(W, { do: 'correct', text: 'Track 4 was mixed by Ada.' })).s === 200);
r = await call(O, '/api/releases/qa-r-scenic/credits'); t('reaches the owner alone', r.j.corrections.length === 1 && !(await page(N, '/r/qa-r-scenic')).includes('mixed by Ada'), r.j.corrections);
t('and is answered once', (await cr(O, { do: 'fixed', id: r.j.corrections[0].id, done: true })).s === 200 && (await cr(O, { do: 'fixed', id: r.j.corrections[0].id, done: true })).s === 404);
const before = sql("SELECT COUNT(*) AS n FROM release_credits WHERE release_id = 'qa-r-scenic'")[0].n;
r = await call(O, '/api/releases/qa-r-scenic', { action: 'save', title: 'Scenic', kind: 'mixtape', releaseDate: '2026-10-26', released: true, description: '', genres: [], moods: [], links: { spotify: 'https://open.spotify.com/album/qaScenic0000000000000' }, tracks: [] });
t('an editor that never saw the songs doesn’t delete them', r.s === 200 && sql("SELECT COUNT(*) AS n FROM release_tracks WHERE release_id = 'qa-r-scenic'")[0].n === 9 && sql("SELECT COUNT(*) AS n FROM release_credits WHERE release_id = 'qa-r-scenic'")[0].n === before, r);
r = await cr(O, { do: 'remove', ids: r.j ? (await call(O, '/api/releases/qa-r-scenic/credits')).j.credits.filter((c) => c.name === 'Stosh').map((c) => c.id) : [] }); t('a person comes off', !of(r.j.desk, 'Stosh').length);
// A confirmed role moved from the whole release to songs: the old one goes when they agree to the new one.
await cr(O, { do: 'place', handle: 'writer-test', roles: ['arranger'], whole: true }); await cr(W, { do: 'answer', action: 'confirm' });
r = await cr(O, { do: 'place', handle: 'writer-test', roles: ['arranger'], add: [S[0].id] }); t('kept until they agree', of(r.j.desk, 'Wes Writer').filter((c) => c.role === 'arranger').length === 2, r.j);
const arr = of(r.j.desk, 'Wes Writer').find((c) => c.role === 'arranger' && c.song).id; await cr(W, { do: 'answer', action: 'confirm', ids: [arr] });
r = await call(O, '/api/releases/qa-r-scenic/credits'); t('then only the song', of(r.j, 'Wes Writer').filter((c) => c.role === 'arranger').every((c) => c.song === S[0].id), r.j.credits.slice(-4));
// A member with no public page is still themselves, and asking to be credited needs one.
sql("UPDATE profiles SET status = 'draft' WHERE owner_user_id = 'qa-u-writer-test'");
r = await cr(O, { do: 'place', credit: arr, roles: ['arranger'], remove: [S[0].id] }); t('taken off by credit, not by name', r.s === 200 && !r.j.desk.credits.some((c) => c.id === arr), r);
t('a draft profile can’t ask', (await claim(W, { roles: ['producer'] })).s === 403);
sql("UPDATE profiles SET status = 'published' WHERE owner_user_id = 'qa-u-writer-test'");
// 8. Blocked either way: no crediting, no claiming, no correcting.
sql("INSERT OR IGNORE INTO blocks (blocker_id, blocked_id, created_at) VALUES ('qa-u-multi-test', 'qa-u-bogo', 1)");
t('blocked: can’t credit', (await cr(O, { do: 'place', handle: 'multi-test', roles: ['producer'], whole: true })).s === 404);
t('blocked: can’t claim', (await claim(M, { roles: ['producer'] })).s === 404);
t('blocked: can’t correct', (await cr(M, { do: 'correct', text: 'This is wrong.' })).s === 404);
sql("DELETE FROM blocks WHERE blocker_id = 'qa-u-multi-test' AND blocked_id = 'qa-u-bogo'");
// A member who leaves: a declined credit beside the same typed name doesn't stop the account from going.
sql("INSERT INTO release_credits (id, release_id, role, user_id, name, status, note, created_by, created_at) VALUES ('qa-x1', 'qa-r-scenic', 'editor', 'qa-u-one-test', 'Twin', 'declined', '', 'qa-u-bogo', 1), ('qa-x2', 'qa-r-scenic', 'editor', NULL, 'Twin', 'unlinked', '', 'qa-u-bogo', 1)");
r = await call(N, '/api/account/delete', { password, confirm: 'DELETE' });
t('the account goes', r.s < 300 && sql("SELECT COUNT(*) AS n FROM users WHERE id = 'qa-u-one-test'")[0].n === 0, r);
t('their confirmed credit stays as a name', sql("SELECT user_id, status FROM release_credits WHERE release_id = 'qa-r-scenic' AND name = 'Odessa One'").every((c) => !c.user_id && c.status === 'unlinked'));
// 9. Every kind of release opens.
for (const id of ['qa-r-night', 'qa-r-long', 'qa-r-bare']) { h = await page(W, '/r/' + id); t(id + ' opens', h.includes('</article>')); }
t('24 songs, each with its row', ((await page(W, '/r/qa-r-long')).match(/id="song-/g) ?? []).length === 24);
console.log(ok + ' passed, ' + bad + ' failed'); process.exit(bad ? 1 : 0);
