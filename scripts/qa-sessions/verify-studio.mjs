// SIMULATION, not real Discord: a host running their room from Opus (rename, size, lock, mute, remove, hand over, knock),
// Discord changes followed by Opus, what the bot says, and what each viewer is told. Same prereqs as verify-live.mjs.
// Run it alone, never beside verify-live.mjs: both use the same fixtures. About a minute and a half.
import { HALL, openHall, active, UID, GUILD, DC, ALL_BOT, CONNECT, score, check, eq, sleep, sql, kvDel, ctl, mockState, voice, voiceChannels, get, post, room, until, startNow, reset, made, prepare } from './lib-live.mjs';

const { B, P, W, M } = await prepare();
const does = (c, id, data) => post(c, `/api/sessions/${id}`, data);
const row = (id) => sql([`SELECT title, spots, status, host_user_id, end_at FROM open_sessions WHERE id = '${id}'`], true)[0];
const GUEST = '700000000000000044';
const DENY = (o) => !!o && (BigInt(o.deny) & CONNECT) !== 0n, ALLOW = (o) => !!o && (BigInt(o.allow) & CONNECT) !== 0n;
const chOf = async (id) => (await mockState()).channels.find((c) => c.id === id);
const owOf = async (ch, who) => (await chOf(ch))?.permission_overwrites.find((o) => o.id === who);
const said = async (ch) => (await mockState()).messages.filter((m) => m.channel_id === ch).map((m) => m.content);
const PDM = UID('producer-test'), WR = UID('writer-test'), HOST = UID('bogo-fixture');

console.log('\n--- 1. one start, one room ---');
const key = 'qa-key-' + Date.now().toString(36);
const [a, b] = await Promise.all([startNow(B, 'QA Studio One', { key }), startNow(B, 'QA Studio One', { key })]);
eq('two presses at once both answer 200', [a.s, b.s].join(), '200,200');
check('...with the same Session', a.j?.id && a.j.id === b.j?.id, a.j?.id + ' ' + b.j?.id);
const SID = a.j.id; made.push(SID);
let rooms = voiceChannels(await mockState()).filter((c) => c.name === 'QA Studio One');
eq('...and one channel in Discord', rooms.length, 1);
const CH = rooms[0].id;
eq('the channel holds the Session’s size', rooms[0].user_limit, 5);
const v = (a.j.again ? b : a).j.room;
check('the answer carries the room, ready to draw', v?.state === 'live' && v.role === 'host' && v.capacity === 5 && v.people?.length === 1, JSON.stringify(v)?.slice(0, 200));

console.log('\n--- 2. rename ---');
let r = await does(B, SID, { action: 'rename', title: 'Late Night Vocals' });
eq('rename: 200', r.s, 200); eq('Discord has the name', (await chOf(CH)).name, 'Late Night Vocals'); eq('the answer has it too', r.j?.room?.title, 'Late Night Vocals');
eq('a short name is refused: 400', (await does(B, SID, { action: 'rename', title: 'x' })).s, 400);
await does(B, SID, { action: 'rename', title: 'Second Name' });
r = await does(B, SID, { action: 'rename', title: 'Third Name' });
eq('Discord’s limit on renames is said: 429', r.s, 429); check('...in plain words, with the wait', /twice every ten minutes.*minute/.test(r.j?.error ?? ''), r.t);
eq('...and Opus keeps the name Discord has', row(SID).title, 'Second Name');

console.log('\n--- 3. size ---');
r = await does(B, SID, { action: 'capacity', people: 6 });
eq('size 6: 200', r.s, 200); eq('Discord holds six', (await chOf(CH)).user_limit, 6); eq('Opus shows six', r.j?.room?.capacity, 6);
for (const n of [1, 22, 'x']) eq(`size ${n} is refused: 400`, (await does(B, SID, { action: 'capacity', people: n })).s, 400);
await ctl('fail', { mode: '500' });
r = await does(B, SID, { action: 'capacity', people: 9 });
await ctl('fail', { mode: null });
check('Discord down: an error, never a false success', r.s >= 500, String(r.s)); eq('...and still six on Opus', row(SID).spots, 5); eq('...and in Discord', (await chOf(CH)).user_limit, 6);

console.log('\n--- 4. lock, knock, let in ---');
eq('lock: 200', (await does(B, SID, { action: 'lock' })).s, 200);
check('Discord denies everyone', DENY(await owOf(CH, GUILD)));
r = await does(P, SID, { action: 'join' });
eq('a knock: 200', r.s, 200); eq('...waits', r.j?.room?.role, 'asked'); check('...and gives no way in', r.j?.room?.join === null && !ALLOW(await owOf(CH, DC['producer-test'])));
eq('the host sees who knocks', (await room(B, SID)).asking.map((x) => x.id).join(), PDM);
r = await does(B, SID, { action: 'accept', userId: PDM });
eq('let in: 200', r.s, 200);
check('they can enter the locked room', ALLOW(await owOf(CH, DC['producer-test'])) && (await voice('producer-test', CH)).ok);
check('others still can’t', !(await voice('writer-test', CH)).ok);
eq('unlock: 200', (await does(B, SID, { action: 'unlock' })).s, 200);
check('Discord opens again', !DENY(await owOf(CH, GUILD)));
await voice('bogo-fixture', CH);

console.log('\n--- 5. what the bot says ---');
await sleep(500);
const lines = await said(CH), msgs = (await mockState()).messages.filter((m) => m.channel_id === CH);
check('size is said once', lines.filter((x) => x === '👥 Session capacity changed to 6.').length === 1, JSON.stringify(lines));
check('lock then unlock within a minute is one line, rewritten', lines.filter((x) => /locked the session/.test(x)).length === 1 && lines.some((x) => /^🔓 .+ unlocked the session\.$/.test(x)), JSON.stringify(lines));
check('nothing pings, and it is silent', msgs.every((m) => m.allowed_mentions?.parse?.length === 0 && m.flags === 4096));
eq('nothing else is said', lines.length, 2);

console.log('\n--- 6. mute ---');
r = await does(B, SID, { action: 'mute', userId: PDM });
eq('mute: 200', r.s, 200); eq('Discord muted them', (await mockState()).voice[DC['producer-test']]?.mute, true);
eq('unmute: 200', (await does(B, SID, { action: 'unmute', userId: PDM })).s, 200); eq('Discord lifted it', (await mockState()).voice[DC['producer-test']]?.mute, false);
await ctl('bot-perms', { permissions: String(BigInt(ALL_BOT) & ~(1n << 22n)) });
r = await does(B, SID, { action: 'mute', userId: PDM });
eq('without the permission: 502', r.s, 502); check('...which it names', /Mute Members/.test(r.j?.error ?? ''), r.t.slice(0, 200));
await ctl('bot-perms', { permissions: ALL_BOT });
eq('someone not in the Session: 404', (await does(B, SID, { action: 'mute', userId: WR })).s, 404);
eq('the host can’t aim at themselves: 400', (await does(B, SID, { action: 'mute', userId: HOST })).s, 400);

await ctl('server-mute', { user: DC['producer-test'], on: true });
eq('a moderator’s mute is not the host’s to lift: 409', (await does(B, SID, { action: 'unmute', userId: PDM })).s, 409);
eq('...nor to take over: 409', (await does(B, SID, { action: 'mute', userId: PDM })).s, 409);
eq('...so it stands', (await mockState()).voice[DC['producer-test']]?.mute, true);
await ctl('server-mute', { user: DC['producer-test'], on: false });

console.log('\n--- 7. someone from Discord, not on Opus ---');
await ctl('member', { user: GUEST, in: true, name: 'Guest Gia' }); await ctl('voice', { user: GUEST, channel: CH });
let hv = await until(async () => { const x = await room(B, SID); return x.guests.length ? x : null; }, 16_000);
hv = await until(async () => { const x = await room(B, SID); return x.guests[0]?.id ? x : null; }, 16_000) ?? hv; const GK = hv.guests[0]?.id;
check('the host sees them, with a key to act on that is not their Discord id', hv.guests.length === 1 && hv.guests[0].name === 'Guest Gia' && !!GK && !JSON.stringify(hv).includes(GUEST), JSON.stringify(hv.guests));
eq('their Discord id is no key', (await does(B, SID, { action: 'remove', guest: GUEST })).s, 404);
eq('a member sees the name without the id', JSON.stringify((await room(P, SID)).guests.map((g) => [g.id, g.name])), JSON.stringify([['', 'Guest Gia']]));
eq('an outsider sees who is in an open room, with no id to act on', JSON.stringify((await room(W, SID)).guests.map((g) => [g.id, g.name])), JSON.stringify([['', 'Guest Gia']]));
r = await does(B, SID, { action: 'remove', guest: GK });
eq('remove the guest: 200', r.s, 200); check('they are out', !(await mockState()).voice[GUEST]);
check('and can’t walk back in', !(await ctl('voice', { user: GUEST, channel: CH })).ok);
await ctl('voice', { user: DC['writer-test'], channel: null });
eq('someone who isn’t in this room can’t be aimed at: 404', (await does(B, SID, { action: 'remove', guest: DC['writer-test'] })).s, 404);

console.log('\n--- 8. only the host ---');
for (const [who, c] of [['a member', P], ['an outsider', W], ['someone without Discord', M]])
  for (const x of [{ action: 'lock' }, { action: 'unlock' }, { action: 'rename', title: 'Taken over' }, { action: 'capacity', people: 9 }, { action: 'mute', userId: HOST }, { action: 'remove', userId: PDM }, { action: 'remove', guest: GUEST }, { action: 'host', userId: PDM }, { action: 'cancel' }, { action: 'accept', userId: WR }, { action: 'invite', userId: WR }]) {
    const q = await does(c, SID, x); check(`${who} can’t ${x.action}`, q.s >= 400 && q.s < 500, String(q.s));
  }
const still = row(SID); check('nothing moved', still.title === 'Second Name' && still.spots === 5 && still.host_user_id === HOST && still.status === 'open' && !still.end_at, JSON.stringify(still));
const out = await room(W, SID);
check('an outsider is told no address, call link, requests or permissions', out.join === null && out.asking.length === 0 && out.invited.length === 0 && out.lacks.length === 0 && out.address === null, JSON.stringify(out).slice(0, 300));

console.log('\n--- 9. changed in Discord, followed by Opus ---');
await ctl('channel', { id: CH, name: 'Named in Discord', user_limit: 8 });
let ok = await until(async () => { const x = await room(B, SID); return x.title === 'Named in Discord' && x.capacity === 8 ? x : null; }, 16_000);
check('a new name and size', !!ok, JSON.stringify(row(SID)));
await ctl('channel', { id: CH, lock: true });
ok = await until(async () => { const x = await room(P, SID); return x.locked ? x : null; }, 16_000);
check('locked by hand shows as locked', !!ok); await sleep(400);
check('...and the people in it keep their way in', ALLOW(await owOf(CH, DC['producer-test'])));
await ctl('channel', { id: CH, lock: false });
check('...and unlocked again', !!(await until(async () => ((await room(B, SID)).locked ? null : true), 16_000)));

console.log('\n--- 10. hand over ---');
await does(B, SID, { action: 'lock' }); // an unlocked room lets people straight in; asking needs a locked one
eq('asking to join a locked room: not in yet', (await does(W, SID, { action: 'join' })).j?.room?.role ?? (await room(W, SID)).role, 'asked');
eq('someone outside can’t be made host: 404', (await does(B, SID, { action: 'host', userId: WR })).s, 404);
r = await does(B, SID, { action: 'host', userId: PDM });
eq('hand over: 200', r.s, 200); eq('the old host is now a member', r.j?.room?.role, 'in');
eq('the old host can’t lock any more: 404', (await does(B, SID, { action: 'lock' })).s, 404);
const nv = await room(P, SID);
eq('the new host has the controls', nv.role, 'host'); eq('...and the waiting request', nv.asking.map((x) => x.id).join(), WR);
eq('...and can lock', (await does(P, SID, { action: 'lock' })).s, 200);
await sleep(400); check('the bot says who', (await said(CH)).some((x) => /^🎙️ .+ transferred host to .+\.$/.test(x)), JSON.stringify(await said(CH)));
eq('back again', (await does(P, SID, { action: 'host', userId: HOST })).s, 200);

console.log('\n--- 11. remove, leave, end ---');
await does(B, SID, { action: 'unlock' });
eq('remove a member: 200', (await does(B, SID, { action: 'remove', userId: PDM })).s, 200);
check('out of the call', !(await mockState()).voice[DC['producer-test']]); check('kept out, in an open room', !(await voice('producer-test', CH)).ok && DENY(await owOf(CH, DC['producer-test'])));
r = await does(P, SID, { action: 'join' }); console.log('     (asking again after a removal answers ' + r.s + ')');
await does(B, SID, { action: 'accept', userId: WR }); await voice('writer-test', CH); await does(B, SID, { action: 'mute', userId: WR });
eq('muted before the end', (await mockState()).voice[DC['writer-test']]?.mute, true);
r = await does(B, SID, { action: 'cancel' });
eq('end: 200', r.s, 200); eq('the answer says ended', r.j?.room?.state, 'ended');
eq('and that Discord closed the room', r.j?.closed, true);
check('the channel is gone', !!(await until(async () => !(await chOf(CH)), 5000, 300)));

console.log('\n--- 12. a private room ---');
const p = await startNow(B, 'QA Private Secret', { visibility: 'invite', invite: ['writer-test'] }); made.push(p.j?.id);
const PID2 = p.j?.id, pch = voiceChannels(await mockState())[0];
check('nobody in the server can connect to it', DENY(pch.permission_overwrites.find((o) => o.id === GUILD)), JSON.stringify(pch));
check('...or see that it exists', (BigInt(pch.permission_overwrites.find((o) => o.id === GUILD).deny) & (1n << 10n)) !== 0n);
eq('an outsider is told it isn’t there', (await room(P, PID2)).state, 'gone'); eq('...and can’t knock: 404', (await does(P, PID2, { action: 'join' })).s, 404);
r = await does(W, PID2, { action: 'accept-invite' }); eq('the invited walks in: 200', r.s, 200);
check('...with a way in', !!(await until(async () => (ALLOW(await owOf(pch.id, DC['writer-test'])) ? true : null), 4000, 300)));
// Removed while a page of theirs is still loading, and with an old invitation in hand.
await voice('writer-test', pch.id);
const [, gone] = await Promise.all([Promise.all([0, 1, 2, 3].map(() => room(W, PID2))), does(B, PID2, { action: 'remove', userId: WR })]);
eq('removed from a private room: 200', gone.s, 200); await Promise.all([room(W, PID2), room(W, PID2)]); await sleep(300);
check('a page already loading doesn’t let them back in', DENY(await owOf(pch.id, DC['writer-test'])), JSON.stringify(await owOf(pch.id, DC['writer-test'])));
eq('and the old invitation is gone: 404', (await does(W, PID2, { action: 'accept-invite' })).s, 404);
const n0 = row(PID2).title; await ctl('channel', { id: pch.id, lock: false }); await sleep(1500);
check('opened by hand in Discord, Opus still says private', (await room(B, PID2)).locked === true && row(PID2).title === n0);

console.log('\n--- 12b. ended while Discord refuses ---');
const e1 = await startNow(B, 'QA Stubborn', { visibility: 'invite' }); made.push(e1.j?.id); // ends the private one above too
await ctl('fail', { mode: '500' }); r = await does(B, e1.j.id, { action: 'cancel' }); await ctl('fail', { mode: null });
check('over on Opus, and honest that Discord hasn’t closed it', r.s === 200 && r.j?.closed === false, r.t.slice(0, 200));
const p3 = await startNow(B, 'QA Delete Me', { visibility: 'invite' }); made.push(p3.j?.id);
const pch3 = voiceChannels(await mockState()).find((c) => c.name === 'QA Delete Me');

console.log('\n--- 13. the channel is deleted in Discord ---');
await ctl('delete-channel', { id: pch3.id });
check('the Session ends on Opus by itself', !!(await until(async () => ((await room(B, p3.j.id)).state === 'ended' ? true : null), 20_000)), JSON.stringify(await room(B, p3.j.id)).slice(0, 200));

console.log('\n--- 14. a channel of the server’s own, and the sweep ---');
const OWN = '820000000000000001', before = [{ id: DC['writer-test'], type: 1, allow: String(CONNECT | (1n << 10n)), deny: '0' }];
await openHall();
await ctl('seed', { channels: [{ id: OWN, type: 2, parent_id: HALL, name: 'Community Hang', user_limit: 0, permission_overwrites: before }] });
await voice('bogo-fixture', null); await voice('producer-test', OWN); await voice('writer-test', OWN);
kvDel('dc:sweep');
const h = await until(async () => { await get(P, '/api/live?sessions=1'); const x = await active(P); return x?.role === 'host' ? x : null; }, 30_000);
check('a call started in Discord is a Session on Opus', !!h, JSON.stringify(h)); made.push(h?.id);
check('the room Discord refused to close is closed by the sweep', !!(await until(async () => (voiceChannels(await mockState()).some((c) => c.name === 'QA Stubborn') ? null : true), 5000, 300)));
await does(W, h.id, { action: 'join' }); await does(P, h.id, { action: 'accept', userId: WR });
eq('lock it: 200', (await does(P, h.id, { action: 'lock' })).s, 200);
eq('mute, then remove: 200', (await does(P, h.id, { action: 'mute', userId: WR })).s, 200);
eq('remove: 200', (await does(P, h.id, { action: 'remove', userId: WR })).s, 200); check('kept out while it lasts', DENY(await owOf(OWN, DC['writer-test'])));
eq('end: 200', (await does(P, h.id, { action: 'cancel' })).s, 200);
const left = await chOf(OWN);
check('the server keeps its channel, name and size', left?.name === 'Community Hang' && left.user_limit === 0);
eq('...and exactly the permissions it had', JSON.stringify(left?.permission_overwrites), JSON.stringify(before));

for (const id of made.filter(Boolean)) kvDel('dc:room:' + id);
reset();
console.log(`\n${score.passes} PASS, ${score.fails} FAIL`);
process.exit(score.fails ? 1 : 0);
