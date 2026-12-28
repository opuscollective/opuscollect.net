// Discord and Opus as one Sessions system: what starts in Discord, what starts on Opus, and who people are.
// LOCAL and simulated only (mock-discord.mjs). Run on its own, never beside another verify script. See lib-live.mjs for the setup.
//   node scripts/qa-sessions/verify-sync.mjs
import { createRequire } from 'node:module';
import { BASE, HALL, openHall, UID, GUILD, DC, score, check, eq, sleep, sql, kvPut, kvDel, linkMember, ctl, mockState, voice, voiceChannels, gwCtl, get, post, act, active, room, until, startNow, reset, prepare } from './lib-live.mjs';

const { B, P, W, M } = await prepare();
const [HOST, PDM, WR, DM] = ['bogo-fixture', 'producer-test', 'writer-test', 'demos-test'].map(UID);
const KAI = '700000000000000051', NIA = '700000000000000052', DMO = '700000000000000004';
for (const [id, name] of [[KAI, 'Kai Rivers'], [NIA, 'Nia'], [DMO, 'demo_dc']]) await ctl('member', { user: id, in: true, name });
const home = async (c) => (await get(c, '/api/sessions/home')).j;
const seen = async (c, title) => (await home(c))?.rooms.find((r) => r.title === title) ?? null;
const all = async (title) => [...sql([`SELECT id, 'opus' AS k FROM open_sessions WHERE title = '${title}' UNION ALL SELECT id, 'discord' FROM discord_sessions WHERE title = '${title}'`], true)];
const wait = (fn, ms = 30_000) => until(fn, ms, 700);
const chan = async (id, name, extra = {}) => { await ctl('seed', { channels: [{ id, type: 2, name, parent_id: HALL, user_limit: 0, ...extra }] }); return id; };
const sit = (user, channel) => ctl('voice', { user, channel });
const link = async (c, id, email = '') => {
  const go = await get(c, '/api/discord/link?next=/sessions?start=1');
  const state = new URL(go.h.location ?? 'x:', 'http://x').searchParams.get('state');
  return get(c, `/api/discord/linked?code=as-${id}${email ? '-' + email : ''}&state=${state}`);
};
await home(B); // someone is looking: the listener wakes

console.log('\n--- 1. nothing is chosen: nothing from Discord is shown ---');
const R1 = await chan('830000000000000001', 'Kai Beat Room');
await sit(KAI, R1); await sit(NIA, R1); await sleep(11_000);
eq('a call in a category nobody chose is not on Opus', await seen(B, 'Kai Beat Room'), null);

console.log('\n--- 2. started in Discord by someone with no Opus account ---');
await openHall(['830000000000000009']);
await chan('830000000000000009', 'Join to Create'); await chan('830000000000000008', 'Staff', { parent_id: '820000000000000200' });
await chan('830000000000000007', 'Hidden Room', { permission_overwrites: [{ id: GUILD, type: 0, allow: '0', deny: String(1n << 10n) }] });
await chan('830000000000000006', 'Closed Staff Room', { permission_overwrites: [{ id: GUILD, type: 0, allow: '0', deny: String(1n << 20n) }] });
for (const [u, c] of [['700000000000000061', '830000000000000009'], ['700000000000000062', '830000000000000008'], ['700000000000000063', '830000000000000007'], ['700000000000000064', '830000000000000006']]) { await ctl('member', { user: u, in: true, name: 'Someone ' + u.slice(-2) }); await sit(u, c); }
await sit(NIA, null); await sit(NIA, R1); // any change; the sync takes the whole picture
let r = await wait(() => seen(M, 'Kai Beat Room'));
check('it appears by itself, for a member with no connections', !!r, JSON.stringify(r)); const KID = r?.id;
eq('with everyone in it counted', r?.count, 2);
eq('by their Discord names', JSON.stringify(r?.people.map((p) => p.name)), JSON.stringify(['Kai Rivers', 'Nia']));
check('said to be from Discord, with no page to open and no Discord id', r?.people.every((p) => !p.handle) && !JSON.stringify(r).includes(KAI), JSON.stringify(r?.people));
eq('once', (await all('Kai Beat Room')).length, 1);
const names = JSON.stringify(await home(M));
for (const n of ['Join to Create', 'Staff', 'Hidden Room', 'Closed Staff Room']) check(`not shown: ${n}`, !names.includes(n));
eq('no account was made for them', sql([`SELECT COUNT(*) AS n FROM users WHERE id NOT LIKE 'qa-%' AND created_at > ${Date.now() - 120_000}`], true)[0].n, 0);
const find = await get(M, '/api/search?q=' + encodeURIComponent('Kai Rivers')); check('and they are not in Search', !find.t.includes('Kai Rivers') || !JSON.parse(find.t).results?.length, find.t.slice(0, 160));
const card = await room(M, KID); check('its page works, and Opus offers no host controls', card.role !== 'host' && card.title === 'Kai Beat Room', JSON.stringify(card).slice(0, 200));
for (const a of ['lock', 'cancel', 'rename']) check(`nobody on Opus can ${a} it`, (await post(M, `/api/sessions/${KID}`, { action: a, title: 'Mine now' })).s >= 400);
check('signed out: nothing', [401, 302, 303, 404].includes((await get(await createRequire(import.meta.url)('playwright').request.newContext({ baseURL: BASE, maxRedirects: 0 }), '/api/sessions/home')).s));

console.log('\n--- 3. Discord changes, Opus follows ---');
await ctl('channel', { id: R1, name: 'Kai Mix Night', user_limit: 5 });
r = await wait(() => seen(B, 'Kai Mix Night')); check('name and size', r?.capacity === 5 && r.id === KID, JSON.stringify(r)?.slice(0, 160));
await ctl('channel', { id: R1, lock: true }); check('locked', !!(await wait(async () => ((await seen(B, 'Kai Mix Night'))?.access === 'locked' ? 1 : null))));
await ctl('channel', { id: R1, lock: false }); check('unlocked', !!(await wait(async () => ((await seen(B, 'Kai Mix Night'))?.access === 'open' ? 1 : null))));
await sit(NIA, null); check('someone left', !!(await wait(async () => ((await seen(B, 'Kai Mix Night'))?.count === 1 ? 1 : null), 8000)));
await sit(NIA, R1); check('and came back', !!(await wait(async () => ((await seen(B, 'Kai Mix Night'))?.count === 2 ? 1 : null), 8000)));
await gwCtl({ close: 4000 }); await sit(NIA, null); // the connection drops, and the change happens while nobody listens
check('a change missed while the connection was down is caught up', !!(await wait(async () => ((await seen(B, 'Kai Mix Night'))?.count === 1 ? 1 : null))));
await sit(NIA, R1);
await Promise.all(Array.from({ length: 6 }, () => home(B))); eq('still one Session after all of it', (await all('Kai Mix Night')).length, 1);

console.log('\n--- 4. a member walks in, and is who they are on Opus ---');
await voice('producer-test', R1);
r = await wait(async () => { const x = await seen(P, 'Kai Mix Night'); return x?.count === 3 ? x : null; });
check('drawn once, as their Opus self', r?.people.filter((p) => p.handle).length === 1 && !JSON.stringify(r).includes('producer_dc'), JSON.stringify(r?.people));
eq('their side bar shows it', (await active(P))?.id, KID);
await voice('producer-test', null);

console.log('\n--- 5. connecting an account during the call ---');
let q = await link(M, KAI, '!someone@example.com');
check('connected by Discord’s own answer, and sent back to start', q.s === 303 && /\/sessions\?start=1/.test(q.h.location), q.h.location);
r = await wait(async () => { const x = await seen(M, 'Kai Mix Night'); return x?.seat === 'host' ? x : null; });
check('the Session is theirs, same address', r?.id === KID, JSON.stringify(r)?.slice(0, 200));
eq('one record, moved over', JSON.stringify(await all('Kai Mix Night')), JSON.stringify([{ id: KID, k: 'opus' }]));
check('they are one person in it, with no Discord copy', !r?.people.some((p) => p.name === 'Kai Rivers') && r?.count === 2, JSON.stringify(r?.people));
eq('nobody was connected to anybody', sql([`SELECT COUNT(*) AS n FROM connections WHERE (requester_id LIKE '%demos-test%' OR addressee_id LIKE '%demos-test%') AND created_at > ${Date.now() - 180_000}`], true)[0].n, 0);
eq('now they run it from Opus', (await act(M, KID, 'lock')).s, 200);
await act(M, KID, 'unlock');

console.log('\n--- 6. one Discord, one Opus account ---');
q = await link(W, KAI); check('someone else can’t take it', /already%20connected|already connected|already\+connected/.test(q.h.location ?? ''), q.h.location);
eq('the link stands', sql([`SELECT user_id FROM discord_links WHERE discord_id = '${KAI}'`], true)[0]?.user_id, DM);
eq('and theirs too', sql([`SELECT discord_id FROM discord_links WHERE user_id = '${WR}'`], true)[0]?.discord_id, DC['writer-test']);
const go = await get(B, '/api/discord/link'); const st = new URL(go.h.location).searchParams.get('state');
q = await get(W, `/api/discord/linked?code=as-${NIA}&state=${st}`); check('an answer meant for one member is no use to another', /expired/.test(q.h.location ?? ''), q.h.location);
eq('… and nothing was linked', sql([`SELECT COUNT(*) AS n FROM discord_links WHERE discord_id = '${NIA}'`], true)[0].n, 0);
sql([`INSERT OR IGNORE INTO discord_sessions (id, title, host_discord_id, capacity, started_at, ended_at, created_at, updated_at) VALUES ('qa-old', 'Before Opus', '${NIA}', 0, 1000, 2000, 1000, 2000)`, `INSERT OR IGNORE INTO session_people (session_id, discord_id, user_id, first_at, last_at, left_at) VALUES ('qa-old', '${NIA}', NULL, 1000, 2000, 2000), ('qa-old', '${KAI}', '${DM}', 1000, 2000, 2000)`]);
const before = await home(W); check('a Session from before is nobody’s to see', !JSON.stringify(before).includes('Before Opus'));
const off = await W.delete('/api/discord/link'); eq('disconnect: 200', off.status(), 200);
q = await link(W, NIA); check('connect another', q.s === 303 && !/note=/.test(q.h.location), q.h.location);
const past = await home(W); check('what that Discord was in is now in their own past', past.past.some((x) => x.title === 'Before Opus'), JSON.stringify(past.past.map((x) => x.title)));
check('and in nobody else’s', !JSON.stringify(await home(B)).includes('Before Opus'));
await W.delete('/api/discord/link'); q = await link(P, NIA);
check('a history already claimed does not move to the next account', !JSON.stringify(await home(P)).includes('Before Opus'));
eq('changing Discord frees the old one', sql([`SELECT COUNT(*) AS n FROM discord_links WHERE discord_id = '${DC['producer-test']}'`], true)[0].n, 0);
await P.delete('/api/discord/link'); q = await link(P, DC['producer-test']); check('and going back works', !/note=/.test(q.h.location ?? 'note='), q.h.location);
q = await link(W, DC['writer-test']); check('for both', !/note=/.test(q.h.location ?? 'note='), q.h.location);
const race = await Promise.all([(async () => { await M.delete('/api/discord/link'); return link(M, DMO); })(), (async () => { await W.delete('/api/discord/link'); return link(W, DMO); })()]);
eq('two people claiming one Discord at once: one gets it', sql([`SELECT COUNT(*) AS n FROM discord_links WHERE discord_id = '${DMO}'`], true)[0].n, 1);
eq('and only one was told yes', race.filter((x) => !/note=/.test(x.h.location ?? '')).length, 1);
await W.delete('/api/discord/link'); await M.delete('/api/discord/link'); await link(W, DC['writer-test']);

console.log('\n--- 7. the call ends in Discord ---');
await sit(KAI, null); await sit(NIA, null);
check('the Session ends on Opus by itself', !!(await wait(async () => ((await seen(B, 'Kai Mix Night')) ? null : 1), 60_000)));
eq('Opus deleted nothing of the community’s', (await mockState()).channels.some((c) => c.id === R1), true);

console.log('\n--- 8. started on Opus ---');
let s = await startNow(B, 'QA Open Room', { access: 'open', visibility: undefined }); const SID = s.j?.id, CH = voiceChannels(await mockState()).find((c) => c.name === 'QA Open Room')?.id;
check('one channel in Discord', !!CH && voiceChannels(await mockState()).filter((c) => c.name === 'QA Open Room').length === 1, s.t.slice(0, 200));
const twice = await Promise.all([1, 2, 3].map(() => post(P, '/api/sessions', { title: 'QA Pressed Thrice', where: 'remote', now: true, spots: 4, access: 'ask', key: 'qa-key-' + SID })));
eq('three presses, one Session', (await all('QA Pressed Thrice')).length, 1); eq('and one channel', voiceChannels(await mockState()).filter((c) => c.name === 'QA Pressed Thrice').length, 1, JSON.stringify(twice.map((x) => x.s)));
await voice('bogo-fixture', CH); await sit(NIA, CH); await voice('writer-test', CH);
r = await wait(async () => { const x = await seen(P, 'QA Open Room'); return x?.count === 3 ? x : null; });
eq('one Session, not a second one read from Discord', (await all('QA Open Room')).length, 1);
check('a member who walked in from Discord is in it', (await seen(W, 'QA Open Room'))?.seat === 'in');
eq('a guest from Discord is in it by name', r?.people.some((p) => p.name === 'Nia'), true);
await ctl('delete-channel', { id: CH }); check('channel deleted in Discord: over on Opus', !!(await wait(async () => ((await room(B, SID)).state === 'ended' ? 1 : null))));

console.log('\n--- 9. private stays private ---');
s = await startNow(B, 'QA Secret Room', { access: 'private', visibility: undefined, invite: [] }); const PCH = voiceChannels(await mockState()).find((c) => c.name === 'QA Secret Room');
check('hidden in Discord', PCH?.permission_overwrites.some((o) => o.id === GUILD && BigInt(o.deny) & (1n << 10n)), JSON.stringify(PCH?.permission_overwrites));
await voice('bogo-fixture', PCH.id); await sleep(4000);
for (const [who, c] of [['a connection', P], ['a stranger', M]]) { check(`${who} is sent nothing of it`, !JSON.stringify(await home(c)).includes('QA Secret Room')); eq(`${who} opening its address gets nothing`, (await room(c, s.j.id))?.state, 'gone'); eq(`${who} can’t join`, (await act(c, s.j.id, 'join')).s, 404); }
await act(B, s.j.id, 'cancel');

console.log('\n--- 10. a member who keeps Discord to themselves ---');
const auto = await post(P, '/api/discord/link', { auto: false }); eq('switch off: 200', auto.s, 200);
const R2 = await chan('830000000000000002', 'Quiet Producer'); await voice('producer-test', R2); await sleep(12_000);
eq('their room is not listed', await seen(B, 'Quiet Producer'), null);
await post(P, '/api/discord/link', { auto: true });

console.log('\n--- 11. Discord does not answer ---');
await voice('producer-test', null); await sit(KAI, null);
const t0 = Date.now(); await ctl('fail', { mode: '500' }); const h = await home(B); check('the page still answers', !!h?.rooms, String(Date.now() - t0));
s = await startNow(B, 'QA No Answer', { access: 'open' }); check('starting says it did not work, and leaves nothing behind', s.s >= 400 && (await seen(B, 'QA No Answer')) === null, s.s + ' ' + s.t.slice(0, 120));
await ctl('fail', { mode: null });

reset(); for (const h of Object.keys(DC)) linkMember(h); kvDel('dc:u:' + DM); kvDel('dc:d:' + KAI); kvDel('dc:d:' + NIA); kvDel('dc:d:' + DMO); kvPut('dc:all', Object.keys(DC).map((h) => [UID(h), DC[h]]));
console.log(`\n${score.passes} PASS, ${score.fails} FAIL`);
process.exit(score.fails ? 1 : 0);
