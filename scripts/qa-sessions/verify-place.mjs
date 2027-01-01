// Studios, the day-and-time picker and city clocks, in a real browser against a local build.
//   BASE=http://localhost:8788 node scripts/qa-sessions/verify-place.mjs   (seed first: scripts/qa-profiles/seed.sh, then login.mjs)
// Needs in the local database: studios qa-verse (Birmingham), qa-peach (Atlanta), qa-hidden (hides its city), and
// producer-test in London and connected to bogo-fixture. Writes Sessions titled "QA …" for bogo-fixture only.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const B = process.env.BASE || 'http://localhost:8788', SHOTS = process.env.SHOTS, SELF = new Set(['127.0.0.1', 'localhost']);
if (!SELF.has(new URL(B).hostname)) throw new Error('Local servers only.');
let ok = 0; const bad = [];
const check = (n, y, got) => { if (y) ok++; else { bad.push(n); console.log('FAIL', n, got === undefined ? '' : JSON.stringify(got).slice(0, 300)); } };
const browser = await chromium.launch();
async function page(who, m, tz = 'America/Chicago') {
  const c = await browser.newContext({ storageState: `/tmp/qa/${who}.json`, viewport: m ? { width: 390, height: 844 } : { width: 1440, height: 900 }, hasTouch: m, isMobile: m, colorScheme: 'light', timezoneId: tz });
  await c.addInitScript(() => { try { localStorage.setItem('opus.theme', 'light'); localStorage.setItem('opus.motion', 'off'); } catch { /* no storage */ } });
  const p = await c.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', (e) => check('no script error', false, e.message));
  p.shot = (k) => (SHOTS ? p.screenshot({ path: `${SHOTS}/${m ? 'm' : 'd'}-${k}.png` }) : null);
  p.api = (path, data) => p.request.post(B + path, { data, headers: { origin: B } });
  return p;
}
const wait = (p, ms = 500) => p.waitForTimeout(ms);
/** What the line says, read from its name for a screen reader: a narrow tile leaves the length out of sight. */
const day = (p) => p.getAttribute('.wn__b:visible', 'aria-label');

async function form(m) {
  const n = m ? 'phone' : 'desktop', p = await page('bogo-fixture', m), title = `QA Place ${n}`;
  await p.goto(B + '/sessions/new?kind=place'); await wait(p, 1200);
  const name = p.locator('form.rs textarea[name=title]').first();
  await p.evaluate((t) => { const i = document.querySelector('form.rs textarea[name=title]'); i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })); }, title);
  const where = async () => { await p.click('[data-where-open]'); await wait(p, 500); };
  await where();
  const names = () => p.$$eval('[data-res] li b', (l) => l.map((x) => x.textContent.trim()));
  check(`${n}: the city's studios are offered`, (await names()).some((x) => x.startsWith('Verse Room')) && !(await names()).some((x) => /Hidden|Region|Draft/.test(x)), await names());
  await p.fill('[data-studio-find]', 'hidden test'); await wait(p, 900);
  check(`${n}: a studio that hides its city is never offered`, !(await names()).some((x) => x.startsWith('Hidden')), await names());
  await p.fill('[data-studio-find]', 'atlanta'); await wait(p, 900);
  check(`${n}: found by city`, (await names()).some((x) => x.startsWith('Peachtree')), await names());
  // A look, and back: nothing is lost.
  await p.locator('[data-res] li', { hasText: 'Peachtree' }).locator('[data-look]').click(); await wait(p, 900);
  check(`${n}: preview opens`, await p.isVisible('dialog.sp')); await p.keyboard.press('Escape'); await wait(p);
  check(`${n}: the draft is kept`, (await name.inputValue()) === title && (await p.inputValue('[data-studio-find]')) === 'atlanta');
  await p.locator('[data-res] li', { hasText: 'Peachtree' }).locator('[data-pick]').click(); await wait(p, 700);
  check(`${n}: choosing closes the sheet and names the studio on the lobby`, !(await p.isVisible('[data-where]')) && /Peachtree/.test(await p.innerText('[data-where-open]')), await p.innerText('[data-where-open]'));
  const said = await p.innerText('[data-note]');
  check(`${n}: choosing never says booked, and says whose time it is`, /Not booked/.test(said) && /Atlanta time/.test(said), said);
  await where(); check(`${n}: nor does the card`, /Not booked/.test(await p.innerText('[data-studio]')), await p.innerText('[data-studio]')); await p.locator('[data-where-x]:visible').last().click(); await wait(p, 400);
  await p.shot('studio');
  // The picker.
  await p.click('.wn__b:visible'); await wait(p, 600);
  const d = p.locator('dialog.wn-d');
  check(`${n}: ${m ? 'a sheet' : 'a popover'}`, (await d.evaluate((e) => e.classList.contains('wn-d--pop'))) === !m);
  const z = await d.locator('[data-z]').innerText();
  check(`${n}: studio time and your time are both said`, /Atlanta time/.test(z) && /Your time/.test(z), z);
  const box = await d.boundingBox(), vp = p.viewportSize();
  check(`${n}: it fits the window`, box.x >= 0 && box.y >= 0 && box.x + box.width <= vp.width + 1 && box.y + box.height <= vp.height + 1, box);
  const chosen = () => p.inputValue('[data-wn-day]'), before = await chosen(), next = new Date(Date.parse(before + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);
  await d.locator('[data-day][data-on]').focus(); await p.keyboard.press('ArrowRight'); await p.keyboard.press('Enter'); await wait(p, 200);
  check(`${n}: arrow keys and Enter choose a day`, (await chosen()) === next, [before, await chosen()]);
  await d.locator('[data-in=start]').fill('11pm'); await p.keyboard.press('Enter'); await wait(p, 300);
  check(`${n}: a typed time is understood`, /11:00/.test(await day(p)) && /PM/.test(await day(p)), await day(p));
  await d.locator('[data-len="custom"]').click(); await d.locator('[data-in=end]').fill('2:30 am'); await p.keyboard.press('Enter'); await wait(p, 300);
  check(`${n}: past midnight, the length follows`, /3 hrs 30 min|3\.5 hrs|3½/.test(await day(p)), await day(p));
  const wheel = d.locator('[data-w=h]'); await wheel.focus(); await p.keyboard.press('ArrowUp'); await wait(p, 300);
  check(`${n}: the hour wheel answers the keyboard`, /10:00/.test(await day(p)), await day(p));
  await wheel.evaluate((e) => { e.scrollTop = 9 * 40; }); await wait(p, 700);
  check(`${n}: and a flick`, /9:00/.test(await day(p)), await day(p));
  check(`${n}: nothing in it is cut off`, await d.evaluate((e) => [...e.querySelectorAll('input,button,output')].filter((x) => x.offsetParent).every((x) => { const a = x.getBoundingClientRect(), b = e.getBoundingClientRect(); return a.left >= b.left && a.right <= b.right; })));
  { const b2 = await d.boundingBox(); check(`${n}: still inside the window after growing`, b2.y >= 0 && b2.y + b2.height <= vp.height + 1, b2); }
  await p.shot('picker');
  if (m) check('phone: 44px days', await d.evaluate((e) => [...e.querySelectorAll('[data-day]')].every((b) => b.getBoundingClientRect().height >= 40)));
  await d.locator('[data-done]:visible').first().click(); await wait(p, 400);
  check(`${n}: closes and gives focus back`, (await d.count()) === 0 && (await p.evaluate(() => document.activeElement?.hasAttribute('data-wn-open'))));
  // The same person found by typing their name carries their clock too, not only the one-tap people.
  await p.locator('form.rs [data-find]:visible').first().click(); await p.fill('dialog[open] [type=search]', 'Pia'); await wait(p, 900);
  const found = await p.innerText('dialog[open] [data-pick] li >> nth=0'); check(`${n}: someone found by name says their local time`, /London \d+:\d\d [AP]M/.test(found.replace(/\n/g, ' ')), found);
  await p.locator('dialog[open] .sheet__head button').first().click(); await wait(p, 500);
  // Someone in London is asked.
  await p.locator('form.rs button', { hasText: 'Pia' }).first().click(); await wait(p, 400);
  await p.click('.wn__b:visible'); await wait(p, 600);
  const z2 = await p.innerText('dialog.wn-d [data-z]');
  check(`${n}: an invited person's own time`, /Pia/.test(z2) && /London/.test(z2), z2);
  await p.shot('zones'); await p.locator('dialog.wn-d [data-done]:visible').first().click(); await wait(p, 400);
  const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); check(`${n}: no sideways scroll`, over <= 0, over);
  const [res] = await Promise.all([p.waitForResponse((r) => r.url().endsWith('/api/sessions') && r.request().method() === 'POST'), p.locator('form.rs button[type=submit]').first().click()]);
  const made = await res.json(); check(`${n}: it opens`, res.ok() && !!made.id, made); await wait(p, 1200);
  await p.shot('room');
  if (made.id) {
    const v = await (await p.request.get(`${B}/api/sessions/${made.id}`)).json(), r = v.room?.id ? v.room : v;
    check(`${n}: three and a half hours, in Atlanta's time`, r.timezone === 'America/New_York' && r.endAt - r.startAt === 12_600_000, JSON.stringify(v));
    const h = new Date(r.startAt).toLocaleString('en-US', { timeZone: 'America/New_York', hour: 'numeric' }); check(`${n}: at 9 PM there`, h === '9 PM', h);
    await p.goto(`${B}/sessions/${made.id}`); await wait(p, 900);
    check(`${n}: the room says your time too`, /Your time/.test(await p.innerText('main')) , (await p.innerText('main')).slice(0, 300));
    await p.api(`/api/sessions/${made.id}`, { action: 'end' }); await p.api(`/api/sessions/${made.id}`, { action: 'cancel' });
  }
  await p.context().close();
}
async function own() {
  const p = await page('bogo-fixture', false);
  await p.goto(B + '/sessions/new?kind=place'); await wait(p, 1000);
  await p.click('[data-where-open]'); await wait(p, 500);
  await p.fill('[data-studio-find]', 'My garage'); await wait(p, 900);
  check('own place: an address can be given', await p.isVisible('[data-address]')); await p.shot('own');
  const post = async (x) => { const r = await p.api('/api/sessions', { title: 'QA Own', where: 'place', placeId: 'us-al-birmingham', studio: 'My garage', address: '1 Test Street', date: new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10), time: '22:00', endTime: '01:00', visibility: 'public', spots: 4, ...x }); return [r.status(), await r.json()]; };
  const [s, a] = await post({}); check('own place: opens', s === 200 && !!a.id, a);
  if (a.id) { const o = await page('producer-test', false); const t = await (await o.request.get(`${B}/sessions/${a.id}`)).text(); check('own place: the address is not shown to someone who is not in', !t.includes('1 Test Street')); await o.context().close(); await p.api(`/api/sessions/${a.id}`, { action: 'cancel' }); }
  const [s2, h] = await post({ studioId: 'qa-st-hidden' }); check('a studio that hides its city cannot be chosen by id', s2 >= 400 || !JSON.stringify(h).includes('Hidden'), [s2, h]); if (h.id) await p.api(`/api/sessions/${h.id}`, { action: 'cancel' });
  const [s3, g] = await post({ date: '2020-01-01' }); check('a past day is refused', s3 >= 400, [s3, g]);
  for (const path of ['/api/sessions?studios=a', '/api/people?q=a']) { const r = await fetch(B + path, { redirect: 'manual' }); check(`${path} needs a member`, r.status === 401, r.status); }
  const lens = await (await p.request.get(`${B}/api/people?q=lens`)).json(); check('a hidden city gives no clock', lens.people?.[0] && !lens.people[0].city && !lens.people[0].tz, lens);
  await p.context().close();
}
async function world(m) {
  const n = m ? 'phone' : 'desktop', p = await page('bogo-fixture', m);
  await p.goto(B + '/world/london', { waitUntil: 'domcontentloaded' }); await wait(p, 2500);
  if (await p.isVisible('text=Skip tips')) { await p.click('text=Skip tips'); await wait(p, 600); }
  const t = await p.$$eval('.wg__clock, .wsc__ck', (l) => l.map((x) => x.innerText.replace(/\n/g, ' '))); check(`${n}: London says its time`, t.some((x) => /[AP]M/.test(x) && (m || /hours ahead/.test(x))), t);
  await p.shot('city');
  await p.locator('[data-search] input:visible').first().fill('tok'); await wait(p, 900);
  const s = await p.$$eval('[data-clock=time]', (l) => l.map((x) => x.innerText)); check(`${n}: suggestions say the time there`, s.length > 0 && s.every((x) => /[AP]M/.test(x)), s);
  await p.shot('suggest'); await p.context().close();
}
const run = async (name, f, ...a) => { try { await f(...a); } catch (e) { check(`${name} ran to the end`, false, e.message); } };
await Promise.all([run('desktop form', form, false), run('own place', own)]); await Promise.all([run('phone form', form, true), run('world', world, false)]); await run('world phone', world, true);
await browser.close(); console.log(`${ok} passed, ${bad.length} failed`); process.exit(bad.length ? 1 : 0);
