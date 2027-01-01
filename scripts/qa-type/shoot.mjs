// The same five screens in one look, both themes, desktop and phone, for comparing type.
// Usage: BASE=... STATE=/tmp/qa/bogo-fixture.json node scripts/qa-type/shoot.mjs <name> [encoded look] ; pictures in $OUT (default /tmp/ea/type)
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const BASE = process.env.BASE || 'http://localhost:8787', OUT = process.env.OUT || '/tmp/ea/type', [name, look] = process.argv.slice(2);
fs.mkdirSync(OUT, { recursive: true }); const b = await chromium.launch(); const DPR = +(process.env.DPR || 1);
const SCREENS = { home: '/account/world?online=many', signin: '/sign-in', profile: '/bogo-fixture', sessions: '/world?show=sessions', messages: '/messages?sample=5' };
const only = (process.env.ONLY || Object.keys(SCREENS).join(',')).split(',');
await Promise.all([[1440, 'dark'], [1440, 'light'], [390, 'dark'], [390, 'light']].map(async ([width, theme]) => {
  const phone = width < 700, opt = { viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, deviceScaleFactor: DPR, colorScheme: theme, reducedMotion: 'reduce' };
  for (const k of only) {
    const c = await b.newContext({ ...opt, ...(k === 'signin' ? {} : { storageState: process.env.STATE || '/tmp/qa/bogo-fixture.json' }) });
    await c.addInitScript((t) => { try { localStorage.setItem('opus.theme', t); } catch {} }, theme);
    if (look) await c.addCookies([{ name: 'opus_look', value: look, url: BASE }]);
    const p = await c.newPage(); await p.goto(BASE + SCREENS[k]); await p.waitForTimeout(k === 'signin' ? 2600 : k === 'sessions' ? +(process.env.WAIT || 2600) : 1800);
    const h = p.locator('button:has-text("Skip tips")').first(); if (await h.isVisible().catch(() => false)) { await h.click(); await p.waitForTimeout(400); }
    if (k === 'messages') { await p.locator('.ms-row[data-thread]:not([data-thread="global"])').first().click().catch(() => {}); await p.waitForTimeout(700); }
    await p.screenshot({ path: `${OUT}/${name}-${k}-${phone ? 'phone' : 'desk'}-${theme}.png` }); await c.close();
  }
}));
await b.close();
