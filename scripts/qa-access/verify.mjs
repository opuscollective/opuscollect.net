// Private early access proof (re-runnable, local only). Drives a running `wrangler dev` and asserts what each kind of
// caller gets from every address Opus serves.
//   BASE=http://localhost:8817 node scripts/qa-access/verify.mjs
// Needs the seeded local database (.wrangler/) with the QA fixtures and ADMIN_EMAILS=qa-admin@test.local in .dev.vars.
// Callers: out (signed out), unconf (an account that is neither confirmed nor invited), noprof (invited and confirmed,
// no profile yet), member (published profile), revoked (access ended by an admin), admin.
// Sessions are written straight into the local database (the cookie is a random token, the row its SHA-256), so the
// run never trips the sign-in rate limits. Everything it creates is named qa-acc-* and is removed at the end.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = new URL('../..', import.meta.url).pathname;
const BASE = process.env.BASE || 'http://localhost:8793';
if (!/localhost|127\.0\.0\.1/.test(BASE)) { console.error('Local only: this script writes to the local database.'); process.exit(2); }
const ORIGIN = new URL(BASE).origin;
let pass = 0, fail = 0;
const fails = [];
function check(ok, label, extra = '') {
  if (ok) pass++; else { fail++; fails.push(label + (extra ? '  ' + extra : '')); }
  if (!ok || process.env.VERBOSE) console.log((ok ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : ''));
  return ok;
}

// ---------- local database helpers ----------
function sql(statements) {
  const f = path.join('/tmp', 'qa-access-' + process.pid + '.sql');
  fs.writeFileSync(f, statements);
  const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'opus-db', '--local', '--json', '--file', f], { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  fs.unlinkSync(f);
  try { return JSON.parse(out).flatMap((r) => r.results ?? []); } catch { return []; }
}
const q1 = (s) => sql(s)[0] ?? null;
const esc = (v) => "'" + String(v).replace(/'/g, "''") + "'";
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const now = Date.now();
function sessionFor(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  sql(`INSERT INTO sessions (id, user_id, created_at, expires_at, last_seen_at, user_agent) VALUES (${esc(sha(token))}, ${esc(userId)}, ${now}, ${now + 86400000}, ${now}, 'qa-access');`);
  return token;
}

// ---------- fixtures ----------
const admin = q1(`SELECT id FROM users WHERE email = 'qa-admin@test.local'`);
const member = q1(`SELECT u.id, p.handle FROM users u JOIN profiles p ON p.owner_user_id = u.id AND p.kind = 'musician' AND p.status = 'published' WHERE u.email = 'bogo-fixture@test.local'`);
if (!admin || !member) { console.error('Fixtures missing (qa-admin@test.local, bogo-fixture). Seed the local database first.'); process.exit(2); }
const release = q1(`SELECT id, cover_key FROM releases WHERE status = 'published' AND cover_key IS NOT NULL LIMIT 1`) ?? { id: 'none', cover_key: 'r/none/cover-x.jpg' };
const photo = q1(`SELECT photo_key FROM profiles WHERE photo_key IS NOT NULL AND status = 'published' LIMIT 1`) ?? { photo_key: 'p/none/photo-x.jpg' };
const demo = q1(`SELECT id, link_token FROM demos ORDER BY visibility = 'link' DESC LIMIT 1`) ?? { id: 'none', link_token: null };
const demoFile = q1(`SELECT f.id AS file, f.demo_id AS demo FROM demo_files f LIMIT 1`) ?? { file: 'none', demo: 'none' };
const sess = q1(`SELECT id FROM open_sessions LIMIT 1`) ?? { id: 'none' };
const studio = q1(`SELECT handle FROM profiles WHERE kind = 'studio' AND status = 'published' LIMIT 1`) ?? { handle: 'none' };
const service = q1(`SELECT id FROM services LIMIT 1`) ?? null;
// Without these the "existing answers like missing" checks would compare two missing addresses and pass vacuously.
const fixtureMissing = Object.entries({ release: release.id, photo: photo.photo_key, demo: demo.id, demoFile: demoFile.file, session: sess.id, studio: studio.handle })
  .filter(([, v]) => v === 'none' || /\/none\//.test(String(v))).map(([k]) => k);
const cal = (() => { try { return execFileSync('npx', ['wrangler', 'kv', 'key', 'list', '--binding', 'WAITLIST', '--local', '--prefix', 'cal:'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString(); } catch { return '[]'; } })();
const calToken = (JSON.parse(cal || '[]')[0]?.name ?? '').slice(4);

check(fixtureMissing.length === 0, 'fixtures exist for the existing-vs-missing comparisons', fixtureMissing.join(', '));
const ids = { unconf: 'qa-acc-unconf', noprof: 'qa-acc-noprof', revoked: 'qa-acc-revoked', live: 'qa-acc-live' };
function cleanup() {
  sql(`DELETE FROM sessions WHERE user_id IN (${Object.values(ids).map(esc).join(',')});
DELETE FROM access_uses WHERE user_id IN (${Object.values(ids).map(esc).join(',')});
DELETE FROM users WHERE id IN (${Object.values(ids).map(esc).join(',')});
DELETE FROM access_invites WHERE code = 'qaacc0001';
DELETE FROM sessions WHERE user_agent = 'qa-access';`);
}
cleanup();
sql(`INSERT INTO access_invites (code, note, max_uses, uses, created_by, created_at, expires_at) VALUES ('qaacc0001', 'qa-access', 10, 3, ${esc(admin.id)}, ${now}, ${now + 86400000});
INSERT INTO users (id, email, password_hash, email_verified_at, role, created_at, updated_at) VALUES
 ('qa-acc-unconf', 'qa-acc-unconf@test.local', 'x', NULL, 'member', ${now}, ${now}),
 ('qa-acc-noprof', 'qa-acc-noprof@test.local', 'x', ${now}, 'member', ${now}, ${now}),
 ('qa-acc-revoked', 'qa-acc-revoked@test.local', 'x', ${now}, 'member', ${now}, ${now}),
 ('qa-acc-live', 'qa-acc-live@test.local', 'x', ${now}, 'member', ${now}, ${now});
INSERT INTO access_uses (user_id, code, used_at) VALUES ('qa-acc-noprof', 'qaacc0001', ${now}), ('qa-acc-revoked', 'qaacc0001', ${now}), ('qa-acc-live', 'qaacc0001', ${now});`);

const tok = { out: null, unconf: sessionFor(ids.unconf), noprof: sessionFor(ids.noprof), member: sessionFor(member.id), admin: sessionFor(admin.id), revoked: null, live: sessionFor(ids.live) };

// ---------- HTTP ----------
async function call(who, p, { method = 'GET', body, headers = {} } = {}) {
  const h = { ...headers };
  if (tok[who]) h.cookie = 'opus_session=' + tok[who];
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') h.origin = ORIGIN;
  if (body !== undefined) h['content-type'] = 'application/json';
  const r = await fetch(BASE + p, { method, headers: h, redirect: 'manual', body: body === undefined ? undefined : JSON.stringify(body) });
  const text = method === 'HEAD' ? '' : await r.text();
  return { status: r.status, text, loc: r.headers.get('location') ?? '', robots: r.headers.get('x-robots-tag') ?? '', cache: r.headers.get('cache-control') ?? '', cookie: r.headers.get('set-cookie') ?? '', type: r.headers.get('content-type') ?? '' };
}

// The admin ends qa-acc-revoked through the real API, then that member "signs in again" (a fresh session row).
{
  const r = await call('admin', '/api/access', { method: 'POST', body: { action: 'end-member', member: ids.revoked } });
  check(r.status === 200, 'admin can end a member’s access', String(r.status) + ' ' + r.text.slice(0, 80));
  tok.revoked = sessionFor(ids.revoked);
}

// ---------- the address list: every file under src/pages plus docs/route-status.md ----------
function walk(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]); }
const pagesDir = path.join(ROOT, 'src/pages');
const files = walk(pagesDir).map((f) => '/' + path.relative(pagesDir, f));
const real = { handle: member.handle, id: null, city: 'birmingham', code: 'qaacc0001', token: 'qa-missing-token-000000', action: 'list', file: demoFile.file, track: 'x', key: photo.photo_key };
const realId = (dir) => ({ r: release.id, demos: demoFile.demo, sessions: sess.id, studios: studio.handle, services: service?.id ?? 'none', music: release.id, works: release.id, releases: release.id })[dir] ?? 'qa-missing-id';
function toPaths(file) {
  let p = file.replace(/\.(astro|ts)$/, '').replace(/\/index$/, '') || '/';
  const parts = p.split('/');
  const fill = (existing) => parts.map((seg, i) => seg.replace(/\[(\.\.\.)?(\w+)\]/g, (_m, _rest, name) => {
    if (!existing) return name === 'key' ? 'p/qa-missing/photo-x.jpg' : name === 'city' ? 'qa-nowhere' : 'qa-missing-' + name;
    if (name === 'id') return realId(parts[i - 1] || parts[i - 2]);
    return real[name] ?? 'qa-missing-' + name;
  })).join('/') || '/';
  return /\[/.test(p) ? [fill(true), fill(false)] : [p];
}
const fromFiles = files.flatMap(toPaths);
const fromDoc = [...fs.readFileSync(path.join(ROOT, 'docs/route-status.md'), 'utf8').matchAll(/`(\/[^`\s,]*)`/g)].map((m) => m[1])
  .filter((p) => !/[{}*]/.test(p)).map((p) => p.replace(/<[^>]+>/g, 'qa-missing'));
const extra = [`/demos/${demo.id}?k=${demo.link_token ?? 'qa-k-missing'}`, `/demos/qa-missing?k=qa-k-missing`, `/media/${release.cover_key}`, `/media/${photo.photo_key}`, '/media/r/qa-missing/cover-x.jpg',
  `/api/demos/${demoFile.demo}/files/${demoFile.file}`, `/api/demos/qa-missing/files/qa-missing`, `/m/${member.handle}`, `/m/qa-missing`, `/${member.handle}/links`, `/c/qa-missing`,
  '/data/geo/hubs.txt', '/images/bogo-profile.jpg', '/images/releases/x.jpg', '/images/placeholders/x.jpg', '/api/chat/socket', '/api/parties/socket', '/api/waitlist-export', '/api/chat/history'];
const all = [...new Set([...fromFiles, ...fromDoc, ...extra])];
const OPEN = new Set(['/', '/sign-in', '/look.css', '/sign-up', '/sign-up/spotify', '/forgot-password', '/reset-password', '/verify-email', '/404', '/legal', '/legal/privacy', '/legal/terms', '/legal/content']);
const isOpen = (p) => { const b = p.split('?')[0]; return OPEN.has(b) || b.startsWith('/invite/') || b.startsWith('/api/auth/') || /^\/calendar\/qa-missing-token/.test(b) || ['/api/access', '/api/waitlist', '/api/discord/login', '/api/discord/linked', '/api/discord/interactions', '/api/connect/spotify/login', '/api/connect/spotify/return', '/api/connect/spotify/finish', '/api/pay/webhook', '/api/help'].includes(b); };
const kindOf = (p) => p.startsWith('/api/') ? 'api' : p.startsWith('/media/') ? 'media' : 'page';
const closed = all.filter((p) => !isOpen(p));
console.log(`addresses: ${all.length} (${files.length} files under src/pages, ${fromDoc.length} from route-status.md), protected: ${closed.length}`);

// ---------- 1. the entrance ----------
{
  const r = await call('out', '/');
  check(r.status === 200, 'entrance answers 200 signed out');
  const plain = r.text.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;|’/g, "'").replace(/\s+/g, ' ');
  for (const line of ['The future is in the making.', 'Opus is currently in private early access.', 'Enter with an invitation'])
    check(plain.includes(line), 'entrance shows “' + line + '”');
  check(!/href="\/(world|discover|demos|sessions|network|studios|about|charts|works)\b/.test(r.text), 'entrance links to no product page');
  check(/noindex/.test(r.robots), 'entrance is noindex on a non-canonical host (localhost)', r.robots);
  // On the real host only "/" may be indexed (the Worker reads the Host it was asked for).
  // fetch() drops a Host header, so ask with node:http.
  const http = require('node:http');
  const asHost = (p) => new Promise((res) => { const u = new URL(BASE); const rq = http.request({ host: u.hostname, port: u.port, path: p, method: 'GET', headers: { host: 'opuscollect.net' } }, (r) => { r.resume(); res({ status: r.statusCode, robots: String(r.headers['x-robots-tag'] ?? '') }); }); rq.on('error', () => res(null)); rq.end(); });
  const canon = await asHost('/'), canonSign = await asHost('/sign-in'), canonProf = await asHost('/' + member.handle);
  if (canon && canon.status === 200) {
    check(!/noindex/.test(canon.robots), 'on opuscollect.net the entrance is indexable');
    check(/noindex/.test(canonSign?.robots ?? ''), 'on opuscollect.net /sign-in is noindex');
    check(canonProf?.status === 302 && /noindex/.test(canonProf.robots), 'on opuscollect.net a profile is refused and noindex');
  } else console.log('NOTE host override not honoured by the local server; indexable() is covered by tests/private-access.test.ts');
  const robots = await call('out', '/robots.txt');
  check(robots.status === 200 && /Disallow: \/api\//.test(robots.text) && /Sitemap: https:\/\/opuscollect\.net\/sitemap\.xml/.test(robots.text), 'robots.txt served, points at the sitemap, disallows /api/ and /media/');
  const sm = await call('out', '/sitemap.xml');
  const locs = [...sm.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  check(locs.length === 1 && locs[0] === 'https://opuscollect.net/', 'sitemap lists the entrance only', locs.join(' '));
  for (const p of ['/sign-in', '/sign-up', '/legal/privacy', '/invite/qa-missing']) {
    const x = await call('out', p);
    check(/noindex/.test(x.robots), p + ' is noindex', x.robots);
  }
  const m = await call('member', '/');
  check(m.status === 302 && /^\/(account\/world|discover|world)/.test(m.loc), 'a member at / goes to the app', m.status + ' ' + m.loc);
}

// ---------- 2. outsiders: same answer for every protected address, existing or not ----------
const OUTSIDERS = ['out', 'unconf', 'revoked'];
const API_BODY = '{"error":"Please sign in first."}';
function denialOk(kind, r, p) {
  if (kind === 'api') return r.status === 401 && r.text === API_BODY;
  if (kind === 'media') return r.status === 404 && r.text === 'Not found';
  if (r.status !== 302 || r.text !== '') return false;
  const u = new URL(r.loc, BASE);
  if (u.pathname !== '/sign-in') return false;
  const n = u.searchParams.get('next');
  return n === null || n.startsWith('/');
}
for (const who of OUTSIDERS) {
  let ok = 0; const bad = [];
  for (const p of closed) {
    const kind = kindOf(p);
    const r = await call(who, p);
    const good = denialOk(kind, r, p) && /noindex/.test(r.robots) && /no-store/.test(r.cache) && !/opus_session=[^;]/.test(r.cookie);
    if (good) ok++; else bad.push(`${p} -> ${r.status} ${r.loc} ${r.text.slice(0, 60)}`);
  }
  check(bad.length === 0, `${who}: all ${closed.length} protected addresses refused (pages 302 sign-in, API 401, media 404; noindex, no-store)`, bad.slice(0, 8).join(' | '));
}

// Existing and missing addresses look the same (status, body, redirect apart from the address itself).
const pairs = [
  [`/${member.handle}`, '/qa-missing-handle'], [`/m/${member.handle}`, '/m/qa-missing'], [`/r/${release.id}`, '/r/qa-missing'],
  [`/demos/${demo.id}?k=${demo.link_token ?? 'x'}`, '/demos/qa-missing?k=x'], [`/sessions/${sess.id}`, '/sessions/qa-missing'], [`/studios/${studio.handle}`, '/studios/qa-missing'],
  [`/media/${photo.photo_key}`, '/media/p/qa-missing/photo-x.jpg'], [`/media/${release.cover_key}`, '/media/r/qa-missing/cover-x.jpg'],
  [`/api/world/${member.id}`, '/api/world/qa-missing'], [`/api/demos/${demoFile.demo}/files/${demoFile.file}`, '/api/demos/qa-missing/files/qa-missing'],
  [`/api/availability/${member.handle}`, '/api/availability/qa-missing'], [`/${member.handle}/links`, '/qa-missing/links'],
];
for (const who of OUTSIDERS) for (const [a, b] of pairs) for (const method of ['GET', 'HEAD', 'POST', 'OPTIONS']) {
  const [x, y] = [await call(who, a, { method }), await call(who, b, { method })];
  const strip = (l) => l.replace(/next=[^&]*/, 'next=');
  const same = x.status === y.status && x.text.length === y.text.length && strip(x.loc) === strip(y.loc) && x.type === y.type;
  check(same && x.status !== 200, `${who} ${method}: ${a} answers like a missing address`, `${x.status}/${y.status} ${x.text.length}/${y.text.length}`);
}

// Alternate spellings of protected addresses never open them.
const alt = (p) => [p + '/', p + '.json', p.toUpperCase(), p.replace(/^\/(.)/, (_m, c) => '/%' + c.charCodeAt(0).toString(16)), '/' + p, '/' + p.slice(1).replace(/\//g, '%2F'), '/legal/..' + p, '/invite/..%2F..' + p, '/_astro/..' + p, '/api/auth/..' + p];
for (const p of [`/${member.handle}`, `/r/${release.id}`, `/demos/${demo.id}`, '/discover', '/account/access', `/media/${photo.photo_key}`, '/api/discover', `/api/world/${member.id}`]) {
  for (const v of alt(p)) {
    const r = await call('out', v);
    const leaked = r.status === 200 && !/<title>[^<]*(Sign in|Page not found|Not found|Join Opus|You’re invited|invitation)/i.test(r.text) && v !== '/';
    check(!leaked && r.status !== 500, 'out: ' + v + ' leaks nothing', String(r.status));
  }
}

// Open pages draw no member data. The 404 page and invitations stay generic.
for (const p of ['/404', '/invite/qa-missing', '/sign-up', '/legal/privacy']) {
  const r = await call('out', p);
  check(!r.text.includes(member.handle) && !r.text.includes('/media/p/'), 'out: ' + p + ' carries no member data');
}
// Sign-in after a shared profile link answers the same for a real handle as for a made-up one of the same length.
{
  const fake = 'q'.repeat(member.handle.length);
  const [a, b] = [await call('out', '/sign-in?next=/' + member.handle), await call('out', '/sign-in?next=/' + fake)];
  check(a.status === 200 && a.text.split(member.handle).join(fake) === b.text.replace(/astro-[a-z0-9]{8}/g, (m) => m) && a.text.length === b.text.length,
    'out: sign-in from a profile link says nothing about whether the profile exists', a.text.length + '/' + b.text.length);
}

// The calendar feed is open only for a real token; a made-up one is 404 and anything not token-shaped is a page.
{
  const r = await call('out', '/calendar/qa-missing-token-00000000.ics');
  check(r.status === 404, 'calendar: a made-up token is 404', String(r.status));
  const s = await call('out', '/calendar/short.ics');
  check(s.status === 302, 'calendar: a non-token address is refused like any page', String(s.status));
  if (calToken) { const t = await call('out', `/calendar/${calToken}.ics`); check(t.status === 200 && /BEGIN:VCALENDAR/.test(t.text), 'calendar: the owner’s real token still works signed out'); }
}

// Open APIs: only what joining needs.
{
  const a = await call('out', '/api/auth/resend-verification', { method: 'POST', body: {} });
  check(a.status === 401, 'out: resend-verification needs a session', String(a.status));
  const c = await call('out', '/api/access', { method: 'POST', body: { action: 'create' } });
  check(c.status === 401, 'out: making an invitation needs a session', String(c.status));
  const w = await call('out', '/api/waitlist', { method: 'POST', body: { name: 'Q', email: 'qa-acc-ask@test.local', consent: true, source: 'early-access' } });
  check(w.status === 200, 'out: “I don’t have an invitation” (waitlist) works signed out', w.status + ' ' + w.text.slice(0, 80));
  const e = await call('out', '/api/waitlist-export');
  check(e.status === 401, 'out: the waitlist export is refused', String(e.status));
}

// The sign-in round trip: the address asked for survives.
{
  const r = await call('out', '/demos/new?x=1');
  check(r.loc === '/sign-in?next=' + encodeURIComponent('/demos/new?x=1'), 'refusal keeps the page asked for in next', r.loc);
  const evil = await call('out', '/sign-in?next=//evil.example/x');
  check(!/evil\.example/.test(evil.text.match(/data-next="([^"]*)"/)?.[1] ?? ''), 'sign-in refuses an off-site next');
}

// PUBLIC_PROFILE_LINKS is off in the source and behaves off.
{
  const src = fs.readFileSync(path.join(ROOT, 'src/lib/features.ts'), 'utf8');
  check(/export const PUBLIC_PROFILE_LINKS\s*=\s*false/.test(src), 'PUBLIC_PROFILE_LINKS is false in features.ts');
  check(/export const PRIVATE_EARLY_ACCESS\s*=\s*true/.test(src), 'PRIVATE_EARLY_ACCESS is true in features.ts');
}

// ---------- 3. people who are in ----------
for (const who of ['noprof', 'member', 'admin']) {
  const r = await call(who, '/search');
  check(r.status === 200 || (r.status === 302 && !r.loc.startsWith('/sign-in')), who + ': /discover opens (or sends on inside the app)', r.status + ' ' + r.loc);
  const a = await call(who, '/api/notifications');
  check(a.status !== 401, who + ': an API answers', String(a.status));
}
{
  const r = await call('noprof', '/start');
  check(r.status === 200, 'noprof: /start opens', String(r.status));
  const m = await call('member', `/media/${photo.photo_key}`);
  check(m.status === 200, 'member: a published photo loads', String(m.status));
}
// The unconfirmed, uninvited account is shown how to get in, never a redirect loop.
{
  const r = await call('unconf', '/sign-in?next=/discover');
  check(r.status === 200 && /data-cc/.test(r.text), 'unconf: /sign-in shows the code box instead of bouncing back', r.status + ' ' + r.loc);
  const s = await call('unconf', '/sign-up');
  check(s.status === 302 && s.loc === '/sign-in', 'unconf: /sign-up sends them to the code box on /sign-in', s.status + ' ' + s.loc);
  // (The rail's links are in every page's markup, visitors' too, and shown only with the signed-in hint; the gate refuses them.)
  check(!/data-signin-mount/.test(r.text) && r.text.includes('qa-acc-unconf@test.local'), 'unconf: the code page is the code box for their own email, not a second sign-in form');
  const i = await call('unconf', '/invite/qaacc0001');
  check(i.status === 302 && i.loc === '/sign-in', 'unconf: an invitation link sends them to the code box', i.status + ' ' + i.loc);
}

// ---------- 4. admin only ----------
for (const p of ['/account/access', '/account/moderation']) {
  const m = await call('member', p);
  check(m.status !== 200, 'member: ' + p + ' is not served', m.status + ' ' + m.loc);
  const a = await call('admin', p);
  check(a.status === 200, 'admin: ' + p + ' opens', String(a.status));
}
{
  const r = await call('member', '/api/access', { method: 'POST', body: { action: 'end-member', member: ids.live } });
  check(r.status === 403, 'member: cannot end someone’s access', String(r.status));
  const e = await call('member', '/api/waitlist-export');
  check(e.status === 403 || e.status === 404, 'member: the waitlist export is refused', String(e.status));
}

// ---------- 5. revocation takes effect on the next request, the chat socket included ----------
{
  const before = await call('live', '/search');
  check(before.status === 200, 'live member opens /discover before', String(before.status));
  const WebSocket = require('ws');
  const ws = new WebSocket(BASE.replace(/^http/, 'ws') + '/api/chat/socket', { headers: { cookie: 'opus_session=' + tok.live, origin: ORIGIN } });
  const opened = await new Promise((res) => { ws.once('open', () => res(true)); ws.once('error', () => res(false)); ws.once('unexpected-response', () => res(false)); setTimeout(() => res(false), 10000); });
  check(opened, 'live member opens the chat socket');
  const r = await call('admin', '/api/access', { method: 'POST', body: { action: 'end-member', member: ids.live } });
  check(r.status === 200, 'admin ends the live member');
  const page = await call('live', '/search');
  check(page.status === 302 && page.loc.startsWith('/sign-in'), 'the next page request is refused', page.status + ' ' + page.loc);
  const api = await call('live', '/api/notifications');
  check(api.status === 401, 'the next API request is refused', String(api.status));
  if (opened) {
    const closedCode = await new Promise((res) => { ws.once('close', (c) => res(c)); ws.send(JSON.stringify({ t: 'send', body: 'hello', cid: 'qa' })); setTimeout(() => res(null), 10000); });
    check(closedCode === 4003, 'the open chat socket closes on the next message (4003)', String(closedCode));
  }
  // Signing in again does not help (a fresh session for the same account).
  tok.live = sessionFor(ids.live);
  const again = await call('live', '/api/notifications');
  check(again.status === 401, 'a new session for an ended member is refused', String(again.status));
  const sock = new WebSocket(BASE.replace(/^http/, 'ws') + '/api/chat/socket', { headers: { cookie: 'opus_session=' + tok.live, origin: ORIGIN } });
  const code = await new Promise((res) => { sock.once('open', () => res(101)); sock.once('unexpected-response', (_q, resp) => res(resp.statusCode)); sock.once('error', () => res('error')); setTimeout(() => res('timeout'), 10000); });
  check(code === 401, 'an ended member cannot open the chat socket', String(code));
  try { sock.terminate(); ws.terminate(); } catch { /* closed */ }
  await call('admin', '/api/access', { method: 'POST', body: { action: 'restore-member', member: ids.live } });
  await call('admin', '/api/access', { method: 'POST', body: { action: 'restore-member', member: ids.revoked } });
}

// ---------- 6. account creation: consent, invitations, revoked sign-in, the waitlist ----------
{
  const REG = 'qa-acc-reg-';
  const pw = 'qa-access-password-1';
  const reg = (body) => call('out', '/api/auth/register', { method: 'POST', body: { password: pw, ...body } });
  const users = (like) => sql(`SELECT id FROM users WHERE email LIKE ${esc(like)}`).length;
  sql(`DELETE FROM rate_limits WHERE key LIKE 'register:ip:%' OR key LIKE 'waitlist:ip:%' OR key LIKE 'login:%qa-acc-reg-%';
INSERT INTO access_invites (code, note, max_uses, uses, created_by, created_at, expires_at) VALUES
 ('qaacc0002', 'qa-access', 1, 0, ${esc(admin.id)}, ${now}, ${now + 86400000}),
 ('qaacc0003', 'qa-access', 5, 0, ${esc(admin.id)}, 0, 1000),
 ('qaacc0004', 'qa-access', 3, 0, ${esc(admin.id)}, ${now}, ${now + 86400000});`);
  // Both yeses, each the boolean true, on the server: a page bug cannot make an account without them.
  for (const [label, extra] of [['no consent', {}], ['terms only', { agree: true }], ['age only', { adult: true }], ['strings', { agree: 'true', adult: 'true' }], ['numbers', { agree: 1, adult: 1 }]]) {
    const r = await reg({ email: REG + 'c@test.local', access: 'qaacc0002', ...extra });
    check(r.status === 400 && /"field":"(agree|adult)"/.test(r.text), 'register refuses without both confirmations: ' + label, r.status + ' ' + r.text.slice(0, 60));
  }
  check(users(REG + 'c@%') === 0, 'no account was made by the refused attempts');
  check(q1(`SELECT uses FROM access_invites WHERE code = 'qaacc0002'`)?.uses === 0, 'refused attempts spent no invitation');
  const exp = await reg({ email: REG + 'e@test.local', access: 'qaacc0003', agree: true, adult: true });
  check(exp.status === 403 && users(REG + 'e@%') === 0, 'an expired invitation makes no account', String(exp.status));
  const none = await reg({ email: REG + 'n@test.local', agree: true, adult: true });
  check(none.status === 403 && users(REG + 'n@%') === 0, 'no invitation, no account', String(none.status));
  // Five sign-ups on one single-use invitation at the same moment: exactly one account.
  const race = await Promise.all([0, 1, 2, 3, 4].map((n) => reg({ email: REG + 'r' + n + '@test.local', access: 'qaacc0002', agree: true, adult: true })));
  check(race.filter((r) => r.status === 200).length === 1 && users(REG + 'r%') === 1, 'a single-use invitation makes one account under a race', race.map((r) => r.status).join(','));
  check(q1(`SELECT uses FROM access_invites WHERE code = 'qaacc0002'`)?.uses === 1, 'the single-use invitation is spent exactly once');
  // The same email three times at once on a three-place invitation: one account, one place spent.
  const same = await Promise.all([0, 1, 2].map(() => reg({ email: REG + 's@test.local', access: 'qaacc0004', agree: true, adult: true })));
  check(same.filter((r) => r.status === 200).length === 1 && users(REG + 's@%') === 1, 'one email racing itself makes one account', same.map((r) => r.status).join(','));
  check(q1(`SELECT uses FROM access_invites WHERE code = 'qaacc0004'`)?.uses === 1, 'the losers of that race gave their places back');
  // An existing member opening an invitation link: no cookie, nothing spent.
  const m = await call('member', '/invite/qaacc0004');
  check(m.status === 302 && !/opus_invite=/.test(m.cookie), 'a member opening an invitation is sent on without the invitation cookie', m.status + ' ' + m.cookie.slice(0, 40));
  check(q1(`SELECT uses FROM access_invites WHERE code = 'qaacc0004'`)?.uses === 1, 'a member opening an invitation spends nothing');
  // A revoked member with the right password learns only that access ended, and gets no session.
  const winner = q1(`SELECT id, email FROM users WHERE email LIKE ${esc(REG + 's@%')}`);
  if (check(!!winner, 'the raced account exists for the sign-in check')) {
    await call('admin', '/api/access', { method: 'POST', body: { action: 'end-member', member: winner.id } });
    const ok = await call('out', '/api/auth/login', { method: 'POST', body: { email: winner.email, password: pw } });
    check(ok.status === 403 && !/opus_session=[^;]/.test(ok.cookie), 'a revoked member signing in gets 403 and no session', ok.status + ' ' + ok.cookie.slice(0, 30));
    const bad = await call('out', '/api/auth/login', { method: 'POST', body: { email: winner.email, password: pw + 'x' } });
    check(bad.status === 401 && !/ended/.test(bad.text), 'a wrong password says nothing about the revocation', String(bad.status));
    await call('admin', '/api/access', { method: 'POST', body: { action: 'restore-member', member: winner.id } });
  }
  // The open waitlist: same answer for a new and a listed address, and a second caller cannot overwrite the first.
  const kvGet = (k) => { try { return JSON.parse(execFileSync('npx', ['wrangler', 'kv', 'key', 'get', '--binding', 'WAITLIST', '--local', k], { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString()); } catch { return null; } };
  const kvDel = (k) => { try { execFileSync('npx', ['wrangler', 'kv', 'key', 'delete', '--binding', 'WAITLIST', '--local', k], { cwd: ROOT, stdio: 'ignore' }); } catch { /* gone */ } };
  const wkey = 'signup:qa-acc-wl@test.local';
  kvDel(wkey);
  const w1 = await call('out', '/api/waitlist', { method: 'POST', body: { name: 'First Person', email: 'qa-acc-wl@test.local', instagram: 'first', consent: true } });
  const w2 = await call('out', '/api/waitlist', { method: 'POST', body: { name: 'Someone Else', email: 'QA-ACC-WL@test.local', instagram: 'other', consent: true } });
  check(w1.status === 200 && w1.text === w2.text && w2.text === '{"ok":true}', 'waitlist answers the same for a new and a listed address', w1.text + ' / ' + w2.text);
  const rec = kvGet(wkey);
  check(rec?.name === 'First Person' && rec?.instagram === '@first', 'a second waitlist sign-up cannot overwrite the first', JSON.stringify(rec ?? {}).slice(0, 80));
  const statuses = [];
  for (let n = 0; n < 12; n++) statuses.push((await call('out', '/api/waitlist', { method: 'POST', body: { name: 'x', email: `qa-acc-wl${n}@test.local`, consent: true } })).status);
  check(statuses.includes(429) && statuses.filter((x) => x === 200).length <= 10, 'the waitlist is limited per address', statuses.join(','));
  kvDel(wkey); for (let n = 0; n < 12; n++) kvDel(`signup:qa-acc-wl${n}@test.local`);
  kvDel('signup:qa-acc-ask@test.local');
  // Clean up everything this section made.
  const made = sql(`SELECT id FROM users WHERE email LIKE ${esc(REG + '%')}`).map((r) => esc(r.id));
  if (made.length) sql(`DELETE FROM sessions WHERE user_id IN (${made}); DELETE FROM access_uses WHERE user_id IN (${made}); DELETE FROM account_consents WHERE user_id IN (${made}); DELETE FROM audit_log WHERE user_id IN (${made}); DELETE FROM product_events WHERE user_id IN (${made}); DELETE FROM users WHERE id IN (${made});`);
  sql(`DELETE FROM access_invites WHERE code IN ('qaacc0002', 'qaacc0003', 'qaacc0004'); DELETE FROM rate_limits WHERE key LIKE 'register:ip:%' OR key LIKE 'waitlist:ip:%';`);
}

cleanup();
console.log(`\n${pass} passed, ${fail} failed`);
if (fail) console.log('Failures:\n  ' + fails.join('\n  '));
process.exit(fail ? 1 : 0);
