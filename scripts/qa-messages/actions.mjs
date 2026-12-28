// Notifications answered in place, relationship actions beside a message request, and one count per event, against a LOCAL
// server. BASE=http://localhost:8788 node scripts/qa-messages/actions.mjs   (fixtures: qa-profiles/seed.sh, login.mjs; SHOTS=<folder>)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const { chromium, request } = createRequire(import.meta.url)('playwright');
const base = process.env.BASE || 'http://localhost:8788', shots = process.env.SHOTS;
if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(base)) throw new Error('local only');
const sql = (s) => { fs.writeFileSync('/tmp/qa/acts.sql', s); execFileSync('npx', ['wrangler', 'd1', 'execute', 'opus-db', '--local', '--file', '/tmp/qa/acts.sql', ...(process.env.PERSIST ? ['--persist-to', process.env.PERSIST] : [])], { stdio: 'ignore' }); };
let ok = 0, bad = 0;
const is = (n, v, more) => { if (v) ok++; else { bad++; console.log('FAIL', n, more === undefined ? '' : JSON.stringify(more).slice(0, 400)); } };
const as = (h) => request.newContext({ baseURL: base, storageState: `/tmp/qa/${h}.json`, extraHTTPHeaders: { origin: base } });
const [A, B, C, D] = await Promise.all(['bogo-fixture', 'producer-test', 'writer-test', 'demos-test'].map(as));
const u = (h) => (h === 'bogo' ? 'qa-u-bogo-fixture' : `qa-u-${h}-test`), T = Date.now(), H = 3_600_000;
const get = async (x, p) => { const r = await x.get(p); return { s: r.status(), d: await r.json().catch(() => null) }; };
const post = async (x, p, data) => { const r = await x.post(p, { data }); return { s: r.status(), d: await r.json().catch(() => null) }; };
const counts = async (x) => (await get(x, '/api/messages/unread')).d;
const notes = async (x) => (await get(x, '/api/notifications')).d.items;
const all = ['bogo', 'producer', 'writer', 'demos'].map((h) => `'${u(h)}'`).join();
const clean = `DELETE FROM rate_limits; DELETE FROM notifications WHERE user_id IN (${all}); DELETE FROM dm_reactions; DELETE FROM chat_prefs; DELETE FROM dm_messages; DELETE FROM conversations;
DELETE FROM connections WHERE requester_id IN (${all}) AND addressee_id IN (${all}); DELETE FROM follows WHERE follower_id IN (${all}); DELETE FROM blocks WHERE blocker_id IN (${all});
DELETE FROM open_session_invites WHERE session_id LIKE 'qaac-%'; DELETE FROM open_session_joins WHERE session_id LIKE 'qaac-%'; DELETE FROM open_sessions WHERE id LIKE 'qaac-%';`;
const session = (id, from, to) => `INSERT INTO open_sessions (id, host_user_id, title, start_at, end_at, timezone, place_id, status, created_at, updated_at, remote, visibility) SELECT '${id}', '${u('producer')}', 'Late Night', ${from}, ${to}, 'America/Chicago', (SELECT id FROM places LIMIT 1), 'open', ${T}, ${T}, 1, 'invite'; INSERT INTO open_session_invites (session_id, user_id, created_at) VALUES ('${id}', '${u('bogo')}', ${T}); INSERT INTO notifications (id, user_id, kind, actor_id, ref_id, data, created_at) VALUES ('n-${id}', '${u('bogo')}', 'session_invite', '${u('producer')}', '${id}', '{"title":"Late Night","href":"/sessions/${id}"}', ${T});`;
sql(clean + session('qaac-soon', T + H, T + 2 * H) + session('qaac-over', T - 3 * H, T - H));

// ── counts: one event, one place
let c = await counts(A); is('an invitation counts once, one that is over never', c.notifications === 1 && c.dm === 0 && c.messageRequests === 0, c);
await post(B, '/api/connections', { to: 'bogo-fixture', message: 'Let us work' }); await post(D, '/api/follow', { handle: 'bogo-fixture', on: true });
c = await counts(A); is('a connection request and a follower are two more', c.notifications === 3 && c.requests === 1, c);
let r = await post(C, '/api/messages', { to: 'bogo-fixture' }); const cb = r.d.id; await post(C, '/api/messages/' + cb, { body: 'Your drums', cid: 'qaac-1' + T });
c = await counts(A); is('a message request is under Messages only', c.messageRequests === 1 && c.dm === 0 && c.notifications === 3, c);
is('and is not a notification', !(await notes(A)).some((n) => /messag/i.test(n.line)));
await post(A, '/api/notifications', { action: 'seen' }); c = await counts(A);
is('looking reads the news; what waits keeps counting', c.notifications === 2, c);
let n = (await notes(A)).find((x) => x.kind === 'connection_request'); await post(A, '/api/notifications', { action: 'read', id: n.id });
is('opening a request is not answering it', (await counts(A)).notifications === 2 && (await notes(A)).find((x) => x.id === n.id).unread);
is('the ended Session is not listed', !(await notes(A)).some((x) => x.href.includes('qaac-over')));

// ── Session invitations
n = (await notes(A)).find((x) => x.kind === 'session_invite'); await post(A, '/api/notifications', { action: 'read', id: n.id });
is('opening an invitation is not answering it', (await counts(A)).notifications === 2 && n.acts[0].do === 'join', n);
await post(A, '/api/sessions/qaac-soon', { action: 'decline-invite' });
is('a declined invitation is not offered again', !(await notes(A)).some((x) => x.kind === 'session_invite') && (await counts(A)).notifications === 1, await counts(A));
sql(`INSERT INTO open_session_invites (session_id, user_id, created_at) VALUES ('qaac-soon', '${u('bogo')}', ${T}); UPDATE notifications SET read_at = NULL WHERE id = 'n-qaac-soon';`);
await post(B, '/api/sessions/qaac-soon', { action: 'uninvite', userId: u('bogo') }); is('nor one the host took back', !(await notes(A)).some((x) => x.kind === 'session_invite'));
sql(`INSERT INTO open_session_invites (session_id, user_id, created_at) VALUES ('qaac-soon', '${u('bogo')}', ${T}); UPDATE notifications SET read_at = NULL WHERE id = 'n-qaac-soon';`);

// ── connection requests
n = (await notes(A)).find((x) => x.kind === 'connection_request'); is('it offers Accept and Decline', n.acts.map((a) => a.do).join() === 'accept,decline', n);
is('nobody else can answer it', (await post(C, '/api/connections/' + n.connectionId, { action: 'accept' })).s === 404 && (await post(B, '/api/connections/' + n.connectionId, { action: 'accept' })).s === 400);
const two = await Promise.all([post(A, '/api/connections/' + n.connectionId, { action: 'accept' }), post(A, '/api/connections/' + n.connectionId, { action: 'accept' })]);
is('two presses at once accept once', two.filter((x) => x.s === 200).length === 1, two);
is('answered: gone from list and count', !(await notes(A)).some((x) => x.kind === 'connection_request') && (await counts(A)).notifications === 1);
n = (await notes(B)).filter((x) => x.kind === 'connection_accepted'); is('the other side hears it once, with Message', n.length === 1 && n[0].acts[0].on === '/messages?to=bogo-fixture', n);
await post(A, '/api/connections/' + n[0].connectionId, { action: 'remove' }); is('a connection that ended is no longer news', !(await notes(B)).some((x) => x.kind === 'connection_accepted') && (await counts(B)).notifications === 0, await counts(B));
r = await post(B, '/api/connections', { to: 'bogo-fixture' }); await post(B, '/api/connections/' + r.d.id, { action: 'withdraw' });
is('withdrawn: gone, and pressing it late is refused', !(await notes(A)).some((x) => x.kind === 'connection_request') && (await post(A, '/api/connections/' + r.d.id, { action: 'accept' })).s === 400 && (await counts(A)).notifications === 1);

// ── followers
n = (await notes(A)).find((x) => x.kind === 'follow'); is('a follower offers Follow back', n.acts[0]?.do === 'follow' && n.acts[0].on === 'demos-test', n);
await post(A, '/api/follow', { handle: 'demos-test', on: true }); await post(A, '/api/follow', { handle: 'demos-test', on: true });
n = (await notes(A)).find((x) => x.kind === 'follow'); is('followed: it says so', n.done === 'Following' && !n.acts.length, n);
is('they hear it once', (await notes(D)).filter((x) => x.kind === 'follow').length === 1);
is('following is not connecting', (await get(A, '/api/connections')).d.connected.every((x) => x.other.handle !== 'demos-test'));

// ── beside a message request
let t = (await get(A, '/api/messages/' + cb)).d; is('it says where I stand', t.rel?.conn === 'none' && t.rel.following === false && t.rel.followsYou === false, t.rel);
await post(A, '/api/follow', { handle: 'writer-test', on: true }); await post(A, '/api/connections', { to: 'writer-test' }); t = (await get(A, '/api/messages/' + cb)).d;
is('following and asking to connect leave the message request waiting', t.request === 'from-them' && t.rel.conn === 'sent' && t.rel.following === true, t);
r = (await get(C, '/api/connections')).d.incoming[0]; await post(C, '/api/connections/' + r.id, { action: 'accept' }); t = (await get(A, '/api/messages/' + cb)).d;
is('their yes to connecting does not accept the message', t.connected && t.request === 'from-them' && t.rel === null, t);
r = await post(D, '/api/messages', { to: 'producer-test' }); await post(D, '/api/messages/' + r.d.id, { body: 'Hi', cid: 'qaac-2' + T }); await post(D, '/api/connections', { to: 'producer-test' });
t = (await get(B, '/api/messages/' + r.d.id)).d; is('their connection request is named', t.rel.conn === 'received' && t.rel.connId, t.rel);
await post(B, '/api/messages/' + r.d.id, { action: 'accept' }); t = (await get(B, '/api/messages/' + r.d.id)).d; is('accepting the message leaves it waiting', !t.connected && t.rel.conn === 'received' && (await counts(B)).notifications === 1, [t.rel, await counts(B)]);
await post(B, '/api/connections/block', { handle: 'demos-test', on: true });
is('blocked: nothing of them is left', !(await notes(B)).some((x) => x.who.handle === 'demos-test') && (await counts(B)).notifications === 0 && (await counts(B)).messageRequests === 0, await counts(B));
await post(B, '/api/connections/block', { handle: 'demos-test', on: false });

// ── in the browser
sql(clean + session('qaac-soon', T + H, T + 2 * H));
await post(B, '/api/connections', { to: 'bogo-fixture', message: 'Heard your last tape. I’d like to build something.' }); await post(D, '/api/connections', { to: 'bogo-fixture' }); await post(C, '/api/follow', { handle: 'bogo-fixture', on: true });
const browser = await chromium.launch();
const open = async (w, h, theme) => { const phone = w <= 640, x = await browser.newContext({ storageState: '/tmp/qa/bogo-fixture.json', viewport: { width: w, height: h }, isMobile: phone, hasTouch: phone, deviceScaleFactor: shots ? 2 : 1 }); await x.addInitScript((v) => localStorage.setItem('opus.theme', v), theme); const p = await x.newPage(); p.on('pageerror', (e) => is('no page error', false, e.message)); return p; };
const bell = (w) => (w <= 960 ? '[data-mtop-bell]' : '#app-rail [data-rail-notes]');
const badge = (p, sel) => p.evaluate((s) => { const b = [...document.querySelectorAll(s)].find((e) => e.checkVisibility()); return b ? b.textContent : ''; }, sel);
for (const [w, h, theme] of [[1440, 900, 'light'], [390, 844, 'dark'], [320, 640, 'light']]) {
  const p = await open(w, h, theme); await p.goto(base + '/network'); await p.waitForTimeout(900);
  // The follower is read once the panel has been opened (at 390), the three that wait for an answer are not.
  const want = w === 320 ? '3' : '4'; is(`${w}: Notifications says ${want}`, await badge(p, (w <= 960 ? '.mtop ' : '#app-rail ') + '[data-hdr-home]') === want, await badge(p, '[data-hdr-home]'));
  is(`${w}: nothing says it twice`, await badge(p, '[data-hdr-req]') === '' && await badge(p, '[data-hdr-ses]') === '');
  await p.locator(bell(w)).click(); await p.waitForSelector('.nts__acts'); await p.waitForTimeout(500);
  const fit = await p.evaluate(() => { const b = document.querySelector('[data-notes-body]'); return { over: b.scrollWidth - b.clientWidth, cut: [...b.querySelectorAll('.btn-app')].filter((x) => x.scrollWidth > x.clientWidth + 1).length, small: innerWidth <= 640 ? [...b.querySelectorAll('.btn-app')].filter((x) => x.getBoundingClientRect().height < 36).length : 0 }; });
  is(`${w}: the panel fits`, !fit.over && !fit.cut && !fit.small, fit);
  if (shots) await p.screenshot({ path: `${shots}/${w}-${theme}-notifications.png` });
  if (w === 1440) {
    await p.locator('.nts__row', { hasText: 'your last tape' }).locator('[data-nt-do="accept"]').dblclick(); await p.waitForSelector('.mo-conn'); await p.waitForTimeout(700);
    is('Accept answers in place', (await p.locator('.nts__row', { hasText: 'your last tape' }).innerText()).includes('Connected') && p.url().endsWith('/network'));
    await p.locator('.nts__row [data-nt-do="follow"]').first().click(); await p.waitForSelector('.nts__done'); is('Follow back answers in place', (await p.locator('.nts__done').first().innerText()) === 'Following');
    await p.waitForTimeout(500); is('the count follows', await badge(p, '#app-rail [data-hdr-home]') === '2', await badge(p, '#app-rail [data-hdr-home]'));
    // answered somewhere else while the panel is open
    r = (await get(D, '/api/connections')).d.outgoing[0]; await post(D, '/api/connections/' + r.id, { action: 'withdraw' });
    await p.locator('[data-nt-do="decline"]').first().click(); await p.waitForTimeout(900); is('an old request says so and leaves', await p.locator('[data-nt-do="decline"]').count() === 0 && await p.locator('.nts__row').count() > 0);
    // the Session is still ahead: agreeing stays here
    await p.locator('[data-nt-do="join"]').click(); await p.waitForTimeout(900);
    const said = await p.evaluate(() => document.body.innerText); is('Join answers, or asks for Discord first', /You’re in/.test(said) || /sessions\/connect/.test(p.url()), p.url());
    await post(D, '/api/connections', { to: 'bogo-fixture' }); sql(clean + session('qaac-soon', T + H, T + 2 * H)); await post(B, '/api/connections', { to: 'bogo-fixture', message: 'Heard your last tape. I’d like to build something.' }); await post(D, '/api/connections', { to: 'bogo-fixture' }); await post(C, '/api/follow', { handle: 'bogo-fixture', on: true });
  }
  await p.goto(base + '/messages/requests?sample=25'); await p.waitForSelector('[data-ms-list] .ms-row'); await p.locator('[data-ms-list] .ms-row').first().click(); await p.waitForSelector('[data-ms-reqmore]'); await p.waitForTimeout(500);
  if (shots) await p.screenshot({ path: `${shots}/${w}-${theme}-request.png` });
  const has = await p.locator('[data-ms-conn]').count(); is(`${w}: their connection request is named`, has === 1);
  await p.locator('[data-ms-reqmore]').click(); await p.waitForTimeout(200);
  const items = await p.locator('[role="menuitem"]:visible').allInnerTexts(); is(`${w}: the rest waits behind ···`, items.join() === 'Accept connection request,Follow back,View profile,Report,Block' || items.join() === 'Accept connection request,Follow back,View profile,Block', items);
  if (shots) await p.screenshot({ path: `${shots}/${w}-${theme}-request-menu.png` });
  await p.locator('[role="menuitem"]:visible', { hasText: 'Accept connection' }).click(); await p.waitForTimeout(500);
  is(`${w}: connecting leaves the message waiting`, await p.locator('[data-ms-accept]').isVisible() && await p.locator('[data-ms-conn]').count() === 0);
  is(`${w}: no sideways overflow`, await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0);
  await p.context().close();
}
// the numbers a badge can carry
for (const [k, want] of [[0, ''], [1, '1'], [9, '9'], [10, '10'], [99, '99'], [140, '99+']]) {
  const p = await open(k % 2 ? 390 : 1440, 844, k > 9 ? 'dark' : 'light');
  await p.route('**/api/messages/unread', (x) => x.fulfill({ json: { dm: k, group: 0, messageRequests: 0, notifications: k, requests: k, sessions: k, inbox: true, signedIn: true } }));
  await p.goto(base + '/network'); await p.waitForTimeout(700); const where = k % 2 ? '.mtop ' : '#app-rail ';
  is(`${k}: both badges say "${want}"`, await badge(p, where + '[data-hdr-msg]') === want && await badge(p, where + '[data-hdr-home]') === want, [await badge(p, where + '[data-hdr-msg]'), await badge(p, where + '[data-hdr-home]')]);
  await p.context().close();
}
await browser.close(); sql(clean);
console.log(`${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
