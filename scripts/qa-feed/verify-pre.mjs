// Pre-production checks for the social feed, against a LOCAL server only (never production): pagination, repeated
// taps, limits, rate limits, authorization, private content, blocking, reporting and moderation, deleting.
// Needs scripts/qa-profiles/seed.sh and login.mjs first (storage states in /tmp/qa). It writes to the LOCAL database
// through wrangler and removes what it made. There is no admin fixture, so demos-test is made one for the
// moderation step and put back after.
// Usage: BASE=http://localhost:8787 node scripts/qa-feed/verify-pre.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { request } = require('playwright');
const base = process.env.BASE || 'http://localhost:8787';
if (!/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(base)) throw new Error('local only');

const sql = (cmd) => {
  const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'opus-db', '--local', '--json', '--command', cmd], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 });
  return JSON.parse(out.slice(out.indexOf('[')));
};
const rows = (cmd) => sql(cmd)[0].results;
const row = (cmd) => rows(cmd)[0];
const unlimit = () => sql('DELETE FROM rate_limits');
const q = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : "'" + String(v).replace(/'/g, "''") + "'");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0, fail = 0;
const ok = (c, what, got) => { if (c) pass++; else { fail++; console.log('FAIL', what, got === undefined ? '' : ' | got: ' + (typeof got === 'string' ? got : JSON.stringify(got))); } };
const note = (s) => console.log('NOTE', s);

const as = async (h, origin = base) => request.newContext({ baseURL: base, ...(h ? { storageState: `/tmp/qa/${h}.json` } : {}), ...(origin ? { extraHTTPHeaders: { origin } } : {}) });
const HA = 'bogo-fixture', HB = 'producer-test', HC = 'writer-test', HD = 'demos-test';
const UA = 'qa-u-' + HA, UB = 'qa-u-' + HB, UC = 'qa-u-' + HC, UD = 'qa-u-' + HD;
const A = await as(HA), B = await as(HB), C = await as(HC), D = await as(HD), V = await as(null);
const j = async (r) => { const t = await r.text(); let b = {}; try { b = JSON.parse(t); } catch { /* not JSON */ } return { s: r.status(), b, t }; };
const post = (ctx, url, data) => ctx.post(url, { data, maxRedirects: 0 }).then(j);
const get = (ctx, url) => ctx.get(url, { maxRedirects: 0 }).then(j);
const del = (ctx, url) => ctx.delete(url, { maxRedirects: 0 }).then(j);
const put = (ctx, url, data, type) => ctx.put(url, { data, headers: { 'content-type': type }, maxRedirects: 0 }).then(j);
const status = async (ctx, url) => (await ctx.get(url, { maxRedirects: 0 })).status();
const has = (html, id) => (html || '').includes('data-post="' + id + '"');

const made = new Set(); // posts to remove at the end
const mk = async (ctx, data) => { const r = await post(ctx, '/api/posts', data); if (r.b.id) made.add(r.b.id); else console.log('SETUP could not post', r.s, r.t.slice(0, 200)); return r.b.id; };
const WAV = fs.readFileSync('/tmp/qa-demo/demi1.wav');
const JPG = fs.readFileSync('/tmp/qa-img/cover-00.jpg');
const mkAudio = async (ctx, words) => {
  const id = await mk(ctx, { body: words, audio: { ms: 4000, peaks: null, title: 'QA tone' } });
  const u = await put(ctx, `/api/posts/${id}?audio=1`, WAV, 'audio/wav'), p = await post(ctx, `/api/posts/${id}`, { action: 'publish' });
  if (u.s !== 200 || p.s !== 200) console.log('SETUP audio post failed', u.s, p.s);
  return id;
};
/** Every page of a feed. */
async function walk(ctx, params, max = 30) {
  const pages = []; let cursor = null;
  for (let i = 0; i < max; i++) {
    const r = await get(ctx, '/api/feed?' + params + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));
    if (r.s !== 200) { pages.push({ s: r.s, ids: [], keys: [], next: null }); break; }
    pages.push({ s: r.s, ids: [...r.b.html.matchAll(/data-post="([^"]+)"/g)].map((m) => m[1]), keys: [...r.b.html.matchAll(/data-key="([^"]+)"/g)].map((m) => m[1]), next: r.b.next, html: r.b.html });
    cursor = r.b.next; if (!cursor) break;
  }
  return pages;
}
const allHtml = async (ctx, params) => (await walk(ctx, params)).map((p) => p.html || '').join('');

// ---------- what was there before, to put back ----------
const FOUR = `('${UA}','${UB}','${UC}','${UD}')`;
const startedAt = Date.now();
unlimit();
const snap = {
  connections: rows(`SELECT * FROM connections WHERE requester_id IN ${FOUR} AND addressee_id IN ${FOUR}`),
  follows: rows(`SELECT * FROM follows WHERE follower_id IN ${FOUR} AND followee_id IN ${FOUR}`),
  blocks: rows(`SELECT * FROM blocks WHERE blocker_id IN ${FOUR} AND blocked_id IN ${FOUR}`),
  postCount: row('SELECT COUNT(*) AS n FROM posts').n,
};
const roleD = row(`SELECT role FROM users WHERE id = '${UD}'`).role;
const cStatus = row(`SELECT status FROM profiles WHERE owner_user_id = '${UC}' AND kind = 'musician'`).status;
const SOUND = row(`SELECT id, title, visibility, status, audience FROM demos WHERE owner_user_id = '${UA}' AND visibility = 'public' AND status = 'active' ORDER BY id LIMIT 1`);
sql(`DELETE FROM blocks WHERE blocker_id IN ${FOUR} AND blocked_id IN ${FOUR}; DELETE FROM follows WHERE follower_id IN ${FOUR} AND followee_id IN ${FOUR}`);

try {
  // ================= 1. pagination =================
  {
    const now = Date.now();
    const ids = [], at = [];
    for (let i = 0; i < 70; i++) { // i = 0 is the newest
      ids.push('qapg-' + String(i + 1).padStart(3, '0'));
      // two runs of six posts sharing one time, each across a page edge (20 in Following, 30 in For You)
      const k = i >= 17 && i <= 22 ? 17 : i >= 27 && i <= 32 ? 27 : i;
      at.push(now - 1000 - k * 60_000);
    }
    sql(`INSERT INTO posts (id, user_id, body, on_feed, status, created_at) VALUES ${ids.map((id, i) => `('${id}','${UC}','qa page ${i + 1}',1,'visible',${at[i]})`).join(',')}`);
    const f = await post(A, '/api/follow', { handle: HC, on: true });
    ok(f.s === 200 && f.b.following, 'pagination: A follows C', f.t);
    for (const [name, params, ordered] of [['Following', 'tab=following', true], ['For You', 'tab=for-you', false], ['one member\'s posts (of=)', 'of=' + HC, true]]) {
      const pages = await walk(A, params);
      const seen = pages.flatMap((p) => p.ids), mine = seen.filter((x) => x.startsWith('qapg-'));
      ok(pages.every((p) => p.s === 200) && !pages.at(-1).next, `pagination ${name}: reaches the end`, pages.map((p) => p.s));
      ok(new Set(mine).size === 70 && mine.length === 70, `pagination ${name}: all 70 appear exactly once`, { shown: mine.length, different: new Set(mine).size, missing: ids.filter((x) => !mine.includes(x)).slice(0, 8), pages: pages.map((p) => p.ids.length) });
      ok(seen.length === new Set(seen).size, `pagination ${name}: no post twice across pages`, seen.filter((x, i) => seen.indexOf(x) !== i).slice(0, 8));
      ok(pages.every((p) => !p.next || p.ids.length > 0), `pagination ${name}: no empty page while there is a next one`, pages.map((p) => p.ids.length));
      if (ordered) {
        const keys = pages.flatMap((p) => p.keys);
        const t = new Map(rows(`SELECT id, created_at FROM posts`).map((r) => [r.id, r.created_at]));
        const bad = keys.findIndex((k, i) => i > 0 && !(t.get(keys[i - 1]) > t.get(k) || (t.get(keys[i - 1]) === t.get(k) && keys[i - 1] > k)));
        ok(bad === -1, `pagination ${name}: strictly newest first by (time, id)`, keys.slice(Math.max(0, bad - 2), bad + 2));
      }
    }
    const first = (await get(A, '/api/feed?tab=following')).b;
    for (const [label, c] of [['letters only', 'abc'], ['SQL in it', '1.2;DROP'], ['300 characters', 'z'.repeat(300)]]) {
      const r = await get(A, '/api/feed?tab=following&cursor=' + encodeURIComponent(c));
      ok(r.s === 200 && r.b.html && r.b.next === first.next && r.b.count === first.count, `pagination: a bad cursor (${label}) gives the first page`, { s: r.s, count: r.b.count, next: r.b.next, want: first.next });
    }
    sql("DELETE FROM posts WHERE id LIKE 'qapg-%'");
    await post(A, '/api/follow', { handle: HC, on: false });
  }

  // ================= 2. repeated taps =================
  unlimit();
  {
    const p = await mk(A, { body: 'qa dup' });
    const eight = (fn) => Promise.all(Array.from({ length: 8 }, fn));
    const state = () => row(`SELECT like_count AS likes, repost_count AS reposts, (SELECT COUNT(*) FROM post_likes WHERE post_id='${p}') AS likeRows, (SELECT COUNT(*) FROM post_saves WHERE post_id='${p}' AND user_id='${UB}') AS saveRows, (SELECT COUNT(*) FROM posts r WHERE r.repost_post='${p}' AND r.status='visible') AS repostRows FROM posts WHERE id='${p}'`);
    let rs = await eight(() => post(B, '/api/posts/' + p, { action: 'like', on: true })), s = state();
    ok(s.likes === 1 && s.likeRows === 1, '8 likes at once count once', { ...s, statuses: rs.map((r) => r.s) });
    rs = await eight(() => post(B, '/api/posts/' + p, { action: 'save', on: true })); s = state();
    ok(s.saveRows === 1 && rs.every((r) => r.s === 200), '8 saves at once make one row', { ...s, statuses: rs.map((r) => r.s) });
    rs = await eight(() => post(B, '/api/follow', { handle: HA, on: true }));
    const fr = row(`SELECT COUNT(*) AS n FROM follows WHERE follower_id='${UB}' AND followee_id='${UA}'`).n;
    ok(fr === 1 && rs.every((r) => r.s === 200), '8 follows at once make one row', { fr, statuses: rs.map((r) => r.s) });
    const trials = [], untrials = [];
    for (let t = 0; t < 3; t++) {
      unlimit();
      sql(`DELETE FROM posts WHERE repost_post='${p}'; UPDATE posts SET repost_count=0 WHERE id='${p}'`);
      rs = await eight(() => post(B, '/api/posts', { repost: { post: p, on: true } })); s = state();
      trials.push({ rows: s.repostRows, count: s.reposts, statuses: rs.map((r) => r.s).join(), reposted: rs.map((r) => (r.b.reposted === true ? 'T' : r.b.reposted === false ? 'F' : '?')).join('') });
      if (s.repostRows === 0) { await post(B, '/api/posts', { repost: { post: p, on: true } }); }
      rs = await eight(() => post(B, '/api/posts', { repost: { post: p, on: false } })); s = state();
      untrials.push({ rows: s.repostRows, count: s.reposts, statuses: rs.map((r) => r.s).join(), reposted: rs.map((r) => (r.b.reposted === true ? 'T' : r.b.reposted === false ? 'F' : '?')).join('') });
    }
    ok(trials.every((t) => t.rows === 1 && t.count === 1), '8 reposts at once leave exactly one repost and a count of 1 (3 tries)', trials);
    ok(trials.every((t) => t.count === t.rows), '8 reposts at once: the stored count matches the rows', trials);
    ok(untrials.every((t) => t.rows === 0 && t.count === 0), '8 un-reposts at once leave none and a count of 0 (3 tries)', untrials);
    ok(untrials.every((t) => t.count >= 0 && t.count === t.rows), '8 un-reposts at once: count never negative and matches the rows', untrials);
    rs = await eight(() => post(B, '/api/posts/' + p, { action: 'like', on: false })); s = state();
    ok(s.likes === 0 && s.likeRows === 0 && rs.every((r) => r.b.likes >= 0), '8 unlikes at once leave 0, never below', { ...s, answers: rs.map((r) => r.b.likes) });
    await post(B, '/api/follow', { handle: HA, on: false });
  }

  // ================= 3. limits =================
  unlimit();
  {
    let id = await mk(A, { body: 'x'.repeat(600) });
    ok(id && row(`SELECT length(body) AS n FROM posts WHERE id='${id}'`).n === 500, 'words over 500 characters are cut to 500');
    id = await mk(A, { body: 'qa pictures', pics: 6 });
    const codes = [];
    for (let i = 0; i < 5; i++) codes.push((await put(A, '/api/posts/' + id, JPG, 'image/jpeg')).s);
    ok(codes.slice(0, 4).every((c) => c === 200) && codes[4] === 400, 'a fifth picture is refused', codes);
    unlimit();
    id = await mk(A, { body: 'qa not a picture', pics: 1 });
    let r = await put(A, '/api/posts/' + id, Buffer.from('<html>' + 'no '.repeat(100) + '</html>'), 'image/jpeg');
    ok(r.s === 415, 'an upload that is not an image is refused', r.s);
    const n0 = row('SELECT COUNT(*) AS n FROM posts').n;
    r = await post(A, '/api/posts', { body: 'long', audio: { ms: 5 * 60_000 + 1000, peaks: null, title: 'x' } });
    ok(r.s === 400 && row('SELECT COUNT(*) AS n FROM posts').n === n0, 'audio declared over 5 minutes is refused at creation', r.t);
    r = await post(A, '/api/posts', { body: 'both', pics: 1, audio: { ms: 4000, peaks: null, title: 'x' } });
    ok(r.s === 400, 'pictures and audio together are refused', r.t);
    id = await mk(A, { body: 'qa big', audio: { ms: 4000, peaks: null, title: 'big' } });
    const big = Buffer.alloc(10 * 1024 * 1024 + 1024); WAV.copy(big, 0, 0, 44);
    r = await put(A, `/api/posts/${id}?audio=1`, big, 'audio/wav');
    ok(r.s === 413, 'an audio upload over 10 MB is refused', r.s + ' ' + r.t.slice(0, 120));
    const bg = row(`SELECT status, audio_key, audio_bytes FROM posts WHERE id='${id}'`);
    ok(!bg || (bg.status !== 'visible' && !bg.audio_key), 'and nothing of it is up or stored', bg);
    ok((await get(B, '/api/feed?post=' + id)).s === 404, 'and nobody else can see it');
    unlimit();
    const cp = await mk(A, { body: 'qa long comment' });
    r = await post(B, `/api/posts/${cp}/comments`, { body: 'y'.repeat(700) });
    ok(r.s === 200 && row(`SELECT length(body) AS n FROM post_comments WHERE id=${q(r.b.id)}`)?.n === 500, 'a comment over 500 characters is cut to 500', r.s);
    r = await post(A, '/api/posts', { body: 'ref', ref: { kind: 'session', id: 'x' } });
    ok(r.s === 400, 'a shared thing of an unknown kind is refused with 400', r.s + ' ' + r.t);
    const rel = row(`SELECT r.id FROM releases r WHERE r.status='published' AND r.owner_user_id != '${UA}' AND NOT EXISTS (SELECT 1 FROM release_credits c WHERE c.release_id=r.id AND c.user_id='${UA}') ORDER BY (r.owner_user_id != '${UB}') LIMIT 1`);
    r = await post(A, '/api/posts', { body: 'ref', ref: { kind: 'release', id: rel.id } });
    ok(r.s === 400, `someone else's release (${rel.id}) cannot be shared`, r.s + ' ' + r.t);
    if (r.b.id) made.add(r.b.id);
    const snd = row(`SELECT id FROM demos WHERE owner_user_id != '${UA}' AND visibility='public' AND status='active' LIMIT 1`);
    r = await post(A, '/api/posts', { body: 'ref', ref: { kind: 'sound', id: snd.id } });
    ok(r.s === 400, `someone else's sound (${snd.id}) cannot be shared`, r.s + ' ' + r.t);
    if (r.b.id) made.add(r.b.id);
  }

  // ================= 4. rate limits =================
  unlimit();
  {
    const p = await mk(A, { body: 'qa rate' });
    if (Date.now() % 60_000 > 35_000) await sleep(60_500 - (Date.now() % 60_000)); // all nine inside one window
    const codes = [];
    for (let i = 0; i < 9; i++) codes.push((await post(B, `/api/posts/${p}/comments`, { body: 'rate ' + i })).s);
    ok(codes.slice(0, 8).every((c) => c === 200) && codes[8] === 429, 'a ninth comment inside a minute is refused', codes);
    const day = () => Math.floor(Date.now() / 86_400_000) * 86_400_000;
    const nearCap = (key, max) => sql(`INSERT OR REPLACE INTO rate_limits (key, window_start, count) VALUES ('${key}', ${day()}, ${max})`);
    nearCap('follow:' + UB, 200);
    let r = await post(B, '/api/follow', { handle: HA, on: true });
    ok(r.s === 429 && !row(`SELECT 1 AS x FROM follows WHERE follower_id='${UB}' AND followee_id='${UA}'`), 'follows stop at 200 a day', r.s + ' ' + r.t);
    nearCap('like:' + UB, 1000);
    r = await post(B, '/api/posts/' + p, { action: 'like', on: true });
    ok(r.s === 429 && row(`SELECT like_count AS n FROM posts WHERE id='${p}'`).n === 0, 'likes stop at 1000 a day', r.s + ' ' + r.t);
    nearCap('repost:' + UB, 60);
    r = await post(B, '/api/posts', { repost: { post: p } });
    ok(r.s === 429 && row(`SELECT repost_count AS n FROM posts WHERE id='${p}'`).n === 0, 'reposts stop at 60 a day', r.s + ' ' + r.t);
    unlimit();
  }

  // ================= 5. authorization =================
  {
    const pa = await mkAudio(A, 'qa auth audio');
    const draft = await mk(A, { body: 'qa draft', audio: { ms: 4000, peaks: null, title: 'd' } });
    const picDraft = await mk(A, { body: 'qa pic draft', pics: 1 });
    const seen = {};
    const probe = async (name, r, allowed) => { const s = typeof r === 'number' ? r : r.s; seen[name] = s; ok(allowed.includes(s), `signed out: ${name} is refused`, s); };
    await probe('GET /api/feed', await get(V, '/api/feed'), [401]);
    await probe('GET /api/feed?post=', await get(V, '/api/feed?post=' + pa), [401]);
    await probe('POST /api/posts', await post(V, '/api/posts', { body: 'x' }), [401]);
    await probe('POST /api/follow', await post(V, '/api/follow', { handle: HA, on: true }), [401]);
    await probe('GET /api/follow', await get(V, '/api/follow'), [401]);
    await probe('GET comments', await get(V, `/api/posts/${pa}/comments`), [401]);
    await probe('POST comments', await post(V, `/api/posts/${pa}/comments`, { body: 'x' }), [401]);
    await probe('DELETE comments', await del(V, `/api/posts/${pa}/comments?c=x`), [401]);
    await probe('GET audio', await status(V, `/api/posts/${pa}/audio`), [401, 404]);
    for (const action of ['like', 'save', 'publish']) await probe('POST ' + action, await post(V, '/api/posts/' + pa, { action, on: true }), [401]);
    await probe('PUT audio', await put(V, `/api/posts/${draft}?audio=1`, WAV, 'audio/wav'), [401]);
    await probe('DELETE post', await del(V, '/api/posts/' + pa), [401]);
    note('signed-out statuses ' + JSON.stringify(seen));

    let r = await post(B, '/api/posts/' + draft, { action: 'publish' });
    ok(r.s === 404 && row(`SELECT status FROM posts WHERE id='${draft}'`)?.status === 'draft', 'another member cannot publish a draft', r.s);
    r = await put(B, `/api/posts/${draft}?audio=1`, WAV, 'audio/wav');
    ok(r.s === 404 && !row(`SELECT audio_key FROM posts WHERE id='${draft}'`)?.audio_key, 'another member cannot put audio on a draft', r.s);
    r = await put(B, '/api/posts/' + picDraft, JPG, 'image/jpeg');
    ok(r.s === 404 && row(`SELECT COUNT(*) AS n FROM post_media WHERE post_id='${picDraft}'`).n === 0, 'another member cannot put a picture on a draft', r.s);
    ok((await get(B, '/api/feed?post=' + draft)).s === 404 && (await status(B, `/api/posts/${draft}/audio`)) === 404, 'another member cannot read a draft');
    unlimit();
    const ap = await mk(A, { body: 'qa A post' }), bp = await mk(B, { body: 'qa B post' });
    const ca = (await post(A, `/api/posts/${ap}/comments`, { body: 'A on own' })).b.id;
    r = await del(B, `/api/posts/${ap}/comments?c=${ca}`);
    ok(r.s === 404, 'B cannot delete A\'s comment on A\'s post', r.s);
    const onB = (await post(A, `/api/posts/${bp}/comments`, { body: 'A on B' })).b.id;
    r = await del(C, `/api/posts/${bp}/comments?c=${onB}`);
    ok(r.s === 404, 'a third member cannot remove it', r.s);
    r = await del(C, `/api/posts/${ap}/comments?c=${onB}`);
    ok(r.s === 404, 'nor by naming a different post', r.s);
    r = await del(B, `/api/posts/${bp}/comments?c=${onB}`);
    ok(r.s === 200 && r.b.comments === 0, 'the post\'s author can remove someone else\'s comment', r.t);

    const foreign = await as(HA, 'https://evil.example'), bare = await as(HA, null);
    const before = row('SELECT COUNT(*) AS n FROM posts').n;
    const f = [await post(foreign, '/api/posts', { body: 'csrf' }), await post(foreign, '/api/follow', { handle: HB, on: true }), await post(foreign, '/api/posts/' + bp, { action: 'like', on: true }), await del(foreign, '/api/posts/' + ap), await put(foreign, `/api/posts/${draft}?audio=1`, WAV, 'audio/wav')];
    ok(f.every((x) => x.s === 403) && row('SELECT COUNT(*) AS n FROM posts').n === before, 'writes from a foreign origin are refused', f.map((x) => x.s));
    const nb = await post(bare, '/api/posts/' + bp, { action: 'like', on: true });
    const nbd = await del(bare, `/api/posts/${ap}/comments?c=${ca}`);
    note(`writes with no origin header: POST like (JSON) -> ${nb.s}, DELETE comment -> ${nbd.s} (middleware only refuses a mismatching origin)`);
    await post(B, '/api/posts/' + bp, { action: 'like', on: false });
  }

  // ================= 6. private content =================
  unlimit();
  {
    ok(!!SOUND, 'setup: A has a public sound');
    const id = await mk(A, { body: 'qa shared sound words', ref: { kind: 'sound', id: SOUND.id } });
    const view = async () => (await get(B, '/api/feed?post=' + id)).b.html || '';
    const inFeed = async () => allHtml(B, 'of=' + HA);
    const open = (h) => h.includes(SOUND.title) && h.includes('/api/demos/');
    const shut = (h) => !h.includes(SOUND.title) && !h.includes('/api/demos/') && !h.includes(SOUND.id);
    let h = await view();
    ok(open(h), 'a shared public sound shows its title and plays', h.slice(0, 300));
    const audioAt = (h.match(/data-src="(\/api\/demos\/[^"]+)"/) || [])[1]?.replace(/&amp;/g, '&');
    for (const [label, set] of [['made private', "visibility='private'"], ['hidden by a moderator', "status='removed'"]]) {
      sql(`UPDATE demos SET ${set} WHERE id='${SOUND.id}'`);
      h = await view();
      const page = await B.get('/p/' + id).then((r) => r.text());
      ok(shut(h) && h.includes('qa shared sound words'), `sound ${label}: the post keeps its words, not the sound`, h.match(/api\/demos[^"]*/)?.[0]);
      ok(shut(await inFeed()), `sound ${label}: gone from the member's history too`);
      ok(!page.includes(SOUND.title) && !page.includes('/api/demos/'), `sound ${label}: gone from the post page`);
      if (audioAt) ok((await status(B, audioAt)) === 404, `sound ${label}: its old audio address is refused`, await status(B, audioAt));
      sql(`UPDATE demos SET visibility=${q(SOUND.visibility)}, status=${q(SOUND.status)}, audience=${q(SOUND.audience)} WHERE id='${SOUND.id}'`);
      ok(open(await view()), `sound restored after ${label}: it is back`);
    }

    unlimit();
    await post(A, '/api/follow', { handle: HC, on: true });
    const cp = await mkAudio(C, 'qa unpublished author');
    const seenBy = async () => ({
      forYou: (await allHtml(A, 'tab=for-you')).includes('data-post="' + cp + '"'), following: (await allHtml(A, 'tab=following')).includes('data-post="' + cp + '"'),
      of: (await get(A, '/api/feed?of=' + HC)).s, one: (await get(A, '/api/feed?post=' + cp)).s, page: await status(A, '/p/' + cp), audio: await status(A, `/api/posts/${cp}/audio`),
    });
    let v = await seenBy();
    ok(v.forYou && v.following && v.of === 200 && v.page === 200 && v.audio === 200, 'setup: a published author is visible everywhere', v);
    sql(`UPDATE profiles SET status='draft' WHERE owner_user_id='${UC}' AND kind='musician'`);
    v = await seenBy();
    ok(!v.forYou && !v.following, 'unpublished author: gone from For You and Following', v);
    ok(v.of === 404 && v.page === 404 && v.one === 404, 'unpublished author: history and post page are 404', v);
    ok(v.audio === 404, 'unpublished author: audio is not served', v);
    sql(`UPDATE profiles SET status=${q(cStatus)} WHERE owner_user_id='${UC}' AND kind='musician'`);
    v = await seenBy();
    ok(v.forYou && v.page === 200, 'republished author: posts are back', v);
    await post(A, '/api/follow', { handle: HC, on: false });
  }

  // ================= 7. blocking =================
  unlimit();
  {
    const cp = await mk(C, { body: 'qa third member post' });
    const bText = 'qa-comment-from-b', aText = 'qa-comment-from-a';
    await post(B, `/api/posts/${cp}/comments`, { body: bText });
    const ac = (await post(A, `/api/posts/${cp}/comments`, { body: aText })).b.id;
    const ap = await mk(A, { body: 'qa A post for block' });
    const r0 = await post(A, '/api/connections/block', { handle: HB, on: true });
    ok(r0.s === 200, 'A blocks B', r0.t);
    const t = Date.now();
    const read = async (ctx) => JSON.stringify((await get(ctx, `/api/posts/${cp}/comments`)).b);
    let h = await read(A);
    ok(h.includes(aText) && !h.includes(bText), 'blocked: A does not see B\'s comment on a third member\'s post');
    h = await read(B);
    ok(h.includes(bText) && !h.includes(aText), 'blocked: B does not see A\'s comment there');
    const l = await post(B, '/api/posts/' + ap, { action: 'like', on: true });
    ok(l.s === 404, 'blocked: B cannot like A\'s post', l.s);
    await post(B, '/api/posts/' + cp, { action: 'like', on: true });
    const rep = await post(B, `/api/posts/${cp}/comments`, { body: 'qa reply to the blocker', parent: ac });
    note(`blocked B replying (by id) to A's comment, which B cannot see, on C's post -> ${rep.s}${rep.s === 200 ? ' (accepted)' : ''}`);
    await post(B, '/api/follow', { handle: HA, on: true });
    const news = rows(`SELECT kind FROM notifications WHERE user_id='${UA}' AND actor_id='${UB}' AND created_at >= ${t}`);
    ok(news.length === 0, 'blocked: A gets no new notification from B (like, reply, follow)', news);
    const list = JSON.stringify((await get(A, '/api/notifications')).b);
    ok(!list.includes(HB), 'blocked: A\'s notification list names nothing from B');
    await post(A, '/api/connections/block', { handle: HB, on: false });
  }

  // ================= 8. reporting and moderation =================
  unlimit();
  {
    const hidden = await mkAudio(A, 'qa to be hidden'), kept = await mk(A, { body: 'qa to be kept' });
    await post(B, '/api/posts', { repost: { post: hidden } });
    const why = 'qa-report-note-' + Date.now();
    const rep = (id) => post(B, '/api/report', { kind: 'post', id, reason: 'spam', note: why });
    const r1 = await rep(hidden), r2 = await rep(hidden), r3 = await rep(kept);
    ok(r1.s === 200 && r3.s === 200, 'a member reports a post', [r1.s, r3.s]);
    const found = rows(`SELECT id FROM reports WHERE target_id='${hidden}' AND reporter_id='${UB}'`);
    ok(found.length === 1, 'reporting twice makes one report', found.length);
    note(`second identical report answers ${r2.s} ${r2.t}`);
    const own = await post(A, '/api/report', { kind: 'post', id: hidden, reason: 'spam' });
    ok(own.s === 400, 'you cannot report your own post', own.s);
    ok((await post(V, '/api/report', { kind: 'post', id: hidden, reason: 'spam' })).s === 401, 'a visitor cannot report');
    const bq = await B.get('/account/moderation', { maxRedirects: 0 });
    ok(bq.status() === 302 && !(await bq.text()).includes(why), 'the reporter cannot read the queue', bq.status());
    const vq = await V.get('/account/moderation', { maxRedirects: 0 });
    ok(vq.status() === 302 && !(await vq.text()).includes(why), 'a visitor cannot read the queue', vq.status());
    const rid = found[0].id, rid2 = row(`SELECT id FROM reports WHERE target_id='${kept}'`).id;
    ok((await post(B, '/api/report', { resolve: rid, action: 'hide' })).s === 403, 'a member cannot answer a report');
    ok((await post(V, '/api/report', { resolve: rid, action: 'hide' })).s === 401, 'a visitor cannot answer a report');

    sql(`UPDATE users SET role='admin' WHERE id='${UD}'`);
    const aq = await D.get('/account/moderation', { maxRedirects: 0 }), aqt = await aq.text();
    ok(aq.status() === 200 && aqt.includes(why) && aqt.includes('/p/' + hidden), 'the report is in the moderator\'s queue', aq.status());
    const hr = await post(D, '/api/report', { resolve: rid, action: 'hide' });
    ok(hr.s === 200, 'the moderator hides it', hr.t);
    const kr = await post(D, '/api/report', { resolve: rid2, action: 'dismiss' });
    ok(kr.s === 200, 'the moderator keeps the other', kr.t);
    sql(`UPDATE users SET role=${q(roleD)} WHERE id='${UD}'`);

    for (const [who, ctx] of [['reporter', B], ['another member', C], ['the moderator', D], ['its author', A]]) {
      const inAny = (await Promise.all(['tab=for-you', 'tab=following', 'of=' + HA, 'of=' + HB].map((p) => allHtml(ctx, p)))).some((h) => h.includes('data-post="' + hidden + '"'));
      ok(!inAny && (await get(ctx, '/api/feed?post=' + hidden)).s === 404, `hidden: gone from the feeds of ${who}`);
      ok((await status(ctx, '/p/' + hidden)) === 404, `hidden: its page is 404 for ${who}`);
      ok((await status(ctx, `/api/posts/${hidden}/audio`)) === 404, `hidden: audio refused for ${who}`);
    }
    for (const [what, r] of [['like', await post(B, '/api/posts/' + hidden, { action: 'like', on: true })], ['comment', await post(B, `/api/posts/${hidden}/comments`, { body: 'x' })], ['read comments', await get(B, `/api/posts/${hidden}/comments`)], ['save', await post(B, '/api/posts/' + hidden, { action: 'save', on: true })], ['repost', await post(C, '/api/posts', { repost: { post: hidden } })]]) ok(r.s === 404, `hidden: ${what} answers 404`, r.s);
    const ad = await del(A, '/api/posts/' + hidden);
    const left = row(`SELECT status, audio_key IS NOT NULL AS has_audio, audio_bytes FROM posts WHERE id='${hidden}'`);
    note(`hidden post: author's DELETE -> ${ad.s}; row keeps ${JSON.stringify(left)} (counts against the author's audio allowance)`);
    ok((await get(B, '/api/feed?post=' + kept)).s === 200 && (await status(B, '/p/' + kept)) === 200, 'kept: the post stays up');
    ok(row(`SELECT COUNT(*) AS n FROM reports WHERE target_id IN ('${hidden}','${kept}') AND resolved_at IS NULL`).n === 0, 'both reports are closed');
    // put it back up so the real delete removes its stored audio at the end
    sql(`UPDATE posts SET status='visible' WHERE id='${hidden}'`);
  }

  // ================= 9. deleting =================
  unlimit();
  {
    const gone = await mkAudio(A, 'qa to delete'), other = await mk(A, { body: 'qa stays' });
    for (const p of [gone, other]) {
      await post(B, '/api/posts/' + p, { action: 'like', on: true });
      await post(B, '/api/posts/' + p, { action: 'save', on: true });
      await post(C, '/api/posts/' + p, { action: 'like', on: true });
      await post(B, `/api/posts/${p}/comments`, { body: 'qa c' });
    }
    await post(B, '/api/posts', { repost: { post: gone } });
    await post(B, '/api/posts', { repost: { post: other } });
    await post(C, '/api/follow', { handle: HA, on: true });
    const counts = () => row(`SELECT like_count, comment_count, repost_count FROM posts WHERE id='${other}'`);
    const before = counts();
    ok((await allHtml(B, 'saved=1')).includes('data-post="' + gone + '"'), 'setup: B saved it');
    const d = await del(A, '/api/posts/' + gone);
    ok(d.s === 200, 'the author deletes a post with likes, saves, comments and a repost', d.t);
    for (const [who, ctx, params] of [['A For You', A, 'tab=for-you'], ['A Following', A, 'tab=following'], ['B For You', B, 'tab=for-you'], ['C Following', C, 'tab=following'], ['A history', B, 'of=' + HA], ['B history', A, 'of=' + HB], ['B saved', B, 'saved=1']]) {
      const h = await allHtml(ctx, params);
      ok(!h.includes(gone), `deleted: not in ${who}`);
    }
    ok((await status(B, '/p/' + gone)) === 404 && (await status(B, `/api/posts/${gone}/audio`)) === 404, 'deleted: page and audio are 404');
    ok(row(`SELECT COUNT(*) AS n FROM posts WHERE repost_post='${gone}'`).n === 0, 'deleted: B\'s repost row is gone');
    ok(JSON.stringify(counts()) === JSON.stringify(before), 'deleted: other posts\' counts are unchanged', { before, after: counts() });
    ok((await allHtml(B, 'saved=1')).includes('data-post="' + other + '"'), 'deleted: the other saved post is still saved');
    note('rows kept for a deleted post: ' + JSON.stringify(row(`SELECT (SELECT COUNT(*) FROM post_likes WHERE post_id='${gone}') AS likes, (SELECT COUNT(*) FROM post_saves WHERE post_id='${gone}') AS saves, (SELECT COUNT(*) FROM post_comments WHERE post_id='${gone}' AND body != '') AS commentsWithText`)));
  }
} catch (e) {
  fail++; console.log('FAIL the script stopped:', e.stack || e);
} finally {
  // ---------- put everything back ----------
  unlimit();
  sql(`UPDATE users SET role=${q(roleD)} WHERE id='${UD}'; UPDATE profiles SET status=${q(cStatus)} WHERE owner_user_id='${UC}' AND kind='musician'`);
  if (SOUND) sql(`UPDATE demos SET visibility=${q(SOUND.visibility)}, status=${q(SOUND.status)}, audience=${q(SOUND.audience)} WHERE id='${SOUND.id}'`);
  sql("DELETE FROM posts WHERE id LIKE 'qapg-%'");
  // the real delete first, so stored pictures and audio go too; then the rows themselves
  for (const id of made) for (const x of [A, B, C]) if ((await del(x, '/api/posts/' + id)).s === 200) break;
  if (made.size) {
    const list = [...made].map(q).join(',');
    sql(`DELETE FROM reports WHERE target_id IN (${list}); DELETE FROM posts WHERE repost_post IN (${list}); DELETE FROM posts WHERE id IN (${list})`);
  }
  const insert = (table, list) => list.map((r) => `INSERT OR REPLACE INTO ${table} (${Object.keys(r).join(',')}) VALUES (${Object.values(r).map(q).join(',')})`);
  sql([`DELETE FROM notifications WHERE created_at >= ${startedAt} AND user_id IN ${FOUR} AND actor_id IN ${FOUR}`,
    `DELETE FROM blocks WHERE blocker_id IN ${FOUR} AND blocked_id IN ${FOUR}`, `DELETE FROM follows WHERE follower_id IN ${FOUR} AND followee_id IN ${FOUR}`,
    ...insert('connections', snap.connections), ...insert('follows', snap.follows), ...insert('blocks', snap.blocks)].join('; '));
  unlimit();
  const after = row('SELECT COUNT(*) AS n FROM posts').n;
  if (after !== snap.postCount) note(`posts table: ${snap.postCount} rows before, ${after} after`);
}

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
