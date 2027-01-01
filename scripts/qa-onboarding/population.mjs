/**
 * Opus Population and setup: who is counted, when, and what setup asks for and tells.
 * BASE=http://localhost:8787 node scripts/qa-onboarding/population.mjs   (local only; needs scripts/qa-profiles/seed.sh)
 * Members it makes are deleted again at the end.
 */
import { readFileSync } from 'node:fs';
import { chromium, BASE, sqlLocal, uniq, resetLimits, until } from './lib.mjs';
let bad = 0;
const ok = (n, v, x = '') => { if (!v) bad++; console.log((v ? 'pass ' : 'FAIL ') + n + (v || !x ? '' : '  ' + x)); };
const b = await chromium.launch(), headers = { origin: BASE }, made = [];
const code = 'p' + Math.random().toString(36).slice(2, 9);
resetLimits();
sqlLocal(`INSERT INTO access_invites(code,max_uses,created_at) VALUES('${code}',60,${Date.now()})`);
async function member({ confirm = true, ...ctx } = {}) {
  const c = await b.newContext({ viewport: { width: 1280, height: 800 }, ...ctx });
  const email = uniq('pop') + '@example.test';
  const r = await c.request.post(BASE + '/api/auth/register', { headers, data: { email, password: 'correct horse battery', access: code, agree: true, adult: true } });
  const d = await r.json(); if (!r.ok()) throw new Error(JSON.stringify(d));
  if (confirm) await c.request.post(BASE + '/api/auth/confirm-code', { headers, data: { code: d.devCode } });
  const post = async (path, data) => { const q = await c.request.post(BASE + path, { headers, data }); return { s: q.status(), ...(await q.json().catch(() => ({}))) }; };
  const m = { c, email, code: d.devCode, post, save: (more) => post('/api/profile', { displayName: 'Pop ' + email.slice(3, 12), primarySpecialty: 'producer', ...more }), end: () => post('/api/account/delete', { password: 'correct horse battery', confirm: 'DELETE' }) };
  made.push(m); return m;
}
const watcher = await member();
const pop = async () => (await watcher.c.request.get(BASE + '/api/population')).json();
const at = (p, id) => p.cities.find((c) => c.id === id)?.n ?? 0;
const BHM = 'us-al-birmingham', NASH = 'us-tn-nashville';

/* ---------- who is counted ---------- */
let p0 = await pop();
const a = await member();
await a.save({ placeId: BHM }); let p = await pop();
ok('a draft is not counted', p.world === p0.world && at(p, BHM) === at(p0, BHM));
let r = await a.save({ placeId: BHM, locationVisibility: 'city', publish: true }); p = await pop();
ok('joining adds one to the city and one to the world', p.world === p0.world + 1 && at(p, BHM) === at(p0, BHM) + 1);
ok('the answer carries the same numbers', r.joined?.grew === true && r.joined.world === p.world && r.joined.city?.n === at(p, BHM), JSON.stringify(r.joined));
r = await a.save({ placeId: BHM, publish: true }); p = await pop();
ok('publishing again adds nobody and celebrates nothing', !r.joined && p.world === p0.world + 1);
r = await a.save({ placeId: NASH }); p = await pop();
ok('moving city moves the number, the world stands still', at(p, BHM) === at(p0, BHM) && at(p, NASH) === at(p0, NASH) + 1 && p.world === p0.world + 1);
await a.post('/api/profile/visibility', { locationVisibility: 'hidden' }); p = await pop();
ok('hiding a city leaves the city, not the world', at(p, NASH) === at(p0, NASH) && p.world === p0.world + 1);
await a.post('/api/profile/visibility', { locationVisibility: 'city', inWorld: false }); p = await pop();
ok('leaving World leaves both numbers', at(p, NASH) === at(p0, NASH) && p.world === p0.world);
await a.post('/api/profile/visibility', { inWorld: true, unpublish: true }); p = await pop();
ok('unpublishing leaves both numbers', p.world === p0.world);
r = await a.save({ placeId: NASH, publish: true }); p = await pop();
ok('coming back counts once and is not a second welcome', p.world === p0.world + 1 && !r.joined);

const h = await member(); r = await h.save({ placeId: BHM, locationVisibility: 'hidden', publish: true }); p = await pop();
ok('a hidden city: world only, and the answer names no city', r.joined?.city === null && at(p, BHM) === at(p0, BHM) && p.world === p0.world + 2, JSON.stringify(r));
const s = await member(); r = await s.save({ placeId: '', publish: true }); p = await pop();
ok('no city at all is a complete membership', r.s === 200 && r.joined?.grew && r.joined.city === null && p.world === p0.world + 3, JSON.stringify(r));
const u = await member({ confirm: false }); r = await u.save({ placeId: BHM, publish: true }); p = await pop();
ok('an unconfirmed email is never counted', p.world === p0.world + 3 && !r.joined, JSON.stringify(r).slice(0, 200));
const f1 = await member(), f2 = await member(), empty = 'g.US.AK.Anchorage.' + readFileSync('public/data/geo/an.txt', 'utf8').split('\n').map((l) => l.split('\t')).find((x) => x[0] === 'Anchorage' && x[2] === 'AK').slice(3, 5).join('.');
const fresh = process.env.EMPTY || (at(p, empty) ? null : empty);
if (fresh) {
  r = await f1.save({ placeId: fresh, publish: true }); ok('the first creative is told so', r.joined?.first === true && r.joined.city?.n === 1, JSON.stringify(r));
  r = await f2.save({ placeId: fresh, publish: true }); ok('the second is not', r.joined?.first === false && r.joined.city?.n === 2, JSON.stringify(r));
}

/* ---------- what the review of 2027-01-01 found ---------- */
{
  const user = (x) => `(SELECT id FROM users WHERE email = '${x.email}')`;
  const k = await member(); await k.save({ placeId: BHM, publish: true });
  sqlLocal(`UPDATE profiles SET status = 'hidden' WHERE owner_user_id = ${user(k)}`);
  const tries = [await k.save({ publish: true }), await k.post('/api/profile', { publishOnly: true }), await k.post('/api/profile/visibility', { unpublish: true }), await k.save({ publish: false }), await k.save({ publish: true })];
  const still = (await (await k.c.request.get(BASE + '/api/profile')).json()).profile?.status;
  ok('a page Opus hid cannot be brought back by its owner', still === 'hidden' && [tries[0].s, tries[1].s, tries[4].s].every((x) => x === 403), still + ' ' + tries.map((x) => x.s));
  const g = await k.c.newPage(); await g.goto(BASE + '/start'); ok('and setup sends them where it is explained', g.url().includes('/account/profile') && /hidden your page/.test(await g.locator('main').innerText()), g.url());

  const o = await member(); r = await o.save({ placeId: BHM, publish: true }); ok('(a member from before the welcome)', !!r.joined);
  await o.post('/api/profile/visibility', { unpublish: true }); // their arrival is on record, so a second publish says nothing
  ok('back after a break: no first welcome', !(await o.save({ publish: true })).joined);
  const w = await member(); await w.save({ placeId: BHM, inWorld: false }); r = await w.save({ publish: true });
  ok('someone not shown in World sees no number move', r.joined?.grew === false && r.joined.city === null, JSON.stringify(r.joined));

  const z = await member(); await z.save({ placeId: BHM, locationVisibility: 'region' });
  const q = await z.c.newPage(); await q.goto(BASE + '/start'); await q.waitForSelector('[data-s=where]:not([hidden])');
  await q.locator('[data-s=where] [type=submit]:visible').click(); await q.waitForSelector('[data-s=welcome]:not([hidden])');
  const kept = (await (await z.c.request.get(BASE + '/api/profile')).json()).profile; ok('someone who shows only their region keeps that through setup', kept.locationVisibility === 'region', kept.locationVisibility);
  const keys = await q.evaluate(() => Object.keys(sessionStorage).filter((x) => x.startsWith('opus.start.'))); ok('what setup keeps in the tab is per account', keys.every((x) => x.split('.').length > 3), keys.join());

  const n = await member(); const nr = await n.save({ placeId: '', publish: true });
  const list = await watcher.c.request.get(BASE + '/api/search?scope=people&q=' + encodeURIComponent(nr.profile.displayName)); ok('no city: still found by name', JSON.stringify(await list.json()).includes(nr.profile.handle), String(list.status()));
}

/* ---------- at the same moment ---------- */
p0 = await pop();
const many = await Promise.all([1, 2, 3, 4, 5].map(() => member()));
const got = (await Promise.all(many.flatMap((m) => [m.save({ placeId: BHM, publish: true }), m.save({ placeId: BHM, publish: true })])));
p = await pop();
ok('five people joining at once, each pressing twice: five more', p.world === p0.world + 5 && at(p, BHM) === at(p0, BHM) + 5, `${p.world - p0.world} ${at(p, BHM) - at(p0, BHM)}`);
ok('each is welcomed once', got.filter((x) => x.joined?.grew).length === 5, String(got.filter((x) => x.joined?.grew).length));

/* ---------- invitations, access ended, deleted, visitors ---------- */
const inv = await Promise.all([1, 2, 3, 4, 5].map(() => many[0].post('/api/access', { action: 'create' })));
ok('a member never makes more than three invitations, even at once', inv.filter((x) => x.link).length <= 3, String(inv.filter((x) => x.link).length));
ok('an unpublished member makes none', (await watcher.post('/api/access', { action: 'create' })).s === 403);
await many[0].end(); p = await pop(); ok('deleting an account leaves both numbers', p.world === p0.world + 4 && at(p, BHM) === at(p0, BHM) + 4);
const out = await b.newContext(); const v = await out.request.get(BASE + '/api/population', { maxRedirects: 0 });
ok('a visitor is told nothing', [302, 401].includes(v.status()), String(v.status()));

/* ---------- setup, in a browser ---------- */
async function setup(m, role = true) {
  const g = await m.c.newPage(); g.setDefaultTimeout(8000); g.errs = []; g.on('pageerror', (e) => g.errs.push(e.message)); g.sent = [];
  g.on('request', (q) => g.sent.push(q.url() + ' ' + (q.postData() ?? '').slice(0, 2000)));
  await g.goto(BASE + '/start'); await g.fill('[name=displayName]', 'Walk ' + uniq(''));
  await g.waitForTimeout(700);
  await g.click('[data-s=who] [type=submit]'); await g.waitForSelector('[data-s=what]:not([hidden])');
  if (role) { await g.click('[data-near] [data-role] >> nth=0'); await g.click('[data-s=what] [type=submit]'); await g.waitForSelector('[data-s=where]:not([hidden])'); }
  return g;
}
const fits = (g) => g.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight + 1);
const num = (g, sel) => g.locator(sel + ' .sr-only').textContent().then((t) => Number(t.replace(/,/g, '')));
await Promise.all([
  (async () => {
    const g = await setup(await member()); await g.click('[data-s=where] [data-skip]:visible'); await g.waitForSelector('[data-s=welcome]:not([hidden])');
    await g.waitForTimeout(3200); ok('skipping the city: straight to the whole welcome', /You are the magnum opus/.test(await g.locator('[data-s=welcome]').innerText()) && !g.errs.length, g.errs.join());
    const n = await num(g, '[data-w-n]'); ok('the welcome says the worldwide number', n === (await pop()).world || n > p0.world, String(n));
    await g.reload(); await g.waitForSelector('[data-s=welcome]:not([hidden])'); await g.waitForTimeout(600);
    ok('a reload shows it still, and adds nobody', (await num(g, '[data-w-n]')) >= n);
    await g.click('[data-enter]'); await g.waitForURL('**/account/world'); await g.waitForTimeout(700);
    await g.goto(BASE + '/start'); ok('once inside, setup does not come back', !g.url().includes('/start'), g.url());
  })(),
  (async () => {
    const m = await member({ permissions: [], viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const g = await setup(m); await g.evaluate(() => { navigator.geolocation.getCurrentPosition = (_, no) => no({ code: 1 }); });
    await g.click('[data-locate]'); await g.waitForSelector('[data-cf-text]:visible');
    ok('location refused: the city search opens, kindly', /that’s fine/.test(await g.locator('[data-where-lead]').innerText())); ok('and it still fits the phone', await fits(g));
  })(),
  (async () => {
    const m = await member({ permissions: ['geolocation'], geolocation: { latitude: 33.40812, longitude: -86.81433 } });
    await m.c.addInitScript(() => { const was = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation); window.__asked = 0; navigator.geolocation.getCurrentPosition = (...x) => { window.__asked++; was(...x); }; });
    const g = await setup(m); ok('nothing asks for a location before the press', (await g.evaluate(() => window.__asked)) === 0);
    await g.click('[data-locate]'); await g.waitForSelector('[data-here]:visible');
    ok('a suburb resolves to its city, to be confirmed', (await g.locator('[data-cn]').innerText()) === 'Birmingham');
    ok('who sees the city is said before it is saved', /On your profile and in World/.test(await g.locator('[data-vis]').innerText()));
    await g.click('[data-s=where] [type=submit]'); await g.waitForSelector('[data-s=city]:not([hidden])');
    ok('the coordinates never leave the device', !g.sent.some((x) => /33\.40|86\.81/.test(x)));
    ok('nor are they kept on it', !(await g.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage))).includes('33.408'));
  })(),
]);
await Promise.all([
  (async () => {
    const m = await member({ reducedMotion: 'reduce', viewport: { width: 1280, height: 600 } });
    await m.c.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
    const g = await setup(m, false); ok('no WebGL, short window: setup works and fits', (await fits(g)) && !g.errs.length, g.errs.join());
    await g.click('[data-near] [data-role] >> nth=0'); await g.click('[data-s=what] [type=submit]'); await g.waitForSelector('[data-s=where]:not([hidden])');
    await g.click('[data-search]'); await g.fill('[data-cf-text]', 'Birmingham'); await g.click('.cf__list li >> nth=0'); await g.click('[data-s=where] [type=submit]'); await g.waitForSelector('[data-s=city]:not([hidden])'); await g.waitForTimeout(900);
    ok('reduced motion: the number is simply there', (await num(g, '[data-c-n]')) > 0 && (await fits(g)));
  })(),
  (async () => {
    const m = await member({ confirm: false, viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true }); const g = await setup(m); ok('the smallest phone: every screen fits across', await g.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await g.click('[data-search]'); await g.fill('[data-cf-text]', 'Birmingham'); await g.click('.cf__list li >> nth=0'); await g.click('[data-s=where] [type=submit]');
    await g.waitForSelector('[data-s=confirm]:not([hidden])');
    await g.locator('[data-s=confirm] input').first().click(); await g.keyboard.type(m.code);
    await g.waitForSelector('[data-s=city]:not([hidden])', { timeout: 12000 }).then(async () => { await g.click('[data-to-world]'); await g.waitForSelector('[data-s=welcome]:not([hidden])'); ok('an unconfirmed email is asked for its code, then joins', !g.errs.length, g.errs.join()); }).catch(() => ok('an unconfirmed email is asked for its code, then joins', false));
  })(),
  (async () => {
    const m = await member(); const g = await m.c.newPage(); g.setDefaultTimeout(8000); await g.goto(BASE + '/start');
    await g.fill('[name=displayName]', 'Taken'); await g.fill('[name=handle]', 'producer-test');
    ok('a taken username says so and offers another', await until(async () => /Try @/.test(await g.locator('#ob-u').innerText()), 5000));
  })(),
]);
await Promise.all(made.map((m) => m.end().catch(() => {})));
ok('and everyone made here is gone again', (await (async () => { const w = await member(); const q = await (await w.c.request.get(BASE + '/api/population')).json(); await w.end(); return q.world; })()) <= p0.world);
await b.close();
console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
