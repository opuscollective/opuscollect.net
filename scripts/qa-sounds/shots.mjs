// Screenshots of the Sounds screens (LOCAL only). Makes a few clearly named test sounds as bogo-fixture, shoots, removes them.
// Usage: BASE=http://localhost:8853 node scripts/qa-sounds/shots.mjs <outdir> [--only=name,name] [--widths=390,1440]
// Phone 390 (touch, scale 2) and desktop 1440 (scale 1), light theme. Fixtures are signed in by scripts/qa-profiles/login.mjs.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium, request } = require('playwright');
const args = process.argv.slice(2);
const flag = (n, d) => { const a = args.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : d; };
const out = args.find((a) => !a.startsWith('--'));
const BASE = process.env.BASE || 'http://localhost:8853', QA = process.env.QA_DIR || '/tmp/qa';
const only = flag('only', ''), widths = flag('widths', '390,1440').split(',').map(Number);
const ROOT = new URL('../..', import.meta.url).pathname;
fs.mkdirSync(out, { recursive: true });
const sql = (s) => execFileSync('npx', ['wrangler', 'd1', 'execute', 'opus-db', '--local', '--command', s], { cwd: ROOT, stdio: 'ignore' });

function wav(seconds) {
  const rate = 8000, n = rate * seconds, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 7) * Math.sin(i / 2300) * 9000), 44 + i * 2);
  return b;
}
const peaks = (seed) => Array.from({ length: 160 }, (_, i) => Math.round(18 + 60 * Math.abs(Math.sin(i / (6 + seed)) * Math.cos(i / (23 + seed))))).join(',');
const owner = await request.newContext({ baseURL: BASE, storageState: `${QA}/bogo-fixture.json`, extraHTTPHeaders: { origin: BASE } });
const SOUNDS = [
  ['demo', 'Qa test Waiting on you', { bpm: 92, musicKey: 'F minor', genre: 'R&B', needs: ['vocals', 'mixing'], context: 'Verse and hook are down. Needs a voice.' }],
  ['verse', 'Qa test Verse two is open', { bpm: 88, musicKey: 'D minor', genre: 'Hip-Hop', needs: ['feature'], context: 'Sixteen bars left for someone.' }],
  ['melody', 'Qa test Amber guitar loop', { bpm: 120, musicKey: 'A minor', genre: 'Soul', mood: 'warm', instrument: 'guitar' }],
  ['drums', 'Qa test Dusty break', { bpm: 96, genre: 'Hip-Hop', mood: 'hard', instrument: 'drums' }],
  ['sample', 'Qa test Rhodes chop', { bpm: 78, musicKey: 'Bb major', genre: 'Jazz', mood: 'dreamy', instrument: 'keys' }],
  ['oneshot', 'Qa test Rim shot', { genre: 'Hip-Hop', instrument: 'percussion' }],
];
console.log('making test sounds');
sql("DELETE FROM demos WHERE title LIKE 'Qa test %'"); sql("DELETE FROM rate_limits WHERE key LIKE 'demo%'");
const made = [];
for (const [i, [kind, title, f]] of SOUNDS.entries()) {
  const r = await (await owner.post('/api/demos', { data: { rights: true, kind, title, audience: 'public', ...f } })).json();
  await owner.post(`/api/demos/${r.id}/files?role=version&ms=${kind === 'oneshot' ? 1000 : 6000}&peaks=${peaks(i)}`, { headers: { 'content-type': 'audio/wav', 'x-opus-rights': '1' }, data: wav(kind === 'oneshot' ? 1 : 6) });
  made.push(r); await new Promise((ok) => setTimeout(ok, 1100));
}
const priv = await (await owner.post('/api/demos', { data: { rights: true, kind: 'melody', title: 'Qa test My private loop', audience: 'private', bpm: 100 } })).json();
await owner.post(`/api/demos/${priv.id}/files?role=version&ms=3000&peaks=${peaks(3)}`, { headers: { 'content-type': 'audio/wav', 'x-opus-rights': '1' }, data: wav(3) });

const SHOTS = [
  ['explore', 'writer-test', '/sounds?tab=explore'],
  ['explore-filtered', 'writer-test', '/sounds?tab=explore&kind=melody&mood=warm'],
  ['explore-bpm-open', 'writer-test', '/sounds?tab=explore', "document.querySelectorAll('[data-pop]')[1].open = true"],
  ['explore-sheet', 'writer-test', '/sounds?tab=explore', "document.querySelector('[data-sheet-open=snd-more]').click()"],
  ['explore-empty', 'writer-test', '/sounds?tab=explore&kind=pack&mood=bright'],
  ['library', 'bogo-fixture', '/sounds?tab=library'],
  ['library-empty', 'demos-test', '/sounds?tab=library'],
  ['new-type', 'bogo-fixture', '/sounds/new'],
  ['new-song', 'bogo-fixture', '/sounds/new?kind=demo', "document.querySelector('.dmn__more').open = true"],
  ['new-block', 'bogo-fixture', '/sounds/new?kind=melody', "document.querySelector('.dmn__more').open = true"],
  ['post-owner', 'bogo-fixture', () => made[2].href],
  ['post-listener', 'writer-test', () => made[2].href],
  ['post-song', 'writer-test', () => made[1].href],
  ['discover-query', 'writer-test', '/discover', "(() => { const q = document.querySelector('[data-q]'); q.value = '120 bpm guitar loops'; q.dispatchEvent(new Event('input', { bubbles: true })); })()"],
  ['profile-sounds', 'writer-test', '/bogo-fixture#demos'],
];
const browser = await chromium.launch();
for (const [name, who, path, act] of SHOTS) {
  if (only && !only.split(',').includes(name)) continue;
  for (const w of widths) {
    const phone = w < 900;
    const ctx = await browser.newContext({ viewport: { width: w, height: phone ? 844 : 900 }, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone, storageState: `${QA}/${who}.json` });
    await ctx.addInitScript(() => { try { localStorage.setItem('opus.theme', 'light'); } catch {} });
    await ctx.route('**/api/guide', (r) => r.abort());
    const page = await ctx.newPage();
    const errs = [];
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
    page.on('pageerror', (e) => errs.push(String(e)));
    await page.goto(BASE + (typeof path === 'function' ? path() : path), { waitUntil: 'load', timeout: 60000 });
    await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
    if (act) { await page.evaluate(act).catch((e) => console.log('act', e.message)); await page.waitForTimeout(1500); }
    const ov = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await page.screenshot({ path: `${out}/${name}-${w}.png`, fullPage: !act || name.startsWith('new') });
    console.log(name, w, 'overflow', ov, 'errors', errs.length, errs.slice(0, 2).join(' | '));
    await ctx.close();
  }
}
await browser.close();
sql("DELETE FROM demos WHERE title LIKE 'Qa test %'");
