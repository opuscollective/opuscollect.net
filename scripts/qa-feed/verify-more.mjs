// More pre-production checks for the feed, LOCAL server only: what the independent review (2026-12-22) asked for.
// Unconfirmed readers, a pointer that stops resolving, replies across a block, reporting a comment, what a deleted post
// leaves behind, and (with ACTIVITY=1, on a build where `release_published` is switched on in src/lib/activity.ts)
// activity posts. Needs the same fixtures as verify.mjs. Usage: BASE=http://localhost:8787 node scripts/qa-feed/verify-more.mjs
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { request } = require('playwright');
const base = process.env.BASE || 'http://localhost:8787';
if (!/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(base)) throw new Error('local only');
const sql = (cmd) => { const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'opus-db', '--local', '--json', '--command', cmd], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 }); return JSON.parse(out.slice(out.indexOf('['))); };
const row = (cmd) => sql(cmd)[0].results[0];
let pass = 0, fail = 0;
const ok = (c, what, got) => { if (c) pass++; else { fail++; console.log('FAIL', what, got === undefined ? '' : '| got: ' + JSON.stringify(got)); } };
const as = (h) => request.newContext({ baseURL: base, ...(h ? { storageState: `/tmp/qa/${h}.json` } : {}), extraHTTPHeaders: { origin: base } });
const [A, B, C, D] = await Promise.all(['bogo-fixture', 'producer-test', 'writer-test', 'demos-test'].map(as));
const U = (h) => 'qa-u-' + h, UA = U('bogo-fixture'), UB = U('producer-test'), UD = U('demos-test');
const j = async (r) => { const t = await r.text(); let b = {}; try { b = JSON.parse(t); } catch { /* not JSON */ } return { s: r.status(), b, t }; };
const post = (ctx, url, data) => ctx.post(url, { data, maxRedirects: 0 }).then(j);
const get = (ctx, url) => ctx.get(url, { maxRedirects: 0 }).then(j);
const has = (r, id) => (r.b.html || '').includes('data-post="' + id + '"');
const made = [];
const mk = async (ctx, data) => { const r = await post(ctx, '/api/posts', data); if (r.b.id) made.push([ctx, r.b.id]); else console.log('SETUP', r.s, r.t.slice(0, 160)); return r.b.id; };
sql('DELETE FROM rate_limits');
for (const [x, h] of [[A, 'producer-test'], [B, 'bogo-fixture']]) await post(x, '/api/connections/block', { handle: h, on: false });

try {
  // --- a reader who has not confirmed their email
  const p1 = await mk(A, { body: 'qa more ' + Date.now() });
  ok(has(await get(B, '/api/feed?tab=for-you'), p1), 'a confirmed member reads the post');
  const was = row(`SELECT email_verified_at AS v FROM users WHERE id='${UB}'`).v;
  sql(`UPDATE users SET email_verified_at = NULL WHERE id='${UB}'`);
  let r = await get(B, '/api/feed?tab=for-you');
  ok(r.s !== 200 || !/data-post=/.test(r.b.html || ''), 'unconfirmed: For You gives no posts', r.s);
  r = await get(B, '/api/feed?of=bogo-fixture'); ok(r.s !== 200 || !/data-post=/.test(r.b.html || ''), 'unconfirmed: no member history', r.s);
  r = await get(B, '/p/' + p1); ok(r.s !== 200 && !r.t.includes('data-post='), 'unconfirmed: a post page is not served', r.s);
  ok((await get(B, `/api/posts/${p1}/comments`)).s !== 200, 'unconfirmed: no comments');
  ok((await post(B, '/api/posts/' + p1, { action: 'like', on: true })).s !== 200, 'unconfirmed: cannot like');
  r = await get(B, '/account/world'); ok(!/data-feed-list/.test(r.t), 'unconfirmed: Home is not an empty feed (the older Home, or the way to confirm)', r.s);
  sql(`UPDATE users SET email_verified_at = ${was} WHERE id='${UB}'`);
  ok(has(await get(B, '/api/feed?tab=for-you'), p1), 'confirmed again: the post is back');

  // --- a post that was only a pointer, and the thing stops being public
  const snd = row(`SELECT id, title FROM demos WHERE owner_user_id='${UD}' AND visibility='public' AND status='active' LIMIT 1`);
  const bare = await mk(D, { ref: { kind: 'sound', id: snd.id } });
  const worded = await mk(D, { body: 'qa pointer words', ref: { kind: 'sound', id: snd.id } });
  r = await get(B, '/api/feed?of=demos-test');
  ok(has(r, bare) && has(r, worded) && r.b.html.includes(snd.title), 'a shared sound shows on both posts');
  sql(`UPDATE demos SET visibility='private' WHERE id='${snd.id}'`);
  r = await get(B, '/api/feed?of=demos-test');
  ok(!has(r, bare), 'private again: the post that was only the sound is not drawn');
  ok(has(r, worded) && !r.b.html.includes(snd.title), 'private again: the post with words keeps its words and loses the sound');
  ok((await get(B, '/p/' + bare)).s === 404, 'private again: the bare post has no page');
  sql(`UPDATE demos SET visibility='public' WHERE id='${snd.id}'`);
  ok(has(await get(B, '/api/feed?of=demos-test'), bare), 'public again: it is back');
  ok((await post(D, '/api/posts', { ref: { kind: 'session', id: 'x' } })).s === 400, 'a kind that is not switched on cannot be attached');
  r = await post(D, '/api/posts', { body: 'qa sneaky', activity: 'release_published' });
  if (r.b.id) { made.push([D, r.b.id]); ok(row(`SELECT activity AS a FROM posts WHERE id='${r.b.id}'`).a === null, 'a client cannot mark its own post as activity'); }

  // --- a reply across a block
  const host = await mk(C, { body: 'qa host post' });
  const ca = (await post(A, `/api/posts/${host}/comments`, { body: 'qa comment by A' })).b.id;
  await post(A, '/api/connections/block', { handle: 'producer-test', on: true });
  r = await post(B, `/api/posts/${host}/comments`, { body: 'qa reply across a block', parent: ca });
  ok(r.s === 404, 'blocked: cannot reply to their comment on someone else’s post', r.s);
  await post(A, '/api/connections/block', { handle: 'producer-test', on: false });

  // --- reporting a comment
  const cb = (await post(B, `/api/posts/${host}/comments`, { body: 'qa rude comment words' })).b.id;
  await post(A, `/api/posts/${host}/comments`, { body: 'qa reply to rude', parent: cb });
  r = await post(A, '/api/report', { kind: 'comment', id: cb, reason: 'harassment' });
  ok(r.s === 200, 'a member reports a comment', r.s);
  ok((await post(B, '/api/report', { kind: 'comment', id: cb, reason: 'spam' })).s === 400, 'not their own comment');
  const rid = row(`SELECT id FROM reports WHERE target_kind='comment' AND target_id='${cb}' AND resolved_at IS NULL`)?.id;
  ok(!!rid, 'the report is in the queue');
  ok((await post(B, '/api/report', { resolve: rid, action: 'hide' })).s === 403, 'a member cannot answer it');
  // The admin is whoever ADMIN_EMAILS names, read on every request: a role written in the database is nobody's.
  const M = await as(); const MAIL = process.env.ADMIN || 'qa-admin@test.local';
  await M.post('/api/auth/login', { data: { email: MAIL, password: process.env.ADMIN_PW || 'correct horse battery' } });
  r = await get(M, '/account/moderation'); ok(r.s === 200 && r.t.includes('qa rude comment words'), 'the moderator sees what was said in the queue', r.s);
  r = await post(M, '/api/report', { resolve: rid, action: 'hide' });
  ok(r.s === 200, 'the moderator hides it', r.s);
  r = await get(C, `/api/posts/${host}/comments`);
  ok(r.s === 200 && !JSON.stringify(r.b).includes('qa rude comment words') && !JSON.stringify(r.b).includes('qa reply to rude'), 'the comment and its reply are gone for everyone');
  const cnt = row(`SELECT comment_count AS n, (SELECT COUNT(*) FROM post_comments WHERE post_id='${host}' AND status='visible') AS v FROM posts WHERE id='${host}'`);
  ok(cnt.n === cnt.v && cnt.n === 1, 'the stored count was counted again', cnt);

  // --- what a deleted post leaves behind
  await post(B, '/api/posts/' + host, { action: 'like', on: true }); await post(B, '/api/posts/' + host, { action: 'save', on: true });
  await C.delete('/api/posts/' + host);
  const left = row(`SELECT (SELECT COUNT(*) FROM post_likes WHERE post_id='${host}') AS l, (SELECT COUNT(*) FROM post_saves WHERE post_id='${host}') AS s, (SELECT COUNT(*) FROM post_comments WHERE post_id='${host}') AS c`);
  ok(left.l === 0 && left.s === 0 && left.c === 0, 'a deleted post keeps no likes, saves or comments', left);

  // --- activity from the rest of Opus (only on a build where release_published is switched on)
  if (process.env.ACTIVITY) {
    const rel = row("SELECT r.id, r.title, r.owner_user_id AS u FROM releases r JOIN profiles p ON p.owner_user_id = r.owner_user_id AND p.kind='musician' AND p.status='published' WHERE r.status='published' LIMIT 1");
    const t = Date.now();
    sql(`INSERT INTO posts (id, user_id, body, on_feed, status, created_at, ref_kind, ref_id, activity) VALUES ('qa-act-1', '${rel.u}', '', 1, 'visible', ${t}, 'release', '${rel.id}', 'release_published')`);
    const h = row(`SELECT handle FROM profiles WHERE owner_user_id='${rel.u}' AND kind='musician'`).handle;
    r = await get(B, '/api/feed?of=' + h);
    ok(has(r, 'qa-act-1') && r.b.html.includes('New release') && r.b.html.includes(rel.title.replace(/&/g, '&amp;')), 'an activity post shows its line and the thing');
    let dup = 'allowed';
    try { sql(`INSERT INTO posts (id, user_id, body, on_feed, status, created_at, ref_kind, ref_id, activity) VALUES ('qa-act-2', '${rel.u}', '', 1, 'visible', ${t + 1}, 'release', '${rel.id}', 'release_published')`); } catch { dup = 'refused'; }
    ok(dup === 'refused', 'the same activity is said once');
    sql(`UPDATE releases SET status='draft' WHERE id='${rel.id}'`);
    ok(!has(await get(B, '/api/feed?of=' + h), 'qa-act-1'), 'the release is unpublished: its activity post is not drawn');
    ok((await get(B, '/p/qa-act-1')).s === 404, 'and it has no page');
    sql(`UPDATE releases SET status='published' WHERE id='${rel.id}'`);
    sql(`UPDATE posts SET activity='no_such_thing' WHERE id='qa-act-1'`);
    ok(!has(await get(B, '/api/feed?of=' + h), 'qa-act-1'), 'an activity this build does not know is not drawn');
    sql("DELETE FROM posts WHERE id IN ('qa-act-1','qa-act-2')");
  }
} finally {
  for (const [ctx, id] of made) await ctx.delete('/api/posts/' + id).catch(() => {});
  sql(`DELETE FROM posts WHERE id IN ('qa-act-1','qa-act-2'); DELETE FROM reports WHERE created_at > ${Date.now() - 600000} AND target_kind='comment'; DELETE FROM rate_limits; DELETE FROM blocks WHERE blocker_id='${UA}' AND blocked_id='${UB}'`);
}
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
