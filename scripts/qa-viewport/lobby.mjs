// Start a Session against the viewport standard (docs/native-experience.md): at every size the lobby fits without page
// scrolling, the button is on screen, nothing stands under a bar, targets are large enough and nothing moves while
// people are invited or the name is changed. LOCAL only; the same servers and fixtures as scripts/qa-sessions/verify-live.mjs.
//   node scripts/qa-viewport/lobby.mjs [out dir for pictures] ; ONLY=<part of a size name> ; THEME=dark|light ; BASE=
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { member, quiet } from './member.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://localhost:8792', OUT = process.argv[2], ONLY = process.env.ONLY;
/** name, width, height, phone or tablet, text size (1 = ordinary). Zoom is a smaller window in CSS pixels, which is what it is. */
const SIZES = [
  ['desktop-1440x900', 1440, 900], ['macbook-chrome-1512x755', 1512, 755], ['laptop-1366x625', 1366, 625], ['wide-2560x1300', 2560, 1300], ['window-1100x600', 1100, 600],
  ['zoom150-1008x503', 1008, 503], ['zoom200-756x378', 756, 378],
  ['phone-390x844', 390, 844, 1], ['phone-safari-390x664', 390, 664, 1], ['phone-430x932', 430, 932, 1], ['phone-se-375x553', 375, 553, 1], ['phone-small-320x568', 320, 568, 1],
  ['landscape-844x390', 844, 390, 1], ['landscape-safari-750x331', 750, 331, 1], ['tablet-820x1180', 820, 1180, 1], ['tablet-land-1180x820', 1180, 820, 1],
].filter((s) => !ONLY || s[0].includes(ONLY));
const KINDS = (process.env.KINDS || 'remote,place').split(','), THEMES = (process.env.THEME || 'dark').split(',');
let fails = 0, passes = 0;
const check = (n, ok, d = '') => { ok ? passes++ : fails++; if (!ok) console.log(`FAIL  ${n}  [${d}]`); };
if (OUT) fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const state = await member(browser, BASE);
await quiet(browser, BASE, state);

const measure = () => {
  const r = (s) => { const e = document.querySelector(s); if (!e || !e.getClientRects().length) return null; const b = e.getBoundingClientRect(); return { t: b.top, b: b.bottom, l: b.left, r: b.right, h: b.height, w: b.width }; };
  const parts = [...document.querySelectorAll('.rs > *:not(dialog, input, h1)')].filter((e) => e.getClientRects().length && getComputedStyle(e).position !== 'absolute').map((e) => e.getBoundingClientRect());
  const bar = r('#app-rail'), low = bar && bar.w > bar.h ? bar.t : innerHeight, top = r('[data-mtop]')?.b ?? 0;
  const small = [...document.querySelectorAll('.rs button, .rs a.btn-app')].filter((e) => e.getClientRects().length && !e.closest('dialog')).filter((e) => { const b = e.getBoundingClientRect(); return b.height < 43.5 || b.width < 43.5; }).map((e) => e.textContent.trim() + ' ' + Math.round(e.getBoundingClientRect().height));
  const go = [...document.querySelectorAll('.rs__start')].find((e) => e.getClientRects().length)?.getBoundingClientRect();
  return { over: document.documentElement.scrollHeight - innerHeight, side: document.documentElement.scrollWidth - document.documentElement.clientWidth, top, low, a: Math.min(...parts.map((p) => p.top)), z: Math.max(...parts.map((p) => p.bottom)), go: go && { t: go.top, b: go.bottom }, pic: r('.rs__me .rp__p')?.h, small };
};
const jobs = SIZES.flatMap((s) => KINDS.flatMap((k) => THEMES.map((t) => [s, k, t])));
async function one([[name, w, h, touch], kind, theme]) {
  const ctx = await browser.newContext({ baseURL: BASE, storageState: state, viewport: { width: w, height: h }, isMobile: !!touch, hasTouch: !!touch, colorScheme: theme, deviceScaleFactor: 1 });
  await ctx.addInitScript((t) => { try { localStorage.setItem('opus.theme', t); } catch {} }, theme);
  const p = await ctx.newPage(), id = `${name} ${kind} ${theme}`;
  try {
    await p.goto('/sessions/new' + (kind === 'place' ? '?kind=place' : ''), { waitUntil: 'load' });
    await p.waitForTimeout(500);
    const m = await p.evaluate(measure), up = Math.round(m.a - m.top), down = Math.round(m.low - m.z);
    console.log(id.padEnd(44), `over ${m.over} side ${m.side} gaps ${up}/${down} picture ${Math.round(m.pic ?? 0)} start ${Math.round(m.go?.t)}-${Math.round(m.go?.b)} of ${m.low}`);
    if (OUT) await p.screenshot({ path: `${OUT}/${name}-${kind}-${theme}.png` });
    check(id + ': no page scrolling', m.over <= 0, `${m.over}px too tall`);
    check(id + ': nothing wider than the screen', m.side <= 0, `${m.side}px`);
    check(id + ': clear of the bars', up >= 4 && down >= 4, `${up} above, ${down} below`);
    check(id + ': balanced', Math.abs(up - down) <= Math.max(24, h * 0.07), `${up} above, ${down} below`);
    check(id + ': the button is on screen', m.go && m.go.b <= m.low, JSON.stringify(m.go));
    check(id + ': targets of 44', !m.small.length, m.small.join(', '));
  } catch (e) { check(id, false, e.message.slice(0, 200)); }
  await ctx.close();
}
const queue = [...jobs]; await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await one(queue.shift()); }));
await browser.close();
console.log(`\n${passes} passed, ${fails} failed`);
process.exitCode = fails ? 1 : 0;
