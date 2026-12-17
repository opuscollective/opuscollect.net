// Material playground check: every direction, theme, state and width; navigation, controls, sheet, confirmation, player.
// Run against a local dev server: BASE=http://localhost:4321 node scripts/qa-materials/verify.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://localhost:4321';
let pass = 0; const fails = [];
const ok = (c, m) => { if (c) pass++; else fails.push(m); };
const b = await chromium.launch();
const SCREENS = ['home', 'discover', 'world', 'sounds', 'sessions'];
for (const m of ['liquid', 'obsidian', 'opus']) for (const t of ['dark', 'light']) for (const s of ['full', 'sparse']) for (const w of [320, 393, 768, 1440]) {
  const tag = [m, t, s, w].join(' ');
  const pg = await b.newPage({ viewport: { width: w, height: w > 900 ? 900 : 852 }, reducedMotion: 'reduce' });
  const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
  await pg.goto(BASE + '/lab/materials?m=' + m + '&t=' + t + '&s=' + s, { waitUntil: 'domcontentloaded' });
  await pg.waitForTimeout(150);
  for (const name of SCREENS) {
    await pg.click('.mt-nav a[data-go="' + name + '"]');
    await pg.waitForTimeout(200);
    const r = await pg.evaluate((name) => {
      const root = document.querySelector('.mt'), sc = root.querySelector('[data-scroll]'), cur = root.querySelector('.mt-screen:not([hidden])');
      const a = root.querySelector('.mt-nav a[aria-current="page"]'), ind = root.querySelector('.mt-nav__ind').getBoundingClientRect(), ar = a.getBoundingClientRect();
      const app = root.querySelector('[data-app]').getBoundingClientRect();
      let small = '', out = '';
      for (const el of cur.querySelectorAll('*')) {
        if (!el.offsetParent) continue; const cs = getComputedStyle(el);
        const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        if (own && parseFloat(cs.fontSize) < 13 && !el.closest('.mt-ex, .mt-live')) small = el.className + ' ' + cs.fontSize;
        const q = el.getBoundingClientRect();
        if (q.width && (q.right > app.right + 1 || q.left < app.left - 1) && !el.closest('.mt-shelf, .mt-ppl, .mt-chips, .mt-globe')) out = el.className || el.tagName;
      }
      return { shown: cur.dataset.screen === name, over: sc.scrollWidth - sc.clientWidth, ind: Math.abs(ind.left - ar.left) < 2 && Math.abs(ind.top - ar.top) < 2, small, out, one: root.querySelectorAll('.mt-screen:not([hidden])').length };
    }, name);
    ok(r.shown && r.one === 1, tag + ' ' + name + ': screen not shown alone');
    ok(r.over <= 0, tag + ' ' + name + ': sideways overflow ' + r.over);
    ok(r.ind, tag + ' ' + name + ': indicator not on the current item');
    ok(!r.small, tag + ' ' + name + ': type under 13px: ' + r.small);
    ok(!r.out, tag + ' ' + name + ': outside the frame: ' + r.out);
  }
  // controls on Sessions
  const tog = pg.locator('.mt-screen[data-screen="sessions"] .mt-tog').first();
  const before = await tog.getAttribute('aria-checked'); await tog.click(); ok((await tog.getAttribute('aria-checked')) !== before, tag + ': toggle');
  await pg.locator('.mt-screen[data-screen="sessions"] [data-seg] button').nth(1).click();
  ok((await pg.locator('.mt-screen[data-screen="sessions"] [data-seg] button').nth(1).getAttribute('aria-pressed')) === 'true', tag + ': segmented');
  // sheet: open, Escape, open, Save confirms and closes
  await pg.click('[data-sheet-open]'); ok(await pg.locator('.mt-app.has-sheet').count() === 1, tag + ': sheet opens');
  await pg.keyboard.press('Escape'); ok(await pg.locator('.mt-app.has-sheet').count() === 0, tag + ': Escape closes');
  await pg.click('[data-sheet-open]'); await pg.waitForTimeout(550); await pg.click('.mt-sheet [data-confirm]'); await pg.waitForTimeout(900);
  ok(await pg.locator('.mt-ok.is-on').count() === 1 && await pg.locator('.mt-app.has-sheet').count() === 0, tag + ': Save confirms once and closes');
  if (s === 'full') {
    await pg.click('.mt-nav a[data-go="sounds"]');
    const plays = pg.locator('.mt-screen[data-screen="sounds"] [data-play]');
    await plays.nth(0).click(); await pg.waitForTimeout(250); await plays.nth(1).click(); await pg.waitForTimeout(250);
    ok(await pg.locator('[data-snd].is-playing').count() === 1, tag + ': one sound at a time');
    await pg.click('.mt-nav a[data-go="home"]'); await pg.waitForTimeout(80);
    ok(await pg.locator('[data-snd].is-playing').count() === 0, tag + ': leaving the screen stops playback');
    await pg.locator('.mt-tile').nth(2).click(); await pg.waitForTimeout(80);
    ok((await pg.locator('[data-now-t]').textContent()) === (await pg.locator('.mt-tile').nth(2).getAttribute('data-t')), tag + ': tile selects');
    ok(await pg.locator('[data-now] [data-play]:not([hidden])').count() === 1, tag + ': a sound tile offers play');
  } else {
    ok(await pg.locator('.mt-screen[data-screen="home"] [data-when="full"]:visible').count() === 0, tag + ': sparse hides populated blocks');
  }
  ok(errs.length === 0, tag + ': page errors ' + errs.join(' | '));
  await pg.close();
}
// production answers 404 is covered by tests/private-access.test.ts (labOpen)
await b.close();
console.log(pass + ' pass, ' + fails.length + ' FAIL'); for (const f of fails.slice(0, 40)) console.log(' - ' + f);
process.exit(fails.length ? 1 : 0);
