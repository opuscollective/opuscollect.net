// Journey D: studio owner. Usage: node journey-d.mjs [desktop|phone] [dark|light]
import { chromium, BASE, newCtx, watch, shot, text, makeUser, RUN, step, expect, dismissHints, dumpLog, save } from './lib.mjs';
const view = process.argv[2] || 'desktop', theme = process.argv[3] || 'dark', tag = `${view}-${theme}`, J = 'D';
const b = await chromium.launch();
const mkU = async (name, role) => { const u = await makeUser(b, 'desktop', 'dark', name, role); await u.ctx.close(); return { name, handle: u.handle, state: `${process.env.QJ || '/tmp/qa-j'}/${RUN}-${name.replace(/\W/g, '')}.json` }; };
const clean = (s) => s.replace(/-/g, ' ');
const OW = await mkU(clean(`Studio Owner ${tag} ${RUN}`), 'Audio Engineer'), RQ = await mkU(clean(`Booker ${tag} ${RUN}`), 'Vocalist'), TH = await mkU(clean(`Bystander ${tag} ${RUN}`), 'Songwriter');
const mk = async (u) => { const c = await newCtx(b, view, theme, u.state); const p = await c.newPage(); return { c, p, log: watch(p) }; };
const O = await mk(OW), R = await mk(RQ), T = await mk(TH);
const SO = (n, f) => step(J, `[${tag}] ${n}`, f, O.p, tag), SR = (n, f) => step(J, `[${tag}] ${n}`, f, R.p, tag), ST = (n, f) => step(J, `[${tag}] ${n}`, f, T.p, tag);
const studioName = `Garden Room ${RUN} ${view}`; let handle = '';
const dlg = (p) => p.on('dialog', (d) => d.accept());
dlg(O.p); dlg(R.p);

await SO('D1 owner creates the studio (name, type, city)', async () => {
  await O.p.goto(BASE + '/business'); await O.p.waitForTimeout(1200); await dismissHints(O.p);
  await shot(O.p, `D-${tag}-01-business-entry`);
  await O.p.fill('input[name=name]', studioName); await O.p.locator('label:has-text("Commercial studio")').first().click();
  await O.p.fill('input[placeholder*="City"]', 'Atlanta'); await O.p.waitForTimeout(1200); await O.p.locator('text=Atlanta, GA').first().click();
  await O.p.click('button:has-text("Continue")'); await O.p.waitForURL(/business\/studio/, { timeout: 15000 });
  await dismissHints(O.p); handle = (await O.p.inputValue('input[name=handle]')); expect(handle, 'handle'); return '/studios/' + handle;
});
await SO('D2 owner adds the description and equipment', async () => {
  await O.p.fill('textarea[name=bio]', 'A warm treated live room and vocal booth in Atlanta. Tracking, mixing and mastering for singers, producers and small bands.');
  await O.p.fill('textarea[name=equipment]', 'Neumann U87\nSSL console\nGenelec 8341');
  await O.p.locator('button[type=submit]:visible').first().click(); await O.p.waitForTimeout(1500); await shot(O.p, `D-${tag}-02-studio-basics`);
  expect(/Saved/.test(await text(O.p, 3000)), 'Saved confirmation');
});
await SO('D3 owner uploads the main studio photo', async () => {
  await O.p.goto(BASE + '/business/studio?step=photos'); await O.p.waitForTimeout(1000);
  await O.p.locator('input[type=file]').first().setInputFiles('/tmp/qa-img/cover-11.jpg'); await O.p.waitForTimeout(3000);
  await shot(O.p, `D-${tag}-03-photo`); const t = await text(O.p, 1500); expect(!/No photo/.test(t) || (await O.p.locator('img[src*="media"]').count()) > 0, 'photo shown after upload: ' + t.slice(250, 450));
});
await SO('D4 owner sets weekly hours (preset) and saves', async () => {
  await O.p.goto(BASE + '/business/hours'); await O.p.waitForTimeout(1000);
  await O.p.click('button:has-text("Every day")'); await O.p.waitForTimeout(500);
  await O.p.click('button:has-text("Save hours")'); await O.p.waitForTimeout(1500); await shot(O.p, `D-${tag}-04-hours`);
  await O.p.reload(); await O.p.waitForTimeout(1200);
  expect(!/Monday.*Closed.*Tuesday.*Closed/s.test(await text(O.p, 2000)) || (await O.p.locator('[data-day] .is-open, .hrs__blk, .hrs__seg').count()) > 0, 'hours persisted after reload');
  await shot(O.p, `D-${tag}-04b-hours-reload`);
});
await SO('D5 owner adds a priced service', async () => {
  await O.p.goto(BASE + '/business/services'); await O.p.click('button:has-text("Add a service")'); await O.p.waitForTimeout(500);
  await O.p.fill('input[name=name]', 'Recording session, 2 hours'); await O.p.fill('input[name=price]', '120'); await O.p.selectOption('select[name=durationMin]', { label: '2 h' });
  await O.p.fill('textarea[name=description]', 'Tracking in the live room with an engineer.');
  await O.p.click('button:has-text("Save service")'); await O.p.waitForTimeout(2000); await shot(O.p, `D-${tag}-05-service`);
  expect((await text(O.p, 2500)).includes('Recording session'), 'service listed');
});
await SO('D6 owner publishes the booking page', async () => {
  await O.p.goto(BASE + '/business'); await O.p.waitForTimeout(1500); await shot(O.p, `D-${tag}-06-checklist`);
  await O.p.click('button:has-text("Publish booking page")'); await O.p.waitForTimeout(2500); await shot(O.p, `D-${tag}-06b-published`);
  const t = await text(O.p, 1500); expect(!/Draft/.test(t.slice(150, 500)) || /Live|Published/.test(t), 'no longer a draft: ' + t.slice(150, 450));
});
await SR('D7 other member finds the studio in World (Studios), opens card and page', async () => {
  await R.p.goto(BASE + '/world'); await R.p.waitForTimeout(2500); await dismissHints(R.p);
  const q = R.p.locator('#w-q'); if (!(await q.isVisible())) await R.p.locator('.mtop__b[aria-label*=earch i]').first().click().catch(() => {});
  await q.fill(studioName); await R.p.waitForTimeout(2200); await shot(R.p, `D-${tag}-07-world-search`);
  const tile = R.p.locator('article', { hasText: studioName }).locator('visible=true').first(); expect(await tile.count(), 'studio tile in World results'); await tile.click(); await R.p.waitForTimeout(2000);
  await shot(R.p, `D-${tag}-07b-studio-card`);
  await R.p.locator('a:has-text("View full profile"), button:has-text("View full profile")').locator('visible=true').first().click(); await R.p.waitForURL(/studios\//); await R.p.waitForTimeout(1500); await shot(R.p, `D-${tag}-07c-studio-page`);
});
const book = async (day, time, msg) => {
  await R.p.goto(BASE + '/studios/' + handle); await R.p.waitForTimeout(1500); await dismissHints(R.p);
  const prefilled = { name: await R.p.inputValue('input[name=name]'), email: await R.p.inputValue('input[name=email]') };
  // The wanted day can be closed by the studio's notice period late in the day before: take the next open day with that name then.
  const days = R.p.locator('button:not([disabled])', { hasText: new RegExp('^' + day) });
  await days.first().click(); await R.p.waitForTimeout(600);
  // The wanted slot may be inside the studio's notice period depending on when the check runs: take the first open one then.
  const want = R.p.locator('button', { hasText: time }).first();
  if (await want.count()) await want.click(); else await R.p.locator('button', { hasText: /^\d{1,2}:\d\d (AM|PM)$/ }).first().click();
  if (!prefilled.name) await R.p.fill('input[name=name]', RQ.name); if (!prefilled.email) await R.p.fill('input[name=email]', `qa-booker-${RUN}@test.local`);
  await R.p.fill('textarea[name=message]', msg);
  await shot(R.p, `D-${tag}-08-booking-form`);
  await R.p.click('button:has-text("Send request")'); await R.p.waitForTimeout(2500);
  return prefilled;
};
let pre;
await SR('D8 requester makes a booking request (service, day, time, details)', async () => { pre = await book('Tue', '11:00 AM', 'Vocal tracking for a demo, ' + RUN); await shot(R.p, `D-${tag}-08b-request-sent`); const t = await text(R.p, 1500); expect(/request|sent|thank|received/i.test(t) && !/error|couldn/i.test(t), 'confirmation: ' + t.slice(0, 300)); return `name prefilled=${!!pre.name} email prefilled=${!!pre.email}`; });
await SO('D9 owner sees the request (Overview/Bookings)', async () => {
  await O.p.goto(BASE + '/business/bookings'); await O.p.waitForTimeout(1800); await dismissHints(O.p); await shot(O.p, `D-${tag}-09-owner-bookings`);
  const t = await text(O.p, 2500); expect(t.includes(RQ.name) || /Vocal tracking/.test(t), 'booking from requester listed: ' + t.slice(150, 500));
});
await SO('D10 owner accepts', async () => {
  const bt = O.p.locator('button:has-text("Accept")').locator('visible=true').first(); expect(await bt.count(), 'Accept button'); await bt.click(); await O.p.waitForTimeout(1500);
  const conf = O.p.locator('dialog[open] button:has-text("Accept"), button:has-text("Confirm")'); if (await conf.count()) await conf.first().click(); await O.p.waitForTimeout(2000); await shot(O.p, `D-${tag}-10-accepted`);
  const tt = await text(O.p, 3000); expect(/Upcoming\s*\|?\s*1/.test(tt) || /Accepted|Confirmed/i.test(tt), 'accepted: request moved to Upcoming 1 (no toast or confirmation shown). text=' + tt.slice(300, 420));
});
let bid = '';
await SR('D11 requester sees accepted booking', async () => {
  await R.p.goto(BASE + '/account/bookings'); await R.p.waitForTimeout(1800); await shot(R.p, `D-${tag}-11-requester-bookings`);
  const t = await text(R.p, 2500); expect(/Accepted|Confirmed/i.test(t) && t.includes(studioName.slice(0, 12)), 'accepted visible: ' + t.slice(150, 450));
  const href = await R.p.locator('a[href^="/bookings/"]').first().getAttribute('href'); bid = (href || '').split('/').pop(); return 'booking ' + bid;
});
await SR('D12 second request, owner declines, requester sees declined', async () => {
  await book('Wed', '1:00 PM', 'Second one ' + RUN);
  await O.p.goto(BASE + '/business/bookings'); await O.p.waitForTimeout(1800);
  const bt = O.p.locator('button:has-text("Decline")').locator('visible=true').first(); expect(await bt.count(), 'Decline button'); await bt.click(); await O.p.waitForTimeout(1000);
  const conf = O.p.locator('dialog[open] [data-yes], dialog[open] button:has-text("Decline")'); if (await conf.count()) await conf.first().click(); await O.p.waitForTimeout(2000); await shot(O.p, `D-${tag}-12-declined`);
  await R.p.goto(BASE + '/account/bookings'); await R.p.waitForTimeout(1800); await shot(R.p, `D-${tag}-12b-requester-declined`);
  expect(/Declined/i.test(await text(R.p, 3000)), 'declined visible to requester');
});
await ST('D13 third member cannot see or act on the booking', async () => {
  const r = await T.p.goto(BASE + '/bookings/' + bid); await T.p.waitForTimeout(800); await shot(T.p, `D-${tag}-13-third-booking`);
  const api = await T.c.request.post(BASE + '/api/bookings/' + bid, { data: { action: 'accept' }, headers: { origin: BASE } });
  const list = await text((await (async () => { await T.p.goto(BASE + '/account/bookings'); await T.p.waitForTimeout(1000); return T.p; })()), 2000);
  const apiGet = await T.c.request.get(BASE + '/api/bookings/' + bid);
  expect(r.status() >= 400 || !/Vocal tracking|Garden Room/.test(await T.p.content()), 'booking page leaks to a third member, status ' + r.status());
  expect(api.status() >= 400, 'third member accept via API returned ' + api.status());
  expect(!/Vocal tracking/.test(list), 'booking in third member list');
  return `page ${r.status()}, API accept ${api.status()}, API get ${apiGet.status()}`;
});
await ST('D14 third member sees only the public studio page, not owner tools', async () => {
  const r = await T.p.goto(BASE + '/business/bookings'); await T.p.waitForTimeout(1000); const t = await text(T.p, 800); await shot(T.p, `D-${tag}-14-third-business`);
  expect(!t.includes(RQ.name), 'owner bookings must not show requester name to third member'); return 'third member /business/bookings -> ' + T.p.url().replace(BASE, '') + ': ' + t.slice(150, 300);
});
await dumpLog(O.log, 'owner'); await dumpLog(R.log, 'requester'); await dumpLog(T.log, 'third');
save(`D-${tag}`); await b.close();
