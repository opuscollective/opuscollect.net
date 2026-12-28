/**
 * Explore: who is shown what (local only). writer-test reads the page and every search while other members change what
 * they show. Run after qa-profiles/seed.sh, qa-profiles/login.mjs and a local `wrangler dev`:
 *   node scripts/qa-explore/verify.mjs      (about a minute: the catalogue is held 20 seconds, so hiding is checked after that)
 */
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
const BASE = process.env.BASE || 'http://localhost:4321';
if (!/localhost|127\.0\.0\.1/.test(BASE)) throw new Error('Local only.');
const dir = '.wrangler/state/v3/d1/miniflare-D1DatabaseObject/';
const db = new DatabaseSync(dir + fs.readdirSync(dir).find((x) => /^[0-9a-f]{40,}\.sqlite$/.test(x)));
const jar = (h) => JSON.parse(fs.readFileSync(`/tmp/qa/${h}.json`)).cookies.map((c) => c.name + '=' + c.value).join('; ');
const O = jar('bogo-fixture'), S = jar('writer-test'), P = jar('producer-test'), t = Date.now();
const get = async (path, cookie = S) => { const r = await fetch(BASE + path, { headers: { cookie }, redirect: 'manual' }); const x = await r.text(); return { s: r.status, t: x, h: r.headers }; };
const ask = async (q, more = '', c = S) => JSON.parse((await get('/api/explore?q=' + encodeURIComponent(q) + more, c)).t);
const send = async (method, path, body, cookie = O) => (await fetch(BASE + path, { method, headers: { cookie, origin: BASE, 'content-type': 'application/json' }, body: JSON.stringify(body) }));
const page = async (c = S) => JSON.parse((/data-explore-page[^>]*>([\s\S]*?)<\/script>/.exec((await get('/explore', c)).t) ?? [])[1] ?? 'null');
const rows = (r) => [...(r.top ? [r.top] : []), ...r.sections.flatMap((s) => s.rows)], has = (r, k) => rows(r).some((x) => x.key === k);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let ok = 0, bad = 0; const is = (n, p, x = '') => { p ? ok++ : bad++; if (!p) console.log('FAIL', n, x); };
const session = (id, host, title, vis, start, remote = 1) => db.prepare("INSERT OR REPLACE INTO open_sessions (id, host_user_id, title, looking_for, start_at, timezone, place_id, address, spots, status, created_at, updated_at, remote, visibility) VALUES (?, ?, ?, 'Vocalists', ?, 'America/Chicago', (SELECT place_id FROM profiles WHERE owner_user_id = ?), 'https://secret.example/room', 5, 'open', ?, ?, ?, ?)").run(id, host, title, start, host, t, t, remote, vis);
const clear = () => { db.exec("DELETE FROM open_sessions WHERE id LIKE 'qa-x-%'"); db.exec("DELETE FROM rate_limits"); };
const BOGO = 'person:qa-p-bogo-fixture';

const was = JSON.parse((await get('/api/profile/identity', O)).t).identity.vis;
try {
  clear();
  session('qa-x-live', 'qa-u-producer-test', 'Zephyr room', 'public', t - 6e5); session('qa-x-priv', 'qa-u-demos-test', 'Zephyr private', 'invite', t - 6e5);
  // Visitors get nothing.
  for (const p of ['/explore', '/api/explore?q=bogo']) { const r = await fetch(BASE + p, { redirect: 'manual' }); is('visitor ' + p, r.status === 302 || r.status === 401, r.status); }
  is('visitor cannot save', (await fetch(BASE + '/api/explore', { method: 'POST', headers: { origin: BASE, 'content-type': 'application/json' }, body: '{"save":"x"}' })).status === 401);
  is('never cached', /no-store/.test((await get('/api/explore?q=bogo')).h.get('cache-control') ?? ''));
  // Sessions: the public one is there with its seat; the private one is nowhere, and no address ever leaves.
  let pg = await page(), raw = JSON.stringify(pg);
  is('live public Session on the page', pg.live.some((s) => s.title === 'Zephyr room' && s.seat === 'none'));
  is('private Session is nowhere', !/Zephyr private/.test(raw)); is('no address on the page', !/secret\.example/.test(raw));
  is('private host is not marked live', !pg.people.some((p) => p.handle === 'demos-test' && p.live), 'demos-test');
  let r = await ask('zephyr'); is('search finds the public Session', has(r, 'session:qa-x-live')); is('search never finds the private one', !/private/.test(JSON.stringify(r))); is('no address in search', !/secret\.example/.test(JSON.stringify(r)));
  is('the host sees their own seat', (await page(P)).live.find((s) => s.title === 'Zephyr room')?.seat === 'in');
  // Sounds: public only, whoever asks for them by name.
  for (const q of ['Side B sketch', 'For A&R', 'Voice memo 14']) is('not found: ' + q, !rows(await ask(q)).some((x) => x.title === q));
  is('public Sound found', has(await ask('Late Light'), 'demo:qa-d-latelight')); is('only public Sounds on the page', !/Side B sketch|For A&R|Voice memo 14/.test(raw));
  is('never oneself on the page', !pg.people.some((p) => p.handle === 'writer-test'));
  // A Sound made private is gone from the next request.
  await send('PATCH', '/api/demos/qa-d-latelight', { audience: 'private' }); is('private at once: search', !has(await ask('Late Light'), 'demo:qa-d-latelight')); is('private at once: page', !/Late Light/.test(JSON.stringify(await page())));
  await send('PATCH', '/api/demos/qa-d-latelight', { audience: 'public' });
  // Saves: private to the member, only what exists for them.
  const w = (await page()).releases[0]; is('a release to save', !!w);
  is('save', (await send('POST', '/api/explore', { save: w.id, on: true }, S)).ok); is('saved on the page', (await page()).releases.find((x) => x.id === w.id)?.saved === true);
  is('nobody else sees it', !(await page(P)).releases.some((x) => x.id === w.id && x.saved)); is('in Saved on Home', (await get('/account/world?tab=saved')).t.includes('/r/' + w.id));
  is('unknown work refused', (await send('POST', '/api/explore', { save: 'nope', on: true }, S)).status === 404); is('let go', (await send('POST', '/api/explore', { save: w.id, on: false }, S)).ok);
  is('gone from Saved', !(await page()).releases.find((x) => x.id === w.id)?.saved);
  // Blocked, either way: at once, everywhere.
  for (const [who, from, to] of [['blocks', O, 'writer-test'], ['is blocked by', S, 'bogo-fixture']]) {
    is('found before', has(await ask('bogo fixture'), BOGO));
    const b = await send('POST', '/api/connections/block', { handle: to }, from); is('block', b.ok, b.status);
    r = JSON.stringify([await ask('bogo fixture'), await ask('Late Light'), await ask('producers in birmingham'), await page()]); is('member ' + who + ' viewer: gone', !/bogo-fixture|qa-d-latelight|"Bogo Fixture"/.test(r), (r.match(/.{60}(bogo-fixture|qa-d-latelight|"Bogo Fixture").{40}/) ?? [])[0]);
    db.exec('DELETE FROM blocks');
  }
  // A credit on somebody else's release: found by name, never once either has blocked the other, or its owner keeps credits to themselves.
  const other = db.prepare("SELECT id FROM releases WHERE owner_user_id = 'qa-u-disco-test' AND status = 'published' LIMIT 1").get().id;
  const cols = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'release_credits'").get().sql; void cols;
  db.prepare("INSERT OR REPLACE INTO release_credits (id, release_id, name, role, user_id, status, created_at) VALUES ('qa-x-credit', ?, 'Bogo Fixture', 'producer', 'qa-u-bogo-fixture', 'confirmed', ?)").run(other, t);
  // They also own a studio: its row must never stand in for their own settings.
  db.exec("INSERT OR REPLACE INTO profiles (id, owner_user_id, kind, handle, display_name, status, created_at, updated_at) VALUES ('zz-qa-x-studio', 'qa-u-bogo-fixture', 'studio', 'qa-x-studio', 'QA Studio', 'published', 1, 1)");
  const credited = async () => rows(await ask('produced by bogo fixture', '&type=release')).some((x) => x.key === 'work:' + other);
  await wait(21000); is('found through a credit', await credited());
  await send('POST', '/api/connections/block', { handle: 'writer-test' }); is('blocked: not found through a credit', !(await credited()) && !/Bogo Fixture/.test(JSON.stringify(await ask('dexter discography', '&type=release')))); db.exec('DELETE FROM blocks');
  // A request waiting on the reader is theirs to answer, not one they sent.
  db.exec("DELETE FROM connections WHERE id = 'qa-x-conn'"); db.prepare("INSERT INTO connections (id, requester_id, addressee_id, status, created_at) VALUES ('qa-x-conn', 'qa-u-one-test', 'qa-u-writer-test', 'pending', ?)").run(t);
  is('asked, not pending', (await page()).people.find((p) => p.handle === 'one-test')?.tie === 'asked'); db.exec("DELETE FROM connections WHERE id = 'qa-x-conn'");
  is('no join dates', !/"joined"/.test(JSON.stringify(await page())));
  // Works and credits kept to themselves, and not shown in World: gone once the catalogue is read again.
  const works = (await ask('bogo fixture', '&type=release')); is('works found through their maker', rows(works).length > 0);
  await send('POST', '/api/profile/identity', { vis: { works: 'me', credits: 'me', demos: 'me', posts: 'me' } }); db.exec("UPDATE profiles SET in_world = 0 WHERE handle = 'mina-sato-test'");
  await wait(21000);
  r = await ask('bogo fixture', '&type=release'); is('hidden works leave search', !rows(r).some((x) => x.sub?.includes('Bogo Fixture')), JSON.stringify(rows(r).map((x) => x.title)));
  pg = await page(); is('hidden works leave the page', !pg.releases.some((x) => /Bogo Fixture/.test(x.artist)) && !pg.people.find((p) => p.handle === 'bogo-fixture')?.works.length);
  is('credits kept to themselves, though they own a studio', !(await credited()));
  is('a narrowed Library is not on their card', !pg.people.find((p) => p.handle === 'bogo-fixture')?.sound && !rows(await ask('bogo fixture', '&type=person'))[0]?.play);
  is('narrowed posts are not on the page', !pg.posts.some((p) => p.by.href === '/bogo-fixture'));
  is('not in World = not in search', !rows(await ask('mina sato')).some((x) => x.handle === 'mina-sato-test')); is('nor on the page', !pg.people.some((p) => p.handle === 'mina-sato-test'));
  // Nothing private about anyone travels with the page.
  is('no emails, no user ids of others', !/@test\.local/.test(JSON.stringify(pg)) && !/"qa-u-(?!writer-test)/.test(JSON.stringify(pg)), (JSON.stringify(pg).match(/.{50}"qa-u-(?!writer-test).{30}/) ?? [])[0]);
  is('odd input', (await get('/api/explore?q=' + encodeURIComponent("%' OR 1=1 --") + '&type=zzz&on=%7C%7C')).s === 200); is('long input', (await get('/api/explore?q=' + 'a'.repeat(3000))).s === 200);
} finally {
  await send('POST', '/api/profile/identity', { vis: was }); await send('PATCH', '/api/demos/qa-d-latelight', { audience: 'public' });
  db.exec("UPDATE profiles SET in_world = 1 WHERE handle = 'mina-sato-test'"); db.exec('DELETE FROM blocks'); db.exec("DELETE FROM release_credits WHERE id = 'qa-x-credit'; DELETE FROM connections WHERE id = 'qa-x-conn'; DELETE FROM profiles WHERE id = 'zz-qa-x-studio'"); if (!process.env.KEEP) clear();
}
console.log(ok + ' ok, ' + bad + ' failed'); process.exit(bad ? 1 : 0);
