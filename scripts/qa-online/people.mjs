// The section in its nine states and four names, the card, and the row while someone is using it. LOCAL only.
// Usage: BASE=http://localhost:8787 OUT=/tmp/people node scripts/qa-online/people.mjs
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire('/opt/node22/lib/node_modules/')('playwright');
const BASE = process.env.BASE || 'http://localhost:8787', OUT = process.env.OUT || '/tmp/people';
fs.mkdirSync(OUT, { recursive: true });
let ok = 0, bad = 0; const is = (n, v) => { if (v) ok++; else { bad++; console.log('FAIL', n); } };
const S = ['new', 'one', 'offline', 'ten', 'fifty', 'live', 'discord', 'nodiscord', 'unavailable'], b = await chromium.launch();
const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
await Promise.all([[1440, 'dark'], [390, 'light']].map(async ([width, t]) => {
  const phone = width < 700, c = await b.newContext({ viewport: { width, height: phone ? 700 : 620 }, isMobile: phone, hasTouch: phone, reducedMotion: 'reduce' }), p = await c.newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  for (const s of S) {
    await p.goto(`${BASE}/lab/people?s=${s}&t=${t}`); await p.waitForTimeout(250);
    is(`${width} ${s} fits`, !(await wide(p)));
    await p.screenshot({ path: `${OUT}/${s}-${width}.png` });
  }
  const states = await p.locator('.on-p:not(.on-p--me) .on-dot:visible, .on-wave:visible').count(); is(width + ' unavailable claims nothing', states === 0 && await p.locator('.on__off').isVisible());
  await p.goto(`${BASE}/lab/people?s=ten&t=${t}`); await p.waitForTimeout(300);
  const face = p.locator('[data-on-person]').first();
  if (phone) {
    await face.tap(); await p.waitForTimeout(900); is('phone: a press opens the sheet', await p.locator('#on-card').evaluate((d) => d.open));
    await p.screenshot({ path: `${OUT}/card-${width}.png` });
  } else {
    const pop = p.locator('#on-pop'), open = () => pop.evaluate((x) => x.matches(':popover-open'));
    await face.hover(); await p.waitForTimeout(120); is('hover: not at once', !(await open()));
    await p.waitForTimeout(500); is('hover: the card comes', await open()); is('hover: focus stays put', !(await pop.evaluate((x) => x.contains(document.activeElement))));
    await p.screenshot({ path: `${OUT}/card-${width}.png` });
    await pop.hover(); await p.waitForTimeout(350); is('moving into the card keeps it', await open());
    await p.mouse.move(700, 560); await p.waitForTimeout(400); is('leaving puts it away', !(await open()));
    await face.click(); await p.waitForTimeout(250); await p.mouse.move(700, 560); await p.waitForTimeout(400); is('a press keeps it', await open()); is('and takes the focus', await pop.evaluate((x) => x.contains(document.activeElement)));
    await p.keyboard.press('Escape'); await p.waitForTimeout(250); is('Escape closes', !(await open())); is('focus goes back', await face.evaluate((x) => x === document.activeElement));
    await face.click(); await p.waitForTimeout(200); await p.mouse.click(700, 560); await p.waitForTimeout(250); is('a press elsewhere closes', !(await open()));
  }
  is(width + ' no page errors', !errs.length); if (errs.length) console.log(errs);
  for (const h of ['online', 'connections', 'people', 'live']) if (phone) for (const s of ['ten', 'offline']) { await p.goto(`${BASE}/lab/people?s=${s}&h=${h}&t=${t}`); await p.waitForTimeout(150); await p.locator('.on').first().screenshot({ path: `${OUT}/name-${h}-${s}.png` }); }
  await c.close();
}));
// On the real Home: someone's order may not change under a hand, and silence for five minutes ends every claim.
if (fs.existsSync('/tmp/qa/bogo-fixture.json')) {
  const c = await b.newContext({ viewport: { width: 1440, height: 900 }, storageState: '/tmp/qa/bogo-fixture.json', reducedMotion: 'reduce' }), p = await c.newPage();
  await p.clock.install(); await p.goto(BASE + '/account/world'); await p.clock.runFor(1500);
  const ids = () => p.locator('[data-online-list] > li').evaluateAll((l) => l.map((x) => x.dataset.pid));
  const was = await ids(); let mode = 'flip';
  await p.route('**/api/presence', async (r) => {
    if (mode === 'down') return r.fulfill({ status: 503, body: '{}' });
    const a = await (await r.fetch()).json(), d = a.row.split(/(?=<li )/); a.row = [d[0], ...d.slice(1).reverse()].join(''); return r.fulfill({ json: a });
  });
  const wait = async (ms) => { await p.clock.runFor(ms); await p.waitForTimeout(500); };
  await p.locator('[data-online-list] > li').nth(1).hover(); await wait(61_000);
  is('in use: nobody moves', (await ids()).join() === was.join());
  await p.mouse.move(700, 850); await wait(61_000);
  is('let go: the new order arrives', (await ids()).slice(1).join() === was.slice(1).reverse().join());
  mode = 'down'; await wait(61_000); is('one missed answer changes nothing', !(await p.locator('[data-online][data-unknown]').count()));
  for (let i = 0; i < 6; i++) await wait(61_000);
  is('five minutes of silence: status unavailable', await p.locator('.on__off').isVisible() && !(await p.locator('.on-p:not(.on-p--me) .on-dot:visible').count()));
  mode = 'flip'; await wait(61_000); is('and back by itself', !(await p.locator('[data-online][data-unknown]').count()));
  await c.close();
}
await b.close(); console.log(ok + ' passed, ' + bad + ' failed'); process.exit(bad ? 1 : 0);
