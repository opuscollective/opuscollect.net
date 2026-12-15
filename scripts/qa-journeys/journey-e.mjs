// Journey E: returning user. Usage: node journey-e.mjs [desktop|phone] [dark|light]
import { chromium, BASE, PW, newCtx, watch, shot, text, makeUser, RUN, step, expect, dismissHints, dumpLog, save } from './lib.mjs';
const view = process.argv[2] || 'desktop', theme = process.argv[3] || 'dark', tag = `${view}-${theme}`, J = 'E';
const b = await chromium.launch();
const clean = (s) => s.replace(/-/g, ' ');
const mkU = async (name, role) => { const u = await makeUser(b, 'desktop', 'dark', name, role); await u.ctx.close(); return { name, handle: u.handle, email: u.email, state: `${process.env.QJ || '/tmp/qa-j'}/${RUN}-${name.replace(/\W/g, '')}.json` }; };
const OW = await mkU(clean(`Rhea Return ${tag} ${RUN}`), 'Music Producer'), VW = await mkU(clean(`Vik Viewer ${tag} ${RUN}`), 'Vocalist');
const oc = await newCtx(b, view, theme); const O = oc.pages()[0] ?? await oc.newPage(); const olog = watch(O); O.on('dialog', (d) => d.accept());
const vc = await newCtx(b, view, theme, VW.state); const V = await vc.newPage(); const vlog = watch(V);
const SO = (n, f) => step(J, `[${tag}] ${n}`, f, O, tag), SV = (n, f) => step(J, `[${tag}] ${n}`, f, V, tag);
// Owner's context starts signed out; the first step is the sign-in (the account already exists).
const secret = { demo: `Private idea ${RUN}`, availNote: 'Studio access code 7741', tagline: 'still becoming ' + RUN, bio: 'Edited bio ' + RUN + ' about slow records.', newName: `Rhea Returned ${RUN}` };

await SO('E1 sign in again with email and password through the UI', async () => {
  await O.goto(BASE + '/sign-in'); await O.waitForTimeout(800); await shot(O, `E-${tag}-01-sign-in`);
  await O.locator('input:visible').nth(0).fill(OW.email); await O.locator('input:visible').nth(1).fill(PW);
  await O.getByRole('button', { name: 'Sign in', exact: true }).click(); await O.waitForURL((u) => !/sign-in/.test(u.pathname), { timeout: 15000 }); await O.waitForTimeout(1500);
  await shot(O, `E-${tag}-01b-after-sign-in`); return 'landed on ' + O.url().replace(BASE, '');
});
await SO('E2 private things: add a private Demo and availability', async () => {
  await O.goto(BASE + '/demos/new'); await O.waitForTimeout(1000); await dismissHints(O);
  await O.locator('input[data-file]').setInputFiles('/tmp/qa-demo/memo.wav'); await O.waitForTimeout(1500);
  await O.fill('input[name=title]', secret.demo);
  await shot(O, `E-${tag}-02-demo-form`);
  // Press Save with the rights box still unticked: what does the member see? (recorded as friction D-demo-save)
  await O.click('button[data-save]'); await O.waitForTimeout(1200); await shot(O, `E-${tag}-02a-save-without-rights`);
  const msg = await O.locator('[data-status]').first().innerText().catch(() => ''); const inView = await O.locator('[data-status]').first().evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight - 80; }).catch(() => false);
  console.log('   NOTE save with rights unticked: status text=' + JSON.stringify(msg) + ' visibleAboveSaveBar=' + inView);
  await O.locator('input[name=rights]').evaluate((e) => e.click());
  await O.click('button[data-save]'); await O.waitForTimeout(1200);
  // Since the Demo post pass the form opens a preview first; nothing is saved until Publish / Save there.
  const made = O.waitForResponse((r) => r.url().endsWith('/api/demos') && r.request().method() === 'POST', { timeout: 15000 }).then((r) => r.json()).catch(() => ({}));
  await O.locator('[data-preview] [data-publish]').click();
  secret.demoId = (await made).id; await O.waitForTimeout(5000); await shot(O, `E-${tag}-02b-demo-saved`);
  expect(!!secret.demoId && !/\/demos\/new/.test(O.url()), 'redirected after saving the demo; at ' + O.url() + ' text ' + (await text(O, 400)).slice(100, 300));
  await O.goto(BASE + '/account/availability'); await O.waitForTimeout(1500);
  await O.locator('input[name=status][value=open]').check({ force: true }).catch(async () => { await O.locator('label.av__radio', { hasText: /Open to sessions/ }).click(); });
  await O.locator('label.chip', { has: O.locator('input[name=type]') }).first().click().catch(() => {});
  await O.locator('label.av__dayn').first().click().catch(() => {});
  const resp = O.waitForResponse((r) => r.url().includes('/api/availability') && r.request().method() === 'POST');
  await O.click('button[data-save]'); const ar = await resp; await O.waitForTimeout(800); await shot(O, `E-${tag}-02c-availability`);
  expect(ar.status() === 200, 'availability saved, got ' + ar.status());
  return 'demo ' + secret.demoId;
});
await SO('E3 edit profile: name, bio, link, photo', async () => {
  await O.goto(BASE + '/account/profile'); await O.waitForTimeout(1500); await dismissHints(O);
  await O.fill('input[name=displayName]', secret.newName); await O.fill('textarea[name=bio]', secret.bio);
  await O.locator('input[type=file]').first().setInputFiles('/tmp/qa-img/cover-05.jpg'); await O.waitForTimeout(2000);
  await O.click('button:has-text("Add a link")'); await O.waitForTimeout(500);
  const li = O.locator('input[name*=link i], input[placeholder*="http" i], input[type=url]').locator('visible=true'); const n = await li.count();
  if (n) { await li.last().fill('https://example.com/rhea-' + RUN); }
  await shot(O, `E-${tag}-03-edit`);
  await O.locator('button[type=submit]:has-text("Save")').click(); await O.waitForTimeout(2500); await shot(O, `E-${tag}-03b-saved`);
  return `link inputs found: ${n}`;
});
await SO('E4 tagline via profile editing mode (?edit=1)', async () => {
  await O.goto(BASE + '/' + OW.handle + '?edit=1'); await O.waitForTimeout(2000); await dismissHints(O);
  await O.fill('input[name=tagline]', secret.tagline); await shot(O, `E-${tag}-04-editmode`);
  await O.locator('button:has-text("Save")').locator('visible=true').first().click(); await O.waitForTimeout(2500); await shot(O, `E-${tag}-04b-edit-saved`);
});
await SO('E5 refresh: everything persisted (owner view)', async () => {
  await O.goto(BASE + '/' + OW.handle); await O.waitForTimeout(1800); await O.reload(); await O.waitForTimeout(1500);
  const t = await text(O, 4000); await shot(O, `E-${tag}-05-persisted`);
  const miss = [['name', secret.newName], ['bio', secret.bio], ['tagline', secret.tagline]].filter(([, v]) => !t.includes(v)).map(([k]) => k);
  const link = (await O.content()).includes('example.com/rhea-' + RUN);
  expect(miss.length === 0, 'not persisted: ' + miss.join(',') + ' (link shown ' + link + ')'); return 'link on page: ' + link;
});
await SV('E6 another member sees the update', async () => {
  await V.goto(BASE + '/' + OW.handle); await V.waitForTimeout(1800); await dismissHints(V); const t = await text(V, 4000); await shot(V, `E-${tag}-06-viewer-sees`);
  const miss = [['name', secret.newName], ['bio', secret.bio], ['tagline', secret.tagline]].filter(([, v]) => !t.includes(v)).map(([k]) => k);
  expect(miss.length === 0, 'viewer does not see: ' + miss.join(','));
  const photo = await V.locator('img[src*="photo"]').first().getAttribute('src').catch(() => null); return 'photo ' + photo;
});
await SV('E7 privacy: no email, no private Demo, no availability detail on the profile or World', async () => {
  const html = await V.content(); const t = await text(V, 6000);
  const leaks = [];
  if (html.includes(OW.email) || html.includes(OW.email.split('@')[0])) leaks.push('email in profile HTML');
  if (html.includes(secret.demo) || t.includes(secret.demo)) leaks.push('private Demo title on profile');
  const w = await V.context().request.get(BASE + '/api/world?q=Rhea'); const wt = await w.text(); if (wt.includes(OW.email) || wt.includes(secret.demo)) leaks.push('World API leaks email/demo');
  await V.goto(BASE + '/world?q=Rhea'); await V.waitForTimeout(2500); if ((await V.content()).includes(OW.email)) leaks.push('email in World page');
  const d = await V.goto(BASE + '/demos/' + secret.demoId); const dstatus = d.status(); if (dstatus === 200 && (await V.content()).includes(secret.demo)) leaks.push('private Demo page readable, status ' + dstatus);
  const f = await V.context().request.get(BASE + '/api/demos/' + secret.demoId + '/file'); const fs_ = f.status(); if (fs_ === 200) leaks.push('private Demo audio file downloadable');
  await shot(V, `E-${tag}-07-private-demo-viewer`);
  expect(leaks.length === 0, leaks.join('; ')); return `demo page ${dstatus}, audio ${fs_}`;
});
await SV('E8 privacy: availability detail shows as status only', async () => {
  await V.goto(BASE + '/' + OW.handle); await V.waitForTimeout(1500); const t = await text(V, 4000); await shot(V, `E-${tag}-08-viewer-availability`);
  const r = await V.context().request.get(BASE + '/api/availability/' + OW.handle); // not a real route; expect 404
  const av = await V.context().request.get(BASE + '/account/availability'); const own = await text(V, 100);
  const block = t.match(/Availability[^]{0,160}/)?.[0] ?? 'no Availability block';
  expect(!/Monday|Tuesday|UTC|Time zone/i.test(block), 'weekly hours list / time zone leak into the viewer block: ' + block.slice(0, 120));
  return 'viewer sees: ' + block.replace(/\s+/g, ' ').slice(0, 140);
});
await SV('E9 privacy: Future items of another member are not visible', async () => {
  await V.goto(BASE + '/future?tab=mine'); await V.waitForTimeout(1500); const t = await text(V, 2500); await shot(V, `E-${tag}-09-future`);
  expect(!t.includes(secret.newName) && !t.includes(secret.demo), 'owner data in viewer Future'); return 'viewer My Future: ' + t.slice(100, 250);
});
await SO('E10 sign out through the UI, protected page bounces to sign in', async () => {
  await O.goto(BASE + '/account/world'); await O.waitForTimeout(1500);
  if (view === 'phone') { await O.locator('.mtop__b[aria-label*=enu i], .mtop__menu, button[aria-label*=enu i]').first().click(); await O.waitForTimeout(600); await O.locator('.mdr__out').click(); }
  else { await O.click('[data-rail-more]'); await O.waitForTimeout(400); await O.click('.railm__out'); }
  await O.waitForTimeout(2000); await shot(O, `E-${tag}-10-signed-out`);
  const r = await O.goto(BASE + '/account/world'); await O.waitForTimeout(800);
  expect(/sign-in/.test(O.url()), 'redirected to sign-in; at ' + O.url()); return 'at ' + O.url().replace(BASE, '');
});
await dumpLog(olog, 'owner'); await dumpLog(vlog, 'viewer'); save(`E-${tag}`); await b.close();
