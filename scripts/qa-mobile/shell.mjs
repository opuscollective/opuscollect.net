// The phone shell in a real browser (Bogo 2026-12-25): five places with your own picture as the last, one tap from
// anywhere; bars, player and page never overlap or run off the side; the glass holds in every setting. Chromium, emulated
// phones. BASE, STATE (a signed-in storage state whose member has a published profile). About a minute.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://localhost:8787', STATE = process.env.STATE || '/tmp/qa/bogo-fixture.json';
let pass = 0; const bad = [];
const ok = (name, v, more = '') => { if (v) pass++; else { bad.push(name); console.log('FAIL', name, more); } };
const b = await chromium.launch();
async function at(url, o = {}) {
  const c = await b.newContext({ baseURL: BASE, storageState: STATE, viewport: { width: o.w ?? 390, height: o.h ?? 844 }, isMobile: true, hasTouch: true, colorScheme: o.theme ?? 'dark', reducedMotion: o.reduced ? 'reduce' : 'no-preference' });
  await c.addInitScript((t) => { try { localStorage.setItem('opus.theme', t); } catch { /* private */ } }, o.theme ?? 'dark');
  // The welcome tour covers the page on purpose; each page here is one where a tip has only just been shown.
  await c.addInitScript(() => { try { localStorage.setItem('opus.guide.v1', JSON.stringify({ seen: {}, shown: [Date.now()], first: Date.now(), views: {} })); } catch { /* private */ } });
  const p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', (e) => ok('no page error on ' + url, false, e.message));
  await p.goto(url); await p.waitForTimeout(700);
  return { c, p };
}
const lit = (p) => p.evaluate(() => [...document.querySelectorAll('#app-rail [aria-current]')].filter((e) => e.offsetWidth).map((e) => e.dataset.go || e.className).join());
const only = process.argv[2], jobs = []; // an argument runs the checks whose text holds it

// Every main screen at six widths: nothing wider than the screen, five places, a 44px target each.
const PAGES = ['/account/world', '/search', '/world', '/world?show=sessions', '/me', '/sounds', '/account', '/account/yours', '/messages', '/network', '/works/mine', '/account/profile', '/account/availability', '/sounds/new', '/sessions/new'];
for (const [w, h] of [[320, 568], [375, 667], [390, 844], [393, 852], [414, 896], [430, 932]]) jobs.push(async () => {
  const { c, p } = await at(PAGES[0], { w, h, theme: w === 375 || w === 414 ? 'light' : 'dark' });
  for (const u of PAGES) {
    await p.goto(u); await p.waitForTimeout(250);
    const m = await p.evaluate(() => {
      const rail = document.querySelector('#app-rail'), r = rail?.getBoundingClientRect(), plus = document.querySelector('.qplus')?.getBoundingClientRect();
      const tabs = [...document.querySelectorAll('#app-rail .rail__i')].filter((e) => e.offsetWidth).map((e) => e.getBoundingClientRect());
      const top = [...document.querySelectorAll('.mtop > *')].filter((e) => e.offsetWidth && !e.matches('.is-quiet')).map((e) => e.getBoundingClientRect());
      return { over: document.documentElement.scrollWidth - innerWidth, rail: r && r.height > 0, tabs: tabs.length, small: tabs.filter((t) => t.width < 44 || t.height < 42).length, gap: plus && r ? plus.left - r.right : 0, right: plus ? innerWidth - plus.right : 0, foot: r ? innerHeight - r.bottom : 0,
        bars: top.some((a, i) => top.some((z, j) => j > i && a.right > z.left + 1 && z.right > a.left + 1)) };
    });
    const at = u + ' at ' + w;
    ok('nothing runs off the side: ' + at, m.over <= 0, m.over);
    if (!m.rail) { ok('a bar: ' + at, u === '/messages'); continue; }
    ok('five places, each a real target: ' + at, m.tabs === 5 && !m.small, JSON.stringify(m));
    ok('bar and plus stand apart, inside the screen: ' + at, m.gap >= 6 && m.right >= 8 && m.foot >= 8, JSON.stringify(m));
    ok('the top bar’s parts never meet: ' + at, !m.bars);
  }
  await c.close();
});
// Your picture: there at first paint, one tap from every tab, lit when you are there, and no page behind it.
jobs.push(async () => {
  const { c, p } = await at('/account/world');
  ok('the picture is the member’s own', await p.locator('#app-rail .rail__me .rail__face').evaluate((e) => getComputedStyle(e).backgroundImage.includes('/media/') || !!e.querySelector('img')));
  for (const u of ['/account/world', '/search', '/world', '/sounds', '/account/availability']) {
    await p.goto(u); await p.waitForTimeout(400);
    await p.locator('#app-rail .rail__me').tap(); await p.waitForURL((x) => /^\/[a-z0-9-]+$/.test(x.pathname) && !['/world', '/search', '/sounds'].includes(x.pathname)); await p.waitForTimeout(400);
    ok('one tap to your profile from ' + u, await p.locator('.pf-hd').isVisible() && (await lit(p)) === 'me', await lit(p));
  }
  ok('your profile is a tab: Settings, no Back', await p.locator('.mtop__set').isVisible() && !(await p.locator('.mtop__back').isVisible()));
  ok('no Founder label, no gold', !/^Founder/.test(await p.locator('.pf-hd__what').innerText()) && !(await p.locator('.is-founder, .fmark').count()));
  await p.goto('/sounds'); await p.waitForTimeout(500);
  ok('Sounds belongs to Search on a phone', (await lit(p)) === 'search', await lit(p));
  await p.goto('/world'); await p.waitForTimeout(500);
  ok('no fade is drawn over World', await p.evaluate(() => ['::before', '::after'].every((q) => getComputedStyle(document.body, q).content === 'none')));
  await p.goto('/me'); await p.waitForTimeout(500);
  await p.locator('.mtop__set').tap(); await p.waitForURL('**/account'); await p.waitForTimeout(400);
  ok('Settings belongs to you, and has a way back', (await lit(p)) === 'me' && await p.locator('.mtop__back').isVisible());
  await p.locator('.mtop__back').tap(); await p.waitForTimeout(700);
  ok('Back returns to the profile', await p.locator('.pf-hd').isVisible());
  await c.close();
});
// Slide along the bar: the glass follows, and letting go opens the place once.
jobs.push(async () => {
  const { c, p } = await at('/account/world');
  const s = await c.newCDPSession(p), box = await p.locator('#app-rail').boundingBox(), y = box.y + box.height / 2, x0 = box.x + 30, x1 = box.x + box.width - 30;
  const touch = (type, x) => s.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await touch('touchStart', x0); for (let i = 1; i <= 12; i++) { await touch('touchMove', x0 + ((x1 - x0) * i) / 12); await p.waitForTimeout(16); }
  ok('the glass is picked up', await p.locator('#app-rail').evaluate((e) => e.classList.contains('is-drag')));
  await touch('touchEnd'); await p.waitForTimeout(1200);
  ok('letting go on your picture opens your profile', await p.locator('.pf-hd').isVisible(), p.url());
  await c.close();
});
// Sound carries on through the tabs, and the player stands clear of the bar.
jobs.push(async () => {
  const { c, p } = await at('/account/world');
  await p.locator('[data-fa-play]:visible').nth(1).tap(); await p.waitForTimeout(600);
  await p.locator('#app-rail [data-go="search"], #app-rail a[href="/search"]').first().tap(); await p.waitForTimeout(900);
  const m = await p.evaluate(() => { const d = document.querySelector('.pdock'), r = d.getBoundingClientRect(), t = document.querySelector('#app-rail').getBoundingClientRect(); return { shown: !d.hidden, state: d.dataset.state, gap: t.top - r.bottom, left: r.left, right: innerWidth - r.right }; });
  ok('the sound plays on in the next place', m.shown && m.state === 'playing', JSON.stringify(m));
  ok('the player stands on the bar, inside the screen', m.gap >= 4 && m.gap <= 16 && m.left >= 8 && m.right >= 8, JSON.stringify(m));
  await c.close();
});
// A tab keeps its place.
jobs.push(async () => {
  const { c, p } = await at('/account/world');
  await p.evaluate(() => scrollTo(0, 900)); await p.waitForTimeout(200);
  await p.locator('#app-rail .rail__me').tap(); await p.waitForTimeout(1000);
  await p.locator('#app-rail a.rail__i:visible').first().tap(); await p.waitForTimeout(1200);
  ok('Home is where it was left', Math.abs(await p.evaluate(() => scrollY) - 900) < 60, await p.evaluate(() => scrollY));
  await c.close();
});
// The material: no live blur in the page, a sheet frosted only at rest, and solid ground for those who ask for it.
jobs.push(async () => {
  const { c, p } = await at('/account/world');
  for (const u of ['/account/world', '/me', '/account/yours']) {
    await p.goto(u); await p.waitForTimeout(900);
    ok('nothing in the page is blurred live: ' + u, ...await p.evaluate(() => { const l = [...document.querySelectorAll('main *')].filter((e) => e.getClientRects().length && ['', '::before', '::after'].some((q) => /blur/.test(getComputedStyle(e, q || null).filter))).map((e) => e.tagName + '.' + e.className); return [!l.length, l.slice(0, 5).join(' | ')]; }));
  }
  ok('the page’s light is a picture already soft', await p.locator('.hj-amb i.is-on, .atmos i').first().evaluate((e) => e.style.backgroundImage.includes('data:image/png')));
  const fx = (q) => p.evaluate((s) => { const e = document.querySelector(s); return getComputedStyle(e).backdropFilter; }, q);
  await p.goto('/account'); await p.waitForTimeout(600); await p.locator('main [data-qa-edit]').tap(); await p.waitForTimeout(900);
  ok('a sheet at rest is frosted', /blur/.test(await fx('dialog.sheet[open]')));
  await c.close();
});
jobs.push(async () => {
  const { c, p } = await at('/me');
  const s = await c.newCDPSession(p);
  await s.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] }); await p.waitForTimeout(200);
  const bg = await p.evaluate(() => getComputedStyle(document.querySelector('#app-rail'), '::before').backgroundColor);
  ok('less transparency: the bar is solid', !/\/ 0?\.\d/.test(bg) && !/rgba\(.*0\.\d+\)/.test(bg), bg);
  await c.close();
});
jobs.push(async () => {
  const { c, p } = await at('/me', { reduced: true });
  await p.locator('#app-rail a.rail__i:visible').first().tap(); await p.waitForTimeout(700);
  ok('with less motion a tab still opens', new URL(p.url()).pathname === '/account/world');
  await c.close();
});
if (only) jobs.splice(0, jobs.length, ...jobs.filter((j) => j.toString().includes(only)));
await Promise.all([0, 1, 2, 3].map(async () => { for (let j; (j = jobs.shift());) await j().catch((e) => ok('ran to the end', false, e.message.slice(0, 200))); }));
await b.close();
console.log(pass + ' passed, ' + bad.length + ' failed'); process.exit(bad.length ? 1 : 0);
