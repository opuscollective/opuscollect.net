// What a member sees when something goes wrong: the connection drops, the server refuses, the sign-in has ended.
// The same checks on a desktop Chrome window, an emulated Android phone (Pixel 7) and an emulated iPhone 14 (Chromium
// for all three: emulation, never a real device). LOCAL only.
//   BASE=http://localhost:4321 node scripts/qa-journeys/failures.mjs
import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const B = process.env.BASE || 'http://localhost:4321', WAV = process.env.WAV || '/tmp/qa-demo/latelight.wav';
const b = await chromium.launch(); let good = 0, bad = 0;
const drop = (r) => r.abort('internetdisconnected'), broken = (r) => r.fulfill({ status: 500, contentType: 'text/html', body: '<h1>error</h1>' });
const said = (p) => p.evaluate(() => [...document.querySelectorAll('#opus-toast, .toast, [role=alert], [role=status], .notice, [data-new-err], .field__err')].filter((e) => e.offsetParent !== null || getComputedStyle(e).position === 'fixed').map((e) => e.textContent.trim()).filter(Boolean).join(' | '));
for (const [name, dev] of [['desktop', { viewport: { width: 1440, height: 900 } }], ['android', devices['Pixel 7']], ['iphone', { ...devices['iPhone 14'], defaultBrowserType: undefined }]]) {
  const c = await b.newContext({ ...dev, storageState: '/tmp/qa/bogo-fixture.json', baseURL: B }); c.setDefaultTimeout(7000);
  const errs = []; const at = async (u) => { const p = await c.newPage(); p.on('pageerror', (e) => errs.push(u + ': ' + e.message)); await p.goto(u); await p.waitForTimeout(900); return p; };
  const t = async (n, f) => { let v, w = ''; try { v = await f(); } catch (e) { v = false; w = e.message.split('\n')[0]; } if (/Failed to fetch|Load failed|NetworkError/.test(String(v))) { w = 'the browser’s own words: ' + v; v = false; } v === false ? bad++ : good++; console.log(v === false ? 'FAIL' : 'pass', `${name}: ${n}`, v === true ? '' : v || w); };
  const vis = (p, s) => p.locator(s).locator('visible=true').first();
  const post = await at('/account/world');
  await t('a post that cannot be sent keeps its words and says why', async () => {
    await vis(post, '[data-sheet-open="fd-new"]').click(); await post.fill('[data-new-text]', 'Kept through a bad connection'); await post.route('**/api/posts*', drop); await vis(post, '[data-new-send]').click(); await post.waitForTimeout(1500);
    const s = await said(post); return (await post.inputValue('[data-new-text]')) === 'Kept through a bad connection' && !!s && (await post.locator('[data-new-send]').isEnabled()) && s; });
  await t('the server breaking is said in plain words, never as code', async () => {
    await post.unroute('**/api/posts*'); await post.route('**/api/posts*', broken); await vis(post, '[data-new-send]').click(); await post.waitForTimeout(1500); const s = await said(post); await post.unroute('**/api/posts*');
    return !!s && !/<h1|JSON|token|undefined/i.test(s) && (await post.inputValue('[data-new-text]')) !== '' && s; });
  await post.close();
  const like = await at('/account/world');
  await t('a like that fails goes back to what it was', async () => {
    const k = vis(like, '[data-post] [aria-pressed]'), was = await k.getAttribute('aria-pressed'); await like.route('**/api/**', drop); await k.click(); await like.waitForTimeout(1800); const now = await k.getAttribute('aria-pressed'); await like.unroute('**/api/**'); return now === was && (await said(like) || true); });
  await like.close();
  const msg = await at('/messages?to=producer-test');
  await t('a message that cannot be sent is kept, with a way to try again', async () => {
    await msg.waitForTimeout(600); const x = 'Lost signal ' + Date.now().toString(36); await vis(msg, '[data-ms-input]').fill(x); await msg.route('**/api/messages*/**', drop); await msg.route('**/api/messages*', drop); await vis(msg, '[data-ms-send], .ms-c button[type=submit]').click(); await msg.waitForTimeout(1500);
    const body = await msg.locator('main').innerText(), kept = body.includes(x) || (await vis(msg, '[data-ms-input]').inputValue()) === x; return kept && /try again|not sent|couldn|send again|connection/i.test(body + (await said(msg))) && (await said(msg) || 'said in the thread'); });
  await msg.close();
  const up = await at('/sounds/new?kind=demo');
  await t('an upload that is cut off says so and can be sent again', async () => {
    await up.setInputFiles('[data-file]', WAV); await up.waitForFunction(() => document.querySelector('[data-drop]').dataset.state !== 'empty'); await up.fill('input[name=title]', 'QA cut off'); await up.waitForTimeout(500);
    for (const r of await up.locator('input[name=rights]').all()) await r.check({ force: true }); await vis(up, '[data-save]').click(); await up.route('**/api/demos**', drop); await vis(up, '[data-publish]').click(); await up.waitForTimeout(2500); const s = await said(up);
    const still = /\/sounds\/new/.test(up.url()); await up.unroute('**/api/demos**'); await vis(up, '[data-publish]').click(); await up.waitForURL((u) => /\/sounds\/(?!new)/.test(u.pathname), { timeout: 15000 }); return still && !!s && s + ', then sent'; });
  await t('a file that is not music is refused in words', async () => {
    const p = await at('/sounds/new?kind=demo'); await p.setInputFiles('[data-file]', { name: 'notes.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('this is not a sound at all, only words') }); await p.waitForTimeout(1500); let s = (await said(p)) || (await p.locator('[data-drop]').innerText()); const pub = vis(p, '[data-save]');
    if (!/can.t|couldn|not|isn/i.test(s) && await pub.count()) { await p.fill('input[name=title]', 'QA not music').catch(() => {}); for (const r of await p.locator('input[name=rights]').all()) await r.check({ force: true }); await pub.click(); await vis(p, '[data-publish]').click(); await p.waitForTimeout(2000); s = await said(p); }
    const u = p.url(); await p.close(); return /\/sounds\/new/.test(u) && !!s && s.replace(/\s+/g, ' ').slice(0, 120); });
  await up.close();
  const ses = await at('/sessions/new');
  await t('a Session that cannot start stays on the start screen and says so', async () => {
    await ses.route('**/api/sessions*', drop); await vis(ses, '.rs__start').click(); await ses.waitForTimeout(2000); const s = await said(ses); return /\/sessions\/new/.test(ses.url()) && !(await ses.locator('[data-session][data-state=live]').count()) && (await vis(ses, '.rs__start').isEnabled()) && !!s && s; });
  await ses.close();
  const off = await at('/account/world');
  await t('offline: moving on does not lose the app, and coming back works', async () => {
    await c.setOffline(true); await off.waitForTimeout(400); const s = await said(off) || await off.locator('.linkbar').textContent(); await c.setOffline(false); await off.waitForTimeout(500); await off.evaluate(() => opusGo('/sounds')); await off.waitForURL('**/sounds'); return /offline/i.test(s) && s; });
  await off.close();
  await t('a sign-in that has ended leads to signing in, then back', async () => {
    const d = await b.newContext({ ...dev, storageState: '/tmp/qa/bogo-fixture.json', baseURL: B }), p = await d.newPage(); await p.goto('/account/world'); await p.waitForTimeout(600); await d.clearCookies(); await p.evaluate(() => opusGo('/messages') || (location.href = '/messages')); await p.waitForURL(/sign-in/, { timeout: 8000 }); const u = new URL(p.url()); await d.close(); return /messages/.test(decodeURIComponent(u.search)) && u.pathname + u.search; });
  await t('no script errors', async () => !errs.length || (console.log(errs.join('\n')), false)); await c.close();
}
await b.close(); console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
