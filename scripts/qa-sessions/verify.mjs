// End-to-end HTTP checks for Sessions, Discord-off behaviour, Connections, Messages, Global chat and notifications (LOCAL only).
// Prereqs: migrations applied, scripts/qa-profiles/seed.sh, a built Worker on BASE (default http://localhost:8792, `npx wrangler dev --port 8792`)
// with .dev.vars SITE_ENV=preview, EARLY_ACCESS=1, DEV_CODES=1 and NO Discord keys (it checks that Discord stays out of the way).
// Re-runnable: it resets what it creates at the start (only rows of the four qa fixtures) and unblocks at the end. Exit 1 on any FAIL.
// Logins are cached in /tmp/qa-ss/<handle>.json (login is rate limited; this folder is not shared with other scripts).
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { request } = require('playwright');

const BASE = process.env.BASE || 'http://localhost:8792';
const ROOT = new URL('../..', import.meta.url).pathname;
const CRED = JSON.parse(fs.readFileSync(new URL('../qa-profiles/owner.json', import.meta.url)));
const STATE = '/tmp/qa-ss';
const UID = (h) => 'qa-u-' + h;
const QA = ['bogo-fixture', 'producer-test', 'writer-test', 'demos-test'].map(UID);
const inQa = `(${QA.map((u) => `'${u}'`).join(',')})`;
const FAST_MS = 5000; // a page or API answer slower than this while Discord is unreachable is a defect

let fails = 0, passes = 0;
function check(name, ok, detail = '') {
  if (ok) passes++; else fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : detail ? '  [' + detail + ']' : ''}`);
}
const eq = (name, got, want) => check(name, Array.isArray(want) ? want.includes(got) : got === want, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);

function sql(statements, json = false) {
  const f = path.join(os.tmpdir(), `qa-ss-${process.pid}-${Math.random().toString(36).slice(2)}.sql`);
  fs.writeFileSync(f, statements.join(';\n') + ';\n');
  try {
    const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'opus-db', '--local', '--file', f, ...(json ? ['--json'] : [])], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
    if (!json) return null;
    return JSON.parse(out.slice(out.indexOf('['))).flatMap((r) => r.results ?? []);
  } finally { fs.rmSync(f, { force: true }); }
}
const q1 = (s) => sql([s], true)[0] ?? null;

function reset() {
  sql([
    `DELETE FROM session_holds WHERE user_id IN ${inQa}`,
    `DELETE FROM session_requests WHERE from_user_id IN ${inQa} OR to_user_id IN ${inQa}`,
    `DELETE FROM open_session_invites WHERE session_id IN (SELECT id FROM open_sessions WHERE host_user_id IN ${inQa})`,
    `DELETE FROM open_session_joins WHERE session_id IN (SELECT id FROM open_sessions WHERE host_user_id IN ${inQa})`,
    `DELETE FROM open_sessions WHERE host_user_id IN ${inQa}`,
    `DELETE FROM notifications WHERE user_id IN ${inQa}`,
    // Seeded: producer-test <-> bogo-fixture is accepted. Everything else between the four is made here.
    `DELETE FROM connections WHERE requester_id IN ${inQa} AND addressee_id IN ${inQa} AND NOT ((requester_id = '${UID('producer-test')}' AND addressee_id = '${UID('bogo-fixture')}') OR (requester_id = '${UID('bogo-fixture')}' AND addressee_id = '${UID('producer-test')}'))`,
    `INSERT OR IGNORE INTO connections (id, requester_id, addressee_id, message, status, created_at, responded_at) SELECT 'qa-ss-pb', '${UID('producer-test')}', '${UID('bogo-fixture')}', '', 'accepted', 1, 1 WHERE NOT EXISTS (SELECT 1 FROM connections WHERE (requester_id = '${UID('producer-test')}' AND addressee_id = '${UID('bogo-fixture')}') OR (requester_id = '${UID('bogo-fixture')}' AND addressee_id = '${UID('producer-test')}'))`,
    `DELETE FROM blocks WHERE blocker_id IN ${inQa} AND blocked_id IN ${inQa}`,
    `DELETE FROM chat_reports WHERE reporter_id IN ${inQa}`,
    `DELETE FROM dm_messages WHERE conversation_id IN (SELECT id FROM conversations WHERE a_id IN ${inQa} AND b_id IN ${inQa} AND NOT (a_id = '${UID('bogo-fixture')}' OR b_id = '${UID('bogo-fixture')}'))`,
    `DELETE FROM conversations WHERE a_id IN ${inQa} AND b_id IN ${inQa} AND NOT (a_id = '${UID('bogo-fixture')}' OR b_id = '${UID('bogo-fixture')}')`,
    `DELETE FROM rate_limits WHERE key LIKE 'osession%' OR key LIKE 'connect:%' OR key LIKE 'dm:%' OR key LIKE 'discord-%'`,
  ]);
}

// ---- http ----
const text = async (r) => { try { return await r.text(); } catch { return ''; } };
async function ctxFor(h) {
  fs.mkdirSync(STATE, { recursive: true });
  const file = `${STATE}/${h}.json`;
  if (fs.existsSync(file)) {
    const c = await request.newContext({ baseURL: BASE, storageState: file, extraHTTPHeaders: { origin: BASE }, maxRedirects: 0 });
    const r = await c.get('/api/messages/unread');
    if (r.ok()) return c;
    await c.dispose();
  }
  const c = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE }, maxRedirects: 0 });
  const cred = CRED.logins?.[h] ?? CRED.owner;
  const r = await c.post('/api/auth/login', { data: cred });
  if (!r.ok()) throw new Error(`login ${h}: ${r.status()} ${await text(r)}`);
  await c.storageState({ path: file });
  return c;
}
const timed = async (fn) => { const t = Date.now(); const v = await fn(); return { ...v, ms: Date.now() - t }; };
const get = (c, u) => timed(async () => { const r = await c.get(u, { timeout: 90_000 }); return { s: r.status(), t: await text(r), h: r.headers() }; });
const post = (c, u, data) => timed(async () => { const r = await c.post(u, { data, timeout: 90_000 }); const t = await text(r); let j = null; try { j = JSON.parse(t); } catch { /* */ } return { s: r.status(), j, t, h: r.headers() }; });
const del = (c, u) => timed(async () => { const r = await c.delete(u, { timeout: 90_000 }); return { s: r.status(), t: await text(r) }; });
const act = (c, id, action, userId) => post(c, `/api/sessions/${id}`, { action, userId });
const notes = async (c) => (await get(c, '/api/notifications')).t && JSON.parse((await get(c, '/api/notifications')).t).items;
const unread = async (c) => JSON.parse((await get(c, '/api/messages/unread')).t);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tomorrow = () => { const d = new Date(Date.now() + 2 * 86_400_000); return d.toISOString().slice(0, 10); };

console.log(`BASE ${BASE}. Resetting the qa fixtures' sessions, connections, messages and notifications...`);
reset();
const B = await ctxFor('bogo-fixture'), P = await ctxFor('producer-test'), W = await ctxFor('writer-test'), M = await ctxFor('demos-test');
const S = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE }, maxRedirects: 0 });
const LINK = 'https://meet.example.com/qa-own-link';
const ADDR = '12 Qa Street, Studio B';

// =================== Discord is not configured ===================
console.log('\n--- Discord off ---');
{
  const n = await get(B, '/sessions/new');
  eq('new session page loads', n.s, 200);
  check('new session page is fast without Discord', n.ms < FAST_MS, `${n.ms}ms`);
  // Discord off: the form asks for the host's own link directly ("Use my own link" exists only when Discord is on).
  check('new session page offers a "Link to your call" field', n.t.includes('Link to your call'));
  check('new session page has no "Use my own link" toggle without Discord', !n.t.includes('Use my own link'));
  check('new session page does not demand Discord', !n.t.includes('data-needs-link'));
  const a = await get(B, '/account/discord');
  eq('/account/discord loads', a.s, 200);
  check('/account/discord says it opens soon (no Connect button)', a.t.includes('Opens here soon') && !a.t.includes('href="/api/discord/link"'));
  const l = await get(B, '/api/discord/link?next=/sessions/new');
  check('connect without keys lands on /account/discord with a plain note', l.s === 303 && /\/account\/discord\?note=/.test(l.h.location ?? ''), `${l.s} ${l.h.location}`);
  const lo = await get(S, '/api/discord/login');
  check('Continue with Discord without keys lands on sign-in with a note', lo.s === 303 && /\/sign-in\?note=/.test(lo.h.location ?? ''), `${lo.s} ${lo.h.location}`);
  const back = await get(S, '/api/discord/linked?code=x&state=nope');
  check('Discord return with an unknown state lands on sign-in', back.s === 303 && /\/sign-in/.test(back.h.location ?? ''), `${back.s} ${back.h.location}`);
  const back2 = await get(B, '/api/discord/linked?error=access_denied&state=nope');
  check('signed-in Discord return with denied consent lands on /account/discord', back2.s === 303 && /\/account\/discord\?note=/.test(back2.h.location ?? ''), `${back2.s} ${back2.h.location}`);
  const un = await del(B, '/api/discord/link');
  eq('Disconnect with nothing connected is harmless', un.s, 200);
  const sp = await get(S, '/sign-in');
  check('sign-in has no Continue with Discord button without keys', sp.s !== 200 || !sp.t.includes('/api/discord/login'), `status ${sp.s}`);
}

// =================== Sessions ===================
console.log('\n--- Sessions: remote now, own link ---');
const c1 = await post(B, '/api/sessions', { title: 'QA Live One', where: 'remote', now: true, spots: 3, address: LINK, visibility: 'public', lookingFor: 'Vocalists' });
eq('host starts a remote session now with their own link', c1.s, 200);
check('starting a session is fast without Discord', c1.ms < FAST_MS, `${c1.ms}ms`);
const S1 = c1.j?.id;
{
  const pg = await get(B, `/sessions/${S1}`);
  eq('host opens the session page', pg.s, 200);
  check('session page is fast without Discord', pg.ms < FAST_MS, `${pg.ms}ms`);
  check('host sees the link and "Join the call"', pg.t.includes(LINK) && pg.t.includes('Join the call'));
  const call = await get(B, `/api/sessions/${S1}`);
  check('GET /api/sessions/<id> (who is in the call) answers fast and empty', call.s === 200 && call.ms < FAST_MS && /"members":\[\]/.test(call.t), `${call.s} ${call.ms}ms ${call.t.slice(0, 80)}`);
  const pp = await get(P, `/sessions/${S1}`);
  check('another member sees the session but not the link', pp.s === 200 && !pp.t.includes(LINK) && pp.t.includes('Ask to join'), `status ${pp.s}`);
  const sv = await get(S, `/sessions/${S1}`);
  check('a visitor never sees the link', !sv.t.includes(LINK), `status ${sv.s}`);
  const feed = JSON.parse((await get(P, '/api/live?sessions=1')).t);
  check('the live session is in the Sessions feed, marked live', feed.rows.some((r) => r.href === `/sessions/${S1}` && r.live));
  check('the feed carries no link', !JSON.stringify(feed).includes(LINK));
}
console.log('\n--- Ask, approve, decline, withdraw, leave ---');
{
  eq('member asks to join', (await act(P, S1, 'join')).s, 200);
  eq('asking twice is harmless', (await act(P, S1, 'join')).s, 200);
  const bn = (await notes(B)).filter((n) => n.kind === 'session_request');
  eq('host has one "asked to join" notice', bn.length, 1);
  check('the notice is unread and points at the session', bn[0]?.unread && bn[0]?.href === `/sessions/${S1}`);
  const home = await get(B, '/account/world');
  check('Home "For you" shows the request', home.t.includes('asked to join') && home.t.includes('QA Live One'));
  const hp = await get(B, `/sessions/${S1}`);
  check('host page lists Asking to join', hp.t.includes('Asking to join'));
  eq('a member who is not the host cannot accept', (await act(W, S1, 'accept', UID('producer-test'))).s, 403);
  eq('a member who is not the host cannot end it', (await act(W, S1, 'cancel')).s, 403);
  eq('host accepts', (await act(B, S1, 'accept', UID('producer-test'))).s, 200);
  eq('accepting the same request again says it is gone', (await act(B, S1, 'accept', UID('producer-test'))).s, 404);
  check('host notice is answered (read)', (await notes(B)).filter((n) => n.kind === 'session_request' && n.unread).length === 0);
  check('member is told they are in', (await notes(P)).some((n) => n.kind === 'session_accepted' && n.unread));
  const pin = await get(P, `/sessions/${S1}`);
  check('accepted member now sees the link', pin.t.includes(LINK));
  eq('writer asks', (await act(W, S1, 'join')).s, 200);
  eq('host declines writer', (await act(B, S1, 'decline', UID('writer-test'))).s, 200);
  check('writer is told (quietly) and still has no link', (await notes(W)).some((n) => n.kind === 'session_declined') && !(await get(W, `/sessions/${S1}`)).t.includes(LINK));
  await act(W, S1, 'join');
  eq('asking again after a decline does not re-ask', q1(`SELECT status FROM open_session_joins WHERE session_id = '${S1}' AND user_id = '${UID('writer-test')}'`)?.status, 'declined');
  eq('demos-test asks', (await act(M, S1, 'join')).s, 200);
  eq('demos-test withdraws', (await act(M, S1, 'leave')).s, 200);
  check('the withdrawn request leaves the host’s list', !(await notes(B)).some((n) => n.kind === 'session_request' && n.unread));
  eq('accepted member leaves', (await act(P, S1, 'leave')).s, 200);
  check('after leaving the link is gone', !(await get(P, `/sessions/${S1}`)).t.includes(LINK));
  await act(P, S1, 'join'); await act(B, S1, 'accept', UID('producer-test'));
}
console.log('\n--- Presence while live ---');
{
  const prof = await get(W, '/bogo-fixture');
  check('host profile shows Creating now', prof.t.includes('Creating now') && prof.t.includes('QA Live One'));
  const metro = q1(`SELECT coalesce(pl.metro_id, pl.id) AS m FROM open_sessions s JOIN places pl ON pl.id = s.place_id WHERE s.id = '${S1}'`)?.m;
  const rows = JSON.parse((await get(W, `/api/live?in=${metro}`)).t).rows;
  check('live session is on the map list for its city', rows.some((r) => r.href === `/sessions/${S1}`), `metro ${metro}`);
  const disc = await get(W, '/discover');
  check('Discover lists the live session', disc.t.includes('QA Live One'), `status ${disc.s}`);
}
console.log('\n--- One live remote session per host ---');
const c2 = await post(B, '/api/sessions', { title: 'QA Live Two', where: 'remote', now: true, spots: 2, address: LINK, visibility: 'public' });
eq('host starts a second live session', c2.s, 200);
const S2 = c2.j?.id;
{
  const r1 = q1(`SELECT end_at FROM open_sessions WHERE id = '${S1}'`);
  check('starting it ended the first one', r1?.end_at != null && r1.end_at <= Date.now());
  const feed = JSON.parse((await get(W, '/api/live?sessions=1')).t);
  check('only the new one is in the feed', feed.rows.some((r) => r.href === `/sessions/${S2}`) && !feed.rows.some((r) => r.href === `/sessions/${S1}`));
  const old = await get(P, `/sessions/${S1}`);
  check('the first session page says Ended', old.t.includes('This session has ended'));
  eq('asking to join an ended session is refused', (await act(M, S1, 'join')).s, 409);
}
console.log('\n--- Expiry without Discord (no end time: four hours) ---');
{
  sql([`UPDATE open_sessions SET start_at = ${Date.now() - 5 * 3_600_000}, end_at = NULL WHERE id = '${S2}'`]);
  const feed = JSON.parse((await get(W, '/api/live?sessions=1')).t);
  check('a 5-hour-old live session left the Sessions feed', !feed.rows.some((r) => r.href === `/sessions/${S2}`));
  const mine = JSON.parse((await get(B, '/api/live?mine=1')).t);
  check('and the host’s own list', !mine.rows.some((r) => r.href === `/sessions/${S2}`));
  const metro = q1(`SELECT coalesce(pl.metro_id, pl.id) AS m FROM open_sessions s JOIN places pl ON pl.id = s.place_id WHERE s.id = '${S2}'`)?.m;
  check('and the map list', !JSON.parse((await get(W, `/api/live?in=${metro}`)).t).rows.some((r) => r.href === `/sessions/${S2}`));
  check('and Discover', !(await get(W, '/discover')).t.includes('QA Live Two'));
  check('and the host’s Creating now', !(await get(W, '/bogo-fixture')).t.includes('Creating now'));
  const hap = await get(W, `/api/happening?city=${metro}`);
  check('and Happening', !hap.t.includes(`/sessions/${S2}`), `status ${hap.s}`);
  check('the page says Ended', (await get(B, `/sessions/${S2}`)).t.includes('This session has ended'));
  console.log('      (waiting 21s for the status cache)');
  await sleep(21_000);
  const st = JSON.parse((await get(W, '/api/status')).t);
  check('and the red ring (status creating)', !Object.values(st.creating ?? {}).some((m) => m.s === S2 || m.s === S1));
}
console.log('\n--- Invite only ---');
const c3 = await post(B, '/api/sessions', { title: 'QA Private Room', where: 'remote', now: false, date: tomorrow(), time: '15:00', spots: 3, address: LINK, visibility: 'invite', invite: ['writer-test'] });
eq('host opens an invite-only session for later', c3.s, 200);
const S3 = c3.j?.id;
{
  check('the invited member is notified', (await notes(W)).some((n) => n.kind === 'session_invite' && n.unread));
  eq('the invited member can open it', (await get(W, `/sessions/${S3}`)).s, 200);
  eq('anyone else gets 404', (await get(P, `/sessions/${S3}`)).s, 404);
  check('a visitor gets nothing', (await get(S, `/sessions/${S3}`)).s !== 200);
  eq('asking to join from outside is a 404', (await act(P, S3, 'join')).s, 404);
  eq('"leave" from outside is a 404 too', (await act(P, S3, 'leave')).s, 404);
  check('not in the feed', !JSON.parse((await get(P, '/api/live?sessions=1')).t).rows.some((r) => r.href === `/sessions/${S3}`));
  check('invited member does not see the link before joining', !(await get(W, `/sessions/${S3}`)).t.includes(LINK));
  eq('invited member joins', (await act(W, S3, 'accept-invite')).s, 200);
  check('their invite notice is answered', !(await notes(W)).some((n) => n.kind === 'session_invite' && n.unread));
  check('host is told', (await notes(B)).some((n) => n.kind === 'session_joined'));
  check('the joined member sees the link', (await get(W, `/sessions/${S3}`)).t.includes(LINK));
  eq('host invites demos-test', (await act(B, S3, 'invite', 'demos-test')).s, 200);
  eq('inviting the host is refused', (await act(B, S3, 'invite', 'bogo-fixture')).s, 404);
}
console.log('\n--- In person, later ---');
{
  const studio = q1(`SELECT place_id FROM profiles WHERE owner_user_id = '${UID('bogo-fixture')}' AND kind = 'musician'`)?.place_id;
  const c4 = await post(B, '/api/sessions', { title: 'QA In Person', where: 'place', placeId: studio, studio: 'Qa Room', address: ADDR, date: tomorrow(), time: '18:00', endTime: '20:00', spots: 4, visibility: 'public' });
  eq('host opens an in-person session', c4.s, 200);
  const S4 = c4.j?.id;
  check('host sees the address', (await get(B, `/sessions/${S4}`)).t.includes(ADDR));
  const pp = await get(P, `/sessions/${S4}`);
  check('others see the studio and city, not the address', pp.s === 200 && pp.t.includes('Qa Room') && !pp.t.includes(ADDR));
  check('upcoming, not live, in the feed', JSON.parse((await get(P, '/api/live?sessions=1')).t).rows.some((r) => r.href === `/sessions/${S4}` && !r.live));
  // Cancel before it starts: requests and invites waiting on it are answered.
  await act(P, S4, 'join');
  await act(B, S4, 'invite', 'demos-test');
  eq('host cancels the upcoming session', (await act(B, S4, 'cancel')).s, 200);
  check('canceled page says so', (await get(P, `/sessions/${S4}`)).t.includes('This session was canceled'));
  check('the host’s waiting request notice is cleared', !(await notes(B)).some((n) => n.kind === 'session_request' && n.unread));
  check('the invitee’s invite notice is cleared', !(await notes(M)).some((n) => n.kind === 'session_invite' && n.unread && n.href === `/sessions/${S4}`));
  check('it left the feed', !JSON.parse((await get(P, '/api/live?sessions=1')).t).rows.some((r) => r.href === `/sessions/${S4}`));
}
console.log('\n--- End a live session ---');
{
  const c5 = await post(B, '/api/sessions', { title: 'QA Live Three', where: 'remote', now: true, spots: 2, address: LINK, visibility: 'public' });
  const S5 = c5.j?.id;
  eq('host ends the live session', (await act(B, S5, 'cancel')).s, 200);
  const pg = await get(B, `/sessions/${S5}`);
  check('an ended live session reads "ended", not "canceled"', pg.t.includes('This session has ended'));
  check('it is no longer live anywhere', !JSON.parse((await get(P, '/api/live?sessions=1')).t).rows.some((r) => r.href === `/sessions/${S5}`));
}
console.log('\n--- Validation and caps ---');
{
  eq('a one-letter title is refused', (await post(B, '/api/sessions', { title: 'Q', where: 'remote', now: true, spots: 2, address: LINK })).s, 400);
  eq('zero spots is refused', (await post(B, '/api/sessions', { title: 'QA spots', where: 'remote', now: true, spots: 0, address: LINK })).s, 400);
  eq('a past date is refused', (await post(B, '/api/sessions', { title: 'QA past', where: 'remote', now: false, date: '2020-01-01', time: '10:00', spots: 2, address: LINK })).s, 400);
  eq('more than four months ahead is refused', (await post(B, '/api/sessions', { title: 'QA far', where: 'remote', now: false, date: new Date(Date.now() + 200 * 86_400_000).toISOString().slice(0, 10), time: '10:00', spots: 2, address: LINK })).s, 400);
  eq('a visitor cannot open one', (await post(S, '/api/sessions', { title: 'QA anon', where: 'remote', now: true, spots: 2 })).s, 401);
  const day = Math.floor(Date.now() / 86_400_000) * 86_400_000;
  sql([`INSERT OR REPLACE INTO rate_limits (key, window_start, count) VALUES ('osession:${UID('demos-test')}', ${day}, 20)`]);
  eq('the daily cap stops the 21st session', (await post(M, '/api/sessions', { title: 'QA cap', where: 'remote', now: true, spots: 2, address: LINK })).s, 429);
  sql([`DELETE FROM rate_limits WHERE key = 'osession:${UID('demos-test')}'`]);
  const d = await post(M, '/api/sessions', { title: 'QA Discord Plain', where: 'remote', now: true, spots: 2, address: 'https://discord.gg/opuscollective', visibility: 'public' });
  eq('the Opus Discord choice still opens a session with no keys (plain server invite)', d.s, 200);
  if (d.j?.id) await act(M, d.j.id, 'cancel');
}

// =================== Connections ===================
console.log('\n--- Connections ---');
{
  const r1 = await post(W, '/api/connections', { to: 'demos-test', message: 'Hi from QA' });
  eq('writer asks demos-test to connect', r1.s, 200);
  eq('asking twice is refused', (await post(W, '/api/connections', { to: 'demos-test' })).s, 409);
  check('demos-test sees one waiting request', (await unread(M)).requests === 1);
  check('and a notice', (await notes(M)).some((n) => n.kind === 'connection_request' && n.unread));
  eq('only the addressee can accept', (await post(W, `/api/connections/${r1.j.id}`, { action: 'accept' })).s, 400);
  eq('demos-test declines', (await post(M, `/api/connections/${r1.j.id}`, { action: 'decline' })).s, 200);
  check('the decline is quiet', !(await notes(W)).some((n) => n.kind === 'connection_accepted'));
  check('the request count clears', (await unread(M)).requests === 0);
  eq('asking again within 30 days of a decline is refused', (await post(W, '/api/connections', { to: 'demos-test' })).s, 429);
  const r2 = await post(W, '/api/connections', { to: 'producer-test', message: 'Welcome to Opus, let’s connect.' });
  eq('a Wave (request with the fixed line) to producer-test', r2.s, 200);
  eq('writer withdraws it', (await post(W, `/api/connections/${r2.j.id}`, { action: 'withdraw' })).s, 200);
  check('the withdrawn request leaves producer-test’s notices', !(await notes(P)).some((n) => n.kind === 'connection_request'));
  const r3 = await post(W, '/api/connections', { to: 'producer-test' });
  eq('writer asks again after withdrawing', r3.s, 200);
  eq('producer-test accepts', (await post(P, `/api/connections/${r3.j.id}`, { action: 'accept' })).s, 200);
  check('writer is told', (await notes(W)).some((n) => n.kind === 'connection_accepted' && n.unread));
  const list = JSON.parse((await get(W, '/api/connections')).t);
  check('they are connected', list.connected.some((c) => c.other.handle === 'producer-test'));
  const r4 = await post(M, '/api/connections', { to: 'writer-test' });
  eq('demos-test may ask writer after declining writer', r4.s, 200);
  eq('a stranger cannot act on it', (await post(P, `/api/connections/${r4.j.id}`, { action: 'accept' })).s, 404);
  eq('writer accepts', (await post(W, `/api/connections/${r4.j.id}`, { action: 'accept' })).s, 200);
}
// =================== Messages ===================
console.log('\n--- Messages ---');
let CONV;
{
  eq('no conversation with someone not connected', (await post(P, '/api/messages', { to: 'demos-test' })).s, 403);
  const o = await post(W, '/api/messages', { to: 'producer-test' });
  eq('writer opens a conversation with a connection', o.s, 200);
  CONV = o.j.id;
  const s1 = await post(W, `/api/messages/${CONV}`, { body: 'QA hello one', cid: 'qa-' + Date.now() });
  eq('writer sends a message', s1.s, 200);
  const cid = 'qa-dup-' + Date.now();
  const d1 = await post(W, `/api/messages/${CONV}`, { body: 'QA hello two', cid });
  const d2 = await post(W, `/api/messages/${CONV}`, { body: 'QA hello two', cid });
  check('a double send with the same id is one message', d1.j?.message?.id === d2.j?.message?.id);
  eq('producer-test has one unread conversation', (await unread(P)).dm, 1);
  eq('a third member cannot read it', (await get(M, `/api/messages/${CONV}`)).s, 404);
  eq('a third member cannot write to it', (await post(M, `/api/messages/${CONV}`, { body: 'intrude' })).s, 404);
  const hist = JSON.parse((await get(P, `/api/messages/${CONV}`)).t);
  check('producer-test reads the history', hist.messages.map((m) => m.body).join('|') === 'QA hello one|QA hello two' && hist.canSend);
  eq('opening it clears the unread count', (await unread(P)).dm, 0);
  const again = JSON.parse((await get(W, `/api/messages/${CONV}`)).t);
  check('the history persists for the sender', again.messages.length === 2);
  const mid = hist.messages[0].id;
  eq('producer-test reports a message', (await post(P, '/api/messages/report', { messageId: mid, reason: 'spam' })).s, 200);
  eq('nobody reports their own message', (await post(W, '/api/messages/report', { messageId: mid, reason: 'spam' })).s, 404);
  eq('an empty message is refused', (await post(W, `/api/messages/${CONV}`, { body: '   ' })).s, 400);
  const r = await post(P, `/api/messages/${CONV}`, { body: 'QA reply' });
  eq('producer-test replies', r.s, 200);
  eq('writer sees one unread', (await unread(W)).dm, 1);
  eq('marking read clears it', ((await post(W, `/api/messages/${CONV}`, { action: 'read' })).s === 200 && (await unread(W)).dm), 0);
}
console.log('\n--- Blocking, both directions ---');
{
  const host = await post(P, '/api/sessions', { title: 'QA Producer Live', where: 'remote', now: true, spots: 3, address: LINK, visibility: 'public' });
  const PS = host.j?.id;
  eq('producer-test blocks writer', (await post(P, '/api/connections/block', { handle: 'writer-test', on: true })).s, 200);
  check('the connection is gone', !JSON.parse((await get(W, '/api/connections')).t).connected.some((c) => c.other.handle === 'producer-test'));
  eq('blocked writer cannot message', (await post(W, `/api/messages/${CONV}`, { body: 'after block' })).s, 403);
  eq('blocker cannot message either', (await post(P, `/api/messages/${CONV}`, { body: 'after block' })).s, 403);
  eq('blocked writer cannot open a conversation', (await post(W, '/api/messages', { to: 'producer-test' })).s, 403);
  eq('blocked writer cannot request a connection', (await post(W, '/api/connections', { to: 'producer-test' })).s, 403);
  eq('blocker cannot request one either', (await post(P, '/api/connections', { to: 'writer-test' })).s, 403);
  eq('blocked writer cannot ask to join the blocker’s session', (await act(W, PS, 'join')).s, 403);
  eq('the blocker cannot invite the blocked member', (await act(P, PS, 'invite', 'writer-test')).s, 404);
  check('the blocker’s conversation list hides it', !JSON.parse((await get(P, '/api/messages')).t).conversations.some((c) => c.id === CONV));
  eq('unblock', (await post(P, '/api/connections/block', { handle: 'writer-test', on: false })).s, 200);
  eq('after unblocking (not connected) messaging stays closed', (await post(W, `/api/messages/${CONV}`, { body: 'after unblock' })).s, 403);
  if (PS) await act(P, PS, 'cancel');
  // Remove: writer and demos-test are connected; writer removes.
  const conns = JSON.parse((await get(W, '/api/connections')).t);
  const wm = conns.connected.find((c) => c.other.handle === 'demos-test');
  eq('writer removes demos-test', (await post(W, `/api/connections/${wm?.id}`, { action: 'remove' })).s, 200);
  eq('after removing, no conversation', (await post(W, '/api/messages', { to: 'demos-test' })).s, 403);
}
// =================== Reports ===================
console.log('\n--- Report a session ---');
{
  const r = await post(W, '/api/report', { kind: 'session', id: S3, reason: 'spam', note: 'qa' });
  check('a member can report a session they can see', [200, 201].includes(r.s), `${r.s} ${r.t.slice(0, 80)}`);
}
// =================== Global chat ===================
console.log('\n--- Global chat ---');
{
  const body = "QA global hello " + Math.random().toString(36).replace(/[^a-z]/g, "").slice(0, 8);
  const a = await post(M, '/api/chat/messages', { body, cid: 'qa-g-' + Date.now() });
  check('a member posts in Global', a.s === 200 && a.j?.ok, `${a.s} ${a.t.slice(0, 100)}`);
  const b = await post(M, '/api/chat/messages', { body: body + ' again', cid: 'qa-g2-' + Date.now() });
  check('a second post within 5 seconds hits the cooldown', b.s === 429 && b.j?.code === 'cooldown' && !!b.h['retry-after'], `${b.s} ${b.t.slice(0, 100)}`);
  await sleep(5500);
  const c = await post(M, '/api/chat/messages', { body, cid: 'qa-g3-' + Date.now() });
  check('the same text again is refused as a duplicate', c.s === 403 && c.j?.code === 'duplicate', `${c.s} ${c.t.slice(0, 100)}`);
  eq('a visitor cannot post', (await post(S, '/api/chat/messages', { body: 'anon' })).s, 401);
}
// =================== Notifications clear ===================
console.log('\n--- Notifications clear ---');
{
  const before = (await notes(B)).filter((n) => n.unread);
  eq('Home seen', (await post(B, '/api/notifications', { action: 'seen' })).s, 200);
  const after = (await notes(B)).filter((n) => n.unread);
  check('informational notices clear when Home is seen', after.every((n) => ['session_request', 'session_invite', 'connection_request'].includes(n.kind)), JSON.stringify(after.map((n) => n.kind)));
  check('there was something to clear', before.length > 0);
  // A request for a session that has ended no longer waits.
  const c6 = await post(B, '/api/sessions', { title: 'QA Stale Ask', where: 'remote', now: true, spots: 2, address: LINK, visibility: 'public' });
  await act(M, c6.j.id, 'join');
  sql([`UPDATE open_sessions SET start_at = ${Date.now() - 5 * 3_600_000}, end_at = NULL WHERE id = '${c6.j.id}'`]);
  await post(B, '/api/notifications', { action: 'seen' });
  check('an unanswered request for an ended session clears', !(await notes(B)).some((n) => n.kind === 'session_request' && n.unread));
  eq('mark all read', (await post(W, '/api/notifications', { action: 'read' })).s, 200);
  eq('and the count is zero', (await unread(W)).notifications, 0);
}

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
