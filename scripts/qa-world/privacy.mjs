// Privacy of World's answers, over the LOCAL API (never a remote host). Re-runnable.
//   1. seed: scripts/qa-profiles/seed.sh, then the World fixtures (see gen-fixtures.mjs header)
//   2. npm run build && npx wrangler dev --port 8796
//   3. node scripts/qa-world/privacy.mjs [--base=http://localhost:8796]
// Checks, signed in as bogo-fixture (and producer-test to prove blocks are per viewer):
//   - every person's point is a public place point (a metro, or a locality shared by >= 3 listings), never more precise;
//     region-only members carry no point and no city
//   - no email address and no private key (owner ids, addresses, private links) anywhere in any answer or in /world's HTML
//   - "Zz ..." fixtures (Show me in World off, draft, hidden by moderation, unconfirmed, revoked, blocked either way)
//     appear in no list, count, search source, suggestion, card or live list; invite-only and ended sessions never listed
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const arg = (n, d) => (process.argv.find((a) => a.startsWith(`--${n}=`)) ?? `--${n}=${d}`).split('=').slice(1).join('=');
const base = arg('base', 'http://localhost:8796');
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base)) { console.error('Local only: --base must be http://localhost:<port>'); process.exit(2); }
const root = new URL('../..', import.meta.url).pathname;
const cfg = JSON.parse(fs.readFileSync(new URL('../qa-profiles/owner.json', import.meta.url)));

let pass = 0, failed = 0;
const ok = (cond, what) => { if (cond) pass++; else { failed++; console.log('FAIL', what); } };

async function login(cred) {
  const r = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', origin: base }, body: JSON.stringify(cred), redirect: 'manual' });
  if (!r.ok) throw new Error('login failed ' + r.status + ' ' + (await r.text()).slice(0, 120));
  return r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}
const get = async (cookie, path) => {
  const r = await fetch(base + path, { headers: { cookie }, redirect: 'manual' });
  return { status: r.status, text: await r.text(), cache: r.headers.get('cache-control') ?? '' };
};

// Public place points straight from the local database.
const sql = (q) => JSON.parse(execFileSync('npx', ['wrangler', 'd1', 'execute', 'opus-db', '--local', '--json', '--command', q], { cwd: root, env: { ...process.env, WRANGLER_SEND_METRICS: 'false' }, stdio: ['ignore', 'pipe', 'ignore'] }).toString())[0].results;
const places = sql("SELECT kind, lat, lng FROM places WHERE id IN (SELECT place_id FROM profiles UNION SELECT metro_id FROM places WHERE id IN (SELECT place_id FROM profiles))");
const pt = (lat, lng) => `${Number(lat).toFixed(5)},${Number(lng).toFixed(5)}`;
const metroPts = new Set(places.filter((p) => p.kind === 'metro').map((p) => pt(p.lat, p.lng)));
const localityPts = new Set(places.filter((p) => p.kind === 'locality').map((p) => pt(p.lat, p.lng)));

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/;
const PRIVATE = /owner_user_id|ownerUserId|"email"|private_address|privateAddress|example\.test\/private-link|password_hash|passwordHash|"address"/;
const FORBIDDEN = /Zz (Hidden|Draft|Moderated|Unconfirmed|Revoked|Blocker|Blockee|Secret Session|Ended Session)/;
const clean = (label, text, forbidden = FORBIDDEN) => {
  ok(!EMAIL.test(text), `${label}: contains an email address (${(text.match(EMAIL) || [])[0]})`);
  ok(!PRIVATE.test(text), `${label}: contains a private field (${(text.match(PRIVATE) || [])[0]})`);
  ok(!forbidden.test(text), `${label}: lists someone it must not (${(text.match(forbidden) || [])[0]})`);
};

function checkPoint(label, l, shared) {
  const loc = l.location;
  if (loc.precision === 'region' || loc.precision === 'hidden') { ok(loc.lat === 0 && loc.lng === 0 && loc.city === '' && !l.onMap, `${label}: ${loc.precision} member carries a point or city`); return; }
  ok(loc.precision === 'approximate', `${label}: precision ${loc.precision}`);
  const p = pt(loc.lat, loc.lng);
  ok(metroPts.has(p) || (localityPts.has(p) && (shared.get(p) ?? 0) >= 3), `${label}: point ${p} is not a public city point`);
  if (l.metro) ok(metroPts.has(pt(l.metro.lat, l.metro.lng)), `${label}: metro point is not a metro`);
}

const bogo = await login(cfg.owner);
const other = await login(cfg.logins['producer-test']);

// World directory
const w = await get(bogo, '/api/world');
ok(w.status === 200, '/api/world status ' + w.status);
ok(/private/.test(w.cache) && !/public/.test(w.cache), '/api/world must not be publicly cacheable (per-viewer): ' + w.cache);
clean('/api/world', w.text);
const world = JSON.parse(w.text);
const shared = new Map();
for (const l of world.listings) if (l.location.precision === 'approximate') shared.set(pt(l.location.lat, l.location.lng), (shared.get(pt(l.location.lat, l.location.lng)) ?? 0) + 1);
for (const l of world.listings) checkPoint('/api/world ' + l.name, l, shared);
const people = world.listings.filter((l) => l.kind === 'musician' && !l.isSample);
ok(world.stats.musicians === people.length, `stats.musicians ${world.stats.musicians} != listed people ${people.length}`);
ok(people.some((l) => l.name === 'Ww Invited'), 'invited member without a confirmed email should be listed');
ok(people.some((l) => l.name === 'Ww Region'), 'region-only member should be listed (without a point)');
const suburb = people.find((l) => l.name === 'Ww Suburb');
ok(suburb && metroPts.has(pt(suburb.location.lat, suburb.location.lng)), 'a lone suburb member must sit on the metro point');
ok(people.filter((l) => l.location.city === 'Atlanta').length >= 60, 'expected 60+ fixtures in Atlanta');

// Per viewer: producer-test blocked nobody, so the blocked pair is listed for them (and only them).
const w2 = JSON.parse((await get(other, '/api/world')).text);
ok(w2.listings.some((l) => l.name === 'Zz Blocker') && w2.listings.some((l) => l.name === 'Zz Blockee'), 'blocked pair should be listed for a viewer they did not block');
clean('/api/world (producer-test)', JSON.stringify(w2), /Zz (Hidden|Draft|Moderated|Unconfirmed|Revoked|Secret Session|Ended Session)/);

// Cards: every listed person opens; the excluded ones are 404 (ids from the database, not from the list).
const zz = sql("SELECT id, display_name FROM profiles WHERE id LIKE 'qa-p-w-%' AND display_name LIKE 'Zz %'");
for (const z of zz) {
  const r = await get(bogo, '/api/world/' + z.id);
  ok(r.status === 404, `card for ${z.display_name} answered ${r.status}`);
}
for (const id of ['qa-p-w-blocker', 'qa-p-w-blockee']) ok((await get(other, '/api/world/' + id)).status === 200, `card ${id} should open for producer-test`);
for (const l of people.slice(0, 12).concat(people.filter((p) => /^Ww/.test(p.name)))) {
  const r = await get(bogo, '/api/world/' + l.id);
  ok(r.status === 200, `card ${l.name} answered ${r.status}`);
  if (r.status !== 200) continue;
  ok(!/public/.test(r.cache), `card ${l.name} cache-control ${r.cache}`);
  clean('card ' + l.name, r.text);
  const d = JSON.parse(r.text);
  checkPoint('card ' + l.name, d.listing, shared);
  const now = await get(bogo, `/api/world/${l.id}/now`);
  clean('now ' + l.name, now.text);
}

// Suggestions, live, sessions, happening, status, and the HTML of /world itself.
for (const path of ['/api/suggestions', '/api/live', '/api/live?sessions=1', '/api/live?in=us-ga-atlanta', '/api/live?mine=1', '/api/happening?city=us-ga-atlanta', '/api/happening?city=us-al-birmingham', '/api/status', '/world', '/world/atlanta']) {
  const r = await get(bogo, path);
  ok(r.status === 200, `${path} status ${r.status}`);
  clean(path, r.text);
}
const live = JSON.parse((await get(bogo, '/api/live?sessions=1')).text);
ok(live.rows.some((r) => r.title === 'Ww Live Session'), 'the public live session should be listed');
const atl = JSON.parse((await get(bogo, '/api/live')).text);
ok(JSON.stringify(atl).includes('us-ga-atlanta'), '/api/live should count the public live session in Atlanta');
const statusJ = JSON.parse((await get(bogo, '/api/status')).text);
for (const id of ['qa-p-w-blocker', 'qa-p-w-blockee']) ok(!JSON.stringify(statusJ).includes(id), `/api/status mentions ${id}`);

console.log(`${pass} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
