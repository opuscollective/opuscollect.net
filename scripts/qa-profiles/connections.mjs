/**
 * Connections from the profile (local only): the owner's list, search, requests in and out, a hidden number, and what a
 * visitor gets. Puts its own requests into the local database and takes them out again. Run after seed.sh, identity.py
 * and login.mjs:  W=390 node scripts/qa-profiles/connections.mjs   (optional SHOT=dir)
 */
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://localhost:4321', W = Number(process.env.W || 390), SHOT = process.env.SHOT;
if (!/localhost|127\.0\.0\.1/.test(BASE)) throw new Error('Local only.');
const sql = (s) => execFileSync('npx', ['wrangler', 'd1', 'execute', 'opus-db', '--local', '--command', s], { stdio: 'pipe' });
const me = 'qa-u-bogo-fixture', row = (id, a, b, m = '') => `('${id}','qa-u-${a}','qa-u-${b}','${m}','pending',${Date.now()})`;
const clean = "DELETE FROM connections WHERE id LIKE 'qa-cx-%'; DELETE FROM notifications WHERE ref_id LIKE 'qa-cx-%';";
sql(clean + `INSERT INTO connections (id, requester_id, addressee_id, message, status, created_at) VALUES ${row('qa-cx-1', 'one-test', 'bogo-fixture', 'Loved Magnolia Hours. <b>Session</b> soon?')},${row('qa-cx-2', 'new-test', 'bogo-fixture')},${row('qa-cx-3', 'bogo-fixture', 'long-test')},${row('qa-cx-4', 'bare-test', 'bogo-fixture')};`);
let ok = 0, bad = 0; const t = (n, p, x = '') => { p ? ok++ : bad++; if (!p) console.log('FAIL', W, n, x); };
const b = await chromium.launch(), phone = W < 700, errs = [];
const open = async (who) => { const c = await b.newContext({ storageState: `/tmp/qa/${who}.json`, viewport: { width: W, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, colorScheme: 'light', deviceScaleFactor: SHOT ? 2 : 1 }); await c.addInitScript(() => localStorage.setItem('opus.theme', 'light')); await c.route('**/api/guide', (r) => r.abort()); const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); return p; };
const vis = (p, v) => p.evaluate((v) => fetch('/api/profile/identity', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ vis: { connections: v } }) }).then((r) => r.status), v);
const D = '[data-people-dlg]', C = D + ' [data-ppl-p="connections"]', rows = (p) => p.locator(C + ' [data-ppl-l] > li[data-id]'), stat = '.pf-hd__conn [data-people="connections"]';
const shot = async (p, n) => { if (SHOT) { await p.waitForTimeout(450); await p.screenshot({ path: `${SHOT}/${n}-${W}.png` }); } };
const p = await open('bogo-fixture');
try {
  await p.goto(BASE + '/bogo-fixture'); await p.waitForTimeout(400);
  const n0 = Number(await p.getAttribute(stat, 'data-n'));
  await p.click(stat); await rows(p).first().waitFor();
  t('every connection listed', (await rows(p).count()) === n0, await rows(p).count());
  t('three tabs', /^Followers\S*\|Following\S*\|Connections\S*$/.test((await p.locator(D + ' [role="tab"]').allTextContents()).join('|')), await p.locator(D + ' [role="tab"]').allTextContents());
  t('three views of connections', (await p.locator(D + ' [data-ppl-v]').allTextContents()).map((x) => x.trim()).join('|') === 'All|Requests3|Sent', await p.locator(D + ' [data-ppl-v]').allTextContents());
  t('no sideways overflow', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('[data-ppl-p]')].every((x) => x.scrollWidth <= x.clientWidth + 1)));
  await shot(p, 'all');
  await p.fill(C + ' [data-ppl-q]', 'keisha'); t('search', (await rows(p).count()) === 1);
  await p.fill(C + ' [data-ppl-q]', 'zzzz'); t('search finds nobody', /Nobody matches/.test(await p.textContent(C + ' [data-ppl-s]')));

  await p.click(D + ' [data-ppl-v="requests"]'); t('requests listed', (await rows(p).count()) === 3);
  t('a message is words, not markup', (await p.locator(D + ' .ppl__msg b').count()) === 0 && /<b>Session/.test(await p.textContent(D + ' .ppl__msg')));
  await shot(p, 'requests');
  await rows(p).filter({ hasText: 'Odessa' }).locator('[data-ppl-act="accept"]').click(); await p.waitForFunction(() => document.querySelectorAll('[data-ppl-p="connections"] li[data-id]').length === 2);
  t('accepting raises the number', Number(await p.getAttribute(stat, 'data-n')) === n0 + 1);
  // Answered on another device first: the sheet says so and shows how it stands.
  const li = rows(p).last(), id = await li.getAttribute('data-id');
  await p.evaluate((id) => fetch('/api/connections/' + id, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"action":"decline"}' }), id);
  await li.locator('[data-ppl-act="accept"]').click(); await p.waitForFunction(() => document.querySelectorAll('[data-ppl-p="connections"] li[data-id]').length === 1);
  t('a stale request is not accepted', Number(await p.getAttribute(stat, 'data-n')) === n0 + 1);
  await rows(p).first().locator('[data-ppl-act="decline"]').click(); await p.waitForFunction(() => /No requests waiting/.test(document.querySelector('[data-ppl-p="connections"] [data-ppl-s]').textContent));
  await p.click(D + ' [data-ppl-v="sent"]'); t('sent listed', (await rows(p).count()) === 1);
  await rows(p).first().locator('[data-ppl-act="withdraw"]').click(); await p.waitForFunction(() => /No requests sent/.test(document.querySelector('[data-ppl-p="connections"] [data-ppl-s]').textContent)); t('sent cancelled', true);

  await p.click(D + ' [data-ppl-v="connections"]');
  await rows(p).filter({ hasText: 'Odessa' }).locator('[data-ppl-act="remove"]').click();
  await p.locator('dialog.sheet[open] [data-no]').click(); await p.waitForTimeout(400); t('keeping them keeps them', (await rows(p).count()) === n0 + 1);
  await rows(p).filter({ hasText: 'Odessa' }).locator('[data-ppl-act="remove"]').click();
  await p.locator('dialog.sheet[open] [data-yes]').click(); await p.waitForFunction((n) => document.querySelectorAll('[data-ppl-p="connections"] li[data-id]').length === n, n0);
  t('removing lowers the number', Number(await p.getAttribute(stat, 'data-n')) === n0); t('the sheet is still open', await p.locator(D).evaluate((d) => d.open));
  await p.reload(); await p.waitForTimeout(400); t('the number is the server’s', Number(await p.getAttribute(stat, 'data-n')) === n0);

  await p.click(stat); await rows(p).first().waitFor(); await p.waitForTimeout(500); await p.goBack(); await p.waitForTimeout(700);
  t('Back closes the sheet', !(await p.locator(D).evaluate((d) => d.open)) && p.url().endsWith('/bogo-fixture'), p.url());
  await p.click(stat); await rows(p).first().waitFor(); await rows(p).first().locator('[data-ppl-act="message"]').click(); await p.waitForTimeout(1200);
  t('Message opens the conversation', /\/messages/.test(p.url()), p.url());

  // Hidden from everyone: still there for the owner, gone for a visitor.
  t('hide', (await vis(p, 'me')) === 200);
  await p.goto(BASE + '/bogo-fixture'); await p.waitForTimeout(400);
  t('owner keeps the number, marked', /only you see this/.test(await p.getAttribute(stat, 'aria-label')) && (await p.locator(stat + ' .pf-hd__lock').count()) === 1);
  await shot(p, 'hidden');
  await p.click(stat); await rows(p).first().waitFor(); t('owner still manages', (await rows(p).count()) === n0);
  const v = await open('writer-test'); await v.goto(BASE + '/bogo-fixture'); await v.waitForTimeout(400);
  t('visitor gets no number', (await v.locator(stat).count()) === 0);
  const api = (q) => v.evaluate((q) => fetch('/api/profile/people?' + q).then(async (r) => ({ s: r.status, j: await r.json() })), q);
  t('nor the list, searched or not', (await api('handle=bogo-fixture&list=connections')).s === 403 && (await api('handle=bogo-fixture&list=connections&q=k')).s === 403);
  t('mutuals follow the same choice', (await v.locator('[data-people="mutuals"]').count()) === 0 && (await api('handle=bogo-fixture&list=mutuals')).s === 403);
  await p.goto(BASE + '/bogo-fixture?as=visitor'); t('the owner’s visitor preview hides it too', (await p.locator(stat).count()) === 0);
  await vis(p, 'all');

  await v.goto(BASE + '/bogo-fixture'); await v.waitForTimeout(400); await v.click(stat); await v.locator(C + ' li .person').first().waitFor(); await v.waitForTimeout(400);
  t('visitor: All and Mutual, no actions', (await v.locator(D + ' [data-ppl-v]').allTextContents()).map((x) => x.trim()).join('|') === 'All|Mutual' && (await v.locator(D + ' [data-ppl-act]').count()) === 0);
  await shot(v, 'visitor');
  await v.fill(C + ' [data-ppl-q]', 'mina'); await v.waitForTimeout(700); t('visitor search', (await v.locator(C + ' li').count()) === 1);
  t('search signs are plain letters', (await api('handle=bogo-fixture&list=connections&q=%25')).j.people.length === 0 && (await api("handle=bogo-fixture&list=connections&q=' OR 1=1")).j.people.length === 0);
  await v.click(D + ' [data-ppl-v="mutuals"]'); await v.waitForTimeout(500); t('mutual tab', (await v.locator(C + ' li .person').count()) === 3, await v.locator(C + ' li').count());

  await p.goto(BASE + '/me#requests'); await p.waitForTimeout(900);
  t('a link opens requests', await p.locator(D).evaluate((d) => d.open) && (await p.getAttribute(D + ' [data-ppl-v="requests"]', 'aria-pressed')) === 'true');
  await p.goto(BASE + '/bogo-fixture#connections'); await p.reload(); await p.waitForTimeout(700); 
  for (const u of ['/network', '/network?tab=requests', '/network?tab=sent', '/network?tab=online']) t('still works ' + u, (await p.goto(BASE + u)).status() === 200);
  t('no page errors', !errs.length, errs);
} finally { await vis(p, 'all').catch(() => {}); await b.close(); sql(clean); }
console.log(`${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
