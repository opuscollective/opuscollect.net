// From the lobby into the room, in place, and what the open room does with each window. Needs the mock Discord; run alone.
//   node scripts/qa-viewport/room.mjs [out dir]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { member } from './member.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://localhost:8792', OUT = process.argv[2];
let passes = 0, fails = 0;
const check = (n, ok, d = '') => { ok ? passes++ : fails++; if (!ok) console.log(`FAIL  ${n}  [${typeof d === 'string' ? d : JSON.stringify(d)}]`); };
if (OUT) fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch(), state = await member(browser, BASE);
for (const [name, w, h, m] of [['desktop', 1440, 900], ['laptop', 1366, 625], ['phone', 390, 664, 1], ['sideways', 844, 390, 1]]) {
  const c = await browser.newContext({ baseURL: BASE, storageState: state, viewport: { width: w, height: h }, isMobile: !!m, hasTouch: !!m, colorScheme: 'dark', extraHTTPHeaders: { origin: BASE } });
  const p = await c.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', (e) => check(`${name}: no script error`, false, e.message));
  await p.goto('/sessions/new'); await p.waitForTimeout(600); await p.fill('.rs__name textarea', 'QA Viewport'); await p.locator('.rs__start:visible').click();
  try {
    await p.waitForSelector('.rm[data-inside], .rm__room', { timeout: 15000 }); await p.waitForTimeout(1800);
    const q = await p.evaluate(() => ({ over: document.documentElement.scrollHeight - innerHeight, side: document.documentElement.scrollWidth - document.documentElement.clientWidth, path: location.pathname, dock: (() => { const e = document.querySelector('.rm__dock'); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom), innerHeight]; })() }));
    console.log(name, JSON.stringify(q)); check(`${name}: the room opened`, /^\/sessions\//.test(q.path) && q.path !== '/sessions/new', q.path); check(`${name}: nothing sideways`, q.side <= 0, q.side);
    check(`${name}: an ordinary room needs no scrolling`, q.over <= 0, q.over);
    const hid = await p.evaluate(() => { const d = document.querySelector('.rm__dock')?.getBoundingClientRect(), b = document.querySelector('.rm__cta')?.getBoundingClientRect(); return d && b ? Math.max(0, Math.min(d.bottom, b.bottom) - Math.max(d.top, b.top)) : 0; });
    check(`${name}: the controls cover nothing`, hid <= 0, hid);
    if (OUT) await p.screenshot({ path: `${OUT}/room-${name}.png` });
  } catch (e) { check(`${name} ran to the end`, false, e.message.slice(0, 200)); if (OUT) await p.screenshot({ path: `${OUT}/room-${name}-fail.png` }); }
  const left = (await (await c.request.get('/api/sessions/active')).json()).session;
  if (left) { const r = await c.request.post(`/api/sessions/${left.id}`, { data: { action: 'cancel' } }); check(`${name}: the Session was ended`, r.ok(), r.status()); }
  await c.close();
}
await browser.close(); console.log(`${passes} passed, ${fails} failed`); process.exitCode = fails ? 1 : 0;
