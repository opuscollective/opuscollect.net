/**
 * What the independent review of the universal profile found, kept as checks. LOCAL build only, after seed.sh, seed-posts.mjs
 * and seed-works.mjs, with sign-ins in /tmp/qa/<handle>.json. It writes to the local database through wrangler and cleans up:
 *   BASE=http://localhost:8787 node scripts/qa-profiles/blueprint-review.mjs
 */
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { work } from './seed-works.mjs';
const { chromium, request } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://localhost:8787';
if (!/localhost|127\.0\.0\.1/.test(BASE)) throw new Error('Local only.');
let ok = 0, bad = 0; const t = (n, p, x = '') => { p ? ok++ : bad++; if (!p) console.log('FAIL', n, x); };
const sql = (q) => JSON.parse(execFileSync('npx', ['wrangler', 'd1', 'execute', 'opus-db', '--local', '--json', '--command', q], { stdio: ['ignore', 'pipe', 'ignore'] }).toString()).flatMap((r) => r.results ?? []);
const as = (h) => request.newContext({ baseURL: BASE, storageState: `/tmp/qa/${h}.json`, extraHTTPHeaders: { origin: BASE } });
const uid = (h) => `(SELECT owner_user_id FROM profiles WHERE handle = '${h}')`;
const A = await as('bogo-fixture'), P = await as('producer-test'), pics = fs.readdirSync('/tmp/qa-img').filter((f) => f.endsWith('.jpg')).slice(0, 3).map((f) => '/tmp/qa-img/' + f);
const save = (id, data) => A.post('/api/releases/' + id, { data: { action: 'save', title: 'Review work', released: false, ...data } });
const shots = (id) => JSON.parse(sql(`SELECT media FROM releases WHERE id = '${id}'`)[0].media).shots.map((x) => x.k);

// Pictures: only what was taken off goes; a picture this tab never saw stays; other parts are not emptied.
const id = await work(A, { medium: 'photography', title: 'Review work', role: 'photographer' }, pics), [k1, k2, k3] = shots(id);
await save(id, { shots: [k2, k1] }); t('an unknown picture stays, at the end', shots(id).join() === [k2, k1, k3].join());
await save(id, { shots: [k2, k3], dropShots: [k1] }); t('a removed picture goes', shots(id).join() === [k2, k3].join());
t('its file goes too', (await A.get('/media/' + k1)).status() === 404 && (await A.get('/media/' + k2)).status() === 200);
const rel = sql(`SELECT r.id, r.links, r.genres, r.title FROM releases r WHERE r.owner_user_id = ${uid('bogo-fixture')} AND r.medium IS NULL AND r.links <> '{}' LIMIT 1`)[0];
if (rel) { await A.post('/api/releases/' + rel.id, { data: { action: 'save', title: rel.title } }); const n = sql(`SELECT links, genres FROM releases WHERE id = '${rel.id}'`)[0]; t('a short save keeps links and genres', n.links === rel.links && n.genres === rel.genres); }

// A credit that is taken back stops asking.
const waits = async () => ((await (await P.get('/api/notifications')).json()).items ?? []).filter((x) => x.kind === 'credit_request' && x.href === '/r/' + id).length;
const cr = await (await A.post(`/api/releases/${id}/credits`, { data: { role: 'retoucher', handle: 'producer-test' } })).json();
t('the request is listed', (await waits()) === 1);
const nid = (await (await P.get('/api/notifications')).json()).items.find((x) => x.kind === 'credit_request' && x.href === '/r/' + id)?.id;
await P.post('/api/notifications', { data: { read: nid, id: nid, action: 'read' } });
t('opening it does not answer it', sql(`SELECT read_at FROM notifications WHERE id = '${nid}'`)[0]?.read_at == null);
await A.post(`/api/releases/${id}/credits`, { data: { remove: cr.id } }); t('a removed credit stops asking', (await waits()) === 0 && sql(`SELECT read_at FROM notifications WHERE id = '${nid}'`)[0]?.read_at != null);

// Followers: someone who keeps their own lists private isn't named in other people's.
const lists = async () => JSON.stringify(await (await P.get('/api/profile/people?handle=bogo-fixture&list=followers')).json());
sql(`INSERT OR IGNORE INTO follows (follower_id, followee_id, created_at) VALUES (${uid('lens-test')}, ${uid('bogo-fixture')}, 1)`);
const vis = sql(`SELECT vis FROM profile_identity WHERE profile_id = (SELECT id FROM profiles WHERE handle = 'lens-test')`)[0]?.vis;
sql(`INSERT INTO profile_identity (profile_id, data, vis, page, updated_at) VALUES ((SELECT id FROM profiles WHERE handle = 'lens-test'), '{}', '{"followers":"all"}', NULL, 1) ON CONFLICT(profile_id) DO UPDATE SET vis = json_set(vis, '$.followers', 'all')`);
const seen = await lists(); t('an open follower is named', /lens-test/.test(seen), seen.slice(0, 120));
sql(`UPDATE profile_identity SET vis = json_set(vis, '$.followers', 'me') WHERE profile_id = (SELECT id FROM profiles WHERE handle = 'lens-test')`);
t('a private follower is not', !/lens-test/.test(await lists()));
if (vis === undefined) sql(`DELETE FROM profile_identity WHERE profile_id = (SELECT id FROM profiles WHERE handle = 'lens-test')`); else sql(`UPDATE profile_identity SET vis = '${vis.replace(/'/g, "''")}' WHERE profile_id = (SELECT id FROM profiles WHERE handle = 'lens-test')`);

// Works kept to themselves: no false zero.
const own = sql(`SELECT vis FROM profile_identity WHERE profile_id = (SELECT id FROM profiles WHERE handle = 'bogo-fixture')`)[0].vis;
sql(`UPDATE profile_identity SET vis = json_set(vis, '$.works', 'me') WHERE profile_id = (SELECT id FROM profiles WHERE handle = 'bogo-fixture')`);
const html = await (await P.get('/bogo-fixture')).text(), head = html.slice(html.indexOf('class="pf-st'), html.indexOf('data-pft')); t('hidden Works are not counted as zero', head.length > 50 && !/Works?</.test(head), head.slice(0, 200));
sql(`UPDATE profile_identity SET vis = '${own.replace(/'/g, "''")}' WHERE profile_id = (SELECT id FROM profiles WHERE handle = 'bogo-fixture')`);

// Many posts, loaded as the end nears: Back returns to the same tiles and the same row.
sql(`INSERT OR REPLACE INTO posts (id, user_id, body, created_at, on_feed) WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 60) SELECT 'qa-many-' || i, ${uid('new-test')}, 'Many ' || i, ${Date.now()} - i * 60000, 1 FROM n`);
const b = await chromium.launch();
for (const w of [1440, 390]) {
  const c = await b.newContext({ storageState: '/tmp/qa/producer-test.json', viewport: { width: w, height: 800 }, isMobile: w < 700, hasTouch: w < 700 }); await c.route('**/api/guide', (r) => r.abort());
  const p = await c.newPage(); await p.goto(BASE + '/new-test'); await p.waitForTimeout(400);
  const n = () => p.locator('[data-grid] > *').count(), first = await n();
  for (let i = 0; i < 6; i++) { await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await p.waitForTimeout(350); }
  const many = await n(); t(w + ' more arrive', many > first + 20, `${first} ${many}`);
  await p.locator('[data-grid] .pt__a').nth(many - 7).scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
  for (const round of [1, 2]) {
    const y = await p.evaluate(() => scrollY); await p.locator('[data-grid] .pt__a').nth(many - 7).click(); await p.waitForURL('**/p/**'); await p.waitForTimeout(500);
    await p.goBack(); await p.waitForTimeout(700); const y2 = await p.evaluate(() => scrollY); t(`${w} Back, time ${round}: same tiles and row`, (await n()) === many && Math.abs(y - y2) < 4, `${many} ${await n()} ${y} ${y2}`);
  }
  await c.close();
}
await b.close();
sql(`DELETE FROM posts WHERE id LIKE 'qa-many-%'`); await A.post('/api/releases/' + id, { data: { action: 'delete' } });

// An account that goes takes the pictures of its works with it.
const N = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } }), pw = 'Correct-horse-9-battery', email = `qa-gone-${Date.now()}@example.com`;
const reg = await N.post('/api/auth/register', { data: { email, password: pw, agree: true, adult: true, kind: 'individual', displayName: 'Gone Test' } });
sql(`UPDATE users SET email_verified_at = 1 WHERE email = '${email}'`);
sql(`INSERT OR IGNORE INTO profiles (id, owner_user_id, kind, handle, display_name, status, created_at, updated_at) SELECT 'qa-gone', id, 'musician', 'qa-gone', 'Gone Test', 'published', 1, 1 FROM users WHERE email = '${email}'`);
const gid = await work(N, { medium: 'photography', title: 'Gone', role: 'photographer' }, pics.slice(0, 1));
if (!gid) t('account set up', false, reg.status() + ' ' + (await reg.text()).slice(0, 160));
else {
  const [gk] = shots(gid); t('its picture is served', (await A.get('/media/' + gk)).status() === 200);
  const del = await N.post('/api/account/delete', { data: { password: pw, confirm: 'DELETE' } }); t('the account goes', del.ok(), del.status() + ' ' + (await del.text()).slice(0, 120));
  t('its pictures go with it', (await A.get('/media/' + gk)).status() === 404);
}
console.log(`${ok} pass, ${bad} fail`); process.exit(bad ? 1 : 0);
