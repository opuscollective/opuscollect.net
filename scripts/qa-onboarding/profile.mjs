// Edit profile: every field saves, survives a reload and shows to another member; address rules; photo replace;
// gallery add/remove; tagline in editing mode. Needs journey.mjs first (OUT/new.json).
import fs from 'node:fs';
import { chromium, BASE, OUT, check, shot, watch, failures, newCtx, resetLimits } from './lib.mjs';
resetLimits();
const who = JSON.parse(fs.readFileSync(OUT + '/new.json'));
const ADMIN = process.env.ADMIN || 'admin-qa@example.test';
const PW = 'correct horse battery';
const PHONE = process.env.PHONE === '1';
const b = await chromium.launch();
const login = async (ctx, email, password) => (await ctx.request.post(BASE + '/api/auth/login', { data: { email, password }, headers: { origin: BASE } })).status();
const c = await newCtx(b, PHONE); check(await login(c, who.email, who.password) === 200, 'member signs in');
const p = await c.newPage(); watch(p, 'profile');
const o = await newCtx(b, PHONE); await login(o, ADMIN, PW); const op = await o.newPage();
const save = async () => { await Promise.all([p.waitForURL(/\/account\/profile/, { waitUntil: 'load' }).catch(() => {}), p.locator('.pe-actions [data-intent="save"]').first().click()]); await p.waitForTimeout(1200); };
const errNear = async (name) => (await p.locator(`[name="${name}"]`).locator('xpath=ancestor::*[contains(@class,"field")][1]').innerText().catch(() => ''));

await p.goto(BASE + '/account/profile'); await shot(p, 'edit-profile');
// address rules, said next to the field
for (const [h, want] of [['settings', /reserved/i], ['ab', /at least 3/i], ['admin-qa', /taken|reserved/i]]) {
  await p.fill('[name=handle]', h); await p.locator('.pe-actions [data-intent="save"]').first().click();
  await p.waitForSelector('[data-profile] .field__error, [data-profile] .form-status:not(:empty)', { timeout: 8000 }).catch(() => {}); await p.waitForTimeout(200);
  const near = await errNear('handle'), all = await p.locator('[data-profile]').innerText();
  check(want.test(near) || want.test(all), 'address "' + h + '" refused plainly', (near.match(/[A-Z][^.]*\./g) || []).slice(-1)[0] || all.slice(0, 80));
}
const newHandle = who.handle + '-x';
await p.fill('[name=handle]', newHandle);
await p.fill('[name=displayName]', 'Nia Fresh');
await p.fill('[name=bio]', 'Producer from Birmingham. Soul, drums and late nights.');
await p.fill('[data-since-input]', '2012');
if (!(await p.locator('[data-specialties] input[value=songwriter]').isChecked())) await p.locator('[data-specialties] label.chip:has-text("Songwriter")').click();
const soul = p.locator('[data-genres] label.chip').filter({ hasText: /^\s*Soul\s*$/ });
if (!(await soul.locator('input').isChecked())) await soul.click();
await save(); await shot(p, 'edit-saved');
await p.reload();
check(await p.inputValue('[name=bio]') === 'Producer from Birmingham. Soul, drums and late nights.', 'bio survives reload');
check(await p.inputValue('[name=handle]') === newHandle, 'address survives reload');
check(await p.inputValue('[data-since-input]') === '2012', 'starting year survives reload');
check(await p.locator('[data-specialties] input[value=songwriter]').isChecked(), 'extra specialty survives reload');
check(await p.locator('[data-genres] input:checked').count() >= 1, 'genre survives reload');
// photo replace
const before = await p.getAttribute('[data-photo-preview]', 'style');
await p.setInputFiles('[data-upload="photo"]', '/tmp/qa-img/cover-05.jpg'); await p.waitForTimeout(2500);
await p.reload(); const after = await p.getAttribute('[data-photo-preview]', 'style');
check(after !== before && /url\(/.test(after || ''), 'replaced photo persists');
// another member sees it all
await op.goto(BASE + '/' + newHandle); await shot(op, 'profile-other');
const pub = await op.locator('main').innerText();
check(/late nights/.test(pub), 'bio shows to another member');
check(/2012/.test(pub), 'starting year shows to another member');
check(/Soul/.test(pub), 'genre shows to another member');
const old = await o.request.get(BASE + '/' + who.handle, { maxRedirects: 0 });
// Known gap (needs a migration for profile_handle_history): an old address does not forward.
console.log('INFO old address after a change:', old.status(), old.headers().location || '(no forward)');
// tagline in editing mode
await p.goto(BASE + '/' + newHandle + '?edit=1'); await shot(p, 'edit-mode');
await p.fill('[data-ed] [name=tagline]', 'still becoming.'); await p.locator('[data-ed] [name=tagline]').dispatchEvent('change');
await p.click('[data-ed-save]'); await p.waitForTimeout(1500);
await op.goto(BASE + '/' + newHandle);
check(/still becoming\./.test(await op.locator('main').innerText()), 'tagline from editing mode shows to another member');
// gallery
await p.goto(BASE + '/account/photos');
const n0 = await p.locator('[data-grid] li').count();
await p.setInputFiles('[data-pick]', ['/tmp/qa-img/cover-06.jpg', '/tmp/qa-img/cover-07.jpg']);
await p.waitForFunction((n) => document.querySelectorAll('[data-grid] li[data-id]').length >= n + 2, n0, { timeout: 20000 }).catch(() => {});
await p.reload(); const n1 = await p.locator('[data-grid] li').count();
check(n1 === n0 + 2, 'two gallery photos persist', n0 + '->' + n1);
await p.locator('[data-grid] li [data-rm]').first().click(); await p.waitForTimeout(200);
await p.locator('[data-grid] li [data-rm]').first().click(); // two taps: the first arms it
await p.waitForTimeout(1200); await p.reload();
check(await p.locator('[data-grid] li').count() === n1 - 1, 'removed gallery photo stays removed');
await op.goto(BASE + '/' + newHandle);
check(await op.locator('main img, main [style*="background-image"]').count() > 1, 'gallery shows to another member');
// put the address back for other scripts
await p.goto(BASE + '/account/profile'); await p.fill('[name=handle]', who.handle); await save();
check(await p.inputValue('[name=handle]') === who.handle, 'own previous address can be taken back');
await b.close();
process.exit(failures() ? 1 : 0);
