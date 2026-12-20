// Sounds (the Opus Sound Library) checks, LOCAL only: the eleven types, the rights tick, old addresses, the same 404 for a
// stranger on both address forms, filters never listing anything private, Discover's sentence reader, and (when BASE_PRE
// points at a build whose database lacks migration 0048) that everything behaves as Demos did.
// Prereqs: scripts/qa-profiles/seed.sh, `BASE=... node scripts/qa-profiles/login.mjs` (storage in $QA_DIR, default /tmp/qa),
// a built Worker on BASE (default http://localhost:8853). Usage: node scripts/qa-sounds/verify.mjs   Exit code 1 on any FAIL.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { request } = require('playwright');

const BASE = process.env.BASE || 'http://localhost:8853';
const PRE = process.env.BASE_PRE || '';
const QA = process.env.QA_DIR || '/tmp/qa';
const ROOT = new URL('../..', import.meta.url).pathname;
const OWNER = 'bogo-fixture', UID = (h) => 'qa-u-' + h;

let passes = 0, fails = 0;
const check = (name, ok, detail = '') => { ok ? passes++ : fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : '  [' + detail + ']'}`); };
const eq = (name, got, want) => check(name, Array.isArray(want) ? want.includes(got) : got === want, `got ${got}, want ${want}`);

function sql(statements, json = false, persist = '') {
  const f = path.join(os.tmpdir(), `qa-sd-${process.pid}-${Math.random().toString(36).slice(2)}.sql`);
  fs.writeFileSync(f, statements.join(';\n') + ';\n');
  try {
    const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'opus-db', '--local', ...(persist ? ['--persist-to', persist] : []), '--file', f, ...(json ? ['--json'] : [])], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return json ? JSON.parse(out.slice(out.indexOf('['))).flatMap((r) => r.results ?? []) : null;
  } finally { fs.rmSync(f, { force: true }); }
}
const mk = (base, h) => request.newContext({ baseURL: base, storageState: h ? `${QA}/${h}.json` : undefined, extraHTTPHeaders: { origin: base }, maxRedirects: 0 });
const txt = async (r) => { try { return await r.text(); } catch { return ''; } };
const send = async (c, method, u, opts) => { const r = await c.fetch(u, { method, ...opts }); const t = await txt(r); let j = null; try { j = JSON.parse(t); } catch { /* */ } return { s: r.status(), j, t, h: r.headers() }; };
const get = (c, u) => send(c, 'GET', u);
const post = (c, u, data) => send(c, 'POST', u, { data });
const patch = (c, u, data) => send(c, 'PATCH', u, { data });
const esc = (s) => s.replace(/&/g, '&amp;');
const has = (html, t) => html.includes(t) || html.includes(esc(t));
const redirect = (r) => [301, 302].includes(r.s);

/** A short synthesised WAV (a quiet sine), the only audio these checks need. */
function wav(seconds = 1) {
  const rate = 8000, n = rate * seconds, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 9) * 3000), 44 + i * 2);
  return b;
}
const peaks = Array.from({ length: 160 }, (_, i) => 20 + (i * 7) % 60).join(',');
const upload = (c, id) => send(c, 'POST', `/api/demos/${id}/files?role=version&ms=1000&peaks=${peaks}`, { headers: { 'content-type': 'audio/wav', 'x-opus-rights': '1' }, data: wav() });
const unlimit = () => sql(["DELETE FROM rate_limits WHERE key LIKE 'demo%'"]);
const clean = () => sql(["DELETE FROM demos WHERE title LIKE 'Qa snd %'", "DELETE FROM rate_limits WHERE key LIKE 'demo%'"]);

const KINDS = ['demo', 'verse', 'remix', 'beat', 'melody', 'drums', 'sample', 'oneshot', 'vocal', 'stem', 'pack'];
const V = { owner: await mk(BASE, OWNER), conn: await mk(BASE, 'producer-test'), member: await mk(BASE, 'writer-test'), blocked: await mk(BASE, 'demos-test'), out: await mk(BASE, null) };
console.log('Cleaning up, signing check...');
clean();
sql(["INSERT OR IGNORE INTO blocks (blocker_id,blocked_id,created_at) VALUES ('" + UID(OWNER) + "','" + UID('demos-test') + "'," + Date.now() + ')']);
const me = await get(V.owner, '/api/messages/unread');
if (me.s !== 200) { console.log('Fixtures are not signed in; run scripts/qa-profiles/login.mjs first.'); process.exit(1); }

// ---- the rights tick, on the server ----
const body = (o) => ({ title: 'Qa snd x', audience: 'private', kind: 'melody', ...o });
eq('create without the rights tick is refused (400)', (await post(V.owner, '/api/demos', body({}))).s, 400);
eq('create with rights false is refused (400)', (await post(V.owner, '/api/demos', body({ rights: false }))).s, 400);
eq('create with rights "true" as text is refused (400): only the boolean counts', (await post(V.owner, '/api/demos', body({ rights: 'true' }))).s, 400);
eq('an unknown type is refused (400)', (await post(V.owner, '/api/demos', body({ rights: true, kind: 'loopz' }))).s, 400);
eq('nothing was made by the refusals', sql(["SELECT COUNT(*) AS n FROM demos WHERE title = 'Qa snd x'"], true)[0].n, 0);

// ---- all eleven types, with their fields ----
const made = {};
for (const k of KINDS) {
  if (KINDS.indexOf(k) % 6 === 5) unlimit(); // making a sound is rate limited (10 a day)
  const blocks = !['demo', 'verse', 'remix'].includes(k);
  const r = await post(V.owner, '/api/demos', { rights: true, kind: k, title: 'Qa snd ' + k, audience: 'public', bpm: k === 'oneshot' ? 128 : 100 + KINDS.indexOf(k), musicKey: k === 'melody' ? 'd min' : k === 'beat' ? 'Bb' : '', genre: k === 'sample' ? 'Jazz' : 'Soul', mood: blocks ? 'dark' : '', instrument: k === 'drums' ? 'drums' : k === 'melody' ? 'guitar' : '', needs: ['vocals'], context: 'A test sound.' });
  eq(`create ${k}`, r.s, 200);
  made[k] = r.j;
  const up = await upload(V.owner, r.j?.id);
  eq(`upload audio for ${k}`, up.s, 200);
  const row = sql([`SELECT kind, bpm, music_key AS key, mood, instrument, needs, status FROM demos WHERE id = '${r.j?.id}'`], true)[0];
  check(`${k}: stored as its type, active`, row?.kind === k && row.status === 'active', JSON.stringify(row));
  if (k === 'oneshot') check('oneshot: no tempo stored', row.bpm === null, JSON.stringify(row));
  if (blocks) check(`${k}: a building block asks for no one`, row.needs === '', JSON.stringify(row));
  if (k === 'melody') eq('melody: key written as "D minor"', row.key, 'D minor');
  if (k === 'beat') eq('beat: "Bb" written as "Bb major"', row.key, 'Bb major');
  check(`${k}: address is the new sounds form`, /^\/bogo-fixture\/sounds\/qa-snd-/.test(r.j?.href ?? ''), r.j?.href);
}
// mood and instrument are checked against the lists
const mi = await patch(V.owner, `/api/demos/${made.melody.id}`, { mood: 'nonsense', instrument: 'kazoo' });
eq('edit with an unknown mood and instrument is accepted but stores nothing for them', mi.s, 200);
check('unknown mood / instrument stored as empty', (() => { const r = sql([`SELECT mood, instrument FROM demos WHERE id='${made.melody.id}'`], true)[0]; return r.mood === '' && r.instrument === ''; })());
await patch(V.owner, `/api/demos/${made.melody.id}`, { mood: 'warm', instrument: 'guitar', kind: 'melody' });
const ek = await patch(V.owner, `/api/demos/${made.verse.id}`, { kind: 'remix' });
eq('edit can change the type', ek.s, 200);
eq('type changed in the database', sql([`SELECT kind FROM demos WHERE id='${made.verse.id}'`], true)[0].kind, 'remix');
await patch(V.owner, `/api/demos/${made.verse.id}`, { kind: 'verse' });
eq('edit with an unknown type is refused', (await patch(V.owner, `/api/demos/${made.verse.id}`, { kind: 'bogus' })).s, 400);

// ---- non-public sounds that no filter may ever list ----
const secret = {};
unlimit();
for (const [name, extra] of [['private', { audience: 'private' }], ['connections', { audience: 'connections' }], ['link', { audience: 'link' }]]) {
  const r = await post(V.owner, '/api/demos', { rights: true, kind: 'melody', title: 'Qa snd secret ' + name, bpm: 105, musicKey: 'D minor', genre: 'Soul', mood: 'dark', instrument: 'guitar', needs: [], ...extra });
  eq(`create ${name} sound`, r.s, 200); secret[name] = r.j;
  await upload(V.owner, r.j.id);
}
const TOKEN = secret.link.linkToken;
check('private-link sound has a token', !!TOKEN);

// ---- old addresses keep working for the owner ----
const oldList = await get(V.owner, '/demos?tab=open&need=vocals');
check('/demos redirects to /sounds with the query kept', redirect(oldList) && oldList.h.location === '/sounds?tab=open&need=vocals', `${oldList.s} ${oldList.h.location}`);
const oldNew = await get(V.owner, '/demos/new?kind=melody');
check('/demos/new redirects to /sounds/new with ?kind= kept', redirect(oldNew) && oldNew.h.location === '/sounds/new?kind=melody', `${oldNew.s} ${oldNew.h.location}`);
const oldId = await get(V.owner, `/demos/${made.melody.id}`);
check('/demos/<id> sends the owner to the sound\'s permanent address', redirect(oldId) && oldId.h.location.startsWith('/bogo-fixture/sounds/qa-snd-melody-'), `${oldId.s} ${oldId.h.location}`);
const slug = (id, w) => `${w}-${id.slice(0, 8)}`;
const oldHandle = await get(V.owner, `/bogo-fixture/demos/${slug(made.melody.id, 'qa-snd-melody')}`);
check('/<handle>/demos/<slug> sends the owner to /<handle>/sounds/<slug>', redirect(oldHandle) && oldHandle.h.location === oldId.h.location, `${oldHandle.s} ${oldHandle.h.location}`);
const page = await get(V.owner, oldId.h.location);
eq('the sound page opens for the owner', page.s, 200);
check('the page names the type above the title', has(page.t, 'Melodic loop') && has(page.t, 'snd-type'), '');
check('the page shows BPM, key and mood facts', has(page.t, 'D minor') && has(page.t, 'Warm') && has(page.t, 'Guitar'));
check('a building block shows no "Looking for"', !has(page.t, 'Looking for') || !has((await get(V.owner, '/' + OWNER + '/sounds/' + slug(made.beat.id, 'qa-snd-beat'))).t, 'dmp__chips'));
const idPage = await get(V.owner, `/sounds/${made.melody.id}`);
check('/sounds/<id> opens or sends on for the owner', redirect(idPage) || idPage.s === 200, `${idPage.s}`);
const verseP = await get(V.owner, '/' + OWNER + '/sounds/' + slug(made.verse.id, 'qa-snd-verse'));
check('an open verse still shows what it is looking for', has(verseP.t, 'Looking for'), '');

// ---- a stranger: the same 404 on both address forms, before any redirect ----
const unknownOld = await get(V.member, `/${OWNER}/demos/nothing-here-zzzzzzzz`);
const unknownNew = await get(V.member, `/${OWNER}/sounds/nothing-here-zzzzzzzz`);
eq('unknown sound (old form) 404', unknownOld.s, 404); eq('unknown sound (new form) 404', unknownNew.s, 404);
for (const [name, s] of Object.entries(secret)) {
  const words = 'qa-snd-secret-' + name;
  const who = name === 'connections' ? ['member', 'blocked', 'out'] : ['member', 'blocked', 'out', ...(name === 'link' ? [] : [])];
  for (const v of who.filter((x) => x !== 'out')) {
    const a = await get(V[v], `/${OWNER}/demos/${slug(s.id, words)}`), b = await get(V[v], `/${OWNER}/sounds/${slug(s.id, words)}`);
    const c = await get(V[v], `/demos/${s.id}`), d = await get(V[v], `/sounds/${s.id}`);
    check(`${v} / ${name}: all four addresses are the same empty 404`, [a, b, c, d].every((r) => r.s === 404 && !r.h.location && !has(r.t, 'Qa snd') && r.t.length === unknownNew.t.length), [a, b, c, d].map((r) => r.s + '/' + r.t.length).join(' '));
  }
  const o = await get(V.out, `/${OWNER}/sounds/${slug(s.id, words)}`);
  check(`signed out / ${name}: goes to sign-in, nothing else`, o.s === 302 && o.h.location.startsWith('/sign-in') && !has(o.t, 'Qa snd'), `${o.s} ${o.h.location}`);
}
const connSees = await get(V.conn, `/${OWNER}/sounds/${slug(secret.connections.id, 'qa-snd-secret-connections')}`);
check('control: a connection still opens the connections-only sound', connSees.s === 200 || redirect(connSees), `${connSees.s}`);
const holder = await get(V.member, `/${OWNER}/sounds/${slug(secret.link.id, 'qa-snd-secret-link')}?k=${TOKEN}`);
check('control: a member with the private link opens it', holder.s === 200 || redirect(holder), `${holder.s}`);
const holderOld = await get(V.member, `/demos/${secret.link.id}?k=${TOKEN}`);
check('control: the old address with the link redirects and carries ?k=', redirect(holderOld) && holderOld.h.location.includes('k=' + TOKEN), `${holderOld.s} ${holderOld.h.location}`);

// ---- Explore filters ----
const SECRET_TITLES = ['Qa snd secret private', 'Qa snd secret connections', 'Qa snd secret link'];
const list = async (v, qs) => get(V[v], '/sounds?tab=explore' + qs);
const titlesOf = (html) => KINDS.filter((k) => has(html, 'Qa snd ' + k + '<') || has(html, '>Qa snd ' + k)).concat(SECRET_TITLES.filter((t) => has(html, t)));
for (const [label, qs, want] of [
  ['kind=melody', '&kind=melody', ['melody']],
  ['kind=verse', '&kind=verse', ['verse']],
  ['kind=oneshot', '&kind=oneshot', ['oneshot']],
  ['bpm 104 to 106', '&bpm_min=104&bpm_max=106', ['melody', 'drums', 'sample']],
  ['exact 100 (plus or minus 2)', '&bpm_min=100&exact=1', ['demo', 'verse', 'remix']],
  ['a one-shot has no tempo, so a tempo filter never finds it', '&bpm_min=120&bpm_max=130', []],
  ['key D minor', '&key_note=D&key_mode=minor', ['melody']],
  ['key A# major finds the Bb beat', '&key_note=Bb&key_mode=major', ['beat']],
  ['mood dark', '&mood=dark', ['beat', 'melody', 'drums', 'sample', 'oneshot', 'vocal', 'stem', 'pack'].filter((k) => k !== 'melody')],
  ['instrument drums', '&instrument=drums', ['drums']],
  ['genre jazz', '&genre=jazz', ['sample']],
  ['words "verse"', '&q=verse', ['verse']],
]) {
  const r = await list('member', qs);
  const got = titlesOf(r.t);
  check(`filter ${label}: exactly the right public sounds, nothing secret`, r.s === 200 && JSON.stringify([...got].sort()) === JSON.stringify([...want].sort()), `${r.s} got ${got} want ${want}`);
}
const everything = await list('member', '');
check('Explore with no filter lists no private, connections-only or link-only sound', !SECRET_TITLES.some((t) => has(everything.t, t)));
const secretFilters = ['&kind=melody', '&bpm_min=100&bpm_max=110', '&key_note=D&key_mode=minor', '&mood=dark', '&instrument=guitar', '&genre=soul', '&q=secret', '&q=Qa+snd+secret'];
for (const qs of secretFilters) {
  for (const v of ['member', 'blocked', 'conn']) {
    const r = await list(v, qs);
    check(`${v}: filter ${qs} never lists a private, connections-only or link-only sound`, !SECRET_TITLES.some((t) => has(r.t, t)) || (v === 'conn' && false), SECRET_TITLES.filter((t) => has(r.t, t)).join());
  }
}
const bl = await list('blocked', '');
check('a member blocked by the owner sees none of the owner\'s sounds in Explore', !has(bl.t, 'Qa snd'));
const mine = await list('owner', '&kind=melody');
check('the owner\'s own sounds are not in Explore (they are in Your library)', !has(mine.t, 'Qa snd melody'));
const lib = await get(V.owner, '/sounds?tab=library');
check('Your library lists every sound of the owner including private ones, with type and audience', has(lib.t, 'Qa snd secret private') && has(lib.t, 'Only me') && has(lib.t, 'Melodic loop'));
const libM = await get(V.member, '/sounds?tab=library');
check('another member\'s library lists none of the owner\'s sounds', !has(libM.t, 'Qa snd'));
const empty = await list('member', '&kind=pack&mood=bright');
check('no match: "Nothing matches yet." with Clear filters', has(empty.t, 'Nothing matches yet.') && has(empty.t, 'Clear filters'));
check('type tiles: All and the eleven types', (everything.t.match(/class="snd-tile"/g) ?? []).length === 12, String((everything.t.match(/class="snd-tile"/g) ?? []).length));
check('filter row: BPM, Key, Genre and Filters', ['>BPM<', '>Key<', '>Genre<', 'Filters'].every((t) => has(everything.t, t)));
const chip = await list('member', '&kind=drums&mood=dark');
check('active filters appear as removable chips', has(chip.t, 'snd-chip'), '');
// The search bar (2026-12-20): words only narrow the public list.
const bar = await list('member', '&q=' + encodeURIComponent('secret private'));
check('search bar is drawn and keeps the words', has(bar.t, 'snd-find') && has(bar.t, 'value="secret private"'));
check('searching a private sound\'s name finds nothing', !has(bar.t, 'Qa snd secret private</a>') && has(bar.t, 'Nothing matches yet.'));

// ---- Discover's sentence reader ----
const find = async (c, q, extra = '') => get(c, '/api/search?q=' + encodeURIComponent(q) + extra);
const s1 = await find(V.member, '105 bpm drum loops', '&auto=1');
check('search "105 bpm drum loops": suggests Sounds, chips returned, the public drum loop only', s1.j?.suggested === 'demos' && s1.j.scope === 'demos' && s1.j.chips.length >= 2 && s1.j.hits.some((h) => h.title === 'Qa snd drums') && !s1.j.hits.some((h) => /secret/.test(h.title)), JSON.stringify(s1.j).slice(0, 300));
check('the sound hit says its type and carries BPM', s1.j?.hits.find((h) => h.title === 'Qa snd drums')?.sub.startsWith('Drum loop · ') && s1.j.hits.find((h) => h.title === 'Qa snd drums').tags.some((t) => /BPM/.test(t)));
const s2 = await find(V.member, 'open verses in D minor', '&auto=1');
check('search "open verses in D minor": nothing secret even though a private D minor melody exists', !s2.j?.hits.some((h) => /secret/.test(h.title)), JSON.stringify(s2.j?.hits.map((h) => h.title)));
const s3 = await find(V.member, 'melodic loops in D minor', '&auto=1');
check('search "melodic loops in D minor" finds the public one and never the secrets', s3.j?.hits.some((h) => h.title === 'Qa snd melody') && !s3.j.hits.some((h) => /secret/.test(h.title)), JSON.stringify(s3.j?.hits.map((h) => h.title)));
const s4 = await find(V.member, '105 bpm drum loops', '');
check('without auto the scope stays All (the member can switch back)', s4.j?.scope === 'all' && s4.j.suggested === 'demos');
const s5 = await find(V.member, 'female vocalists in London', '&auto=1');
check('"female" is never a chip', s5.s === 200 && !s5.j.chips.some((c) => /female/i.test(c.label + c.words)), JSON.stringify(s5.j?.chips));
const s6 = await find(V.blocked, 'melodic loops', '&auto=1');
check('a blocked member gets none of the owner\'s sounds from search', !s6.j?.hits.some((h) => /Qa snd/.test(h.title)), JSON.stringify(s6.j?.hits.map((h) => h.title)));
const s7 = await find(V.out, 'melodic loops');
eq('signed out search is refused (401)', s7.s, 401);
const dpage = await get(V.member, '/discover');
check('Discover says People and Sounds', has(dpage.t, '>People<') && has(dpage.t, '>Sounds<') && !has(dpage.t, '>Creatives<'));

// ---- the profile ----
const prof = await get(V.member, '/' + OWNER);
check('a profile with several types has type chips and the heading "Sounds"', has(prof.t, 'data-dkinds') && has(prof.t, '>Sounds<'), '');
check('the profile never lists a private, connections-only or link-only sound to a member', !SECRET_TITLES.some((t) => has(prof.t, t)));

// ---- navigation ----
const home = await get(V.owner, '/account/world');
check('the rail item and phone tab say Sounds and go to /sounds', /href="\/sounds"[^>]*>[\s\S]{0,400}Sounds/.test(home.t) && !/rail__l">Demos</.test(home.t));
check('"sounds" is a reserved handle (the route exists)', (await get(V.owner, '/sounds')).s === 200);

// ---- before migration 0048: behaves as Demos did ----
if (PRE) {
  const P = { owner: await mk(PRE, OWNER), member: await mk(PRE, 'writer-test') };
  const l = await get(P.owner, '/sounds?tab=explore');
  eq('pre-0048: /sounds opens', l.s, 200);
  check('pre-0048: no type tiles, no Type control, no Mood or Instrument', !has(l.t, 'snd-tile') && !has(l.t, '>Type<') && !has(l.t, 'name="mood"') && !has(l.t, 'name="instrument"'));
  check('pre-0048: BPM, Key and Genre filters still offered', ['>BPM<', '>Key<', '>Genre<'].every((t) => has(l.t, t)));
  const n = await get(P.owner, '/sounds/new');
  check('pre-0048: upload opens on the form, no "What are you sharing?"', n.s === 200 && !has(n.t, 'snd-kinds') && has(n.t, 'name="title"'));
  const c = await post(P.owner, '/api/demos', { title: 'Qa snd pre', audience: 'private', kind: 'verse', mood: 'dark' });
  eq('pre-0048: a create without the rights tick still works (as before)', c.s, 200);
  await upload(P.owner, c.j?.id);
  const pg = await get(P.owner, c.j?.href);
  check('pre-0048: the sound opens as an unfinished song', pg.s === 200 && has(pg.t, 'Unfinished song'), `${pg.s}`);
  const f = await get(P.member, '/sounds?tab=explore&kind=melody&mood=dark&instrument=guitar');
  eq('pre-0048: type, mood and instrument filters in the address are ignored without error', f.s, 200);
  eq('pre-0048: /demos redirects as usual', (await get(P.owner, '/demos')).h.location, '/sounds');
  sql(["DELETE FROM demos WHERE title LIKE 'Qa snd %'"], false, process.env.PRE_STATE || '/tmp/qa-pre-state');
}

sql(["DELETE FROM blocks WHERE blocker_id='" + UID(OWNER) + "' AND blocked_id='" + UID('demos-test') + "'"]);
clean();
console.log(`\n${passes} PASS, ${fails} FAIL`);
process.exit(fails ? 1 : 0);
