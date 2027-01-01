// The lobby holds still, and survives being used: inviting, a long name, an error, a kept draft, larger text, the
// keyboard, the switch turned halfway. LOCAL only; same servers and fixtures as lobby.mjs.
//   node scripts/qa-viewport/still.mjs [out dir for pictures]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { member, quiet } from './member.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://localhost:8792', OUT = process.argv[2];
let passes = 0, fails = 0;
const check = (n, ok, d = '') => { ok ? passes++ : fails++; if (!ok) console.log(`FAIL  ${n}  [${typeof d === 'string' ? d : JSON.stringify(d)}]`); };
if (OUT) fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const state = await member(browser, BASE);
await quiet(browser, BASE, state);

const SEL = ['.rs__sw', '.rs__me', '.rs__people', '.rs__sum', '.rs__start'];
const at = (p) => p.evaluate((l) => l.map((s) => { const e = [...document.querySelectorAll(s)].find((x) => x.getClientRects().length); return e ? Math.round(e.getBoundingClientRect().top * 2) / 2 : null; }), SEL);
const over = (p) => p.evaluate(() => document.documentElement.scrollHeight - innerHeight);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
async function run([name, w, h, m]) {
  const ctx = await browser.newContext({ baseURL: BASE, storageState: state, viewport: { width: w, height: h }, isMobile: !!m, hasTouch: !!m, colorScheme: 'light' });
  await ctx.addInitScript(() => { try { localStorage.setItem('opus.motion', 'fluid'); } catch { /* none */ } });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', (e) => check(`${name}: no script error`, false, e.message));
  const shot = (k) => OUT && p.screenshot({ path: `${OUT}/${name}-${k}.png` }), wait = (ms) => p.waitForTimeout(ms);
  try {
    // First paint to settled: what the server drew is what stays.
    await p.addInitScript(() => { globalThis.__cls = 0; new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (!e.hadRecentInput) globalThis.__cls += e.value; })).observe({ type: 'layout-shift', buffered: true }); });
    await p.goto('/sessions/new', { waitUntil: 'load' }); await wait(900);
    check(`${name}: nothing jumps while it loads`, (await p.evaluate(() => globalThis.__cls)) < 0.02, String(await p.evaluate(() => globalThis.__cls)));
    const was = await at(p);
    await p.locator('.rs__people [data-h] button').first().click(); await wait(300);
    check(`${name}: inviting moves nothing`, same(was, await at(p)), [was, await at(p)]);
    await p.locator('.rs__people [data-h] button').first().click(); await wait(200);
    for (const t of ['Ok', 'Late Night Vocals With Everyone From Atlanta', 'A very long Session name that goes on and on until the very end']) {
      await p.fill('.rs__name textarea', t); await p.evaluate(() => document.activeElement.blur()); await wait(600);
      check(`${name}: a name of ${t.length} moves nothing`, same(was, await at(p)), [was, await at(p)]);
      const cut = await p.evaluate(() => { const e = document.querySelector('.rs__name textarea'); return e.scrollHeight - e.clientHeight; });
      check(`${name}: ...and is read whole`, cut <= 2, `${cut}px cut`);
    }
    await shot('long-name');
    await p.fill('.rs__name textarea', 'x'); await p.evaluate(() => document.activeElement.blur()); await wait(500); await p.locator('.rs__start:visible').click(); await wait(300); await p.evaluate(() => document.activeElement.blur()); await wait(600);
    const err = await p.evaluate(() => [...document.querySelectorAll('.rs__note .rs__err')].map((e) => e.textContent).join('') || [...document.querySelectorAll('.rs :invalid')].length);
    check(`${name}: a name too short is said`, !!err, String(err)); check(`${name}: an error moves nothing`, same(was, await at(p)), [was, await at(p)]); await shot('error');
    await p.fill('.rs__name textarea', 'Kept words'); await wait(700);
    // Online and In person, turned again halfway: it ends where a calm change ends.
    await p.click('[data-kind-to=place]'); await wait(600); const calm = await at(p); check(`${name}: in person fits`, (await over(p)) <= 0, String(await over(p)));
    await p.click('[data-kind-to=remote]'); await wait(90); await p.click('[data-kind-to=place]'); await wait(90); await p.click('[data-kind-to=remote]'); await wait(90); await p.click('[data-kind-to=place]'); await wait(600);
    check(`${name}: turned halfway, it lands in the same place`, same(calm, await at(p)), [calm, await at(p)]);
    // The sheets sit over the lobby; it does not move under them, and they fit.
    for (const [b, d] of [['[data-opts-open]', '[data-opts]'], ['[data-where-open]', '[data-where]'], ['[data-find]', 'dialog[open]']]) {
      await p.locator(b).first().click(); await wait(600);
      const q = await p.locator(d).first().evaluate((e) => { const r = e.getBoundingClientRect(); return { t: r.top, b: r.bottom, h: innerHeight }; });
      check(`${name}: ${b} fits the window`, q.t >= -1 && q.b <= q.h + 1, q); check(`${name}: ${b} leaves the lobby still`, same(calm, await at(p)), [calm, await at(p)]); await shot(b.replace(/\W/g, ''));
      await p.keyboard.press('Escape'); await wait(450);
    }
    // Left and returned to: the words are back, said on the line that is always there.
    await p.goto('/sessions/new', { waitUntil: 'load' }); await wait(900);
    check(`${name}: the draft is back`, (await p.inputValue('.rs__name textarea')) === 'Kept words', await p.inputValue('.rs__name textarea'));
    check(`${name}: ...without moving anything`, (await over(p)) <= 0 && same(was, await at(p)), [was, await at(p)]); await shot('kept');
    // Larger text: it may scroll, and then everything is reached.
    await p.addStyleTag({ content: '.rs :is(textarea,[data-copy],button,a,small,span,p,b){font-size:calc(1em * 1.25) !important}' }); await wait(200);
    await p.evaluate(() => scrollTo(0, 1e5)); await wait(100);
    const go = await p.locator('.rs__start:visible').boundingBox(), low = await p.evaluate(() => { const r = document.querySelector('#app-rail').getBoundingClientRect(); return r.width > r.height ? r.top : innerHeight; });
    check(`${name}: with larger text the button is still reached`, go.y + go.height <= low, { go, low });
    if (m) {
      // A keyboard: the shell says how much it covers (--kb) and that it is up (kb-open). The field stays above it.
      await p.goto('/sessions/new', { waitUntil: 'load' }); await wait(700);
      const kb = Math.round(h * .42); await p.focus('.rs__name textarea');
      await p.evaluate((k) => { document.documentElement.style.setProperty('--kb', k + 'px'); document.documentElement.classList.add('kb-open'); }, kb); await wait(500);
      const f = await p.locator('.rs__name').boundingBox(); check(`${name}: the name stands above the keyboard`, f.y > 0 && f.y + f.height <= h - kb, { f, kb }); await shot('keyboard');
    }
  } catch (e) { check(`${name} ran to the end`, false, e.message.slice(0, 300)); }
  await ctx.close();
}
await Promise.all([['desktop', 1440, 900], ['laptop', 1366, 625], ['phone', 390, 664, 1], ['small', 375, 553, 1], ['landscape', 844, 390, 1]].map(run));
await browser.close(); console.log(`${passes} passed, ${fails} failed`); process.exitCode = fails ? 1 : 0;
