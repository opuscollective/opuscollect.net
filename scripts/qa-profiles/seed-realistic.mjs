// Dresses the LOCAL fixtures as believable profiles, for judging the page with real photography: one with everything
// (bogo-fixture), and ones that only write, only post audio, only post photographs, or have nothing yet. Every word is an
// example. After seed.sh and login.mjs: BASE=http://localhost:8787 node scripts/qa-profiles/seed-realistic.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const { request } = createRequire(import.meta.url)('playwright');
const base = process.env.BASE || 'http://localhost:8787', IMG = 'public/images/', PPL = 'concepts/profile-2026-12/img/';
const w = (...a) => execFileSync('npx', ['wrangler', ...a], { stdio: ['ignore', 'pipe', 'ignore'] }).toString();
const sql = (s) => { fs.writeFileSync('/tmp/qa/real.sql', s); w('d1', 'execute', 'opus-db', '--local', '--file', '/tmp/qa/real.sql'); };
const put = (key, file) => w('r2', 'object', 'put', 'opus-media/' + key, '--local', '--file', file, '--content-type', 'image/jpeg');
const q = (s) => "'" + s.replace(/'/g, "''") + "'";

const LONG = 'I write songs for a living, which mostly means I write emails for a living and songs at night. Fifteen years in Nashville and Birmingham rooms, forty or so cuts, two of them you have heard in a grocery store. I like a second verse that earns its place, a bridge that changes the question, and co-writers who show up with half an idea and no plan. If you have a melody that will not leave you alone, bring it. I will probably ask what it is about before I ask what key it is in.';
const people = {
  'bogo-fixture': ['Bogo', 'Birmingham made. Songs, rooms and the people in them.', IMG + 'bogo-lookaway.jpg', IMG + 'studio-control-room-1400.jpg', 12480],
  'writer-test': ['Wes Hollis', LONG, PPL + 'ex-songwriter.jpg', null, 268],
  'demos-test': ['Demi Okafor', 'Unfinished on purpose.', PPL + 'ex-producer.jpg', null, 1904],
  'lens-test': ['Lena Marsh', 'Portraits, sleeves and the quiet hour after a show.', PPL + 'ex-vocalist.jpg', IMG + 'summit-resort.jpg', 847],
  'alexandriamontgomeryvanderbilt': ['Alexandria Montgomery-Vanderbilt Okonkwo', 'Soprano.', PPL + 'ex-vocalist.jpg', null, 0],
  'multi-test': ['Mara Ellis', 'Producer, mixer, vocalist and DJ.', PPL + 'ex-dj.jpg', null, 61],
};
const covers = { 'qa-r-0002': ['Scenic', 'scenic-900.jpg', 'mixtape', '2026-09-18'], 'qa-r-0016': ['Luciaism', 'luciaism-900.jpg', 'album', '2025-11-21'], 'qa-r-0033': ['4x3', '4x3.jpg', 'ep', '2025-04-18'], 'qa-r-0040': ['Eternal Dream', 'eternal-dream.jpg', 'single', '2025-01-31'], 'qa-r-0043': ['Old Me', 'old-me.jpg', 'single', '2024-08-09'], 'qa-r-0046': ['But I Want You to Know Me', 'but-i-want-you-to-know-me.jpg', 'single', '2023-06-02'] };
const rel = fs.readdirSync(IMG, { recursive: true }), art = (f) => { const x = rel.find((r) => r.endsWith('/' + f)); if (!x) throw new Error('no cover ' + f); return IMG + x; };
let s = "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<12480) INSERT OR IGNORE INTO users (id,email,password_hash,role,created_at,updated_at) SELECT 'crowd'||i,'crowd'||i||'@test.local','x','member',1,1 FROM n;\n"
  + "INSERT OR IGNORE INTO profiles (id,kind,owner_user_id,handle,display_name,primary_specialty,bio,place_id,open_to_collab,links,status,created_at,updated_at,in_world) SELECT 'p-'||id,'musician',id,id,'Example '||id,'vocalist','','us-al-birmingham',0,'[]','published',1,1,0 FROM users WHERE id LIKE 'crowd%';\n";
for (const [h, [name, bio, photo, cover, fans]] of Object.entries(people)) {
  const id = 'qa-p-' + h, u = 'qa-u-' + h;
  put(`p/${id}/photo-real.jpg`, photo); if (cover) put(`p/${id}/cover-real.jpg`, cover);
  s += `UPDATE profiles SET display_name=${q(name)}, bio=${q(bio)}, photo_key='p/${id}/photo-real.jpg', cover_key=${cover ? `'p/${id}/cover-real.jpg'` : 'NULL'} WHERE id='${id}';\nDELETE FROM follows WHERE followee_id='${u}' AND follower_id LIKE 'crowd%';\nINSERT INTO follows SELECT id,'${u}',1 FROM users WHERE id LIKE 'crowd%' LIMIT ${fans};\nDELETE FROM posts WHERE user_id='${u}';\n`;
}
for (const [id, [title, file, kind, date]] of Object.entries(covers)) { put(`r/${id}/cover-real.jpg`, art(file)); s += `UPDATE releases SET title=${q(title)}, kind='${kind}', release_date='${date}', cover_key='r/${id}/cover-real.jpg' WHERE id='${id}';\n`; }
s += `UPDATE profiles SET links='{"instagram":"https://instagram.com/example","website":"https://example.com"}' WHERE id='qa-p-bogo-fixture';\n`;
s += "UPDATE release_credits SET name='Bogo' WHERE user_id='qa-u-bogo-fixture';\n";
sql(s + 'DELETE FROM rate_limits;');

/** What the ear would see: the loudest sample of each of 160 slices of the test tone. */
const peaks = (f) => { const b = fs.readFileSync(f).subarray(44), n = Math.floor(b.length / 2), out = []; let top = 1; for (let i = 0; i < 160; i++) { let m = 0; for (let k = Math.floor(i * n / 160); k < Math.floor((i + 1) * n / 160); k += 7) m = Math.max(m, Math.abs(b.readInt16LE(k * 2))); out.push(m); top = Math.max(top, m); } return out.map((v, i) => Math.max(4, Math.round(v / top * (62 + 38 * Math.sin(i / 9) * Math.cos(i / 31))))).join(','); };
const times = [];
const seed = async (handle, list) => {
  const A = await request.newContext({ baseURL: base, storageState: `/tmp/qa/${handle}.json`, extraHTTPHeaders: { origin: base } });
  const attach = (await (await A.get('/api/feed/attach')).json()).items ?? [], made = [];
  for (const [days, body, x = {}] of list) {
    const pics = x.pics ?? [], data = { body, pics: pics.length };
    if (x.audio) data.audio = { ms: x.ms ?? 7000, peaks: peaks(x.audio), title: x.title };
    if (x.ref) { const it = attach.find((a) => a.title === x.ref); if (it) data.ref = { kind: it.kind, id: it.id }; else console.log('not attachable:', x.ref); }
    const r = await (await A.post('/api/posts', { data })).json(); if (!r.id) { console.log(handle, 'refused', r); continue; }
    for (const f of pics) await A.put('/api/posts/' + r.id, { data: fs.readFileSync(f), headers: { 'content-type': 'image/jpeg' } });
    if (x.audio) await A.put('/api/posts/' + r.id + '?audio=1', { data: fs.readFileSync(x.audio), headers: { 'content-type': 'audio/wav' } });
    if (r.draft) await A.post('/api/posts/' + r.id, { data: { action: 'publish' } });
    times.push([r.id, Date.now() - days * 864e5 - made.length * 6e5, x.likes ?? 12 + (body.length * 7) % 90, 1 + body.length % 9]); made.push(r.id);
    if (made.length % 4 === 0) sql('DELETE FROM rate_limits;');
  }
  await A.post('/api/page', { data: { pinPosts: list.map((l, i) => l[2]?.pin ? made[i] : null).filter(Boolean) } });
  console.log(handle, made.length); sql('DELETE FROM rate_limits;');
};
const D = '/tmp/qa-demo/';
const B = [
  [0.1, 'Tape hiss is an instrument.'],
  [1, 'The room before anyone gets there.', { pics: [IMG + 'studio-control-room-1400.jpg'] }],
  [2, 'Hook sketch, one take. Leaving the breath in.', { audio: D + 'latelight.wav', title: 'Late light, take one' }],
  [3, 'Collective Call moves to Thursday.\n8 PM Central, same room as always. Bring one unfinished thing and one question. We will listen to every record all the way through before anybody says a word, and nobody gets to apologise for the mix.'],
  [5, 'Scenic is out everywhere. Thank you for waiting on it with me.', { ref: 'Scenic', pin: true, likes: 1840 }],
  [7, '', { pics: [IMG + 'bogo-seated.jpg', IMG + 'bogo-standing.jpg', IMG + 'bogo-profile.jpg', IMG + 'bogo-denim.jpg'], likes: 412 }],
  [9, 'Rest.'],
  [12, 'What I learned mixing in a bedroom for six years: the room is never the problem people say it is. Learn three records so well that you can hear when your own low end is lying to you, then leave the plug-ins alone and move the fader.'],
  [15, 'Night shift.', { pics: [IMG + 'scenic-room.jpg'] }],
  [19, 'Looking for a pedal steel player in Birmingham this month. Paid. You will be on two songs.'],
  [24, 'Drums from the hallway.', { audio: D + 'memo.wav', title: 'Hallway drums' }],
  [28, 'Home.', { pics: [PPL + '../../identity-2026-12/img/skyline-1920.jpg'] }],
  [33, 'Four years since this one.', { ref: 'Luciaism' }],
  [40, 'Some songs are only finished because somebody had to leave for work.'],
  [47, 'First show back.', { pics: [PPL + 'ex-dj.jpg', PPL + 'ex-recording-artist.jpg'], likes: 655 }],
  [55, 'Make it for the person in the passenger seat.'],
  [60, 'The full film is up. https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
];
const W = [[0.2, 'Second verse, same rent.'], [2, 'If the title is good enough you can write the song backwards.'], [4, 'Chorus.'], [6, 'Things I heard in a session this week:\n“Can it be sadder but faster.”\n“What if the bridge is just the truth.”\n“That is the demo voice, that is not your voice.”'], [9, 'Wrote four songs in Muscle Shoals and kept half of one. Good trip.'], [14, LONG.slice(0, 380)], [20, 'Notes for new writers\nFinish bad ones. Date everything. Learn who owns what before you are friends, because afterwards it is much harder to ask.'], [26, 'Unconditional is a hard word to sing.'], [31, 'He said bring a guitar, so I brought a sentence.']];
const S = ['demi1.wav', 'demi2.wav', 'demi3.wav', 'ar.wav', 'memo.wav', 'pia1.wav', 'sideb.wav'], T = ['Glass, idea 4', 'Porch', 'Untitled 96 BPM', 'Slow siren', 'Voice memo, 2 AM', 'Kitchen bass', 'Undertow'];
await seed('bogo-fixture', B); await seed('writer-test', W); await seed('demos-test', S.map((f, i) => [i * 4, i % 3 === 1 ? '' : ['Drums soon.', '', 'Needs a voice.'][i % 3], { audio: D + f, title: T[i] }]));
await seed('lens-test', [IMG + 'bogo-profile.jpg', IMG + 'scenic-room.jpg', PPL + 'ex-dj.jpg', IMG + 'bogo-seated.jpg', PPL + 'ex-recording-artist.jpg', IMG + 'studio-control-room-1400.jpg', IMG + 'bogo-denim.jpg', PPL + 'ex-songwriter.jpg', IMG + 'bogo-scenic.jpg'].map((f, i) => [i * 5, i % 4 === 0 ? 'Available light.' : '', { pics: [f] }]));
sql(times.map(([id, t, l, c]) => `UPDATE posts SET created_at=${t}, like_count=${l}, comment_count=${c} WHERE id='${id}';`).join('\n'));
