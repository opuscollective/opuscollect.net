// How Opus grows: a member's number of invitations, the most accounts, the two pauses, through the real pages and API.
// LOCAL only, DEV_CODES=1; ADMIN must be on ADMIN_EMAILS. No code is printed. Puts the ordinary rules back at the end.
//   BASE=http://localhost:4321 node scripts/qa-access/growth.mjs
import { chromium, BASE, ADMIN, sqlLocal, uniq, resetLimits } from '../qa-onboarding/lib.mjs';
let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log((v ? 'pass ' : 'FAIL ') + n + (v ? '' : '  ' + x)); };
const headers = { origin: BASE }, b = await chromium.launch(), PW = 'correct horse battery', N = 'QA growth ' + Date.now().toString(36);
resetLimits();
const who = async () => { const c = await b.newContext({ viewport: { width: 1280, height: 900 } }); const post = async (p, data) => { const r = await c.request.post(BASE + p, { headers, data }); return { s: r.status(), ...(await r.json().catch(() => ({}))) }; }; return { c, post, get: async (p) => { const r = await c.request.get(BASE + p); return { s: r.status(), t: await r.text() }; } }; };
const admin = await who(); let r = await admin.post('/api/auth/register', { email: ADMIN, password: PW, agree: true, adult: true });
if (r.devCode) await admin.post('/api/auth/confirm-code', { code: r.devCode }); else r = await admin.post('/api/auth/login', { email: ADMIN, password: PW });
const rules = (o = {}) => admin.post('/api/access', { action: 'rules', allowance: 3, capacity: '', membersPaused: false, joiningPaused: false, ...o });
const made = async (m, note = N) => { const x = await m.post('/api/access', { action: 'create', note, uses: 1, days: 14 }); return { ...x, code: x.link?.split('/invite/')[1] }; };
const join = (m, access) => m.post('/api/auth/register', { email: uniq('g') + '@example.test', password: PW, access, agree: true, adult: true });
const uses = (code) => +(/"uses":\s*(\d+)/.exec(sqlLocal(`SELECT uses FROM access_invites WHERE code = '${code}'`))?.[1] ?? -1);
const total = () => +/"n":\s*(\d+)/.exec(sqlLocal('SELECT COUNT(*) AS n FROM users'))[1];
try {
  r = await rules(); ok('an admin can set the rules', r.s === 200, JSON.stringify(r));
  // A member with a published page.
  const m = await who(), first = await made(admin); r = await join(m, first.code); ok('an admin invitation lets a member in', !!r.devCode, JSON.stringify(r).slice(0, 160)); await m.post('/api/auth/confirm-code', { code: r.devCode });
  ok('without a page there are none to give', (await made(m)).s === 403);
  const email = /"email":\s*"([^"]+)"/.exec(sqlLocal(`SELECT u.email FROM users u JOIN access_uses a ON a.user_id = u.id WHERE a.code = '${first.code}'`))[1], id = /"id":\s*"([^"]+)"/.exec(sqlLocal(`SELECT id FROM users WHERE email = '${email}'`))[1];
  sqlLocal(`INSERT INTO profiles (id, owner_user_id, kind, handle, display_name, status, created_at, updated_at) VALUES ('qa-gr-${id.slice(0, 12)}', '${id}', 'musician', 'qa-gr-${id.slice(0, 8).toLowerCase()}', 'Growth Test', 'published', ${Date.now()}, ${Date.now()})`);
  const a = [await made(m), await made(m), await made(m)], four = await made(m); ok('three each, and no more', a.every((x) => x.s === 200) && four.s === 403, [...a, four].map((x) => x.s).join());
  // One member's own number.
  ok('a member can’t change it', (await m.post('/api/access', { action: 'allowance', member: id, n: 50 })).s === 403 && (await m.post('/api/access', { action: 'rules', allowance: 50 })).s === 403);
  r = await admin.post('/api/access', { action: 'allowance', member: id, n: 5 }); const five = await made(m); ok('an admin can give one member more', r.s === 200 && five.s === 200, JSON.stringify(r));
  await admin.post('/api/access', { action: 'allowance', member: id, n: 0 }); ok('or none', (await made(m)).s === 403); ok('and their page says so', !/Make (an )?invitation/i.test((await m.get('/account/invite')).t));
  ok('links already sent still work', !!(await join(await who(), a[0].code)).devCode);
  for (const n of [-1, 51, 2.5, 'x']) ok('not ' + n, (await admin.post('/api/access', { action: 'allowance', member: id, n })).s === 400);
  await admin.post('/api/access', { action: 'allowance', member: id, n: '' }); ok('and back to the ordinary number', (await made(m)).s === 403);
  // Members' invitations paused: theirs wait, the team's go on.
  const team = await made(admin), guest = await who(); await rules({ membersPaused: true });
  r = await join(guest, a[1].code); ok('paused: a member’s link waits', r.s === 403 && /paused/.test(r.error ?? '') && uses(a[1].code) === 0, JSON.stringify(r));
  ok('the link’s page says it waits', /paused/.test((await guest.get('/invite/' + a[1].code)).t)); ok('members can’t make one', (await made(m)).s === 403);
  ok('a team link goes on', !!(await join(await who(), team.code)).devCode);
  await rules(); ok('and the waiting link works afterwards', !!(await join(guest, a[1].code)).devCode);
  // Joining paused: everyone waits; people who are in are not touched.
  const t2 = await made(admin); await rules({ joiningPaused: true }); r = await join(await who(), t2.code); ok('joining paused: nobody new', r.s === 403 && uses(t2.code) === 0, JSON.stringify(r)); ok('members are still in', (await m.get('/account/world')).s === 200);
  // Full: the last place goes to one person.
  const t3 = await made(admin); await rules({ capacity: total() + 1 }); const two = [await who(), await who()], race = await Promise.all([join(two[0], t2.code), join(two[1], t3.code)]);
  ok('the last place is taken once', race.filter((x) => x.devCode).length === 1, race.map((x) => x.s + ' ' + (x.error ?? '')).join(' | ')); ok('and only one invitation is spent', uses(t2.code) + uses(t3.code) === 1);
  ok('full says so', /full/.test((await join(await who(), uses(t2.code) ? t3.code : t2.code)).error ?? ''));
  for (const c of [0, -5, 'many']) ok('capacity can’t be ' + c, (await rules({ capacity: c })).s === 400); ok('nor the number 99', (await rules({ allowance: 99 })).s === 400);
  // The page itself.
  await rules(); const p = await admin.c.newPage(); p.setDefaultTimeout(8000); await p.goto(BASE + '/account/access/manage'); const f = p.locator('form[data-rules]'); await f.scrollIntoViewIfNeeded();
  await f.locator('[name=capacity]').fill('1000'); await f.locator('[name=allowance]').fill('4'); await f.locator('.sw:has([name=members])').click(); await f.locator('button[type=submit], button:not([type])').last().click(); await p.waitForTimeout(900); await p.goto(BASE + '/account/access/manage');
  ok('the page keeps what was saved', (await f.locator('[name=capacity]').inputValue()) === '1000' && (await f.locator('[name=allowance]').inputValue()) === '4' && !(await f.locator('[name=members]').isChecked()));
  if (process.env.SHOT) { await p.evaluate(() => { const s = new CSSStyleSheet(); s.replaceSync('.spot,.hint{display:none!important}'); document.adoptedStyleSheets = [s]; }); await f.scrollIntoViewIfNeeded(); await p.screenshot({ path: process.env.SHOT }); }
} finally { r = await rules(); sqlLocal(`DELETE FROM access_invites WHERE note = '${N}'`); await b.close(); }
ok('the ordinary rules are back', r.s === 200 && r.rules.allowance === 3 && r.rules.capacity === null);
console.log(bad ? bad + ' wrong' : 'all right'); process.exit(bad ? 1 : 0);
