// How many presses it takes to begin each action from Home, counted by doing it: BEFORE (a build without Quick Actions)
// and BASE. A press is a click, a tap or a key; typing words is not counted. Goals are the same on both.
// BEFORE=http://localhost:8788 BASE=http://localhost:8787 STATE=/tmp/qa/bogo-fixture.json node scripts/qa-actions/count.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://localhost:8787', BEFORE = process.env.BEFORE || 'http://localhost:8788', STATE = process.env.STATE || '/tmp/qa/bogo-fixture.json';
const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const at = (path) => (p) => p.waitForURL((u) => (u.pathname + u.search).startsWith(path));
const GOAL = {
  session: async (p) => { await at('/sessions/new')(p); await p.waitForFunction(() => document.querySelector('input[name=visibility][value=invite]')?.checked); },
  sound: (p) => p.picked, // the device's file picker is open
  post: (p) => p.waitForFunction(() => document.activeElement?.matches('[data-new-text]')),
  feedback: (p) => p.waitForFunction(() => document.querySelector('#sheet-settings[open] input[value=feedback]')?.checked),
  work: at('/works/add'), idea: (p) => p.waitForSelector('.qa-rec[data-s=on]'),
  people: (p) => p.waitForSelector('[data-find] [data-scope=people][aria-pressed=true]'),
  studio: (p) => p.waitForFunction(() => location.pathname === '/studios' || document.querySelector('[data-scope=studios][aria-pressed=true]')),
  share: (p) => p.waitForSelector('[data-new-attach]:not([hidden])'), profile: at('/account/profile'),
};
const make = '[data-rail-create]', row = (t) => `#create-menu [role=menuitem]:has-text("${t}")`, qa = (k) => `#create-menu [data-qa=${k}]`, home = (k) => `.fd__side .qa-home [data-qa=${k}]`, MAKE = ['session', 'idea', 'sound', 'post', 'work'];
const EDIT = ['.dmp a[href*="/sounds/"], .dm a[href*="/sounds/"]:not([href="/sounds/new"])', 'main summary[aria-label], main button[aria-label^="More"]', '.menu__row:has-text("Edit")', '#sheet-settings .chip:has(input[value=feedback])'];
const PRIV = ['summary:has-text("More options")', '.chip:has-text("Invite only"), label:has-text("Invite only")'];
const was = {
  desktop: { session: [make, row('Start session'), ...PRIV], sound: [make, row('Upload sound'), '.snd-pick', '[data-drop]'], post: ['.fd-new'], feedback: ['#app-rail [data-go=sounds], #app-rail a[href^="/sounds"]', ...EDIT], work: [make, row('Add work')], idea: null, people: ['#app-rail a[href="/search"]', '[data-find] [data-scope=people]'], studio: ['#app-rail a[href="/search"]', '[data-find] [data-scope=studios]'], share: ['.fd-new', '[data-new-ref]'], profile: ['.rail__me', 'a[href="/account/profile"]:visible, a:has-text("Edit profile")', 'a[href="/account/profile"]:visible'] },
  phone: { session: ['#app-rail a[href*="show=sessions"]', 'a[href^="/sessions/new"]:visible', ...PRIV], sound: ['#app-rail a[href^="/sounds"]', 'a[href="/sounds/new"]:visible', '.snd-pick', '[data-drop]'], post: ['.fd-fab'], feedback: ['#app-rail a[href^="/sounds"]', ...EDIT], work: ['[data-mtop-me]', 'main a[href="/works/mine"], main a[href^="/works"]', 'a[href^="/works/add"]:visible, a[href*="add=1"]:visible'], idea: null, people: ['#app-rail a[href="/search"]', '[data-find] [data-scope=people]'], studio: ['#app-rail a[href="/search"]', '[data-find] [data-scope=studios]'], share: ['.fd-fab', '[data-new-ref]'], profile: ['[data-mtop-me]', 'main a[href="/account/profile"]'] },
};
async function walk(base, phone, key, steps) {
  if (!steps) return 'not possible';
  const c = await b.newContext({ storageState: STATE, viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, hasTouch: phone, isMobile: phone });
  const p = await c.newPage(); p.setDefaultTimeout(6000); p.picked = p.waitForEvent('filechooser'); p.picked.catch(() => {});
  await p.route('**/api/guide*', (r) => r.abort());
  let n = 0;
  try {
    await p.goto(base + '/account/world'); await p.waitForTimeout(900);
    for (const s of steps) { const l = p.locator(s).locator('visible=true').first(); phone ? await l.tap() : await l.click(); n++; await p.waitForTimeout(500); }
    await GOAL[key](p); return n;
  } catch (e) { await p.screenshot({ path: `/tmp/count-${phone ? 'phone' : 'desk'}-${key}.png` }); return 'FAILED after ' + n + ' at ' + p.url().replace(base, '') + ' ' + e.message.split('\n')[0].slice(0, 90); }
  finally { await c.close(); }
}
const NAME = { session: 'Start session', sound: 'Upload sound', post: 'Create post', feedback: 'Request feedback', work: 'Add work', idea: 'Record idea', people: 'Find collaborators', studio: 'Book studio', share: 'Share music', profile: 'Edit profile' };
const pick = { feedback: ['#qa-sheet .qa-row'] };
const rows = [], jobs = Object.keys(NAME).map((k) => async () => {
  const more = pick[k] ?? [], c = await b.newContext({ storageState: STATE }), s = await (await c.request.get(BASE + '/api/quick-actions')).json(); await c.close();
  const menu = [make, row(NAME[k])];
  rows.push({ action: NAME[k], 'desktop before': await walk(BEFORE, false, k, was.desktop[k]), 'pinned on Home': s.pins.includes(k) ? await walk(BASE, false, k, [home(k), ...more]) : 'not pinned', 'Create': MAKE.includes(k) ? await walk(BASE, false, k, menu) : 'in its place', 'phone before': await walk(BEFORE, true, k, was.phone[k]), 'phone plus': MAKE.includes(k) ? await walk(BASE, true, k, ['.qplus', qa(k)]) : 'in its place' });
});
await Promise.all([0, 1, 2].map(async () => { while (jobs.length) await jobs.shift()(); }));
rows.sort((a, z) => Object.values(NAME).indexOf(a.action) - Object.values(NAME).indexOf(z.action));
console.table(rows);
await b.close();
if (rows.some((r) => Object.values(r).some((v) => /FAILED/.test(String(v))))) process.exit(1);
