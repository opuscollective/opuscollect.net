// SIMULATION screenshots of a live Discord-held Session (mock Discord, never real). Needs the same setup as verify-live.mjs.
// node scripts/qa-sessions/shoot-live.mjs [outdir=/mnt/project-files/sessions-2026-12-15/]
// Sets up: bogo-fixture hosts, producer-test accepted and in voice (muted); light theme, deviceScaleFactor 2.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium, request } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8792', MOCK = process.env.MOCK || 'http://127.0.0.1:8793';
const ROOT = new URL('../..', import.meta.url).pathname;
const OUT = (process.argv[2] || '/mnt/project-files/sessions-2026-12-15/').replace(/\/?$/, '/');
fs.mkdirSync(OUT, { recursive: true });
const CRED = JSON.parse(fs.readFileSync(new URL('../qa-profiles/owner.json', import.meta.url)));
const INVITE = fs.readFileSync(ROOT + 'src/data/site.ts', 'utf8').match(/DISCORD_INVITE = '([^']+)'/)[1];
const DC = { 'bogo-fixture': '700000000000000001', 'producer-test': '700000000000000002' };
const ctl = async (p, b = {}) => (await fetch(MOCK + '/__ctl/' + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) })).json();
const kv = (k, v) => execFileSync('npx', ['wrangler', 'kv', 'key', 'put', '--local', '--binding', 'WAITLIST', k, JSON.stringify(v)], { cwd: ROOT, stdio: 'ignore' });
const login = async (h) => { const c = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE }, maxRedirects: 0 }); const r = await c.post('/api/auth/login', { data: CRED.logins[h] }); if (!r.ok()) throw new Error('login ' + h); return c; };
await ctl('reset');
for (const h of Object.keys(DC)) { await ctl('member', { user: DC[h], in: true, name: h.split('-')[0] + '_dc' }); kv('dc:u:qa-u-' + h, { id: DC[h], name: h.split('-')[0] + '_dc', at: 1 }); }
const B = await login('bogo-fixture'), P = await login('producer-test'), M = await login('demos-test');
const s = await (await B.post('/api/sessions', { data: { title: 'Late night hooks', where: 'remote', now: true, spots: 4, address: INVITE, visibility: 'public' } })).json();
const id = s.id; if (!id) throw new Error('no session ' + JSON.stringify(s));
await P.post(`/api/sessions/${id}`, { data: { action: 'join' } });
await B.post(`/api/sessions/${id}`, { data: { action: 'accept', userId: 'qa-u-producer-test' } });
const ch = (await (await fetch(MOCK + '/__ctl/state', { method: 'POST' })).json()).channels.find((c) => c.type === 2 && !/lobby/i.test(c.name)).id;
await ctl('voice', { user: DC['bogo-fixture'], channel: ch }); await ctl('voice', { user: DC['producer-test'], channel: ch, self_mute: true });
console.log('session', id, 'channel', ch);
const browser = await chromium.launch();
const state = async (c) => c.storageState();
const bs = await state(B), ms = await state(M);
async function shot(name, w, h, route, st, { mobile = false, full = false, wait = 3500 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile, storageState: st, colorScheme: 'light' });
  await ctx.addInitScript(() => { try { localStorage.setItem('opus.theme', 'light'); } catch {} });
  const p = await ctx.newPage();
  await p.goto(BASE + route, { waitUntil: 'load' });
  await p.waitForTimeout(wait);
  await p.screenshot({ path: OUT + name, fullPage: full });
  console.log('saved', OUT + name);
  await ctx.close();
}
await shot('dock-desktop-1440.png', 1440, 900, '/discover', bs);
await shot('dock-phone-390.png', 390, 844, '/discover', bs, { mobile: true });
await shot('session-desktop-1440.png', 1440, 900, `/sessions/${id}`, bs, { full: true });
await shot('session-phone-390.png', 390, 844, `/sessions/${id}`, bs, { mobile: true, full: true });
await shot('sessions-top-phone-390.png', 390, 844, '/world?show=sessions', bs, { mobile: true, wait: 5000 });
await shot('connect-phone-390.png', 390, 844, `/sessions/connect?next=/sessions/${id}`, ms, { mobile: true });
await browser.close();
// leave the fixture clean
await B.post(`/api/sessions/${id}`, { data: { action: 'cancel' } });
