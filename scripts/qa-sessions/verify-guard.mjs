// What must never happen in a Session shared with Discord: the cases an independent review raised (2026-12-28).
// LOCAL and simulated only. Run on its own, never beside another verify script. See lib-live.mjs for the setup.
//   node scripts/qa-sessions/verify-guard.mjs
import { HALL, openHall, UID, GUILD, DC, score, check, eq, sleep, sql, linkMember, ctl, mockState, voice, voiceChannels, get, post, act, active, room, until, startNow, reset, prepare } from './lib-live.mjs';

const { B, P, W, M } = await prepare();
const [HOST, PDM, WR] = ['bogo-fixture', 'producer-test', 'writer-test'].map(UID);
const KAI = '700000000000000051', NIA = '700000000000000052', FACE = 'a'.repeat(32), HOUR = 3_600_000;
const home = async (c) => (await get(c, '/api/sessions/home')).j;
const seen = async (c, title) => (await home(c))?.rooms.find((r) => r.title === title) ?? null;
const wait = (fn, ms = 30_000) => until(fn, ms, 700);
const chan = async (id, name, extra = {}) => { await ctl('seed', { channels: [{ id, type: 2, name, parent_id: HALL, user_limit: 0, ...extra }] }); return id; };
const sit = (user, channel) => ctl('voice', { user, channel });
const seat = (id, u) => sql([`SELECT status FROM open_session_joins WHERE session_id = '${id}' AND user_id = '${u}'`], true)[0]?.status ?? null;
const data = (id) => JSON.parse(sql([`SELECT data FROM session_rooms WHERE session_id = '${id}'`], true)[0]?.data ?? '{}');
const channelOf = async (name) => voiceChannels(await mockState()).find((c) => c.name === name)?.id;
const nudge = async (ch) => { await sit(NIA, ch); await sleep(600); await sit(NIA, null); }; // any change makes the sync look again
for (const [id, name] of [[KAI, 'Kai Rivers'], [NIA, 'Nia']]) await ctl('member', { user: id, in: true, name, avatar: FACE });
await home(B); await openHall();

console.log('\n--- no Discord id leaves the server ---');
const R1 = await chan('830000000000000011', 'Guard Room'); await sit(KAI, R1);
let r = await wait(() => seen(M, 'Guard Room')); const ID = r?.id, photo = r?.people[0]?.photo;
check('a picture has an address of its own', /^\/api\/sessions\/face\/[\w-]{8,40}\?v=/.test(photo ?? ''), photo);
await voice('writer-test', R1); await wait(async () => ((await active(W))?.id === ID ? 1 : null));
const said = (await Promise.all([home(M), home(W), room(M, ID), room(W, ID), active(W)])).map((x) => JSON.stringify(x)).join('\n');
check('not in a list, a page or the side bar, picture addresses included', !said.includes(KAI) && !/cdn\.discordapp|\/avatars\//.test(said));
eq('an unknown picture is nothing', (await get(M, '/api/sessions/face/aaaaaaaaaaaaaaaa')).s, 404);
await voice('writer-test', null);

console.log('\n--- the categories are asked again while a call runs ---');
sql([`UPDATE discord_scope SET skip = '["${R1}"]', updated_at = ${Date.now()}`]); await nudge(R1);
check('a room taken out leaves Opus', !!(await wait(async () => ((await seen(M, 'Guard Room')) ? null : 1))));
eq('the call itself is left alone', !!(await mockState()).voice[KAI], true);
await openHall(); await nudge(R1); await sleep(4000);
eq('and the same call is not put back as a new Session', await seen(M, 'Guard Room'), null);
await sit(KAI, null);

console.log('\n--- walking in ---');
let s = await startNow(B, 'Guard Open', { access: 'open', visibility: undefined }); check('started', s.s < 300, s.s + ' ' + s.t.slice(0, 200)); let id = s.j.id, ch = await channelOf('Guard Open');
await voice('bogo-fixture', ch); await wait(async () => ((await room(B, id)).members.length ? 1 : null));
sql([`INSERT OR REPLACE INTO blocks (blocker_id, blocked_id, created_at) VALUES ('${HOST}', '${PDM}', 1)`]);
await voice('producer-test', ch); await sit(NIA, ch); await wait(async () => ((await room(B, id)).others.includes('Nia') ? 1 : null)); await sleep(1500);
eq('someone the host blocked gets no place', seat(id, PDM), null);
check('and is not named to the host by their Discord name', !JSON.stringify(await room(B, id)).includes('producer_dc'));
sql([`DELETE FROM blocks WHERE blocker_id = '${HOST}' AND blocked_id = '${PDM}'`]); await voice('producer-test', null);
sql([`INSERT INTO open_session_joins (session_id, user_id, status, created_at, updated_at) VALUES ('${id}', '${PDM}', 'declined', 1, 1)`]);
await voice('producer-test', ch); await sit(NIA, null); await sleep(4000);
eq('someone the host declined stays declined', seat(id, PDM), 'declined');
await voice('producer-test', null);
await voice('writer-test', ch); eq('anyone else has a place', await wait(() => seat(id, WR)), 'accepted');
await voice('writer-test', null); await wait(async () => (sql([`SELECT left_at FROM session_people WHERE session_id = '${id}' AND user_id = '${WR}'`], true)[0]?.left_at ? 1 : null));
sql([`UPDATE session_people SET left_at = left_at - 200000 WHERE session_id = '${id}' AND user_id = '${WR}'`]); await nudge(ch);
eq('which goes once they have walked out', await wait(() => (seat(id, WR) === null ? 'gone' : null)), 'gone');
eq('nothing of the room is theirs any more', (await room(W, id)).join, null);
eq('locking it then keeps them out', (await act(B, id, 'lock')).s, 200); eq('… of the Session too', (await room(W, id)).role !== 'in', true); await act(B, id, 'unlock');

console.log('\n--- a lock is no key for later ---');
await voice('writer-test', ch); await wait(() => seat(id, WR)); await act(B, id, 'lock');
await voice('writer-test', null); await wait(async () => (sql([`SELECT left_at FROM session_people WHERE session_id = '${id}' AND user_id = '${WR}'`], true)[0]?.left_at ? 1 : null));
sql([`UPDATE session_people SET left_at = left_at - 200000 WHERE session_id = '${id}' AND user_id = '${WR}'`]); await nudge(R1); await wait(() => (seat(id, WR) === null ? 1 : null)); await sleep(1500);
check('what the lock gave them in Discord goes with the place', !(await mockState()).channels.find((c) => c.id === ch).permission_overwrites.some((o) => o.id === DC['writer-test']) && !(data(id).let ?? []).includes(DC['writer-test']), JSON.stringify(data(id)));
await act(B, id, 'unlock'); await sit(NIA, ch); await sleep(4000); check('and the host’s own screen carries nobody’s Discord id', (await room(B, id)).guests.some((g) => g.id) && !JSON.stringify(await room(B, id)).includes(NIA)); await sit(NIA, null);

console.log('\n--- removed is removed ---');
await voice('writer-test', ch); await wait(() => seat(id, WR));
await ctl('fail', { mode: '500' }); const rem = act(B, id, 'remove', WR); await rem; await ctl('fail', { mode: null });
check('written down although Discord did not answer', (data(id).out ?? []).includes(DC['writer-test']), JSON.stringify(data(id)));
await nudge(ch); await sleep(4000); eq('and still sitting there gives no place back', seat(id, WR), null);
await voice('writer-test', null);

console.log('\n--- a call with people in it is not ended ---');
await sit(NIA, ch); await voice('bogo-fixture', null); await sleep(2500);
sql([`UPDATE session_rooms SET data = json_set(data, '$.seen', ${Date.now() - 2 * HOUR}, '$.until', ${Date.now() - 1000}), until_at = ${Date.now() - 1000} WHERE session_id = '${id}'`, `UPDATE open_sessions SET start_at = start_at - ${2 * HOUR} WHERE id = '${id}'`]);
for (let i = 0; i < 5; i++) { await home(P); await get(P, '/api/live?mine=1'); await sleep(700); }
eq('a guest alone in it keeps it standing', (await room(B, id)).state, 'live'); check('its channel is still there', !!(await channelOf('Guard Open')));
await act(B, id, 'cancel'); await sit(NIA, null);
eq('an ended room keeps no Discord ids', Object.keys(data(id)).sort().join(), 'channel,until');

console.log('\n--- a room that started in Discord, hosted by a member ---');
const R2 = await chan('830000000000000012', 'Guard Host'); await voice('producer-test', R2);
r = await wait(() => seen(B, 'Guard Host')); id = r?.id;
sql([`UPDATE session_rooms SET data = json_set(data, '$.until', ${Date.now() + 60_000}), until_at = ${Date.now() + 60_000} WHERE session_id = '${id}'`]); await nudge(R2);
check('two hours in, it goes on while people are in it', !!(await wait(() => (data(id).until > Date.now() + HOUR ? 1 : null))), JSON.stringify(data(id)));
await ctl('channel', { id: R2, lock: true }); await wait(async () => ((await room(P, id)).locked ? 1 : null));
let q = await act(P, id, 'unlock'); eq('a lock set in Discord is not undone from Opus', q.s, 409); check('… and Discord is untouched', (await mockState()).channels.find((c) => c.id === R2).permission_overwrites.some((o) => o.id === GUILD && BigInt(o.deny) & (1n << 20n)), q.t);
await ctl('channel', { id: R2, lock: false }); await wait(async () => ((await room(P, id)).locked ? null : 1));
await ctl('channel', { id: R2, lock: true }); await wait(async () => ((await room(P, id)).locked ? 1 : null)); await act(P, id, 'lock'); eq('nor by locking it again first', (await act(P, id, 'unlock')).s, 409); await ctl('channel', { id: R2, lock: false }); await wait(async () => ((await room(P, id)).locked ? null : 1));
eq('their own lock is', [(await act(P, id, 'lock')).s, (await act(P, id, 'unlock')).s].join(), '200,200');
const quiet = await post(P, '/api/discord/link', { auto: false }); await nudge(R2);
check('switching Sessions from the server off takes it down', quiet.s === 200 && !!(await wait(async () => ((await seen(B, 'Guard Host')) ? null : 1))));
eq('the call goes on', !!(await mockState()).voice[DC['producer-test']], true);
await post(P, '/api/discord/link', { auto: true }); await voice('producer-test', null);

reset(); for (const h of Object.keys(DC)) linkMember(h);
console.log(`\n${score.passes} PASS, ${score.fails} FAIL`);
process.exit(score.fails ? 1 : 0);
