// Works and the résumé, as a new member with no reachable catalogue (the sandbox can't reach Spotify, Apple or Deezer):
// search fails plainly -> Add it by hand (title carried) -> validation -> artwork -> on the profile and /r/<id>;
// duplicates (same song twice, two spellings), Self-reported wording, edit and artwork persistence,
// another member claims a role, unpublish hides it, delete removes it. Needs journey.mjs first (OUT/new.json).
import fs from 'node:fs';
import { chromium, BASE, OUT, check, shot, watch, failures, newCtx, resetLimits } from './lib.mjs';
resetLimits();
const who = JSON.parse(fs.readFileSync(OUT + '/new.json'));
const ADMIN = process.env.ADMIN || 'admin-qa@example.test';
const PW = 'correct horse battery';
const ART = process.env.ART || '/tmp/qa-img/cover-02.jpg', ART2 = process.env.ART2 || '/tmp/qa-img/cover-03.jpg';
const PHONE = process.env.PHONE === '1';
const b = await chromium.launch();
const login = async (ctx, email, password) => (await ctx.request.post(BASE + '/api/auth/login', { data: { email, password }, headers: { origin: BASE } })).status();
const post = async (ctx, path, data) => { const r = await ctx.request.post(BASE + path, { data, headers: { origin: BASE } }); return { status: r.status(), ...(await r.json().catch(() => ({}))) }; };
const c = await newCtx(b, PHONE); check(await login(c, who.email, who.password) === 200, 'member signs in');
const p = await c.newPage(); const errs = watch(p, 'works');
const title = 'Midnight Drive ' + Date.now().toString(36).slice(-4);

await p.goto(BASE + '/works/mine'); await shot(p, 'mine-empty');
check(await p.isVisible('text=Add your first work') || await p.isVisible('text=On your profile'), 'My Works shows a way to add');

// Search with every catalogue unreachable
await p.goto(BASE + '/works/add');
const t0 = Date.now();
await p.fill('[data-q]', title);
await p.waitForFunction(() => !document.querySelector('[data-empty]').hidden || !document.querySelector('[data-failed]').hidden || document.querySelector('[data-results] .aw__cardbtn'), null, { timeout: 45000 }).catch(() => {});
const took = Date.now() - t0;
await shot(p, 'search-unreachable');
check(await p.isVisible('[data-failed]'), 'unreachable catalogues: says so (not "Nothing found")', took + 'ms ' + (await p.textContent('[data-failed-text]')));
const handHref = await p.getAttribute('[data-failed] a', 'href');
check(handHref?.includes('title=') , 'Add it by hand carries the typed title', handHref);
await p.click('[data-failed] a:has-text("Add it by hand")');
await p.waitForSelector('dialog[data-aw][open]');
check(await p.inputValue('[data-aw-form] [name=title]') === title, 'by-hand form opens with the title filled in');
await shot(p, 'by-hand-open');
// submit empty-ish: no artwork, no role
await p.click('[data-aw-submit]'); await p.waitForTimeout(300);
const err1 = await p.textContent('[data-aw-error]');
check(/artwork/i.test(err1) && /role|what you did/i.test(err1), 'missing artwork and role are said plainly', err1);
await shot(p, 'by-hand-errors');
await p.setInputFiles('[data-aw-file]', ART);
await p.selectOption('[data-aw-form] [name=role]', 'producer');
await p.click('[data-aw-submit]'); await p.waitForTimeout(300);
check(/artist/i.test(await p.textContent('[data-aw-error]')), 'producer needs the artist name');
await p.fill('[data-aw-form] [name=artist]', 'Kay Lane');
await p.locator('[data-aw-submit]').dblclick();
await p.waitForSelector('[data-aw-done]:not([hidden])', { timeout: 20000 });
await shot(p, 'by-hand-done');
const editHref = await p.getAttribute('[data-aw-edit]', 'href');
const id = editHref.split('/works/')[1].split('#')[0];
check(!!id, 'work added', id + ' ' + (await p.textContent('[data-aw-done-state]')));
await p.keyboard.press('Escape'); await p.waitForLoadState('load'); await p.waitForTimeout(800);
const n = await p.locator(`a[href="/works/${id}"]`).count();
check(n === 1, 'double click made one work', String(n));
const mineCount = (await post(c, '/api/releases', { quick: true, title, role: 'producer', artist: 'Kay Lane', kind: 'single' }));
check(mineCount.status === 409, 'same song by hand again is refused plainly', mineCount.error);
// the same song from catalogue search, spelled two ways, adds roles to the one work
const q1 = await post(c, '/api/works/quick', { work: { title: title + ' (feat. Someone)', artist: 'Kay Lane', kind: 'single' }, role: 'songwriter' });
const q2 = await post(c, '/api/works/quick', { work: { title: title + ' - Remastered 2026', artist: 'kay lane', kind: 'single' }, role: 'songwriter' });
check(q1.id === id && q1.existing && q2.id === id, 'same song from two sources is one work', JSON.stringify([q1.id, q2.id]));
const q3 = await post(c, '/api/works/quick', { work: { title: title + ' (Remix)', artist: 'Kay Lane', kind: 'single' }, role: 'producer' });
check(q3.id && q3.id !== id, 'a remix is its own work');
const q4 = await post(c, '/api/works/quick', { work: { title }, role: 'nope' });
check(q4.status === 400, 'no role, no credit (never guessed)', q4.error);

// The editor: Self-reported, edit, artwork persists
await p.goto(BASE + '/works/' + id); await shot(p, 'editor');
const ed = await p.locator('main').innerText();
check(/Self-reported/.test(ed) && !/\bConfirmed\b/.test(ed), 'own credits read Self-reported, never Confirmed');
await p.fill('[data-release] [name=description]', 'Late night record.');
await p.click('[data-release] button[type=submit]'); await p.waitForLoadState('load'); await p.waitForTimeout(600);
check(await p.inputValue('[data-release] [name=description]') === 'Late night record.', 'edit survives reload');
const before = await p.getAttribute('[data-cover]', 'style');
await p.setInputFiles('[data-cover-input]', ART2); await p.waitForSelector('[data-cover-status]:has-text("updated")', { timeout: 15000 }).catch(() => {});
await p.reload(); const after = await p.getAttribute('[data-cover]', 'style');
check(after && after !== before && /url\(/.test(after), 'new artwork persists after reload');

// Public: profile and /r/<id>, as the owner and as another member
await p.goto(BASE + '/' + who.handle); await shot(p, 'profile-with-work');
check((await p.locator('main').innerText()).includes(title), 'work on the profile');
const a = await newCtx(b, PHONE); check(await login(a, ADMIN, PW) === 200, 'another member signs in');
const ap = await a.newPage(); watch(ap, 'other');
await ap.goto(BASE + '/r/' + id); await shot(ap, 'release-other');
const rel = await ap.locator('main').innerText();
check(rel.includes(title) && /Producer/.test(rel) && /Songwriter/.test(rel) && /Kay Lane/.test(rel), 'release page shows roles and artist to another member');
check(!/verified/i.test(rel), 'no "verified" wording on credits');
await ap.goto(BASE + '/' + who.handle);
check((await ap.locator('main').innerText()).includes(title), 'another member sees the work on the profile');
const cl = await post(a, '/api/works/claim', { id, role: 'mixing-engineer' });
check(cl.status === 200 && cl.on, 'another member claims Mixing Engineer', JSON.stringify(cl));
await ap.goto(BASE + '/r/' + id);
check(/Mixing Engineer/.test(await ap.locator('main').innerText()), 'claimed role on the release page');
// Unpublish hides it from others (a member credited on it still sees it, by design: take the claim back first)
await post(c, '/api/releases/' + q3.id, { action: 'delete' });
check((await post(a, '/api/works/claim', { id, role: 'mixing-engineer', remove: true })).on === false, 'claim taken back');
await p.goto(BASE + '/works/' + id);
await post(c, '/api/releases/' + id, { action: 'unpublish' });
const hidden = await a.request.get(BASE + '/r/' + id);
check(hidden.status() === 404, 'unpublished: 404 for another member', String(hidden.status()));
await ap.goto(BASE + '/' + who.handle);
check(!(await ap.locator('main').innerText()).includes(title), 'unpublished: off the profile for others');
await post(c, '/api/releases/' + id, { action: 'publish' });
check((await a.request.get(BASE + '/r/' + id)).status() === 200, 'published again: visible');
// Delete
await p.goto(BASE + '/works/' + id);
await p.click('[data-delete]');
await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/works/' + id), { timeout: 10000 }), p.locator('dialog[open] [data-yes]').click()]);
check((await a.request.get(BASE + '/r/' + id)).status() === 404, 'deleted: gone');
console.log(errs.join('\n'));
await b.close();
process.exit(failures() ? 1 : 0);
