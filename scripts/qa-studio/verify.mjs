// SIMULATION, not real Discord: automatic status ("In the studio") end to end against scripts/qa-sessions/mock-discord.mjs.
// LOCAL only. Prereqs as scripts/qa-sessions/verify-live.mjs (build, migrations, qa-profiles/seed.sh, .dev.vars with the
// DISCORD_* mock lines) plus ADMIN_EMAILS=bogo-fixture@test.local, the mock on 8793, `wrangler dev --port 8792`, and
// qa-profiles/login.mjs run against that address. Takes about a minute. Exit 1 on any FAIL. Leave two minutes between
// runs: the last step has Discord refuse the intent, and the listener remembers a refusal that long in simulation.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const { request } = createRequire(import.meta.url)('playwright');
const base = process.env.BASE || 'http://localhost:8792', MOCK = process.env.MOCK || 'http://127.0.0.1:8793';
if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(base)) throw new Error('local only');
const wr = (...a) => execFileSync('npx', ['wrangler', ...a], { stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' });
const sql = (s) => { fs.mkdirSync('/tmp/qa', { recursive: true }); fs.writeFileSync('/tmp/qa/studio.sql', s); wr('d1', 'execute', 'opus-db', '--local', '--file', '/tmp/qa/studio.sql'); };
const one = (s) => JSON.parse(wr('d1', 'execute', 'opus-db', '--local', '--json', '--command', s))[0].results[0];
const kvPut = (k, v) => wr('kv', 'key', 'put', k, typeof v === 'string' ? v : JSON.stringify(v), '--local', '--binding', 'WAITLIST');
const kvDel = (k) => { try { wr('kv', 'key', 'delete', k, '--local', '--binding', 'WAITLIST'); } catch { /* not there */ } };
const as = (h) => request.newContext({ baseURL: base, storageState: `/tmp/qa/${h}.json`, extraHTTPHeaders: { origin: base } });
// `connection: close`: wrangler calls block this process past the stand-in's keep-alive, and a reused socket would be dead.
const ctl = async (p, body = {}) => (await fetch(MOCK + '/__ctl/' + p, { method: 'POST', headers: { 'content-type': 'application/json', connection: 'close' }, body: JSON.stringify(body) })).json();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ok = 0, bad = 0;
const is = (name, v) => { if (v) ok++; else { bad++; console.log('FAIL', name); } };
const u = (h) => `qa-u-${h}`, V = u('bogo-fixture'), P = u('producer-test'), W = u('writer-test');
const DP = '700000000000000001', DW = '700000000000000002', T = Date.now(), H = 3_600_000;

const [A, B, C, D] = await Promise.all(['bogo-fixture', 'producer-test', 'writer-test', 'demos-test'].map(as));
const N = await request.newContext({ baseURL: base, extraHTTPHeaders: { origin: base } });
const check = async (who, q = 'studio') => (await who.get('/api/presence?' + q)).headers()['x-studio'] ?? '';
const until = async (who, want, ms = 40_000) => { const end = Date.now() + ms; let got = ''; while (Date.now() < end) { got = await check(who); if (got === want) return got; await sleep(1500); } return got; };
const rowOf = async (who) => (await (await who.get('/api/presence')).json());
const row = () => one(`SELECT kind, text, status_until AS u, invisible FROM member_presence WHERE user_id = '${P}'`);
const admin = () => A.get('/account/discord').then((r) => r.text()); // an admin's look asks Discord afresh about the intent

await ctl('reset');
const g0 = (await ctl('gateway')).presenceIdentifies; // the stand-in keeps its counters across runs
sql([
  `DELETE FROM rate_limits; DELETE FROM member_presence; DELETE FROM blocks WHERE blocker_id IN ('${V}','${P}') OR blocked_id IN ('${V}','${P}');`,
  `INSERT INTO connections (id, requester_id, addressee_id, status, created_at) SELECT 'qast-c1', '${V}', '${P}', 'accepted', ${T} WHERE NOT EXISTS (SELECT 1 FROM connections WHERE (requester_id = '${V}' AND addressee_id = '${P}') OR (requester_id = '${P}' AND addressee_id = '${V}'));`,
  `UPDATE connections SET status = 'accepted' WHERE (requester_id = '${V}' AND addressee_id = '${P}') OR (requester_id = '${P}' AND addressee_id = '${V}');`,
  // Here from the start: who is online is remembered for 20 seconds.
  `UPDATE sessions SET last_seen_at = ${T} WHERE user_id = '${P}';`,
].join('\n'));
kvDel('dc:pint'); kvDel('dc:st:' + P); kvDel('dc:st:' + W); kvDel('dc:u:' + u('demos-test'));
kvPut('dc:u:' + P, { id: DP, name: 'producer#1', at: T }); kvPut('dc:d:' + DP, P);
kvPut('dc:u:' + W, { id: DW, name: 'writer#1', at: T }); kvPut('dc:d:' + DW, W);
await ctl('member', { user: DP, in: true }); await ctl('member', { user: DW, in: true });
await ctl('presence', { user: DP, status: 'online', activities: [{ type: 0, name: 'FL Studio 21', details: 'Editing secret-song.flp', state: 'Unreleased' }, { type: 0, name: 'Fortnite' }] });
await ctl('presence', { user: DW, status: 'online', activities: [{ type: 0, name: 'Ableton Live 12 Suite', details: 'writer-private.als' }] });

// 1. Discord has not given the bot the Presence intent: nothing is offered, nothing is asked.
await ctl('intent', { on: false });
let page = await admin();
is('admin sees the intent is off and how to switch it on', /Presence intent/.test(page) && /Privileged Gateway Intents/.test(page));
is('no switch is drawn on the Discord page while the intent is off', !/data-dsc-studio/.test(page));
is('not offered to a member', (await rowOf(B)).me.studio === null);
is('cannot be switched on', (await B.post('/api/presence', { data: { studio: 'on' } })).status() === 503);
is('a check answers off', (await check(B)) === 'off');

// 2. The intent is on. Still off for everyone until they switch it on themselves.
await ctl('intent', { on: true });
page = await admin();
is('admin sees the intent is on', /data-intent="true"/.test(page));
is('offered, and off by default', (await rowOf(B)).me.studio === 'off');
is('a check for someone who never opted in answers off', (await check(B)) === 'off' && (await check(C)) === 'off');
is('Discord is not asked for presence before anyone opts in', (await ctl('gateway')).presenceIdentifies === g0);
is('needs Discord connected', (await D.post('/api/presence', { data: { studio: 'on' } })).status() === 400);
is('an unknown value is refused', (await B.post('/api/presence', { data: { studio: 'everything' } })).status() === 400);
is('visitors get nothing', (await N.get('/api/presence?studio')).status() === 401);
is('“In the studio” cannot be claimed by hand', (await B.post('/api/presence', { data: { status: { kind: 'studio' } } })).status() === 400);

// 3. Opt in: generic by default.
is('switch on', (await B.post('/api/presence', { data: { studio: 'on' } })).ok());
is('the first checks wait for Discord, then say yes', (await until(B, 'yes')) === 'yes');
let r = await row();
is('status is written as studio with no app name', r?.kind === 'studio' && r.text === '');
is('it ends by itself within minutes', r.u > Date.now() && r.u <= Date.now() + 6 * 60_000 + 5_000);
let a = await rowOf(A);
is('a connection sees “In the studio”', a.row.includes('In the studio') && a.row.includes('producer'));
is('the app, the version and the project are not shown', !/FL Studio|secret-song|Unreleased|Fortnite/.test(JSON.stringify(a)));
is('the member sees their own automatic status', (await rowOf(B)).me.status?.k === 'studio');

// 4. Sharing the app's name is a second choice.
is('share the name', (await B.post('/api/presence', { data: { studio: 'app' } })).ok());
is('yes again', (await until(B, 'yes')) === 'yes');
a = await rowOf(A);
is('now the app’s name shows, by Opus’s label', a.row.includes('FL Studio') && a.row.includes('In the studio · FL Studio'));
is('never the version, the project or another app', !/FL Studio 21|secret-song|Unreleased|Fortnite/.test(JSON.stringify(a)));
const g = await ctl('gateway');
is('Discord was asked about the member who opted in only', g.withPresence === 1 && !g.asked.includes(DW));
is('someone who did not opt in shows nothing, though their Discord shows a music app', (await check(C)) === 'off' && !one(`SELECT kind FROM member_presence WHERE user_id = '${W}'`)?.kind);

// 4b. Coming back later never shows what was true before (the listener asks Discord again), and asking in a loop does not flood Discord.
await ctl('presence', { user: DP, status: 'online', activities: [{ type: 0, name: 'FL Studio 21' }] });
is('yes', (await until(B, 'yes')) === 'yes');
const before = (await ctl('gateway')).asked.length;
for (let i = 0; i < 25; i++) await check(B);
is('a loop of checks sends Discord no flood of questions', (await ctl('gateway')).asked.length - before <= 2);

// 4c. Taking the name back: gone at once, and nothing automatic for a minute even if a check still reads the old choice.
await B.post('/api/presence', { data: { studio: 'on' } });
is('taking the name back clears it at once', (await row()).kind === null);
await check(B); is('and an early check does not write', (await row()).kind === null);
await B.post('/api/presence', { data: { studio: 'app' } }); await until(B, 'yes');

// 5. Their own status wins; the automatic one comes back after.
is('set a status by hand', (await B.post('/api/presence', { data: { status: { kind: 'mixing' } } })).ok());
is('the check still says yes', (await check(B)) === 'yes');
is('but their own status stands', (await row()).kind === 'mixing' && (await rowOf(A)).row.includes('Mixing'));
await B.post('/api/presence', { data: { status: null } });
is('cleared by hand, the automatic one returns', (await until(B, 'yes')) === 'yes' && (await row()).kind === 'studio');

// 6. It follows Discord: app closed, idle, another app.
await ctl('presence', { user: DP, status: 'online', activities: [{ type: 0, name: 'Fortnite' }] });
is('app closed: no', (await until(B, 'no')) === 'no');
is('and the status is gone', (await row()).kind === null && !(await rowOf(A)).row.includes('In the studio'));
await ctl('presence', { user: DP, status: 'idle', activities: [{ type: 0, name: 'FL Studio 21' }] });
await sleep(800);
is('app open but nobody at the computer: no', (await check(B)) === 'no');
await ctl('presence', { user: DP, status: 'dnd', activities: [{ type: 0, name: 'Logic Pro' }] });
is('another music app: yes', (await until(B, 'yes')) === 'yes' && (await row()).text === 'Logic Pro');

// 7. Only while Opus is open: a page behind the music app counts as here only on a yes.
sql(`UPDATE sessions SET last_seen_at = ${T - 2 * H} WHERE user_id = '${P}';`);
is('quiet check, yes', (await check(B)) === 'yes');
is('a yes counts as being here', one(`SELECT MAX(last_seen_at) AS s FROM sessions WHERE user_id = '${P}'`).s > T - 60_000);
await ctl('presence', { user: DP, status: 'online', activities: [] });
is('quiet check, no', (await until(B, 'no')) === 'no');
sql(`UPDATE sessions SET last_seen_at = ${T - 2 * H} WHERE user_id = '${P}';`);
is('still no', (await check(B)) === 'no');
is('a no does not', one(`SELECT MAX(last_seen_at) AS s FROM sessions WHERE user_id = '${P}'`).s < T - H);
is('a quiet check for someone not opted in does not either', (await check(C)) === 'off');

// 8. Invisible.
await ctl('presence', { user: DP, status: 'online', activities: [{ type: 0, name: 'Pro Tools' }] });
is('yes', (await until(B, 'yes')) === 'yes');
await B.post('/api/presence', { data: { invisible: true } });
is('invisible: the check says no and removes it', (await check(B)) === 'no' && (await row()).kind === null);
is('and they are not listed', !(await rowOf(A)).row.includes('producer'));
await B.post('/api/presence', { data: { invisible: false } });

// 9. Off, and disconnecting Discord.
is('yes', (await until(B, 'yes')) === 'yes');
is('switch off', (await B.post('/api/presence', { data: { studio: 'off' } })).ok());
is('off removes it at once', (await row()).kind === null && (await check(B)) === 'off');
sql(`INSERT OR REPLACE INTO member_presence (user_id, kind, text, status_at, status_until, updated_at) VALUES ('${P}', 'studio', 'FL Studio', ${T}, ${Date.now() + 300_000}, ${T});`);
is('a check left over from before leaves nothing behind', (await check(B)) === 'off' && (await row()).kind === null);
// A check that still reads the old choice (KV can answer an old value for a minute): put 'app' back behind Opus's back right after switching off.
await B.post('/api/presence', { data: { studio: 'on' } }); await until(B, 'yes');
await B.post('/api/presence', { data: { studio: 'off' } });
kvPut('dc:st:' + P, 'app'); await check(B);
is('a check with the old choice cannot bring it back', (await row()).kind === null);
await B.post('/api/presence', { data: { studio: 'app' } });
is('switching on again works at once', (await until(B, 'yes')) === 'yes' && (await row()).kind === 'studio');
is('disconnect Discord', (await B.delete('/api/discord/link')).ok());
is('disconnecting removes it and the choice', (await row()).kind === null && (await check(B)) === 'off');
kvPut('dc:u:' + P, { id: DP, name: 'producer#1', at: T }); kvPut('dc:d:' + DP, P);
is('connecting again starts off', (await rowOf(B)).me.studio === 'off');

// 10. Discord takes the intent away while Opus believes it has it: voice keeps working, presence stops quietly.
await B.post('/api/presence', { data: { studio: 'on' } });
is('yes', (await until(B, 'yes')) === 'yes');
await ctl('intent', { on: false });
await ctl('gateway', { close: 1000 });
let end = Date.now() + 90_000, gw = null, ans = '';
while (Date.now() < end) { ans = await check(B); gw = await ctl('gateway'); if (gw.clients === 1 && gw.withPresence === 0 && ans === 'no') break; await sleep(3000); }
is('refused: connected again for voice only', gw.clients === 1 && gw.withPresence === 0);
is('refused: the check says no and the status is removed', ans === 'no' && (await row()).kind === null);
is('admin is told', /refused the Presence intent|Off\./.test(await admin()));

await B.post('/api/presence', { data: { studio: 'off' } });
kvDel('dc:u:' + P); kvDel('dc:d:' + DP); kvDel('dc:u:' + W); kvDel('dc:d:' + DW); kvDel('dc:pint'); kvDel('dc:st:' + P);
sql(`DELETE FROM member_presence WHERE user_id IN ('${P}','${W}');`);
console.log(`${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
