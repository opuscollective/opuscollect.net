// What alerts, the status sheet and the Live Sessions row look like and how they behave, in local Chromium. LOCAL only;
// same servers as verify.mjs, after qa-feed/seed.mjs. Pictures go to OUT (default /tmp/qa/alerts).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = 'http://localhost:4321', dir = '.wrangler/state/v3/d1/miniflare-D1DatabaseObject/', OUT = process.env.OUT || '/tmp/qa/alerts';
fs.mkdirSync(OUT, { recursive: true });
const db = fs.readdirSync(dir).filter((f) => f.endsWith('.sqlite') && f !== 'metadata.sqlite').map((f) => new DatabaseSync(dir + f)).find((d) => d.prepare("SELECT 1 FROM sqlite_master WHERE name = 'alert_prefs'").get());
db.exec('PRAGMA busy_timeout = 5000');
const T = Date.now(), u = (h) => `qa-u-${h}-test`, V = 'qa-u-bogo-fixture';
const room = (id, h, title, looking, spots, vis = 'public') => `INSERT INTO open_sessions (id, host_user_id, title, looking_for, start_at, end_at, timezone, place_id, spots, status, created_at, updated_at, remote, visibility) SELECT '${id}', '${u(h)}', '${title}', '${looking}', ${T - 6e5}, ${T + 72e5}, 'America/Chicago', p.place_id, ${spots}, 'open', ${T}, ${T}, 1, '${vis}' FROM profiles p WHERE p.owner_user_id = '${u(h)}' AND p.kind = 'musician';`;
const join = (id, ...hs) => hs.map((h) => `INSERT INTO open_session_joins (session_id, user_id, status, created_at, updated_at) VALUES ('${id}', '${u(h)}', 'accepted', ${T}, ${T});`).join('');
const conn = ['producer', 'writer', 'ines-calder', 'mina-sato', 'keisha-bell', 'oren-vale'];
db.exec(`DELETE FROM open_session_joins; DELETE FROM open_session_invites; DELETE FROM open_sessions; DELETE FROM member_presence; DELETE FROM alert_told; DELETE FROM alert_prefs; DELETE FROM rate_limits; DELETE FROM blocks; DELETE FROM sessions WHERE id LIKE 'qal-%'; DELETE FROM connections WHERE requester_id = '${V}' OR addressee_id = '${V}';
${conn.map((h) => `INSERT INTO connections (id, requester_id, addressee_id, status, created_at) VALUES ('qal-${h}', '${u(h)}', '${V}', 'accepted', ${T}); INSERT INTO sessions (id, user_id, created_at, expires_at, last_seen_at) VALUES ('qal-${h}', '${u(h)}', ${T}, ${T + 864e5}, ${T + 3e5});`).join('')}
${room('qalr1', 'mina-sato', 'Late Night Recording', 'a featured vocalist', 4)}${room('qalr2', 'tomas-reyes', 'Scoring the second act', 'a cellist', 6)}${room('qalr3', 'engineer', 'Mix review, side B', '', 3)}${room('qalr4', 'keisha-bell', 'Hooks before midnight', 'a producer', 2, 'invite')}
${join('qalr1', 'ines-calder')}${join('qalr2', 'photo', 'disco', 'one')}${join('qalr3', 'lens')}
INSERT INTO open_session_invites (session_id, user_id, created_at) VALUES ('qalr4', '${V}', ${T});
INSERT INTO member_presence (user_id, dnd_until, updated_at) VALUES ('${u('oren-vale')}', ${T + 864e5}, ${T});`);
await new Promise((r) => setTimeout(r, 21_000));
let ok = 0, bad = 0; const is = (n, v) => { if (v) ok++; else { bad++; console.log('FAIL', n); } };
const b = await chromium.launch();
// The tips are put away, as for someone who has been here before.
{ const r = await b.newContext({ baseURL: base, storageState: '/tmp/qa/bogo-fixture.json', extraHTTPHeaders: { origin: base } }); const all = [...fs.readFileSync('src/lib/guide.ts', 'utf8').matchAll(/\bid: '([^']+)'/g)].map((m) => m[1]);
  console.log('tips put away', (await r.request.post('/api/guide', { data: { seen: Object.fromEntries(all.map((k) => [k, 99])) } })).status(), all.length); await r.close(); }
const ev = (o) => ({ id: 'x' + Math.random(), who: { name: 'Ines Calder', handle: 'ines-calder-test', photo: null }, ...o });
const fire = (p, o) => p.evaluate((d) => window.dispatchEvent(new CustomEvent('opus:alert', { detail: d })), ev(o));
const photo = '/media/' + db.prepare(`SELECT photo_key AS k FROM profiles WHERE owner_user_id = '${u('ines-calder')}'`).get().k;
const who = { name: 'Ines Calder', handle: 'ines-calder-test', photo };
for (const [name, width, height, theme] of [['desktop', 1440, 900, 'light'], ['phone', 390, 844, 'light'], ['desktop-dark', 1440, 900, 'dark'], ['phone-dark', 390, 844, 'dark']]) {
  const phone = width < 500, c = await b.newContext({ baseURL: base, viewport: { width, height }, storageState: '/tmp/qa/bogo-fixture.json', hasTouch: phone, isMobile: phone, colorScheme: theme, deviceScaleFactor: phone ? 2 : 1 });
  await c.addInitScript((t) => localStorage.setItem('opus.theme', t), theme);
  const p = await c.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('/account/world'); await p.waitForTimeout(1500);
  await p.evaluate(() => { for (const el of document.querySelectorAll('dialog[open]')) el.close(); });
  is(name + ': the row stands after the third post', await p.evaluate(() => { const l = document.querySelector('[data-feed-list]:not([hidden])'), k = [...l.children]; return k.findIndex((x) => x.matches('[data-live-row]')) === Math.min(3, k.length - 1); }));
  is(name + ': four Sessions, the invitation first', await p.evaluate(() => [...document.querySelectorAll('[data-live]')].map((x) => x.dataset.live).join()) .then((s) => s.startsWith('qalr4,qalr1') && s.split(',').length === 4));
  is(name + ': nothing sideways', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await fire(p, { type: 'session', who, session: { id: 'qalr1', title: 'Late Night Recording', people: 2, capacity: 5 } }); await p.waitForTimeout(600);
  is(name + ': an alert is up, one only', (await p.locator('.al.is-in').count()) === 1);
  if (!phone) is(name + ': it does not cover the feed', await p.evaluate(() => document.querySelector('.al').getBoundingClientRect().left >= (document.querySelector('.fd__main').getBoundingClientRect().right)));
  await p.screenshot({ path: `${OUT}/${name}-alert.png` });
  await p.locator('[data-al-x]').click(); await p.waitForTimeout(900);
  await p.evaluate(() => document.querySelector('[data-live-row]').scrollIntoView({ block: 'center' })); await p.waitForTimeout(700);
  await p.screenshot({ path: `${OUT}/${name}-live.png` });
  if (name === 'desktop') {
    await fire(p, { type: 'online', who }); await fire(p, { type: 'online', who: { name: 'Mina Sato', handle: 'mina-sato-test', photo: null } }); await p.waitForTimeout(500);
    is('a second arrival waits, nothing stacks', (await p.locator('.al').count()) === 1);
    await p.locator('.al').hover(); await p.waitForTimeout(8000); is('it stays while pointed at', (await p.locator('.al.is-in').count()) === 1);
    await p.locator('[data-al-x]').click(); await p.waitForTimeout(900);
    // Reading below the row while a Session ends above: the post stays where it is.
    await p.evaluate(() => { const ps = document.querySelectorAll('[data-feed-list]:not([hidden]) [data-post]'); ps[5].id = 'qa-read'; ps[5].scrollIntoView({ block: 'start', behavior: 'instant' }); window.scrollBy({ top: 120, behavior: 'instant' }); });
    const at = () => p.evaluate(() => { return Math.round(document.querySelector('#qa-read').getBoundingClientRect().top); });
    const y = await at(); db.exec(`UPDATE open_sessions SET end_at = ${Date.now() - 1}`); await p.evaluate(() => window.dispatchEvent(new Event('opus:session-changed'))); await p.waitForTimeout(2000);
    is('the row is gone when nothing is live', (await p.locator('[data-live-row]').count()) === 0); const y2 = await at(); is('and what was being read did not move: ' + y + ' ' + y2, Math.abs(y - y2) <= 2);
    db.exec(`UPDATE open_sessions SET end_at = ${T + 72e5}`);
    await p.reload(); await p.waitForTimeout(1200);
    await p.locator('[data-live-ask]').first().click(); await p.waitForTimeout(1200); is('asking answers in place', (await p.locator('.lvr__go', { hasText: 'Asked to join' }).count()) === 1); db.exec(`DELETE FROM open_session_joins WHERE user_id = '${V}'`);
    await p.goto('/account/world'); await p.waitForTimeout(1200);
  }
  await p.evaluate(() => scrollTo(0, 0));
  await p.evaluate(() => { const x = document.createElement('button'); x.dataset.sheetOpen = 'on-status'; x.id = 'qa-o'; document.querySelector('main').append(x); x.click(); }); await p.waitForTimeout(900);
  is(name + ': the status sheet opens with both switches', await p.evaluate(() => { const d = document.querySelector('#on-status'); return d.open && d.querySelectorAll('input[type=checkbox]:not([disabled])').length >= 2; }));
  await p.screenshot({ path: `${OUT}/${name}-status.png` });
  await p.locator('#on-status [data-sheet-close]').first().click(); await p.waitForTimeout(500);
  if (theme === 'light') {
    await p.goto('/ines-calder-test'); await p.waitForTimeout(1200);
    await p.evaluate(() => { const o = document.querySelector('[data-alerts-for]'); o.closest('details')?.setAttribute('open', ''); o.click(); }); await p.waitForTimeout(1100);
    is(name + ': alerts for one person: six switches', (await p.locator('#al-prefs input:not([disabled])').count()) === 6);
    await p.locator('#al-prefs [data-al-kind="online"]').evaluate((x) => x.click()); await p.waitForTimeout(600);
    is(name + ': saved', !!db.prepare(`SELECT 1 FROM alert_prefs WHERE user_id = '${V}' AND about_id = '${u('ines-calder')}' AND online = 1`).get());
    await p.screenshot({ path: `${OUT}/${name}-person.png` }); db.exec('DELETE FROM alert_prefs');
    await p.goto('/account/alerts'); await p.waitForTimeout(700); await p.screenshot({ path: `${OUT}/${name}-settings.png` });
  }
  is(name + ': no script errors ' + errs.join('|').slice(0, 200), !errs.length);
  await c.close();
}
await b.close();
console.log(`${ok} passed, ${bad} failed`);
