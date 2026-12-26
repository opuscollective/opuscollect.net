/** The profile header (docs/profile-header.md) on the built site: `npm run build && npx wrangler dev --port 8787`, then
 *  STATE=<owner storage state> OTHER=<another member's> node scripts/qa-mobile/profile-top.mjs. Local fixtures only
 *  (scripts/qa-profiles/seed.sh). Changes the owner's availability and puts it back. */
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.env.BASE || 'http://localhost:8787', me = process.env.ME || 'bogo-fixture';
let good = 0, bad = 0;
const ok = (n, c, x = '') => { if (c) good++; else { bad++; console.log('FAIL', n, x); } };
const b = await chromium.launch();
const open = async (w, theme, state) => {
  const c = await b.newContext({ baseURL: base, storageState: state, viewport: { width: w, height: w < 700 ? 844 : 900 }, isMobile: w < 700, hasTouch: w < 700, colorScheme: theme });
  await c.addInitScript((t) => localStorage.setItem('opus.theme', t), theme);
  const p = await c.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(String(e)));
  await p.route('**/api/guide*', (r) => r.abort());
  return p;
};
const measure = () => {
  const r = (q) => document.querySelector(q)?.getBoundingClientRect(), av = r('.pf-hd__av'), nm = r('.pf-hd__id'), bn = r('.pf-bn'), els = [...document.querySelectorAll('.pf-hd__act > *, .pf-hd__more summary, .pf-hd__av, .pf-hd__id, .pf-hd__conn, .pf-st')], hits = els.map((e) => e.getBoundingClientRect());
  const over = (a, c) => Math.min(a.right, c.right) - Math.max(a.left, c.left) > 1 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 1;
  return { wide: document.documentElement.scrollWidth - innerWidth, beside: nm.left >= av.right && Math.abs((nm.top + nm.bottom) / 2 - (av.top + av.bottom) / 2) < av.height / 2, full: !bn || (bn.left <= (innerWidth > 960 ? 0 : 1) && bn.right >= innerWidth - 1), top: !bn || bn.top <= 0.5, clash: hits.some((h, i) => hits.some((k, j) => j > i && !els[i].contains(els[j]) && !els[j].contains(els[i]) && over(h, k))), off: hits.some((h) => h.right > innerWidth + 1 || h.left < -1) };
};
const jobs = [];
for (const theme of (process.env.THEME || 'dark,light').split(',')) for (const w of [320, 360, 390, 430, 768, 1024, 1440, 1920]) jobs.push(async () => {
  const p = await open(w, theme, process.env.STATE);
  for (const u of ['/' + me, '/producer-test', '/long-test', '/new-test', '/lens-test', '/' + me + '?embed=1']) {
    await p.goto('/' === u ? u : u); await p.waitForTimeout(250); const m = await p.evaluate(measure), at = `${u} ${w} ${theme}`;
    ok(at + ': no sideways scroll', m.wide <= 0, m.wide); ok(at + ': the name beside the picture', m.beside); ok(at + ': edge to edge', m.full && m.top); ok(at + ': nothing overlaps', !m.clash); ok(at + ': nothing off the screen', !m.off);
  }
  ok(`${w} ${theme}: no script errors`, !p.errs.length, p.errs[0]); await p.context().close();
});
while (jobs.length) await Promise.all(jobs.splice(0, 4).map((f) => f()));

{ // What the controls do.
  const p = await open(390, 'dark', process.env.STATE); await p.goto('/' + me); await p.waitForTimeout(500);
  const before = await p.evaluate(async () => (await (await fetch('/api/availability')).json()).availability);
  await p.locator('.pf-st > summary').click(); ok('the status menu opens', await p.locator('.pf-st > .menu').isVisible());
  const box = await p.locator('.pf-st > .menu').boundingBox(); ok('and stays on the screen', box && box.x >= 0 && box.x + box.width <= 390, JSON.stringify(box));
  await p.locator('[data-avail-set="inquiry"]').click(); await p.waitForFunction(() => document.querySelector('[data-avail-label]').textContent === 'By inquiry', null, { timeout: 5000 }).catch(() => {});
  const after = await p.evaluate(async () => (await (await fetch('/api/availability')).json()).availability);
  ok('the status is kept by the server', after.status === 'inquiry', after.status);
  ok('and nothing else about their hours changed', JSON.stringify({ ...after, status: 0, updatedAt: 0 }) === JSON.stringify({ ...before, status: 0, updatedAt: 0 }));
  await p.evaluate((d) => fetch('/api/availability', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(d) }), before);
  await p.reload(); await p.waitForTimeout(400); ok('put back', (await p.locator('[data-avail-label]').innerText()) !== 'By inquiry');
  await p.locator('.pf-hd__conn button', { hasText: 'Work' }).click(); await p.waitForTimeout(300);
  ok('Works opens the Works tab', (await p.locator('button[data-tab="works"]').getAttribute('aria-selected')) === 'true');
  ok('the four numbers, in order', /Works?[\s\S]*Followers?[\s\S]*Following[\s\S]*Connections?/.test(await p.locator('.pf-hd__conn').innerText()));
  await p.evaluate(() => scrollTo({ top: 600, behavior: 'instant' })); await p.waitForTimeout(300); ok('the page dissolves behind the controls once the picture has gone', await p.evaluate(() => document.querySelector('.op').classList.contains('is-past')));
  await p.context().close();
}
if (process.env.OTHER) {
  const p = await open(390, 'light', process.env.OTHER); await p.goto('/' + me); await p.waitForTimeout(400);
  ok('a visitor cannot change it', !(await p.locator('[data-avail-set]').count()));
  const ask = p.locator('button.pf-st'); if (await ask.count()) { await ask.click(); await p.waitForTimeout(500); ok('a visitor asks from it', await p.locator('#rq-sheet').evaluate((d) => d.open)); }
  await p.context().close();
}
{ // People are circles; works are squares with, at most, softened corners.
  const p = await open(390, 'dark', process.env.STATE);
  for (const u of ['/' + me, '/producer-test', '/account/world', '/search', '/network']) {
    await p.goto(u); await p.waitForTimeout(900);
    const odd = await p.evaluate(() => {
      const round = (e) => { const s = getComputedStyle(e).borderTopLeftRadius; return s.endsWith('%') ? parseFloat(s) >= 50 : parseFloat(s) >= e.offsetWidth / 2; };
      const seen = (q) => [...document.querySelectorAll(q)].filter((e) => e.offsetWidth);
      return [...seen('.pf-hd__av, .person__pic, .ptr__pic, .dv-ppl__ph, .cl-m__ph').filter((e) => !round(e)), ...seen('.pf-art, .dx-t__pic, .ft__art').filter(round)].map((e) => e.className);
    });
    ok(u + ': people round, works square', !odd.length, odd.join(', '));
  }
  await p.context().close();
}
await b.close(); console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
