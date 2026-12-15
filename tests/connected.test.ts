import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PROVIDERS, provider, readDoc, refusal, liveOwner, returnPlan, finishPlan, spotifyIdentity, spotifyArtistId, safeNext,
  pkceVerifier, pkceChallenge, parseArtistAlbums, parseArtistSearch, spotifyWhoIs, releaseToWork, type Refusal,
} from '../src/lib/connected.ts';
import { classify } from '../src/lib/private-access.ts';

const base = { mode: 'login' as const, denied: false, stateOk: true, externalId: 'acc1', owner: null, me: null, meConfirmed: true, mine: null, emailAccount: false, consent: true };

test('the registry: Spotify, Apple Music and Discord, and only built providers can be drawn', () => {
  assert.deepEqual(PROVIDERS.map((p) => p.id), ['spotify', 'apple-music', 'discord']);
  assert.equal(provider('apple-music')!.built, false, 'Apple Music is defined but not built (no paid membership)');
  assert.equal(provider('apple-music')!.signIn, false, 'MusicKit has no account id, so it can never sign anyone in');
  assert.deepEqual(provider('spotify')!.scopes, [], 'sign-in needs no Spotify scopes');
  assert.equal(provider('nope'), null);
});

test('Continue with Spotify: the connected account signs in, nothing else does', () => {
  assert.deepEqual(returnPlan({ ...base, owner: 'u1' }), { kind: 'signin', userId: 'u1' });
  assert.deepEqual(returnPlan({ ...base }), { kind: 'create' });
});

test('never merge by email: a matching email refuses, it never signs in or connects', () => {
  assert.deepEqual(returnPlan({ ...base, emailAccount: true }), { kind: 'refuse', reason: 'email-exists' });
  assert.deepEqual(finishPlan({ email: 'a@b.co', emailAccount: true, owner: null, consent: true }), { kind: 'refuse', reason: 'email-exists' });
  // Even with consent and nobody owning the Spotify, the existing account is not touched.
  const r = returnPlan({ ...base, emailAccount: true, consent: true });
  assert.notEqual(r.kind, 'signin'); assert.notEqual(r.kind, 'link');
  assert.match(refusal('email-exists'), /Sign in to it, then connect Spotify from Settings/);
});

test('a new account needs the 18+ and terms yes and an email Opus can confirm', () => {
  assert.deepEqual(returnPlan({ ...base, consent: false }), { kind: 'refuse', reason: 'consent' });
  assert.deepEqual(finishPlan({ email: '', emailAccount: false, owner: null, consent: true }), { kind: 'refuse', reason: 'no-email' });
  assert.deepEqual(finishPlan({ email: 'a@b.co', emailAccount: false, owner: null, consent: false }), { kind: 'refuse', reason: 'consent' });
  assert.deepEqual(finishPlan({ email: 'a@b.co', emailAccount: false, owner: null, consent: true }), { kind: 'create' });
  // Someone connected that Spotify while this person typed their email: no second account for it.
  assert.deepEqual(finishPlan({ email: 'a@b.co', emailAccount: false, owner: 'u9', consent: true }), { kind: 'refuse', reason: 'taken' });
  // An existing member signing in never needs the tick again.
  assert.deepEqual(returnPlan({ ...base, consent: false, owner: 'u1' }), { kind: 'signin', userId: 'u1' });
});

test('one outside account per Opus account, and the other way round', () => {
  const link = { ...base, mode: 'link' as const, me: 'u1' };
  assert.deepEqual(returnPlan({ ...link }), { kind: 'link' });
  assert.deepEqual(returnPlan({ ...link, owner: 'u2' }), { kind: 'refuse', reason: 'taken' });
  assert.deepEqual(returnPlan({ ...link, mine: 'other-acc' }), { kind: 'refuse', reason: 'has-other' });
  assert.deepEqual(returnPlan({ ...link, owner: 'u1', mine: 'acc1' }), { kind: 'linked' });
  // The key names them but their document lost it: connect again (repair), not "taken".
  assert.deepEqual(returnPlan({ ...link, owner: 'u1', mine: null }), { kind: 'link' });
});

test('connecting needs a confirmed email: an account made with someone else’s address can’t plant a sign-in', () => {
  const link = { ...base, mode: 'link' as const, me: 'u1', meConfirmed: false };
  assert.deepEqual(returnPlan({ ...link }), { kind: 'refuse', reason: 'unconfirmed' });
  assert.deepEqual(returnPlan({ ...link, owner: 'u1', mine: 'acc1' }), { kind: 'refuse', reason: 'unconfirmed' });
  // Signing in is unaffected: a Spotify account is only ever connected to a confirmed account, so it signs in there.
  assert.deepEqual(returnPlan({ ...base, meConfirmed: false, owner: 'u1' }), { kind: 'signin', userId: 'u1' });
  assert.match(refusal('unconfirmed'), /Confirm your email first, then connect Spotify/);
});

test('a leftover link from a deleted account does not block', () => {
  assert.equal(liveOwner('gone', false), null);
  assert.equal(liveOwner('u2', true), 'u2');
  assert.equal(liveOwner(null, true), null);
  assert.deepEqual(returnPlan({ ...base, mode: 'link', me: 'u1', owner: liveOwner('gone', false) }), { kind: 'link' });
  assert.deepEqual(returnPlan({ ...base, owner: liveOwner('gone', false) }), { kind: 'create' });
});

test('denied, revoked and stale returns land with a plain message', () => {
  assert.deepEqual(returnPlan({ ...base, denied: true }), { kind: 'refuse', reason: 'denied' });
  assert.deepEqual(returnPlan({ ...base, denied: true, stateOk: false }), { kind: 'refuse', reason: 'denied' });
  assert.deepEqual(returnPlan({ ...base, stateOk: false, owner: 'u1' }), { kind: 'refuse', reason: 'expired' });
  assert.deepEqual(returnPlan({ ...base, externalId: '' }), { kind: 'refuse', reason: 'failed' });
  assert.deepEqual(returnPlan({ ...base, mode: 'link', me: null }), { kind: 'refuse', reason: 'expired' });
  assert.deepEqual(returnPlan({ ...base, me: 'u1', owner: 'u2' }), { kind: 'refuse', reason: 'signed-in' });
  for (const r of ['denied', 'expired', 'failed', 'taken', 'has-other', 'email-exists', 'consent', 'no-email', 'signed-in', 'unconfirmed'] as Refusal[]) {
    const m = refusal(r);
    assert.ok(m.length > 10 && m.length < 140 && /[.]$/.test(m), r);
    assert.doesNotMatch(m, /error|exception|undefined|null/i, r);
  }
});

test('Spotify identity: account_id first (Spotify: use it for account linking), id kept apart', () => {
  assert.deepEqual(spotifyIdentity({ account_id: 'A1b2', id: 'olduser', display_name: '  Mira   Vale ', images: [{ url: 'https://i.scdn.co/image/ab' }] }), { id: 'A1b2', name: 'Mira Vale', image: 'https://i.scdn.co/image/ab' });
  assert.deepEqual(spotifyIdentity({ id: 'olduser', display_name: null }), { id: 'id:olduser', name: 'Spotify', image: null });
  assert.equal(spotifyIdentity({ display_name: 'x' }), null);
  assert.equal(spotifyIdentity({ account_id: 'a b/c' }), null);
  assert.equal(spotifyIdentity({ account_id: 'A1', images: [{ url: 'https://evil.example/x.png' }] })!.image, null);
  assert.equal(spotifyIdentity(null), null);
});

test('a pasted Spotify artist page becomes its id; anything else is refused', () => {
  const id = '0OdUWJ0sBjDrqHygGUXeCF';
  for (const ok of [id, `spotify:artist:${id}`, `https://open.spotify.com/artist/${id}`, `https://open.spotify.com/artist/${id}?si=abc`, `https://open.spotify.com/intl-de/artist/${id}`]) assert.equal(spotifyArtistId(ok), id, ok);
  for (const bad of [`https://open.spotify.com/album/${id}`, `http://open.spotify.com/artist/${id}`, `https://evil.example/artist/${id}`, `https://open.spotify.com.evil.example/artist/${id}`, 'hello', '', null]) assert.equal(spotifyArtistId(bad), null, String(bad));
});

test('after Spotify, people only ever land on an Opus path', () => {
  assert.equal(safeNext('/works/add'), '/works/add');
  for (const bad of ['//evil.example', 'https://evil.example', '/\\evil', '/a/../../x', '', null]) assert.equal(safeNext(bad), '/account/connected', String(bad));
  assert.equal(safeNext('//x', ''), '');
});

test('PKCE: the RFC 7636 example, and verifiers of 43 to 128 unreserved characters', async () => {
  assert.equal(await pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  const v = pkceVerifier();
  assert.match(v, /^[A-Za-z0-9\-_]{43,128}$/);
  assert.notEqual(v, pkceVerifier());
});

test('connections document: damaged KV is dropped, never trusted', () => {
  assert.deepEqual(readDoc(null), { v: 1, links: {} });
  const d = readDoc({ links: { spotify: { id: 'A1', name: 'Mira', at: 5 }, discord: { id: 3 }, evil: { id: 'x', name: 'y' } }, artist: { provider: 'spotify', id: 'bad' } });
  assert.deepEqual(Object.keys(d.links), ['spotify']);
  assert.equal(d.artist, undefined);
  const a = readDoc({ artist: { provider: 'spotify', id: '0OdUWJ0sBjDrqHygGUXeCF', name: 'Mira', confirmed: 'yes' } });
  assert.equal(a.artist!.confirmed, false, 'only the boolean true from Opus staff confirms an artist link');
});

test('Get Artist’s Albums becomes a review list (Spotify’s own art and links only)', () => {
  const rows = parseArtistAlbums({ items: [
    { id: '4aawyAB9vmqN3uQ7FjRGTy', name: ' Night Drive ', album_type: 'single', release_date: '2024-03-08', total_tracks: 1, images: [{ url: 'https://i.scdn.co/image/640', width: 640 }, { url: 'https://i.scdn.co/image/300', width: 300 }] },
    { id: '1ATL5GLyefJaxhQzSPVrLX', name: 'Scenic', album_type: 'album', release_date: '2021', total_tracks: 12, images: [{ url: 'https://evil.example/a.jpg', width: 300 }] },
    { id: 'short', name: 'Bad id' }, { id: '1ATL5GLyefJaxhQzSPVrLA', name: '' },
  ] });
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { id: '4aawyAB9vmqN3uQ7FjRGTy', title: 'Night Drive', kind: 'single', year: '2024', date: '2024-03-08', tracks: 1, image: 'https://i.scdn.co/image/300', url: 'https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy' });
  assert.equal(rows[1]!.image, null);
  assert.deepEqual(parseArtistAlbums(null), []);
});

test('the Spotify code exchange (fetch stood in): PKCE without a secret, then who they are', async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fake = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    if (url.endsWith('/api/token')) return new Response(JSON.stringify({ access_token: 'TOKEN-123', token_type: 'Bearer' }), { status: 200 });
    return new Response(JSON.stringify({ account_id: 'Acc9', id: 'mira', display_name: 'Mira' }), { status: 200 });
  }) as unknown as typeof fetch;
  const who = await spotifyWhoIs(fake, { clientId: 'cid', code: 'c0de', verifier: 'v'.repeat(64), redirectUri: 'https://x.dev/api/connect/spotify/return' });
  assert.deepEqual(who, { id: 'Acc9', name: 'Mira', image: null });
  const body = String(calls[0]!.init!.body);
  assert.match(body, /grant_type=authorization_code/); assert.match(body, /code_verifier=v{64}/); assert.match(body, /client_id=cid/);
  assert.doesNotMatch(body, /secret/i);
  assert.equal(new Headers(calls[0]!.init!.headers).get('authorization'), null, 'no client secret in the PKCE exchange');
  assert.equal(new Headers(calls[1]!.init!.headers).get('authorization'), 'Bearer TOKEN-123');
});

test('Spotify refusing or unreachable: null, never a throw', async () => {
  const warn = console.warn; console.warn = () => {};
  try {
    const refuse = (async () => new Response('{"error":"invalid_grant"}', { status: 400 })) as unknown as typeof fetch;
    const down = (async () => { throw new TypeError('network'); }) as unknown as typeof fetch;
    const noMe = (async (u: string) => (u.endsWith('/api/token') ? new Response('{"access_token":"t"}') : new Response('', { status: 403 }))) as unknown as typeof fetch;
    const o = { clientId: 'cid', code: 'c', verifier: 'v'.repeat(64), redirectUri: 'https://x.dev/r' };
    assert.equal(await spotifyWhoIs(refuse, o), null);
    assert.equal(await spotifyWhoIs(down, o), null);
    assert.equal(await spotifyWhoIs(noMe, o), null);
    assert.equal(await spotifyWhoIs(refuse, { ...o, code: '' }), null);
  } finally { console.warn = warn; }
});

test('private gate: a signed-out person reaches Continue with Spotify and its email step, nothing else of it', () => {
  for (const p of ['/api/connect/spotify/login', '/api/connect/spotify/return', '/api/connect/spotify/finish', '/sign-up/spotify']) assert.equal(classify(p), 'open', p);
  assert.equal(classify('/api/connect'), 'api');
  assert.equal(classify('/api/connect/spotify/other'), 'api');
  assert.equal(classify('/account/connected'), 'page');
  assert.equal(classify('/sign-up/spotify/../../account'), 'page');
});

test('Find my releases: each release becomes a search result to review, shaped for the existing quick add', () => {
  const r = { id: '4aawyAB9vmqN3uQ7FjRGTy', title: 'Night Drive', kind: 'single' as const, year: '2024', date: '2024-03-08', tracks: 5, image: 'https://i.scdn.co/image/300', url: 'https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy' };
  const w = releaseToWork(r, 'Mira Vale');
  assert.equal(w.kind, 'ep'); assert.equal(w.project, true); assert.equal(w.releaseDate, '2024-03-08'); assert.equal(w.links.spotify, r.url);
  assert.equal(releaseToWork({ ...r, tracks: 1 }, 'Mira').kind, 'single');
  assert.equal(releaseToWork({ ...r, kind: 'album', date: '2021' }, 'Mira').releaseDate, '', 'a year alone is not a release date');
});

// The join path is server code (KV, D1) that node --test can't import; these read the source to keep the rule in place.
test('a new Spotify account is held, not connected, until its email is confirmed by code in that session', async () => {
  const { readFileSync } = await import('node:fs');
  const src = (f: string) => readFileSync(new URL('../src/server/' + f, import.meta.url), 'utf8');
  const fn = (s: string, name: string) => s.slice(s.indexOf(`async function ${name}(`), s.indexOf('\n}\n', s.indexOf(`async function ${name}(`)));
  const join = fn(src('spotify-connect.ts'), 'completeJoin');
  assert.match(join, /holdLink\(/);
  assert.doesNotMatch(join, /saveLink\(/, 'completeJoin must not connect Spotify before the email is proven');
  const auth = src('auth.ts');
  assert.match(fn(auth, 'confirmWithCode'), /releaseHold\(/);
  for (const other of ['loginWithCode', 'resetPassword']) {
    assert.doesNotMatch(fn(auth, other), /releaseHold\(/, other + ' proves the email, not the Spotify');
    assert.match(fn(auth, other), /dropHold\(/, other);
  }
  // Connecting Discord from Settings waits for a confirmed email too.
  assert.match(fn(src('discord-link.ts'), 'linkUrl'), /emailConfirmed/);
  assert.match(fn(src('discord-link.ts'), 'completeLink'), /emailConfirmed/);
});

import { artistLine, withConfirmation, canDisconnect, readDoc as readDoc2, spotifyArtistUrl } from '../src/lib/connected.ts';
const AID = '4Z8W4fKeB5YxbusRsdQVPb';
const art = (o: object = {}) => ({ provider: 'spotify' as const, id: AID, name: 'Radiohead', image: null, at: 1, ...o });

test('artistLine: one quiet line, Self-reported until confirmed, never a second time', () => {
  assert.equal(artistLine(null), null);
  assert.deepEqual(artistLine(art()), { name: 'Radiohead', href: spotifyArtistUrl(AID)!, state: 'Self-reported' });
  assert.equal(artistLine(art({ confirmed: true }))!.state, 'Confirmed');
  assert.equal(artistLine(art({ name: ' ' }))!.name, 'Spotify artist');
  // The same artist page already among the member's social links: not shown twice (with or without scheme or country folder).
  assert.equal(artistLine(art(), `https://open.spotify.com/artist/${AID}`), null);
  assert.equal(artistLine(art(), `open.spotify.com/intl-de/artist/${AID}?si=x`.replace('?si=x', '')), null);
  // A different Spotify link (a playlist, another artist) does not hide it.
  assert.ok(artistLine(art(), 'https://open.spotify.com/artist/0000000000000000000000'));
  assert.ok(artistLine(art(), 'https://open.spotify.com/playlist/abc'));
});

test('confirmation only flips `confirmed`; nothing without a linked artist; readDoc never trusts a loose value', () => {
  const doc = readDoc2({ links: {}, artist: art({ confirmed: 'yes' }) });
  assert.equal(doc.artist!.confirmed, false, 'only the boolean true counts');
  assert.equal(withConfirmation({ v: 1, links: {} }, true), null);
  const c = withConfirmation(doc, true)!;
  assert.equal(c.artist!.confirmed, true);
  assert.equal(c.artist!.id, AID);
  assert.equal(withConfirmation(c, false)!.artist!.confirmed, false);
});

test('disconnecting never strands someone who has no password and no other way in', () => {
  assert.deepEqual(canDisconnect({ provider: 'spotify', hasPassword: true, signInLinks: ['spotify'] }), { ok: true });
  assert.equal(canDisconnect({ provider: 'spotify', hasPassword: false, signInLinks: ['spotify'] }).ok, false);
  assert.equal(canDisconnect({ provider: 'discord', hasPassword: false, signInLinks: ['discord'] }).ok, false);
  assert.deepEqual(canDisconnect({ provider: 'discord', hasPassword: false, signInLinks: ['discord', 'spotify'] }), { ok: true });
  assert.deepEqual(canDisconnect({ provider: 'apple-music', hasPassword: false, signInLinks: [] }), { ok: true });
});

test('artist search keeps only real Spotify artist ids and Spotify-hosted pictures', () => {
  const rows = parseArtistSearch({ artists: { items: [
    { id: '4Z8W4fKeB5YxbusRsdQVPb', name: ' Radiohead ', images: [{ url: 'https://i.scdn.co/image/a', width: 640 }, { url: 'https://i.scdn.co/image/b', width: 320 }] },
    { id: 'nope', name: 'Bad id' },
    { id: '0OdUWJ0sBjDrqHygGUXeCF', name: 'No picture', images: [{ url: 'https://evil.example/x.jpg', width: 300 }] },
    null,
  ] } });
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { id: '4Z8W4fKeB5YxbusRsdQVPb', name: 'Radiohead', image: 'https://i.scdn.co/image/b', url: 'https://open.spotify.com/artist/4Z8W4fKeB5YxbusRsdQVPb' });
  assert.equal(rows[1]!.image, null);
  assert.deepEqual(parseArtistSearch(null), []);
});
