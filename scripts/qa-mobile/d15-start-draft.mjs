// D15: /start keeps what was typed (name, role, city, year) in sessionStorage until the profile is saved.
// Phone emulation 320/390/430. LOCAL only: makes members through an invitation (needs /tmp/qa-j/admin.json, see scripts/qa-journeys/README.md).
import { chromium, BASE, makeInvite, signUpForm, clearLimits } from '../qa-journeys/lib.mjs';
const b = await chromium.launch(); let checks = 0, fails = 0; const ok = (c, m) => { checks++; if (!c) { fails++; console.log('FAIL', m); } };
const run = Date.now().toString(36).slice(-5);
for (const w of [320, 390, 430]) {
  const link = await makeInvite(b, 5);
  const ctx = await b.newContext({ viewport: { width: w, height: 844 }, isMobile: true, hasTouch: true, baseURL: BASE }); const p = await ctx.newPage(); p.setDefaultTimeout(12000);
  await p.goto(link); await p.click('text=Accept invitation'); await p.waitForURL(/sign-up/); await signUpForm(p, `qa-d15-${w}-${run}@test.local`); await p.waitForURL(/\/start/, { timeout: 20000 });
  await p.fill('input[name=displayName]', 'Draft Keeper ' + w);
  await p.locator('label:has-text("Vocalist")').first().tap();
  await p.fill('[data-cf-text]', 'Atlanta'); await p.waitForTimeout(1200); await p.locator('text=Atlanta, GA').first().tap();
  await p.fill('[data-since-input]', '2012'); await p.waitForTimeout(500);
  await p.goto('/account'); await p.goto('/start'); await p.waitForTimeout(800);
  ok(await p.inputValue('input[name=displayName]') === 'Draft Keeper ' + w, `${w} name kept`);
  ok(await p.locator('input[name=primarySpecialty][value=vocalist]').isChecked(), `${w} role kept`);
  ok((await p.inputValue('[data-cf-text]')).startsWith('Atlanta') && !!(await p.inputValue('[data-cf-value]')), `${w} city kept (text and id)`);
  ok(await p.inputValue('[data-since-input]') === '2012' && await p.inputValue('input[name=since]') === '2012', `${w} year kept`);
  ok(await p.evaluate(() => innerWidth === document.documentElement.clientWidth), `${w} no overflow`);
  // saving clears it
  await p.locator('[data-go]').tap(); await p.waitForTimeout(3500);
  ok(await p.evaluate(() => sessionStorage.getItem('opus.start.draft')) === null, `${w} draft cleared after save`);
  await ctx.close();
}
await b.close(); clearLimits(); console.log(`d15-start-draft: ${checks} checks, ${fails} failed`); process.exit(fails ? 1 : 0);
