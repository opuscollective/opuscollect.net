// Who may write to, read and see what in Messages, against a LOCAL server (fixtures: qa-profiles/seed.sh, login.mjs).
// Usage: BASE=http://localhost:8788 node scripts/qa-messages/verify.mjs          (add PRE=1 for a database without 0052)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const { request } = createRequire(import.meta.url)('playwright');
const base = process.env.BASE || 'http://localhost:8788', pre = !!process.env.PRE;
if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(base)) throw new Error('local only');
const wr = (...a) => execFileSync('npx', ['wrangler', ...a, ...(process.env.PERSIST ? ['--persist-to', process.env.PERSIST] : [])], { stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' });
const sql = (s) => { fs.mkdirSync('/tmp/qa', { recursive: true }); fs.writeFileSync('/tmp/qa/ms.sql', s); wr('d1', 'execute', 'opus-db', '--local', '--file', '/tmp/qa/ms.sql'); };
const as = (h) => request.newContext({ baseURL: base, storageState: `/tmp/qa/${h}.json`, extraHTTPHeaders: { origin: base } });
let ok = 0, bad = 0;
const is = (name, v, more) => { if (v) ok++; else { bad++; console.log('FAIL', name, more === undefined ? '' : JSON.stringify(more).slice(0, 300)); } };
const T = Date.now(), H = 3_600_000, u = (h) => (h === 'bogo' ? 'qa-u-bogo-fixture' : `qa-u-${h}-test`);
const [A, B, C, D] = await Promise.all(['bogo-fixture', 'producer-test', 'writer-test', 'demos-test'].map(as));
const N = await request.newContext({ baseURL: base, extraHTTPHeaders: { origin: base } });
const ids = ['bogo', 'producer', 'writer', 'demos'].map((h) => `'${u(h)}'`).join();
const plusOnly = pre ? '' : 'DELETE FROM dm_reactions; DELETE FROM chat_prefs;';
sql(`DELETE FROM rate_limits; ${plusOnly} DELETE FROM dm_messages; DELETE FROM conversations; DELETE FROM blocks WHERE blocker_id IN (${ids}) OR blocked_id IN (${ids});
DELETE FROM connections WHERE requester_id IN (${ids}) AND addressee_id IN (${ids}); DELETE FROM notifications WHERE user_id IN (${ids});
INSERT INTO connections (id, requester_id, addressee_id, status, created_at) VALUES ('qams-ab', '${u('bogo')}', '${u('producer')}', 'accepted', ${T});
DELETE FROM open_sessions WHERE id LIKE 'qams-%';
INSERT INTO open_sessions (id, host_user_id, title, start_at, end_at, timezone, place_id, status, created_at, updated_at, remote, visibility)
 SELECT 'qams-prv', '${u('producer')}', 'Secret Room', ${T - H / 2}, ${T + H}, 'America/Chicago', (SELECT id FROM places LIMIT 1), 'open', ${T}, ${T}, 1, 'invite';`);

const get = async (x, p) => { const r = await x.get(p); return { s: r.status(), d: await r.json().catch(() => null) }; };
const post = async (x, p, data) => { const r = await x.post(p, { data }); return { s: r.status(), d: await r.json().catch(() => null) }; };
let n = 0; const say = (x, id, body, more = {}) => post(x, '/api/messages/' + id, { body, cid: 'qa-ms-' + ++n + '-' + T, ...more });

// ── connections
let r = await post(A, '/api/messages', { to: 'producer-test' }); const ab = r.d?.id;
is('a connection opens', r.s === 200 && ab, r);
is('opening alone puts nothing in either inbox', !(await get(B, '/api/messages')).d.rows.some((x) => x.id === ab));
r = await say(A, ab, 'first'); is('a connection can write', r.s === 200, r);
const cid = 'qa-same-' + T; await say(A, ab, 'once', { cid }); await say(A, ab, 'once', { cid });
let box = (await get(B, '/api/messages')).d; is('it is unread, once, for them', box.rows.find((x) => x.id === ab)?.unread && box.counts.unread === 1, box.counts);
is('and in Unread', (await get(B, '/api/messages?filter=unread')).d.rows.length === 1);
let t = await get(B, '/api/messages/' + ab);
is('the same send twice is one message', t.d.messages.filter((m) => m.body === 'once').length === 1, t);
is('order is kept', t.d.messages.map((m) => m.body).join() === 'first,once');
is('reading clears it', (await get(B, '/api/messages')).d.counts.unread === 0);
is('my own message is never unread for me', (await get(A, '/api/messages')).d.counts.unread === 0);

// ── strangers
is('a stranger to the conversation gets 404', (await get(C, '/api/messages/' + ab)).s === 404);
is('the same for one that does not exist', (await get(C, '/api/messages/nope')).s === 404);
is('a stranger cannot write into it', (await say(C, ab, 'x')).s === 404);
is('nor share, react, pin or invite', (await Promise.all([get(C, `/api/messages/${ab}?share=1`), post(C, '/api/messages/' + ab, { action: 'react', messageId: 1, emoji: '🔥' }), post(C, '/api/messages/' + ab, { action: 'pin' }), post(C, '/api/messages/' + ab, { action: 'invite', sessionId: 'qams-prv' })])).every((x) => x.s >= 400));
is('its page is a 404', (await C.get('/messages/' + ab)).status() === 404);
is('no session cookie: no answer', (await get(N, '/api/messages/' + ab)).s === 401 && (await get(N, '/api/messages')).s === 401);
is('and the page asks to sign in', (await N.get('/messages', { maxRedirects: 0 })).status() === 302);
is('a foreign origin cannot send', (await A.post('/api/messages/' + ab, { data: { body: 'x', cid: 'z' }, headers: { origin: 'https://evil.example' } })).status() === 403);

// ── what a connection request does and does not do
r = await post(D, '/api/connections', { handle: 'bogo-fixture', message: 'Hello from a connection note' });
box = (await get(A, '/api/messages')).d;
is('a connection request is not in the inbox', !JSON.stringify(box).includes('Hello from a connection note') && box.counts.requests === 0, [r.s, box.counts]);
is('nor in message requests', (await get(A, '/api/messages?filter=requests')).d.rows.length === 0);

if (pre) {
  r = await post(C, '/api/messages', { to: 'bogo-fixture' });
  is('before 0052: connections only', r.s === 403 || r.s === 400, r);
} else {
  // ── message requests
  r = await post(C, '/api/messages', { to: 'bogo-fixture' }); const cb = r.d?.id; is('someone unconnected can open one', !!cb, r);
  is('and send one message', (await say(C, cb, 'May I write to you?')).s === 200);
  is('a second waits for an answer', (await say(C, cb, 'hello?')).s >= 400);
  box = (await get(A, '/api/messages')).d;
  is('it waits in Requests, not in All', !box.rows.some((x) => x.id === cb) && box.counts.requests === 1, box.counts);
  is('and does not count as unread', box.counts.unread === 0);
  r = await get(A, '/api/messages?filter=requests'); is('Requests shows it', r.d.rows.length === 1 && r.d.rows[0].preview.includes('May I'), r);
  t = await get(A, '/api/messages/' + cb); is('reading it says who it is from', t.d.request === 'from-them', t.d);
  is('and is not reported as seen', (await get(C, '/api/messages/' + cb)).d.theirReadAt === 0);
  is('the sender cannot accept their own', (await post(C, '/api/messages/' + cb, { action: 'accept' })).s >= 400);
  is('a third person cannot accept', (await post(B, '/api/messages/' + cb, { action: 'accept' })).s === 404);
  // accepting their connection request is a different thing
  await post(A, '/api/messages/' + cb, { action: 'decline' });
  is('declined: gone from my requests', (await get(A, '/api/messages')).d.counts.requests === 0);
  const seen = await get(C, '/api/messages/' + cb); is('the sender is not told', !/declin/i.test(JSON.stringify(seen.d)), seen.d);
  is('and still cannot send more', (await say(C, cb, 'again')).s >= 400);
  is('declined: I cannot write either', (await say(A, cb, 'x')).s >= 400);
  r = await post(D, '/api/messages', { to: 'producer-test' }); const db = r.d?.id; await say(D, db, 'Your drums'); await post(B, '/api/messages/' + db, { action: 'accept' });
  is('accepted: both can write', (await say(B, db, 'yo')).s === 200 && (await say(D, db, 'yes')).s === 200);
  is('accepting a message is not connecting', !(await get(B, '/api/messages/' + db)).d.connected);
  r = await post(D, '/api/messages', { to: 'writer-test' }); await say(D, r.d.id, 'Hi'); await say(C, r.d.id, 'Hi back');
  is('answering a request accepts it', (await say(D, r.d.id, 'Good')).s === 200);
  await post(C, '/api/messages', { requests: false });
  is('someone who takes no requests gets none', (await post(B, '/api/messages', { to: 'writer-test' })).s >= 400);
  await post(C, '/api/messages', { requests: true });

  // ── reactions, replies, taking back
  const mid = (await get(A, '/api/messages/' + ab)).d.messages.at(-1).id;
  is('react', (await post(B, '/api/messages/' + ab, { action: 'react', messageId: mid, emoji: '🔥' })).s === 200 && (await get(A, '/api/messages/' + ab)).d.messages.at(-1).reactions?.[0]?.emoji === '🔥');
  is('only the known reactions', (await post(B, '/api/messages/' + ab, { action: 'react', messageId: mid, emoji: '<b>' })).s >= 400);
  is('no reacting across conversations', (await post(D, '/api/messages/' + db, { action: 'react', messageId: mid, emoji: '🔥' })).s >= 400);
  await say(B, db, 'other thread'); const other = (await get(B, '/api/messages/' + db)).d.messages.at(-1).id;
  await say(B, ab, 'quoting', { reply: other }); is('a reply cannot quote another conversation', !(await get(A, '/api/messages/' + ab)).d.messages.at(-1).reply);
  is('I cannot take back theirs', (await post(B, '/api/messages/' + ab, { action: 'unsend', messageId: mid })).s >= 400);
  await post(A, '/api/messages/' + ab, { action: 'unsend', messageId: mid }); t = await get(B, '/api/messages/' + ab);
  is('taken back: the words are gone for both', !t.d.messages.some((m) => m.body === 'once') && t.d.messages.some((m) => m.removed), t.d.messages);
  // ── my own view
  await post(A, '/api/messages/' + ab, { action: 'archive' });
  is('archived leaves All', !(await get(A, '/api/messages')).d.rows.some((x) => x.id === ab) && (await get(A, '/api/messages?filter=archived')).d.rows.length === 1);
  is('only for me', (await get(B, '/api/messages')).d.rows.some((x) => x.id === ab));
  await say(B, ab, 'back'); is('a new message brings it back', (await get(A, '/api/messages')).d.rows.some((x) => x.id === ab));
  await post(A, '/api/messages/' + ab, { action: 'mute' }); is('muted is not counted', (await get(A, '/api/messages')).d.counts.unread === 0);
  await post(A, '/api/messages/' + ab, { action: 'clear' });
  is('deleting clears my side only', (await get(A, '/api/messages/' + ab)).d.messages.length === 0 && (await get(B, '/api/messages/' + ab)).d.messages.length > 0);
}

// ── shared things are read as the viewer
await say(B, ab, base + '/sessions/qams-prv');
t = (await get(A, '/api/messages/' + ab)).d.messages.at(-1);
is('a private Session tells an outsider nothing', t.card?.gone && !JSON.stringify(t).includes('Secret Room'), t);
is('its host sees it', (await get(B, '/api/messages/' + ab)).d.messages.at(-1).card?.title === 'Secret Room');
is('only the host can invite with it', (await post(A, '/api/messages/' + ab, { action: 'invite', sessionId: 'qams-prv', cid: 'i1' })).s >= 400);
is('inviting shows the card', (await post(B, '/api/messages/' + ab, { action: 'invite', sessionId: 'qams-prv', cid: 'i2' })).s === 200 && (await get(A, '/api/messages/' + ab)).d.messages.at(-1).card?.title === 'Secret Room');
// Two real sounds of mine with ordinary ids (fixture ids are not the shape a link takes): one only for me, one public.
const cols = (t, skip) => JSON.parse(wr('d1', 'execute', 'opus-db', '--local', '--json', '--command', `SELECT name FROM pragma_table_info('${t}')`))[0].results.map((c) => c.name).filter((c) => !skip.includes(c));
const dc = cols('demos', ['id', 'title', 'visibility', 'current_file_id']), fc = cols('demo_files', ['id', 'demo_id']), cur = cols('demos', []).includes('current_file_id');
const PRV = 'aaaaaaaa-1111-4111-8111-111111111111', PUB = 'bbbbbbbb-1111-4111-8111-111111111111';
sql([[PRV, 'Nobody Hears This', 'private'], [PUB, 'Everybody Hears This', 'public']].map(([id, name, v]) => `DELETE FROM demo_files WHERE demo_id = '${id}'; DELETE FROM demos WHERE id = '${id}';
INSERT INTO demos (id, title, visibility, ${dc}) SELECT '${id}', '${name}', '${v}', ${dc} FROM demos WHERE id = 'qa-d-memo';
INSERT INTO demo_files (id, demo_id, ${fc}) SELECT 'f${id}', '${id}', ${fc} FROM demo_files WHERE demo_id = 'qa-d-memo';${cur ? `UPDATE demos SET current_file_id = 'f${id}' WHERE id = '${id}';` : ''}`).join('\n'));
await say(A, ab, base + '/sounds/' + PRV);
is('my own private sound: I see it', (await get(A, '/api/messages/' + ab)).d.messages.at(-1).card?.title === 'Nobody Hears This');
t = (await get(B, '/api/messages/' + ab)).d.messages.at(-1);
is('sharing it does not open it', t.card?.gone && !JSON.stringify(t).includes('Nobody Hears'), t);
is('nor its file', (await get(B, `/api/demos/${PRV}/files/f${PRV}`)).s === 404 && (await get(B, '/api/demos/' + PRV)).s >= 400);
await say(A, ab, base + '/sounds/' + PUB); is('a public one shows', (await get(B, '/api/messages/' + ab)).d.messages.at(-1).card?.title === 'Everybody Hears This', (await get(B, '/api/messages/' + ab)).d.messages.at(-1));

// ── blocks
await post(B, '/api/blocks', { handle: 'bogo-fixture' });
sql(`INSERT OR IGNORE INTO blocks (blocker_id, blocked_id, created_at) VALUES ('${u('producer')}', '${u('bogo')}', ${T});`);
is('blocked: no more writing', (await say(A, ab, 'still there?')).s >= 400);
is('blocked: not offered as someone to write to', !(await get(A, '/api/messages?q=pia')).d.people.some((p) => p.handle === 'producer-test'));
is('blocked: not in the inbox', !(await get(A, '/api/messages')).d.rows.some((x) => x.id === ab && x.unread));
sql(`DELETE FROM blocks WHERE blocker_id = '${u('producer')}';`);
if (!pre) {
  r = await post(C, '/api/messages', { to: 'demos-test' }); const cd = r.d.id; // answered yes above
  is('an accepted request lets them write', (await say(C, cd, 'one')).s === 200);
  await post(D, '/api/connections/block', { handle: 'writer-test', on: true }); await post(D, '/api/connections/block', { handle: 'writer-test', on: false });
  is('blocking ends the old yes, also after unblocking', (await say(C, cd, 'two')).s >= 400);
  sql(`UPDATE profiles SET in_world = 0 WHERE owner_user_id = '${u('writer')}';`);
  is('off World: strangers do not find them here', !(await get(A, '/api/messages?q=writer')).d.people.some((p) => p.handle === 'writer-test'));
  sql(`UPDATE profiles SET in_world = 1 WHERE owner_user_id = '${u('writer')}';`);
}
is('a very long search is only a search', (await get(A, '/api/messages?q=' + encodeURIComponent('é'.repeat(80)))).s === 200);
sql(`DELETE FROM demo_files WHERE demo_id IN ('${PRV}', '${PUB}'); DELETE FROM demos WHERE id IN ('${PRV}', '${PUB}');`);
console.log(`${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
