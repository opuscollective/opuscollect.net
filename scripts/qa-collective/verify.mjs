/**
 * Opus Collective: who becomes a member, and what its numbers give away. LOCAL ONLY.
 *   seed with scripts/qa-profiles/seed.sh, `npx wrangler dev --port 8787`, then: node scripts/qa-collective/verify.mjs <storage-state.json>
 * The state is a signed-in fixture (not an admin). It leaves that fixture published and as it was.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
const B = process.env.BASE || 'http://localhost:8787', root = new URL('../..', import.meta.url).pathname;
const state = JSON.parse(fs.readFileSync(process.argv[2]));
const cookie = state.cookies.map((c) => c.name + '=' + c.value).join('; ');
const sql = (q) => JSON.parse(execFileSync('npx', ['wrangler', 'd1', 'execute', 'opus-db', '--local', '--json', '--command', q], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })).at(-1).results;
const file = (f) => execFileSync('npx', ['wrangler', 'd1', 'execute', 'opus-db', '--local', '--json', '--file', f], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
let pass = 0, fail = 0; const ok = (c, w) => { if (c) pass++; else { fail++; console.log('FAIL', w); } };
const go = (p, o = {}) => fetch(B + p, { redirect: 'manual', ...o, headers: { origin: B, 'content-type': 'application/json', ...(o.anon ? {} : { cookie }), ...o.headers } });
const post = (p, b, o) => go(p, { method: 'POST', body: JSON.stringify(b), ...o });

// Signed out
for (const p of ['/collective', '/opus-collective', '/clans']) { const r = await go(p, { anon: true }); ok(r.status === 302 && /sign-in/.test(r.headers.get('location') ?? ''), 'signed out ' + p + ' ' + r.status); }
ok((await go('/api/collective', { anon: true })).status === 401, 'numbers need a member');

// The numbers
const me = (await (await go('/api/profile')).json()).profile;
const uid = sql(`SELECT owner_user_id u FROM profiles WHERE id='${me.id}'`)[0].u;
const r0 = await go('/api/collective'), f0 = await r0.json();
ok(/private/.test(r0.headers.get('cache-control')) && /no-store/.test(r0.headers.get('cache-control')), 'never cached');
ok(Object.keys(f0).sort().join() === 'birmingham,countries,live,members,online' && Object.values(f0).every(Number.isInteger), 'only counts: ' + JSON.stringify(f0));

const shown = (await (await go('/api/world')).json()).stats;
if (!/SHOW_SAMPLE_DATA="?1/.test(fs.readFileSync(root + '.dev.vars', 'utf8'))) {
  // World leaves out whoever is blocked either way, in its list and its number alike; /collective says one number to everybody.
  const pop = await (await go('/api/population')).json();
  ok(pop.world === shown.musicians, 'World says as many as it lists: ' + pop.world + ' / ' + shown.musicians);
  const blocked = sql(`SELECT COUNT(DISTINCT CASE WHEN blocker_id='${uid}' THEN blocked_id ELSE blocker_id END) n FROM blocks WHERE blocker_id='${uid}' OR blocked_id='${uid}'`)[0].n;
  ok(f0.members >= pop.world && f0.members - pop.world <= blocked, 'the Collective differs only by blocks: ' + f0.members + ' / ' + pop.world);
}

// Membership: once, by completing the profile
const role = () => JSON.stringify(sql(`SELECT * FROM users WHERE id='${uid}'`)[0], (k, v) => (/seen|updated/.test(k) ? undefined : v));
const place = () => JSON.stringify(sql(`SELECT place_id, location_visibility, show_on_map, in_world FROM profiles WHERE id='${me.id}'`)[0]);
const rows = () => sql(`SELECT * FROM org_memberships WHERE user_id='${uid}'`);
const r1 = role(), p1 = place();
sql(`DELETE FROM org_memberships WHERE user_id='${uid}'; UPDATE profiles SET status='draft' WHERE id='${me.id}'`);
ok(/find|complete|finish/i.test(await (await go('/collective')).text()) , 'a draft sees the page');
ok(rows().length === 0, 'a draft is not a member, and looking does not make one');
await Promise.all([post('/api/profile', { publishOnly: true }), post('/api/profile', { publishOnly: true }), post('/api/profile', { publishOnly: true })]);
const a = rows(); ok(a.length === 1, 'three publishes at once, one membership: ' + a.length);
sql(`UPDATE profiles SET status='draft' WHERE id='${me.id}'`);
ok((await post('/api/profile', { publishOnly: true })).ok, 'published again');
const b = rows(); ok(b.length === 1 && b[0].joined_at === a[0].joined_at, 'publishing again changes nothing');
const first = sql(`SELECT MIN(created_at) t FROM audit_log WHERE user_id='${uid}' AND action='profile.published'`)[0].t;
ok(a[0].joined_at === first, 'joined when first published');
ok(role() === r1, 'the account is untouched, its role included');
ok(place() === p1, 'where they are, and who sees it, is untouched');

// The reviewed backfill, twice
const all = () => sql('SELECT COUNT(*) n FROM org_memberships')[0].n;
const want = sql("SELECT COUNT(DISTINCT owner_user_id) n FROM profiles WHERE kind='musician' AND status='published'")[0].n;
file('scripts/collective-backfill.sql'); const n1 = all(); file('scripts/collective-backfill.sql');
ok(n1 === all() && n1 >= want, 'backfill is the same twice: ' + n1 + ' of ' + want);
ok(sql("SELECT COUNT(*) n FROM org_memberships WHERE source='existing' AND welcomed_at IS NULL")[0].n === 0, 'nobody already here is owed a welcome');
ok(sql("SELECT COUNT(*) n FROM org_memberships m JOIN profiles p ON p.owner_user_id=m.user_id AND p.kind='musician' GROUP BY m.user_id HAVING SUM(p.status='published')=0").length === 0, 'no drafts');
ok(rows()[0].joined_at === a[0].joined_at, 'the backfill leaves an existing row alone');

// One member hides their city, another leaves World: the numbers once their half minute has passed
const two = sql(`SELECT p.id, p.location_visibility v FROM profiles p JOIN places pl ON pl.id=p.place_id JOIN users u ON u.id=p.owner_user_id WHERE p.kind='musician' AND p.status='published' AND p.in_world=1 AND u.email_verified_at IS NOT NULL AND p.id<>'${me.id}' AND p.location_visibility IN ('city','metro') AND COALESCE(pl.metro_id,pl.id)='us-al-birmingham' AND p.handle NOT LIKE 'zz%' LIMIT 2`);
sql(`UPDATE profiles SET location_visibility='hidden' WHERE id='${two[0].id}'; UPDATE profiles SET in_world=0 WHERE id='${two[1].id}'`);
await new Promise((r) => setTimeout(r, 31e3));
const f1 = await (await go('/api/collective')).json();
sql(`UPDATE profiles SET location_visibility='${two[0].v}' WHERE id='${two[0].id}'; UPDATE profiles SET in_world=1 WHERE id='${two[1].id}'`);
ok(f1.members === f0.members - 1, 'a hidden city is still a member, someone who left World is not counted: ' + JSON.stringify([f0, f1]));
ok(f1.birmingham === f0.birmingham - 2, 'neither is counted in Birmingham');

// Groups: no way in, and everything behind them still there
for (const p of ['/clans', '/clans/new', '/organizations']) { const r = await go(p); ok(r.status === 302 && !/clans/.test(r.headers.get('location') ?? ''), p + ' ' + r.status + ' ' + r.headers.get('location')); }
ok((await post('/api/clans', { name: 'Nope' })).status >= 400, 'no new groups');
ok((await go('/api/group-chat')).ok, 'group conversations answer');
ok((await go('/api/messages')).ok, 'messages answer');
console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
