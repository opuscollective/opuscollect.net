// Who is told what about whom: alerts, Do Not Disturb, Invisible and the Live Sessions row, with four real accounts and
// their real sockets. LOCAL only, simulated Discord. Needs `wrangler dev --port 4321`, qa-sessions/mock-discord.mjs, the
// qa-profiles seed and qa-profiles/login.mjs. About a minute and a half (the Worker remembers who is invisible for 20 s).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { request } = require('playwright');
const WS = require(fs.existsSync('node_modules/ws') ? process.cwd() + '/node_modules/ws' : 'ws');
const base = process.env.BASE || 'http://localhost:4321', dir = '.wrangler/state/v3/d1/miniflare-D1DatabaseObject/';
const db = fs.readdirSync(dir).filter((f) => f.endsWith('.sqlite') && f !== 'metadata.sqlite').map((f) => new DatabaseSync(dir + f)).find((d) => d.prepare("SELECT 1 FROM sqlite_master WHERE name = 'alert_prefs'").get());
db.exec('PRAGMA busy_timeout = 5000');
const sql = (s) => db.exec(s), one = (s) => db.prepare(s).get();
const kv = (v) => execFileSync('npx', ['wrangler', 'kv', 'key', 'put', 'status:v1', JSON.stringify(v), '--local', '--binding', 'WAITLIST'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ok = 0, bad = 0;
const is = (n, v) => { if (v) ok++; else { bad++; console.log('FAIL', n); } };

const U = { A: 'qa-u-bogo-fixture', B: 'qa-u-producer-test', C: 'qa-u-writer-test', D: 'qa-u-demos-test' }, H = { A: 'bogo-fixture', B: 'producer-test', C: 'writer-test', D: 'demos-test' };
const ids = Object.values(U).map((x) => `'${x}'`).join(','), T = Date.now();
const wipe = () => sql(`DELETE FROM alert_told; DELETE FROM rate_limits;`);
sql(`DELETE FROM member_presence; DELETE FROM presence_here; DELETE FROM alert_told; DELETE FROM alert_prefs; DELETE FROM rate_limits; DELETE FROM chat_prefs; DELETE FROM follows WHERE follower_id IN (${ids});
  DELETE FROM blocks; DELETE FROM notifications WHERE user_id IN (${ids}); DELETE FROM open_session_invites; DELETE FROM open_session_joins; DELETE FROM open_sessions;
  DELETE FROM connections WHERE requester_id IN (${ids}) AND addressee_id IN (${ids});
  INSERT INTO connections (id, requester_id, addressee_id, status, created_at) VALUES ('qal-1', '${U.A}', '${U.B}', 'accepted', ${T}), ('qal-2', '${U.C}', '${U.A}', 'accepted', ${T});`);
kv({ off: [], quiet: [], conn: [], notes: {} });
const X = {}, got = { A: [], B: [], C: [], D: [] };
for (const k of 'ABCD') {
  X[k] = await request.newContext({ baseURL: base, storageState: `/tmp/qa/${H[k]}.json`, extraHTTPHeaders: { origin: base } });
  const cookie = (await X[k].storageState()).cookies.map((c) => c.name + '=' + c.value).join('; ');
  const s = new WS(base.replace('http', 'ws') + '/api/chat/socket', { headers: { origin: base, cookie } });
  s.on('message', (m) => { const t = String(m); if (t.includes('"alert"')) { const j = JSON.parse(t); got[k].push((j.event ?? j.e ?? j).alert ?? JSON.stringify(j)); } });
  await new Promise((r, x) => { s.on('open', r); s.on('error', x); });
  await X[k].get('/api/presence?beat='); // here
}
/** What each of them was told by `fn`, as "BC" and the alerts themselves. */
const told = async (fn) => { for (const k in got) got[k].length = 0; await fn(); await sleep(700); return { who: Object.keys(got).filter((k) => got[k].length).join(''), n: Object.values(got).flat().length, last: Object.values(got).flat()[0] }; };
const back = async () => { sql(`UPDATE presence_here SET here_at = ${Date.now() - 40 * 60_000} WHERE user_id = '${U.A}'`); await X.A.get('/api/presence?beat='); };
const pref = (k, about, set) => X[k].post('/api/alerts', { data: { about, set } });
const pres = (k, data) => X[k].post('/api/presence', { data });
let r;

// ---- online ----
r = await told(back); is('nobody hears "online" unless they chose it: ' + r.who, r.who === '');
is('a connection can choose it', (await pref('B', H.A, { online: true })).ok());
is('someone who is not a connection cannot, and learns nothing', (await pref('D', H.A, { online: true })).status() === 404 && (await X.D.get('/api/alerts?about=' + H.A)).status() === 404 && (await X.D.get('/api/alerts?about=nobody-here')).status() === 404);
is('a forged default for "online" is refused', (await pref('C', undefined, { online: true })).status() === 400);
wipe(); r = await told(back); is('only the one who chose it hears: ' + r.who, r.who === 'B' && r.last?.type === 'online' && r.last.who.handle === H.A);
is('nothing private is in it', !JSON.stringify(r.last ?? {}).includes('qa-u-'));
r = await told(async () => { await X.A.get('/api/presence?beat='); await X.A.get('/api/presence?beat='); }); is('a refresh or another tab says nothing', r.who === '');
r = await told(back); is('coming back again within two hours says nothing', r.who === '');
wipe(); sql(`UPDATE presence_here SET here_at = ${Date.now() - 40 * 60_000} WHERE user_id = '${U.A}'`);
r = await told(() => Promise.all(Array.from({ length: 6 }, () => X.A.get('/api/presence?beat=')))); is('six tabs at once are one arrival: ' + r.n, r.n === 1);
is('nothing about it is kept', !one(`SELECT 1 AS x FROM notifications WHERE user_id = '${U.B}' AND kind LIKE 'conn_%'`));

// ---- the person being told ----
wipe(); await pres('B', { dnd: true }); r = await told(back); is('Do Not Disturb hears nothing', r.who === '');
await pres('B', { dnd: false });
wipe(); sql(`INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES ('${U.B}', '${U.A}', ${T})`); r = await told(back); is('blocked: nothing', r.who === ''); sql('DELETE FROM blocks');
wipe(); sql(`INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES ('${U.A}', '${U.B}', ${T})`); r = await told(back); is('blocked the other way: nothing', r.who === ''); sql('DELETE FROM blocks');
// ---- available, and the one who sets it ----
await pref('C', undefined, { available: true });
wipe(); r = await told(() => pres('A', { status: { kind: 'available', mins: 60 } })); is('available reaches who chose it: ' + r.who, r.who === 'C' && r.last?.type === 'available');
await pres('A', { status: null }); wipe(); await pres('A', { dnd: true });
r = await told(async () => { await pres('A', { status: { kind: 'available', mins: 60 } }); }); is('not announced while they are in Do Not Disturb', r.who === '');
await pres('A', { status: null }); await pres('A', { dnd: false });

// ---- Sessions ----
const start = (title, extra = {}) => X.A.post('/api/sessions', { data: { title, where: 'remote', now: true, spots: 4, visibility: 'public', ...extra } });
const live = async (k, near = '') => (await (await X[k].get('/api/sessions/live' + near)).json()).html;
for (const k of 'ABC') execFileSync('npx', ['wrangler', 'kv', 'key', 'put', 'dc:u:' + U[k], JSON.stringify({ id: '70000000000000000' + 'ABC'.indexOf(k), name: k + '_dc' }), '--local', '--binding', 'WAITLIST'], { stdio: 'ignore' });
await fetch('http://127.0.0.1:8793/__ctl/reset', { method: 'POST' }).catch(() => 0);
await fetch('http://127.0.0.1:8793/__ctl/bot-perms', { method: 'POST', body: JSON.stringify({ permissions: process.env.PERMS || '8' }) }).catch(() => 0);
for (const i of [0, 1, 2]) await fetch('http://127.0.0.1:8793/__ctl/member', { method: 'POST', body: JSON.stringify({ user: '70000000000000000' + i, in: true, name: 'x' + i }) }).catch(() => 0);
const where = (extra) => ({ ...extra });
wipe(); let s1; r = await told(async () => { const x = await start('Late Night Recording', where()); s1 = await x.json(); if (!x.ok()) console.log('start', x.status(), s1); await sleep(1500); });
const id1 = one(`SELECT id FROM open_sessions WHERE title = 'Late Night Recording'`)?.id;
is('a public Session is told to connections, not to others: ' + r.who, r.who === 'BC' && r.last?.type === 'session' && r.last.session.capacity === 5 && r.last.session.people === 1);
is('the row: shown to connections and others, never to its host', id1 && (await live('B')).includes(id1) && (await live('D')).includes(id1) && !(await live('A')).includes(id1));
is('the row under Following: only people you know or follow', (await live('B', '?near')).includes(id1) && !(await live('D', '?near')).includes(id1));
is('a public Session is joined by asking', (await live('B')).includes('Request to join'));
is('a visitor gets nothing', [401, 302].includes((await (await request.newContext({ baseURL: base })).get('/api/sessions/live', { maxRedirects: 0 })).status()));
sql(`INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES ('${U.A}', '${U.D}', ${T})`); is('blocked: not in the row', !(await live('D')).includes(id1)); sql('DELETE FROM blocks');
sql(`INSERT INTO open_session_joins (session_id, user_id, status, created_at, updated_at) VALUES ('${id1}', '${U.B}', 'accepted', ${T}, ${T})`);
is('whoever is in it does not get it as a suggestion; the count follows', !(await live('B')).includes(id1) && (await live('D')).includes('2 of 5'));
sql(`UPDATE open_sessions SET spots = 1 WHERE id = '${id1}'`); is('a full room says so and offers nothing else', (await live('D')).includes('Session is full') && !(await live('D')).includes('data-live-ask')); sql(`UPDATE open_sessions SET spots = 4 WHERE id = '${id1}'`);
// Private, with one person invited.
wipe(); sql(`DELETE FROM open_session_joins`);
r = await told(async () => { const x = await start('Closed Door', { visibility: 'invite', invite: [H.C] }); if (!x.ok()) console.log('private', x.status(), await x.text()); await sleep(1500); });
const id2 = one(`SELECT id FROM open_sessions WHERE title = 'Closed Door'`)?.id;
is('a private Session: only the invited person is told, as an invitation: ' + r.who + ' ' + r.last?.type, r.who === 'C' && r.last?.type === 'invite');
is('a private Session is in the row of the invited person alone', id2 && (await live('C')).includes(id2) && (await live('C')).includes('Join session') && !(await live('B')).includes('Closed Door') && !(await live('D')).includes('Closed Door'));
await X.A.post('/api/sessions/' + id2, { data: { action: 'cancel' } }); is('an ended Session leaves the row', !(await live('C')).includes(id2));

// ---- kept kinds ----
await pref('C', H.A, { post: true }); wipe();
const mk = await (await X.A.post('/api/posts', { data: { body: 'qa alerts', pics: 0 } })).json(); await X.A.post('/api/posts/' + mk.id, { data: { action: 'publish' } }); await sleep(600);
const kept = (k) => db.prepare(`SELECT COUNT(*) AS n FROM notifications WHERE user_id = '${U[k]}' AND kind = 'conn_post'`).get().n;
is('a post is a notification for who chose it, once: ' + kept('C') + kept('B'), kept('C') === 1 && kept('B') === 0);
await X.A.post('/api/posts/' + mk.id, { data: { action: 'publish' } }); await sleep(300); is('publishing again adds none', kept('C') === 1);
await X.A.delete('/api/posts/' + mk.id); await sleep(300); is('a deleted post takes its notification with it', kept('C') === 0);

// ---- Invisible ----
await pres('A', { dnd: false }); await pres('A', { status: { kind: 'available', mins: 60 } });
const mine = one(`SELECT id FROM profiles WHERE owner_user_id = '${U.A}' AND kind = 'musician'`).id, listed = async () => (await (await X.B.get('/api/status')).json()).online.includes(mine);
await listed(); sql(`INSERT INTO member_presence (user_id, invisible, updated_at) VALUES ('${U.B}', 1, ${T}) ON CONFLICT (user_id) DO UPDATE SET invisible = 1`);
const other = one(`SELECT id FROM profiles WHERE owner_user_id = '${U.B}' AND kind = 'musician'`).id;
is('invisible set through another Worker holds at once', !(await (await X.C.get('/api/status')).json()).online.includes(other)); sql(`UPDATE member_presence SET invisible = 0 WHERE user_id = '${U.B}'`);
await pres('A', { invisible: true }); wipe();
const hush = await (await X.A.post('/api/posts', { data: { body: 'x', pics: 0 } })).json(); await X.A.post('/api/posts/' + hush.id, { data: { action: 'publish' } }); await sleep(600);
is('invisible: nobody is told of a post', kept('C') === 0);
r = await told(back); is('invisible: an arrival is not told, at once', r.who === '');
await sleep(21_000);
r = await told(async () => { await start('Ghost Room'); await sleep(1500); }); is('invisible: a Session they start is not told', r.who === '');
const id3 = one(`SELECT id FROM open_sessions WHERE title = 'Ghost Room'`)?.id;
is('invisible: their Session is in nobody’s row', id3 && !(await live('B')).includes(id3) && !(await live('D')).includes(id3));
const seen = JSON.stringify(await (await X.B.get('/api/presence?list&chat')).json()), st = JSON.stringify(await (await X.B.get('/api/status')).json()), pid = one(`SELECT id FROM profiles WHERE owner_user_id = '${U.A}' AND kind = 'musician'`).id;
const card = /data-on-person="([^"]*bogo-fixture[^"]*)"/.exec(JSON.parse(seen).row)?.[1] ?? '';
is('invisible: listed as away, with no time and no status', !card || (card.includes('away') && !/ago|Available|Ghost/.test(card)));
is('invisible: nothing in the shared status list', !st.includes(pid) && !st.includes(id3));
const home = await (await X.B.get('/account/world')).text(); is('invisible: Home says nothing of it', !home.includes('Ghost Room'));
wipe(); r = await told(() => pres('A', { invisible: false })); is('turning Invisible off is not an arrival', r.who === '');

// ---- the end of a connection ----
const c0 = one(`SELECT COUNT(*) AS n FROM alert_prefs WHERE about_id = '${U.A}'`).n; await X.B.post('/api/connections/qal-1', { data: { action: 'remove' } });
is('disconnecting ends what was chosen about them', c0 > 0 && !one(`SELECT 1 AS x FROM alert_prefs WHERE user_id = '${U.B}' AND about_id = '${U.A}'`));
console.log(`${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
