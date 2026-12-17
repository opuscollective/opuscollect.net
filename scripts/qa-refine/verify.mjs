// Interaction and layout checks for /lab/refine. Usage: BASE=http://localhost:4321 node scripts/qa-refine/verify.mjs [--shots]
import { createRequire } from 'module';
import { mkdirSync } from 'fs';
const { chromium } = createRequire('/home/user/opuscollect.net/scripts/qa-profiles/login.mjs')('playwright');
const BASE = process.env.BASE || 'http://localhost:4321';
const SHOTS = process.argv.includes('--shots');
const OUT = '/mnt/project-files/refine-playground-2026-12-17/';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const b = await chromium.launch();
const errors = [];
async function page(w, h, q = '', opts = {}) {
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: opts.dpr || 1, hasTouch: !!opts.touch, isMobile: !!opts.touch });
  const p = await c.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(BASE + '/lab/refine' + q, { waitUntil: 'networkidle' });
  await p.evaluate(() => document.fonts.ready);
  return { p, c };
}
const lum = (hex) => { const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * bl; };
const cr = (a, c) => { const [x, y] = [lum(a), lum(c)].sort((m, n) => n - m); return (x + .05) / (y + .05); };

// ---- desktop interactions
{
  const { p, c } = await page(1440, 1000, '?t=light');
  const trig = p.locator('#d-month');
  ok(await trig.getAttribute('aria-haspopup') === 'listbox', 'trigger aria-haspopup');
  ok(await trig.getAttribute('aria-expanded') === 'false', 'collapsed at rest');
  await trig.scrollIntoViewIfNeeded();
  await trig.click(); await p.waitForTimeout(250);
  ok(await trig.getAttribute('aria-expanded') === 'true', 'click opens');
  ok(await p.locator('.rf-pop[data-mode], .rf-pop--pop').count() === 1, 'popover mode on desktop');
  ok(await p.locator('.rf-pop__list[role=listbox]').count() === 1, 'listbox role');
  ok(await p.locator('.rf-opt[role=option]').count() === 12, '12 options');
  ok(await p.locator('.rf-opt[aria-selected=true]').count() === 1, 'one selected');
  ok(await p.locator('.rf-opt svg').count() === 1, 'checkmark only on the selected option');
  ok((await p.locator('.rf-opt[aria-selected=true]').innerText()).trim() === 'December', 'selected is December');
  ok(await p.evaluate(() => document.activeElement.classList.contains('rf-pop__list')), 'focus in the list');
  const opt = await p.locator('.rf-opt').first().boundingBox();
  ok(opt.height >= 41 && opt.height <= 44, 'row height ~42: ' + opt.height);
  // arrows
  await p.keyboard.press('ArrowUp');
  ok(await p.evaluate(() => document.querySelector('.rf-opt.is-active')?.textContent) === 'November', 'ArrowUp moves');
  await p.keyboard.press('Home');
  ok(await p.evaluate(() => document.querySelector('.rf-opt.is-active')?.textContent) === 'January', 'Home');
  await p.keyboard.press('End');
  ok(await p.evaluate(() => document.querySelector('.rf-opt.is-active')?.textContent) === 'December', 'End');
  await p.keyboard.press('ArrowDown');
  ok(await p.evaluate(() => document.querySelector('.rf-opt.is-active')?.textContent) === 'December', 'ArrowDown stops at the end');
  await p.keyboard.type('ap');
  ok(await p.evaluate(() => document.querySelector('.rf-opt.is-active')?.textContent) === 'April', 'type-ahead "ap"');
  await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  ok((await p.locator('#d-month-v').innerText()) === 'April', 'Enter selects and updates trigger');
  ok(await p.locator('.rf-pop').count() === 0, 'closed after pick');
  ok(await p.evaluate(() => document.activeElement.id) === 'd-month', 'focus back on trigger');
  // keyboard open
  await p.keyboard.press('ArrowDown'); await p.waitForTimeout(200);
  ok(await trig.getAttribute('aria-expanded') === 'true', 'ArrowDown opens');
  ok((await p.locator('.rf-opt[aria-selected=true]').innerText()).trim() === 'April', 'reopens on the selection');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  ok(await p.locator('.rf-pop').count() === 0, 'Escape closes');
  ok(await p.evaluate(() => document.activeElement.id) === 'd-month', 'Escape restores focus');
  await p.keyboard.press('Enter'); await p.waitForTimeout(200);
  ok(await trig.getAttribute('aria-expanded') === 'true', 'Enter opens');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.keyboard.press('Space'); await p.waitForTimeout(200);
  ok(await trig.getAttribute('aria-expanded') === 'true', 'Space opens');
  await p.keyboard.press('Space'); await p.waitForTimeout(300); // selects active (April)
  ok(await p.locator('.rf-pop').count() === 0, 'Space selects');
  await p.keyboard.press('ArrowDown'); await p.waitForTimeout(200);
  await p.keyboard.press('Tab'); await p.waitForTimeout(300);
  ok(await p.locator('.rf-pop').count() === 0, 'Tab closes');
  // closed type-ahead
  await p.keyboard.type('j'); 
  ok((await p.locator('#d-month-v').innerText()) === 'January', 'closed type-ahead changes the value');
  // outside press
  await trig.click(); await p.waitForTimeout(200);
  await p.mouse.click(30, 500); await p.waitForTimeout(300);
  ok(await p.locator('.rf-pop').count() === 0 && await trig.getAttribute('aria-expanded') === 'false', 'outside press closes');
  // mouse hover + click pick, long list scroll to selection
  const year = p.locator('#d-year');
  await year.click(); await p.waitForTimeout(250);
  ok(await p.locator('.rf-pop__panel[data-more="1"]').count() === 1, 'scroll hint on a long list');
  await p.locator('.rf-opt', { hasText: '2024' }).first().hover();
  ok(await p.evaluate(() => document.querySelector('.rf-opt.is-active')?.textContent) === '2024', 'hover highlights');
  await p.locator('.rf-opt', { hasText: '2024' }).first().click(); await p.waitForTimeout(300);
  ok((await p.locator('#d-year-v').innerText()) === '2024', 'click picks');
  // selected option scrolled into view in a long list
  await p.locator('#d-year-v').scrollIntoViewIfNeeded();
  await page; 
  await p.evaluate(() => { const s = document.querySelector('#d-year').closest('.rf-sel').querySelector('select'); s.value = '1980'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await year.click(); await p.waitForTimeout(250);
  ok(await p.evaluate(() => { const l = document.querySelector('.rf-pop__list'); const a = l.querySelector('[aria-selected=true]'); const r = a.getBoundingClientRect(), lr = l.getBoundingClientRect(); return r.top >= lr.top - 1 && r.bottom <= lr.bottom + 1; }), 'selected option scrolled into view');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  // contextual + sort
  const more = p.locator('#more-btn'); await more.scrollIntoViewIfNeeded();
  await more.click(); await p.waitForTimeout(250);
  ok(await p.locator('.rf-pop__list[role=menu] .rf-opt[role=menuitem]').count() === 3, 'menu has three items');
  ok(await p.locator('.rf-sep[role=separator]').count() === 1, 'separator');
  ok(await p.locator('.rf-opt--danger').count() === 1, 'danger row');
  ok(await p.locator('.rf-opt svg').count() === 0, 'no checks in an action menu');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  const sort = p.locator('#sort-btn'); await sort.click(); await p.waitForTimeout(250);
  ok(await p.locator('.rf-opt[role=menuitemradio][aria-checked=true]').count() === 1, 'sort radio checked');
  await p.locator('.rf-opt', { hasText: 'A to Z' }).click(); await p.waitForTimeout(300);
  ok((await p.locator('[data-sortval]').innerText()) === 'A to Z', 'sort updates label');
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no overflow after interactions');
  // flip above near the bottom
  await p.evaluate(() => { const el = document.querySelector('#q-len'); window.scrollTo(0, el.getBoundingClientRect().top + scrollY - (innerHeight - 140)); });
  await p.waitForTimeout(200);
  const q = p.locator('#q-len'); const qb = await q.boundingBox();
  await q.click(); await p.waitForTimeout(250);
  ok(await p.locator('.rf-pop__panel[data-side="above"]').count() === 1, 'flips above near the bottom (trigger at y=' + Math.round(qb.y) + ')');
  const pb = await p.locator('.rf-pop__panel').boundingBox();
  ok(pb.y >= 0 && pb.y + pb.height <= qb.y + 1, 'flipped panel sits above the trigger and inside the window');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await c.close();
}

// ---- switches and the address
{
  const { p, c } = await page(1440, 900, '');
  for (const [k, v, attr] of [['f', 'manrope', 'font'], ['w', 'current', 'weight'], ['t', 'charcoal', 'theme'], ['c', 'current', 'controls'], ['b', 'silver', 'btn'], ['v', 'phone', 'view'], ['n', 'native', 'menus']]) {
    await p.locator('[data-k="' + k + '"][data-v="' + v + '"]').first().click();
    ok(new URL(p.url()).searchParams.get(k) === v, 'address has ' + k + '=' + v);
    ok(await p.evaluate((a) => document.querySelector('.rf').dataset[a], attr) === v, 'root ' + attr);
  }
  await p.reload({ waitUntil: 'networkidle' });
  const st = await p.evaluate(() => { const d = document.querySelector('.rf').dataset; return [d.font, d.weight, d.theme, d.controls, d.btn, d.view, d.menus].join(); });
  ok(st === 'manrope,current,charcoal,current,silver,phone,native', 'all switches survive a reload: ' + st);
  ok(await p.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'charcoal sits on the dark platform tokens');
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('.rf')).backgroundColor) === 'rgb(26, 26, 27)', 'charcoal page colour');
  ok(await p.locator('.rf-cur:visible').count() > 0 && await p.locator('.rf-ref:visible').count() === 0, 'Controls=current shows only the platform fields');
  const bg = await p.evaluate(() => getComputedStyle(document.querySelector('.rf-spec .btn-app')).backgroundImage);
  ok(/linear-gradient/.test(bg), 'silver button has the gradient');
  // fonts
  for (const f of ['Manrope Variable', 'DM Sans Variable', 'Figtree Variable']) {
    await p.evaluate((n) => document.fonts.load('16px "' + n + '"'), f);
    ok(await p.evaluate((n) => document.fonts.check('16px "' + n + '"'), f), 'font loads: ' + f);
  }
  // type compare click selects
  await p.goto(BASE + '/lab/refine?f=system', { waitUntil: 'networkidle' });
  await p.locator('.rf-col[data-v="dmsans"]').click();
  ok(await p.evaluate(() => document.querySelector('.rf').dataset.font) === 'dmsans', 'compare column selects the face');
  const ff = await p.evaluate(() => getComputedStyle(document.querySelector('.rf-spec h3')).fontFamily);
  ok(/DM Sans/.test(ff), 'specimen follows: ' + ff);
  const tr = await p.evaluate(() => getComputedStyle(document.querySelector('.rf-spec h3')).letterSpacing);
  await p.locator('[data-k=w][data-v=current]').first().click();
  const tr2 = await p.evaluate(() => getComputedStyle(document.querySelector('.rf-spec h3')).letterSpacing);
  ok(parseFloat(tr2) < parseFloat(tr), 'current tracking is tighter than refined (' + tr + ' vs ' + tr2 + ')');
  await c.close();
}

// ---- phone view: bottom sheet, native toggle
{
  const { p, c } = await page(1440, 1000, '?v=phone&t=light');
  const frame = await p.locator('.rf-frame').boundingBox();
  ok(Math.abs(frame.width - 410) < 2, 'phone frame is 410 wide: ' + frame.width);
  const t = p.locator('#s-type'); await t.scrollIntoViewIfNeeded();
  await t.click(); await p.waitForTimeout(400);
  ok(await p.locator('.rf-pop--sheet').count() === 1, 'bottom sheet in the phone view');
  ok(await p.locator('.rf-pop__grab').count() === 1, 'sheet has a grabber');
  const sb = await p.locator('.rf-pop__panel').boundingBox();
  ok(sb.x >= frame.x - 1 && sb.x + sb.width <= frame.x + frame.width + 1 && Math.abs(sb.y + sb.height - (frame.y + frame.height - 10)) < 3, 'sheet is inside the frame, at its bottom');
  ok((await p.locator('.rf-opt').first().boundingBox()).height >= 44, 'sheet rows are 44px or more');
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await p.waitForTimeout(400);
  ok((await p.locator('#s-type-v').innerText()) === 'Recording session', 'sheet selection updates trigger');
  // swipe down closes
  await t.click(); await p.waitForTimeout(400);
  const h = await p.locator('.rf-pop__head').boundingBox();
  await p.mouse.move(h.x + h.width / 2, h.y + 10); await p.mouse.down(); await p.mouse.move(h.x + h.width / 2, h.y + 160, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(500);
  ok(await p.locator('.rf-pop').count() === 0, 'dragging the head down closes the sheet');
  // scrim closes
  await t.click(); await p.waitForTimeout(400);
  await p.mouse.click(frame.x + 200, frame.y + 80); await p.waitForTimeout(400);
  ok(await p.locator('.rf-pop').count() === 0, 'scrim press closes the sheet');
  // native toggle
  await p.locator('[data-k=n][data-v=native]').click();
  await p.locator('#s-type').scrollIntoViewIfNeeded();
  const nat = p.locator('#s-type').locator('xpath=..').locator('select');
  ok(await nat.evaluate((e) => getComputedStyle(e).display === 'block' && getComputedStyle(e).opacity === '0'), 'native picker overlays the trigger');
  await nat.selectOption('Mixing session');
  ok((await p.locator('#s-type-v').innerText()) === 'Mixing session', 'native change updates the styled trigger');
  await c.close();
}

// ---- real phone width + overflow at several widths and themes
for (const w of [320, 390, 820, 1440]) for (const t of ['light', 'dark', 'charcoal']) {
  const { p, c } = await page(w, 900, '?t=' + t);
  const o = await p.evaluate(() => ({ doc: document.documentElement.scrollWidth - innerWidth, body: document.body.scrollWidth - innerWidth }));
  ok(o.doc <= 0 && o.body <= 0, 'no horizontal overflow at ' + w + ' ' + t + ' ' + JSON.stringify(o));
  await c.close();
}
{
  const { p, c } = await page(390, 844, '?t=light', { touch: true });
  const t = p.locator('#s-type'); await t.scrollIntoViewIfNeeded();
  await t.tap(); await p.waitForTimeout(400);
  ok(await p.locator('.rf-pop--sheet').count() === 1, 'touch device opens the sheet');
  ok(await p.evaluate(() => { const r = document.querySelector('.rf-pop__panel').getBoundingClientRect(); return Math.abs(r.bottom - innerHeight) < 2 && r.left === 0 && r.width === innerWidth; }), 'sheet fills the bottom of the screen');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  const small = await p.evaluate(() => [...document.querySelectorAll('.rf-view button, .rf-view .rf-fld, .rf-view a, .rf-view .sw input')].filter((e) => e.getBoundingClientRect().width > 0).filter((e) => e.getBoundingClientRect().height < 44 && !e.closest('.rf-th__menu')).map((e) => e.className + ' ' + Math.round(e.getBoundingClientRect().height)));
  ok(small.length === 0, 'phone targets are 44px: ' + JSON.stringify(small.slice(0, 6)));
  await c.close();
}

// ---- contrast of the charcoal and platform themes (text-2 and text-3 on page and raised surface)
for (const [n, bg, raised, t2, t3] of [['light', '#ffffff', '#f4f4f4', '#484848', '#666666'], ['dark', '#0a0a0a', '#141414', '#b0b0b0', '#8a8a8a'], ['charcoal', '#1a1a1b', '#232324', '#a6a6a8', '#98989a']]) {
  for (const [x, y] of [[t2, bg], [t2, raised], [t3, bg], [t3, raised]]) ok(cr(x, y) >= 4.5, 'contrast ' + n + ' ' + x + ' on ' + y + ' = ' + cr(x, y).toFixed(2));
}

// ---- reduced motion: no transition on the surface
{
  const c = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const p = await c.newPage(); await p.goto(BASE + '/lab/refine', { waitUntil: 'networkidle' });
  await p.locator('#s-type').scrollIntoViewIfNeeded(); await p.locator('#s-type').click(); await p.waitForTimeout(60);
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('.rf-pop__panel')).transitionDuration.split(',').every((d) => parseFloat(d) === 0)), 'reduced motion: no transition');
  await c.close();
}
ok(errors.length === 0, 'no console errors: ' + JSON.stringify(errors.slice(0, 3)));

if (SHOTS) {
  mkdirSync(OUT, { recursive: true });
  const shoot = async (name, w, h, q, act, full) => {
    const { p, c } = await page(w, h, q, { dpr: 2 });
    if (act) await act(p);
    await p.screenshot({ path: OUT + name + '.png', fullPage: !!full });
    await c.close();
  };
  const openYear = async (p) => { await p.locator('#d-year').scrollIntoViewIfNeeded(); await p.evaluate(() => scrollBy(0, 120)); await p.locator('#d-year').click(); await p.waitForTimeout(400); };
  await shoot('desktop-light', 1440, 1000, '?f=figtree&w=refined&t=light', openYear);
  await shoot('phone-light', 390, 844, '?f=figtree&w=refined&t=light', async (p) => { await p.locator('#s-type').scrollIntoViewIfNeeded(); await p.locator('#s-type').click(); await p.waitForTimeout(500); });
  await shoot('desktop-charcoal', 1440, 1000, '?f=figtree&w=refined&t=charcoal', openYear);
  await shoot('type-compare', 1440, 700, '?f=figtree&w=refined&t=light', async (p) => { await p.locator('.rf-cmp').scrollIntoViewIfNeeded(); await p.evaluate(() => scrollBy(0, 160)); });
}
console.log(pass + ' passed, ' + fail + ' failed');
await b.close();
process.exit(fail ? 1 : 0);
