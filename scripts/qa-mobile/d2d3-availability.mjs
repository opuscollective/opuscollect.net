// D2 + D3 re-runnable check on /account/availability (phone emulation 320/390/430, local only):
// first visit has a session kind and a zone already chosen (city's zone, never UTC); a failed save marks the field with an
// error beside it and scrolls it into view; a stored UTC with a city elsewhere gets one prompt and is not rewritten.
// Needs `node scripts/qa-profiles/login.mjs` first. BASE=http://localhost:8841  SHOTS=<folder/> optional.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8841', SHOTS = process.env.SHOTS || '';
const H = 'producer-test'; // Birmingham, Alabama -> America/Chicago
const browser = await chromium.launch();
let checks = 0, fails = 0; const ok = (c, m) => { checks++; if (!c) { fails++; console.log('FAIL', m); } };
const mk = async (w) => { const c = await browser.newContext({ viewport: { width: w, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, storageState: `/tmp/qa/${H}.json`, baseURL: BASE, timezoneId: 'Asia/Tokyo' }); await c.addInitScript(() => { try { localStorage.setItem('opus.theme', 'light'); } catch {} }); return c; };
const save = async (data) => { const c = await mk(390); const r = await c.request.post(BASE + '/api/availability', { data, headers: { origin: BASE } }); await c.close(); return r.status(); };
const inView = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }, sel);
for (const w of [320, 390, 430]) {
  // ---- D3 + D2 default: fresh member
  await save({ status: 'off' });
  let c = await mk(w), p = await c.newPage(); await p.goto('/account/availability', { waitUntil: 'networkidle' });
  const tz = await p.locator('[data-tz]').inputValue();
  ok(tz === 'America/Chicago', `${w} fresh zone is the city's (got ${tz}, device says Asia/Tokyo)`);
  ok(/Central/.test(await p.locator('[data-tz] option:checked').innerText()), `${w} zone shown by its plain name`);
  await p.locator('input[name=status][value=open]').check();
  ok(await p.locator('[name=type]:checked').count() === 1, `${w} one session kind preselected`);
  ok(await p.locator('[data-tz-prompt]').isHidden(), `${w} no prompt for a fresh member`);
  // ---- D2: untick the kind, tick a weekday, save -> error beside the field, in view
  await p.locator('[name=type]:checked').first().evaluate((e) => e.click());
  await p.locator('[data-wd="1"] .sw').tap();
  await p.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await p.locator('[data-save]').tap();
  await p.waitForSelector('[data-av-err]');
  ok(/kind of session/.test(await p.locator('[data-av-err]').first().innerText()), `${w} types error text`);
  await p.waitForTimeout(900);
  ok(await inView(p, '[data-av-err]'), `${w} types error scrolled into view`);
  ok(await p.locator('[data-f="types"][aria-invalid]').count() === 1, `${w} field marked`);
  if (SHOTS && w !== 430) await p.screenshot({ path: `${SHOTS}d2-types-error-${w}.png` });
  // picking one clears it and saves
  await p.locator('[name=type]').first().check(); ok(await p.locator('[data-av-err]').count() === 0, `${w} error clears on change`);
  await p.locator('[data-save]').tap(); await p.waitForTimeout(800);
  ok(await p.locator('[data-dirty]').innerText() === '', `${w} saved after fixing`);
  // other validation: add date with no date
  await p.locator('[data-add-date]').tap(); await p.waitForSelector('[data-av-err]');
  ok(/Choose a date/.test(await p.locator('[data-av-err]').first().innerText()), `${w} extra-date error beside field`);
  await c.close();
  // ---- D3 prompt: stored UTC, city elsewhere
  await save({ status: 'open', types: ['recording'], remote: true, tz: 'UTC', weekly: [{ weekday: 1, start_min: 600, end_min: 1020 }] });
  c = await mk(w); p = await c.newPage(); await p.goto('/account/availability', { waitUntil: 'networkidle' });
  ok(await p.locator('[data-tz]').inputValue() === 'UTC', `${w} stored UTC left alone`);
  ok(await p.locator('[data-tz-prompt]').isVisible(), `${w} prompt shown`);
  ok(/Central/.test(await p.locator('[data-tz-prompt]').innerText()), `${w} prompt names the city zone`);
  if (SHOTS && w !== 430) { await p.locator('[data-tz]').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${SHOTS}d3-zone-prompt-${w}.png` }); }
  await p.locator('[data-tz-use]').tap(); ok(await p.locator('[data-tz]').inputValue() === 'America/Chicago', `${w} Use switches zone`); ok(await p.locator('[data-tz-prompt]').isHidden(), `${w} prompt gone after use`);
  ok(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, `${w} no horizontal overflow`);
  await c.close();
}
await save({ status: 'off' });
await browser.close();
console.log(`d2d3-availability: ${checks} checks, ${fails} failed`); process.exit(fails ? 1 : 0);
