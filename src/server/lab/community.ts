/**
 * An example community for previews (Bogo 2027-01-01: "A populated multi-account testing environment ... prevent preview
 * fixtures from entering production"). Twelve example members who can be opened as real accounts on other devices, made
 * through the same server functions a member's own actions use. Refused anywhere but a preview or a local build
 * (`labHere`), whose database, storage and KV are separate from production's. Every example handle starts with "example-"
 * and every address ends in .invalid, which is how they are found again and removed. One small step per request.
 */
import { addAudio, createPost, publishPost } from '../posts';
import { requestConnection } from '../connections';
import { createDemo, demoKeysOf, uploadFile } from '../demos';
import { addComment, setFollow, setLike } from '../feed';
import { openConversation, sendDm } from '../messages';
import { saveProfile, uploadImage } from '../profiles';
import { createRelease, setReleaseStatus } from '../releases';
import type { SessionUser } from '../session';
import { HttpError, now, randomId, sha256 } from '../util';
import { createInvite } from '../access';

export const labHere = (env: Env) => env.SITE_ENV === 'preview' || env.SITE_ENV === 'development';
const stop = (env: Env) => { if (!labHere(env)) throw new HttpError(404, 'Not found.'); };

interface Person { h: string; name: string; role: string; more?: string[]; genres: string[]; city: string; bio: string; face?: number; hide?: boolean }
export const PEOPLE: Person[] = [
  { h: 'maya', name: 'Maya Okafor', role: 'producer', more: ['mixing-engineer'], genres: ['R&B', 'Neo-Soul'], city: 'us-al-birmingham', bio: 'Warm drums, late nights. Building a room for singers in Birmingham.', face: 1 },
  { h: 'dre', name: 'Dre Halston', role: 'recording-artist', genres: ['Hip-Hop'], city: 'us-al-birmingham', bio: 'Writing the record I needed at nineteen.', face: 2 },
  { h: 'amara', name: 'Amara Reyes', role: 'vocalist', more: ['songwriter'], genres: ['Afrobeats', 'Soul'], city: 'us-ga-atlanta', bio: 'Harmonies first. Open to hooks and full toplines.', face: 3 },
  { h: 'theo', name: 'Theo Marsh', role: 'mixing-engineer', genres: ['Electronic', 'Pop'], city: 'gb-london', bio: 'Mixes that keep the demo’s feeling.' },
  { h: 'kira', name: 'Kira Bell', role: 'songwriter', genres: ['Country', 'Pop'], city: 'us-tn-nashville', bio: 'Three verses in the drawer for every one that gets out.', face: 4 },
  { h: 'jules', name: 'Jules Tran', role: 'graphic-designer', genres: [], city: 'us-ca-los-angeles', bio: 'Cover art and type for independent records.', face: 5 },
  { h: 'noor', name: 'Noor Haddad', role: 'videographer', genres: [], city: 'ca-on-toronto', bio: 'Short films for songs.' },
  { h: 'kofi', name: 'Kofi Mensah', role: 'producer', genres: ['Amapiano', 'Afro-house'], city: 'ng-lagos', bio: 'Log drums and patience.', face: 6 },
  { h: 'ines', name: 'Ines Duarte', role: 'dj', genres: ['House', 'Techno'], city: 'us-ny-new-york', bio: 'Long sets, short emails.', face: 7 },
  { h: 'sam', name: 'Sam Whitfield', role: 'instrumentalist', genres: ['Jazz', 'Soul'], city: 'us-al-birmingham', bio: 'Keys and upright bass. Happy to play on anything honest.' },
  { h: 'yuki', name: 'Yuki Tanaka', role: 'photographer', genres: [], city: '', bio: 'Portraits of people who make things.', face: 8, hide: true },
  { h: 'rafael', name: 'Rafael Castillo', role: 'recording-artist', genres: ['Latin', 'Reggaeton'], city: 'us-tx-houston', bio: 'Two languages, one notebook.', face: 9 },
];
const WORDS: [string, string][] = [
  ['dre', 'Second verse finally sits right. Rewrote the bridge three times this week and the simplest version won.'],
  ['kira', 'Not everything has to be a release. Sometimes it is just a good day in the room.'],
  ['sam', 'Looking for a vocalist who likes space in a song. Birmingham or remote, either works.'],
  ['noor', 'Shooting two videos in February. If you have a finished song and no picture for it, tell me about it.'],
  ['kofi', 'Sent out four ideas tonight. Nothing precious about them. Take one and run.'],
];
const AUDIO: [string, string, string, number][] = [
  ['maya', 'Rough bounce from tonight. Is the low end too much?', 'Late Light (rough)', 98], ['amara', 'Hook idea, one take.', 'Hold the Morning', 84], ['ines', 'The transition I have been chasing all week.', 'Platform 9', 124],
];
const SOUNDS: [string, string, string, string, number][] = [
  ['maya', 'Blue Hour', 'demo', 'R&B', 92], ['kofi', 'Harmattan', 'beat', 'Amapiano', 112], ['sam', 'Upright loop in D', 'melody', 'Jazz', 88], ['dre', 'Open verse for Southside', 'verse', 'Hip-Hop', 86],
];
const WORKS: [string, string, string, string][] = [['dre', 'Southside Hymn', 'single', '2026-09-18'], ['amara', 'Hold the Morning', 'ep', '2026-06-05'], ['rafael', 'Dos Casas', 'album', '2025-11-14'], ['kira', 'County Line', 'single', '2026-10-02']];
const PAIRS: [string, string][] = [['maya', 'dre'], ['maya', 'sam'], ['dre', 'amara'], ['amara', 'kofi'], ['theo', 'ines'], ['kira', 'amara'], ['jules', 'dre'], ['sam', 'dre']];
const email = (h: string) => `example-${h}@example.invalid`;

async function who(env: Env, h: string): Promise<SessionUser> {
  const u = await env.DB.prepare('SELECT id, email, role FROM users WHERE email = ?').bind(email(h)).first<{ id: string; email: string; role: 'member' | 'admin' }>();
  if (!u) throw new HttpError(409, 'Start from the beginning: ' + h + ' isn’t here yet.');
  return { ...u, emailVerified: true, emailConfirmed: true, sessionId: '' };
}
async function account(env: Env, h: string, role = 'member') {
  const t = now();
  await env.DB.prepare("INSERT OR IGNORE INTO users (id, email, password_hash, email_verified_at, role, created_at, updated_at) VALUES (?, ?, 'x', ?, ?, ?, ?)").bind(randomId(), email(h), t, role, t, t).run();
  return who(env, h);
}
/** Six quiet seconds of chords, so every example can be played; the measurement is taken from the samples themselves. */
function tone(bpm: number): { wav: Uint8Array<ArrayBuffer>; ms: number; peaks: string } {
  const rate = 11025, n = rate * 6, b = new Uint8Array(44 + n * 2), v = new DataView(b.buffer), beat = (60 / bpm) * rate, root = 110 * (1 + (bpm % 7) / 12), top = new Array<number>(160).fill(0);
  const s = (o: number, x: string) => { for (let i = 0; i < x.length; i++) b[o + i] = x.charCodeAt(i); };
  s(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * 2, true);
  const step = [1, 1.2, 1.5, 1.333];
  for (let i = 0; i < n; i++) {
    const k = Math.floor(i / beat), into = (i % beat) / beat, f = (root * step[k % 4]! * 6.28318) / rate, env = Math.exp(-into * (k % 4 === 3 ? 5 : 2.4)) * Math.min(1, into * 60) * (.55 + .45 * Math.sin((i / n) * 3.1416));
    const x = (Math.sin(f * i) * .6 + Math.sin(f * 2.01 * i) * .4) * env * .8;
    v.setInt16(44 + i * 2, x * 32767, true); const p = Math.floor((i / n) * 160); if (Math.abs(x) > top[p]!) top[p] = Math.abs(x);
  }
  const max = Math.max(...top); return { wav: b, ms: 6000, peaks: top.map((x) => Math.round((x / max) * 100)).join(',') };
}
const send = (type: string, body: Uint8Array<ArrayBuffer>, more: Record<string, string> = {}) => new Request('https://example.invalid/', { method: 'POST', headers: { 'content-type': type, 'content-length': String(body.byteLength), ...more }, body });
const had = (env: Env, sql: string, ...a: unknown[]) => env.DB.prepare(sql).bind(...a).first<{ id: string }>();
const older = (env: Env, id: string, hours: number) => env.DB.prepare('UPDATE posts SET created_at = ? WHERE id = ?').bind(now() - hours * 3_600_000, id).run();

type Step = (env: Env, me: SessionUser) => Promise<unknown>;
const STEPS: Step[] = [
  ...PEOPLE.map((p): Step => async (env) => {
    const u = await account(env, p.h);
    if (await had(env, "SELECT id FROM profiles WHERE owner_user_id = ? AND status = 'published'", u.id)) return;
    await saveProfile(env, u, { handle: 'example-' + p.h, displayName: p.name, primarySpecialty: p.role, specialties: p.more ?? [], genres: p.genres, placeId: p.city, bio: p.bio + ' Example account on this preview.', ...(p.hide ? { locationVisibility: 'hidden' } : {}), publish: true } as Parameters<typeof saveProfile>[2], { counted: true });
  }),
  ...PEOPLE.filter((p) => p.face).map((p): Step => async (env) => {
    const u = await who(env, p.h); if (await had(env, 'SELECT id FROM profiles WHERE owner_user_id = ? AND photo_key IS NOT NULL', u.id)) return;
    const r = await env.ASSETS.fetch(`https://assets.local/images/placeholders/people/${String(p.face).padStart(2, '0')}.jpg`); if (!r.ok) return;
    await uploadImage(env, u, send('image/jpeg', new Uint8Array(await r.arrayBuffer())), 'photo');
  }),
  async (env) => { await account(env, 'admin', 'admin'); },
  async (env) => {
    const ids = new Map(await Promise.all([...new Set(PAIRS.flat())].map(async (h) => [h, (await who(env, h)).id] as const))), t = now();
    await env.DB.batch(PAIRS.map(([a, b], i) => env.DB.prepare("INSERT OR IGNORE INTO connections (id, requester_id, addressee_id, message, status, created_at, responded_at) VALUES (?, ?, ?, '', 'accepted', ?, ?)").bind(randomId(), ids.get(a), ids.get(b), t - (i + 2) * 86_400_000, t - (i + 1) * 86_400_000)));
  },
  ...WORDS.map(([h, body], i): Step => async (env) => {
    const u = await who(env, h); if (await had(env, 'SELECT id FROM posts WHERE user_id = ? AND body = ?', u.id, body)) return;
    await older(env, (await createPost(env, u, { body })).id, 3 + i * 7);
  }),
  ...AUDIO.map(([h, body, title, bpm], i): Step => async (env) => {
    const u = await who(env, h); if (await had(env, "SELECT id FROM posts WHERE user_id = ? AND body = ? AND status = 'visible'", u.id, body)) return;
    const a = tone(bpm), p = await createPost(env, u, { body, audio: { ms: a.ms, peaks: a.peaks, title } });
    await addAudio(env, u, p.id, send('audio/wav', a.wav)); await publishPost(env, u, p.id); await older(env, p.id, 1 + i * 11);
  }),
  ...SOUNDS.map(([h, title, kind, genre, bpm]): Step => async (env) => {
    const u = await who(env, h); if (await had(env, "SELECT id FROM demos WHERE owner_user_id = ? AND title = ? AND status = 'active'", u.id, title)) return;
    const a = tone(bpm), d = await createDemo(env, u, { title, kind, genre, bpm, audience: 'public', rights: true, needs: kind === 'demo' ? ['vocals'] : [], context: 'Example sound on this preview.' });
    await uploadFile(env, u, d.id, new URL('https://example.invalid/?' + new URLSearchParams({ role: 'version', ms: String(a.ms), peaks: a.peaks })), send('audio/wav', a.wav, { 'x-opus-rights': '1' }));
  }),
  ...WORKS.map(([h, title, kind, date]): Step => async (env) => {
    const u = await who(env, h); if (await had(env, 'SELECT id FROM releases WHERE owner_user_id = ? AND title = ?', u.id, title)) return;
    const r = await createRelease(env, u, { quick: true, past: true, title, kind, role: 'primary-artist', releaseDate: date }); await setReleaseStatus(env, u, r.id, true);
  }),
  // What people said about the first sound: two at a moment in it, one answered.
  async (env) => {
    const [m, d, a, s] = await Promise.all(['maya', 'dre', 'amara', 'sam'].map((h) => who(env, h))), p = await had(env, "SELECT id FROM posts WHERE user_id = ? AND audio_ms IS NOT NULL AND status = 'visible'", m!.id);
    if (!p || (await had(env, 'SELECT id FROM post_comments WHERE post_id = ?', p.id))) return;
    const c = (await addComment(env, d!, p.id, { body: 'Low end is right. Keep it exactly like this.', moment: 1400 })) as { id?: string; comment?: { id: string } };
    await addComment(env, a!, p.id, { body: 'I hear a harmony coming in here.', moment: 3900 }); await addComment(env, m!, p.id, { body: 'Sending you the stems tonight.', parent: c.id ?? c.comment?.id });
    for (const u of [d!, a!, s!]) await setLike(env, u, p.id, true);
  },
  // A public Session running now, with two people in it, and one tomorrow.
  async (env) => {
    const [m, d, s, k] = await Promise.all(['maya', 'dre', 'sam', 'kofi'].map((h) => who(env, h))), t = now();
    await env.DB.prepare("DELETE FROM open_sessions WHERE host_user_id IN (?, ?) AND address = ''").bind(m!.id, k!.id).run();
    const ins = (id: string, host: string, title: string, looking: string, at: number, end: number) => env.DB.prepare("INSERT INTO open_sessions (id, host_user_id, title, note, looking_for, start_at, end_at, timezone, place_id, studio, address, spots, status, created_at, updated_at, remote, visibility) VALUES (?, ?, ?, 'Example Session on this preview.', ?, ?, ?, 'America/Chicago', 'us-al-birmingham', '', '', 5, 'open', ?, ?, 1, 'public')").bind(id, host, title, looking, at, end, t, t);
    const id = randomId(12), j = (u: string) => env.DB.prepare("INSERT INTO open_session_joins (session_id, user_id, status, created_at, updated_at) VALUES (?, ?, 'accepted', ?, ?)").bind(id, u, t, t);
    await env.DB.batch([ins(id, m!.id, 'Finishing Blue Hour', 'A vocalist for the second verse', t - 12 * 60_000, t + 6 * 3_600_000), j(d!.id), j(s!.id), ins(randomId(12), k!.id, 'Log drum swap', 'Producers', t + 22 * 3_600_000, t + 24 * 3_600_000)]);
  },
  // And what reaches the person looking: connections, requests, followers, messages.
  async (env, me) => {
    const t = now(); for (const [i, h] of ['maya', 'dre', 'amara', 'theo', 'sam'].entries()) { const u = await who(env, h); if (u.id === me.id) continue;
      if (!(await had(env, 'SELECT id FROM connections WHERE (requester_id = ?1 AND addressee_id = ?2) OR (requester_id = ?2 AND addressee_id = ?1)', u.id, me.id))) await env.DB.prepare("INSERT INTO connections (id, requester_id, addressee_id, message, status, created_at, responded_at) VALUES (?, ?, ?, '', 'accepted', ?, ?)").bind(randomId(), u.id, me.id, t - (i + 1) * 86_400_000, t - i * 86_400_000).run(); }
  },
  ...['kira', 'rafael'].map((h): Step => async (env, me) => { const u = await who(env, h), p = await had(env, "SELECT handle AS id FROM profiles WHERE owner_user_id = ? AND kind = 'musician'", me.id); if (p && u.id !== me.id) await requestConnection(env, u, { to: p.id, message: 'Loved what you have up. Want to try something?' }).catch(() => null); }),
  ...['kofi', 'ines', 'jules', 'noor'].map((h): Step => async (env, me) => { const u = await who(env, h), p = await had(env, "SELECT handle AS id FROM profiles WHERE owner_user_id = ? AND kind = 'musician'", me.id); if (p && u.id !== me.id) await setFollow(env, u, p.id, true).catch(() => null); }),
  ...([['maya', 'Blue Hour is close. Could use your ears on the second verse.'], ['amara', 'Free Thursday if you want to cut that hook.']] as const).map(([h, words]): Step => async (env, me) => {
    const u = await who(env, h), p = await had(env, "SELECT handle AS id FROM profiles WHERE owner_user_id = ? AND kind = 'musician'", me.id); if (!p || u.id === me.id) return;
    const c = await openConversation(env, u, p.id); if (!(await had(env, 'SELECT id FROM conversations WHERE id = ? AND last_message_at IS NOT NULL', c.id))) await sendDm(env, u, c.id, words, 'example-' + h);
  }),
  online,
];
/** Here for the next hour, without anybody holding their account open. */
async function online(env: Env) {
  const t = now(); for (const h of ['maya', 'amara', 'theo']) { const u = await who(env, h); await env.DB.batch([env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND user_agent = 'example-online'").bind(u.id), env.DB.prepare("INSERT INTO sessions (id, user_id, created_at, expires_at, last_seen_at, user_agent) VALUES (?, ?, ?, ?, ?, 'example-online')").bind(await sha256(randomId(32)), u.id, t, t + 3_600_000, t + 3_300_000)]); }
}
export const stepCount = () => STEPS.length;
export async function runStep(env: Env, me: SessionUser, at: unknown) {
  stop(env); const i = Number(at); if (!Number.isInteger(i) || i < 0 || i >= STEPS.length) throw new HttpError(400, 'Unknown step.');
  await STEPS[i]!(env, me); return { ok: true, next: i + 1 < STEPS.length ? i + 1 : null, of: STEPS.length };
}
/** One example member, their files and their sign-ins; `left` says how many remain. Only ever an address ending in @example.invalid. */
export async function removeOne(env: Env) {
  stop(env); const { results } = await env.DB.prepare("SELECT id FROM users WHERE email LIKE 'example-%@example.invalid' LIMIT 200").all<{ id: string }>(), u = results[0];
  if (!u) return { ok: true, left: 0 };
  const k = await env.DB.prepare('SELECT photo_key AS k FROM profiles WHERE owner_user_id = ?1 AND photo_key IS NOT NULL UNION SELECT audio_key FROM posts WHERE user_id = ?1 AND audio_key IS NOT NULL').bind(u.id).all<{ k: string }>();
  const keys = [...k.results.map((x) => x.k), ...(await demoKeysOf(env.DB, u.id).catch(() => []))]; if (keys.length) await env.MEDIA.delete(keys);
  await env.DB.prepare('DELETE FROM users WHERE id = ?').bind(u.id).run();
  return { ok: true, left: results.length - 1 };
}
const PASS = 'lab:as:';
/** A link that opens one example account once more on another device: a day, as often as needed, never a real member's. */
export async function passFor(env: Env, me: SessionUser, h: unknown): Promise<{ href: string }> {
  stop(env); const kind = String(h);
  if (kind === 'invite') { const i = await createInvite(env, { ...(await who(env, 'admin')), role: 'admin' }, { note: 'Preview walk-through', uses: 1, days: 1 }); return { href: i.path }; }
  if (kind !== 'new' && kind !== 'admin' && !PEOPLE.some((p) => p.h === kind)) throw new HttpError(404, 'Unknown example.');
  const u = kind === 'new' ? await account(env, 'new-' + randomId(4).toLowerCase().replace(/[^a-z0-9]/g, 'x')) : await who(env, kind), token = randomId(24);
  await env.WAITLIST.put(PASS + (await sha256(token)), u.id, { expirationTtl: 86_400 });
  void me; return { href: '/lab/as/' + token };
}
/** Whose account a link opens; null when it has ended. The address is checked again, so a link can only ever be an example's. */
export async function passOwner(env: Env, token: string): Promise<{ id: string; fresh: boolean } | null> {
  if (!labHere(env) || !/^[\w-]{20,60}$/.test(token)) return null;
  const id = await env.WAITLIST.get(PASS + (await sha256(token))); if (!id) return null;
  const u = await env.DB.prepare("SELECT id, email FROM users WHERE id = ? AND email LIKE 'example-%@example.invalid'").bind(id).first<{ id: string; email: string }>();
  return u ? { id: u.id, fresh: u.email.startsWith('example-new-') } : null;
}
