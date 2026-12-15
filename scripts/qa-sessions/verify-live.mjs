// SIMULATION, not real Discord: end-to-end checks of Sessions held in a Discord voice room, against the mock in
// scripts/qa-sessions/mock-discord.mjs (an in-memory stand-in with Discord's status codes). LOCAL only.
// Prereqs: `npm run build`; migrations applied to the local D1; scripts/qa-profiles/seed.sh; .dev.vars with
//   SITE_ENV=preview EARLY_ACCESS=1 DEV_CODES=1 SHOW_SAMPLE_DATA=1
//   DISCORD_CLIENT_ID=900000000000000001 DISCORD_CLIENT_SECRET=x DISCORD_BOT_TOKEN=x
//   DISCORD_VOICE_GUILD_ID=800000000000000001 DISCORD_API_MOCK=http://127.0.0.1:8793
// Run (three terminals or background jobs):
//   node scripts/qa-sessions/mock-discord.mjs 8793
//   npx wrangler dev --port 8792
//   node scripts/qa-sessions/verify-live.mjs          (BASE and MOCK env vars override the addresses)
// It seeds KV links (dc:u:/dc:d:) for three fixtures, resets only rows of the four QA fixtures, and removes the dc:room:*
// keys of the sessions it made. Logins are cached in /tmp/qa-sl/. Takes about 3 minutes (waits out the 8 s call memo and
// the 20 s status memo only where needed). Exit 1 on any FAIL.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { request } = require('playwright');

const BASE = process.env.BASE || 'http://localhost:8792';
const MOCK = process.env.MOCK || 'http://127.0.0.1:8793';
const ROOT = new URL('../..', import.meta.url).pathname;
const CRED = JSON.parse(fs.readFileSync(new URL('../qa-profiles/owner.json', import.meta.url)));
const STATE = process.env.QA_STATE || '/tmp/qa-sl';
const UID = (h) => 'qa-u-' + h;
const QA = ['bogo-fixture', 'producer-test', 'writer-test', 'demos-test'].map(UID);
const inQa = `(${QA.map((u) => `'${u}'`).join(',')})`;
const GUILD = '800000000000000001';
const DISCORD_INVITE = (fs.readFileSync(path.join(ROOT, 'src/data/site.ts'), 'utf8').match(/DISCORD_INVITE = '([^']+)'/) || [])[1];
const DC = { 'bogo-fixture': '700000000000000001', 'producer-test': '700000000000000002', 'writer-test': '700000000000000003' };
const ALL_BOT = String((1n << 10n) | (1n << 20n) | (1n << 4n) | (1n << 0n) | (1n << 28n) | (1n << 24n));
const NO_ROLES = String((1n << 10n) | (1n << 20n) | (1n << 4n) | (1n << 0n) | (1n << 24n));
const CONNECT = 1n << 20n;

let fails = 0, passes = 0;
function check(name, ok, detail = '') {
  if (ok) passes++; else fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : detail ? '  [' + detail + ']' : ''}`);
}
const eq = (name, got, want) => check(name, Array.isArray(want) ? want.includes(got) : got === want, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wrangler = (args) => execFileSync('npx', ['wrangler', ...args], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });

function sql(statements, json = false) {
  const f = path.join(os.tmpdir(), `qa-sl-${process.pid}-${Math.random().toString(36).slice(2)}.sql`);
  fs.writeFileSync(f, statements.join(';\n') + ';\n');
  try {
    const out = wrangler(['d1', 'execute', 'opus-db', '--local', '--file', f, ...(json ? ['--json'] : [])]);
    if (!json) return null;
    return JSON.parse(out.slice(out.indexOf('['))).flatMap((r) => r.results ?? []);
  } finally { fs.rmSync(f, { force: true }); }
}
const kvPut = (k, v) => wrangler(['kv', 'key', 'put', '--local', '--binding', 'WAITLIST', k, typeof v === 'string' ? v : JSON.stringify(v)]);
const kvDel = (k) => { try { wrangler(['kv', 'key', 'delete', '--local', '--binding', 'WAITLIST', k]); } catch { /* absent */ } };
const kvList = (prefix) => { try { const o = wrangler(['kv', 'key', 'list', '--local', '--binding', 'WAITLIST', '--prefix', prefix]); return JSON.parse(o.slice(o.indexOf('['))).map((k) => k.name); } catch { return []; } };
const linkDoc = (h, extra = {}) => ({ id: DC[h], name: h.split('-')[0] + '_dc', at: 1, ...extra });
const linkMember = (h, extra) => { kvPut('dc:u:' + UID(h), linkDoc(h, extra)); kvPut('dc:d:' + DC[h], UID(h)); };

// ---- mock control ----
const ctl = async (p, body = {}) => (await fetch(MOCK + '/__ctl/' + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
const mockState = async () => (await fetch(MOCK + '/__ctl/state', { method: 'POST' })).json();
const voice = (h, channel, extra = {}) => ctl('voice', { user: DC[h], channel, ...extra });
const voiceChannels = (st) => st.channels.filter((c) => c.type === 2);

// ---- http ----
const text = async (r) => { try { return await r.text(); } catch { return ''; } };
async function ctxFor(h) {
  fs.mkdirSync(STATE, { recursive: true });
  const file = `${STATE}/${h}.json`;
  if (fs.existsSync(file)) {
    const c = await request.newContext({ baseURL: BASE, storageState: file, extraHTTPHeaders: { origin: BASE }, maxRedirects: 0 });
    if ((await c.get('/api/messages/unread')).ok()) return c;
    await c.dispose();
  }
  const c = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE }, maxRedirects: 0 });
  const r = await c.post('/api/auth/login', { data: CRED.logins?.[h] ?? CRED.owner });
  if (!r.ok()) throw new Error(`login ${h}: ${r.status()} ${await text(r)}`);
  await c.storageState({ path: file });
  return c;
}
const timed = async (fn) => { const t = Date.now(); const v = await fn(); return { ...v, ms: Date.now() - t }; };
const get = (c, u) => timed(async () => { const r = await c.get(u, { timeout: 60_000 }); const t = await text(r); let j = null; try { j = JSON.parse(t); } catch { /* */ } return { s: r.status(), t, j, h: r.headers() }; });
const post = (c, u, data) => timed(async () => { const r = await c.post(u, { data, timeout: 60_000 }); const t = await text(r); let j = null; try { j = JSON.parse(t); } catch { /* */ } return { s: r.status(), j, t, h: r.headers() }; });
const act = (c, id, action, userId) => post(c, `/api/sessions/${id}`, { action, userId });
const active = async (c) => (await get(c, '/api/sessions/active')).j?.session ?? null;
const room = async (c, id) => (await get(c, `/api/sessions/${id}`)).j;
async function until(fn, ms = 14_000, step = 1000) {
  const end = Date.now() + ms; let v;
  while (Date.now() < end) { v = await fn(); if (v) return v; await sleep(step); }
  return fn();
}
const startNow = (c, title, extra = {}) => post(c, '/api/sessions', { title, where: 'remote', now: true, spots: 4, address: DISCORD_INVITE, visibility: 'public', ...extra });

function reset() {
  sql([
    `DELETE FROM open_session_invites WHERE session_id IN (SELECT id FROM open_sessions WHERE host_user_id IN ${inQa})`,
    `DELETE FROM open_session_joins WHERE session_id IN (SELECT id FROM open_sessions WHERE host_user_id IN ${inQa}) OR user_id IN ${inQa}`,
    `DELETE FROM open_sessions WHERE host_user_id IN ${inQa}`,
    `DELETE FROM notifications WHERE user_id IN ${inQa}`,
    `DELETE FROM rate_limits WHERE key LIKE 'osession%' OR key LIKE 'discord-%'`,
  ]);
}
const made = [];

console.log(`BASE ${BASE}  MOCK ${MOCK}  invite ${DISCORD_INVITE}`);
try { const r = await fetch(MOCK + '/__ctl/state', { method: 'POST' }); if (!r.ok) throw new Error(String(r.status)); } catch (e) { console.error('The mock Discord is not running:', e.message); process.exit(2); }
await ctl('reset');
await ctl('bot-perms', { permissions: ALL_BOT });
for (const h of Object.keys(DC)) await ctl('member', { user: DC[h], in: true, name: h.split('-')[0] + '_dc' });
reset();
for (const k of kvList('dc:room:')) kvDel(k);
kvDel('dc:bot');
for (const h of Object.keys(DC)) linkMember(h);
kvPut('dc:all', Object.keys(DC).map((h) => [UID(h), DC[h]]));
kvDel('dc:u:' + UID('demos-test'));
kvPut('status:v1', { off: [], quiet: [], conn: [], notes: {} });
const profiles = Object.fromEntries(sql([`SELECT id, owner_user_id FROM profiles WHERE owner_user_id IN ${inQa} AND kind = 'musician'`], true).map((r) => [r.owner_user_id, r.id]));
const PID = (h) => profiles[UID(h)];

const B = await ctxFor('bogo-fixture'), P = await ctxFor('producer-test'), W = await ctxFor('writer-test'), M = await ctxFor('demos-test');
// Make sure the local KV seeded from the CLI is what the running Worker reads.
{
  const a = await get(B, '/api/sessions/active');
  eq('Worker answers /api/sessions/active for the host', a.s, 200);
}
const markOf = async (c, h) => (await get(c, '/api/status')).j?.creating?.[PID(h)] ?? null;

// ============ 1. host starts a remote session in Discord ============
console.log('\n--- 1. start ---');
const TITLE = 'QA Live Room ' + Date.now().toString(36);
const s1 = await startNow(B, TITLE);
eq('1 start a remote session now answers 200', s1.s, 200);
const SID = s1.j?.id; made.push(SID);
let st = await mockState();
const rooms1 = voiceChannels(st).filter((c) => c.name.toLowerCase().includes('qa'));
check('1 a voice channel for it exists in the mock', rooms1.length === 1, `voice channels: ${voiceChannels(st).map((c) => c.name).join('|')}`);
const CH = rooms1[0]?.id;
const addr = q1(`SELECT address FROM open_sessions WHERE id = '${SID}'`)?.address ?? '';
function q1(s) { return sql([s], true)[0] ?? null; }
check('1 the session address became a discord.gg invite for that room', /^https:\/\/discord\.gg\/\w+$/.test(addr) && addr !== DISCORD_INVITE && st.invites.some((i) => addr.endsWith(i.code) && i.channel_id === CH), addr);
check('1 the channel sits under a Sessions category', !!st.channels.find((c) => c.id === CH)?.parent_id);

// ============ 2. active session and the call ============
console.log('\n--- 2. active / call ---');
let a = await active(B);
check('2 host /api/sessions/active returns the session', a?.id === SID, JSON.stringify(a)?.slice(0, 200));
eq('2 role is host', a?.role, 'host');
check('2 call is not null (Discord room)', a?.call != null, JSON.stringify(a?.call));
eq('2 call.me is false before joining voice', a?.call?.me, false);
await voice('bogo-fixture', CH);
a = await until(async () => { const x = await active(B); return x?.call?.me ? x : null; }, 14_000);
eq('2 after joining voice (8 s memo) call.me is true', a?.call?.me, true);
check('2 call.members has the host', a?.call?.members?.some((m) => m.host && m.handle), JSON.stringify(a?.call?.members?.map((m) => m.handle)));

// ============ 3. member asks, host accepts, call shows both, mute ============
console.log('\n--- 3. second member ---');
eq('3 producer asks to join: 200', (await act(P, SID, 'join')).s, 200);
eq('3 host accepts: 200', (await act(B, SID, 'accept', UID('producer-test'))).s, 200);
const pa = await active(P);
eq('3 producer /api/sessions/active role is in', pa?.role, 'in');
await voice('producer-test', CH);
let rm = await until(async () => { const x = await room(B, SID); return x?.members?.length >= 2 ? x : null; });
check('3 both are in GET /api/sessions/<id> members', rm?.members?.length === 2, JSON.stringify(rm?.members?.map((m) => m.handle)));
await voice('producer-test', CH, { self_mute: true });
rm = await until(async () => { const x = await room(B, SID); return x?.members?.find((m) => m.userId === UID('producer-test'))?.muted ? x : null; });
check('3 producer self-mute shows muted:true', rm?.members?.find((m) => m.userId === UID('producer-test'))?.muted === true, JSON.stringify(rm?.members));
check('3 host is not shown muted', rm?.members?.find((m) => m.userId === UID('bogo-fixture'))?.muted === false);

// ============ 4. leaves voice in Discord ============
console.log('\n--- 4. member leaves voice ---');
await voice('producer-test', null);
rm = await until(async () => { const x = await room(B, SID); return x && !x.members.some((m) => m.userId === UID('producer-test')) ? x : null; });
check('4 producer disappears from the call list within one refresh', !!rm && !rm.members.some((m) => m.userId === UID('producer-test')), JSON.stringify(rm?.members?.map((m) => m.handle)));
eq('4 producer is still role in', (await active(P))?.role, 'in');

// ============ 5. lock ============
console.log('\n--- 5. lock ---');
await ctl('bot-perms', { permissions: NO_ROLES });
const l1 = await act(B, SID, 'lock');
eq('5 lock without Manage Roles: 502', l1.s, 502);
check('5 error names Manage Roles', /Manage Roles/.test(l1.j?.error ?? l1.t), l1.t.slice(0, 200));
st = await mockState();
eq('5 nothing changed in the mock overwrites', st.channels.find((c) => c.id === CH).permission_overwrites.length, 0);
eq('5 locked stays false', (await room(B, SID)).locked, false);
await ctl('bot-perms', { permissions: ALL_BOT });
const l2 = await act(B, SID, 'lock');
eq('5 lock with permissions: 200', l2.s, 200);
st = await mockState();
const ows = st.channels.find((c) => c.id === CH).permission_overwrites;
const ev = ows.find((o) => o.id === GUILD);
check('5 @everyone is denied CONNECT', !!ev && (BigInt(ev.deny) & CONNECT) !== 0n, JSON.stringify(ev));
const allows = (id) => { const o = ows.find((x) => x.id === id); return !!o && (BigInt(o.allow) & CONNECT) !== 0n; };
check('5 host, producer and bot have allow overwrites', allows(DC['bogo-fixture']) && allows(DC['producer-test']) && allows('900000000000000099'), JSON.stringify(ows.map((o) => o.id)));
eq('5 GET /api/sessions/<id> says locked true', (await room(B, SID)).locked, true);
let mk = await until(async () => { const m = await markOf(P, 'bogo-fixture'); return m?.k === 1 ? m : null; }, 26_000, 2000);
eq('5 /api/status mark for the host has k:1', mk?.k, 1);

// ============ 6. locked room ============
console.log('\n--- 6. locked room ---');
const w1 = await act(W, SID, 'join');
eq('6 writer cannot ask to join a locked room: 409', w1.s, 409);
check('6 message mentions locked', /locked/i.test(w1.j?.error ?? w1.t), w1.t.slice(0, 160));
const wv = await voice('writer-test', CH);
check('6 the mock refuses the writer\'s voice join', wv.ok === false && wv.reason === 'locked', JSON.stringify(wv));
const pv = await voice('producer-test', CH);
check('6 the accepted member can rejoin voice', pv.ok === true, JSON.stringify(pv));
await voice('producer-test', CH, { self_mute: false });
eq('6 unlock: 200', (await act(B, SID, 'unlock')).s, 200);
eq('6 writer can now ask to join: 200', (await act(W, SID, 'join')).s, 200);
eq('6 room reads locked false', (await room(B, SID)).locked, false);

// ============ 8. Discord failing ============
console.log('\n--- 8. Discord failures ---');
await sleep(9000); // let the 8 s call memo lapse so Discord is really asked
const before = (await room(B, SID)).members.length;
check('8 call list has people before the failures', before >= 1, String(before));
for (const mode of ['429', '500']) {
  await ctl('fail', { mode });
  const r = await get(B, `/api/sessions/${SID}`);
  eq(`8 Discord answers ${mode}: GET /api/sessions/<id> is 200`, r.s, 200);
  check(`8 ...and fast (<6 s)`, r.ms < 6000, `${r.ms}ms`);
  check(`8 ...and keeps the last known call list`, (r.j?.members?.length ?? 0) === before, `got ${r.j?.members?.length}, had ${before}`);
  await ctl('fail', { mode: null });
  await sleep(9000);
}
const ra = await active(B);
check('8 after recovery the host still has the call list', (ra?.call?.members?.length ?? 0) >= 1);

// ============ 9. mandatory Discord ============
console.log('\n--- 9. mandatory Discord ---');
const n1 = await act(M, SID, 'join');
eq('9 a member with no Discord link asking to join: 403', n1.s, 403);
eq('9 ...with field discord', n1.j?.field, 'discord');
const cp1 = await get(M, `/sessions/connect?next=/sessions/${SID}`);
eq('9 connect page renders for them', cp1.s, 200);
check('9 ...as step 1 "Connect Discord"', /<h1[^>]*>\s*Connect Discord/.test(cp1.t));
// writer: linked but removed from the guild (forget the remembered membership, kept under its own key for ten minutes)
linkMember('writer-test');
try { wrangler(['kv', 'key', 'delete', '--local', '--binding', 'WAITLIST', 'dc:mem:' + UID('writer-test')]); } catch { /* never remembered */ }
await ctl('member', { user: DC['writer-test'], in: false });
sql([`DELETE FROM open_session_joins WHERE session_id = '${SID}' AND user_id = '${UID('writer-test')}'`]);
const n2 = await act(W, SID, 'join');
eq('9 linked member removed from the guild: 403', n2.s, 403);
eq('9 ...with field discord', n2.j?.field, 'discord');
const cp2 = await get(W, `/sessions/connect?next=/sessions/${SID}`);
check('9 connect page shows step 2 "Join Opus Collective"', /<h1[^>]*>\s*Join Opus Collective/.test(cp2.t));
const cp3 = await get(P, `/sessions/connect?next=/sessions/${SID}`);
check('9 a linked member in the guild is redirected straight to next', cp3.s >= 300 && cp3.s < 400 && (cp3.h.location ?? '').includes(`/sessions/${SID}`), `${cp3.s} ${cp3.h.location}`);
await ctl('member', { user: DC['writer-test'], in: true });

// ============ 10. presence privacy (a to d) ============
console.log('\n--- 10. presence ---');
const waitMark = (c, h, pred) => until(async () => { const m = await markOf(c, h); return pred(m) ? { m } : null; }, 26_000, 2000);
let r10 = await waitMark(W, 'bogo-fixture', (m) => m?.s === SID);
check('10a default: another member sees the host mark with the title', r10?.m?.s === SID && r10?.m?.t === TITLE, JSON.stringify(r10?.m));
eq('10b host sets Connections only: 200', (await post(B, '/api/status', { activity: 'connections' })).s, 200);
await sleep(1500);
r10 = await waitMark(P, 'bogo-fixture', (m) => m?.s === SID);
check('10b a connection (producer) still sees it', r10?.m?.s === SID, JSON.stringify(r10?.m));
check('10b a non-connection (writer) does not', (await markOf(W, 'bogo-fixture')) == null, JSON.stringify(await markOf(W, 'bogo-fixture')));
eq('10c host sets Nobody: 200', (await post(B, '/api/status', { activity: 'none' })).s, 200);
await sleep(1500);
check('10c writer sees nothing', (await markOf(W, 'bogo-fixture')) == null);
check('10c producer (connection) sees nothing', (await markOf(P, 'bogo-fixture')) == null);
check('10c the host still has their own active session', (await active(B))?.id === SID);
eq('10d reset to everyone: 200', (await post(B, '/api/status', { activity: 'all' })).s, 200);
r10 = await waitMark(W, 'bogo-fixture', (m) => m?.s === SID);
check('10d writer sees the mark again', r10?.m?.s === SID);
// 10f: a participant who chose Nobody is not named or pictured to someone outside the Session (review finding 2026-12-15)
eq('10f producer sets Nobody: 200', (await post(P, '/api/status', { activity: 'none' })).s, 200);
{
  const out = await get(W, `/api/sessions/${SID}`), pid = UID('producer-test');
  check('10f outsider call list leaves the producer out', out.s === 200 && !(out.j?.members ?? []).some((m) => m.userId === pid), out.t.slice(0, 300));
  check('10f outsider session page does not name the producer', !(await get(W, `/sessions/${SID}`)).t.includes('Pia Producer'));
  const hostView = await get(B, `/sessions/${SID}`);
  check('10f the host still sees the producer', hostView.t.includes('Pia Producer'));
  eq('10f reset: 200', (await post(P, '/api/status', { activity: 'all' })).s, 200);
}

// ============ 11. remove a member ============
console.log('\n--- 11. remove member ---');
eq('11 host locks again: 200', (await act(B, SID, 'lock')).s, 200);
await voice('producer-test', CH);
st = await mockState();
check('11 (setup) producer is in the call and has an overwrite', !!st.voice[DC['producer-test']] && st.channels.find((c) => c.id === CH).permission_overwrites.some((o) => o.id === DC['producer-test']));
eq('11 host removes the member: 200', (await act(B, SID, 'remove', UID('producer-test'))).s, 200);
eq('11 the member\'s active session is null', await active(P), null);
st = await mockState();
check('11 the mock disconnected them from the channel', !st.voice[DC['producer-test']]);
check('11 their overwrite was removed', !st.channels.find((c) => c.id === CH).permission_overwrites.some((o) => o.id === DC['producer-test']));
eq('11 host unlocks: 200', (await act(B, SID, 'unlock')).s, 200);

// ============ 12. posts removed ============
console.log('\n--- 12. posts ---');
eq('12 POST /api/posts with a sessionId answers 410', (await post(B, '/api/posts', { body: 'x', sessionId: SID, pics: 0 })).s, 410);
const pg = await get(B, `/sessions/${SID}`);
eq('12 session page loads for the host', pg.s, 200);
check('12 no "Posts and pictures" on the page', !pg.t.includes('Posts and pictures'));
check('12 no composer form (data-compose)', !pg.t.includes('data-compose'));

// ============ 13. ending ============
console.log('\n--- 13. ending ---');
eq('13 producer asks again: 200', (await act(P, SID, 'join')).s, 200);
eq('13 host accepts: 200', (await act(B, SID, 'accept', UID('producer-test'))).s, 200);
check('13 (setup) producer is in', (await active(P))?.id === SID);
eq('13 host ends it: 200', (await act(B, SID, 'cancel')).s, 200);
st = await mockState();
check('13 the voice channel is deleted in the mock', !st.channels.some((c) => c.id === CH));
eq('13 host active is null', await active(B), null);
eq('13 member active is null', await active(P), null);
eq('13 GET /api/sessions/<id> says ended', (await room(B, SID)).state, 'ended');
r10 = await until(async () => ((await markOf(W, 'bogo-fixture')) == null ? { gone: true } : null), 26_000, 2000);
check('13 the host\'s presence mark is gone (after the memo)', !!r10);

// ============ 7. channel deleted behind Opus's back ============
console.log('\n--- 7. channel deleted in Discord ---');
const s7 = await startNow(B, 'QA Gone Room ' + Date.now().toString(36)); made.push(s7.j?.id);
eq('7 (setup) new session: 200', s7.s, 200);
st = await mockState();
const row7 = q1(`SELECT address FROM open_sessions WHERE id = '${s7.j?.id}'`);
const code7 = (row7?.address ?? '').split('/').pop();
const ch7 = st.invites.find((i) => i.code === code7)?.channel_id;
check('7 (setup) found its channel', !!ch7, row7?.address);
await ctl('delete-channel', { id: ch7 });
const k1 = await act(B, s7.j?.id, 'lock');
eq('7 lock after the channel was deleted: 409', k1.s, 409);
check('7 ...saying it is no longer in Discord', /no longer in Discord/.test(k1.j?.error ?? k1.t), k1.t.slice(0, 160));
const k2 = await act(B, s7.j?.id, 'lock');
eq('7 a second attempt answers 400 (room forgotten), never 500', k2.s, 400);

// ============ 10e. invite-only ============
console.log('\n--- 10e. invite-only presence ---');
const s10 = await startNow(B, 'QA Secret Room ' + Date.now().toString(36), { visibility: 'invite' }); made.push(s10.j?.id);
eq('10e (setup) invite-only session started: 200', s10.s, 200);
const SECRET = s10.j?.id, SECRET_TITLE = q1(`SELECT title FROM open_sessions WHERE id = '${SECRET}'`)?.title ?? '?';
r10 = await until(async () => { const r = await get(W, '/api/status'); const m = r.j?.creating?.[PID('bogo-fixture')]; return m ? { r, m } : null; }, 26_000, 2000);
check('10e an outsider sees a mark with p:1', r10?.m?.p === 1, JSON.stringify(r10?.m));
check('10e ...with empty s and t', r10?.m?.s === '' && r10?.m?.t === '', JSON.stringify(r10?.m));
check('10e the raw response contains neither the session id nor its title', !!r10 && !r10.r.t.includes(SECRET) && !r10.r.t.includes(SECRET_TITLE));
eq('10e GET /api/sessions/<id> for the outsider says gone', (await room(W, SECRET)).state, 'gone');
eq('10e the session page is 404 for the outsider', (await get(W, `/sessions/${SECRET}`)).s, 404);

// ============ 14. non-Discord path ============
console.log('\n--- 14. host\'s own link ---');
const s14 = await startNow(B, 'QA Own Link ' + Date.now().toString(36), { address: 'https://example.com/call' }); made.push(s14.j?.id);
eq('14 a remote session with the host\'s own link: 200', s14.s, 200);
const j14 = await act(M, s14.j?.id, 'join');
eq('14 a member with NO Discord link can ask to join (no 403)', j14.s, 200);
eq('14 host accepts', (await act(B, s14.j?.id, 'accept', UID('demos-test'))).s, 200);
const a14 = await active(B);
check('14 host active is this session', a14?.id === s14.j?.id, a14?.id);
eq('14 locked is null', a14?.locked, null);
eq('14 call is null', a14?.call, null);
eq('14 member active role in', (await active(M))?.role, 'in');

// ---- cleanup ----
for (const id of made.filter(Boolean)) kvDel('dc:room:' + id);
await act(B, s14.j?.id, 'cancel').catch(() => undefined);
reset();
console.log(`\n${passes} PASS, ${fails} FAIL`);
process.exit(fails ? 1 : 0);
