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
const { overlap } = await import('../src/server/overlap.ts');

/** A viewer and a member who both know Ada, Ben and Dee, whose access has ended. `blocks` are [blocker, blocked]. */
function world({ page = {}, blocks = [] as [string, string][] } = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE connections (requester_id TEXT, addressee_id TEXT, status TEXT);
    CREATE TABLE blocks (blocker_id TEXT, blocked_id TEXT);
    CREATE TABLE profiles (id TEXT, owner_user_id TEXT, kind TEXT, status TEXT, handle TEXT, display_name TEXT, photo_key TEXT);
    CREATE TABLE releases (id TEXT, owner_user_id TEXT, status TEXT, title TEXT, cover_key TEXT, release_date TEXT);
    CREATE TABLE release_credits (release_id TEXT, user_id TEXT, status TEXT);
    INSERT INTO connections VALUES ('viewer','ada','accepted'), ('ada','member','accepted'), ('ben','viewer','accepted'), ('member','ben','accepted'),
      ('viewer','cy','accepted'), ('cy','member','pending'), ('viewer','member','accepted'),
      ('viewer','dee','accepted'), ('dee','member','accepted');
    INSERT INTO profiles VALUES ('p-ada','ada','musician','published','ada','Ada',NULL), ('p-ben','ben','musician','published','ben','Ben',NULL),
      ('p-cy','cy','musician','published','cy','Cy',NULL), ('p-dee','dee','musician','published','dee','Dee',NULL);
    INSERT INTO releases VALUES ('r1','member','published','Song',NULL,'2025-01-01');
    INSERT INTO release_credits VALUES ('r1','viewer','confirmed');`);
  for (const [a, b] of blocks) db.prepare('INSERT INTO blocks VALUES (?, ?)').run(a, b);
  const prepare = (sql: string) => {
    let args: Record<string, string> = {};
    const plain = sql.replace(/\?(\d)/g, '$a$1');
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
