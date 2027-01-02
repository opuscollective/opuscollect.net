// Who is shown as Online, to whom, and what they are said to be doing. LOCAL only (fixtures from qa-profiles/seed.sh,
// logged in with qa-profiles/login.mjs, `wrangler dev` running). Usage: BASE=http://localhost:4321 node scripts/qa-online/verify.mjs
// Facts are remembered for 20 seconds in the Worker, so everything set by SQL is set once, before the first question.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const { request } = createRequire(import.meta.url)('playwright');
const base = process.env.BASE || 'http://localhost:4321';
if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(base)) throw new Error('local only');
const wr = (...a) => execFileSync('npx', ['wrangler', ...a], { stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' });
const sql = (s) => { fs.mkdirSync('/tmp/qa', { recursive: true }); fs.writeFileSync('/tmp/qa/online.sql', s); wr('d1', 'execute', 'opus-db', '--local', '--file', '/tmp/qa/online.sql'); };
const one = (s) => JSON.parse(wr('d1', 'execute', 'opus-db', '--local', '--json', '--command', s))[0].results[0];
const as = (h) => request.newContext({ baseURL: base, storageState: `/tmp/qa/${h}.json`, extraHTTPHeaders: { origin: base } });
let ok = 0, bad = 0;
const is = (name, v) => { if (v) ok++; else { bad++; console.log('FAIL', name); } };
const T = Date.now(), H = 3_600_000, u = (h) => `qa-u-${h}-test`, V = 'qa-u-bogo-fixture';

const [A, B, C, D] = await Promise.all(['bogo-fixture', 'producer-test', 'writer-test', 'demos-test'].map(as));
const N = await request.newContext({ baseURL: base, extraHTTPHeaders: { origin: base } });

// A post with sound by the producer, for the listening checks.
sql('DELETE FROM rate_limits;');
const mk = await (await B.post('/api/posts', { data: { body: 'qa online', pics: 0, audio: { ms: 6000, peaks: Array(160).fill(40).join(','), title: 'Late Light' } } })).json();
await B.put('/api/posts/' + mk.id + '?audio=1', { data: fs.readFileSync('/tmp/qa-demo/latelight.wav'), headers: { 'content-type': 'audio/wav' } });
await B.post('/api/posts/' + mk.id, { data: { action: 'publish' } });

const conn = ['producer', 'multi', 'ines-calder', 'mina-sato', 'engineer', 'lens', 'keisha-bell', 'oren-vale', 'tomas-reyes', 'photo'];
const online = [...conn.filter((h) => h !== 'lens'), 'writer', 'demos'];
const pres = (h, kind, until, share = 0, post = null) => `INSERT OR REPLACE INTO member_presence (user_id, kind, text, status_at, status_until, share_listening, listen_post, listen_until, updated_at) VALUES ('${u(h)}', ${kind ? `'${kind}'` : 'NULL'}, '', ${T - H}, ${until}, ${share}, ${post ? `'${post}'` : 'NULL'}, ${T + H}, ${T});`;
const room = (id, h, vis) => `INSERT OR REPLACE INTO open_sessions (id, host_user_id, title, start_at, end_at, timezone, place_id, status, created_at, updated_at, remote, visibility) SELECT '${id}', '${u(h)}', 'Secret-${id}', ${T - H / 2}, ${T + H}, 'America/Chicago', place_id, 'open', ${T}, ${T}, 1, '${vis}' FROM profiles WHERE owner_user_id = '${u(h)}';`;
sql([
  `DELETE FROM member_presence; DELETE FROM open_sessions WHERE id LIKE 'qaon-%'; DELETE FROM blocks WHERE blocker_id = '${V}' OR blocked_id = '${V}'; DELETE FROM connections WHERE requester_id = '${V}' OR addressee_id = '${V}'; DELETE FROM follows WHERE follower_id = '${V}' OR followee_id = '${V}';`,
  ...conn.map((h, i) => `INSERT INTO connections (id, requester_id, addressee_id, status, created_at) VALUES ('qaon-c${i}', ${i % 2 ? `'${V}', '${u(h)}'` : `'${u(h)}', '${V}'`}, 'accepted', ${T});`),
  `INSERT INTO connections (id, requester_id, addressee_id, status, created_at) VALUES ('qaon-cp', '${u('demos')}', '${V}', 'pending', ${T});`,
  `DELETE FROM sessions WHERE id LIKE 'qaon-%'; DELETE FROM sessions WHERE user_id = '${u('lens')}'; INSERT INTO sessions (id, user_id, created_at, expires_at, last_seen_at) VALUES ('qaon-lens', '${u('lens')}', ${T}, ${T + 24 * H}, ${T - 2 * H});`,
  ...online.map((h) => `INSERT INTO sessions (id, user_id, created_at, expires_at, last_seen_at) VALUES ('qaon-${h}', '${u(h)}', ${T}, ${T + 24 * H}, ${T});`),
  `INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES ('${u('engineer')}', '${V}', ${T});`,
  pres('producer', 'mixing', T + H, 0, mk.id), pres('mina-sato', 'writing', T - 1), pres('lens', 'recording', T + H), pres('writer', 'available', T + H), pres('tomas-reyes', null, 'NULL', 1, mk.id), pres('photo', 'available', T + H),
  room('qaon-pub', 'multi', 'public'), room('qaon-prv', 'ines-calder', 'invite'), room('qaon-inv', 'keisha-bell', 'public'), room('qaon-qui', 'oren-vale', 'public'),
].join('\n'));
wr('kv', 'key', 'put', 'status:v1', JSON.stringify({ off: [u('keisha-bell')], quiet: [u('oren-vale')], conn: [], notes: {} }), '--local', '--binding', 'WAITLIST');
for (const [x, h] of [[A, 'writer-test'], [C, 'bogo-fixture']]) await x.post('/api/follow', { data: { handle: h, on: true } });
await new Promise((r) => setTimeout(r, 21_000));

const get = async (ctx, q = '?list&chat') => (await ctx.get('/api/presence' + q)).json();
const every = (a) => new Map([...a.row.matchAll(/data-on-person="([^"]+)"/g)].map((m) => { const c = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')); return [c.handle, c]; }));
// `cards` = who is here; `gone` = connections listed as away.
const split = (a, away) => new Map([...every(a)].filter(([, c]) => (c.state === 'away') === away)), cards = (a) => split(a, false), gone = (a) => split(a, true);
let a = await get(A), c = cards(a);
is('connections who are not here are listed as away', [...gone(a).keys()].sort().join() === 'keisha-bell-test,lens-test');
is('away says when, coarsely, and never the time', gone(a).get('lens-test')?.line === 'Active 2 hours ago' && !a.row.includes(String(T - 2 * H)));
is('an invisible member is away with no time, like anyone silent', gone(a).get('keisha-bell-test')?.line === 'Offline' && !gone(a).get('keisha-bell-test').acts.includes('join'));
is('away people come last', [...every(a).keys()].slice(-2).every((h) => gone(a).has(h)));
is('exactly the connections who are here', [...c.keys()].sort().join() === ['producer', 'multi', 'ines-calder', 'mina-sato', 'oren-vale', 'tomas-reyes', 'photo'].map((h) => h + '-test').sort().join());
if (bad) console.log([...c.keys()]);
is('the count is that number', a.total === 7);
is('followers and followed are not listed', !JSON.stringify(a).includes('writer-test'));
is('a pending request is not listed', !c.has('demos-test'));
is('someone who blocked the viewer is not listed', !c.has('engineer-test'));
is('offline with a running status says nothing of it', !JSON.stringify([...gone(a)]).includes('Recording') && !(a.list + a.chat).includes('lens-test'));
is('invisible beats a public Session', !c.has('keisha-bell-test') && !JSON.stringify(a).includes('Secret-qaon-inv'));
is('their status shows', /Mixing/.test(c.get('producer-test').line));
is('not opted in: no listening, although a pointer exists', !c.get('producer-test').listen);
is('an ended status is gone', !/Writing/.test(JSON.stringify(c.get('mina-sato-test'))));
is('a public Session can be joined', c.get('multi-test').acts.includes('join') && c.get('multi-test').session === 'qaon-pub');
is('a private Session gives no id, title or join', !JSON.stringify(a).includes('qaon-prv') && !c.get('ines-calder-test').acts.includes('join'));
is('Session shared with nobody is not told', !JSON.stringify(a).includes('qaon-qui') && c.get('oren-vale-test').state === 'online');
is('opted in: listening shows, with Listen', c.get('tomas-reyes-test').listen?.title === 'Late Light' && c.get('tomas-reyes-test').acts.includes('listen'));
is('order', [...c.keys()].slice(0, 2).join() === 'multi-test,photo-test');
is('invite only offered to a host', ![...c.values()].some((x) => x.acts.includes('invite')));
is('the list and Messages row hold the same people', [...c.keys()].every((h) => a.list.includes(h) && a.chat.includes(h)));

// The post's own visibility decides whether listening can be told: the author blocks the viewer.
sql(`INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES ('${u('producer')}', '${V}', ${T});`);
c = cards(await get(A));
is('a blocked author’s sound is not named', !c.get('tomas-reyes-test').listen && !JSON.stringify([...c]).includes('Late Light'));
is('and they are gone too', !c.has('producer-test'));
sql(`DELETE FROM blocks WHERE blocked_id = '${V}' AND blocker_id = '${u('producer')}';`);

// Own status: set, seen by a connection, not by others, bad input, cleared.
is('visitors get nothing', (await N.get('/api/presence')).status() === 401 && (await N.post('/api/presence', { data: { status: { kind: 'mixing' } } })).status() === 401);
is('another site cannot write', (await A.post('/api/presence', { data: { invisible: true }, headers: { origin: 'https://evil.example' } })).status() === 403);
is('unknown status refused', (await B.post('/api/presence', { data: { status: { kind: 'gaming' } } })).status() === 400);
is('empty custom refused', (await B.post('/api/presence', { data: { status: { kind: 'custom', text: ' ' } } })).status() === 400);
is('set', (await B.post('/api/presence', { data: { status: { kind: 'custom', text: '<b>Tracking</b> drums', mins: 60 }, userId: u('writer') } })).ok());
a = await get(A); c = cards(a);
is('seen by the connection, as text', c.get('producer-test').line.includes('<b>Tracking</b> drums') && !a.row.includes('<b>Tracking') && !a.list.includes('<b>Tracking'));
is('only their own row was written', one(`SELECT kind FROM member_presence WHERE user_id = '${u('writer')}'`).kind === 'available');
is('not told to someone they are not connected to', !JSON.stringify(await get(C)).includes('Tracking') && !JSON.stringify(await (await C.get('/api/status')).json()).includes('Tracking'));
is('cleared', (await B.post('/api/presence', { data: { status: null } })).ok() && !JSON.stringify(cards(await get(A)).get('producer-test')).includes('Tracking'));

// Listening from the player: refused before the opt-in, kept after, forgotten when switched off.
const L = () => one(`SELECT share_listening s, listen_post p FROM member_presence WHERE user_id = '${u('demos')}'`);
await D.post('/api/presence', { data: { listening: '/p/' + mk.id, ms: 6000 } });
is('nothing kept without the opt-in', !L()?.p);
await D.post('/api/presence', { data: { shareListening: true } }); await D.post('/api/presence', { data: { listening: '/p/' + mk.id, ms: 6000 } });
is('kept after it', L().p === mk.id);
await D.post('/api/presence', { data: { listening: 'https://evil.example/p/x' } });
is('anything but a post clears it', !L().p);
await D.post('/api/presence', { data: { listening: '/p/' + mk.id } }); await D.post('/api/presence', { data: { shareListening: false } });
is('switching off forgets it at once', !L().p && L().s === 0);

// Being here: timed reads do not count, the beat does.
const seen = () => one(`SELECT max(last_seen_at) t FROM sessions WHERE user_id = '${V}'`).t;
const old = T - 20 * 60_000; sql(`UPDATE sessions SET last_seen_at = ${old} WHERE user_id = '${V}';`);
for (const p of ['/api/messages/unread', '/api/presence', '/api/status']) await A.get(p);
is('timed reads do not keep anyone online', seen() === old);
is('invisible means no Session anywhere either', !(await (await A.get('/api/status')).text()).includes('qaon-inv') && !(await (await A.get('/search')).text()).includes('Hosting · Secret-qaon-inv'));
const before = await A.get('/api/presence?beat=status'); is('the beat says a status is not running', before.headers()['x-status-until'] === '0');
is('the beat does', seen() > T);

// Invisible, from the status sheet.
await B.post('/api/status', { data: { note: 'qa-note-line' } });
is('a note shows to members', (await (await A.get('/api/status')).text()).includes('qa-note-line'));
await B.post('/api/presence', { data: { invisible: true } });
a = await get(A);
is('invisible at once', !cards(a).has('producer-test') && gone(a).get('producer-test')?.line === 'Offline' && !(await (await A.get('/api/status')).json()).online.includes('qa-p-producer-test'));
wr('kv', 'key', 'put', 'status:v1', JSON.stringify({ off: [], quiet: [], conn: [], notes: {} }), '--local', '--binding', 'WAITLIST');
await C.post('/api/status', { data: { note: 'x' } });
is('nobody else’s save undoes it', !cards(await get(A)).has('producer-test'));
is('invisible hides the note', !(await (await A.get('/api/status')).text()).includes('qa-note-line'));
await B.post('/api/presence', { data: { invisible: false } });
is('and back', cards(await get(A)).has('producer-test'));

// "Show when I was last active": the member's own choice, theirs alone.
is('visitors cannot set it', (await N.post('/api/presence', { data: { showSeen: false } })).status() === 401);
await B.post('/api/presence', { data: { showSeen: false } });
is('the choice is kept, on their own row only', one(`SELECT hide_seen h FROM member_presence WHERE user_id = '${u('producer')}'`).h === 1 && !one(`SELECT 1 x FROM member_presence WHERE hide_seen = 1 AND user_id <> '${u('producer')}'`));
is('and told back to them', (await get(B)).me.showSeen === false);
sql(`UPDATE sessions SET last_seen_at = ${T - 3 * H} WHERE user_id = '${u('producer')}';`); await new Promise((r) => setTimeout(r, 21_000));
is('hidden: away, no time', gone(await get(A)).get('producer-test')?.line === 'Offline');
sql(`UPDATE member_presence SET hide_seen = 0 WHERE user_id = '${u('producer')}';`);
is('shown again when allowed', gone(await get(A)).get('producer-test')?.line === 'Active 3 hours ago');
is('someone unconnected is told nothing', !(await get(C)).row.includes('producer-test'));

// Leave the fixtures as shoot.mjs expects them.
wr('kv', 'key', 'put', 'status:v1', JSON.stringify({ off: [u('keisha-bell')], quiet: [u('oren-vale')], conn: [], notes: {} }), '--local', '--binding', 'WAITLIST');
console.log(ok + ' passed, ' + bad + ' failed'); process.exit(bad ? 1 : 0);
