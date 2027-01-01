// Search can be acted on where it stands, and a quiet Sessions panel says only what is true. LOCAL only, with the
// fixture members of scripts/qa-profiles.  BASE=… STATE=bogo-fixture.json OTHER=demos-test.json node scripts/qa-viewport/actions.mjs
import { chromium, sqlLocal } from '../qa-onboarding/lib.mjs';
const B = process.env.BASE, A = 'qa-u-bogo-fixture', D = 'qa-u-demos-test'; let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log((v ? 'pass ' : 'FAIL ') + n + (v ? '' : '  ' + x)); };
const clean = () => sqlLocal(`DELETE FROM open_sessions WHERE id = 'qa-act'; DELETE FROM blocks WHERE blocker_id = '${D}' AND blocked_id = '${A}'; DELETE FROM connections WHERE requester_id = '${A}' AND status = 'pending'; DELETE FROM demo_saves WHERE user_id = '${A}'; UPDATE member_presence SET invisible = 0 WHERE user_id = '${D}'`);
clean(); const b = await chromium.launch(), c = await b.newContext({ storageState: process.env.STATE, viewport: { width: 1280, height: 860 }, extraHTTPHeaders: {} }), p = await c.newPage(); p.setDefaultTimeout(8000);
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto(B + '/search'); const lead = p.locator('.dx-t--lg').first();
await lead.locator('[data-fa-play]').click(); await p.waitForFunction(() => document.querySelector('.dx-t--lg')?.dataset.state === 'playing'); ok('the lead sound plays in place, and Search stays', p.url().endsWith('/search'));
const other = p.locator('.dx-t[data-audio]:not(.dx-t--lg)').first(); await other.locator('[data-fa-play]').click(); await p.waitForTimeout(700);
ok('one sound at a time', (await p.locator('.dx-t[data-state="playing"], .dx-t[data-state="loading"]').count()) === 1 && (await lead.getAttribute('data-state')) !== 'playing');
await p.locator('#app-rail a[href="/sounds"]').click(); await p.waitForURL(/\/sounds/); await p.waitForTimeout(500); ok('it keeps playing on the next page', await p.evaluate(() => JSON.stringify(window.opusPlayer.state()).includes('"playing":true') || window.opusPlayer.state().playing === true));
await p.goto(B + '/search'); await lead.locator('[data-save]').click(); await p.waitForTimeout(600); await p.reload(); ok('Save is kept', (await lead.locator('[data-save]').getAttribute('aria-pressed')) === 'true');
await lead.locator('[data-save]').click(); await p.waitForTimeout(600); await p.reload(); ok('and can be taken back', (await lead.locator('[data-save]').getAttribute('aria-pressed')) === 'false');
const con = p.locator('[data-connect="demos-test"]'); await con.click(); await p.waitForFunction(() => document.querySelector('[data-connect="demos-test"]')?.textContent === 'Requested'); await p.reload();
ok('a person asked once is not asked again', (await p.locator('[data-connect="demos-test"]').count()) === 0);
// Sessions, nothing live
const t = Date.now(), ppl = async () => (await (await c.request.get(B + '/api/live?with=1')).json()).people;
ok('no past Session, no claim of one', !(await ppl()).some((x) => x.line === 'Created together'));
sqlLocal(`INSERT INTO open_sessions (id, host_user_id, title, start_at, end_at, timezone, place_id, status, created_at, updated_at, remote, visibility) VALUES ('qa-act', '${A}', 'Hook night', ${t - 3 * 864e5}, ${t - 3 * 864e5 + 72e5}, 'America/Chicago', 'us-birmingham', 'open', ${t}, ${t}, 1, 'private'); INSERT INTO open_session_joins (session_id, user_id, status, created_at, updated_at) VALUES ('qa-act', '${D}', 'accepted', ${t}, ${t})`);
let l = await ppl(), d = l.find((x) => x.handle === 'demos-test'); ok('someone from a past Session is offered', d?.line === 'Created together', JSON.stringify(l.slice(0, 3))); ok('a person who is not a connection is never said to be here', d && !d.here);
await p.goto(B + '/world?show=sessions'); await p.waitForSelector('.wses__rest'); ok('one quiet card, one way to start', (await p.locator('.wses a[href="/sessions/new"]:visible').count()) === 1); ok('the past Session is listed', /Hook night/.test(await p.locator('.wses').innerText()));
await p.locator('.wses__p[href*="producer-test"]').click(); await p.waitForURL(/sessions\/new\?with=producer-test/); await p.waitForTimeout(600); ok('choosing a person opens the lobby with them in it', /Pia/.test(await p.locator('main').innerText()));
sqlLocal(`INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES ('${D}', '${A}', ${t})`); ok('someone who blocked you is not offered', !(await ppl()).some((x) => x.handle === 'demos-test'));
const out = await b.newContext(); ok('nothing for someone signed out', (await out.request.get(B + '/api/live?with=1')).status() === 401);
ok('no script errors', !errs.length, errs[0]); clean(); await b.close(); console.log(bad ? bad + ' wrong' : 'all right'); process.exit(bad ? 1 : 0);
