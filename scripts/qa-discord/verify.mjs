// SIMULATION, not real Discord: the server page, the bot's answers, role sync and the Core Collective door, end to end
// against scripts/qa-sessions/mock-discord.mjs. LOCAL only. Prereqs as scripts/qa-studio/verify.mjs (build, migrations,
// qa-profiles/seed.sh, .dev.vars with the DISCORD_* mock lines and ADMIN_EMAILS=bogo-fixture@test.local, the mock on
// 8793, `wrangler dev --port 8792 --test-scheduled`, qa-profiles/login.mjs against that address). About a minute.
// It ends two members' access on purpose, which signs them out: run login.mjs producer-test writer-test again before another suite.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
const { request } = createRequire(import.meta.url)('playwright');
const base = process.env.BASE || 'http://localhost:8792', MOCK = process.env.MOCK || 'http://127.0.0.1:8793';
if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(base)) throw new Error('local only');
const APP = '900000000000000001', GUILD = '800000000000000001';
const wr = (...a) => execFileSync('npx', ['wrangler', ...a], { stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' });
const sql = (s) => { fs.writeFileSync('/tmp/qa/discord.sql', s); wr('d1', 'execute', 'opus-db', '--local', '--file', '/tmp/qa/discord.sql'); };
const rows = (s) => JSON.parse(wr('d1', 'execute', 'opus-db', '--local', '--json', '--command', s))[0].results;
const kvAll = (o) => { fs.writeFileSync('/tmp/qa/dc-kv.json', JSON.stringify(Object.entries(o).map(([key, v]) => ({ key, value: typeof v === 'string' ? v : JSON.stringify(v) })))); wr('kv', 'bulk', 'put', '/tmp/qa/dc-kv.json', '--local', '--binding', 'WAITLIST'); };
const kvGone = (keys) => { fs.writeFileSync('/tmp/qa/dc-del.json', JSON.stringify(keys)); wr('kv', 'bulk', 'delete', '/tmp/qa/dc-del.json', '--force', '--local', '--binding', 'WAITLIST'); };
const as = (h) => request.newContext({ baseURL: base, storageState: `/tmp/qa/${h}.json`, extraHTTPHeaders: { origin: base } });
const ctl = async (p, body = {}) => (await fetch(MOCK + '/__ctl/' + p, { method: 'POST', headers: { 'content-type': 'application/json', connection: 'close' }, body: JSON.stringify(body) })).json();
const state = () => ctl('state');
let ok = 0, bad = 0;
const is = (name, v, got) => { if (v) ok++; else { bad++; console.log('FAIL', name, got === undefined ? '' : JSON.stringify(got).slice(0, 300)); } };

const u = (h) => 'qa-u-' + h, B = u('bogo-fixture'), P = u('producer-test'), W = u('writer-test');
const D = { bogo: '700000000000000001', producer: '700000000000000002', writer: '700000000000000003', core: '700000000000000010', core2: '700000000000000011', stranger: '700000000000000012' };
const R = { member: '810', core: '811', mod: '812', high: '813', producers: '814', verified: '815', other: '816', artists: '817', secret: '818', gate: '819' }; for (const k in R) R[k] = '8000000000000' + R[k] + '00';
const keys = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']);
const hex = (b) => Buffer.from(b).toString('hex');
const pub = hex(await crypto.subtle.exportKey('raw', keys.publicKey));
const sign = async (s) => hex(await crypto.subtle.sign('Ed25519', keys.privateKey, new TextEncoder().encode(s)));
/** What Discord does when someone presses something: a signed POST with no cookie and no origin. */
async function hit(body, o = {}) {
  const text = JSON.stringify(body), ts = String(o.ts ?? Math.floor(Date.now() / 1000));
  const r = await fetch(base + '/api/discord/interactions', { method: 'POST', body: o.body ?? text, headers: { 'content-type': 'application/json', connection: 'close', ...(o.bare ? {} : { 'x-signature-ed25519': o.sig ?? await sign(ts + text), 'x-signature-timestamp': ts }) } });
  return { s: r.status, j: await r.json().catch(() => null) };
}
const from = (id, roles = []) => ({ application_id: APP, guild_id: GUILD, member: { user: { id, username: 'user', global_name: 'Some One (x)' }, roles } });
const cmd = (id, name, extra = {}, roles) => hit({ type: 2, ...from(id, roles), data: { type: 1, name, ...extra } });
const press = (id, custom_id, flags = 0, roles) => hit({ type: 3, ...from(id, roles), data: { custom_id }, message: { flags } });
const view = (id, target) => hit({ type: 2, ...from(id), data: { type: 2, name: 'View Opus Profile', target_id: target } });
const said = (r) => JSON.stringify(r.j?.data ?? {});

const [A, M] = await Promise.all([as('bogo-fixture'), as('producer-test')]);
const N = await request.newContext({ baseURL: base, extraHTTPHeaders: { origin: base } });
const act = async (who, data) => { const r = await who.post('/api/discord/server', { data }); return { s: r.status(), j: await r.json().catch(() => null) }; };
const holds = async (id) => (await state()).held[id] ?? [];

await ctl('reset'); await ctl('key', { key: pub, app: APP });
await ctl('seed', {
  top: 50,
  roles: [{ id: R.member, name: 'Opus Member', position: 5 }, { id: R.core, name: 'Core Collective', position: 6 }, { id: R.mod, name: 'Mods', position: 20, permissions: '8192' }, { id: R.high, name: 'Above', position: 60 }, { id: R.producers, name: '🎧・Producer', position: 4 }, { id: R.verified, name: 'Opus Verified', position: 7 }, { id: R.other, name: 'Level 10', position: 2 }, { id: R.secret, name: 'Backstage', position: 3 }, { id: R.gate, name: 'Gate', position: 1, permissions: '2048' }],
  channels: [{ id: '820000000000000001', name: 'rules', type: 0 }, { id: '820000000000000002', name: 'memes', type: 0 }, { id: '820000000000000003', name: 'Lounge', type: 2 }, { id: '820000000000000004', name: 'staff', type: 0, permission_overwrites: [{ id: GUILD, type: 0, allow: '0', deny: '1024' }, { id: R.secret, type: 0, allow: '1024', deny: '0' }] }],
  onboarding: [{ title: 'What do you do?', options: [{ title: 'Rap', role_ids: [R.other], channel_ids: [] }] }],
});
for (const id of Object.values(D)) await ctl('member', { user: id, in: true });
kvGone([...[P, W, B].map((x) => 'dc:card:' + x), ...Object.values(D).flatMap((x) => ['dc:clear:' + x, 'dc:was:' + x]), 'dc:pubkey', 'dc:server:v1', 'dc:bot', 'revoked:' + W, 'dc:all', 'dc:cat']);
kvAll({ ['dc:u:' + B]: { id: D.bogo, name: 'bogo', at: 1 }, ['dc:d:' + D.bogo]: B, ['dc:u:' + P]: { id: D.producer, name: 'prod', at: 1 }, ['dc:d:' + D.producer]: P, ['dc:u:' + W]: { id: D.writer, name: 'writer', at: 1 }, ['dc:d:' + D.writer]: W, 'dc:all': [[B, D.bogo], [P, D.producer], [W, D.writer]] });
const T = Date.now();
sql(`DELETE FROM rate_limits; DELETE FROM access_invites WHERE note LIKE 'Discord%'; DELETE FROM blocks WHERE blocker_id IN ('${B}','${P}','${W}') OR blocked_id IN ('${B}','${P}','${W}'); UPDATE users SET role = 'admin' WHERE id = '${B}';
DELETE FROM open_sessions WHERE id LIKE 'qa-dc-%';
INSERT INTO open_sessions (id, host_user_id, title, note, looking_for, start_at, end_at, timezone, place_id, studio, address, spots, status, created_at, updated_at, remote, visibility) SELECT 'qa-dc-' || v, '${P}', v || ' *room*', '', '', ${T - 60000}, ${T + 3600000}, 'America/Chicago', place_id, '', 'https://discord.gg/secretroom', 5, 'open', ${T}, ${T}, 1, v FROM profiles, (SELECT 'public' AS v UNION SELECT 'invite') WHERE owner_user_id = '${P}' AND kind = 'musician';`);

// 1. Nobody but Discord is answered
is('no signature', (await hit({ type: 1 }, { bare: true })).s === 401);
is('a wrong signature', (await hit({ type: 1 }, { sig: '00'.repeat(64) })).s === 401);
is('changed after signing', (await hit({ type: 1 }, { body: '{"type":2}' })).s === 401);
is('an old signature', (await hit({ type: 1 }, { ts: Math.floor(Date.now() / 1000) - 900 })).s === 401);
const ping = await hit({ type: 1, application_id: APP }); is('Discord’s ping', ping.s === 200 && ping.j.type === 1, ping);
is('another app', (await hit({ type: 1, application_id: '1234567' })).s === 401);
is('another server', /works in the Opus Collective/.test(said(await hit({ type: 2, ...from(D.bogo), guild_id: '1', data: { type: 1, name: 'opus' } }))));

// 2. Only an admin reads or changes the server
is('signed out page', !(await (await N.get('/account/access/discord')).text()).includes('Level 10'));
is('member page', !(await (await M.get('/account/access/discord')).text()).includes('Level 10'));
is('member action', (await act(M, { action: 'sync', on: true })).s === 403);
is('signed out action', [401, 403].includes((await act(N, { action: 'sync', on: true })).s));
is('cross-site action', (await A.post('/api/discord/server', { data: { action: 'sync', on: true }, headers: { origin: 'https://evil.example' } })).status() === 403);
const before = await state(), page = await (await A.get('/account/access/discord')).text(), after = await state();
is('the page shows the server', page.includes('Level 10') && page.includes('2,171') && page.includes('memes') && page.includes('What do you do?'));
is('opening it changes nothing', JSON.stringify(before) === JSON.stringify(after));
is('no key on the page', !page.includes(pub) && !/Bot x/.test(page));

// 3. Which roles Opus may be pointed at
is('sync needs a member role', (await act(A, { action: 'sync', on: true })).s === 400);
is('door needs the core role', (await act(A, { action: 'door', on: true })).s === 400);
for (const [k, r] of [['member', R.mod], ['member', R.high], ['member', GUILD], ['member', '800000000000000777'], ['team', R.other], ['founding', R.other], ['core', GUILD], ['core', R.other], ['member', R.secret], ['member', R.gate]]) { const x = await act(A, { action: 'choose', key: k, role: r }); is('refused ' + k + ' ' + r, x.s === 400, x); }
is('team role is not made', (await act(A, { action: 'make-role', key: 'team' })).s === 400);
is('a role that exists is not doubled', (await act(A, { action: 'make-role', key: 'member' })).s === 409);
is('choose member', (await act(A, { action: 'choose', key: 'member', role: R.member })).s === 200);
is('one role, one use', (await act(A, { action: 'choose', key: 'verified', role: R.member })).s === 409);
for (const [k, r] of [['core', R.core], ['producers', R.producers], ['verified', R.verified]]) is('choose ' + k, (await act(A, { action: 'choose', key: k, role: r })).s === 200);
is('make artists', (await act(A, { action: 'make-role', key: 'artists' })).s === 200);
const made = (await state()).roles.find((r) => r.name === 'Artists'); is('a new role has no power', made?.permissions === '0', made);

// 4. Role sync: off until switched on, then only what was chosen
await cmd(D.producer, 'opus'); await new Promise((r) => setTimeout(r, 500));
is('sync off gives nothing', (await holds(D.producer)).length === 0);
await ctl('seed', { held: { [D.producer]: [R.other, R.mod] } });
is('sync on', (await act(A, { action: 'sync', on: true })).s === 200);
await cmd(D.producer, 'opus'); await new Promise((r) => setTimeout(r, 900));
let h = await holds(D.producer); is('member role, others untouched', h.includes(R.member) && h.includes(R.other) && h.includes(R.mod) && !h.includes(R.producers), h);
is('opt in', (await M.post('/api/discord/link', { data: { card: true } })).status() === 200);
h = await holds(D.producer); is('what they do, with their yes', h.includes(R.producers) || h.includes(made.id), h);
const calls = h.length; await cmd(D.producer, 'opus'); await new Promise((r) => setTimeout(r, 600)); is('settled', (await holds(D.producer)).length === calls);
await fetch(base + '/__scheduled?cron=2-59/5+*+*+*+*', { headers: { connection: 'close' } }); await new Promise((r) => setTimeout(r, 1500));
is('the timer reaches people who never pressed', (await holds(D.writer)).includes(R.member), await holds(D.writer));

// 5. Who sees a profile
const mine = await cmd(D.producer, 'profile'); is('own profile', /producer-test/.test(said(mine)) && mine.j.data.flags === 64, mine);
const none = said(await view(D.bogo, D.stranger));
is('someone who never said yes looks like nobody', said(await view(D.producer, D.writer)) === none, said(await view(D.producer, D.writer)));
is('with their yes', /producer-test/.test(said(await view(D.bogo, D.producer))));
is('someone not on Opus learns nothing', !/producer/i.test(said(await view(D.stranger, D.producer))));
is('same answer about nobody', said(await view(D.stranger, D.producer)) === said(await view(D.stranger, D.core)));
sql(`INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES ('${P}', '${B}', ${T});`);
is('blocked', said(await view(D.bogo, D.producer)) === none);
sql(`DELETE FROM blocks WHERE blocker_id = '${P}'; UPDATE profiles SET status = 'draft' WHERE owner_user_id = '${P}' AND kind = 'musician';`);
is('not published', said(await view(D.bogo, D.producer)) === none);
sql(`UPDATE profiles SET status = 'published' WHERE owner_user_id = '${P}' AND kind = 'musician';`);

// 6. Sessions
const ses = said(await cmd(D.bogo, 'sessions'));
is('public Sessions only', ses.includes('public') && !ses.includes('invite'), ses);
is('never the room’s link', !ses.includes('secretroom'));
is('Sessions are for members', !said(await cmd(D.stranger, 'sessions')).includes('public'));

// 7. The hub and the Blueprint
is('a member’s hub', said(await cmd(D.bogo, 'opus')).includes('/sessions/new'));
is('a stranger’s hub', /private early access/.test(said(await cmd(D.stranger, 'opus'))));
is('Blueprint', (await cmd(D.stranger, 'blueprint')).j.data.components[0].components.length === 5);
is('a goal', /works\/add/.test(said(await press(D.stranger, 'op:goal:release'))));
is('inside an answer it changes in place', (await press(D.stranger, 'op:goal:release', 64)).j.type === 7);
is('on the panel it is a new private answer', await press(D.stranger, 'op:blueprint').then((r) => r.j.type === 4 && r.j.data.flags === 64));
is('an unknown button', (await press(D.bogo, 'op:drop')).s === 200);

// 8. The door
is('closed by default', !said(await cmd(D.core, 'opus', {}, [R.core])).includes('/invite/'));
is('open it', (await act(A, { action: 'door', on: true, max: 1 })).s === 200);
is('not without the role', !said(await cmd(D.stranger, 'opus', {}, [R.other])).includes('/invite/'));
const quick = await Promise.all([1, 2, 3].map(() => cmd(D.core, 'opus', {}, [R.core])));
const code = quick.map((r) => said(r).match(/\/invite\/([\w-]+)/)?.[1]).find(Boolean);
is('an invitation', !!code, quick.map(said));
const list = () => rows("SELECT code, max_uses, uses, note FROM access_invites WHERE note LIKE 'Discord%'");
is('three presses make one, for one person', list().length === 1 && list()[0].max_uses === 1, list());
is('the same one again', said(await cmd(D.core, 'opus', {}, [R.core])).includes(code));
is('the limit holds', !said(await cmd(D.core2, 'opus', {}, [R.core])).includes('/invite/'));
sql(`UPDATE access_invites SET uses = 1 WHERE code = '${code}';`);
const used = said(await cmd(D.core, 'opus', {}, [R.core])); is('used: connect, no second', !used.includes('/invite/') && /Connect your Discord/.test(used), used);
sql(`UPDATE access_invites SET uses = 0, revoked_at = ${T} WHERE code = '${code}';`);
is('ended by an admin stays ended', !said(await cmd(D.core, 'opus', {}, [R.core])).includes('/invite/'));
kvAll({ ['revoked:' + W]: { by: B, at: 1 } }); await act(A, { action: 'door', on: true, max: 50 });
is('someone whose access ended gets no new invitation', !said(await cmd(D.writer, 'opus', {}, [R.core])).includes('/invite/'));
is('reopening the door gives nobody a second', !said(await cmd(D.core, 'opus', {}, [R.core])).includes('/invite/'));
kvGone(['revoked:' + W]);
is('closing', (await act(A, { action: 'choose', key: 'core', role: '' })).s === 200 && !said(await cmd(D.core2, 'opus', {}, [R.core])).includes('/invite/'));

// 9. Commands and the panel
is('commands', (await act(A, { action: 'commands' })).s === 200);
let st = await state(); is('address and five commands', st.endpoint === base + '/api/discord/interactions' && st.commands.length === 5, [st.endpoint, st.commands.length]);
await act(A, { action: 'commands' }); is('twice is the same', (await state()).commands.length === 5);
is('not in a voice channel', (await act(A, { action: 'panel', channel: '820000000000000003' })).s === 400);
await act(A, { action: 'panel', channel: '820000000000000001' }); await act(A, { action: 'panel', channel: '820000000000000001' });
st = await state(); is('one panel, updated in place', st.messages.length === 1 && st.messages[0].edits === 1, st.messages);

// 10. Leaving
is('end access', (await A.post('/api/access', { data: { action: 'end-member', member: W } })).status() === 200);
is('ended: role gone', !(await holds(D.writer)).includes(R.member));
is('ended: a stranger to the bot', /private early access/.test(said(await cmd(D.writer, 'opus'))));
await A.post('/api/access', { data: { action: 'restore-member', member: W } });
await ctl('fail', { mode: '500' });
is('disconnecting works while Discord is down', (await M.delete('/api/discord/link')).status() === 200);
await ctl('fail', { mode: null });
is('and is still to be done', JSON.parse(wr('kv', 'key', 'list', '--local', '--binding', 'WAITLIST', '--prefix', 'dc:clear:')).some((k) => k.name.endsWith(D.producer)));
is('forgotten at once', /private early access/.test(said(await cmd(D.producer, 'opus'))));
// Disconnecting is no way round it: the Discord is remembered as an existing member's until the account is gone.
const inv = (id, code) => sql(`INSERT INTO access_invites (code, note, max_uses, created_by, created_at, expires_at) VALUES ('${code}', 'Discord: x (${id})', 1, NULL, ${T}, ${T + 9e8});`);
await act(A, { action: 'choose', key: 'core', role: R.core }); await act(A, { action: 'door', on: true, max: 50 });
is('a member who disconnects gets no invitation', !said(await cmd(D.producer, 'opus', {}, [R.core])).includes('/invite/'));
inv(D.producer, 'QADOOR0001'); inv(D.writer, 'QADOOR0002');
is('end two members', (await Promise.all([P, W].map((member) => A.post('/api/access', { data: { action: 'end-member', member } })))).every((r) => r.status() === 200));
is('their unused invitations end too', rows("SELECT code FROM access_invites WHERE code LIKE 'QADOOR%' AND revoked_at IS NOT NULL").length === 2);
await Promise.all([P, W].map((member) => A.post('/api/access', { data: { action: 'restore-member', member } })));
await A.post('/api/access', { data: { action: 'create', note: 'Discord: x (' + D.core2 + ')', uses: 1 } });
is('nobody can write an invitation that looks like the bot’s', rows(`SELECT code FROM access_invites WHERE note LIKE 'Discord:%(${D.core2})'`).length === 0);
await act(A, { action: 'choose', key: 'member', role: '' });
is('sync stops with its role', JSON.parse(wr('kv', 'key', 'get', 'dc:server:v1', '--local', '--binding', 'WAITLIST')).sync === false);
is('the page survives Discord failing', await ctl('fail', { mode: '500' }).then(() => A.get('/account/access/discord')).then((r) => r.status() === 200));
await ctl('fail', { mode: null });
const kinds = new Set((await state()).channels.map((c) => c.id)); is('every channel still there', ['820000000000000001', '820000000000000002', '820000000000000003'].every((c) => kinds.has(c)));
is('every role still there', Object.entries(R).filter(([k]) => k !== 'artists').every(([, id]) => st.roles.some((r) => r.id === id)));

sql("DELETE FROM open_sessions WHERE id LIKE 'qa-dc-%'; DELETE FROM access_invites WHERE note LIKE 'Discord%';");
kvGone(['dc:server:v1', 'dc:pubkey']);
console.log(ok + ' passed, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
