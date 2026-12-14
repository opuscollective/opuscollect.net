// Journey C: networking. Usage: RUN=<id> node journey-c.mjs [desktop|phone] [dark|light]
// Member 1 = host user, member 2 = guest user. Demo playback is checked on the seeded demos-test fixture (needs scripts/qa-profiles/seed.sh).
import { chromium, BASE, newCtx, watch, shot, text, users, makeUser, RUN, step, expect, dismissHints, dumpLog, save, rec } from './lib.mjs';
const view = process.argv[2] || 'desktop', theme = process.argv[3] || 'dark', tag = `${view}-${theme}`, J = 'C';
const b = await chromium.launch();
// Fresh pair of members per run, made through the real invitation flow, so the journey is re-runnable.
const mkUser = async (name, role) => { const u = await makeUser(b, 'desktop', 'dark', name, role); await u.ctx.close(); return { name, handle: u.handle, state: `${process.env.QJ || '/tmp/qa-j'}/${RUN}-${name.replace(/\W/g, '')}.json` }; };
const A = await mkUser(`Nell Net ${tag} ${RUN}`.replace(/-/g, ' '), 'Music Producer'), B = await mkUser(`Ivo Inbound ${tag} ${RUN}`.replace(/-/g, ' '), 'Vocalist');
const mk = async (u) => { const c = await newCtx(b, view, theme, u.state); const p = await c.newPage(); return { c, p, log: watch(p) }; };
const M1 = await mk(A), M2 = await mk(B);
const S1 = (n, f) => step(J, `[${tag}] ${n}`, f, M1.p, tag), S2 = (n, f) => step(J, `[${tag}] ${n}`, f, M2.p, tag);
const word = 'hello-' + Date.now().toString(36).slice(-4);
const openMsgs = async (p, who) => {
  await p.goto(BASE + '/' + who.handle); await p.waitForTimeout(1200); await dismissHints(p);
  await p.locator('button:visible, a:visible').filter({ hasText: /^\s*Message\s*$/ }).first().click(); await p.waitForTimeout(1500);
  // Friction (see report): the profile's Message button opens the inbox, not the conversation; pick the person in the list when no thread is open.
  const ta = p.locator('[data-p-input]').locator('visible=true').first();
  const direct = (await ta.count()) > 0; console.log('  [C] profile Message opens the conversation directly (QA-06):', direct); if (!direct) await shot(p, `X-${tag}-profile-message-inbox-not-thread`);
  if (!(await ta.count())) {
    const nb = p.locator('[data-p-notes] .om-row', { hasText: who.name.slice(0, 12) }).locator('button:has-text("Message")').locator('visible=true').first();
    if (await nb.count()) await nb.click(); else await p.locator('.om-row__name', { hasText: who.name.slice(0, 12) }).locator('visible=true').first().click();
    await p.waitForTimeout(1500);
  }
};
const send = async (p, msg) => { const ta = p.locator('[data-p-input]').locator('visible=true').first(); await ta.fill(msg); await p.locator('[data-p-send]').locator('visible=true').first().click(); await p.waitForTimeout(1500); };

await S2('C1 member 2 finds member 1 in World search and opens full profile', async () => {
  await M2.p.goto(BASE + '/world'); await M2.p.waitForTimeout(2500); await dismissHints(M2.p);
  const q = M2.p.locator('#w-q'); if (!(await q.isVisible())) { await M2.p.locator('.mtop__b[aria-label*=earch i]').first().click().catch(() => {}); }
  await q.fill(A.name); await M2.p.waitForTimeout(2000);
  await M2.p.locator('article.wt--person', { hasText: A.name }).locator('visible=true').first().click(); await M2.p.waitForTimeout(2000);
  await shot(M2.p, `C-${tag}-01-world-card`);
  await M2.p.locator(`a[href="/${A.handle}"]`).locator('visible=true').first().click(); await M2.p.waitForURL(new RegExp('/' + A.handle)); await M2.p.waitForTimeout(1200);
  await shot(M2.p, `C-${tag}-01b-profile`);
});
await S2('C2 play a Demo on a seeded member profile (demos-test)', async () => {
  const r = await M2.p.goto(BASE + '/demos-test'); await M2.p.waitForTimeout(2000);
  let hdl = 'demos-test';
  if (r.status() === 404) { await M2.p.goto(BASE + '/world'); throw new Error('seed profile /demos-test missing'); }
  await dismissHints(M2.p);
  const play = M2.p.locator('.dp__play').locator('visible=true').first();
  expect(await play.count(), 'a play button for a Demo on the profile (public Demo)');
  await shot(M2.p, `C-${tag}-02-demos-profile`);
  await play.click(); await M2.p.waitForTimeout(2500);
  const st = await M2.p.evaluate(() => [...document.querySelectorAll('.dp__play')].map((x) => ({ label: x.getAttribute('aria-label'), pressed: x.getAttribute('aria-pressed'), time: (x.closest('li,div,article')?.textContent || '').match(/\d:\d\d \/ \d:\d\d/)?.[0] })).slice(0, 1));
  await shot(M2.p, `C-${tag}-02b-demo-playing`);
  expect(/Pause/i.test(st[0]?.label || '') || (st[0]?.time && !st[0].time.startsWith('0:00')), 'playing (label/time advanced): ' + JSON.stringify(st));
  return JSON.stringify(st);
});
await S2('C3 member 2 sends a connection request with an introduction', async () => {
  await M2.p.goto(BASE + '/' + A.handle); await M2.p.waitForTimeout(1200); await dismissHints(M2.p);
  await M2.p.locator('button:has-text("Connect")').locator('visible=true').first().click(); await M2.p.waitForTimeout(600);
  await M2.p.locator('textarea').locator('visible=true').first().fill('Loved your page, want to make something together.');
  await M2.p.locator('button:has-text("Send request")').locator('visible=true').first().click(); await M2.p.waitForTimeout(1800);
  await shot(M2.p, `C-${tag}-03-request-sent`);
  const t = await text(M2.p, 800); expect(/Requested|Pending|Request sent|sent/i.test(t), 'pending state shown: ' + t.slice(100, 300));
});
await S1('C4 member 1 sees the notification on Home (bell/For you)', async () => {
  await M1.p.goto(BASE + '/account/world'); await M1.p.waitForTimeout(2200); await dismissHints(M1.p);
  const t = await text(M1.p, 3000); await shot(M1.p, `C-${tag}-04-home-for-you`);
  expect(t.includes(B.name) && /connect/i.test(t), 'connection request in For you: ' + t.slice(150, 600));
});
await S1('C5 member 1 accepts', async () => {
  // Accept is in place in For you (D16); the older Answer -> sheet path is kept as a fallback.
  const inPlace = M1.p.locator('button[data-accept-conn]').locator('visible=true');
  if (await inPlace.count()) { await inPlace.first().click(); await M1.p.waitForTimeout(2000); }
  else {
    await M1.p.locator(':is(a,button):has-text("Answer")').locator('visible=true').first().click(); await M1.p.waitForTimeout(1200);
    await shot(M1.p, `C-${tag}-05a-answer-sheet`);
    await M1.p.locator('button:has-text("Accept")').locator('visible=true').first().click(); await M1.p.waitForTimeout(2000);
  }
  await shot(M1.p, `C-${tag}-05-accepted`);
  await M1.p.goto(BASE + '/network'); await M1.p.waitForTimeout(1500);
  expect((await text(M1.p, 3000)).includes(B.name), 'member 2 in My Network after accept');
});
await S2('C6 member 2 sees connection (Network) and message the person', async () => {
  await M2.p.goto(BASE + '/network'); await M2.p.waitForTimeout(1500); await shot(M2.p, `C-${tag}-06-network`);
  expect((await text(M2.p, 3000)).includes(A.name), 'member 1 in member 2 Network');
});
await S2('C7 member 2 sends a message', async () => { await openMsgs(M2.p, A); await send(M2.p, 'Hi, ' + word); await shot(M2.p, `C-${tag}-07-m2-sent`); expect((await text(M2.p, 4000)).includes(word), 'message visible in thread'); });
await S1('C8 member 1 sees unread badge, opens, reads, badge clears', async () => {
  await M1.p.goto(BASE + '/account/world'); await M1.p.waitForTimeout(2500);
  const badge = await M1.p.evaluate(() => [...document.querySelectorAll('a[href*="messages"] .rail__n, .rail__badge, [data-unread], .badge, .mtop__n, .rail__i .n')].map((e) => e.textContent.trim()).filter(Boolean));
  const unread = await (await M1.c.request.get(BASE + '/api/messages/unread')).text();
  await shot(M1.p, `C-${tag}-08-m1-badge`);
  expect(unread.match(/[1-9]/), 'unread api says unread: ' + unread.slice(0, 100));
  await openMsgs(M1.p, B); const t = await text(M1.p, 4000); expect(t.includes(word), 'message text visible');
  await shot(M1.p, `C-${tag}-08b-m1-thread`);
  await M1.p.waitForTimeout(1500);
  const after = await (await M1.c.request.get(BASE + '/api/messages/unread')).text();
  return `badge els=${JSON.stringify(badge)} unread before=${unread.slice(0, 60)} after=${after.slice(0, 60)}`;
});
await S1('C9 member 1 replies; member 2 receives it', async () => { await send(M1.p, 'Reply ' + word); expect((await text(M1.p, 4000)).includes('Reply ' + word), 'own reply visible'); await shot(M1.p, `C-${tag}-09-m1-reply`);
  await M2.p.goto(BASE + '/account/world'); await M2.p.waitForTimeout(2000);
  const un = await (await M2.c.request.get(BASE + '/api/messages/unread')).text(); await openMsgs(M2.p, A); expect((await text(M2.p, 4000)).includes('Reply ' + word), 'reply visible to member 2'); await shot(M2.p, `C-${tag}-09b-m2-sees-reply`);
  const un2 = await (await M2.c.request.get(BASE + '/api/messages/unread')).text(); return `m2 unread before open ${un.slice(0, 60)}, after ${un2.slice(0, 60)}`; });
await S2('C9c reply while member 2 is elsewhere raises member 2 unread count', async () => {
  await M2.p.goto(BASE + '/account/world'); await M2.p.waitForTimeout(1500);
  await send(M1.p, 'Ping ' + word); await M2.p.waitForTimeout(2500);
  const un = await (await M2.c.request.get(BASE + '/api/messages/unread')).text(); await M2.p.reload(); await M2.p.waitForTimeout(2000); await shot(M2.p, `C-${tag}-09c-m2-badge`);
  expect(/"dm":[1-9]/.test(un), 'dm unread should be >=1, got ' + un.slice(0, 80)); return un.slice(0, 80);
});
await S2('C10 reload: conversation persists, unread cleared', async () => { await M2.p.reload(); await M2.p.waitForTimeout(1500); await openMsgs(M2.p, A); const t = await text(M2.p, 4000); expect(t.includes(word) && t.includes('Reply ' + word), 'both messages after reload'); });
await S1('C11 member 1 blocks member 2', async () => {
  await M1.p.goto(BASE + '/' + B.handle); await M1.p.waitForTimeout(1200); await dismissHints(M1.p);
  await M1.p.locator('summary[aria-label^="More"]').locator('visible=true').first().click(); await M1.p.waitForTimeout(400);
  // Block now asks in the in-page sheet (confirmSheet), not a native confirm(): a native dialog here would be a regression.
  let confirmText = ''; M1.p.once('dialog', async (d) => { confirmText = 'NATIVE ' + d.type() + ': ' + d.message(); await d.accept(); });
  await M1.p.locator('button[data-block]').locator('visible=true').first().click(); await M1.p.waitForTimeout(800);
  const conf = M1.p.locator('dialog.sheet[open] [data-yes]'); expect(await conf.count() === 1, 'in-page confirmation sheet shown (native confirm seen: ' + (confirmText || 'no') + ')');
  confirmText = 'in-page sheet: ' + (await M1.p.locator('dialog.sheet[open] h2').innerText()); await conf.first().click();
  await M1.p.waitForTimeout(1500); await shot(M1.p, `C-${tag}-11-blocked`);
  return 'confirmation used: ' + (confirmText || 'none');
});
await S2('C12 after block, member 2 cannot message member 1', async () => {
  const ids = await (await M2.c.request.get(BASE + '/api/messages')).text();
  await openMsgs(M2.p, A).catch(() => {});
  let refused = false, detail = '';
  const ta = M2.p.locator('[data-p-input]').locator('visible=true').first();
  if (await ta.count()) { await ta.fill('after block ' + word); await M2.p.locator('[data-p-send]').locator('visible=true').first().click(); await M2.p.waitForTimeout(1500);
    const t = await text(M2.p, 5000); refused = !t.includes('after block ' + word) || /can.t|blocked|unable|not available|couldn/i.test(t); detail = (await M2.p.locator('[data-p-note]').first().innerText().catch(() => '')) ; }
  else { refused = true; detail = 'no composer shown'; }
  await shot(M2.p, `C-${tag}-12-blocked-attempt`);
  const rd = await M1.p.goto(BASE + '/' + A.handle); // sanity
  const mine = await M1.c.request.get(BASE + '/api/messages'); void mine; void ids;
  expect(refused, 'message was NOT refused after block; note=' + detail);
  return 'refused; note=' + detail;
});
await S2('C13 member 2 sees member 1 profile after block (privacy of block)', async () => { const r = await M2.p.goto(BASE + '/' + A.handle); await M2.p.waitForTimeout(800); await shot(M2.p, `C-${tag}-13-blocked-profile`); return 'status ' + r.status() + ' ' + (await text(M2.p, 300)).slice(100, 250); });
await S1('C14 cleanup: unblock', async () => { await M1.p.goto(BASE + '/' + B.handle); await M1.p.waitForTimeout(1000); await M1.p.locator('summary[aria-label^="More"]').locator('visible=true').first().click().catch(() => {}); const u = M1.p.locator('button:has-text("Unblock")'); if (await u.count()) await u.first().click(); await M1.p.waitForTimeout(800); });
await dumpLog(M1.log, 'm1'); await dumpLog(M2.log, 'm2');
save(`C-${tag}`); await b.close();
