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
   * Only an address that is already the provider's own embed address is used; a share link is never converted by guessing.
   */
  embedSrc?: (url: URL) => string | null;
  /**
   * A proof of concept: the player is drawn on preview and local builds only (`trial` below), never in production,
   * whatever `caps.embed` says. See docs/untitled-integration.md.
   */
  embedTrial?: boolean;
  /** The embed address itself is what gets stored as the link (a provider with no convertible share link). */
  embedIsLink?: boolean;
  /** The provider's player is kept out of sight and driven by Opus's own player through the provider's documented messages. */
  embedDriven?: boolean;
  /** The frame's height in px (the provider's player decides its own layout inside it). */
  embedHeight?: number;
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
  // Trial: on preview builds a pasted Embed Code (or its /embed/<id> address) is drawn as [untitled]'s own player.
  {
    id: 'untitled', name: '[untitled]', hosts: ['untitled.stream'], path: /^\/(?:library\/)?(?:track|project|playlist|album|t|p|s)\/[A-Za-z0-9_-]{4,}/, caps: { ...OFF, linkDemo: true }, enabled: true,
    embedTrial: true, embedHeight: 352, embedIsLink: true, embedSrc: (u) => untitledEmbed(u),
  },
  // SoundCloud: its documented widget (w.soundcloud.com/player) plays a track or set from its ordinary link.
  // Trial: drawn on preview builds only until Bogo approves it for production (then `caps.embed`).
  {
    id: 'soundcloud', name: 'SoundCloud', hosts: ['soundcloud.com', 'on.soundcloud.com'], path: /^\/[^/]+\/[^/]+/, caps: { ...OFF, linkDemo: true }, enabled: true,
    embedTrial: true, embedHeight: 166, embedDriven: true, embedSrc: (u) => soundcloudEmbed(u),
  },
  // Anything else on https: shown as a plain link with the site's own name.
  { id: 'link', name: 'the web', hosts: [], caps: { ...OFF, linkDemo: true }, enabled: true },
];

export const integration = (id: unknown): Integration | null => INTEGRATIONS.find((p) => p.id === id && p.enabled) ?? null;
export const withCap = (cap: keyof Capabilities) => INTEGRATIONS.filter((p) => p.enabled && p.caps[cap]);
/**
 * May this provider's player be drawn inside Opus? False for every provider in production. `trial` is true only on
 * preview and local builds (`embedTrialOn`), where a provider marked `embedTrial` is drawn as a proof of concept.
 */
export const canEmbed = (id: unknown, trial = false) => { const p = integration(id); return !!p && (p.caps.embed || (trial && !!p.embedTrial)); };
/** The one place that decides a trial is on: any build that is not production. */
export const embedTrialOn = (siteEnv: unknown) => siteEnv === 'preview' || siteEnv === 'development';

/**
 * [untitled]'s embed address, exactly as seen in use on a third-party page (2026-12-15):
 * https://untitled.stream/embed/<id>, the id 12 letters and digits there; 8 to 32 accepted. Query and fragment are dropped.
 */
const UNTITLED_EMBED = /^\/embed\/([A-Za-z0-9]{8,32})\/?$/;
function untitledEmbed(u: URL): string | null {
  if (u.protocol !== 'https:' || u.hostname.toLowerCase() !== 'untitled.stream' || u.port || u.username || u.password) return null;
  const m = UNTITLED_EMBED.exec(u.pathname);
  return m ? 'https://untitled.stream/embed/' + m[1] : null;
}

/**
 * SoundCloud's documented widget for a track or set, built from its ordinary link (a private track's `s-` secret part
 * is kept, so who can hear it stays SoundCloud's decision). Short links (on.soundcloud.com) are not converted: the
 * widget does not take them. Also accepts a widget address this function built, so the page can re-check it.
 */
const SC_PATH = /^\/[A-Za-z0-9_-]{1,80}\/(?:sets\/)?[A-Za-z0-9_-]{1,160}(?:\/s-[A-Za-z0-9]{4,40})?\/?$/;
const SC_NOT_TRACK = /^\/(?:you|discover|stream|search|upload|charts|pages|settings|messages|notifications|people|tags|terms-of-use|jobs|imprint)\//;
function soundcloudEmbed(u: URL, inner = false): string | null {
  if (u.protocol !== 'https:' || u.port || u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  if (host === 'w.soundcloud.com' && !inner) {
    if (u.pathname !== '/player/' && u.pathname !== '/player') return null;
    try { return soundcloudEmbed(new URL(u.searchParams.get('url') ?? ''), true); } catch { return null; }
  }
  if (host !== 'soundcloud.com' && host !== 'www.soundcloud.com' && host !== 'm.soundcloud.com') return null;
  if (!SC_PATH.test(u.pathname) || SC_NOT_TRACK.test(u.pathname)) return null;
  const link = 'https://soundcloud.com' + u.pathname.replace(/\/$/, '');
  return 'https://w.soundcloud.com/player/?url=' + encodeURIComponent(link)
    + '&auto_play=false&hide_related=true&show_comments=false&show_reposts=false&show_teaser=false&visual=false&color=%23111111';
}

/**
 * The address to frame for a stored link, or null (then the link opens on the provider). Rebuilt from the parsed
 * address every time; nothing a member typed reaches the page as markup.
 */
export function embedSrcOf(provider: unknown, url: string, trial = false): string | null {
  const p = integration(provider);
  if (!p?.embedSrc || !canEmbed(p.id, trial)) return null;
  try { return p.embedSrc(new URL(url)); } catch { return null; }
}
/** Is this provider's player driven by Opus's own play button and waveform (with a visible credit and link)? */
export const embedDriven = (provider: unknown) => !!integration(provider)?.embedDriven;
export const embedHeightOf = (provider: unknown) => integration(provider)?.embedHeight ?? 166;

/**
 * A pasted Embed Code: the address of its first iframe, and nothing else from it (attributes, scripts and styles are
 * thrown away). Null when it is not an iframe snippet. The address still has to pass `parseDemoLink` like any link.
 */
export function iframeSrc(raw: string): string | null {
  if (raw.length > 4000 || !/<iframe[\s>]/i.test(raw)) return null;
  const m = /<iframe\b[^>]*?\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(raw);
  const v = (m?.[1] ?? m?.[2] ?? m?.[3] ?? '').replace(/&amp;/g, '&').trim();
  return v || null;
}

const hostIs = (host: string, list: readonly string[]) => list.some((h) => host === h || host.endsWith('.' + h));

/** The longest link we keep. */
export const LINK_MAX = 500;

export type LinkCheck = { ok: true; url: string; provider: IntegrationId; host: string } | { ok: false; error: string };

/**
 * A pasted Demo link, checked without contacting it: https only, a real host name (no IP address, no port, no
 * user name or password), not too long, and when the host is a known provider, a path that is a track or project.
 * Returns the cleaned address (fragment dropped) and which provider it is.
 */
export function parseDemoLink(raw: unknown, opts: { trial?: boolean } = {}): LinkCheck {
  let s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return { ok: false, error: 'Paste the link first.' };
  // Trial builds: a pasted Embed Code is reduced to its address, which must then be a provider's own embed address.
  let fromCode = false;
  if (opts.trial && /<iframe[\s>]/i.test(s)) {
    const src = iframeSrc(s);
    if (!src) return { ok: false, error: 'That embed code has no player address in it.' };
    s = src; fromCode = true;
  }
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
    // A provider's embed address, on a build where its player may be drawn: kept in its clean form.
    const emb = known.embedIsLink && canEmbed(known.id, !!opts.trial) && known.embedSrc ? known.embedSrc(u) : null;
    if (emb) return { ok: true, url: emb, provider: known.id, host };
    if (fromCode) return { ok: false, error: `That isn’t an embed code from ${known.name}.` };
    if (!known.caps.linkDemo) return { ok: false, error: `${known.name} links can’t be added as a demo. Upload the audio instead.` };
    if (known.path && !known.path.test(u.pathname) && !(known.id === 'soundcloud' && host === 'on.soundcloud.com' && u.pathname.length > 2)) {
      return { ok: false, error: `Use the link to the track on ${known.name}.` };
    }
    return { ok: true, url: u.toString(), provider: known.id, host };
  }
  if (fromCode) return { ok: false, error: 'Embed codes from that site can’t be played here. Paste the link instead.' };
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
