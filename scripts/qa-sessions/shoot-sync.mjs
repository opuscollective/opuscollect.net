// The real /sessions page while Discord and Opus change each other. SIMULATED Discord and fixture members, never real.
//   node scripts/qa-sessions/shoot-sync.mjs [outdir]
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { BASE, HALL, openHall, DC, sleep, ctl, mockState, voice, voiceChannels, get, act, until, startNow, reset, linkMember, prepare } from './lib-live.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = (process.argv[2] || '/tmp/shots-sync/').replace(/\/?$/, '/'); fs.mkdirSync(OUT, { recursive: true });
const { B, P, W } = await prepare();
const KAI = '700000000000000051', NIA = '700000000000000052';
for (const [id, name] of [[KAI, 'Kai Rivers'], [NIA, 'Nia']]) await ctl('member', { user: id, in: true, name });
const br = await chromium.launch(), who = { B, P, W }, pages = {};
for (const k of ['B', 'W']) for (const [n, w, h] of [['desktop', 1440, 900], ['phone', 390, 844]]) for (const t of ['light', 'dark']) {
  const c = await br.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, storageState: await who[k].storageState(), hasTouch: n === 'phone', isMobile: n === 'phone' });
  await c.addInitScript((x) => { try { localStorage.setItem('theme', x); localStorage.setItem('opus.theme', x); } catch { /* */ } }, t);
  pages[k + n + t] = await c.newPage(); pages[k + n + t].on('pageerror', (e) => console.log('ERR', k, n, e.message));
}
/** A page that is never reloaded between shots: what changes on it arrived by itself. */
const shot = async (k, n, name, { t = 'light', open = true, path = '/sessions' } = {}) => {
  const p = pages[k + n + t];
  if (open) await p.goto(BASE + path, { waitUntil: 'load' }); await sleep(open ? 1800 : 300);
  await p.addStyleTag({ content: '.spot,.gd,[data-guide]{display:none!important}' });
  const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 0) console.log('overflow', name, n, over);
  await p.screenshot({ path: `${OUT}${name}-${n}${t === 'dark' ? '-dark' : ''}.png` });
};
const both = async (k, name, o) => { await shot(k, 'desktop', name, o); await shot(k, 'phone', name, o); };
const text = (k, n = 'desktop') => pages[k + n + 'light'].locator('main').innerText();

await openHall(); await both('B', '1-empty');
const R = '830000000000000021'; await ctl('seed', { channels: [{ id: R, type: 2, name: 'Midnight cook up', parent_id: HALL, user_limit: 6 }] });
await ctl('voice', { user: KAI, channel: R }); await ctl('voice', { user: NIA, channel: R });
const t0 = Date.now(); await until(async () => (await text('B')).includes('Midnight cook up'), 40_000, 300);
console.log('Discord to Opus, new Session on an open page:', ((Date.now() - t0) / 1000).toFixed(1) + ' s (six of them are the settling time)');
let s = await startNow(P, 'Hook writing', { access: 'open', visibility: undefined }); const ch = voiceChannels(await mockState()).find((c) => c.name === 'Hook writing').id;
await voice('producer-test', ch); await sleep(4000); await both('B', '2-browsing'); await shot('B', 'desktop', '2-browsing', { t: 'dark' });
await pages.Bdesktoplight.locator('[data-pool="public"]').first().click(); await until(async () => (await text('B')).includes('Midnight cook up'), 3000, 100);
const t1 = Date.now(); await ctl('channel', { id: R, name: 'Midnight cook up, part 2' }); await until(async () => (await text('B')).includes('part 2'), 20_000, 200);
console.log('Discord to Opus, a rename:', ((Date.now() - t1) / 1000).toFixed(1) + ' s');
await act(P, s.j.id, 'cancel'); await voice('producer-test', null);
s = await startNow(B, 'Late night hooks', { access: 'ask', visibility: undefined }); const id = s.j.id, mine = voiceChannels(await mockState()).find((c) => c.name === 'Late night hooks');
console.log('Opus to Discord: channel', mine?.name, 'limit', mine?.user_limit, 'made', !!mine);
await voice('bogo-fixture', mine.id); await act(B, id, 'unlock'); await ctl('voice', { user: NIA, channel: mine.id }); await voice('writer-test', mine.id);
await sleep(5000); await both('B', '3-in-session'); await both('B', '3-in-session', { t: 'dark' });
const t2 = Date.now(); await ctl('voice', { user: NIA, channel: null }); await until(async () => !(await text('B')).includes('Nia'), 20_000, 200); console.log('Discord to Opus, someone left:', ((Date.now() - t2) / 1000).toFixed(1) + ' s');
await both('B', '4-elsewhere', { path: '/account/world' }); await both('B', '5-room', { path: '/sessions/' + id });
await act(B, id, 'cancel'); await until(async () => !voiceChannels(await mockState()).some((c) => c.id === mine.id), 10_000); console.log('Opus to Discord: ended, channel gone', !voiceChannels(await mockState()).some((c) => c.id === mine.id));
await both('B', '6-past', { path: '/sessions?tab=past' });
await br.close(); reset(); for (const h of Object.keys(DC)) linkMember(h); process.exit(0);
