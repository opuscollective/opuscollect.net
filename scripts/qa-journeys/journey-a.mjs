// Journey A: new creative. Usage: node journey-a.mjs [desktop|phone] [dark|light]
import { chromium, BASE, newCtx, watch, shot, text, makeInvite, joinViaInvite, signUpForm, step, expect, rec, dumpLog, dismissHints, save, RUN } from './lib.mjs';
const view = process.argv[2] || 'desktop', theme = process.argv[3] || 'dark', tag = `${view}-${theme}`;
const J = 'A';
const b = await chromium.launch();
const link = await makeInvite(b);
const ctx = await newCtx(b, view, theme); const p = await ctx.newPage(); const log = watch(p);
const name = `Alma Quill ${RUN}`; const email = `qa-a-${RUN}-${tag}@test.local`;
const S = (n, f) => step(J, `[${tag}] ${n}`, f, p, tag);

await S('A1 entrance signed out', async () => {
  await p.goto(BASE + '/'); await p.waitForTimeout(800);
  const t = await text(p, 1500); expect(/private early access/i.test(t), 'entrance copy'); expect(/Enter with an invitation/i.test(t), 'invitation CTA');
  await shot(p, `A-${tag}-01-entrance`); return 'entrance shown';
});
await S('A2 invitation page', async () => { await p.goto(link); expect(/invited to Opus/.test(await text(p)), 'invite copy'); await shot(p, `A-${tag}-02-invite`); });
await S('A3 accept + create account (no Discord) + confirm code', async () => { await p.click('text=Accept invitation'); await p.waitForURL(/sign-up/); await shot(p, `A-${tag}-03-signup`); await signUpForm(p, email); await shot(p, `A-${tag}-03b-code`); await p.waitForURL(/\/start/, { timeout: 20000 }); });
await S('A4 setup form: photo, name, role, city, year', async () => {
  await dismissHints(p);
  await p.setInputFiles('input[type=file]', '/tmp/qa-img/cover-03.jpg'); await p.waitForTimeout(1500);
  await p.fill('input[name=displayName]', name);
  await p.locator('label:has-text("Music Producer")').first().click();
  await p.fill('input[placeholder*="City"]', 'Atlanta'); await p.waitForTimeout(1500);
  await shot(p, `A-${tag}-04-city-suggest`);
  await p.locator('text=Atlanta, GA').first().click();
  await p.fill('#sr-year, input[name=sr-year], input[placeholder="2021"]', '2015');
  await shot(p, `A-${tag}-04b-setup-filled`);
});
let handle = '';
await S('A5 go live', async () => {
  await p.click('button:has-text("Go live")'); await p.waitForURL(/\/start/); await p.waitForTimeout(2500);
  const t = await text(p, 600); expect(/Your page is live/.test(t), 'live confirmation: ' + t.slice(0, 200));
  handle = (await p.locator('text=/opuscollect.net\\//').first().innerText()).split('/').pop().trim();
  await shot(p, `A-${tag}-05-live`); return 'handle ' + handle;
});
await S('A6 add a bio', async () => {
  await p.goto(BASE + '/account/profile'); await p.waitForTimeout(1200); await dismissHints(p);
  await p.fill('textarea[name=bio]', 'Producer and sound designer from Atlanta. I make slow, warm records and love working with vocalists.');
  await p.locator('button[type=submit]:has-text("Save")').click(); await p.waitForTimeout(1800);
  await shot(p, `A-${tag}-06-bio-saved`);
  await p.reload(); await p.waitForTimeout(1000);
  expect((await p.inputValue('textarea[name=bio]')).includes('slow, warm'), 'bio persisted after reload');
});
await S('A7 add a work by hand', async () => {
  await p.goto(BASE + '/works/mine?add=1'); await p.waitForTimeout(1500);
  await p.setInputFiles('input[type=file]', '/tmp/qa-img/cover-07.jpg'); await p.waitForTimeout(800);
  await p.fill('input[name=title]', 'Night Garden ' + RUN);
  await p.locator('input[name=kind] >> nth=0').check({ force: true }).catch(() => {});
  await p.selectOption('select[name=role]', { index: 1 }); // role placeholder is disabled now: a role must be chosen explicitly
  await shot(p, `A-${tag}-07-work-form`);
  await p.click('button:has-text("Add work")'); await p.waitForTimeout(2500);
  const t = await text(p, 1200); expect(t.includes('Night Garden'), 'work listed: ' + t.slice(0, 300));
  await shot(p, `A-${tag}-07b-work-added`);
});
await S('A8 profile page (own) shows work, bio, photo', async () => {
  await p.goto(BASE + '/' + handle); await p.waitForTimeout(2000); await dismissHints(p);
  const t = await text(p, 2500); expect(t.includes(name), 'name'); expect(t.includes('Night Garden'), 'work on profile'); expect(t.includes('slow, warm'), 'bio on profile');
  await shot(p, `A-${tag}-08-own-profile`);
});
await S('A9 World search finds the profile + list', async () => {
  await p.goto(BASE + '/world'); await p.waitForTimeout(2500); await dismissHints(p);
  const q = p.locator('#w-q, input[type=search]').first();
  if (!(await q.isVisible())) { await p.locator('[aria-label*=Search], .mtop__b[href*=world]').first().click().catch(() => {}); await p.waitForTimeout(500); }
  await q.fill(name.split(' ')[0] + ' Quill ' + RUN); await p.waitForTimeout(2000);
  await shot(p, `A-${tag}-09-world-search`);
  expect((await p.locator('article.wt--person', { hasText: name }).count()) > 0, 'profile tile in World list');
});
await S('A10 World card then full profile', async () => {
  await p.locator('article.wt--person', { hasText: name }).locator('visible=true').first().click();
  // Wait for the real condition: the card has loaded its profile and shows the link (not a fixed sleep).
  const link2 = p.locator(`.world__preview.is-open a.pv__btn[href="/${handle}"], .world__preview.is-open a[href="/${handle}"]:has-text("View full profile")`).first();
  await link2.waitFor({ state: 'visible', timeout: 10000 });
  await shot(p, `A-${tag}-10-world-card`);
  expect(await link2.count(), 'link to full profile in card');
  await link2.click(); await p.waitForURL(new RegExp('/' + handle), { timeout: 10000 }); await p.waitForTimeout(1500);
  await shot(p, `A-${tag}-10b-full-profile`);
});
await S('A11 share / copy link', async () => {
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE }).catch(() => {});
  await p.goto(BASE + '/' + handle); await p.waitForTimeout(1200);
  await p.locator('summary[aria-label^="More"]').locator('visible=true').first().click(); await p.waitForTimeout(500);
  await p.locator('[data-share]').locator('visible=true').first().click(); await p.waitForTimeout(900);
  await shot(p, `A-${tag}-11-share`);
  const clip = await p.evaluate(() => navigator.clipboard.readText()).catch(() => '(clipboard unreadable)');
  expect(clip.includes('/' + handle) || clip === '(clipboard unreadable)', 'clipboard holds profile link, got ' + clip);
  return 'clipboard=' + clip;
});
// signed-out view
const sctx = await newCtx(b, view, theme); const sp = await sctx.newPage(); const slog = watch(sp);
await step(J, `[${tag}] A12 signed-out visitor opens /${handle}`, async () => {
  const r = await sp.goto(BASE + '/' + handle); await sp.waitForTimeout(1200);
  const t = await text(sp, 400); await shot(sp, `A-${tag}-12-signed-out-profile`);
  return `status=${r.status()} final=${sp.url().replace(BASE, '')} text=${t.slice(0, 200)}`;
}, sp, tag);
await step(J, `[${tag}] A13 signed-out /world and /media photo`, async () => {
  const r = await sp.goto(BASE + '/world'); const r2 = await sp.request.get(BASE + '/api/world?q=Alma'); const r3 = await sp.request.get(BASE + '/r/x');
  return `/world->${sp.url().replace(BASE, '')} (${r.status()}), /api/world->${r2.status()}`;
}, sp, tag);
await dumpLog(log, 'member'); await dumpLog(slog, 'signed-out');
save(`A-${tag}`);
await b.close();
