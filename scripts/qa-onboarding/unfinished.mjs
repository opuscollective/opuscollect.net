/**
 * Someone who confirmed their email but never published a profile: setup holds them, and every way on leads back to it.
 * BASE=http://localhost:8787 node scripts/qa-onboarding/unfinished.mjs   (local only; needs scripts/qa-profiles/seed.sh)
 */
import { chromium, BASE, sqlLocal, uniq } from './lib.mjs';
const OUT = process.env.OUT;
let bad = 0;
const ok = (n, v, x = '') => { if (!v) bad++; console.log((v ? 'pass ' : 'FAIL ') + n + (x ? '  ' + x : '')); };
const b = await chromium.launch();
const code = 'u' + Math.random().toString(36).slice(2, 9);
sqlLocal(`INSERT INTO access_invites(code,max_uses,created_at) VALUES('${code}',5,${Date.now()})`);
for (const [name, viewport] of [['desktop', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
  const c = await b.newContext({ viewport, hasTouch: name === 'phone', isMobile: name === 'phone', colorScheme: 'light' });
  await c.addInitScript(() => localStorage.setItem('opus.theme', 'light'));
  const p = await c.newPage(); p.setDefaultTimeout(8000);
  const headers = { origin: BASE };
  const r = await c.request.post(BASE + '/api/auth/register', { headers, data: { email: uniq('uf') + '@example.test', password: 'correct horse battery', access: code, agree: true, adult: true } });
  await c.request.post(BASE + '/api/auth/confirm-code', { headers, data: { code: (await r.json()).devCode } });
  await p.goto(BASE + '/start'); await p.waitForTimeout(1200);
  ok(name + ': setup has no side bar or tab bar', !(await p.locator('#app-rail').isVisible()));
  ok(name + ': the form is centred', await p.evaluate(() => { const f = document.querySelector('[data-basics]').getBoundingClientRect(); return Math.abs(f.left + f.width / 2 - innerWidth / 2) < 12; }));
  if (OUT) await p.screenshot({ path: `${OUT}/start-${name}.png` });
  await p.locator('a:has-text("Finish later")').click(); await p.waitForURL('**/account/world');
  await p.waitForTimeout(1200);
  ok(name + ': the bar is back on Home', await p.locator('#app-rail').isVisible());
  ok(name + ': Home says what to do next', await p.locator('.fd-finish a[href="/start"]').isVisible());
  ok(name + ': no sideways overflow', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (OUT) await p.screenshot({ path: `${OUT}/home-${name}.png` });
  await p.goto(BASE + '/producer-test'); await p.waitForTimeout(1500);
  await p.evaluate(() => window.opusToast('Publish your profile first.', { error: true }));
  await p.locator('.toast__do:has-text("Finish")').click(); await p.waitForURL('**/start');
  ok(name + ': a refused follow offers Finish', true);
  await p.goto(BASE + '/producer-test'); await p.waitForTimeout(1500);
  await p.locator('[data-connect-open]:visible').first().click();
  await p.locator('dialog[open] [data-connect-form] button[type="submit"]').click();
  ok(name + ': a refused request offers Finish', await p.locator('dialog[open] [data-status] a[href="/start"]').waitFor().then(() => true, () => false));
  await c.close();
}
await b.close();
console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
