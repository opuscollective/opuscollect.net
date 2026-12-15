/**
 * The one registry of outside services Opus works with (Bogo 2026-12-14: "a reusable integration architecture").
 * Pure, so it is tested (tests/integrations.test.ts). Each entry says only what truly exists in this codebase today:
 * - signIn: an account there can sign in to Opus (the routes exist; the server still needs its keys, see connected.ts).
 * - catalogue: Opus reads its public catalogue (song search, release details).
 * - linkDemo: a member can add a Demo as a link to it.
 * - embed: Opus may draw the provider's own player inside a page. OFF for everyone until a provider's official
 *   embedding terms are confirmed; with it off a link Demo opens on the provider.
 * Nothing here fetches, scrapes, proxies or rehosts anything. The Worker never requests a pasted address.
 * Account connections (who is connected to what) stay in src/lib/connected.ts; this file is the catalogue of services.
 */

export type IntegrationId = 'spotify' | 'apple-music' | 'discord' | 'untitled' | 'soundcloud' | 'link';

export interface Capabilities { signIn: boolean; catalogue: boolean; linkDemo: boolean; embed: boolean }

export interface Integration {
  id: IntegrationId;
  /** As it is written on the button: "Listen on [untitled]". */
  name: string;
  /** Hosts a link Demo may point at (exact host, or any subdomain of it). Empty = any https host (the generic link). */
  hosts: readonly string[];
  /** Paths on those hosts that are a track or a project; a profile page or the home page is not a Demo. */
  path?: RegExp;
  caps: Capabilities;
  /** Switched on in code. A provider that is off is never drawn and never accepted. */
  enabled: boolean;
  /**
   * The embed address for a link, when `caps.embed` is on. Built from the parsed link only (never fetched).
   * No provider has one in this pass.
   */
  embedSrc?: (url: URL) => string | null;
}

const OFF: Capabilities = { signIn: false, catalogue: false, linkDemo: false, embed: false };

export const INTEGRATIONS: readonly Integration[] = [
  // Continue with Spotify and the catalogue search both exist (catalogue keys; sign-in also needs SPOTIFY_LOGIN=1).
  { id: 'spotify', name: 'Spotify', hosts: ['open.spotify.com'], caps: { ...OFF, signIn: true, catalogue: true }, enabled: true },
  // The free iTunes lookup feeds search, previews and release details. MusicKit (sign-in) needs a paid membership: not built.
  { id: 'apple-music', name: 'Apple Music', hosts: ['music.apple.com'], caps: { ...OFF, catalogue: true }, enabled: true },
  // Continue with Discord and remote sessions in the Opus Discord.
  { id: 'discord', name: 'Discord', hosts: ['discord.com'], caps: { ...OFF, signIn: true }, enabled: true },
  // [untitled]: private links to unreleased music. Link only; embedding waits on their confirmation.
  { id: 'untitled', name: '[untitled]', hosts: ['untitled.stream'], path: /^\/(?:library\/)?(?:track|project|playlist|album|t|p|s)\/[A-Za-z0-9_-]{4,}/, caps: { ...OFF, linkDemo: true }, enabled: true },
  { id: 'soundcloud', name: 'SoundCloud', hosts: ['soundcloud.com', 'on.soundcloud.com'], path: /^\/[^/]+\/[^/]+/, caps: { ...OFF, linkDemo: true }, enabled: true },
  // Anything else on https: shown as a plain link with the site's own name.
  { id: 'link', name: 'the web', hosts: [], caps: { ...OFF, linkDemo: true }, enabled: true },
];

export const integration = (id: unknown): Integration | null => INTEGRATIONS.find((p) => p.id === id && p.enabled) ?? null;
export const withCap = (cap: keyof Capabilities) => INTEGRATIONS.filter((p) => p.enabled && p.caps[cap]);
/** May this provider's player be drawn inside Opus? False for every provider in this pass. */
export const canEmbed = (id: unknown) => !!integration(id)?.caps.embed;

const hostIs = (host: string, list: readonly string[]) => list.some((h) => host === h || host.endsWith('.' + h));

/** The longest link we keep. */
export const LINK_MAX = 500;

export type LinkCheck = { ok: true; url: string; provider: IntegrationId; host: string } | { ok: false; error: string };

/**
 * A pasted Demo link, checked without contacting it: https only, a real host name (no IP address, no port, no
 * user name or password), not too long, and when the host is a known provider, a path that is a track or project.
 * Returns the cleaned address (fragment dropped) and which provider it is.
 */
export function parseDemoLink(raw: unknown): LinkCheck {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return { ok: false, error: 'Paste the link first.' };
  if (s.length > LINK_MAX) return { ok: false, error: 'That link is too long.' };
  if (/[\s<>"'`\\]/.test(s)) return { ok: false, error: 'That doesn’t look like a link.' };
  let u: URL;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : 'https://' + s); } catch { return { ok: false, error: 'That doesn’t look like a link.' }; }
  if (u.protocol !== 'https:') return { ok: false, error: 'Use an https link.' };
  if (u.username || u.password) return { ok: false, error: 'Links with a name or password in them aren’t accepted.' };
  if (u.port) return { ok: false, error: 'Use the normal link, without a port.' };
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  if (!/^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host)) return { ok: false, error: 'That doesn’t look like a link.' };
  if (/^(localhost|.*\.local|.*\.internal|.*\.localhost)$/.test(host)) return { ok: false, error: 'That doesn’t look like a link.' };
  u.hash = '';
  const known = INTEGRATIONS.find((p) => p.enabled && p.hosts.length && hostIs(host, p.hosts));
  if (known) {
    if (!known.caps.linkDemo) return { ok: false, error: `${known.name} links can’t be added as a demo. Upload the audio instead.` };
    if (known.path && !known.path.test(u.pathname) && !(known.id === 'soundcloud' && host === 'on.soundcloud.com' && u.pathname.length > 2)) {
      return { ok: false, error: `Use the link to the track on ${known.name}.` };
    }
    return { ok: true, url: u.toString(), provider: known.id, host };
  }
  if (!integration('link')) return { ok: false, error: 'Links aren’t accepted here yet.' };
  return { ok: true, url: u.toString(), provider: 'link', host };
}

/** "Listen on [untitled]" / "Listen on SoundCloud" / "Listen on example.com". */
export function listenName(provider: unknown, url: string): string {
  const p = integration(provider);
  if (p && p.id !== 'link') return p.name;
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return 'the web'; }
}

/**
 * A title from a link's own words, read from the address only (nothing is fetched): the last path part that reads
 * like words, "late-night-idea-v2" to "Late night idea v2". Empty when the address has no words (an id).
 */
export function titleFromLink(url: string): string {
  let u: URL;
  try { u = new URL(url); } catch { return ''; }
  const parts = u.pathname.split('/').filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch { return p; } });
  for (let i = parts.length - 1; i >= 0; i--) {
    const w = parts[i]!.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[-_+]+/g, ' ').replace(/\s+/g, ' ').trim();
    // Ids ("a1B2c3D4e5"), numbers and route words are not titles.
    if (!w || /^\d+$/.test(w) || /^(track|tracks|project|playlist|album|sets|library|t|p|s)$/i.test(w)) continue;
    if (!/\s/.test(w) && /\d/.test(w) && /[a-z]/.test(w) && /[A-Z]/.test(w)) continue;
    if (!/\s/.test(w) && w.length > 14 && /\d/.test(w)) continue;
    return (w[0]!.toUpperCase() + w.slice(1)).slice(0, 80);
  }
  return '';
}
