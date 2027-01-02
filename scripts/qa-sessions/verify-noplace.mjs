// SIMULATION, not real Discord: a host who never gave a city opens remote Sessions. Same prereqs as verify-live.mjs; 20 seconds.
import { UID, check, eq, sql, get, post, startNow, reset, made, prepare } from './lib-live.mjs';
const { B, W } = await prepare();
const host = UID('bogo-fixture'), was = sql([`SELECT place_id FROM profiles WHERE owner_user_id = '${host}' AND kind = 'musician'`], true)[0].place_id;
const put = (v) => sql([`UPDATE profiles SET place_id = ${v ? `'${v}'` : 'NULL'} WHERE owner_user_id = '${host}' AND kind = 'musician'`]);
put(null);
try {
  const a = await startNow(B, 'QA No City'); eq('a remote Session starts without a city', a.s, 200); made.push(a.j?.id);
  const world = await get(W, '/api/live?in=global'); check('it is live worldwide, under no city', JSON.stringify(world.j).includes(a.j?.id), world.t?.slice(0, 200));
  check('and in the list of Sessions, naming no city', ((await get(W, '/api/live?sessions=1')).j?.rows ?? []).some((r) => r.href?.endsWith(a.j?.id) && !r.city));
  const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  const b = await post(B, '/api/sessions', { title: 'QA No City Later', where: 'remote', date: day, time: '19:00', spots: 3, tz: 'America/New_York', visibility: 'public' });
  eq('and can be planned', b.s, 200); made.push(b.j?.id);
  const at = sql([`SELECT start_at, place_id FROM open_sessions WHERE id = '${b.j?.id}'`], true)[0];
  eq('its time is read on their own clock', new Intl.DateTimeFormat('en-GB', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit' }).format(at.start_at), '19:00'); eq('with no place written', at.place_id, '');
  eq('in person still needs a place', (await post(B, '/api/sessions', { title: 'QA Nowhere', where: 'place', date: day, time: '19:00', spots: 3 })).s, 400);
} finally { put(was); await reset(); }
