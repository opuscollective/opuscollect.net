// End-to-end HTTP checks for Demo audiences, availability and session requests (LOCAL only).
// Prereqs: scripts/qa-profiles/seed.sh, `node scripts/qa-profiles/login.mjs`, astro dev (or wrangler dev) on BASE (default http://localhost:4321).
// Re-runnable: it resets what it creates at the start and restores demo audiences at the end. Exit code 1 on any FAIL.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { request } = require('playwright');

const BASE = process.env.BASE || 'http://localhost:4321';
const QA_DIR = process.env.QA_DIR || '/tmp/qa';
const ROOT = new URL('../..', import.meta.url).pathname;
const FIX = JSON.parse(fs.readFileSync(new URL('./demos.json', import.meta.url)));
const D = FIX.demos, TOKEN = FIX.linkToken;
const UID = (h) => 'qa-u-' + h;
const T = { scenic: 'Scenic (demo)', latelight: 'Late Light', sideb: 'Side B sketch', ar: 'For A&R', memo: 'Voice memo 14' };
const esc = (s) => s.replace(/&/g, '&amp;');
const hasTitle = (html, t) => html.includes(t) || html.includes(esc(t)) || html.includes(esc(t).replace(/'/g, '&#39;'));

let fails = 0, passes = 0;
const rows = [];
function check(name, ok, detail = '') {
  rows.push({ name, ok, detail });
  if (ok) passes++; else fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : detail ? '  [' + detail + ']' : ''}`);
}
const eq = (name, got, want) => check(name, Array.isArray(want) ? want.includes(got) : got === want, `got ${got}, want ${want}`);

// ---- local D1 helper (never remote) ----
function sql(statements, json = false) {
  const f = path.join(os.tmpdir(), `qa-m2-${process.pid}-${Math.random().toString(36).slice(2)}.sql`);
  fs.writeFileSync(f, statements.join(';\n') + ';\n');
  try {
    const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'opus-db', '--local', '--file', f, ...(json ? ['--json'] : [])], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    if (!json) return null;
    const j = JSON.parse(out.slice(out.indexOf('[')));
    return j.flatMap((r) => r.results ?? []);
  } finally { fs.rmSync(f, { force: true }); }
}
const resetState = () => sql([
  "DELETE FROM session_holds WHERE user_id LIKE 'qa-u-%'",
  "DELETE FROM session_requests WHERE from_user_id LIKE 'qa-u-%' OR to_user_id LIKE 'qa-u-%'",
  "DELETE FROM open_session_joins WHERE session_id IN (SELECT id FROM open_sessions WHERE host_user_id LIKE 'qa-u-%')",
  "DELETE FROM open_sessions WHERE host_user_id LIKE 'qa-u-%'",
  "DELETE FROM notifications WHERE user_id LIKE 'qa-u-%'",
  "DELETE FROM rate_limits WHERE key LIKE 'sreq%'",
  "UPDATE demos SET visibility='public', audience='', link_token=NULL WHERE id IN ('" + D.scenic.demo + "','" + D.latelight.demo + "')",
  "UPDATE demos SET visibility='shared', audience='connections', link_token=NULL WHERE id='" + D.sideb.demo + "'",
  "UPDATE demos SET visibility='shared', audience='link', link_token='" + TOKEN + "' WHERE id='" + D.ar.demo + "'",
  "UPDATE demos SET visibility='private', audience='', link_token=NULL WHERE id='" + D.memo.demo + "'",
]);

// ---- http ----
const mk = async (h) => request.newContext({ baseURL: BASE, storageState: h ? `${QA_DIR}/${h}.json` : undefined, extraHTTPHeaders: { origin: BASE }, maxRedirects: 0 });
const B = await mk('bogo-fixture'), P = await mk('producer-test'), W = await mk('writer-test'), M = await mk('demos-test'), S = await mk(null);
const text = async (r) => { try { return await r.text(); } catch { return ''; } };
const get = async (c, u, headers) => { const r = await c.get(u, { headers }); return { s: r.status(), t: await text(r), h: r.headers() }; };
const post = async (c, u, data) => { const r = await c.post(u, { data }); let j = null; const t = await text(r); try { j = JSON.parse(t); } catch { /* */ } return { s: r.status(), j, t }; };
const patch = async (c, u, data) => { const r = await c.patch(u, { data }); const t = await text(r); let j = null; try { j = JSON.parse(t); } catch { /* */ } return { s: r.status(), j, t }; };
const RANGE = { range: 'bytes=0-99' };
const filePath = (k, q = '') => `/api/demos/${D[k].demo}/files/${D[k].file}${q}`;
const playable = async (c, k, q = '') => { const r = await c.get(filePath(k, q), { headers: RANGE }); const s = r.status(); if (s === 206 || s === 200) { const b = await r.body(); return { s, bytes: b.length, ct: r.headers()['content-type'] }; } await text(r); return { s, bytes: 0 }; };
// A permitted viewer is sent (301) to the Demo's permanent address; follow that one step, same origin only.
const page = async (c, k, q = '') => {
  const r = await get(c, `/demos/${D[k].demo}${q}`);
  if (r.s !== 301) return r.s;
  const loc = r.h.location || '';
  if (!loc.startsWith('/') || loc.startsWith('//') || !loc.includes('/demos/')) return 'bad-redirect:' + loc;
  return (await get(c, loc)).s;
};
const isAudio = (p) => (p.s === 206 || p.s === 200) && p.bytes > 0 && /audio/.test(p.ct ?? '');
const notAudio = (p) => p.bytes === 0 && p.s >= 300;
const profile = async (c, h = 'bogo-fixture') => (await get(c, '/' + h)).t;
const slugRe = (k) => new RegExp('/demos/(?:[a-z0-9-]*-)?' + D[k].demo.slice(0, 8).replace(/[-_]/g, '\\$&') + '["?]');
const leaks = (html, ks) => ks.filter((k) => hasTitle(html, T[k]) || html.includes(D[k].demo) || html.includes(D[k].file) || slugRe(k).test(html));

console.log('Resetting local fixtures state...');
resetState();
await post(W, '/api/availability', { status: 'off' });

// =================== DEMOS ===================
console.log('\n--- Demo audiences ---');
// signed out
for (const k of Object.keys(T)) {
  const p = await playable(S, k), pg = await page(S, k);
  check(`signed out: file ${k} not served`, notAudio(p) && [401, 404].includes(p.s), `status ${p.s}`);
  check(`signed out: page ${k} not served`, [301, 302, 303, 307, 308, 401, 404].includes(pg), `status ${pg}`);
  const pk = await playable(S, k, '?k=' + TOKEN);
  check(`signed out: file ${k} with a link token not served`, notAudio(pk), `status ${pk.s}`);
}
{
  const h = await profile(S);
  check('signed out: profile HTML has no demo titles or ids', leaks(h, ['scenic', 'latelight', 'sideb', 'ar', 'memo']).length === 0, leaks(h, ['scenic', 'latelight', 'sideb', 'ar', 'memo']).join());
}

// writer-test: member, not connected
{
  const p1 = await playable(W, 'scenic'), p2 = await playable(W, 'latelight');
  check('writer: public Scenic plays (206/200, audio bytes)', isAudio(p1), JSON.stringify(p1));
  check('writer: public Late Light plays', isAudio(p2), JSON.stringify(p2));
  eq('writer: Scenic page 200', await page(W, 'scenic'), 200);
  eq('writer: Side B (connections) file 404', (await playable(W, 'sideb')).s, 404);
  eq('writer: Side B (connections) page 404', await page(W, 'sideb'), 404);
  eq('writer: For A&R file without k 404', (await playable(W, 'ar')).s, 404);
  eq('writer: For A&R page without k 404', await page(W, 'ar'), 404);
  check('writer: For A&R file with right k plays', isAudio(await playable(W, 'ar', '?k=' + TOKEN)));
  eq('writer: For A&R page with right k 200', await page(W, 'ar', '?k=' + TOKEN), 200);
  eq('writer: For A&R file wrong k (same length) 404', (await playable(W, 'ar', '?k=' + TOKEN.replace(/.$/, 'f'))).s, 404);
  eq('writer: For A&R file wrong k (other length) 404', (await playable(W, 'ar', '?k=nope')).s, 404);
  eq('writer: For A&R page wrong k 404', await page(W, 'ar', '?k=' + 'z'.repeat(32)), 404);
  eq('writer: Voice memo file 404', (await playable(W, 'memo')).s, 404);
  eq('writer: Voice memo file 404 even with another demo token', (await playable(W, 'memo', '?k=' + TOKEN)).s, 404);
  eq('writer: Voice memo page 404 even with token', await page(W, 'memo', '?k=' + TOKEN), 404);
  const h = await profile(W);
  check('writer: profile HTML lists exactly the two public demos', hasTitle(h, T.scenic) && hasTitle(h, T.latelight) && leaks(h, ['sideb', 'ar', 'memo']).length === 0, 'leaks: ' + leaks(h, ['sideb', 'ar', 'memo']).join());
  eq('writer: download of a public demo refused', (await get(W, filePath('scenic', '?download=1'), RANGE)).s, [403, 404]);
  eq('writer: download via link token refused', (await get(W, filePath('ar', '?download=1&k=' + TOKEN), RANGE)).s, [403, 404]);
  eq('writer: other demo file id under a visible demo is 404', (await get(W, `/api/demos/${D.scenic.demo}/files/${D.memo.file}`, RANGE)).s, 404);
}

// producer-test: connected + collaborator on Late Light
{
  check('producer: public Scenic plays', isAudio(await playable(P, 'scenic')));
  check('producer: public Late Light plays', isAudio(await playable(P, 'latelight')));
  check('producer: connections Side B plays', isAudio(await playable(P, 'sideb')));
  eq('producer: Side B page 200', await page(P, 'sideb'), 200);
  eq('producer: For A&R without k 404', (await playable(P, 'ar')).s, 404);
  eq('producer: For A&R page without k 404', await page(P, 'ar'), 404);
  eq('producer: Voice memo 404', (await playable(P, 'memo')).s, 404);
  eq('producer: Voice memo page 404', await page(P, 'memo'), 404);
  const h = await profile(P);
  check('producer: profile lists public + connections demos only', ['scenic', 'latelight', 'sideb'].every((k) => hasTitle(h, T[k])) && leaks(h, ['ar', 'memo']).length === 0, 'leaks: ' + leaks(h, ['ar', 'memo']).join());
  eq('producer (collab, can_download): Late Light download allowed', (await get(P, filePath('latelight', '?download=1'), RANGE)).s, [200, 206]);
}

// owner
{
  const all = ['scenic', 'latelight', 'sideb', 'ar', 'memo'];
  const h = await profile(B);
  check('owner: all five demos in profile HTML', all.every((k) => hasTitle(h, T[k])), 'missing: ' + all.filter((k) => !hasTitle(h, T[k])).join());
  for (const k of all) check(`owner: file ${k} plays`, isAudio(await playable(B, k)));
  eq('owner: download allowed', (await get(B, filePath('memo', '?download=1'), RANGE)).s, [200, 206]);
  eq('owner: private Voice memo page 200', await page(B, 'memo'), 200);
}

// switching to Only me closes it at once, including for a person with a demo_access row
{
  const r = await patch(B, `/api/demos/${D.latelight.demo}`, { audience: 'private' });
  eq('owner: PATCH Late Light -> Only me', r.s, 200);
  eq('producer (has access row): Late Light page 404 at once', await page(P, 'latelight'), 404);
  eq('producer (has access row): Late Light file 404 at once', (await playable(P, 'latelight')).s, 404);
  eq('writer: Late Light file 404', (await playable(W, 'latelight')).s, 404);
  check('producer: Late Light gone from profile HTML', !hasTitle(await profile(P), T.latelight));
  check('owner: Late Light still plays', isAudio(await playable(B, 'latelight')));
  const back = await patch(B, `/api/demos/${D.latelight.demo}`, { audience: 'public' });
  eq('owner: PATCH Late Light back to Public', back.s, 200);
  check('writer: Late Light plays again', isAudio(await playable(W, 'latelight')));
}

// a new link kills the old one
{
  const r = await patch(B, `/api/demos/${D.ar.demo}`, { newLink: true });
  const nk = r.j?.linkToken;
  check('owner: newLink returns a different token', r.s === 200 && !!nk && nk !== TOKEN, `status ${r.s} ${r.t.slice(0, 120)}`);
  eq('old token: file 404 at once', (await playable(W, 'ar', '?k=' + TOKEN)).s, 404);
  eq('old token: page 404 at once', await page(W, 'ar', '?k=' + TOKEN), 404);
  if (nk) {
    check('new token: file plays', isAudio(await playable(W, 'ar', '?k=' + nk)));
    eq('new token: page 200', await page(W, 'ar', '?k=' + nk), 200);
  }
  sql([`UPDATE demos SET link_token='${TOKEN}' WHERE id='${D.ar.demo}'`]);
}

// Only me <-> link: switching away from link and back makes a new token and leaves nothing behind
{
  await patch(B, `/api/demos/${D.ar.demo}`, { audience: 'private' });
  eq('link demo made private: old token 404', (await playable(W, 'ar', '?k=' + TOKEN)).s, 404);
  const row = sql([`SELECT audience, link_token FROM demos WHERE id='${D.ar.demo}'`], true)[0];
  check('link demo made private: token cleared in the database', !row?.link_token, JSON.stringify(row));
  sql([`UPDATE demos SET visibility='shared', audience='link', link_token='${TOKEN}' WHERE id='${D.ar.demo}'`]);
}

// leak surfaces for a non-connected member
{
  const secrets = [T.sideb, T.ar, T.memo, TOKEN, D.sideb.demo, D.ar.demo, D.memo.demo, D.sideb.file, D.ar.file, D.memo.file];
  const bad = (txt) => secrets.filter((s) => txt.includes(s) || txt.includes(esc(s)));
  const surf = {
    '/api/demos (public list)': (await get(W, '/api/demos')).t,
    '/discover HTML': (await get(W, '/discover')).t,
    '/demos HTML': (await get(W, '/demos')).t,
    '/api/world/qa-p-bogo-fixture/now': (await get(W, '/api/world/qa-p-bogo-fixture/now')).t,
    '/api/world/qa-p-bogo-fixture': (await get(W, '/api/world/qa-p-bogo-fixture')).t,
    '/world HTML': (await get(W, '/world')).t,
  };
  for (const [n, t] of Object.entries(surf)) check(`writer: ${n} has no connections/link/private demo`, bad(t).length === 0, bad(t).join(' | '));
  check('writer: /api/demos lists the public ones', hasTitle(surf['/api/demos (public list)'], T.scenic) || hasTitle(surf['/api/demos (public list)'], 'Glasshouse'));
  const own = (await get(B, '/demos')).t;
  check('owner: /demos HTML shows the private demo (sanity)', hasTitle(own, T.memo));
}

// =================== AVAILABILITY & SESSION REQUESTS ===================
console.log('\n--- Availability and session requests ---');
const av = async (c, h, q = '') => { const r = await get(c, `/api/availability/${h}${q}`); let j = null; try { j = JSON.parse(r.t); } catch { /* */ } return { ...r, j }; };
eq('signed out: GET /api/availability/bogo-fixture 401', (await av(S, 'bogo-fixture')).s, 401);
{
  const r = await av(W, 'writer-test');
  check('own handle -> available:false', r.s === 200 && r.j?.available === false, r.t.slice(0, 120));
  const r2 = await av(M, 'writer-test');
  check('writer-test (off) as another member -> available:false', r2.s === 200 && r2.j?.available === false, r2.t.slice(0, 120));
  const r3 = await av(W, 'producer-test');
  check('producer-test (connections) as writer-test -> connections-only, no slots', r3.j?.available === true && r3.j.availability?.mode === 'connections-only' && !r3.j.availability.slots, r3.t.slice(0, 200));
  const r4 = await av(B, 'producer-test');
  const sl4 = r4.j?.availability?.slots ?? [];
  check('producer-test as connected bogo-fixture -> slots', r4.j?.availability?.mode === 'slots' && sl4.length > 0, r4.t.slice(0, 200));
  // producer: Tue-Thu 13:00-21:00 America/New_York, 60 min
  let okp = sl4.length > 0;
  for (const d of sl4) for (const s of d.starts) {
    const f = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(s));
    const g = (t) => f.find((x) => x.type === t).value; const m = +g('hour') * 60 + +g('minute');
    if (!['Tue', 'Wed', 'Thu'].includes(g('weekday')) || m < 780 || m + 60 > 1260) okp = false;
  }
  check('producer-test slots are Tue-Thu 13:00-21:00 America/New_York', okp);
}

// bogo-fixture slots for writer-test
const slotsOf = async (c, minutes = 60, days = 31) => { const r = await av(c, 'bogo-fixture', `?minutes=${minutes}&days=${days}`); return { r, slots: r.j?.availability?.slots ?? [] }; };
const baseW = await slotsOf(W);
const now = Date.now();
check('bogo-fixture as writer-test: mode slots', baseW.r.j?.availability?.mode === 'slots' && baseW.slots.length > 0, baseW.r.t.slice(0, 200));
{
  const tzf = (s) => { const f = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(s)); const g = (t) => f.find((x) => x.type === t).value; return { wd: g('weekday'), m: +g('hour') * 60 + +g('minute') }; };
  const bad = [];
  let n = 0;
  for (const d of baseW.slots) for (const s of d.starts) {
    n++;
    const { wd, m } = tzf(s);
    const weekday = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].includes(wd);
    if (weekday ? !(m >= 600 && m + 60 <= 1080) : wd === 'Sat' ? !(m >= 720 && m + 60 <= 960) : true) bad.push(`${wd} ${m}`);
    if (s < now + 24 * 3600e3) bad.push('earlier than notice ' + new Date(s).toISOString());
    if (s > now + 30 * 86400e3) bad.push('beyond horizon ' + new Date(s).toISOString());
    if (new Date(s).getUTCSeconds() !== 0 || s % 60000) bad.push('odd second');
    if (d.day !== new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date(s))) bad.push('day label ' + d.day);
  }
  check(`slots (${n}) inside Mon-Fri 10-18 / Sat 12-16 Chicago, 24h notice, 30 day horizon, day labels match`, n > 0 && bad.length === 0, bad.slice(0, 4).join('; '));
  const has = (wd) => baseW.slots.some((d) => d.starts.some((s) => tzf(s).wd === wd));
  check('no Sunday slots offered', !has('Sun'));
  const w120 = await slotsOf(W, 120, 14);
  check('120-minute slots end by closing time', w120.slots.every((d) => d.starts.every((s) => { const { wd, m } = tzf(s); return wd === 'Sat' ? m + 120 <= 960 : m + 120 <= 1080; })));
  const w45 = await av(W, 'bogo-fixture', '?minutes=45');
  check('unpublished duration falls back to a published one', w45.j?.availability?.minutes === 60, String(w45.j?.availability?.minutes));
}

// pick slots on distinct days
const allStarts = baseW.slots.filter((d) => d.starts.length >= 2 && d.starts.includes(d.starts[0] + 1800e3));
const pickDay = (i) => allStarts[i];
const S0 = pickDay(0).starts[0], S1 = pickDay(1).starts[0], S2d = pickDay(2), S2 = S2d.starts[0], S3 = pickDay(3).starts[0], S4 = pickDay(4).starts[0], S5 = pickDay(5).starts[0];
const req = (c, to, o) => post(c, '/api/session-requests', { to, type: 'recording', mode: 'remote', minutes: 60, ...o });

// baseline of what writer-test can see, before anybody else's secrets exist
const surfacesW = async () => ({
  avail: (await get(W, '/api/availability/bogo-fixture?minutes=60&days=31')).t,
  list: (await get(W, '/api/session-requests')).t,
  profile: await profile(W),
  reqPage: (await get(W, '/sessions/requests')).t,
});
const before = await surfacesW();

// R1: writer -> bogo
const R1 = await req(W, 'bogo-fixture', { start: S0, details: 'writer details' });
eq('writer -> bogo-fixture free slot: 201', R1.s, 201);
eq('same slot again: 409', (await req(W, 'bogo-fixture', { start: S0 })).s, 409);
eq('start at 03:00 local (not a published slot): 409/400', (await req(W, 'bogo-fixture', { start: S0 - 7 * 3600e3 })).s, [409, 400]);
eq('start 12 hours after a slot (outside hours) is refused', (await req(W, 'bogo-fixture', { start: S0 + 12 * 3600e3 })).s, [409, 400]);
eq('type not offered (mixing): 400', (await req(W, 'bogo-fixture', { start: S1, type: 'mixing' })).s, 400);
eq('duration not offered (45): 400', (await req(W, 'bogo-fixture', { start: S1, minutes: 45 })).s, 400);
eq('unknown mode: 400', (await req(W, 'bogo-fixture', { start: S1, mode: 'teleport' })).s, 400);
eq('start in the past: 400', (await req(W, 'bogo-fixture', { start: now - 3600e3 })).s, 400);
eq('start NaN / string: 400/409', (await req(W, 'bogo-fixture', { start: 'soon' })).s, [400, 409]);
eq('to a connections-only member while not connected: 403', (await req(W, 'producer-test', { start: S1, type: 'mixing' })).s, 403);
eq('to a member whose availability is off: refused (403)', (await req(M, 'writer-test', { start: S1, type: 'general' })).s, 403);
eq('to yourself: 404', (await req(W, 'writer-test', { start: S1 })).s, 404);
eq('to a handle that does not exist: 404', (await req(W, 'no-such-person-xyz', { start: S1 })).s, 404);
eq('signed out cannot request: 401', (await req(S, 'bogo-fixture', { start: S1 })).s, 401);
eq('attach someone else\'s private demo: 400', (await req(M, 'bogo-fixture', { start: S5, refKind: 'demo', refId: D.memo.demo })).s, 400);

// R2: producer -> bogo with secrets, accepted
const R2 = await req(P, 'bogo-fixture', { start: S1, type: 'production', mode: 'in_person', details: 'SECRET-DETAILS-123', location: 'SECRET-ADDR-456' });
eq('producer -> bogo-fixture (in person, secrets): 201', R2.s, 201);
const acc2 = await post(B, `/api/session-requests/${R2.j?.id}`, { action: 'accept' });
check('bogo accepts producer request: 200 + sessionId', acc2.s === 200 && !!acc2.j?.sessionId, acc2.t.slice(0, 150));
const SID2 = acc2.j?.sessionId;
{
  const after = await surfacesW();
  const secrets = ['SECRET-DETAILS-123', 'SECRET-ADDR-456'];
  for (const [n, t] of Object.entries(after)) {
    check(`writer: ${n} has no secrets from someone else's request`, secrets.every((s) => !t.includes(s)), 'found');
    check(`writer: ${n} does not newly mention the other requester's name`, !(t.includes('Pia Producer') && !before[n].includes('Pia Producer')), 'name appeared');
  }
  const sess = await get(W, '/sessions/' + SID2);
  check('writer: /sessions/<other people\'s session> is 404', sess.s === 404 && !sess.t.includes('SECRET'), `status ${sess.s}`);
  const afterSlots = (await slotsOf(W)).slots.flatMap((d) => d.starts);
  check('writer: the accepted slot disappeared from bogo-fixture availability (no reason shown)', !afterSlots.includes(S1) && afterSlots.includes(S0));
  check('writer: availability JSON has no holds/requests keys', !/request|hold|session_id|SECRET/i.test(after.avail.replace(/"availability"/g, '')), after.avail.slice(0, 160));
  const lv = await get(W, '/api/live?sessions=1');
  check('invite-only accepted session not in the public sessions feed', !lv.t.includes(SID2) && !lv.t.includes('Pia Producer and'), '');
  const inv = (await get(B, '/sessions/' + SID2)).s, inp = (await get(P, '/sessions/' + SID2)).s;
  check('bogo and producer can open their session', inv === 200 && inp === 200, `${inv}/${inp}`);
}

// double booking
const R3 = await req(W, 'bogo-fixture', { start: S2 });
const R4 = await req(M, 'bogo-fixture', { start: S2 + 1800e3 });
eq('R3 writer slot S2: 201', R3.s, 201); eq('R4 demos-test overlapping 30 min later: 201 (both pending)', R4.s, 201);
const a3 = await post(B, `/api/session-requests/${R3.j?.id}`, { action: 'accept' });
eq('bogo accepts R3: 200', a3.s, 200);
const a4 = await post(B, `/api/session-requests/${R4.j?.id}`, { action: 'accept' });
check('accepting the overlapping R4: 409 "just taken"', a4.s === 409 && /just taken|just changed/i.test(a4.t), `${a4.s} ${a4.t.slice(0, 120)}`);
check('R4 message is "That time was just taken."', /just taken/i.test(a4.t), a4.t.slice(0, 120));
{
  const st = sql([`SELECT status, session_id FROM session_requests WHERE id='${R4.j?.id}'`], true)[0];
  check('R4 stays pending without a session', st?.status === 'pending' && !st.session_id, JSON.stringify(st));
  const orphan = sql([`SELECT COUNT(*) AS n FROM open_sessions WHERE host_user_id='${UID('bogo-fixture')}' AND start_at = ${S2 + 1800e3}`], true)[0];
  check('no open_sessions row left behind by the failed accept', orphan?.n === 0, JSON.stringify(orphan));
  const hold = sql([`SELECT COUNT(*) AS n FROM session_holds WHERE request_id='${R4.j?.id}'`], true)[0];
  check('no holds left behind by the failed accept', hold?.n === 0, JSON.stringify(hold));
}
// concurrent accepts of the same request
const R5 = await req(M, 'bogo-fixture', { start: S3 });
eq('R5 demos-test: 201', R5.s, 201);
{
  const rs = await Promise.all([post(B, `/api/session-requests/${R5.j?.id}`, { action: 'accept' }), post(B, `/api/session-requests/${R5.j?.id}`, { action: 'accept' })]);
  const okc = rs.filter((r) => r.s === 200).length;
  check('two concurrent accepts: exactly one succeeds', okc === 1 && rs.every((r) => r.s === 200 || r.s === 409), rs.map((r) => r.s).join('/'));
  const n = sql([`SELECT COUNT(*) AS n FROM open_sessions WHERE id IN (SELECT session_id FROM session_requests WHERE id='${R5.j?.id}')`, `SELECT 1`], true)[0];
  const sessions = sql([`SELECT COUNT(*) AS n FROM open_sessions WHERE host_user_id='${UID('bogo-fixture')}' AND start_at=${S3}`], true)[0];
  check('exactly one session row for the concurrently accepted request', sessions?.n === 1, JSON.stringify(sessions) + JSON.stringify(n));
  const holds = sql([`SELECT user_id, COUNT(*) AS n FROM session_holds WHERE request_id='${R5.j?.id}' GROUP BY user_id`], true);
  check('two people each hold 4 cells of 15 minutes', holds.length === 2 && holds.every((h) => h.n === 4), JSON.stringify(holds));
}
// acting rights
{
  const own = await post(W, `/api/session-requests/${R1.j?.id}`, { action: 'accept' });
  check('requester cannot accept their own pending request (409/403)', [409, 403].includes(own.s), `${own.s} ${own.t.slice(0, 100)}`);
  eq('a stranger (demos-test) acting on someone else\'s request: 404', (await post(M, `/api/session-requests/${R1.j?.id}`, { action: 'accept' })).s, 404);
  eq('a stranger cancelling someone else\'s request: 404', (await post(M, `/api/session-requests/${R1.j?.id}`, { action: 'cancel' })).s, 404);
  eq('a stranger proposing on someone else\'s request: 404', (await post(M, `/api/session-requests/${R1.j?.id}`, { action: 'propose', start: S5 })).s, 404);
  eq('unknown request id: 404', (await post(W, '/api/session-requests/nope', { action: 'accept' })).s, 404);
  eq('unknown action: 400', (await post(W, `/api/session-requests/${R1.j?.id}`, { action: 'explode' })).s, 400);
  eq('requester cannot decline their own request (409/403)', (await post(W, `/api/session-requests/${R1.j?.id}`, { action: 'decline' })).s, [409, 403]);
  eq('signed out acting: 401', (await post(S, `/api/session-requests/${R1.j?.id}`, { action: 'accept' })).s, 401);
}
// propose -> requester accepts
{
  const pr = await post(B, `/api/session-requests/${R1.j?.id}`, { action: 'propose', start: S4, note: 'How about this one?' });
  eq('bogo proposes a new time on writer\'s pending request: 200', pr.s, 200);
  const bAcc = await post(B, `/api/session-requests/${R1.j?.id}`, { action: 'accept' });
  check('bogo cannot accept his own proposal (409/403)', [409, 403].includes(bAcc.s), `${bAcc.s}`);
  const wl = JSON.parse((await get(W, '/api/session-requests')).t);
  const inc = [...(wl.incoming ?? [])].find((x) => x.id === R1.j?.id);
  check('writer sees the proposal under "needs you" with accept offered', !!inc && inc.actions?.includes('accept'), JSON.stringify(inc)?.slice(0, 200));
  const wAcc = await post(W, `/api/session-requests/${R1.j?.id}`, { action: 'accept' });
  check('writer accepts bogo\'s proposal: 200 + sessionId', wAcc.s === 200 && !!wAcc.j?.sessionId, wAcc.t.slice(0, 150));
  var SID1 = wAcc.j?.sessionId;
  const wc = JSON.parse((await get(W, '/api/session-requests')).t), bc = JSON.parse((await get(B, '/api/session-requests')).t);
  check('both lists show it confirmed', (wc.confirmed ?? []).some((x) => x.id === R1.j?.id) && (bc.confirmed ?? []).some((x) => x.id === R1.j?.id));
  const sr = sql([`SELECT start_at FROM session_requests WHERE id='${R1.j?.id}'`], true)[0];
  check('confirmed time is the proposed time, not the original', sr?.start_at === S4, JSON.stringify(sr));
  eq('/sessions/<id> 200 for writer', (await get(W, '/sessions/' + SID1)).s, 200);
  eq('/sessions/<id> 200 for bogo', (await get(B, '/sessions/' + SID1)).s, 200);
  eq('/sessions/<id> 404 for a stranger (demos-test)', (await get(M, '/sessions/' + SID1)).s, 404);
  eq('/sessions/<id> signed out redirects/404', [301, 302, 303, 307, 308, 401, 404].includes((await get(S, '/sessions/' + SID1)).s) ? 1 : 0, 1);
  const lm = (await get(M, '/api/live?sessions=1')).t, lm2 = (await get(M, '/api/live')).t;
  check('invite-only session not in the public sessions list (demos-test)', !lm.includes(SID1) && !lm2.includes(SID1));
  const row = sql([`SELECT visibility, status, remote FROM open_sessions WHERE id='${SID1}'`], true)[0];
  check('session row is invite-only and open', row?.visibility === 'invite' && row?.status === 'open', JSON.stringify(row));
  const prs = (await get(M, '/' + 'writer-test')).t;
  check('writer\'s public profile does not show the invite-only session', !prs.includes(SID1));
}
// cancel a confirmed session as requester
{
  const c = await post(W, `/api/session-requests/${R1.j?.id}`, { action: 'cancel', note: 'Sorry, something came up' });
  check('requester cancels confirmed: 200 canceled', c.s === 200 && c.j?.status === 'canceled', c.t.slice(0, 100));
  const st = sql([`SELECT status, canceled_by FROM session_requests WHERE id='${R1.j?.id}'`, `SELECT status FROM open_sessions WHERE id='${SID1}'`], true);
  check('request canceled and canceled_by set', st[0]?.status === 'canceled' && st[0]?.canceled_by === UID('writer-test'), JSON.stringify(st));
  check('open_sessions row is canceled', st[1]?.status === 'canceled', JSON.stringify(st[1]));
  const h = sql([`SELECT COUNT(*) AS n FROM session_holds WHERE request_id='${R1.j?.id}'`], true)[0];
  check('holds released', h?.n === 0, JSON.stringify(h));
  const sp = await get(B, '/sessions/' + SID1);
  check('canceled session page shows canceled or 404', sp.s === 404 || /cancel/i.test(sp.t), `status ${sp.s}`);
  const freed = (await slotsOf(W)).slots.flatMap((d) => d.starts);
  check('slot is offered again after cancel', freed.includes(S4), '');
  eq('cancel again: 409 (already closed)', (await post(W, `/api/session-requests/${R1.j?.id}`, { action: 'cancel' })).s, 409);
  eq('accept after cancel: 409', (await post(B, `/api/session-requests/${R1.j?.id}`, { action: 'accept' })).s, 409);
}
// notifications
{
  const n = sql(["SELECT user_id, kind, actor_id, ref_id FROM notifications WHERE kind LIKE 'sreq_%'"], true);
  const has = (kind, to, from, ref) => n.some((x) => x.kind === kind && x.user_id === UID(to) && (!from || x.actor_id === UID(from)) && (!ref || x.ref_id === ref));
  check('sreq_new to bogo from writer (R1)', has('sreq_new', 'bogo-fixture', 'writer-test', R1.j?.id));
  check('sreq_new to bogo from producer (R2)', has('sreq_new', 'bogo-fixture', 'producer-test', R2.j?.id));
  check('sreq_accepted to producer from bogo (R2)', has('sreq_accepted', 'producer-test', 'bogo-fixture', R2.j?.id));
  check('sreq_proposed to writer from bogo (R1)', has('sreq_proposed', 'writer-test', 'bogo-fixture', R1.j?.id));
  check('sreq_accepted to bogo from writer (R1 after proposal)', has('sreq_accepted', 'bogo-fixture', 'writer-test', R1.j?.id));
  check('sreq_canceled to bogo from writer (R1)', has('sreq_canceled', 'bogo-fixture', 'writer-test', R1.j?.id));
  check('no notification to a third party (demos-test got none for R1/R2)', !n.some((x) => x.user_id === UID('demos-test') && [R1.j?.id, R2.j?.id].includes(x.ref_id)));
  check('no request notification to writer about producer\'s R2', !n.some((x) => x.user_id === UID('writer-test') && x.ref_id === R2.j?.id));
}
// decline path + cancel pending
{
  const d = await post(B, `/api/session-requests/${R4.j?.id}`, { action: 'decline', note: 'Taken' });
  check('bogo declines R4: 200', d.s === 200 && d.j?.status === 'declined', d.t.slice(0, 100));
  const lst = JSON.parse((await get(M, '/api/session-requests')).t);
  check('demos-test sees R4 under closed', (lst.closed ?? []).some((x) => x.id === R4.j?.id));
  const outsider = JSON.stringify(JSON.parse((await get(M, '/api/session-requests')).t));
  check('demos-test list shows none of writer/producer details', !outsider.includes('SECRET') && !outsider.includes(R1.j?.id) && !outsider.includes(R2.j?.id));
}
// time zone: confirmed request displays in the viewer's zone, request stores owner tz
{
  const r = sql([`SELECT timezone FROM session_requests WHERE id='${R2.j?.id}'`], true)[0];
  check('request stores the recipient\'s time zone (America/Chicago)', r?.timezone === 'America/Chicago', JSON.stringify(r));
}

// availability save + garbage
{
  const good = { status: 'open', types: ['general'], remote: true, inPerson: false, tz: 'America/Chicago', weekly: [{ weekday: 1, start_min: 600, end_min: 900 }], durations: [60], noticeHours: 24, horizonDays: 30 };
  const s = await post(W, '/api/availability', good);
  eq('writer saves availability: 200', s.s, 200);
  const g = JSON.parse((await get(W, '/api/availability')).t).availability;
  check('GET returns what was saved', g?.status === 'open' && g.weekly?.[0]?.start_min === 600 && g.tz === 'America/Chicago' && g.types?.[0] === 'general', JSON.stringify(g)?.slice(0, 200));
  const asB = await av(B, 'writer-test');
  check('now bogo sees writer-test slots (open, Monday only)', asB.j?.availability?.mode === 'slots', asB.t.slice(0, 120));
  const garbage = {
    status: 'open', types: ['general', 'nope', 7, null], remote: true, tz: 'America/Chicago',
    weekly: [{ weekday: 1, start_min: 900, end_min: 600 }, { weekday: 9, start_min: 0, end_min: 60 }, { weekday: 2, start_min: 601, end_min: 700 }, 'x', null, { weekday: 3, start_min: 600, end_min: 720 }],
    dates: [{ day: '2026-13-45', start_min: 0, end_min: 60 }], blocked: Array.from({ length: 500 }, (_, i) => '2027-' + String(1 + (i % 12)).padStart(2, '0') + '-' + String(1 + (i % 28)).padStart(2, '0')),
    durations: [5, 9999, 60, 'x'], noticeHours: 99999, horizonDays: -4,
  };
  const gr = await post(W, '/api/availability', garbage);
  check('garbage payload is clamped, not a 500', gr.s === 200, `${gr.s} ${gr.t.slice(0, 120)}`);
  const a = gr.j?.availability;
  if (a) {
    check('garbage: only valid weekly range kept', a.weekly.length === 1 && a.weekly[0].weekday === 3, JSON.stringify(a.weekly));
    check('garbage: blocked dates capped at 120', a.blocked.length <= 120, String(a.blocked.length));
    check('garbage: unknown types dropped', a.types.length === 1 && a.types[0] === 'general', JSON.stringify(a.types));
    check('garbage: bad dates, durations, notice and horizon clamped', a.dates.length === 0 && a.durations.every((m) => m >= 30 && m <= 480) && a.noticeHours <= 720 && a.horizonDays >= 7 && a.horizonDays <= 180, JSON.stringify([a.dates, a.durations, a.noticeHours, a.horizonDays]));
  }
  const mars = await post(W, '/api/availability', { ...good, tz: 'Mars/Phobos' });
  check('tz "Mars/Phobos": 400 with a message, not a 500', mars.s === 400, `${mars.s} ${mars.t.slice(0, 120)}`);
  const stored = JSON.parse((await get(W, '/api/availability')).t).availability;
  check('failed save did not store the bad zone', stored.tz !== 'Mars/Phobos');
  eq('totally non-object body does not 500', (await post(W, '/api/availability', [1, 2, 3])).s < 500 ? 1 : 0, 1);
  const huge = await W.post('/api/availability', { data: '{"status":"open","types":["general"],"weekly":[' + '{"weekday":1,"start_min":600,"end_min":900},'.repeat(100000) + '{}]}' , headers: { 'content-type': 'application/json' } });
  check('oversized body is refused cleanly (4xx), not a 500', huge.status() >= 400 && huge.status() < 500, String(huge.status()));
  eq('signed out POST /api/availability: 401', (await post(S, '/api/availability', good)).s, 401);
  eq('POST without Origin header is refused (CSRF)', await (async () => { const c = await request.newContext({ baseURL: BASE, storageState: `${QA_DIR}/writer-test.json` }); const r = await c.post('/api/availability', { data: good, headers: { origin: 'https://evil.example' } }); return r.status() >= 400 ? 1 : 0; })(), 1);
  await post(W, '/api/availability', { status: 'off' });
}

// ---- clean up what we changed ----
resetState();
await Promise.all([B, P, W, M, S].map((c) => c.dispose()));
console.log(`\n${passes} PASS, ${fails} FAIL`);
if (fails) { console.log('\nFAILED:'); for (const r of rows.filter((x) => !x.ok)) console.log(' -', r.name, r.detail ? '[' + r.detail + ']' : ''); }
process.exit(fails ? 1 : 0);
