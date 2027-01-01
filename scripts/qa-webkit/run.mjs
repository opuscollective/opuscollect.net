// The main screens and presses in a real WebKit engine (WebKitGTK on Linux, driven by WebKitWebDriver). It is the engine
// Safari is built on, NOT Safari and not an iPhone: no iOS bars, touch, glass rendering or installed app.
//   apt install webkit2gtk-driver xvfb;  BASE=http://localhost:8787 STATE=member.json OUT=/tmp/wk xvfb-run -a node scripts/qa-webkit/run.mjs
import { spawn } from 'node:child_process'; import fs from 'node:fs';
const B = process.env.BASE, OUT = process.env.OUT || '/tmp/wk', PORT = process.env.PORT || 4500 + (process.pid % 400), wait = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });
const d = spawn('WebKitWebDriver', ['--port=' + PORT], { stdio: 'ignore' }); process.on('exit', () => d.kill()); await wait(800);
let id = ''; const call = async (m, p, b) => { const r = await fetch(`http://127.0.0.1:${PORT}/session${id && '/' + id}${p}`, { method: m, headers: { 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }), j = await r.json(); if (j.value?.error) throw new Error(j.value.error + ': ' + String(j.value.message).slice(0, 160)); return j.value; };
const s = await call('POST', '', { capabilities: { alwaysMatch: { 'webkitgtk:browserOptions': { binary: process.env.MINIBROWSER || '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser', args: ['--automation'] } } } }); id = s.sessionId;
console.log('engine', s.capabilities.browserName, s.capabilities.browserVersion);
const js = (f, ...a) => call('POST', '/execute/async', { script: `const done=arguments[arguments.length-1];Promise.resolve((${f})(...arguments)).then(done,(e)=>done('ERR '+e))`, args: a });
const go = (u) => call('POST', '/url', { url: B + u }), size = (w, h) => call('POST', '/window/rect', { width: w, height: h });
let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log((v ? 'pass ' : 'FAIL ') + n + (v ? '' : '  ' + x)); };
const shot = async (n) => fs.writeFileSync(`${OUT}/${n}.png`, Buffer.from(await call('GET', '/screenshot'), 'base64'));
await call('POST', '/timeouts', { script: 15000, pageLoad: 25000 }); await go('/sign-in'); await size(1280, 860); await wait(1500); await shot('signin');
ok('the sign-in page draws', await js(() => !!document.querySelector('input[type=email]')));
for (const c of JSON.parse(fs.readFileSync(process.env.STATE, 'utf8')).cookies) await call('POST', '/cookie', { cookie: { name: c.name, value: c.value, path: '/', domain: 'localhost', secure: false, httpOnly: false, sameSite: 'Lax', expiry: Math.round(Date.now() / 1000) + 86400 } });
await go('/account/world'); await wait(800); console.log('cookies kept', (await call('GET', '/cookie')).map((c) => c.name).join(' ')); ok('signed in', await js(() => location.pathname === '/account/world'));
// A real click: WebKit's Back skips history made without one.
const tap = async (sel) => { const e = await call('POST', '/element', { using: 'css selector', value: sel }); await call('POST', `/element/${Object.values(e)[0]}/click`, {}); return true; };
const press = (sel) => js((q) => { const e = document.querySelector(q); if (!e) return 'nothing at ' + q; e.click(); return true; }, sel);
const pages = [['home', '/account/world'], ['search', '/search'], ['world', '/world'], ['sessions', '/world?show=sessions'], ['sounds', '/sounds'], ['messages', '/messages'], ['profile', '/' + (process.env.WHOM || 'producer-test')], ['lobby', '/sessions/new'], ['editprofile', '/account/profile'], ['collective', '/collective'], ['setup', '/start']];
const PART = process.env.PART || 'all'; // look | use | probe
if (PART !== 'use' && PART !== 'probe') for (const [w, h, k] of [[1280, 860, 'd'], [420, 860, 'p']]) {
  await size(w, h);
  for (const [n, u] of pages) {
    await go(u); await wait(n === 'world' || n === 'sessions' ? 2200 : 900);
    const r = await js(() => { const W = document.documentElement.clientWidth; return { at: location.pathname, over: document.documentElement.scrollWidth - W, W, main: (document.querySelector('main')?.innerText ?? '').trim().length, blank: [...document.querySelectorAll('.st-blank[data-i]')].filter((e) => e.offsetWidth > 20).some((e) => { const c = getComputedStyle(e, '::before'), d2 = getComputedStyle(e, '::after'); return c.content === 'none' && d2.content === 'none'; }) }; });
    ok(`${k} ${n} (${r.W}px) draws, nothing runs off the side`, r.at !== '/sign-in' && r.main > 20 && r.over <= 0 && !r.blank, JSON.stringify(r)); await shot(k + '-' + n);
  }
}
if (PART === 'probe') { await go('/account/world'); await wait(1200); console.log(JSON.stringify(await js(new Function('return (' + process.env.PROBE + ')()')))); await call('DELETE', ''); d.kill(); process.exit(0); }
if (PART === 'look') { await call('DELETE', ''); d.kill(); console.log(bad ? bad + ' wrong' : 'all right'); process.exit(bad ? 1 : 0); }
await size(1280, 860); await go('/account/world'); await wait(900);
// moving between places without a reload
await js(() => { window.__same = 1; }); await tap('#app-rail a[href="/search"]'); await wait(1300); ok('Search opens without a reload', await js(() => window.__same === 1 && location.pathname === '/search'));
ok('a sound plays from Search', (await tap('[data-fa-play]')) === true); await wait(1800);
const a = await js(() => { const s = window.opusPlayer?.state?.(); return { p: s && (s.playing ?? s.state), st: document.querySelector('[data-audio]')?.dataset.state, t: s?.at ?? s?.time }; }); console.log('      player', JSON.stringify(a));
await tap('#app-rail a[href="/account/world"]'); await wait(1300); const a2 = await js(() => ({ same: window.__same === 1, dock: !!document.querySelector('[data-dock], .dock, .pdock')?.offsetHeight, src: JSON.stringify(window.opusPlayer?.state?.()) })); ok('and is still there after moving on', a2.same && a2.dock, JSON.stringify(a2));
const y = await js(async () => { const e = document.scrollingElement; e.scrollTo(0, 700); await new Promise((r) => setTimeout(r, 400)); return e.scrollTop; }); await tap('#app-rail a[href="/sounds"]'); await wait(1200); await call('POST', '/back', {}); await wait(1500);
ok('Back returns to the same height', Math.abs((await js(() => document.scrollingElement.scrollTop)) - y) < 60, y + ' ' + await js(() => document.scrollingElement.scrollTop));
await press('[data-sheet-open="on-status"], .on__me button, .on__me'); await wait(700); ok('the status sheet opens', await js(() => !!document.querySelector('dialog[open]'))); await shot('d-status'); await js(() => { document.querySelector('dialog[open]')?.close(); });
await press('#rail-create, [data-create]'); await wait(500); await shot('d-create'); ok('Create opens with five', (await js(() => [...document.querySelectorAll('#create-menu a, #create-menu button')].filter((e) => e.offsetHeight).length)) >= 5);
await js(() => document.body.click()); await go('/account/world'); await wait(800);
await js(() => { const c = document.querySelector('article.fd-post, .fd-p, article'); const o = c?.querySelector('[data-pv-open], [data-act="comment"], [data-comment]'); o?.click(); }); await wait(1200); ok('a post opens', await js(() => !!document.querySelector('dialog[open]'))); await shot('d-post');
await call('DELETE', ''); d.kill(); console.log(bad ? bad + ' wrong' : 'all right'); process.exit(bad ? 1 : 0);
