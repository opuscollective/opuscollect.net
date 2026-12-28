import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';

// The server's own files are used as they are: the site's "@/..." names and imports without an ending are resolved here.
const src = new URL('../src/', import.meta.url);
registerHooks({
  resolve(spec, ctx, next) {
    if (!spec.startsWith('@/') && !spec.startsWith('.')) return next(spec, ctx);
    const base = spec.startsWith('@/') ? new URL(spec.slice(2), src) : new URL(spec, ctx.parentURL);
    const hit = ['', '.ts', '/index.ts'].map((end) => new URL(base.href + end)).find((u) => /\.\w+$/.test(u.pathname) && existsSync(u));
    return next(hit ? hit.href : spec, ctx);
  },
});
const { mutualCounts, overlap } = await import('../src/server/overlap.ts');

/** A viewer and a member who both know Ada, Ben and Dee, whose access has ended. `blocks` are [blocker, blocked]. */
function world({ page = {}, blocks = [] as [string, string][], vis = null as Record<string, string> | null, known = true } = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE connections (requester_id TEXT, addressee_id TEXT, status TEXT);
    CREATE TABLE blocks (blocker_id TEXT, blocked_id TEXT);
    CREATE TABLE profiles (id TEXT, owner_user_id TEXT, kind TEXT, status TEXT, handle TEXT, display_name TEXT, photo_key TEXT, location_visibility TEXT);
    CREATE TABLE releases (id TEXT, owner_user_id TEXT, status TEXT, title TEXT, cover_key TEXT, release_date TEXT);
    CREATE TABLE release_credits (release_id TEXT, user_id TEXT, status TEXT);
    INSERT INTO connections VALUES ('viewer','ada','accepted'), ('ada','member','accepted'), ('ben','viewer','accepted'), ('member','ben','accepted'),
      ('viewer','cy','accepted'), ('cy','member','pending'), ${known ? "('viewer','member','accepted')," : ''}
      ('viewer','dee','accepted'), ('dee','member','accepted');
    INSERT INTO profiles VALUES ('p-ada','ada','musician','published','ada','Ada',NULL,'city'), ('p-ben','ben','musician','published','ben','Ben',NULL,'city'),
      ('p-cy','cy','musician','published','cy','Cy',NULL,'city'), ('p-dee','dee','musician','published','dee','Dee',NULL,'city'), ('p-member','member','musician','published','member','Member',NULL,'city');
    INSERT INTO releases VALUES ('r1','member','published','Song',NULL,'2025-01-01');
    INSERT INTO release_credits VALUES ('r1','viewer','confirmed');`);
  if (vis) {
    db.exec('CREATE TABLE profile_identity (profile_id TEXT, birth_month INTEGER, birth_day INTEGER, birth_year INTEGER, data TEXT, vis TEXT, page TEXT)');
    db.prepare('INSERT INTO profile_identity VALUES (?, NULL, NULL, NULL, ?, ?, ?)').run('p-member', '{}', JSON.stringify(vis), '{}');
  }
  for (const [a, b] of blocks) db.prepare('INSERT INTO blocks VALUES (?, ?)').run(a, b);
  const prepare = (sql: string) => {
    let args: Record<string, string> = {};
    let n = 0; const plain = sql.replace(/\?(\d)/g, '$a$1').replace(/\?/g, () => '$a' + ++n);
    const st = {
      bind: (...v: string[]) => { args = Object.fromEntries(v.map((x, i) => ['a' + (i + 1), x])); return st; },
      all: async () => { const s = db.prepare(plain); s.setAllowUnknownNamedParameters(true); return { results: s.all(args) }; },
      first: async () => { const s = db.prepare(plain); s.setAllowUnknownNamedParameters(true); return s.get(args) ?? null; },
    };
    return st;
  };
  const WAITLIST = { get: async (k: string) => (k === 'page:p-member' ? JSON.stringify(page) : null), list: async () => ({ keys: [{ name: 'revoked:dee' }], list_complete: true }) };
  return { DB: { prepare }, WAITLIST } as unknown as Env;
}
const member = { userId: 'member', profileId: 'p-member' };

test('mutual connections are shown when the member shows their Connections, without anyone whose access has ended', async () => {
  const o = await overlap(world(), 'viewer', member);
  assert.equal(o.mutualCount, 2);
  assert.deepEqual(o.mutuals.map((m) => m.name), ['Ada', 'Ben']);
});

test('Connections switched off: no mutual count and no names, the rest is unchanged', async () => {
  const o = await overlap(world({ page: { hide: ['connections'] } }), 'viewer', member);
  assert.equal(o.mutualCount, 0);
  assert.deepEqual(o.mutuals, []);
  assert.equal(o.connected, true);
  assert.deepEqual(o.works.map((w) => w.id), ['r1']);
});

test('hiding another section does not hide mutual connections', async () => {
  assert.equal((await overlap(world({ page: { hide: ['photos'] } }), 'viewer', member)).mutualCount, 2);
});

test('someone blocked in either direction is not counted or named', async () => {
  for (const pair of [['viewer', 'ada'], ['ada', 'viewer']] as [string, string][]) {
    const o = await overlap(world({ blocks: [pair] }), 'viewer', member);
    assert.equal(o.mutualCount, 1);
    assert.deepEqual(o.mutuals.map((m) => m.name), ['Ben']);
  }
});

/** For suggestions: who knows whom, seen from the viewer. */
const links = {
  friends: new Map([['member', new Set(['ada', 'ben', 'dee', 'eve'])], ['other', new Set(['ada'])], ['stranger', new Set(['eve'])]]),
  mine: new Set(['ada', 'ben', 'dee']), hidden: new Set(['dee']),
};
const people = [member, { userId: 'other', profileId: 'p-other' }, { userId: 'stranger', profileId: 'p-stranger' }];

test('suggestions count mutual connections, without anyone whose access has ended or who is blocked', async () => {
  assert.deepEqual([...(await mutualCounts(world(), people, links))], [['member', 2], ['other', 1]]);
});

test('suggestions have no mutual count for someone who switched Connections off', async () => {
  assert.deepEqual([...(await mutualCounts(world({ page: { hide: ['connections'] } }), people, links))], [['other', 1]]);
});

test('suggestions show no count when the settings cannot be read', async () => {
  const env = world();
  env.WAITLIST.get = (async () => { throw new Error('KV'); }) as never;
  assert.equal((await mutualCounts(env, people, links)).size, 0);
});

test('suggestions follow the audience in the row, not the older switch', async () => {
  assert.deepEqual([...(await mutualCounts(world({ vis: { connections: 'connections' }, page: { hide: [] } }), people, links))], [['other', 1]]);
});

test('Connections kept to connections: a stranger gets no mutuals, a connection does', async () => {
  const vis = { connections: 'connections' };
  assert.equal((await overlap(world({ vis, known: false }), 'viewer', member)).mutualCount, 0);
  assert.equal((await overlap(world({ vis }), 'viewer', member)).mutualCount, 2);
});

test('the audience in the row leads, whatever an older copy of the page settings still says', async () => {
  assert.equal((await overlap(world({ vis: { connections: 'me' }, page: { hide: [] } }), 'viewer', member)).mutualCount, 0);
  assert.equal((await overlap(world({ vis: { connections: 'all' }, page: { hide: ['connections'] } }), 'viewer', member)).mutualCount, 2);
});
