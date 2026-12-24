// Automatic status in a real browser (LOCAL, simulated Discord): the switch, the page behind the music app, what a connection sees.
// Usage: after verify.mjs, same servers. OUT=/tmp/shots node scripts/qa-studio/shoot.mjs   (about 40 seconds)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.env.BASE || 'http://localhost:8792', MOCK = process.env.MOCK || 'http://127.0.0.1:8793', out = process.env.OUT || '/tmp/shots';
if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(base)) throw new Error('local only');
fs.mkdirSync(out, { recursive: true });
const wr = (...a) => execFileSync('npx', ['wrangler', ...a], { stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' });
const ctl = async (p, body = {}) => (await fetch(MOCK + '/__ctl/' + p, { method: 'POST', headers: { 'content-type': 'application/json', connection: 'close' }, body: JSON.stringify(body) })).json();
let ok = 0, bad = 0; const is = (n, v) => { if (v) ok++; else { bad++; console.log('FAIL', n); } };
const P = 'qa-u-producer-test', DP = '700000000000000001';
const FL = { user: DP, status: 'online', activities: [{ type: 0, name: 'FL Studio 21', details: 'secret-song.flp' }] };
wr('kv', 'key', 'put', 'dc:u:' + P, JSON.stringify({ id: DP, name: 'producer', at: Date.now() }), '--local', '--binding', 'WAITLIST');
wr('kv', 'key', 'put', 'dc:st:' + P, 'off', '--local', '--binding', 'WAITLIST');
wr('kv', 'key', 'put', 'dc:pint', '1', '--local', '--binding', 'WAITLIST');
await ctl('intent', { on: true }); await ctl('presence', FL);

const b = await chromium.launch(), errs = [];
const open = async (who, w, h, mobile) => {
  const c = await b.newContext({ viewport: { width: w, height: h }, colorScheme: 'light', isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 2, storageState: `/tmp/qa/${who}.json` });
  await c.addInitScript(() => localStorage.setItem('opus.theme', 'light'));
  const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.asks = []; p.on('request', (r) => { if (/\/api\/presence\?/.test(r.url())) p.asks.push(new URL(r.url()).search); });
  return p;
};
// The Worker remembers the intent for ten minutes; an admin's look at the Discord page asks afresh.
await (await open('bogo-fixture', 1440, 900, false)).goto(base + '/account/discord');
const mine = (p) => p.locator('[data-online-list] > li').first().innerText();
const wait = async (f, ms = 45_000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return true; await new Promise((r) => setTimeout(r, 700)); } return false; };

const p = await open('producer-test', 390, 844, true);
await p.goto(base + '/account/world'); await p.waitForTimeout(700);
await p.locator('[data-sheet-open="on-status"]').first().tap(); await p.waitForTimeout(500);
is('the switch is there and off', await p.locator('[name=studio]').count() === 1 && !(await p.locator('[name=studio]').isChecked()));
is('the name switch waits for it', !(await p.locator('[data-online-studio-app]').isVisible()));
await p.locator('.on-st__row', { hasText: 'Automatic status' }).tap();
is('then it is offered, off', await wait(() => p.locator('[data-online-studio-app]').isVisible(), 4000) && !(await p.locator('[name=studioApp]').isChecked()));
is('their own picture says In the studio, with nothing else pressed', await wait(async () => (await mine(p)).includes('In the studio'), 30_000));
await p.locator('[data-sheet-close]').first().evaluate(() => 0); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
await p.locator('[data-sheet-open="on-status"]').first().tap(); await p.waitForTimeout(600);
is('the sheet says Opus set it', /In the studio, set by Opus/.test(await p.locator('[data-online-current]').innerText()));
await p.locator('.on-st__sw').scrollIntoViewIfNeeded(); await p.locator('.on-st__fine').scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
is('nothing sideways on a phone', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
await p.screenshot({ path: out + '/status-sheet-phone-light.png' });
await p.locator('.on-st__row', { hasText: 'Show the app' }).tap(); await p.waitForTimeout(900);
is('the second choice is kept', (await (await p.request.get(base + '/api/presence')).json()).me.studio === 'app');
await p.locator('.on-st__row', { hasText: 'Show the app' }).tap(); await p.waitForTimeout(900);
is('and taken back', (await (await p.request.get(base + '/api/presence')).json()).me.studio === 'on');

// Behind the music app: the page is hidden, and only the quiet check goes out.
await p.evaluate(() => { Object.defineProperty(document, 'hidden', { get: () => true, configurable: true }); localStorage.removeItem('opus.presence.beat'); });
p.asks.length = 0; await wait(() => p.asks.length > 0, 35_000);
is('hidden page asks quietly, not as a beat', p.asks.length > 0 && p.asks.every((q) => q === '?studio'));

const a = await open('bogo-fixture', 1440, 900, false);
is('a connection sees it on Home', await wait(async () => { await p.request.get(base + '/api/presence?studio'); await a.goto(base + '/account/world'); await a.waitForTimeout(900); return (await a.locator('[data-online]').innerText()).includes('In the studio'); }, 110_000)); // after "show the name" is taken back nothing automatic is written for a minute
await a.locator('[data-on-person]', { hasText: 'In the studio' }).first().click(); await a.waitForTimeout(400);
is('the card says the same and nothing more', /In the studio/.test(await a.locator('#on-pop').innerText()) && !/FL|secret/.test(await a.locator('#on-pop').innerText()));
await a.screenshot({ path: out + '/home-desktop-light.png' });

const d = await open('producer-test', 390, 844, true);
await d.goto(base + '/account/discord'); await d.waitForTimeout(600);
is('the same switch on the Discord page', await d.locator('[data-dsc-studio]').isChecked());
await d.locator('label', { hasText: 'Automatic status' }).tap(); await d.waitForTimeout(900);
const after = await (await d.request.get(base + '/api/presence')).json();
is('switched off there: off, and gone', after.me.studio === 'off' && !after.me.status);
is('no script errors', !errs.length); if (errs.length) console.log(errs);
await b.close(); console.log(ok + ' passed, ' + bad + ' failed'); process.exit(bad ? 1 : 0);
