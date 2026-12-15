/**
 * Connected accounts: storage and switches (rules are pure, in src/lib/connected.ts; research and decisions in
 * docs/connected-accounts.md).
 *
 * Kept in KV, like the Discord link, so no migration is needed; everything goes through this one module, so it can
 * move to a table later without touching a page:
 *   ca:v1:u:<userId>                  the member's connections document (ConnectionsDoc: links per platform, linked artist)
 *   ca:v1:x:<provider>:<externalId>   = userId (one outside account per Opus account, and the other way round)
 *   ca:v1:st:<state>                  a platform round trip in progress (10 minutes)
 *   ca:v1:pend:<ticket>               a new account waiting for its email step (15 minutes)
 *   ca:v1:hold:<userId>               a Spotify account a new member joined with, held until they confirm their email
 *                                     by code in that same signed-in session (7 days); only then is it connected
 * Discord keeps its own older keys (`dc:u:`, `dc:d:`, src/server/discord-link.ts); `connections` reads it beside the rest.
 *
 * No platform token is ever stored or logged. Spotify's is used once, to ask who the person is, and dropped.
 */
import { canDisconnect, emptyDoc, liveOwner, readDoc, withConfirmation, type ArtistLink, type ConnectionsDoc, type Link, type ProviderId } from '@/lib/connected';
import { linkOn, myDiscord } from './discord-link';
import { spotifyOn } from './works-lookup';
import { HttpError, audit, now } from './util';
import { hasOwnPassword } from './auth';

const U = (userId: string) => `ca:v1:u:${userId}`;
const X = (p: ProviderId, ext: string) => `ca:v1:x:${p}:${ext}`;

/**
 * Is a platform usable here? Spotify's sign-in and connect need the app's keys AND `SPOTIFY_LOGIN=1`: the keys
 * already exist for catalogue search, and the return address `<site>/api/connect/spotify/return` must be registered
 * in Spotify's dashboard before anyone is sent there. Apple Music is defined but not built (no paid membership yet):
 * it is never on, so it is never drawn. A button for something that is off is never drawn.
 */
export function providerOn(env: Env, id: ProviderId): boolean {
  switch (id) {
    case 'spotify': return spotifyOn(env) && env.SPOTIFY_LOGIN === '1';
    case 'discord': return linkOn(env);
    case 'apple-music': return false;
  }
}
/** The linked artist page needs only the app's catalogue token (no member sign-in), so it follows the catalogue keys. */
export const artistLinkOn = (env: Env) => spotifyOn(env);

/**
 * Does Connected accounts have anything to show this member? A platform they could connect here, or one they already
 * have (so it can always be removed, even where its keys are gone). False = the page and its Settings row are not drawn.
 */
export async function connectable(env: Env, userId: string): Promise<boolean> {
  if (artistLinkOn(env) || linkOn(env) || providerOn(env, 'spotify')) return true;
  const { doc, discord } = await connections(env, userId);
  // The same terms the page draws rows from (src/pages/account/connected.astro), so the row never leads to an empty page.
  return !!discord || !!doc.artist || !!doc.links.spotify || !!(await heldLink(env, userId));
}

export async function readConnections(env: Env, userId: string): Promise<ConnectionsDoc> {
  return readDoc(await env.WAITLIST.get(U(userId), 'json').catch(() => null));
}
async function writeDoc(env: Env, userId: string, doc: ConnectionsDoc) {
  const empty = !Object.keys(doc.links).length && !doc.artist;
  if (empty) await env.WAITLIST.delete(U(userId)); else await env.WAITLIST.put(U(userId), JSON.stringify(doc));
}

/** The live Opus account an outside account is connected to; a link left by a deleted account counts as nobody. */
export async function ownerOf(env: Env, p: ProviderId, ext: string): Promise<string | null> {
  const owner = await env.WAITLIST.get(X(p, ext)).catch(() => null);
  if (!owner) return null;
  const exists = !!(await env.DB.prepare('SELECT 1 FROM users WHERE id = ?').bind(owner).first().catch(() => null));
  return liveOwner(owner, exists);
}

/** Every connection a member has, Discord included (read from its own keys), for Settings. */
export async function connections(env: Env, userId: string): Promise<{ doc: ConnectionsDoc; discord: Link | null }> {
  const [doc, dc] = await Promise.all([readConnections(env, userId), myDiscord(env, userId).catch(() => null)]);
  return { doc, discord: dc ? { id: dc.id, name: dc.name, at: dc.at } : null };
}

/**
 * Connect an outside account to a member. The uniqueness key is written first and read back, so of two accounts
 * racing for one outside account only the one the key names gets it (KV has no transactions: the read-back closes
 * all but a sub-second window, and the next sign-in follows the key). The caller has already checked the rules.
 */
export async function saveLink(env: Env, userId: string, p: ProviderId, link: Link): Promise<boolean> {
  const doc = await readConnections(env, userId);
  const before = doc.links[p];
  await env.WAITLIST.put(X(p, link.id), userId);
  if ((await env.WAITLIST.get(X(p, link.id))) !== userId) return false;
  if (before && before.id !== link.id) await env.WAITLIST.delete(X(p, before.id));
  doc.links[p] = { id: link.id, name: link.name, at: link.at || now(), image: link.image ?? null };
  try { await writeDoc(env, userId, doc); }
  catch (e) { await env.WAITLIST.delete(X(p, link.id)).catch(() => undefined); throw e; }
  await audit(env.DB, userId, `connect.${p}`);
  return true;
}

/** Disconnect: both keys go. Disconnecting Spotify leaves the linked artist page alone (it never depended on sign-in). */
export async function removeLink(env: Env, userId: string, p: ProviderId) {
  const doc = await readConnections(env, userId);
  const l = doc.links[p];
  if (!l) return;
  if ((await env.WAITLIST.get(X(p, l.id)).catch(() => null)) === userId) await env.WAITLIST.delete(X(p, l.id));
  delete doc.links[p];
  await writeDoc(env, userId, doc);
  await audit(env.DB, userId, `disconnect.${p}`);
}

/** The member's self-reported artist page. Saving a different page drops any confirmation Opus gave the old one. */
export async function setArtist(env: Env, userId: string, artist: Omit<ArtistLink, 'confirmed' | 'at'> | null) {
  const doc = await readConnections(env, userId);
  if (!artist) delete doc.artist;
  else doc.artist = { ...artist, at: now(), confirmed: doc.artist?.id === artist.id ? doc.artist.confirmed === true : false };
  await writeDoc(env, userId, doc);
  await audit(env.DB, userId, artist ? 'artist.linked' : 'artist.unlinked', artist ? { id: artist.id } : undefined);
}

const HOLD = (userId: string) => `ca:v1:hold:${userId}`;
const HOLD_TTL = 7 * 86_400;

/**
 * Continue with Spotify, new account: the Spotify account is NOT connected when the account is made, because the
 * email was only typed, not proven. Were it connected at once, someone could join with their own Spotify and another
 * person's email; when that person later took the account back with Forgot password or an emailed code, the
 * stranger's Spotify would still sign in to it. So it waits here until the email is confirmed by code.
 */
export async function holdLink(env: Env, userId: string, link: Link) {
  await env.WAITLIST.put(HOLD(userId), JSON.stringify({ id: link.id, name: link.name, at: link.at || now(), image: link.image ?? null } satisfies Link), { expirationTtl: HOLD_TTL });
}
/** The held Spotify account, for the member's own pages ("connects once you confirm your email"). */
export async function heldLink(env: Env, userId: string): Promise<Link | null> {
  const l = await env.WAITLIST.get<Partial<Link>>(HOLD(userId), 'json').catch(() => null);
  return l && typeof l.id === 'string' && l.id && typeof l.name === 'string' ? { id: l.id, name: l.name, at: Number(l.at) || 0, image: typeof l.image === 'string' ? l.image : null } : null;
}
/**
 * The member confirmed their email by code in a signed-in session (auth.ts confirmWithCode): the session that made the
 * account, or one signed in with that account's own credentials, so the same person holds the email and the Spotify.
 * Connect the held account unless, meanwhile, it was connected to someone else or they connected another one.
 * Never called by Forgot password or an emailed sign-in code: those prove the email, not the Spotify.
 */
export async function releaseHold(env: Env, userId: string): Promise<boolean> {
  const l = await heldLink(env, userId);
  if (!l) return false;
  await env.WAITLIST.delete(HOLD(userId));
  const owner = await ownerOf(env, 'spotify', l.id);
  if (owner && owner !== userId) return false;
  const mine = (await readConnections(env, userId)).links.spotify;
  if (mine && mine.id !== l.id) return false;
  return saveLink(env, userId, 'spotify', l);
}
/** A held account is dropped whenever the email is proven some other way (it was never shown to be the same person's). */
export const dropHold = (env: Env, userId: string) => env.WAITLIST.delete(HOLD(userId)).catch(() => undefined);

/** Account deletion (src/server/auth.ts deleteAccount): the document and every uniqueness key that still names them. */
export async function forgetConnections(env: Env, userId: string) {
  const doc = await readConnections(env, userId).catch(() => emptyDoc());
  for (const [p, l] of Object.entries(doc.links) as [ProviderId, Link][]) {
    if ((await env.WAITLIST.get(X(p, l.id)).catch(() => null)) === userId) await env.WAITLIST.delete(X(p, l.id)).catch(() => undefined);
  }
  await env.WAITLIST.delete(U(userId)).catch(() => undefined);
  await dropHold(env, userId);
}

/** The name a new member arrived with from a platform, offered on /start (Discord first, then Spotify). */
export async function arrivedName(env: Env, userId: string): Promise<string> {
  const dc = await myDiscord(env, userId).catch(() => null);
  if (dc?.name) return dc.name;
  return (await readConnections(env, userId).catch(() => emptyDoc())).links.spotify?.name ?? '';
}

/** Throws (409) when disconnecting would leave the member with no password and no other platform to sign in with. */
export async function assertCanDisconnect(env: Env, userId: string, p: ProviderId) {
  const { doc, discord } = await connections(env, userId);
  const signInLinks: ProviderId[] = [...(doc.links.spotify ? ['spotify' as const] : []), ...(discord ? ['discord' as const] : [])];
  if (!signInLinks.includes(p)) return;
  const r = canDisconnect({ provider: p, hasPassword: await hasOwnPassword(env.DB, userId), signInLinks });
  if (!r.ok) throw new HttpError(409, r.message);
}

/** Admins only, by hand: mark a member's linked artist Confirmed, or back to Self-reported. Members can never call this. */
export async function setArtistConfirmed(env: Env, admin: { id: string; role: string }, memberId: unknown, confirmed: boolean) {
  if (admin.role !== 'admin') throw new HttpError(403, 'Only Opus admins can do that.');
  const id = typeof memberId === 'string' ? memberId.trim().slice(0, 64) : '';
  if (!id || !(await env.DB.prepare('SELECT 1 FROM users WHERE id = ?').bind(id).first())) throw new HttpError(404, 'That account isn’t here.');
  const next = withConfirmation(await readConnections(env, id), confirmed);
  if (!next) throw new HttpError(404, 'They haven’t linked an artist page.');
  await writeDoc(env, id, next);
  await audit(env.DB, admin.id, confirmed ? 'artist.confirmed' : 'artist.unconfirmed', { member: id, artist: next.artist!.id });
  return { ok: true as const };
}

/** Every member's linked artist (for the admin list): one KV listing, then only the documents that hold one. */
export async function linkedArtists(env: Env): Promise<Map<string, ArtistLink>> {
  const out = new Map<string, ArtistLink>();
  let cursor: string | undefined;
  do {
    const page = await env.WAITLIST.list({ prefix: 'ca:v1:u:', cursor }).catch(() => null);
    if (!page) break;
    await Promise.all(page.keys.map(async (k) => {
      const a = readDoc(await env.WAITLIST.get(k.name, 'json').catch(() => null)).artist;
      if (a) out.set(k.name.slice('ca:v1:u:'.length), a);
    }));
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return out;
}
