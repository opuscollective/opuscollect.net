// The feed's rules, checked against a LOCAL server (never production): posting, answering, following, the two tabs,
// audio access and blocking. Needs scripts/qa-profiles/seed.sh and login.mjs first (storage states in /tmp/qa).
// Usage: BASE=http://localhost:8787 node scripts/qa-feed/verify.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { execSync } from 'node:child_process';
// Posting is limited to four a minute; the checks post more, so the local limiter is emptied between parts.
const unlimit = () => execSync('npx wrangler d1 execute opus-db --local --command "DELETE FROM rate_limits"', { stdio: 'ignore' });
const require = createRequire(import.meta.url);
const { request } = require('playwright');
const base = process.env.BASE || 'http://localhost:8787';
const AUDIO = process.env.AUDIO || '/tmp/qa-demo/demi1.wav';
let pass = 0, fail = 0;
const ok = (c, what) => { if (c) pass++; else { fail++; console.log('FAIL', what); } };
const as = async (h) => (h ? request.newContext({ baseURL: base, storageState: `/tmp/qa/${h}.json`, extraHTTPHeaders: { origin: base } }) : request.newContext({ baseURL: base, extraHTTPHeaders: { origin: base } }));
const A = await as('bogo-fixture'), B = await as('producer-test'), C = await as('writer-test'), V = await as(null);
const j = async (r) => ({ s: r.status(), b: await r.json().catch(() => ({})) });
const post = (ctx, url, data) => ctx.post(url, { data }).then(j);
const get = (ctx, url) => ctx.get(url).then(j);

// clean slate between these three
unlimit();
for (const [x, h] of [[A, 'producer-test'], [A, 'writer-test'], [B, 'bogo-fixture'], [C, 'bogo-fixture']]) { await post(x, '/api/connections/block', { handle: h, on: false }); await post(x, '/api/follow', { handle: h, on: false }); }

// --- posting
{ const five = []; for (let i = 0; i < 5; i++) five.push(await post(B, '/api/posts', { body: 'burst ' + i })); ok(five[3].s === 200 && five[4].s === 429, 'a fifth post inside a minute is refused'); for (const f of five) if (f.b.id) await B.delete('/api/posts/' + f.b.id); }
let r = await post(A, '/api/posts', { body: 'qa feed ' + Date.now() + ' https://example.com <b>x</b>' });
ok(r.s === 200 && r.b.id && !r.b.draft, 'text post is made and up at once');
const p1 = r.b.id;
ok((await post(A, '/api/posts', { body: '' })).s === 400, 'an empty post is refused');
ok((await post(V, '/api/posts', { body: 'hi' })).s === 401, 'a visitor cannot post');
r = await get(B, '/api/feed?post=' + p1);
ok(r.s === 200 && r.b.html.includes('data-post="' + p1 + '"'), 'another member can read it');
ok(!/<b>x<\/b>/.test(r.b.html), 'typed markup is shown as text');
ok((await get(V, '/api/feed?post=' + p1)).s === 401, 'a visitor reads nothing');
ok((await V.get('/p/' + p1, { maxRedirects: 0 })).status() === 302, 'a visitor opening a post is sent to sign-in');
ok((await B.get('/p/' + p1)).status() === 200, 'the post page opens for a member');
ok((await B.get('/p/nope-nope')).status() === 404, 'an unknown post is a 404');

// --- like, save, comment, repost
r = await post(B, '/api/posts/' + p1, { action: 'like', on: true });
ok(r.s === 200 && r.b.liked === true && r.b.likes === 1, 'a like counts once');
r = await post(B, '/api/posts/' + p1, { action: 'like', on: true });
ok(r.b.likes === 1, 'liking twice still counts once');
r = await post(B, '/api/posts/' + p1, { action: 'like', on: false });
ok(r.b.liked === false && r.b.likes === 0, 'a like can be taken back');
await post(B, '/api/posts/' + p1, { action: 'like', on: true });
r = await post(B, '/api/posts/' + p1, { action: 'save', on: true });
ok(r.s === 200 && r.b.saved === true, 'a post can be saved');
r = await get(B, '/api/feed?saved=1');
ok(r.b.html.includes(p1), 'it is in the saver’s saved list');
ok(!(await get(C, '/api/feed?saved=1')).b.html.includes(p1), 'and in nobody else’s');
r = await post(B, '/api/posts/' + p1 + '/comments', { body: 'first <i>comment</i>' });
ok(r.s === 200 && r.b.comments === 1 && !r.b.html.includes('<i>'), 'a comment is added, as text');
const c1 = r.b.id;
r = await post(C, '/api/posts/' + p1 + '/comments', { body: 'a reply', parent: c1 });
ok(r.s === 200 && r.b.parent === c1 && r.b.comments === 2, 'a reply sits under its comment');
const c2 = r.b.id;
ok((await post(B, '/api/posts/' + p1 + '/comments', { body: '' })).s === 400, 'an empty comment is refused');
r = await get(A, '/api/posts/' + p1 + '/comments');
ok(r.s === 200 && r.b.items.length === 2, 'comments are listed');
ok((await C.delete('/api/posts/' + p1 + '/comments?c=' + c1)).status() >= 400, 'someone else cannot delete a comment');
r = await j(await C.delete('/api/posts/' + p1 + '/comments?c=' + c2));
ok(r.s === 200 && r.b.comments === 1, 'its author deletes their comment');
r = await post(B, '/api/posts', { repost: { post: p1 } });
ok(r.s === 200 && r.b.reposted === true && r.b.reposts === 1, 'a repost counts');
ok((await post(A, '/api/posts', { repost: { post: p1 } })).s >= 400, 'you cannot repost your own post');
{ // a repost deleted as a post is gone outright, and the count never goes down twice
  const key = ((await get(A, '/api/feed?of=producer-test')).b.html.match(/data-key="([^"]+)"[^>]*data-post="/) || [])[1] || ((await get(A, '/api/feed?of=producer-test')).b.html.match(/data-post="[^"]+"[^>]*data-key="([^"]+)"/) || [])[1];
  ok(!!key && key !== p1, 'the repost has its own key');
  ok((await B.delete('/api/posts/' + key)).status() === 200, 'the reposter deletes their repost');
  const again = await post(B, '/api/posts', { repost: { post: p1 } });
  ok(again.b.reposted === true && again.b.reposts === 1, 'reposting again counts one, not a second removal (' + JSON.stringify(again.b) + ')');
}
r = await get(A, '/api/notifications');
ok(r.s === 200 && JSON.stringify(r.b).includes('post_like') && JSON.stringify(r.b).includes('post_comment') && JSON.stringify(r.b).includes('post_repost'), 'the author is told about the like, comment and repost');

// --- follow and the two tabs
ok(!(await get(C, '/api/feed?tab=following')).b.html.includes(p1), 'Following is empty of people you do not follow');
r = await post(C, '/api/follow', { handle: 'bogo-fixture', on: true });
ok(r.s === 200 && r.b.following === true, 'following needs no answer');
ok((await post(C, '/api/follow', { handle: 'writer-test', on: true })).s >= 400, 'you cannot follow yourself');
r = await get(C, '/api/feed?tab=following');
ok(r.b.html.includes(p1), 'Following shows a followed member’s post');
await post(C, '/api/follow', { handle: 'producer-test', on: true });
r = await get(C, '/api/feed?tab=following');
ok((r.b.html.match(new RegExp('data-post="' + p1 + '"', 'g')) || []).length === 1, 'a post and its repost appear once on a page');
ok((await get(C, '/api/feed?tab=for-you')).b.html.includes(p1), 'For You shows it');
ok((await get(A, '/api/feed?of=producer-test')).b.html.includes(p1), 'a repost is in the reposter’s history');
// order: three posts, newest first, pages by cursor
unlimit();
const ids = [];
for (let i = 0; i < 3; i++) { ids.push((await post(A, '/api/posts', { body: 'order ' + i + ' ' + Date.now() })).b.id); await new Promise((d) => setTimeout(d, 15)); }
r = await get(C, '/api/feed?tab=following');
const at = ids.map((id) => r.b.html.indexOf('data-post="' + id + '"'));
ok(at[2] > -1 && at[2] < at[1] && at[1] < at[0], 'Following is newest first');
r = await post(C, '/api/follow', { handle: 'bogo-fixture', on: false });
ok(r.b.following === false && !(await get(C, '/api/feed?tab=following')).b.html.includes(ids[0]), 'unfollowing empties it again');
await post(C, '/api/follow', { handle: 'bogo-fixture', on: true });

// --- audio on a post
unlimit();
const wav = fs.readFileSync(AUDIO);
r = await post(A, '/api/posts', { body: 'a sound', audio: { ms: 4000, peaks: null, title: 'QA tone' } });
ok(r.s === 200 && r.b.draft === true, 'a post with audio waits for its file');
const pa = r.b.id;
ok((await get(B, '/api/feed?post=' + pa)).s === 404, 'it is not visible before it is published');
{ const d = (await post(A, '/api/posts', { body: 'no file', audio: { ms: 4000, peaks: null, title: 'x' } })).b.id; ok((await post(A, '/api/posts/' + d, { action: 'publish' })).s >= 400 && (await get(A, '/api/feed?post=' + d)).s === 404, 'it cannot be published without the file, and leaves nothing behind'); }
let up = await A.put('/api/posts/' + pa + '?audio=1', { data: Buffer.from('<html>not audio</html>'), headers: { 'content-type': 'audio/wav' } });
ok(up.status() >= 400, 'a file that is not audio is refused');
up = await B.put('/api/posts/' + pa + '?audio=1', { data: wav, headers: { 'content-type': 'audio/wav' } });
ok(up.status() >= 400, 'someone else cannot upload to a post');
up = await A.put('/api/posts/' + pa + '?audio=1', { data: wav, headers: { 'content-type': 'audio/wav' } });
ok(up.status() === 200, 'the audio uploads');
ok((await post(A, '/api/posts/' + pa, { action: 'publish' })).s === 200, 'then it publishes');
let au = await B.get('/api/posts/' + pa + '/audio');
ok(au.status() === 200 && /no-store/.test(au.headers()['cache-control'] || '') && (await au.body()).length === wav.length, 'a member hears it; never cached publicly');
au = await B.get('/api/posts/' + pa + '/audio', { headers: { range: 'bytes=0-99' } });
ok(au.status() === 206 && (await au.body()).length === 100, 'range requests work (seeking)');
ok((await V.get('/api/posts/' + pa + '/audio')).status() === 404 || (await V.get('/api/posts/' + pa + '/audio')).status() === 401, 'a visitor gets no audio');

// --- blocking closes everything, both ways
await post(A, '/api/connections/block', { handle: 'writer-test', on: true });
ok((await get(C, '/api/feed?post=' + p1)).s === 404, 'blocked: the post is gone for them');
ok((await C.get('/p/' + p1)).status() === 404, 'blocked: its page is a 404');
ok((await C.get('/api/posts/' + pa + '/audio')).status() === 404, 'blocked: no audio');
ok(!(await get(C, '/api/feed?tab=following')).b.html.includes(p1) && !(await get(C, '/api/feed?tab=for-you')).b.html.includes(p1), 'blocked: neither tab shows it (the repost included)');
ok((await post(C, '/api/posts/' + p1, { action: 'like', on: true })).s >= 400, 'blocked: cannot like');
ok((await post(C, '/api/posts/' + p1 + '/comments', { body: 'x' })).s >= 400, 'blocked: cannot comment');
ok((await post(C, '/api/follow', { handle: 'bogo-fixture', on: true })).s >= 400, 'blocked: cannot follow');
ok((await get(C, '/api/feed?of=bogo-fixture')).s === 404 || !(await get(C, '/api/feed?of=bogo-fixture')).b.html, 'blocked: no history');
const cm = await get(A, '/api/posts/' + p1 + '/comments');
ok(cm.s === 200, 'the author still reads their comments');
await post(A, '/api/connections/block', { handle: 'writer-test', on: false });
ok(!(await get(C, '/api/feed?tab=following')).b.html.includes(ids[0]), 'unblocking does not restore the follow');

// --- deleting
ok((await B.delete('/api/posts/' + p1)).status() >= 400, 'someone else cannot delete a post');
ok((await A.delete('/api/posts/' + pa)).status() === 200, 'the author deletes the audio post');
ok((await B.get('/api/posts/' + pa + '/audio')).status() === 404, 'its audio is gone');
ok((await A.delete('/api/posts/' + p1)).status() === 200 && (await get(B, '/api/feed?post=' + p1)).s === 404, 'a deleted post is gone');
ok(!(await get(A, '/api/feed?of=producer-test')).b.html.includes(p1), 'and so is its repost');
for (const id of ids) await A.delete('/api/posts/' + id);
await post(C, '/api/follow', { handle: 'producer-test', on: false });

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
