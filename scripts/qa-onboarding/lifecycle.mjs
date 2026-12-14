// The account lifecycle at its edges, mostly by API against a local server (DEV_CODES=1, EARLY_ACCESS=1).
//   BASE=http://localhost:8817 DEVLOG=/tmp/ob-wrangler.log node scripts/qa-onboarding/lifecycle.mjs
// Invitations (create, expiry, revocation, use counts, a race on a single-use code), existing members opening an
// invitation, duplicate emails, confirmation codes, sessions (cookie flags, expiry, sign-out everywhere), the derived
// address race, photo rules, revoked members signing in, and the intention question being asked once.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { chromium, BASE, ADMIN, check, uniq, failures, resetLimits, sqlLocal, resetLinkFor } from './lib.mjs';
resetLimits();
const PW = 'correct horse battery';
const b = await chromium.launch();
const ctx = () => b.newContext();
const post = async (c, path, data) => { const r = await c.request.post(BASE + path, { data, headers: { origin: BASE }, maxRedirects: 0 }); let j = {}; try { j = await r.json(); } catch { /* not json */ } return { status: r.status(), headers: r.headers(), ...j }; };
const get = async (c, path) => { const r = await c.request.get(BASE + path, { maxRedirects: 0 }); return { status: r.status(), loc: r.headers().location ?? '', text: await r.text() }; };
const one = (sql) => { const m = sqlLocal(sql).match(/"results":\s*\[\s*\{([^}]*)\}/); return m ? JSON.parse('{' + m[1] + '}') : null; };

// The admin from journey.mjs (it walks the team door); here signed in by password.
const adm = await ctx();
const al = await post(adm, '/api/auth/login', { email: ADMIN, password: PW });
if (!check(al.status === 200, 'admin signs in (run journey.mjs first)', String(al.status))) process.exit(1);
const invite = async (data = {}) => (await post(adm, '/api/access', { action: 'create', note: 'qa-life', uses: 1, days: 7, ...data })).code;
const uses = (code) => one(`SELECT uses, max_uses FROM access_invites WHERE code = '${code}'`);
async function join(c, email, code, extra = {}) { return post(c, '/api/auth/register', { email, password: PW, agree: true, adult: true, access: code, ...extra }); }
async function confirm(c) { const r = await post(c, '/api/auth/resend-verification', {}); return post(c, '/api/auth/confirm-code', { code: r.devCode }); }

// ---- Invitations ----
{
  const code = await invite({ uses: 2 });
  check(/^[a-z0-9]{8}$/.test(code || ''), 'admin makes an invitation', code);
  const c1 = await ctx();
  check((await join(c1, uniq('i1') + '@example.test', code)).status === 200, 'first use works');
  check(uses(code)?.uses === 1, 'use count is 1 after one account', JSON.stringify(uses(code)));
  // Revoked
  await post(adm, '/api/access', { action: 'revoke', code });
  const r = await join(await ctx(), uniq('i2') + '@example.test', code);
  check(r.status === 403 && r.field === 'invite', 'a revoked invitation makes no account', r.status + ' ' + r.error);
  check(uses(code)?.uses === 1, 'a refused use is not counted');
  // Expired
  const ex = await invite({ uses: 5 });
  sqlLocal(`UPDATE access_invites SET expires_at = ${Date.now() - 1000} WHERE code = '${ex}'`);
  const e = await join(await ctx(), uniq('i3') + '@example.test', ex);
  check(e.status === 403, 'an expired invitation makes no account', e.status + ' ' + e.error);
  const page = await get(await ctx(), '/invite/' + ex);
  check(/has been used|isn’t valid/.test(page.text) && !/Accept invitation/.test(page.text), 'an expired invitation link says it cannot be used');
  // A made-up code and a code with odd characters
  check((await join(await ctx(), uniq('i4') + '@example.test', 'zzzzzzzz')).status === 403, 'a made-up code makes no account');
  check((await join(await ctx(), uniq('i5') + '@example.test', "x' OR 1=1 --")).status === 403, 'an injection-shaped code is just refused');
  // Race: two people, one single-use code, at the same moment
  const race = await invite({ uses: 1 });
  const [ra, rb] = await Promise.all([join(await ctx(), uniq('ra') + '@example.test', race), join(await ctx(), uniq('rb') + '@example.test', race)]);
  check([ra.status, rb.status].sort().join() === '200,403', 'two sign-ups on one single-use code: exactly one account', ra.status + '/' + rb.status);
  check(uses(race)?.uses === 1, 'the single-use code is used once', JSON.stringify(uses(race)));
  // Race: one email twice on a two-use code; the loser's place is given back
  const two = await invite({ uses: 2 });
  const same = uniq('same') + '@example.test';
  const [s1, s2] = await Promise.all([join(await ctx(), same, two), join(await ctx(), same, two)]);
  check([s1.status, s2.status].sort().join() === '200,409', 'one email twice at once: one account, one plain refusal', s1.status + '/' + s2.status);
  check(uses(two)?.uses === 1, 'the refused duplicate does not burn a place', JSON.stringify(uses(two)));
}

// ---- Existing members and an invitation link ----
{
  const code = await invite();
  const who = uniq('have') + '@example.test';
  const c = await ctx();
  await join(c, who, await invite()); await confirm(c);
  const signedIn = await get(c, '/invite/' + code);
  check(signedIn.status === 302 && /\/(discover|world)/.test(signedIn.loc), 'a signed-in member opening an invitation goes to the app', signedIn.status + ' ' + signedIn.loc);
  const out = await ctx();
  const p = await get(out, '/invite/' + code);
  check(/Accept invitation/.test(p.text) && /Sign in/.test(p.text), 'signed out, the invitation offers Accept and Sign in');
  const dup = await join(out, who.toUpperCase(), code);
  check(dup.status === 409 && /sign/i.test(dup.error), 'an existing member who accepts is told to sign in (no second account)', dup.status + ' ' + dup.error);
  check(uses(code)?.uses === 0, 'the invitation is not burned by an existing member', JSON.stringify(uses(code)));
  const li = await post(out, '/api/auth/login', { email: '  ' + who.toUpperCase() + ' ', password: PW });
  check(li.status === 200, 'sign-in ignores case and spaces around the email');
}

// ---- Duplicate emails ----
{
  const base = uniq('dup');
  const c = await ctx();
  check((await join(c, base + '@Example.test', await invite())).status === 200, 'join with mixed case');
  check((await join(await ctx(), ' ' + base.toUpperCase() + '@EXAMPLE.TEST ', await invite())).status === 409, 'same email in other case and with spaces is refused');
  check((await join(await ctx(), base + '+band@example.test', await invite())).status === 200, 'plus-addressing is a different address (treated as typed)');
  const stored = one(`SELECT email FROM users WHERE email = '${base}@example.test'`);
  check(stored?.email === base + '@example.test', 'emails are stored trimmed and lowercase', JSON.stringify(stored));
}

// ---- Confirmation codes ----
{
  const a = await ctx(), z = await ctx();
  await join(a, uniq('ca') + '@example.test', await invite());
  const zr = await join(z, uniq('cz') + '@example.test', await invite());
  const ar = await post(a, '/api/auth/resend-verification', {});
  check(!!ar.devCode, 'resend gives a new code (DEV_CODES)');
  const cross = await post(z, '/api/auth/confirm-code', { code: ar.devCode });
  check(cross.status === 400, 'a code for another account does not confirm this one', String(cross.status));
  void zr;
  // Wrong five times: the code is dead even when right after
  const b2 = await ctx(); await join(b2, uniq('cw') + '@example.test', await invite());
  const good = (await post(b2, '/api/auth/resend-verification', {})).devCode;
  const wrong = String((Number(good) + 1) % 1e6).padStart(6, '0');
  for (let i = 0; i < 5; i++) await post(b2, '/api/auth/confirm-code', { code: wrong });
  check((await post(b2, '/api/auth/confirm-code', { code: good })).status === 400, 'after five wrong tries the code stops working');
  // Expired
  const b3 = await ctx(); await join(b3, uniq('ce') + '@example.test', await invite());
  const c3 = (await post(b3, '/api/auth/resend-verification', {})).devCode;
  const uid = one(`SELECT user_id FROM sessions ORDER BY created_at DESC LIMIT 1`)?.user_id; void uid;
  // Only the newest code works
  const c4 = (await post(b3, '/api/auth/resend-verification', {})).devCode;
  check(c3 === c4 || (await post(b3, '/api/auth/confirm-code', { code: c3 })).status === 400, 'an older code stops working once a new one is sent');
  check((await post(b3, '/api/auth/confirm-code', { code: c4 })).status === 200, 'the newest code confirms');
  // Resend limit: 8 an hour
  const b4 = await ctx(); await join(b4, uniq('cl') + '@example.test', await invite());
  let last = 200; for (let i = 0; i < 9; i++) last = (await post(b4, '/api/auth/resend-verification', {})).status;
  check(last === 429, 'resending is limited (8 an hour)', String(last));
}

// ---- Sessions ----
{
  const c = await ctx(); const email = uniq('sess') + '@example.test';
  const r = await join(c, email, await invite());
  const cookie = String(r.headers['set-cookie'] ?? '');
  const sl = cookie.split('\n').find((l) => l.startsWith('opus_session=')) ?? '';
  check(/HttpOnly/i.test(sl) && /SameSite=Lax/i.test(sl) && /Max-Age=2592000/.test(sl), 'session cookie: HttpOnly, SameSite=Lax, 30 days (Secure is added on https)', (cookie.split('\n').find((l) => l.startsWith('opus_session')) ?? '').replace(/opus_session=[^;]+/, 'opus_session=…'));
  await confirm(c);
  // Expired session: the next page goes to sign-in and keeps the address asked for
  const uidRow = one(`SELECT id FROM users WHERE email = '${email}'`);
  sqlLocal(`UPDATE sessions SET expires_at = ${Date.now() - 1000} WHERE user_id = '${uidRow.id}'`);
  const ex = await get(c, '/demos/new');
  check(ex.status === 302 && ex.loc === '/sign-in?next=%2Fdemos%2Fnew', 'an expired session lands on sign-in with the page asked for', ex.loc);
  // Sign in on two devices, change the password on one: the other is signed out
  const d1 = await ctx(), d2 = await ctx();
  await post(d1, '/api/auth/login', { email, password: PW }); await post(d2, '/api/auth/login', { email, password: PW });
  const ch = await post(d1, '/api/account/password', { current: PW, password: PW + '!' });
  check(ch.status === 200, 'password change', ch.status + ' ' + (ch.error ?? ''));
  check((await get(d2, '/discover')).status === 302, 'the other device is signed out after a password change');
  check((await get(d1, '/discover')).status === 200, 'this device stays signed in');
  // Reset password signs out everywhere else
  const d3 = await ctx(); await post(d3, '/api/auth/login', { email, password: PW + '!' });
  await post(await ctx(), '/api/auth/forgot', { email });
  const tok = await resetLinkFor(email);
  check(!!tok, 'reset link logged locally (no email service here)');
  if (tok) {
    const rs = await post(await ctx(), '/api/auth/reset', { token: tok, password: PW });
    check(rs.status === 200, 'reset works');
    check((await get(d3, '/discover')).status === 302 && (await get(d1, '/discover')).status === 302, 'a reset signs out every other device');
  }
  const lo = await post(d1, '/api/auth/logout', {});
  check(lo.status === 200 && (await get(d1, '/discover')).status === 302, 'sign out ends this session');
}

// ---- The derived address race and handle rules ----
{
  const name = 'Racer ' + crypto.randomBytes(3).toString('hex');
  const ppl = [];
  for (let i = 0; i < 2; i++) { const c = await ctx(); await join(c, uniq('h' + i) + '@example.test', await invite()); await confirm(c); ppl.push(c); }
  const place = one(`SELECT id FROM places LIMIT 1`)?.id;
  const [x, y] = await Promise.all(ppl.map((c) => post(c, '/api/profile', { displayName: name, primarySpecialty: 'producer', placeId: place })));
  check(x.status === 200 && y.status === 200, 'two people with the same name at the same moment both get a page', x.status + '/' + y.status + ' ' + (x.error ?? y.error ?? ''));
  const hs = [x.profile?.handle, y.profile?.handle];
  check(hs[0] && hs[1] && hs[0] !== hs[1], 'with different addresses', hs.join(' '));
  const typed = await post(ppl[1], '/api/profile', { displayName: name, primarySpecialty: 'producer', placeId: place, handle: hs[0] });
  check(typed.status === 409 && typed.field === 'handle', 'a typed address someone has is refused beside the field', typed.status + ' ' + typed.error);
  for (const [h, why] of [['world', 'reserved'], ['ab', 'short'], ['Bad_Name_' + crypto.randomBytes(2).toString('hex') + '!', 'characters']]) {
    const t = await post(ppl[1], '/api/profile', { displayName: name, primarySpecialty: 'producer', placeId: place, handle: h });
    check(t.status === 400 || (t.status === 200 && t.profile?.handle !== h), `a ${why} address is refused or cleaned (${h})`, t.status + ' ' + (t.error ?? t.profile?.handle));
  }
}

// ---- Photos ----
{
  const c = await ctx(); await join(c, uniq('ph') + '@example.test', await invite()); await confirm(c);
  const place = one(`SELECT id FROM places LIMIT 1`)?.id;
  await post(c, '/api/profile', { displayName: 'Photo Test', primarySpecialty: 'producer', placeId: place });
  const up = async (buf, type) => { const r = await c.request.post(BASE + '/api/profile/image?slot=photo', { data: buf, headers: { 'content-type': type, origin: BASE } }); return { status: r.status(), ...(await r.json().catch(() => ({}))) }; };
  const heicFile = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypheic'), crypto.randomBytes(200)]);
  // In the browser the photo is re-encoded first: HEIC Chrome cannot read and files over 25 MB are explained beside the photo.
  const pc = await b.newContext({ storageState: await c.storageState() }); const pg = await pc.newPage();
  await pg.goto(BASE + '/start');
  if (await pg.isVisible('[data-photo]')) {
    await pg.setInputFiles('[data-photo]', { name: 'IMG_0001.HEIC', mimeType: 'image/heic', buffer: heicFile });
    await pg.waitForSelector('[data-photo-status].is-bad', { timeout: 8000 }).catch(() => {});
    check(/couldn’t read|JPEG/.test(await pg.textContent('[data-photo-status]')), 'a HEIC the browser cannot read is explained beside the photo', await pg.textContent('[data-photo-status]'));
    await pg.setInputFiles('[data-photo]', { name: 'huge.jpg', mimeType: 'image/jpeg', buffer: Buffer.alloc(26 * 1024 * 1024, 1) });
    await pg.waitForFunction(() => /too large/.test(document.querySelector('[data-photo-status]')?.textContent || ''), null, { timeout: 8000 }).catch(() => {});
    check(/too large/.test(await pg.textContent('[data-photo-status]')), 'a 26 MB photo is explained beside the photo', await pg.textContent('[data-photo-status]'));
  } else check(false, '/start shows the photo field for a confirmed member without a photo');
  await pc.close();
  // A JPEG with location data (an APP1 Exif segment holding "GPS"): stored without it.
  const real = fs.readFileSync(process.env.PHOTO || '/tmp/qa-img/cover-01.jpg');
  const exif = Buffer.from('Exif\0\0GPSLatitude 33.5207 N GPSLongitude 86.8025 W');
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 255]), exif]);
  const jpeg = Buffer.concat([real.subarray(0, 2), app1, real.subarray(2)]);
  const ok = await up(jpeg, 'image/jpeg');
  check(ok.status === 200, 'a JPEG uploads', ok.status + ' ' + (ok.error ?? ''));
  if (ok.url) { const m = await c.request.get(BASE + ok.url); const body = (await m.body()).toString('latin1'); check(!/Exif|GPSLatitude/.test(body), 'its location data is stripped on the server'); }
  const heic = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypheic'), crypto.randomBytes(200)]);
  const h = await up(heic, 'image/heic');
  check(h.status === 415 && /JPEG/.test(h.error), 'a HEIC sent straight to the server is refused in plain words', h.status + ' ' + h.error);
  const big = await up(Buffer.alloc(6 * 1024 * 1024, 1), 'image/jpeg');
  check(big.status === 413 && /5 MB/.test(big.error), 'a huge file is refused in plain words', big.status + ' ' + big.error);
}

// ---- Revoked members, and accounts the gate does not let in ----
{
  const c = await ctx(); const email = uniq('rv') + '@example.test';
  await join(c, email, await invite()); await confirm(c);
  const id = one(`SELECT id FROM users WHERE email = '${email}'`).id;
  await post(adm, '/api/access', { action: 'end-member', member: id });
  const li = await post(await ctx(), '/api/auth/login', { email, password: PW });
  check(li.status === 403 && /ended/.test(li.error), 'an ended member signing in is told their access has ended', li.status + ' ' + li.error);
  await post(adm, '/api/access', { action: 'restore-member', member: id });
  check((await post(await ctx(), '/api/auth/login', { email, password: PW })).status === 200, 'after restore they sign in again');
}

// ---- The intention question is asked once ----
{
  const c = await ctx(); await join(c, uniq('in') + '@example.test', await invite()); await confirm(c);
  const place = one(`SELECT id FROM places LIMIT 1`)?.id;
  await post(c, '/api/profile', { displayName: 'Intent Test', primarySpecialty: 'producer', placeId: place });
  const pid = one(`SELECT p.id FROM profiles p JOIN users u ON u.id = p.owner_user_id WHERE u.email LIKE 'in%' ORDER BY p.created_at DESC LIMIT 1`)?.id;
  sqlLocal(`UPDATE profiles SET status = 'published' WHERE id = '${pid}'`);
  const first = await get(c, '/start');
  check(/What first\?/.test(first.text) && /data-intent-skip/.test(first.text), 'the live screen asks "What first?" with a visible Skip');
  const s = await post(c, '/api/intent', { intent: 'skip' });
  check(s.status === 200, 'Skip is recorded', String(s.status));
  const again = await get(c, '/start');
  check(!/What first\?/.test(again.text), 'after Skip it is never asked again');
}

await b.close();
process.exit(failures() ? 1 : 0);
