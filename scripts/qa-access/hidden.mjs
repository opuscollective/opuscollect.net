// What Opus hides after a report stays hidden: a profile, a studio and a work, by every way their owner could bring them
// back. LOCAL only, DEV_CODES=1. Makes its own member and removes it.  BASE=http://localhost:8787 node scripts/qa-access/hidden.mjs
import { chromium, BASE, sqlLocal, uniq, resetLimits } from '../qa-onboarding/lib.mjs';
let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log((v ? 'pass ' : 'FAIL ') + n + (v ? '' : '  ' + x)); };
const headers = { origin: BASE }, code = 'h' + Math.random().toString(36).slice(2, 9), b = await chromium.launch(), c = await b.newContext();
resetLimits(); sqlLocal(`INSERT INTO access_invites(code,max_uses,created_at) VALUES('${code}',1,${Date.now()})`);
const post = async (p, data) => { const r = await c.request.post(BASE + p, { headers, data }); return { s: r.status(), ...(await r.json().catch(() => ({}))) }; };
const email = uniq('hid') + '@example.test', reg = await post('/api/auth/register', { email, password: 'correct horse battery', access: code, agree: true, adult: true });
await post('/api/auth/confirm-code', { code: reg.devCode });
const face = { displayName: 'Hidden Case', primarySpecialty: 'producer', placeId: 'us-al-birmingham' };
const made = await post('/api/profile', { ...face, publish: true }), pid = made.profile?.id;
ok('an ordinary page publishes', made.profile?.status === 'published', JSON.stringify(made));
const state = () => /\b(draft|published|hidden)\b/.exec(sqlLocal(`SELECT status AS s FROM profiles WHERE id = '${pid}'`).split('SELECT').pop())?.[1];
ok('their own switch still works: off', (await post('/api/profile', { ...face, publish: false })).profile?.status === 'draft' && state() === 'draft');
ok('and on again', (await post('/api/profile', { publishOnly: true })).profile?.status === 'published' && state() === 'published');
const work = await post('/api/releases', { title: 'Taken Down', kind: 'single', released: true, releaseDate: '2026-01-02' }), wid = work.release?.id ?? work.id;
if (wid) { const r = await post('/api/releases/' + wid, { action: 'publish' }); ok('a work publishes', r.s === 200, JSON.stringify(r)); } else ok('a work is made', false, JSON.stringify(work));
sqlLocal(`UPDATE profiles SET status = 'hidden' WHERE id = '${pid}'`);
for (const [n, p, d] of [['saving with publish', '/api/profile', { ...face, publish: true }], ['publish as it is', '/api/profile', { publishOnly: true }], ['turning it into a draft', '/api/profile', { ...face, publish: false }], ['an ordinary save', '/api/profile', face]]) { const r = await post(p, d); ok(`${n} leaves it hidden`, state() === 'hidden', r.s + ' ' + state()); }
{ const r = await post('/api/profile/visibility', { unpublish: true }); ok('unpublish in Settings leaves it hidden', state() === 'hidden', r.s + ' ' + state()); }
{ const h = await (await c.request.get(BASE + '/account/world')).text(); ok('Home says it is hidden, not unfinished', h.includes('Your page is hidden') && !h.includes('Finish your profile</h2>')); }
const say = await post('/api/profile', { publishOnly: true }); ok('and says why', say.s === 403 && /hidden this page/.test(say.error ?? ''), JSON.stringify(say));
sqlLocal(`UPDATE profiles SET status = 'published' WHERE id = '${pid}'`);
if (wid) {
  sqlLocal(`UPDATE releases SET status = 'draft' WHERE id = '${wid}'`); sqlLocal(`INSERT INTO reports (id, target_kind, target_id, reason, note, created_at, resolved_at, resolution) VALUES ('qa-${code}', 'work', '${wid}', 'copyright', '', 1, 2, 'hide')`);
  const r = await post('/api/releases/' + wid, { action: 'publish' }); ok('a work Opus took down stays down', r.s === 403 && /hidden this work/.test(r.error ?? ''), JSON.stringify(r)); sqlLocal(`DELETE FROM reports WHERE id = 'qa-${code}'`);
}
{ const st = await post('/api/business/studio', { name: 'Hidden Room', studioType: 'commercial', placeId: 'us-al-birmingham' }), sid = st.studio?.id ?? st.id; ok('a studio is made', !!sid, JSON.stringify(st));
  const was = () => /\b(draft|published|hidden)\b/.exec(sqlLocal(`SELECT status AS s FROM profiles WHERE id = '${sid}'`).split('SELECT').pop())?.[1];
  sqlLocal(`UPDATE profiles SET status = 'hidden' WHERE id = '${sid}'`);
  for (const on of [true, false]) { const r = await post('/api/business/publish', { on }); ok(`a studio Opus hid stays hidden (${on ? 'publish' : 'draft'})`, r.s === 403 && /hidden this studio/.test(r.error ?? '') && was() === 'hidden', JSON.stringify(r) + was()); } }
await post('/api/account/delete', { password: 'correct horse battery', confirm: 'DELETE' }); await b.close(); console.log(bad ? bad + ' wrong' : 'all right'); process.exit(bad ? 1 : 0);
