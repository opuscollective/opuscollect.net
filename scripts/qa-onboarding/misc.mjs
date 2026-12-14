// A member's own invitations (/account/invite), and Future privacy: a planned release is in its owner's Future only.
import fs from 'node:fs';
import { chromium, BASE, ADMIN, OUT, check, shot, watch, failures, newCtx, resetLimits } from './lib.mjs';
resetLimits();
const who = JSON.parse(fs.readFileSync(OUT + '/new.json'));
const PW = 'correct horse battery';
const b = await chromium.launch();
const login = async (ctx, email, password) => (await ctx.request.post(BASE + '/api/auth/login', { data: { email, password }, headers: { origin: BASE } })).status();
const post = async (ctx, path, data) => { const r = await ctx.request.post(BASE + path, { data, headers: { origin: BASE } }); return { status: r.status(), ...(await r.json().catch(() => ({}))) }; };
const c = await newCtx(b, process.env.PHONE === '1'); await login(c, who.email, who.password); const p = await c.newPage(); watch(p, 'misc');
await p.goto(BASE + '/account/invite'); await shot(p, 'member-invite');
const left0 = (await p.locator('main').innerText()).match(/(\d) of 3/)?.[1];
if (await p.isVisible('[data-make]')) {
  await p.click('[data-make]');
  // Two real outcomes, whichever comes first: the "Copy this link" sheet (no clipboard, as on a headless phone) or the reloaded list.
  await p.waitForFunction(() => document.querySelector('dialog.sheet[open]') || document.querySelector('[data-copy]'), null, { timeout: 10000 });
  if (await p.locator('dialog.sheet[open]').count()) await p.locator('dialog.sheet[open] .sheet__foot button').last().click();
  await p.waitForSelector('[data-copy]', { timeout: 10000 }).catch(() => {});
}
const t = await p.locator('main').innerText();
check(/\/invite\//.test(t) || (await p.locator('[data-copy]').count()) > 0, 'member makes an invitation link', 'left before: ' + left0);
// Future privacy
const title = 'Planned ' + Date.now().toString(36).slice(-4);
const d = new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10);
const r = await post(c, '/api/releases', { quick: true, title, role: 'primary-artist', kind: 'single', releaseDate: d });
check(r.status === 200, 'planned release created', r.error);
await p.goto(BASE + '/future'); await shot(p, 'future-owner');
check((await p.locator('main').innerText()).includes(title), 'owner sees the planned release in Future');
const o = await newCtx(b); await login(o, ADMIN, PW); const op = await o.newPage();
await op.goto(BASE + '/future');
check(!(await op.locator('main').innerText()).includes(title), 'another member does not see it');
const rr = await o.request.get(BASE + '/r/' + r.id);
check(rr.status() === 404, 'its page is 404 for another member', String(rr.status()));
await post(c, '/api/releases/' + r.id, { action: 'delete' });
await b.close();
process.exit(failures() ? 1 : 0);
