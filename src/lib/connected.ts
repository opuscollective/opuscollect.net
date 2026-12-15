/**
 * Connected accounts: one registry for every outside account a member can connect to Opus (Bogo 2026-12-14:
 * "one centralized, scalable Connected Accounts system"; Spotify, Apple Music and Discord first).
 *
 * Pure rules only (no network, no storage), so `node --test` covers them: tests/connected.test.ts.
 * Storage and the switches that read the Worker's settings live in src/server/connected.ts.
 *
 * Three different things, never confused (docs/connected-accounts.md):
 *  1. A connected account: the member proved, through the platform's own sign-in, that they hold that personal account.
 *  2. A linked artist identity: the member SAYS an artist page is theirs. Self-reported until Opus confirms it by hand.
 *  3. Verified: granted by Opus by hand. Connecting anything never grants it and never establishes artist ownership.
 */

export type ProviderId = 'spotify' | 'apple-music' | 'discord';

export interface Provider {
  id: ProviderId;
  name: string;
  /** What connecting it is for, in the member's words (the line under the name in Settings). */
  purpose: string;
  /** OAuth scopes asked for. Spotify: none, because Opus only needs the account's id and display name. */
  scopes: string[];
  /** Can this account be used to sign in to Opus and to create an Opus account? */
  signIn: boolean;
  /** Does it carry a stable account identifier Opus can hold one-to-one? (Apple Music's MusicKit does not.) */
  identity: boolean;
  /** Is the connect flow built in this codebase? A provider that is not built is never drawn, whatever its keys. */
  built: boolean;
}

/** Order is the order in Settings. Add a platform here, then its switch in providerOn (server) and its routes. */
export const PROVIDERS: readonly Provider[] = [
  { id: 'spotify', name: 'Spotify', purpose: 'Sign in with Spotify and link your artist page', scopes: [], signIn: true, identity: true, built: true },
  { id: 'apple-music', name: 'Apple Music', purpose: 'Link your Apple Music library', scopes: [], signIn: false, identity: false, built: false },
  { id: 'discord', name: 'Discord', purpose: 'Remote sessions in the Opus Discord', scopes: ['identify', 'guilds.join'], signIn: true, identity: true, built: true },
];
export const provider = (id: unknown): Provider | null => PROVIDERS.find((p) => p.id === id) ?? null;

/** A connected personal account, as kept in the member's connections document. */
export interface Link { id: string; name: string; at: number; image?: string | null }
/** A linked artist identity: what the member says is their artist page. `confirmed` is set only by Opus staff, by hand. */
export interface ArtistLink { provider: 'spotify'; id: string; name: string; image: string | null; at: number; confirmed?: boolean }
/** The member's one connections document (KV `ca:v1:u:<userId>`). Discord stays in its own older keys and is read beside it. */
export interface ConnectionsDoc { v: 1; links: Partial<Record<ProviderId, Link>>; artist?: ArtistLink | null }
export const emptyDoc = (): ConnectionsDoc => ({ v: 1, links: {} });

/** Reads whatever KV held, forgiving damage: anything that isn't a well-formed link is dropped, never trusted. */
export function readDoc(raw: unknown): ConnectionsDoc {
  const out = emptyDoc();
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as { links?: Record<string, unknown>; artist?: unknown };
  for (const p of PROVIDERS) {
    const l = r.links?.[p.id] as Partial<Link> | undefined;
    if (l && typeof l.id === 'string' && l.id && typeof l.name === 'string') out.links[p.id] = { id: l.id, name: l.name.slice(0, 80), at: Number(l.at) || 0, image: typeof l.image === 'string' ? l.image : null };
  }
  const a = r.artist as Partial<ArtistLink> | undefined;
  if (a && a.provider === 'spotify' && typeof a.id === 'string' && SPOTIFY_ID.test(a.id)) out.artist = { provider: 'spotify', id: a.id, name: String(a.name ?? '').slice(0, 120), image: typeof a.image === 'string' ? a.image : null, at: Number(a.at) || 0, confirmed: a.confirmed === true };
  return out;
}

/* ------------------------------------------------------------------ decisions */

/** Why a return from a platform did not end in a sign-in or a connection. Each has one plain sentence (`refusal`). */
export type Refusal =
  | 'denied'        // the person said no on the platform's own screen
  | 'expired'       // the one-time state is gone, or belongs to another browser or member
  | 'failed'        // the platform did not confirm who they are
  | 'taken'         // that outside account is connected to another Opus account that still exists
  | 'has-other'     // this Opus account already has a different account of that platform connected
  | 'email-exists'  // the email belongs to an Opus account: never merged, they sign in there and connect from Settings
  | 'consent'       // a new account needs the 18+ and terms yes given on Opus first
  | 'no-email'      // a new account needs an email Opus can confirm
  | 'signed-in'     // a sign-in arrived while someone else is signed in on this browser
  | 'unconfirmed';  // connecting needs a confirmed email first (else whoever typed someone's email could plant a sign-in)

export function refusal(r: Refusal, name = 'Spotify'): string {
  switch (r) {
    case 'denied': return `${name} wasn’t connected. Nothing was changed.`;
    case 'expired': return `That ${name} link expired. Try again.`;
    case 'failed': return `${name} didn’t confirm your account. Try again.`;
    case 'taken': return `That ${name} account is already connected to another Opus account.`;
    case 'has-other': return `A different ${name} account is connected. Disconnect it in Settings first.`;
    case 'email-exists': return `An Opus account already uses this email. Sign in to it, then connect ${name} from Settings.`;
    case 'consent': return `To join with ${name}, first confirm you’re 18 or older and accept the terms, then continue with ${name}.`;
    case 'no-email': return 'Enter an email we can send a code to.';
    case 'signed-in': return 'You’re already signed in. Sign out first to use another account.';
    case 'unconfirmed': return `Confirm your email first, then connect ${name}.`;
  }
}

/** Who owns an outside account: the stored owner counts only when that Opus account still exists (a deleted account never blocks). */
export const liveOwner = (owner: string | null | undefined, ownerExists: boolean): string | null => (owner && ownerExists ? owner : null);

export type ReturnPlan =
  | { kind: 'signin'; userId: string }
  | { kind: 'linked' }            // already connected to this member: nothing to do
  | { kind: 'link' }              // connect it to the signed-in member
  | { kind: 'create' }            // a new account: on to the email step
  | { kind: 'refuse'; reason: Refusal };

/**
 * What a return from the platform means, decided from facts the server looked up.
 *  - `mode`: what the person started (sign in / join, or connect while signed in).
 *  - `owner`: the live Opus account this outside account is connected to (liveOwner), or null.
 *  - `me`: the signed-in member, `mine`: the id of this platform's account already on `me`, `meConfirmed`: whether
 *    `me` has confirmed their email. An unconfirmed account may have been made with someone else's address, so it
 *    can't take a sign-in that would outlive that person taking the account back.
 *  - `emailAccount`: an Opus account with the email the platform gave, if it gave one. It is NEVER used to sign in or
 *    connect: platforms' emails are unverified (Spotify says so), so a match only stops a new account being made.
 */
export function returnPlan(f: { mode: 'login' | 'link'; denied: boolean; stateOk: boolean; externalId: string; owner: string | null; me: string | null; meConfirmed: boolean; mine: string | null; emailAccount: boolean; consent: boolean }): ReturnPlan {
  // A no on the platform's screen is said as such even when the state is gone: nothing happens either way.
  if (f.denied) return { kind: 'refuse', reason: 'denied' };
  if (!f.stateOk) return { kind: 'refuse', reason: 'expired' };
  if (!f.externalId) return { kind: 'refuse', reason: 'failed' };
  if (f.mode === 'link') {
    if (!f.me) return { kind: 'refuse', reason: 'expired' };
    if (!f.meConfirmed) return { kind: 'refuse', reason: 'unconfirmed' };
    if (f.owner && f.owner !== f.me) return { kind: 'refuse', reason: 'taken' };
    if (f.mine && f.mine !== f.externalId) return { kind: 'refuse', reason: 'has-other' };
    return f.owner === f.me && f.mine === f.externalId ? { kind: 'linked' } : { kind: 'link' };
  }
  if (f.owner) return f.me && f.me !== f.owner ? { kind: 'refuse', reason: 'signed-in' } : { kind: 'signin', userId: f.owner };
  if (f.me) return { kind: 'refuse', reason: 'signed-in' };
  if (f.emailAccount) return { kind: 'refuse', reason: 'email-exists' };
  if (!f.consent) return { kind: 'refuse', reason: 'consent' };
  return { kind: 'create' };
}

/** The email step of a new account: an address Opus can confirm by code, and never one that already has an account. */
export function finishPlan(f: { email: string; emailAccount: boolean; owner: string | null; consent: boolean }): { kind: 'create' } | { kind: 'refuse'; reason: Refusal } {
  if (f.owner) return { kind: 'refuse', reason: 'taken' };   // connected to someone while this person was typing
  if (!f.consent) return { kind: 'refuse', reason: 'consent' };
  if (!f.email) return { kind: 'refuse', reason: 'no-email' };
  if (f.emailAccount) return { kind: 'refuse', reason: 'email-exists' };
  return { kind: 'create' };
}

/* ------------------------------------------------------------------ Spotify specifics */

/** Spotify's base-62 ids (artist, album, track). */
export const SPOTIFY_ID = /^[0-9A-Za-z]{22}$/;

/**
 * Who the person is, from Spotify's Get Current User's Profile. Spotify's docs: `account_id` is "a public, immutable
 * identifier for the user's account. Use this field rather than `id` for account linking." Older answers without it
 * fall back to `id`, kept apart by a prefix so the two can never collide.
 */
export function spotifyIdentity(me: unknown): { id: string; name: string; image: string | null } | null {
  if (!me || typeof me !== 'object') return null;
  const m = me as { account_id?: unknown; id?: unknown; display_name?: unknown; images?: { url?: unknown }[] };
  const acc = typeof m.account_id === 'string' && /^[\w.-]{1,128}$/.test(m.account_id) ? m.account_id : '';
  const uid = typeof m.id === 'string' && /^[\w.-]{1,128}$/.test(m.id) ? m.id : '';
  const id = acc || (uid ? 'id:' + uid : '');
  if (!id) return null;
  const name = (typeof m.display_name === 'string' ? m.display_name : '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Spotify';
  const img = Array.isArray(m.images) ? m.images.map((i) => (typeof i?.url === 'string' ? i.url : '')).find((u) => /^https:\/\/[\w.-]*(scdn\.co|spotifycdn\.com)\//.test(u)) ?? null : null;
  return { id, name, image: img };
}

/** A pasted Spotify artist page (open.spotify.com/artist/<id>, with or without the country folder or tracking), the URI, or a bare id. */
export function spotifyArtistId(input: unknown): string | null {
  const s = typeof input === 'string' ? input.trim() : '';
  if (SPOTIFY_ID.test(s)) return s;
  const uri = /^spotify:artist:([0-9A-Za-z]{22})$/.exec(s);
  if (uri) return uri[1]!;
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' || !/^open\.spotify\.com$/.test(u.hostname)) return null;
    const m = /^\/(?:intl-[a-z-]+\/)?artist\/([0-9A-Za-z]{22})\/?$/i.exec(u.pathname);
    return m ? m[1]! : null;
  } catch { return null; }
}

/** Where to go after connecting or signing in: only a path on Opus itself. */
export function safeNext(next: unknown, fallback = '/account/connected'): string {
  const s = typeof next === 'string' ? next : '';
  return /^\/(?![/\\])[\w\-./?=&%]*$/.test(s) && s.length <= 200 && !/(^|\/)\.\.?(\/|$|\?)/.test(s) ? s : fallback;
}

/** PKCE (RFC 7636): a random verifier of 64 unreserved characters, and its S256 challenge. */
export function pkceVerifier(bytes: Uint8Array = crypto.getRandomValues(new Uint8Array(48))): string {
  return b64url(bytes).slice(0, 64);
}
export async function pkceChallenge(verifier: string): Promise<string> {
  return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
}
function b64url(b: Uint8Array): string {
  let s = ''; for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Spotify's own address for an artist id, for "Listen on Spotify". */
export const spotifyArtistUrl = (id: string) => (SPOTIFY_ID.test(id) ? `https://open.spotify.com/artist/${id}` : null);

/** One of an artist's releases from Get Artist's Albums, reduced to what the review list shows. */
export interface ArtistRelease { id: string; title: string; kind: 'album' | 'single' | 'compilation'; year: string; date: string; tracks: number; image: string | null; url: string }
export function parseArtistAlbums(raw: unknown): ArtistRelease[] {
  const items = (raw as { items?: unknown[] } | null)?.items;
  if (!Array.isArray(items)) return [];
  const out: ArtistRelease[] = [];
  for (const it of items) {
    const a = it as { id?: unknown; name?: unknown; album_type?: unknown; release_date?: unknown; total_tracks?: unknown; images?: { url?: unknown; width?: unknown }[] };
    if (typeof a?.id !== 'string' || !SPOTIFY_ID.test(a.id) || typeof a.name !== 'string' || !a.name.trim()) continue;
    const kind = a.album_type === 'single' ? 'single' : a.album_type === 'compilation' ? 'compilation' : 'album';
    const date = typeof a.release_date === 'string' && /^\d{4}(-\d{2}(-\d{2})?)?$/.test(a.release_date) ? a.release_date : '';
    const imgs = Array.isArray(a.images) ? a.images.filter((i) => typeof i?.url === 'string' && /^https:\/\/i\.scdn\.co\//.test(i.url as string)) : [];
    // The medium picture (about 300px) when there is one: the review list is small.
    const pick = imgs.find((i) => Number(i.width) <= 320 && Number(i.width) >= 200) ?? imgs[0];
    out.push({ id: a.id, title: a.name.trim().slice(0, 200), kind, year: date.slice(0, 4), date, tracks: Math.max(0, Math.round(Number(a.total_tracks) || 0)), image: pick ? String(pick.url) : null, url: `https://open.spotify.com/album/${a.id}` });
  }
  return out;
}

/** Artists from Spotify's search (type=artist), for "Find your artist page": name, picture and the page's address. */
export interface ArtistHit { id: string; name: string; image: string | null; url: string }
export function parseArtistSearch(raw: unknown): ArtistHit[] {
  const items = (raw as { artists?: { items?: unknown[] } } | null)?.artists?.items;
  if (!Array.isArray(items)) return [];
  const out: ArtistHit[] = [];
  for (const it of items) {
    const a = it as { id?: unknown; name?: unknown; images?: { url?: unknown; width?: unknown }[] } | null;
    if (typeof a?.id !== 'string' || !SPOTIFY_ID.test(a.id) || typeof a.name !== 'string' || !a.name.trim()) continue;
    const imgs = Array.isArray(a.images) ? a.images.filter((i) => typeof i?.url === 'string' && /^https:\/\/i\.scdn\.co\//.test(i.url as string)) : [];
    const pick = imgs.find((i) => Number(i.width) <= 320 && Number(i.width) >= 160) ?? imgs[0];
    out.push({ id: a.id, name: a.name.trim().slice(0, 120), image: pick ? String(pick.url) : null, url: `https://open.spotify.com/artist/${a.id}` });
  }
  return out;
}

/**
 * Spotify's code traded for who the person is: the token request (PKCE: the verifier, never a client secret), then
 * Get Current User's Profile. `fetchFn` is passed in so tests can stand in for Spotify. The token never leaves this
 * function and is never logged. Null = Spotify did not confirm (any refusal, timeout or odd answer).
 */
export async function spotifyWhoIs(fetchFn: typeof fetch, o: { clientId: string; code: string; verifier: string; redirectUri: string }): Promise<{ id: string; name: string; image: string | null } | null> {
  if (!o.code || !o.verifier || !o.clientId) return null;
  const tr = await fetchFn('https://accounts.spotify.com/api/token', {
    method: 'POST', signal: AbortSignal.timeout(7000), headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code: o.code.slice(0, 600), redirect_uri: o.redirectUri, client_id: o.clientId, code_verifier: o.verifier }),
  }).catch(() => null);
  const token = tr?.ok ? ((await tr.json().catch(() => null)) as { access_token?: unknown } | null)?.access_token : null;
  if (typeof token !== 'string' || !token) { console.warn('spotify connect token', tr?.status ?? 'no answer'); return null; }
  const mr = await fetchFn('https://api.spotify.com/v1/me', { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(7000) }).catch(() => null);
  if (!mr?.ok) { console.warn('spotify connect me', mr?.status ?? 'no answer'); return null; }
  return spotifyIdentity(await mr.json().catch(() => null));
}

/**
 * A release from the linked artist page as a search result for /works/add's existing quick-add (`/api/works/quick`):
 * the member still taps the release and what they did on it. Nothing is credited automatically. Spotify calls an EP
 * a single: four or more tracks are shown as an EP.
 */
export function releaseToWork(r: ArtistRelease, artist: string) {
  const kind: 'single' | 'ep' | 'album' = r.kind === 'single' ? (r.tracks >= 4 ? 'ep' : 'single') : 'album';
  return { title: r.title, artist: artist.slice(0, 80), album: kind === 'single' ? '' : r.title, kind, project: kind !== 'single', releaseDate: /^\d{4}-\d{2}-\d{2}$/.test(r.date) ? r.date : '', genre: '', artwork: r.image ?? '', source: 'link' as const, links: { spotify: r.url } };
}

/* ------------------------------------------------------------------ linked artist on the profile, and disconnecting */

export interface ArtistLine { name: string; href: string; state: 'Self-reported' | 'Confirmed' }
/**
 * The one quiet line on a profile for a linked Spotify artist, or null. Null when nothing is linked, and when the member
 * already lists that same artist page among their social links (never shown twice). It is a link to the listening
 * platform with the state in words; it is never the Verified badge and never says "owner".
 */
export function artistLine(artist: ArtistLink | null | undefined, socialSpotify?: string | null): ArtistLine | null {
  if (!artist || artist.provider !== 'spotify') return null;
  const href = spotifyArtistUrl(artist.id);
  if (!href) return null;
  if (socialSpotify && spotifyArtistId(socialSpotify.startsWith('http') || socialSpotify.startsWith('spotify:') ? socialSpotify : 'https://' + socialSpotify) === artist.id) return null;
  return { name: artist.name.trim() || 'Spotify artist', href, state: artist.confirmed === true ? 'Confirmed' : 'Self-reported' };
}

/** The only way to confirm: an admin, by hand. Returns the next document, never touching anything but `confirmed`. */
export function withConfirmation(doc: ConnectionsDoc, confirmed: boolean): ConnectionsDoc | null {
  if (!doc.artist) return null;
  return { ...doc, artist: { ...doc.artist, confirmed } };
}

/**
 * May this connection be removed? Spotify and Discord can each be how someone signs in. If the member has no password of
 * their own and this is the last sign-in platform they hold, removing it would leave them depending on an emailed code
 * alone: they set a password first (Settings, "Set a password"). Platforms that cannot sign anyone in never block.
 */
export function canDisconnect(f: { provider: ProviderId; hasPassword: boolean; signInLinks: ProviderId[] }): { ok: true } | { ok: false; message: string } {
  if (!provider(f.provider)?.signIn) return { ok: true };
  if (f.hasPassword) return { ok: true };
  const others = f.signInLinks.filter((id) => id !== f.provider);
  if (others.length) return { ok: true };
  return { ok: false, message: 'Set a password first, then disconnect. Until then this is how you sign in.' };
}
