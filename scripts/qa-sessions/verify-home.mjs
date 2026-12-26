/**
 * The Sessions page (/sessions): who is sent what. Local only, against the built site and the simulated Discord:
 *   node scripts/qa-sessions/mock-discord.mjs 8793 & npx wrangler dev --port 8792 & node scripts/qa-sessions/verify-home.mjs
 * bogo-fixture (B) and producer-test (P) are connected. writer-test (W) and demos-test (M) know nobody here.
 */
import { BASE, UID, check, eq, get, kvPut, post, prepare, score, sql } from './lib-live.mjs';

const { B, P, W, M } = await prepare();
const now = Date.now(), MIN = 60_000, H = 60 * MIN, [b, p, w, m] = ['bogo-fixture', 'producer-test', 'writer-test', 'demos-test'].map(UID);
const settings = (o = {}) => kvPut('status:v1', { off: [], quiet: [], conn: [], notes: {}, ...o });
const ses = (id, host, start, end, o = {}) => `INSERT INTO open_sessions (id, host_user_id, title, note, looking_for, start_at, end_at, timezone, place_id, studio, address, spots, status, created_at, updated_at, remote, visibility) VALUES ('qa-h-${id}', '${host}', 'Room ${id}', '', '', ${start}, ${end ?? 'NULL'}, 'America/Chicago', 'birmingham', '${o.studio ?? ''}', 'SECRET-ADDRESS', 4, 'open', ${now - 9 * H}, ${now}, ${o.studio ? 0 : 1}, '${o.invite ? 'invite' : 'public'}')`;
const join = (id, u, s = 'accepted') => `INSERT INTO open_session_joins VALUES ('qa-h-${id}', '${u}', '${s}', ${now}, ${now})`, inv = (id, u) => `INSERT INTO open_session_invites VALUES ('qa-h-${id}', '${u}', ${now})`;
settings();
sql(["DELETE FROM blocks WHERE blocker_id LIKE 'qa-u-%'",
  ses('open', w, now - 20 * MIN), join('open', p), join('open', m, 'requested'),
  ses('private', w, now - 10 * MIN, null, { invite: true }), inv('private', p),
  ses('soon', p, now + 25 * MIN, now + 145 * MIN, { studio: 'Northside' }), join('soon', w),
  ses('later', m, now + 50 * H), inv('later', b),
  ses('past', p, now - 30 * H, now - 28 * H), join('past', w), join('past', m), join('past', b, 'declined'),
  ses('pastpriv', w, now - 50 * H, now - 49 * H, { invite: true }), join('pastpriv', p)]);

const home = async (c) => (await get(c, '/api/sessions/home')).j, find = (d, id) => [...d.rooms, ...d.past].find((r) => r.id === 'qa-h-' + id), names = (r) => r.people.map((x) => x.handle).sort().join();
let d = Object.fromEntries(await Promise.all(Object.entries({ B, P, W, M }).map(async ([k, c]) => [k, await home(c)])));

console.log('\n-- private Sessions');
for (const k of ['B', 'M']) check(k + ' is sent nothing of a private Session', !JSON.stringify(d[k]).includes('private') || !find(d[k], 'private') && !JSON.stringify(d[k]).includes('Room private'));
eq('the invited person sees it as an invitation', find(d.P, 'private')?.seat, 'invited');
eq('its host sees it', find(d.W, 'private')?.seat, 'host');
check('the address is in nobody’s answer', !JSON.stringify(d).includes('SECRET-ADDRESS'));

console.log('\n-- who is in a public one');
let r = find(d.B, 'open');
eq('a connection sees host and person', names(r), 'producer-test,writer-test'); eq('the count is true', r.count, 2);
check('the connection is marked', r.people.some((x) => x.handle === 'producer-test' && x.friend));
eq('asking is its own state', find(d.M, 'open').seat, 'asked');
check('someone asking is told nobody else is', !find(d.B, 'open').waiting && find(d.W, 'open').waiting === 1);
settings({ conn: [p] });
const [cb, cm, cw] = await Promise.all([B, M, W].map(home));
eq('Connections only: a connection still sees them', names(find(cb, 'open')), 'producer-test,writer-test');
eq('Connections only: a stranger does not', names(find(cm, 'open')), 'writer-test'); eq('… and the number stays', find(cm, 'open').count, 2);
eq('inside the Session everyone sees each other', names(find(cw, 'open')), 'producer-test,writer-test');
settings({ quiet: [p] });
eq('Nobody: not even a connection', names(find(await home(B), 'open')), 'writer-test');
settings();
sql([`INSERT INTO member_presence (user_id, invisible, updated_at) VALUES ('${p}', 1, ${now}) ON CONFLICT(user_id) DO UPDATE SET invisible = 1`]);
eq('invisible beats everything', names(find(await home(B), 'open')), 'writer-test');
sql([`UPDATE member_presence SET invisible = 0 WHERE user_id = '${p}'`]);

console.log('\n-- mutual connections');
// Demi (M) hosts; Pia (P) is connected to both B and M, so B has one in common with M.
const both = `INSERT OR REPLACE INTO connections (id, requester_id, addressee_id, status, created_at, responded_at) VALUES ('qa-h-c', '${p}', '${m}', 'accepted', ${now}, ${now})`, pidM = sql([`SELECT id FROM profiles WHERE owner_user_id = '${m}' AND kind = 'musician'`], true)[0].id;
sql([both, ses('mutual', m, now - 5 * MIN)]);
eq('a host in common counts them', find(await home(B), 'mutual').mutual, 1);
sql([`INSERT OR REPLACE INTO profile_identity (profile_id, vis, updated_at) VALUES ('${pidM}', '{"connections":"connections"}', ${now})`]);
eq('Connections shown to connections only: no count for anyone else', find(await home(B), 'mutual').mutual, 0);
sql([`DELETE FROM profile_identity WHERE profile_id = '${pidM}'`, "DELETE FROM connections WHERE id = 'qa-h-c'"]);

console.log('\n-- blocks');
sql([`INSERT INTO blocks VALUES ('${p}', '${w}', ${now})`]);
const inside = find(await home(P), 'open');
check('a host who is blocked is not named to someone still in it', inside?.seat === 'in' && !names(inside).includes('writer-test') && inside.mutual === 0);
sql([`DELETE FROM blocks WHERE blocker_id = '${p}'`]);
sql([`INSERT INTO blocks VALUES ('${m}', '${w}', ${now})`]);
const [bm, bw] = await Promise.all([M, W].map(home));
check('a blocked host’s Sessions are gone, asked or not', !find(bm, 'open'));
check('the other way round too: past names leave', !names(find(bw, 'past')).includes('demos-test'));
sql(['DELETE FROM blocks WHERE blocker_id = \'' + m + "'"]);

console.log('\n-- past');
check('the host and the people let in have it', ['P', 'W', 'M'].every((k) => d[k].past.some((x) => x.id === 'qa-h-past')));
check('someone declined does not', !find(d.B, 'past'));
check('ended ones are nowhere else', Object.values(d).every((x) => x.rooms.every((y) => y.state !== 'ended')) && Object.values(d).every((x) => x.past.every((y) => y.state === 'ended')));
const html = (await get(P, '/sessions?tab=past')).t, body = html.slice(html.indexOf('data-body')); 
check('no spots or way in on an ended one', body.includes('Room past') && !/\d of \d|Ask to join/.test(body.slice(0, body.indexOf('</section></div>'))));

console.log('\n-- start again');
const start = async (c, id) => (await get(c, '/sessions/new?again=qa-h-' + id)).t;
const [mine, theirs, none, priv] = await Promise.all([start(P, 'past'), start(W, 'past'), start(B, 'past'), start(B, 'private')]);
check('the host opens it as it was, people first', mine.includes('Room past') && /data-again="2"/.test(mine) && /writer-test/.test(mine) && /demos-test/.test(mine));
check('someone who was in it can too', theirs.includes('Room past') && /producer-test/.test(theirs));
check('anyone else gets an ordinary start screen', !none.includes('Room past') && !/data-again/.test(none) && !priv.includes('Room private'));
eq('nobody was contacted', sql([`SELECT COUNT(*) AS n FROM notifications WHERE user_id IN ('${w}', '${m}') AND created_at >= ${now}`], true)[0].n, 0);
check('a stranger’s handle in ?with= chooses nobody', !/data-with/.test((await get(B, '/sessions/new?with=writer-test')).t) && /data-with="producer-test"/.test((await get(B, '/sessions/new?with=producer-test')).t));

console.log('\n-- addresses');
const old = await get(B, '/world?show=sessions'); eq('the old address leads here', old.s + ' ' + new URL(old.h.location, BASE).pathname, '302 /sessions');
const out = await fetch(BASE + '/sessions', { redirect: 'manual' }); check('signed out: sign in first', out.status === 302 && out.headers.get('location').includes('/sign-in'));
eq('signed out: no data', (await fetch(BASE + '/api/sessions/home')).status, 401);
const page = (await get(B, '/sessions')).t; check('no map is loaded', !/maplibre|world-page|data-world\b/.test(page)); eq('never cached', (await get(B, '/sessions')).h['cache-control'], ['private, no-store', 'no-store, private']);

console.log('\n-- calendar and reminder');
const cal = (await post(W, '/api/calendar', {})).j.link, ics = await (await fetch(cal.url)).text();
check('a Session ahead is in the calendar, with its end', ics.includes('Room soon') && ics.includes('DTEND:' + new Date(now + 145 * MIN).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')));
check('its private address is not', !ics.includes('SECRET')); check('other people’s Sessions are not', !ics.includes('Room later'));
const tick = () => fetch(BASE + '/cdn-cgi/handler/scheduled?cron=*/5+*+*+*+*');
const t1 = await tick(); await new Promise((x) => setTimeout(x, 2500)); await tick(); await new Promise((x) => setTimeout(x, 1500));
const said = sql([`SELECT user_id AS u, actor_id AS a FROM notifications WHERE kind = 'session_soon' ORDER BY u`], true);
eq('the host and the person in it are told once (' + t1.status + ')', JSON.stringify(said), JSON.stringify([{ u: p, a: null }, { u: w, a: p }]));
sql([`UPDATE open_sessions SET host_user_id = '${w}' WHERE id = 'qa-h-soon'`]); await tick(); await new Promise((x) => setTimeout(x, 1500));
eq('a new host does not mean a second reminder', sql(["SELECT COUNT(*) AS n FROM notifications WHERE kind = 'session_soon'"], true)[0].n, 2);
sql([`UPDATE open_sessions SET host_user_id = '${p}' WHERE id = 'qa-h-soon'`]);
const [np, nw] = await Promise.all([P, W].map(async (c) => (await get(c, '/api/notifications')).j));
const line = (x) => { const i = (x.items ?? x.notifications ?? []).find((y) => y.kind === 'session_soon'); return i ? i.who.name + ' ' + i.line : JSON.stringify(x).slice(0, 80); };
eq('it reads right to the host', line(np), 'Room soon starts soon'); check('… and to a guest', /starts Room soon soon$/.test(line(nw)), line(nw));

sql(["DELETE FROM open_session_joins WHERE session_id LIKE 'qa-h-%'", "DELETE FROM open_session_invites WHERE session_id LIKE 'qa-h-%'", "DELETE FROM open_sessions WHERE id LIKE 'qa-h-%'", "DELETE FROM notifications WHERE kind = 'session_soon'"]);
console.log(`\n${score.passes} passed, ${score.fails} failed`);
process.exit(score.fails ? 1 : 0);
