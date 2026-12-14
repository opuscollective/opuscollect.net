// Desktop and tablet capture: every member route at 768/1024/1440/1920, light and dark, populated and empty member.
//   BASE=http://localhost:8852 node scripts/qa-design/capture.mjs [--out /tmp/audit-shots] [--widths 768,1440] [--only /route] [--who bogo|empty|both] [--themes light,dark]
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = new URL('../..', import.meta.url).pathname;
const BASE = process.env.BASE || 'http://localhost:8852';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > -1 ? process.argv[i + 1] : d; };
const OUT = arg('out', '/tmp/audit-shots');
const WIDTHS = arg('widths', '768,1024,1440,1920').split(',').map(Number);
const THEMES = arg('themes', 'light,dark').split(',');
const WHO = arg('who', 'both');
const ONLY = arg('only', '') ? arg('only', '').split(',') : null;
const cfg = JSON.parse(fs.readFileSync(ROOT + 'scripts/qa-profiles/owner.json'));
const sql = (c) => { try { return JSON.parse(execSync(`npx wrangler d1 execute opus-db --local --json --command ${JSON.stringify(c)}`, { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, HTTPS_PROXY: '', HTTP_PROXY: '', https_proxy: '', http_proxy: '' } }).toString())[0]?.results ?? []; } catch { return []; } };
const PW = 'QaMobile-Passw0rd-2026';
async function bogo(b) { const ctx = await b.newContext(); const r = await ctx.request.post(`${BASE}/api/auth/login`, { data: cfg.owner, headers: { origin: BASE } }); if (!r.ok()) throw new Error('login ' + r.status()); const s = await ctx.storageState(); await ctx.close(); return s; }
async function empty(b) {
  const email = 'aud' + Date.now().toString(36) + '@test.local', code = 'aud' + Math.random().toString(36).slice(2, 9);
  sql(`insert into access_invites (code, note, max_uses, created_at, expires_at) values ('${code}', 'qa-audit', 1, ${Date.now()}, ${Date.now() + 864e5})`);
  sql('delete from rate_limits');
  const ctx = await b.newContext(); const H = { origin: BASE };
  const r = await ctx.request.post(`${BASE}/api/auth/register`, { data: { email, password: PW, agree: true, adult: true, access: code }, headers: H });
  const d = await r.json().catch(() => ({})); if (!d.devCode) throw new Error('register ' + r.status());
  await ctx.request.post(`${BASE}/api/auth/confirm-code`, { data: { code: d.devCode }, headers: H });
  await ctx.request.post(`${BASE}/api/profile`, { data: { displayName: 'Empty Member', primarySpecialty: 'producer', placeId: 'us-al-birmingham' }, headers: H });
  const pg = await ctx.newPage();
  const b64 = await pg.evaluate(() => { const c = document.createElement('canvas'); c.width = c.height = 400; const x = c.getContext('2d'); x.fillStyle = '#888'; x.fillRect(0, 0, 400, 400); x.fillStyle = '#ddd'; x.beginPath(); x.arc(200, 160, 80, 0, 7); x.fill(); return c.toDataURL('image/jpeg', 0.8).split(',')[1]; });
  await pg.close();
  await ctx.request.post(`${BASE}/api/profile/image?slot=photo`, { data: Buffer.from(b64, 'base64'), headers: { ...H, 'content-type': 'image/jpeg' } });
  await ctx.request.post(`${BASE}/api/profile`, { data: { displayName: 'Empty Member', primarySpecialty: 'producer', placeId: 'us-al-birmingham', publish: true }, headers: H });
  const s = await ctx.storageState(); await ctx.close(); return s;
}
const sess = sql("select id from open_sessions where visibility='public' order by start_at desc limit 1")[0]?.id;
const svc = sql('select id from services limit 1')[0]?.id;
const ROUTES = ['/discover', '/account/world', '/world', '/world?show=sessions', '/world/cities', '/demos', '/demos/new', '/demos/qa-d-scenic', '/network', '/network?messages=1',
  '/sessions/new', '/sessions/requests', sess ? '/sessions/' + sess : null, '/works', '/works/mine', '/works/explore', '/works/add', '/r/qa-r-0002', '/bogo-fixture', '/producer-test', '/studios', '/studios/qa-room-one',
  '/business', '/business/services', '/account', '/account/profile', '/account/photos', '/account/page', '/account/availability', '/account/bookings', '/account/discord', '/account/invite', '/account/help', '/account/connected',
  '/events', '/events/new', '/events/mine', '/clans', '/clans/mine', '/clans/new', '/services', '/services/mine', '/services/new', svc ? '/services/' + svc : null, '/opportunities/new', '/about', '/legal/privacy'].filter(Boolean);
const routes = ONLY ? ROUTES.filter((r) => ONLY.includes(r)) : ROUTES;
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch();
const members = [];
if (WHO !== 'empty') members.push(['b', await bogo(b)]);
if (WHO !== 'bogo') { try { members.push(['e', await empty(b)]); } catch (e) { console.log('empty member failed', e.message); } }
const slug = (p) => p.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'home';
for (const [who, st] of members) for (const theme of THEMES) for (const w of WIDTHS) {
  const ctx = await b.newContext({ storageState: st, viewport: { width: w, height: w >= 1440 ? 900 : 800 } });
  await ctx.addInitScript((t) => { try { localStorage.setItem('opus.theme', t); } catch {} }, theme);
  await ctx.route('**/api/guide', (r) => r.abort());
  for (const rt of routes) {
    const page = await ctx.newPage();
    try {
      await page.goto(BASE + rt, { waitUntil: 'load', timeout: 40000 });
      await page.waitForLoadState('networkidle', { timeout: 1200 }).catch(() => {});
      await page.waitForTimeout(250);
      await page.screenshot({ path: `${OUT}/${who}-${slug(rt)}-${w}-${theme}.png`, fullPage: false });
    } catch (e) { console.log('fail', rt, w, e.message.slice(0, 80)); }
    await page.close();
  }
  await ctx.close(); console.log('done', who, theme, w);
}
await b.close();
