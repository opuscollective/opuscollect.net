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
 * Discord keeps its own older keys (`dc:u:`, `dc:d:`, src/server/discord-link.ts); `connections` reads it beside the rest.
 *
 * No platform token is ever stored or logged. Spotify's is used once, to ask who the person is, and dropped.
 */
import { emptyDoc, liveOwner, readDoc, type ArtistLink, type ConnectionsDoc, type Link, type ProviderId } from '@/lib/connected';
import { linkOn, myDiscord } from './discord-link';
import { spotifyOn } from './works-lookup';
import { audit, now } from './util';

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

/** Account deletion (src/server/auth.ts deleteAccount): the document and every uniqueness key that still names them. */
export async function forgetConnections(env: Env, userId: string) {
  const doc = await readConnections(env, userId).catch(() => emptyDoc());
  for (const [p, l] of Object.entries(doc.links) as [ProviderId, Link][]) {
    if ((await env.WAITLIST.get(X(p, l.id)).catch(() => null)) === userId) await env.WAITLIST.delete(X(p, l.id)).catch(() => undefined);
  }
  await env.WAITLIST.delete(U(userId)).catch(() => undefined);
}

/** The name a new member arrived with from a platform, offered on /start (Discord first, then Spotify). */
export async function arrivedName(env: Env, userId: string): Promise<string> {
  const dc = await myDiscord(env, userId).catch(() => null);
  if (dc?.name) return dc.name;
  return (await readConnections(env, userId).catch(() => emptyDoc())).links.spotify?.name ?? '';
}
