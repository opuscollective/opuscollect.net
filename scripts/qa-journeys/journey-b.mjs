// Journey B: sessions without Discord. Usage: RUN=<id> node journey-b.mjs [desktop|phone] [dark|light]
import { chromium, BASE, newCtx, watch, shot, text, users, step, expect, dismissHints, dumpLog, save, rec } from './lib.mjs';
const view = process.argv[2] || 'desktop', theme = process.argv[3] || 'dark', tag = `${view}-${theme}`, J = 'B';
const b = await chromium.launch();
const U = await users(b);
const mk = async (k) => { const c = await newCtx(b, view, theme, U[k].state); const p = await c.newPage(); return { c, p, log: watch(p) }; };
const H = await mk('host'), G = await mk('guest'), T = await mk('third');
const title = `QA jam ${tag} ${Date.now().toString(36).slice(-4)}`;
const LINK = 'https://meet.example.com/qa-' + Date.now().toString(36);
let id = '';
const SH = (n, f) => step(J, `[${tag}] ${n}`, f, H.p, tag), SG = (n, f) => step(J, `[${tag}] ${n}`, f, G.p, tag), ST = (n, f) => step(J, `[${tag}] ${n}`, f, T.p, tag);
const seenIn = async (p, url, needle) => { await p.goto(BASE + url); await p.waitForTimeout(3000); await dismissHints(p); return (await text(p, 6000)).includes(needle); };

await SH('B1 host starts remote session with own link', async () => {
  await H.p.goto(BASE + '/sessions/new'); await dismissHints(H.p); await H.p.waitForTimeout(800);
  await H.p.fill('input[name=title]', title);
  // Discord off: the form asks for "Link to your call" directly (the "Use my own link" toggle only exists when Discord is on).
  if (await H.p.locator('[data-own-link]').count()) { await H.p.click('text=More options'); await H.p.click('[data-own-link]'); }
  await H.p.fill('input[name=link]', LINK);
  await shot(H.p, `B-${tag}-01-start-form`);
  await H.p.click('[data-go]'); await H.p.waitForURL(/\/sessions\/(?!new)[\w-]+$/, { timeout: 15000 });
  id = H.p.url().split('/').pop();
  const t = await text(H.p, 1500); expect(t.includes(title) && /Live/.test(t), 'session page live: ' + t.slice(0, 200));
  await shot(H.p, `B-${tag}-01b-host-session`); return '/sessions/' + id;
});
await SG('B2 guest sees it on Sessions page (/world?show=sessions)', async () => { expect(await seenIn(G.p, '/world?show=sessions', title), 'title in sessions panel'); await shot(G.p, `B-${tag}-02-guest-sessions`); });
await SG('B3 guest sees it on World (default view, live chip/pin)', async () => { await G.p.goto(BASE + '/world'); await G.p.waitForTimeout(3000); await dismissHints(G.p); const t = await text(G.p, 6000); await shot(G.p, `B-${tag}-03-guest-world`); expect(/Live/.test(t) || t.includes(title), 'a Live indicator in World'); return 'Live indicator present (remote sessions have no map pin by design)'; });
await SG('B4 guest sees it in Discover', async () => { expect(await seenIn(G.p, '/discover', title), 'title in Discover'); await shot(G.p, `B-${tag}-04-guest-discover`); });
await SG('B5 guest opens session and asks to join', async () => {
  await G.p.goto(BASE + '/sessions/' + id); await G.p.waitForTimeout(1200); await dismissHints(G.p);
  expect(!(await text(G.p, 3000)).includes(LINK), 'link must not be visible before approval');
  await G.p.locator('button:has-text("Ask to join"), a:has-text("Ask to join")').first().click(); await G.p.waitForTimeout(1500);
  const t = await text(G.p, 1500); await shot(G.p, `B-${tag}-05-guest-asked`);
  expect(/asked|waiting|Withdraw|request/i.test(t), 'asked state: ' + t.slice(0, 300));
});
await SH('B6 host sees the request and approves', async () => {
  await H.p.goto(BASE + '/sessions/' + id); await H.p.waitForTimeout(1500);
  const t = await text(H.p, 2500); expect(/Gus Guest/.test(t), 'guest name among requests: ' + t.slice(0, 300));
  await shot(H.p, `B-${tag}-06-host-requests`);
  await H.p.locator('button:has-text("Let in"), button:has-text("Approve"), button:has-text("Accept"), button:has-text("Admit")').first().click(); await H.p.waitForTimeout(1500);
  await shot(H.p, `B-${tag}-06b-host-approved`);
});
await SG('B7 guest now sees the link / Join the call', async () => {
  await G.p.goto(BASE + '/sessions/' + id); await G.p.waitForTimeout(1500);
  const t = await text(G.p, 2500); await shot(G.p, `B-${tag}-07-guest-in`);
  expect(t.includes('Join the call') || t.includes(LINK), 'Join the call / link: ' + t.slice(0, 300));
  return t.includes(LINK) ? 'link visible to approved guest' : 'Join the call button only';
});
await ST('B8 third member does not see the link on public session before approval', async () => {
  await T.p.goto(BASE + '/sessions/' + id); await T.p.waitForTimeout(1200);
  const t = await text(T.p, 3000); expect(!t.includes(LINK), 'third member must not see the link'); return 'link not exposed';
});
await SH('B9 host ends the session', async () => {
  await H.p.goto(BASE + '/sessions/' + id); await H.p.waitForTimeout(1000);
  await H.p.locator('button:has-text("End session")').first().click(); await H.p.waitForTimeout(800);
  const conf = H.p.locator('dialog[open] button:has-text("End"), button:has-text("End it"), button:has-text("Yes")'); if (await conf.count()) await conf.first().click();
  await H.p.waitForTimeout(2000); await shot(H.p, `B-${tag}-09-host-ended`);
});
await SG('B10 session disappears for guest: Sessions, World, Discover', async () => {
  const a = await seenIn(G.p, '/world?show=sessions', title), c = await seenIn(G.p, '/discover', title);
  await G.p.goto(BASE + '/sessions/' + id); await G.p.waitForTimeout(1000); const pg = await text(G.p, 600);
  await shot(G.p, `B-${tag}-10-guest-after-end`);
  expect(!a && !c, `still listed: sessions=${a} discover=${c}`);
  return 'session page now: ' + pg.slice(150, 330);
});
// invite-only
let id2 = '';
await SH('B11 host makes an invite-only session (invites nobody)', async () => {
  await H.p.goto(BASE + '/sessions/new'); await dismissHints(H.p); await H.p.waitForTimeout(800);
  await H.p.fill('input[name=title]', title + ' private');
  if (await H.p.locator('[data-own-link]').count()) { await H.p.click('text=More options'); await H.p.click('[data-own-link]'); }
  await H.p.fill('input[name=link]', LINK + '-p');
  await H.p.locator('details:has(summary:has-text("More options"))').evaluate((d) => { d.open = true; }).catch(() => {});
  await H.p.locator('label.chip:has-text("Invite only")').first().click();
  await H.p.click('[data-go]'); await H.p.waitForURL(/\/sessions\/(?!new)[\w-]+$/, { timeout: 15000 }); id2 = H.p.url().split('/').pop();
  await shot(H.p, `B-${tag}-11-private-host`); return '/sessions/' + id2;
});
await ST('B12 invite-only session is 404 for a third member, absent from lists', async () => {
  const r = await T.p.goto(BASE + '/sessions/' + id2); await T.p.waitForTimeout(800); await shot(T.p, `B-${tag}-12-private-third`);
  const inList = (await seenIn(T.p, '/world?show=sessions', title + ' private')) || (await seenIn(T.p, '/discover', title + ' private'));
  const api = await T.c.request.get(BASE + '/api/sessions/' + id2);
  expect(r.status() === 404, 'page status ' + r.status()); expect(!inList, 'listed for third member');
  return `page 404, list absent, api ${api.status()}`;
});
await SH('B13 cleanup: end private session', async () => { await H.p.goto(BASE + '/sessions/' + id2); await H.p.locator('button:has-text("End session")').first().click(); await H.p.waitForTimeout(800); const conf = H.p.locator('dialog[open] button:has-text("End"), button:has-text("End it"), button:has-text("Yes")'); if (await conf.count()) await conf.first().click(); await H.p.waitForTimeout(1500); });
for (const [k, x] of [['host', H], ['guest', G], ['third', T]]) await dumpLog(x.log, k);
save(`B-${tag}`); await b.close();
