/**
 * Who is sent what (local only). The owner (bogo-fixture) changes their settings; a stranger, writer-test, reads every
 * address that could say something. Run after seed.sh, identity.py and login.mjs:  node scripts/qa-profiles/privacy.mjs
 */
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://localhost:4321';
if (!/localhost|127\.0\.0\.1/.test(BASE)) throw new Error('Local only.');
const jar = (h) => JSON.parse(fs.readFileSync(`/tmp/qa/${h}.json`)).cookies.map((c) => c.name + '=' + c.value).join('; ');
const O = jar('bogo-fixture'), S = jar('writer-test'), PID = 'qa-p-bogo-fixture', H = 'bogo-fixture';
const BIO = 'Southern soul, Memphis rap';
const get = async (path, cookie = S) => { const r = await fetch(BASE + path, { headers: { cookie }, redirect: 'manual' }); return { s: r.status, t: (await r.text()).split(BIO).join('').split('from Birmingham, Alabama').join('').replaceAll('Memphis rap', ''), h: r.headers }; };
const post = async (path, body, cookie = O) => { const r = await fetch(BASE + path, { method: 'POST', headers: { cookie, origin: BASE, 'content-type': 'application/json' }, body: JSON.stringify(body) }); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* not JSON */ } return { s: r.status, j, t }; };
let ok = 0, bad = 0; const t = (n, p, x = '') => { p ? ok++ : bad++; if (!p) console.log('FAIL', n, x); };
const me = (b) => post('/api/profile/identity', b);
const PLACES = ['/' + H, `/${H}/links`, `/api/world/${PID}`, `/api/world/${PID}/now`, `/api/feed?of=${H}`, `/api/availability/${H}`, '/api/world', '/api/discover', '/api/search?q=bogo', `/api/profile/people?of=${H}&list=connections`, `/api/profile/people?handle=${H}&list=followers`, '/world', '/search', '/account/world', '/network'];
const all = async (c = S) => Object.fromEntries(await Promise.all(PLACES.map(async (p) => [p, await get(p, c)])));
const was = (await (await fetch(BASE + '/api/profile/identity', { headers: { cookie: O } })).json());
const YEAR = String(was.identity.birth.year), LONG = new RegExp(`${YEAR}|birth_?year|"birth"|birthYear`, 'i');

try {
  // 1. The year never leaves, whatever is shown; age and birthday are said on the profile page only.
  for (const [age, birthday] of [['me', 'me'], ['all', 'me'], ['me', 'all'], ['all', 'all']]) {
    await me({ vis: { age, birthday } }); const r = await all();
    for (const [p, x] of Object.entries(r)) {
      t(`no birth year, age=${age} birthday=${birthday} ${p}`, !LONG.test(x.t), (x.t.match(LONG) ?? [])[0]);
      const says = [/\d\d years old|<dt>Age<\/dt><dd[^>]*>\d\d</.test(x.t), /Born March 14|March 14/.test(x.t)];
      if (p !== '/' + H) t(`age and birthday stay on the profile ${p}`, !says[0] && !says[1]); else t(`profile says what was chosen ${age} ${birthday}`, says[0] === (age === 'all') && says[1] === (birthday === 'all'), says);
    }
  }
  // 2. Everything to "Only me": none of it is sent anywhere.
  const keys = Object.keys(was.identity.vis); await me({ vis: Object.fromEntries(keys.map((k) => [k, 'me'])) });
  const words = ['Birmingham, Alabama', 'Memphis', 'Ableton', 'Quincy Jones', 'Night Drive', 'five-song', 'Finish the song', 'Vocalists', 'Velvet Static', 'open.spotify.com/artist', 'music.apple.com', 'instagram.com/bogofixture', 'example.com/bogo', 'Studio bookings', 'Magnolia Hours', 'Late Light', 'Creating since', 'rq-sheet'];
  const r = await all();
  for (const p of PLACES.slice(0, 6)) for (const w of words) t(`hidden "${w}" ${p}`, !r[p].t.includes(w));
  t('posts by address', JSON.parse(r[`/api/feed?of=${H}`].t).count === 0); t('hours by address', JSON.parse(r[`/api/availability/${H}`].t).available === false); t('Sounds on the World card', JSON.parse(r[`/api/world/${PID}/now`].t).demos.length === 0);
  // 3. Connections see "connections"; a stranger does not.
  await me({ vis: { tools: 'connections' } }); t('stranger is not a connection', !(await get('/' + H)).t.includes('Ableton'));
  // 4. The credit on the link page.
  await me({ vis: { works: 'all', credits: 'me' } }); t('hidden credits on the link page', !/Kind of Blue Collar/.test((await get(`/${H}/links`)).t));
  await me({ vis: was.identity.vis });
  // 5. Saves at the same moment keep each other's choices; the older screens' save too.
  for (let i = 0; i < 8; i++) {
    await me({ vis: { tools: 'all', languages: 'all', works: 'all' } });
    await Promise.all([me({ vis: { tools: 'me' } }), me({ vis: { languages: 'me' } }), me({ vis: { works: 'me' } }), post('/api/page', { sinceOnly: true, since: 2012 })]);
    const v = (await (await fetch(BASE + '/api/profile/identity', { headers: { cookie: O } })).json()).identity.vis; t(`four saves at once ${i}`, v.tools === 'me' && v.languages === 'me' && v.works === 'me', JSON.stringify([v.tools, v.languages, v.works]));
  }
  await post('/api/page', { tagline: was.identity.page.tagline }); t('an old save without its list opens nothing', (await me({})).j.identity.vis.works === 'me');
  await me({ vis: was.identity.vis });
  // 6. Blocked either way: a bare page.
  await post('/api/connections/block', { handle: 'writer-test' }); let b = await get('/' + H); t('blocked sees no facts', !/years old|Ableton|Memphis|Magnolia Hours/.test(b.t), (b.t.match(/years old|Ableton|Memphis|Magnolia Hours/) ?? [])[0]); t('blocked: lists', (await get(`/api/profile/people?handle=${H}&list=followers`)).s >= 400);
  t('blocked: name and picture only', !/Birmingham|schema\.org|instagram\.com\/bogofixture|Late nights|Producer/.test(b.t.replace(/<footer[\s\S]*?<\/footer>/g, '').replace(/<script(?! type="application)[\s\S]*?<\/script>/g, '')) && b.t.includes('Bogo Fixture'), (b.t.match(/.{30}(Birmingham|schema\.org|bogofixture|Late nights|Producer).{30}/) ?? [])[0]);
  t('blocked: no link page', (await get(`/${H}/links`)).s === 302);
  await post('/api/connections/block', { handle: 'writer-test', on: false });
  // 6b. A featured highlight goes with Highlights; the city keeps its precision and does not come back by itself; hours kept private take no requests.
  { const f = was.identity.page.featured, reel = { title: 'Fixture reel title', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' };
    { await post('/api/profile/extras', { portfolio: [reel] }); const id = (await import('../../src/lib/highlights.ts')).highlightId(reel.url); await me({ page: { featured: 'hl:' + id }, vis: { about: 'all' } }); t('featured highlight shown', (await get('/' + H)).t.includes(reel.title)); await me({ vis: { about: 'me' } }); t('featured highlight hidden', !(await get('/' + H)).t.includes(reel.title)); await me({ page: { featured: f }, vis: { about: was.identity.vis.about } }); await post('/api/profile/extras', { portfolio: was.profile.portfolio ?? [] }); }
    const loc = async () => (await me({})).j, city = (v) => post('/api/profile/visibility', { locationVisibility: v });
    await me({ vis: { location: 'connections' } }); await city('city'); await city('hidden'); t('City off in Settings is off for connections too', (await loc()).identity.vis.location === 'me');
    await city('region'); await me({ vis: { location: 'me' } }); await me({ vis: { location: 'all' } }); t('a region stays a region', (await loc()).profile.locationVisibility === 'region'); await city('city'); await me({ vis: { location: was.identity.vis.location } });
    await me({ vis: { availability: 'me' } }); const q = await post('/api/session-requests', { to: H, type: 'recording', mode: 'remote', minutes: 120, start: Date.now() + 9 * 864e5 }, S); t('hidden hours take no requests', q.s === 403, q.t); await me({ vis: { availability: was.identity.vis.availability } }); }
  // 7. Refusals write nothing; odd bodies are answered.
  const name = was.profile.displayName; let x = await me({ displayName: 'Half saved', socials: { instagram: 'https://not-instagram.example/x' } }); t('refused link stops the save', x.s === 400 && x.j.field === 'socials' && (await me({})).j.profile.displayName === name, x.t.slice(0, 90));
  for (const body of [null, 5, [], 'x']) t(`odd body ${JSON.stringify(body)}`, (await me(body)).s < 500); t('odd birth', (await me({ birth: 'x' })).s === 400); t('birth untouched', (await me({})).j.identity.birth.month === was.identity.birth.month);
  const now = new Date(); t('17 is refused', (await me({ birth: { month: 1, day: 1, year: now.getUTCFullYear() - 17 } })).s === 400); t('29 February without a year', (await me({ birth: { month: 2, day: 29, year: null } })).s === 200); t('29 February in a common year', (await me({ birth: { month: 2, day: 29, year: 1999 } })).s === 400); await me({ birth: was.identity.birth });
  // 8. Nobody else's page, no extra rights, no framing beyond the owner's own preview.
  const mass = await me({ verification: 'verified', distinction: 'founder', status: 'published', id: 'qa-p-writer-test', owner_user_id: 'x', vis: {} }); t('mass assignment', mass.s < 500 && mass.j.profile.id === PID); t('foreign site', (await fetch(BASE + '/api/profile/identity', { method: 'POST', headers: { cookie: O, origin: 'https://example.com', 'content-type': 'application/json' }, body: '{}' })).status === 403);
  t('signed out', (await fetch(BASE + '/api/profile/identity')).status === 401);
  for (const q of ['?as=connection', '?embed=1', '?edit=1', '?as=visitor&embed=1']) t(`stranger ${q}`, !/data-eye|pf-eye|\/account\/profile#/.test((await get('/' + H + q)).t.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '')));
  t('framing', (await get('/account?embed=1', O)).h.get('x-frame-options') === 'DENY' && (await get('/' + H + '?embed=1', O)).h.get('x-frame-options') === 'SAMEORIGIN');
} finally { await me({ vis: was.identity.vis, birth: was.identity.birth, page: { since: was.identity.page.since } }); await post('/api/connections/block', { handle: 'writer-test', on: false }); }
console.log(`${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
