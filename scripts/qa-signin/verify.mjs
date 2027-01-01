/**
 * The sign-in family, end to end in a real browser against a local server (never production):
 *   BASE=http://localhost:8793 node scripts/qa-signin/verify.mjs
 * Needs .dev.vars with EARLY_ACCESS=1, DEV_CODES=1 and the (fake) Discord keys, a migrated local database, and the
 * invitations made by scripts/qa-signin/seed.sql (npx wrangler d1 execute opus-db --local --file scripts/qa-signin/seed.sql).
 * Discord itself is never contacted: the way out is checked up to its address.
 */
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE ?? 'http://localhost:8793';
if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(BASE)) throw new Error('Local only.');
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let ok = 0; const bad = [];
const is = (name, pass, got = '') => { if (pass) ok++; else { bad.push(name); console.log('FAIL', name, got); } };
const stamp = Date.now().toString(36), PASS = 'a-long-password-9';
const open = async (o = {}) => { const c = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, extraHTTPHeaders: { 'cf-connecting-ip': `10.${Math.random() * 250 | 0}.${Math.random() * 250 | 0}.${Math.random() * 250 | 0}` }, ...o }); const p = await c.newPage(); p.on('pageerror', (e) => is('no script errors', false, e.message)); return p; };
const go = (p, u) => p.goto(BASE + u);
const ready = (p) => p.waitForSelector('[data-si-form][data-ready]', { state: 'attached' });
const path = (p) => new URL(p.url()).pathname;
const usePassword = (p) => p.click('.au__foot [data-si-switch]');
const devCode = async (p, s) => (await p.locator(s).textContent()).match(/\d{6}/)[0];

// One account first, through the invitation and the code, as a new person would.
const email = `si-${stamp}@test.local`;
{
  const p = await open();
  await go(p, '/invite/liveaaaa');
  is('live invitation offers Accept', await p.getByRole('link', { name: 'Accept invitation' }).isVisible());
  await go(p, '/sign-in');
  is('a held invitation is claimed from sign-in', (await p.locator('.au__foot p a').first().textContent()) === 'Claim your invitation');
  await p.locator('.au__foot p a').first().click(); await p.waitForURL('**/sign-up?setup=individual'); await p.waitForFunction(() => document.querySelector('[data-signup]') && !document.querySelector('[data-ghost]')); await p.waitForTimeout(500);
  const box = p.locator('[data-consent]');
  is('email comes first by default', await p.evaluate(() => !!(document.querySelector('[data-signup]').compareDocumentPosition(document.querySelector('.dcc')) & 4)));
  await p.locator('.dcc__btn').click();
  is('Discord waits for the 18+ and terms box', path(p) === '/sign-up' && await p.locator('[data-dcc-need]').isVisible() && !(await p.locator('.dcc__btn').getAttribute('data-busy') !== null));
  await p.fill('[data-signup] [name=email]', email); await p.fill('#su-pw', PASS);
  await p.click('[data-signup] [type=submit]'); await p.waitForSelector('[data-consent-row] .field__error');
  is('no account without the box', path(p) === '/sign-up');
  await box.check(); await p.click('[data-signup] [type=submit]');
  await p.waitForSelector('[data-su-code]:not([hidden])');
  is('the code field has the cursor', await p.evaluate(() => document.activeElement?.getAttribute('autocomplete') === 'one-time-code'));
  is('a new code is held back at first', await p.locator('[data-cc-resend]').isDisabled());
  // Joined but not confirmed. (An invited account is already let in, so /sign-in passes it on.)
  await p.locator('.otp input').fill(await devCode(p, '[data-cc-msg]')); await p.waitForURL('**/start');
  is('a confirmed new member lands on setup', path(p) === '/start');
  await p.context().close();
}

await Promise.all([
  (async () => { // password
    const p = await open(); await go(p, '/sign-in?next=/account'); await ready(p);
    is('uninvited people are offered early access', (await p.locator('.au__foot p a').first().getAttribute('href')) === '/sign-up?ask=1');
    is('it opens on the email alone', (await p.locator('[data-si-go]').textContent()) === 'Continue' && await p.evaluate(() => document.querySelector('[data-si-pw]').closest('.sm__pw').classList.contains('is-folded')));
    const h = () => p.locator('.au__main').evaluate((e) => e.getBoundingClientRect().height);
    const before = await h();
    await p.click('[data-si-go]');
    is('empty: asks for the email and goes there', (await p.locator('[data-si-form] [data-si-msg]').textContent()) === 'Enter your email address.' && await p.evaluate(() => document.activeElement?.name === 'email'));
    is('an error moves nothing', Math.abs((await h()) - before) < 1, `${before} ${await h()}`);
    await p.fill('[name=email]:visible', email); is('typing clears the error', (await p.locator('[data-si-form] [data-si-msg]').textContent()) === '');
    await usePassword(p); is('asking for a password keeps the email and goes to it', (await p.inputValue('[name=email]:visible')) === email && await p.evaluate(() => document.activeElement?.name === 'password'));
    is('and offers its recovery', await p.getByRole('link', { name: 'Forgot password?' }).isVisible());
    await p.fill('[name=password]', 'wrong-password'); await p.press('[name=password]', 'Enter');
    await p.waitForFunction(() => document.querySelector('[data-si-form] [data-si-msg]').textContent);
    is('wrong password: said beside the field, marked for screen readers', (await p.getAttribute('[name=password]', 'aria-invalid')) === 'true');
    is('wrong password never says which half was wrong', !/no account|not found/i.test(await p.locator('[data-si-form] [data-si-msg]').textContent()));
    await p.click('[data-peek]'); is('the password can be shown', (await p.getAttribute('[name=password]', 'type')) === 'text' && (await p.getAttribute('[data-peek]', 'aria-pressed')) === 'true');
    await p.fill('[name=password]', PASS);
    let posts = 0; p.on('request', (r) => { if (r.url().endsWith('/api/auth/login')) posts++; });
    await p.evaluate(() => { const f = document.querySelector('[data-si-form]'); f.requestSubmit(); f.requestSubmit(); f.requestSubmit(); });
    is('it hides again as it is sent', (await p.getAttribute('[name=password]', 'type')) === 'password');
    await p.waitForURL((u) => u.pathname === '/account'); is('three presses, one request', posts === 1, posts);
    is('the address asked for is where they land', path(p) === '/account');
    await go(p, '/sign-in'); is('a signed-in member is passed on', path(p) !== '/sign-in', path(p));
    await p.context().close();
  })(),
  (async () => { // code
    const p = await open(); await go(p, '/sign-in'); await ready(p);
    await p.fill('[name=email]:visible', 'nonsense'); await p.click('[data-si-go]');
    is('a bad address is caught before sending', (await p.locator('[data-si-form] [data-si-msg]').textContent()) === 'That email doesn’t look right.');
    await p.fill('[name=email]:visible', email); let sent = 0; p.on('request', (r) => { if (r.url().endsWith('/api/auth/login-code')) sent++; });
    await usePassword(p); await usePassword(p); await p.waitForTimeout(300);
    is('changing one’s mind sends nothing', sent === 0 && (await p.inputValue('[name=email]:visible')) === email, sent);
    await p.click('[data-si-go]');
    await p.waitForSelector('[data-si-code]:not([hidden])');
    is('Continue sends the code there', (await p.locator('[data-si-to]').textContent()) === email);
    is('the heading follows', (await p.locator('h1:visible:not([data-ghost])').textContent()) === 'Check your email');
    is('one h1 on the page', (await p.locator('h1:visible:not([data-ghost])').count()) === 1);
    is('Discord steps aside while a code is typed', !(await p.locator('.dcc:not([data-ghost])').isVisible()));
    is('resend is held, with its time', /New code in \d+s/.test(await p.locator('[data-si-resend]').textContent()));
    const code = await devCode(p, '[data-si-dev]'), wrong = code === '000000' ? '111111' : '000000';
    const paste = (t) => p.locator('[data-si-code] input').evaluate((i, t) => { const d = new DataTransfer(); d.setData('text', t); i.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, t);
    await paste(wrong); await p.waitForSelector('[data-si-code] .otp.is-bad');
    is('a wrong code is said in words', (await p.locator('[data-si-code] [data-si-msg]').textContent()).length > 5);
    await p.click('[data-si-email]'); is('Change email keeps what was typed', (await p.inputValue('[name=email]:visible')) === email && await p.locator('.dcc:not([data-ghost])').isVisible());
    await p.waitForTimeout(100); await usePassword(p); is('and a password is one press away', !(await p.evaluate(() => document.querySelector('[data-si-pw]').closest('.sm__pw').classList.contains('is-folded'))));
    await usePassword(p); await p.click('[data-si-go]'); await p.waitForSelector('[data-si-code]:not([hidden])');
    const fresh = await devCode(p, '[data-si-dev]');
    await paste(`Your code: ${fresh.slice(0, 3)} ${fresh.slice(3)}`);
    await p.waitForURL((u) => u.pathname !== '/sign-in'); is('a pasted code signs in by itself', true);
    const p2 = await p.context().newPage(); await p.context().clearCookies(); await go(p2, '/sign-in');
    is('next time it opens on codes', (await p2.locator('[data-si-go]').textContent()) === 'Continue');
    await p.context().close();
  })(),
  ...[390, 1440].map((width) => async () => { // one continuous screen, with motion on
    const p = await open({ viewport: { width, height: 900 }, isMobile: width < 700, hasTouch: width < 700 }); const at = `${width}: `, email = `si-${stamp}-${width}@test.local`; // its own account: codes replace one another
    await go(p, '/invite/liveaaaa'); await p.request.post(BASE + '/api/auth/register', { headers: { origin: BASE }, data: { email, password: PASS, agree: true, adult: true } }); await p.context().clearCookies();
    await go(p, '/sign-in'); await ready(p); await p.waitForTimeout(300); await p.evaluate(() => Promise.all(document.querySelector('.au__main').getAnimations({ subtree: true }).map((a) => a.finished.catch(() => 0))));
    let loads = 0; p.on('framenavigated', (f) => { if (f === p.mainFrame()) loads++; });
    await p.evaluate(() => { window.__kept = document.querySelector('canvas'); window.__cls = 0; new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (!e.hadRecentInput) window.__cls += e.value; })).observe({ type: 'layout-shift', buffered: true }); });
    const line = () => p.evaluate(() => { const e = [...document.querySelectorAll('.au__line')].find((l) => l.getClientRects().length), r = e.getBoundingClientRect(); return Math.round(r.top) + ',' + Math.round(e.querySelector('.au__go').getBoundingClientRect().right); });
    const lit = () => p.evaluate(() => { const e = [...document.querySelectorAll('.au__go')].find((l) => l.getClientRects().length); return +getComputedStyle(e, '::after').opacity; });
    const settles = async (get, want) => { for (let i = 0; i < 25; i++) { if ((await get()) === want) return true; await p.waitForTimeout(100); } return false; };
    // The page arrives with a short rise; measure once that has ended.
    await p.evaluate(() => Promise.all([...document.querySelectorAll('.au__main > *')].flatMap((e) => e.getAnimations()).map((a) => a.finished)));
    const start = await line(); is(at + 'the arrow rests until there is an address', await settles(lit, 0));
    await p.fill('[data-si-form] [name=email]', email); await p.waitForTimeout(350); is(at + 'then lights', await settles(lit, 1));
    await usePassword(p); await p.waitForTimeout(500); is(at + 'the arrow waits for the password', await settles(lit, 0), await p.evaluate(() => [document.querySelector('.sm__pw')?.className, document.querySelector('.au__foot [data-si-switch]')?.textContent, document.activeElement?.id, document.querySelectorAll('[data-ghost]').length].join(' | ')));
    const down = await p.waitForTimeout(400).then(() => p.evaluate(() => { const a = document.querySelector('[data-si-go]').getBoundingClientRect(), f = document.querySelector('[name=password]').getBoundingClientRect(); return Math.abs((a.top + a.bottom) / 2 - (f.top + f.bottom) / 2); })); is(at + 'and stands in its field', down < 1, down);
    await usePassword(p); await p.waitForTimeout(400);
    await p.click('[data-ask-open]'); await p.waitForTimeout(500);
    is(at + 'request access opens in place, with the address', path(p) === '/sign-up' && (await p.locator('h1:visible:not([data-ghost])').textContent()) === 'Request access' && (await p.inputValue('[data-ask] [name=email]')) === email);
    is(at + 'the line has not moved', await settles(line, start), `${start} ${await line()}`); is(at + 'the request waits for its box', await settles(lit, 0));
    await p.goBack(); await p.waitForTimeout(500); is(at + 'Back returns to sign-in', path(p) === '/sign-in' && await p.locator('[data-si-form]').isVisible() && (await p.inputValue('[data-si-form] [name=email]')) === email);
    await p.click('[data-ask-open]'); await p.click('[data-ask-close]'); await p.waitForTimeout(500); is(at + 'so does Sign in', path(p) === '/sign-in');
    await p.click('[data-si-go]'); await p.waitForSelector('[data-si-code]:not([hidden])'); await p.waitForTimeout(500);
    is(at + 'the code takes the same line', await settles(line, start), `${start} ${await line()}`); is(at + 'nothing is left over the form', await settles(() => p.locator('[data-ghost]').count(), 0));
    if (width > 1000) is(at + 'the address starts on the heading’s edge', await p.evaluate(() => Math.abs(document.querySelector('[data-si-to]').getBoundingClientRect().left - document.querySelector('.au__t').getBoundingClientRect().left) < 2));
    is(at + 'one planet, one page', loads === 0 || await p.evaluate(() => window.__kept === document.querySelector('canvas'))); is(at + 'no layout jumps', (await p.evaluate(() => window.__cls)) < 0.02, await p.evaluate(() => window.__cls));
    await p.locator('[data-si-code] input').fill(await devCode(p, '[data-si-dev]')); await p.waitForURL((u) => u.pathname !== '/sign-in'); is(at + 'and signs in', true);
    await p.context().close();
  }).map((f) => f()),
  ...[390, 1440].map((width) => async () => { // moving through the family without leaving the place, and into Opus
    const p = await open({ viewport: { width, height: 900 }, isMobile: width < 700, hasTouch: width < 700 }), at = `${width}, in place: `; await p.context().addInitScript(() => localStorage.setItem('opus.motion', 'fluid')); // Auto steps down when a software renderer struggles
    await go(p, '/sign-in'); await ready(p); await p.waitForTimeout(1200);
    let loads = 0; p.on('request', (r) => { if (r.isNavigationRequest() && r.frame() === p.mainFrame()) loads++; });
    await p.evaluate(() => { window.__kept = document.querySelector('canvas'); });
    const head = async (t) => { await p.waitForFunction((t) => [...document.querySelectorAll('.au__main h1:not([data-ghost], [data-ghost] *)')].some((h) => h.getClientRects().length && h.textContent.trim() === t), t, { timeout: 8000 }).catch(() => {}); await p.waitForTimeout(450); return (await p.locator('h1:visible:not([data-ghost])').allTextContents()).join('|').trim() === t; };
    await p.fill('[data-si-form] [name=email]', email); await usePassword(p); await p.fill('[name=password]', 'never-carried'); await p.waitForTimeout(400);
    await p.locator('a[href^="/forgot-password"]').first().click(); is(at + 'recovery', await head('Reset password'), await p.locator('h1').allTextContents()); is(at + 'the address is kept, the password is not', (await p.inputValue('.au__main [name=email]')) === email && !(await p.content()).includes('never-carried'));
    is(at + 'its address is its own', path(p) === '/forgot-password');
    await p.click('.au__main [type=submit]'); is(at + 'its form works here', await p.waitForFunction(() => /on its way|sent|check your/i.test(document.querySelector('.au__main').innerText), null, { timeout: 8000 }).then(() => true, () => false), await p.locator('.au__main').innerText());
    await p.locator('.au__main a[href^="/sign-in"]').first().click(); is(at + 'back to sign-in', await head('Enter Opus') && path(p) === '/sign-in');
    await p.goBack(); is(at + 'Back', await head('Reset password') && path(p) === '/forgot-password'); await p.goForward(); is(at + 'Forward', await head('Enter Opus'));
    await p.click('[data-ask-open]'); is(at + 'request access', await head('Request access')); await p.goBack(); is(at + 'and Back from it', await head('Enter Opus') && path(p) === '/sign-in');
    await go(p, '/sign-up?ask=1'); loads = 0; await p.evaluate(() => { window.__kept = document.querySelector('canvas'); });
    await p.click('[data-su-other]'); await head('Join Opus'); await p.locator('.au__main form:visible input:visible').first().fill('nopeaaaa'); await p.locator('.au__main form:visible [type=submit]').first().click(); await p.waitForTimeout(1200);
    is(at + 'a wrong invitation is still refused', path(p) === '/sign-up' && !(await p.locator('[data-signup]:visible').count()));
    await p.locator('.au__main form:visible input:visible').first().fill('liveaaaa'); await p.locator('.au__main form:visible [type=submit]').first().click(); await p.waitForSelector('[data-signup]:visible'); await p.waitForTimeout(700);
    is(at + 'a good one opens the account form', path(p) === '/sign-up' && p.url().includes('setup=individual')); is(at + 'still no page load, the same planet', loads === 0 && await p.evaluate(() => window.__kept === document.querySelector('canvas')), loads);
    await p.locator('.dcc__btn').click(); is(at + 'Discord still waits for the box', path(p) === '/sign-up' && await p.locator('[data-dcc-need]').isVisible());
    await p.fill('[data-signup] [name=email]', `x-${stamp}@test.local`); await p.fill('#su-pw', PASS); await p.click('[data-signup] [type=submit]'); await p.waitForSelector('[data-consent-row] .field__error'); is(at + 'and so does an account', path(p) === '/sign-up');
    await p.context().clearCookies(); await go(p, '/sign-in?next=/account/world'); await ready(p); await p.waitForTimeout(800);
    if (await p.evaluate(() => document.querySelector('.sm__pw').classList.contains('is-folded'))) await usePassword(p);
    await p.fill('[name=email]:visible', email); await p.fill('[name=password]', PASS); await p.waitForTimeout(400);
    await p.addInitScript(() => { window.__in = document.documentElement; addEventListener('pagereveal', (e) => { window.__vt = !!e.viewTransition; }); new MutationObserver(() => { if (document.documentElement?.classList.contains('is-entering')) window.__entering = true; }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] }); });
    const went = []; p.on('request', (r) => { if (r.isNavigationRequest() && r.frame() === p.mainFrame()) went.push(new URL(r.url()).pathname); }); await p.click('[data-si-go]'); await p.waitForURL((u) => u.pathname.startsWith('/account'), { waitUntil: 'load' }); await p.waitForTimeout(300); is(at + 'one page load into Opus', went.length === 1, went.join());
    is(at + 'the planet carries into Home as one picture', await p.evaluate(() => window.__vt === true && window.__entering === true), await p.evaluate(() => [window.__vt, window.__entering, document.documentElement.className].join()));
    await p.waitForTimeout(1600); is(at + 'and leaves nothing behind', await p.evaluate(() => !/is-entering/.test(document.documentElement.className) && !sessionStorage.getItem('opus.arrive')));
    await p.context().close();
  }).map((f) => f()),
  (async () => { // the form arrives before its script: nothing typed reaches an address, nothing is sent twice
    const p = await open(); await go(p, '/sign-in'); await ready(p); await p.waitForTimeout(600);
    let hold = true; const sent = []; await p.route(/\/_astro\/.*\?v=|sign-up\.astro|forgot-password\.astro/, async (r) => { while (hold) await new Promise((f) => setTimeout(f, 50)); await r.continue().catch(() => {}); });
    await p.route('**/api/auth/{login-code,forgot,register}', async (r) => { sent.push(new URL(r.request().url()).pathname.split('/').pop()); await r.fulfill({ json: { ok: true } }); });
    const to = (h) => p.waitForFunction((h) => [...document.querySelectorAll('.au__main h1:not([data-ghost], [data-ghost] *)')].some((e) => e.getClientRects().length && e.textContent.trim() === h), h);
    await p.evaluate(() => { const a = document.createElement('a'); a.href = '/forgot-password'; a.id = 'tst'; a.textContent = 'x'; document.querySelector('.au__main').append(a); a.click(); }); await to('Reset password'); await p.waitForTimeout(500);
    await p.locator('.au__main a[href^="/sign-in"]').first().click(); await to('Enter Opus'); await p.waitForTimeout(500); await p.goBack(); await to('Reset password'); await p.waitForTimeout(500); await p.goForward(); await to('Enter Opus'); await p.waitForTimeout(500);
    await p.fill('[data-si-form] [name=email]', 'twice@test.local'); await p.locator('[data-si-form] [name=email]').press('Enter'); await p.waitForTimeout(200); is('held while its script is on the way', !sent.length && !p.url().includes('twice'));
    hold = false; await p.waitForSelector('[data-si-code]:not([hidden])'); await p.waitForTimeout(500); is('sent once, however often the scripts ran', sent.join() === 'login-code', sent.join());
    await p.evaluate(() => { location.hash = 'main'; }); await p.waitForTimeout(700); is('a hash change keeps the step', await p.locator('[data-si-code]').isVisible());
    await go(p, '/invite/liveaaaa'); hold = true; await p.getByRole('link', { name: 'Accept invitation' }).click(); if (await p.locator('.au__opt').count()) await p.locator('.au__opt').first().click(); await p.waitForSelector('[data-signup]'); await p.waitForTimeout(500);
    await p.fill('[data-signup] [name=email]', 'x@test.local'); await p.fill('#su-pw', 'SECRET-password'); await p.locator('#su-pw').press('Enter'); await p.waitForTimeout(400);
    is('a password never reaches the address', !p.url().includes('SECRET') && path(p) === '/sign-up', p.url()); hold = false; await p.context().close();
  })(),
  (async () => { // expiry, words only: the Worker's own answer is the same for wrong and expired
    const p = await open(); await p.clock.install(); await p.route('**/api/auth/login-code', (r) => r.fulfill({ json: { ok: true } })); await p.route('**/api/auth/login-verify', (r) => r.fulfill({ status: 400, json: { error: 'That code didn’t work.' } }));
    await go(p, '/sign-in'); await p.clock.runFor(3000); await ready(p); await p.fill('[name=email]:visible', 'x@test.local'); await p.click('[data-si-go]'); await p.waitForSelector('[data-si-code]:not([hidden])');
    await p.clock.fastForward(31_000); await p.clock.runFor(1000); is('resend opens after half a minute', await p.locator('[data-si-resend]').isEnabled());
    await p.clock.fastForward(601_000); await p.locator('[data-si-code] input').fill('123456'); await p.waitForSelector('[data-si-code] .is-bad');
    is('an old code is called expired', (await p.locator('[data-si-code] [data-si-msg]').textContent()) === 'That code has expired. Send a new one.');
    await p.context().close();
  })(),
  (async () => { // slow or missing script
    const p = await open(); let free; const gate = new Promise((r) => (free = r));
    await p.route(/\/_astro\/.*\.js/, async (r) => { await gate; await r.continue(); });
    await p.goto(BASE + '/sign-in', { waitUntil: 'commit' }); await p.waitForSelector('[data-si-go]');
    await p.fill('[name=email]:visible', email); await p.click('[data-si-go]');
    is('pressed before the script: stays, and nothing in the address', path(p) === '/sign-in' && !p.url().includes('password'));
    free(); await p.waitForSelector('[data-si-code]:not([hidden])', { timeout: 15000 }); is('then the code goes by itself', true);
    await p.context().close();
    const q = await open({ javaScriptEnabled: false }); await go(q, '/sign-in'); is('without scripts the form is still drawn', await q.locator('[data-si-go]').isVisible());
    is('and posts, never a password in the address', (await q.locator('[data-si-form]').getAttribute('method')) === 'post'); await q.context().close();
  })(),
  (async () => { // arrivals and doors
    const p = await open(); await go(p, '/sign-in?from=discord'); await ready(p);
    const first = () => p.evaluate(() => !!(document.querySelector('.dcc').compareDocumentPosition(document.querySelector('.si')) & 4));
    is('from Discord: Discord first', await first()); await go(p, '/sign-in'); is('and remembered', await first());
    is('email is still there', await p.locator('[name=email]:visible').isVisible());
    await p.route('**/api/discord/login*', () => { return new Promise(() => {}); });
    const busy = await p.evaluate(() => { const a = document.querySelector('.dcc__btn'); const held = []; addEventListener('click', (e) => held.push(e.defaultPrevented)); a.click(); a.click(); return [a.getAttribute('aria-busy'), ...held].join(); });
    is('Discord answers the press at once, and only once', busy === 'true,false,true', busy);
    await p.context().close();
    const q = await open(); await go(q, '/sign-in?note=Cancelled'); is('a message from Discord is shown', (await q.locator('.dcc__note').textContent()) === 'Cancelled');
    await go(q, '/sign-in?next=https://evil.test/'); is('an outside address is never followed', (await q.locator('[data-signin-mount]').getAttribute('data-next')) === '/account');
    for (const [code, words] of [['usedaaaa', 'has been used'], ['oldaaaaa', 'has expired'], ['endaaaaa', 'no longer active'], ['nopeaaaa', 'isn’t valid']]) {
      await go(q, '/invite/' + code); is(`${code}: ${words}`, (await q.locator('h1:visible:not([data-ghost])').textContent()).includes(words));
      is(`${code} is not remembered`, !(await q.context().cookies()).some((c) => c.name === 'opus_invite'));
      await go(q, '/sign-up?setup=individual'); is(`${code} opens no account form`, !(await q.locator('[data-signup]').count()));
    }
    const r = await q.request.post(BASE + '/api/auth/register', { headers: { origin: BASE }, data: { email: `no-${stamp}@test.local`, password: PASS, agree: true, adult: true, invite: 'usedaaaa' } });
    is('and the Worker refuses the account itself', r.status() === 403, r.status());
    const known = await q.request.post(BASE + '/api/auth/register', { headers: { origin: BASE }, data: { email, password: PASS, agree: true, adult: true } });
    is('without an invitation, a member’s address gets the same answer', known.status() === 403, known.status());
    await go(q, '/sign-up?ask=1'); await q.fill('[data-ask] [name=email]', `ask-${stamp}@test.local`); await q.check('[name=consent]'); await q.click('[data-ask] [type=submit]');
    await q.waitForFunction(() => document.querySelector('h1')?.textContent === 'You’re on the list'); is('early access can be requested', true);
    await go(q, '/forgot-password'); await q.fill('[name=email]:visible', `nobody-${stamp}@test.local`); await q.click('[type=submit]'); await q.waitForSelector('.notice--ok'); is('reset never says who has an account', /If that email/.test(await q.locator('.notice--ok').textContent()));
    await go(q, '/reset-password?token=bad'); await q.fill('#rs-pw', PASS); await q.click('[type=submit]'); await q.waitForSelector('.notice--error, .field__error'); is('a bad reset link says so', true);
    await q.context().close();
  })(),
  (async () => { // when the scenery fails, and for people who want it still
    const p = await open(); await p.route('**/images/earth/**', (r) => r.abort()); await go(p, '/sign-in'); await ready(p); await p.fill('[name=email]:visible', 'a@test.local'); is('no pictures: the form works', (await p.inputValue('[name=email]:visible')) === 'a@test.local'); await p.context().close();
    const q = await open({ reducedMotion: 'reduce' }); const got = []; q.on('request', (r) => got.push(r.url())); await go(q, '/sign-in'); await q.waitForTimeout(2500);
    is('reduced motion: the picture alone, nothing else fetched', !(await q.locator('canvas.is-on').count()) && !got.some((u) => /auth-(day|night|cloud)/.test(u))); await q.context().close();
  })(),
  (async () => { // links, targets, keyboard
    const p = await open({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });
    for (const u of ['/sign-in', '/sign-up', '/sign-up?ask=1', '/invite/liveaaaa', '/invite/usedaaaa', '/forgot-password', '/reset-password?token=x', '/verify-email', '/sign-up?setup=individual']) {
      await go(p, u);
      const r = await p.evaluate(() => { const out = { line: [], small: [] }; document.querySelectorAll('.au a, .au button').forEach((e) => { const b = e.getBoundingClientRect(); if (!b.width) return; if (getComputedStyle(e).textDecorationLine.includes('underline')) out.line.push(e.textContent.trim()); const a = getComputedStyle(e, '::after'), grow = a.position === 'absolute' && a.content !== 'none' ? 23 : 0; if (b.height + grow < 40 && !e.closest('.check')) out.small.push(e.textContent.trim() + b.height); }); return out; });
      is(`${u}: no underlines`, !r.line.length, r.line); is(`${u}: easy to press`, !r.small.length, r.small);
      is(`${u}: one heading`, (await p.locator('h1:visible:not([data-ghost])').count()) === 1);
    }
    await p.context().clearCookies(); await go(p, '/sign-in'); await ready(p);
    const order = []; for (let i = 0; i < 5; i++) { order.push(await p.evaluate(() => { const e = document.activeElement; return e.name || e.getAttribute('aria-label') || e.textContent.trim(); })); await p.keyboard.press('Tab'); }
    is('the keyboard goes down the form', order.join('|') === 'email|Continue|Continue with Discord|Use a password|Request access', order.join('|'));
    await go(p, '/sign-in'); await ready(p); await p.locator('[name=password]').evaluate((e) => { e.value = 'filled-by-a-manager'; e.dispatchEvent(new Event('input', { bubbles: true })); });
    is('a password manager’s fill opens the password', (await p.locator('[data-si-go]').textContent()) === 'Sign in');
    await go(p, '/sign-up?ask=1'); is('request access asks for one thing', (await p.locator('[data-ask] input:not([type=checkbox], [type=hidden])').count()) === 1);
    await p.click('[data-su-other]'); await p.waitForFunction(() => location.pathname === '/sign-up' && !document.querySelector('[data-ghost], [data-ask]')); is('the invitation code is one press away', (await p.locator('h1:visible:not([data-ghost])').textContent()) === 'Join Opus');
    await p.context().close();
  })(),
]);
await b.close();
console.log(`${ok} passed, ${bad.length} failed`); process.exit(bad.length ? 1 : 0);
