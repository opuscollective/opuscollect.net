// How far every focused screen and workspace is from fitting its window (docs/native-experience.md). It reports and
// never fails: content pages scroll by right. LOCAL only.   node scripts/qa-viewport/audit.mjs [out dir]   ONLY=<path>
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { member } from './member.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://localhost:8792', OUT = process.argv[2], ONLY = process.env.ONLY;
const PAGES = [ // address, who, kind
  ['/sign-in', 'visitor', 'focused'], ['/sign-up', 'visitor', 'focused'], ['/forgot-password', 'visitor', 'focused'], ['/', 'visitor', 'focused'],
  ['/start', 'member', 'focused'], ['/sessions/new', 'member', 'focused'], ['/sessions/new?kind=place', 'member', 'focused'], ['/sessions/connect', 'member', 'focused'],
  ['/sounds/new', 'member', 'focused'], ['/works/add', 'member', 'focused'], ['/works/spotify', 'member', 'focused'], ['/account/invite', 'member', 'focused'],
  ['/world', 'member', 'workspace'], ['/world?show=sessions', 'member', 'workspace'], ['/messages', 'member', 'workspace'], ['/messages/global', 'member', 'workspace'],
].filter((p) => !ONLY || p[0] === ONLY);
const SIZES = [['desktop', 1440, 900], ['laptop', 1366, 625], ['phone', 390, 664, 1], ['sideways', 844, 390, 1]];
const browser = await chromium.launch(), state = await member(browser, BASE), out = {};
if (OUT) fs.mkdirSync(OUT, { recursive: true });
const queue = PAGES.flatMap((p) => SIZES.map((s) => [p, s]));
async function one([[path, who, kind], [name, w, h, m]]) {
  const c = await browser.newContext({ baseURL: BASE, storageState: who === 'member' ? state : undefined, viewport: { width: w, height: h }, isMobile: !!m, hasTouch: !!m, colorScheme: 'light' });
  const p = await c.newPage(); let v = '?';
  try {
    await p.goto(path, { waitUntil: 'domcontentloaded', timeout: 20000 }); await p.waitForTimeout(1200);
    v = await p.evaluate(() => {
      const over = Math.max(0, document.documentElement.scrollHeight - innerHeight), side = document.documentElement.scrollWidth - document.documentElement.clientWidth;
      const b = [...document.querySelectorAll('main :is(button[type=submit], .btn-app:not(.btn-app--ghost))')].find((e) => e.getClientRects().length && !e.closest('dialog')), r = b?.getBoundingClientRect();
      return `${over}${r ? (r.bottom <= innerHeight ? '' : ' (action below)') : ''}${side > 0 ? ` side ${side}` : ''}`;
    });
    if (OUT) await p.screenshot({ path: `${OUT}/${path.replace(/\W+/g, '-').replace(/^-/, '') || 'home'}-${name}.png` });
    if (!new URL(p.url()).pathname.startsWith(path.split('?')[0])) v += ' -> ' + new URL(p.url()).pathname;
  } catch (e) { v = e.message.slice(0, 40); }
  (out[path] ??= { kind })[name] = v; await c.close();
}
await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await one(queue.shift()); }));
await browser.close();
console.log('pixels taller than the window'); console.table(Object.fromEntries(PAGES.map(([p]) => [p, out[p]])));
