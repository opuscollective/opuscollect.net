/**
 * Demos: names, limits and the access rules, shared by the pages, the browser scripts and the server.
 * The rules here are pure so they can be tested (tests/demos.test.ts); src/server/demos.ts applies them to every request.
 */
import { esc } from './html.ts';
import { columns, unpackPeaks } from './sound.ts';

/** Demos for real members. Off = no navigation, pages answer 404, the API refuses. The migration gate (`demosReady`) is separate. */
export const DEMOS_ENABLED = true;

/**
 * Conservative early-access limits (Bogo decides; see CLAUDE.md "Demos"). All storage is the uploader's allowance:
 * a contribution counts against the collaborator who uploaded it, not the Demo's owner.
 */
export const DEMO_LIMITS = {
  /** One file. Under the Workers request-body limit (100 MB). A 5-minute 16-bit WAV is about 50 MB; an MP3 bounce about 8. */
  fileBytes: 50 * 1024 * 1024,
  /** Everything one member has uploaded to Demos, theirs and other people's. */
  accountBytes: 500 * 1024 * 1024,
  /** Files in one Demo (versions, project files and contributions together). */
  filesPerDemo: 40,
  /** A file longer than this is not a demo. */
  maxMinutes: 30,
  uploadsPerDay: 30,
  demosPerDay: 10,
  requestsPerDay: 20,
  invitesPerDay: 30,
  notesPerHour: 60,
  collaborators: 20,
  titleMax: 80,
  contextMax: 600,
  noteMax: 1000,
  labelMax: 60,
  /** Bars in a stored waveform. */
  peaks: 160,
} as const;

/** What a Demo needs. Also what a contribution is. Keys are stored; labels are shown. */
export const NEEDS = [
  ['feature', 'Featured artist'], ['production', 'Production'], ['songwriting', 'Songwriting'], ['vocals', 'Vocals'],
  ['instrumentation', 'Instrumentation'], ['engineering', 'Engineering'], ['mixing', 'Mixing'], ['mastering', 'Mastering'],
  ['feedback', 'Feedback'], ['collab', 'General collaboration'],
] as const;
export type NeedKey = (typeof NEEDS)[number][0];
const NEED_LABEL = new Map<string, string>(NEEDS);
export const needLabel = (k: string) => NEED_LABEL.get(k) ?? '';
/** Stored "a,b,c" to known keys, in the catalogue's order, no repeats. */
export const parseNeeds = (v: unknown): NeedKey[] => {
  const set = new Set(Array.isArray(v) ? v.map(String) : String(v ?? '').split(','));
  return NEEDS.map(([k]) => k).filter((k) => set.has(k));
};

/** What a project file is. */
export const FILE_KINDS = [
  ['instrumental', 'Instrumental'], ['acapella', 'Acapella'], ['vocals', 'Vocal recording'], ['stem', 'Stem'],
  ['production', 'Additional production'], ['mix', 'Alternate mix'], ['reference', 'Reference'], ['other', 'Other'],
] as const;
const FILE_KIND_LABEL = new Map<string, string>(FILE_KINDS);
export const fileKindLabel = (k: string) => FILE_KIND_LABEL.get(k) ?? needLabel(k) ?? '';

export type Visibility = 'private' | 'shared' | 'public';
export const VISIBILITY: Record<Visibility, { label: string; line: string }> = {
  private: { label: 'Private', line: 'Only you.' },
  shared: { label: 'Shared', line: 'You and the people you add.' },
  public: { label: 'Public', line: 'Members can find it and listen. Nobody can download unless you add them.' },
};

/** What the owner picks (Bogo 2026-12-14): four audiences, plus the older "people you add" that a Demo with collaborators already has. */
export type Audience = 'public' | 'connections' | 'link' | 'private' | 'people';
export const AUDIENCE: Record<Audience, { label: string; line: string }> = {
  public: { label: 'Public', line: 'Any member can find and hear it. No one downloads unless you allow it.' },
  connections: { label: 'Connections only', line: 'Your connections can hear it. No downloads unless you allow it.' },
  link: { label: 'Private link', line: 'Members with the link can hear it. No downloads unless you allow it.' },
  private: { label: 'Only me', line: 'Only you can hear it.' },
  people: { label: 'People you add', line: 'You and the people you add.' },
};
/** The four a member can choose. */
export const AUDIENCE_CHOICES = ['public', 'connections', 'link', 'private'] as const satisfies readonly Audience[];
export const isAudienceChoice = (v: unknown): v is (typeof AUDIENCE_CHOICES)[number] => AUDIENCE_CHOICES.includes(v as never);
/** Stored visibility + audience to what the member sees. */
export function audienceOf(visibility: Visibility, audience: string | null | undefined): Audience {
  if (visibility === 'public') return 'public';
  if (visibility === 'private') return 'private';
  return audience === 'connections' ? 'connections' : audience === 'link' ? 'link' : 'people';
}
export const isVisibility = (v: unknown): v is Visibility => v === 'private' || v === 'shared' || v === 'public';

/** Audio we accept, by the type the browser reports. The server also checks the file's first bytes (`sniffAudio`). */
export const DEMO_AUDIO: Record<string, string> = {
  'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/m4a': 'm4a', 'audio/aac': 'aac',
  'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav', 'audio/vnd.wave': 'wav', 'audio/flac': 'flac', 'audio/x-flac': 'flac',
  'audio/ogg': 'ogg', 'audio/aiff': 'aiff', 'audio/x-aiff': 'aiff',
};
/** For phones and desktops that report no type: the file's extension. */
export const TYPE_BY_EXT: Record<string, string> = {
  mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', flac: 'audio/flac', ogg: 'audio/ogg', oga: 'audio/ogg', aif: 'audio/aiff', aiff: 'audio/aiff',
};
export const ACCEPT = 'audio/*,.mp3,.m4a,.aac,.wav,.flac,.ogg,.aif,.aiff';

/** Does the start of the file look like the audio it claims to be? `head` is the first 16 bytes. */
export function sniffAudio(head: Uint8Array, ext: string): boolean {
  const s = (o: number, n: number) => String.fromCharCode(...head.slice(o, o + n));
  const mpeg = s(0, 3) === 'ID3' || (head[0] === 0xff && (head[1]! & 0xe0) === 0xe0);
  switch (ext) {
    case 'mp3': case 'aac': return mpeg || s(4, 4) === 'ftyp';
    case 'm4a': return s(4, 4) === 'ftyp';
    case 'wav': return s(0, 4) === 'RIFF' && s(8, 4) === 'WAVE';
    case 'flac': return s(0, 4) === 'fLaC';
    case 'ogg': return s(0, 4) === 'OggS';
    case 'aiff': return s(0, 4) === 'FORM' && s(8, 3) === 'AIF';
    default: return false;
  }
}

// ---------- access ----------

/** Who the viewer is to a Demo. `none` must look exactly like "no such Demo". */
export type DemoRole = 'owner' | 'collab' | 'listener' | 'none';
export interface AccessFacts {
  visibility: Visibility;
  status: 'pending' | 'active' | 'removed';
  isOwner: boolean;
  /** A signed-in member with a confirmed email. */
  member: boolean;
  /** Blocked either way with the owner. */
  blocked: boolean;
  /** Their demo_access row, if any. */
  access: { canDownload: boolean; canContribute: boolean } | null;
  /** Shared Demos only: '' = the people added, 'connections', or 'link'. Missing = ''. */
  audience?: '' | 'connections' | 'link';
  /** The viewer is one of the owner's accepted connections. */
  isConnection?: boolean;
  /** The viewer presented the Demo's private-link token (compared on the server, in constant time). */
  hasLink?: boolean;
}
export interface DemoAccess { role: DemoRole; listen: boolean; download: boolean; contribute: boolean; note: boolean; request: boolean }
const NONE: DemoAccess = { role: 'none', listen: false, download: false, contribute: false, note: false, request: false };

/**
 * The one rule. Private ignores demo_access rows on purpose: making a Demo private again closes it at once, without
 * relying on every row having been removed.
 */
export function demoAccess(f: AccessFacts): DemoAccess {
  if (f.isOwner) return f.status === 'removed' ? { ...NONE, role: 'owner', listen: true, download: true } : { role: 'owner', listen: true, download: true, contribute: true, note: true, request: false };
  if (f.status !== 'active' || !f.member || f.blocked) return NONE;
  if (f.visibility !== 'private' && f.access) return { role: 'collab', listen: true, download: f.access.canDownload, contribute: f.access.canContribute, note: true, request: false };
  const listener = f.visibility === 'public'
    || (f.visibility === 'shared' && ((f.audience === 'connections' && !!f.isConnection) || (f.audience === 'link' && !!f.hasLink)));
  if (listener) return { role: 'listener', listen: true, download: false, contribute: false, note: false, request: true };
  return NONE;
}

export interface FileFacts { role: 'version' | 'file' | 'contribution'; isCurrent: boolean; uploaderIsViewer: boolean; downloadable: boolean; review: string; status: 'pending' | 'active' }
/** May this viewer hear / see this file? */
export function canSeeFile(a: DemoAccess, f: FileFacts): boolean {
  if (f.status !== 'active') return false;
  if (a.role === 'owner') return true;
  if (a.role === 'collab') return f.role !== 'contribution' || f.uploaderIsViewer || f.review === 'accepted';
  if (a.role === 'listener') return f.role === 'version' && f.isCurrent;
  return false;
}
/** May this viewer download the original? Listening never implies it. */
export function canDownloadFile(a: DemoAccess, f: FileFacts): boolean {
  if (!canSeeFile(a, f)) return false;
  if (a.role === 'owner') return true;
  if (a.role === 'collab') return f.uploaderIsViewer || (a.download && f.downloadable);
  return false;
}

// ---------- display ----------

/** "2:07" */
export const clock = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export const sizeLabel = (bytes: number) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(bytes >= 10485760 ? 0 : 1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/** A file's full measurement (2,000 slices of highest, lowest and loudness; src/lib/sound.ts) is kept in the same column as the old 160 numbers, behind this tag. */
export const WAVE_TAG = 'w2:';
/** A submitted full measurement, checked: URL-safe base64 of whole slices, no larger than 2,000 of them. Null when it is anything else. */
export function parseWave(v: unknown): string | null {
  if (typeof v !== 'string' || v.length < 64 || v.length > 8000 || v.length % 4 !== 0 || !/^[A-Za-z0-9_-]+$/.test(v)) return null;
  return unpackPeaks(v).n >= 16 ? v : null;
}
/** The full measurement in a stored value, or null when the file has only the old numbers (or none). */
export const waveOf = (stored: unknown): string | null => (typeof stored === 'string' && stored.startsWith(WAVE_TAG) ? stored.slice(WAVE_TAG.length) : null);

/** Stored or submitted peaks to clean numbers 0..100, or null when there are none worth drawing. */
export function parsePeaks(v: unknown): number[] | null {
  if (typeof v !== 'string' || !v) return null;
  if (v.startsWith(WAVE_TAG)) {
    // The full measurement, at the old resolution for the places that still draw the old player.
    const c = columns(unpackPeaks(v.slice(WAVE_TAG.length)), DEMO_LIMITS.peaks);
    let top = 0;
    for (let i = 0; i < c.n; i++) top = Math.max(top, c.hi[i]!, c.lo[i]!);
    if (!c.n || top <= 0) return null;
    return Array.from({ length: c.n }, (_, i) => Math.round((Math.max(c.hi[i]!, c.lo[i]!) / top) * 100));
  }
  const a = v.split(',').slice(0, 400).map((x) => Math.round(Number(x)));
  if (a.length < 16 || a.some((n) => !Number.isFinite(n) || n < 0 || n > 100)) return null;
  return a;
}

/** The waveform as one SVG path of mirrored bars. Drawn only from measured peaks; with none, the caller shows a plain line. */
export function wavePath(peaks: number[]): string {
  let d = '';
  peaks.forEach((p, i) => { const h = Math.max(2, p) / 2; d += `M${i * 3 + 1} ${(50 - h).toFixed(1)}v${(h * 2).toFixed(1)}`; });
  return d;
}

/**
 * The signature sound card (src/scripts/sound/). The server writes the place and what the card needs; `mountSounds`
 * (src/scripts/sound/mount.ts) builds it. `src` is the Worker's authorised address, exactly as for `playerHtml`.
 */
export interface SoundView {
  id: string; src: string; title: string; by?: string; byHref?: string | null; href?: string | null; art?: string | null; ms: number;
  peaks: number[] | null; wave?: string | null; size: 'post' | 'compact' | 'mini'; meta?: string[]; kind?: string; queue?: string;
}
export function soundHtml(v: SoundView): string {
  const data = { id: v.id, src: v.src, title: v.title, by: v.by ?? '', byHref: v.byHref || undefined, href: v.href || undefined, art: v.art || undefined, ms: v.ms,
    peaks: v.wave ? undefined : v.peaks ?? undefined, wave: v.wave || undefined, meta: v.meta?.filter(Boolean), kind: v.kind };
  return `<div class="snd" data-comp="axis" data-size="${v.size}" data-wave="precision" data-sound="${esc(JSON.stringify(data))}"${v.queue ? ` data-queue="${esc(v.queue)}"` : ''}></div>`;
}

export interface PlayerView { src: string; title: string; by?: string; ms: number; peaks: number[] | null; size?: 'lg' | 'sm'; label?: string }
/** One player. `src` is the Worker's authorised address for the file; the script in src/scripts/demo-player.ts drives it. */
export function playerHtml(p: PlayerView): string {
  const w = p.peaks ? p.peaks.length * 3 : 0;
  const svg = (cls: string) => p.peaks
    ? `<svg class="dp__bars ${cls}" viewBox="0 0 ${w} 100" preserveAspectRatio="none" aria-hidden="true"><path d="${wavePath(p.peaks)}"/></svg>`
    : `<span class="dp__line ${cls}" aria-hidden="true"></span>`;
  return `<div class="dp${p.size ? ` dp--${p.size}` : ''}${p.peaks ? '' : ' dp--flat'}" data-player data-state="idle" data-src="${esc(p.src)}" data-title="${esc(p.title)}" data-by="${esc(p.by ?? '')}" data-ms="${p.ms}">
  <button class="dp__play" type="button" data-play aria-label="Play ${esc(p.label ?? p.title)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="dp__i-play" d="M8 5.500v13l11-6.500z"/><path class="dp__i-pause" d="M7 5h3.500v14H7zM13.500 5H17v14h-3.500z"/></svg><i class="dp__spin" aria-hidden="true"></i></button>
  <div class="dp__wave" data-seek role="slider" tabindex="0" aria-label="Position in ${esc(p.label ?? p.title)}" aria-valuemin="0" aria-valuemax="${Math.round(p.ms / 1000)}" aria-valuenow="0" aria-valuetext="0:00 of ${clock(p.ms)}">${svg('')}<span class="dp__buf" aria-hidden="true"></span><span class="dp__on" data-on>${svg('dp__bars--on')}</span><span class="dp__head" aria-hidden="true"></span><span class="dp__hover" aria-hidden="true"></span></div>
  <span class="dp__time"><b data-cur>0:00</b><span data-tot> / ${clock(p.ms)}</span></span>
  <div class="dp__err" data-err role="alert" hidden><span data-err-t></span><button class="dp__retry" type="button" data-retry>Try again</button></div>
</div>`;
}

/** "3 days ago", for file and note rows. */
export function ago(at: number, t = Date.now()): string {
  const m = Math.max(0, Math.round((t - at) / 60_000));
  if (m < 1) return 'Just now';
  if (m < 60) return `${m}m ago`;
  if (m < 1440) return `${Math.round(m / 60)}h ago`;
  const d = Math.round(m / 1440);
  if (d < 31) return `${d}d ago`;
  return new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

// ---------- the permanent address: /<handle>/demos/<title-words>-<short id> ----------

/** The stable part of a Demo's address: the first 8 characters of its id (new ids are made unique on these, `createDemo`). */
export const SHORT_ID = 8;
export const shortId = (id: string) => id.slice(0, SHORT_ID);
/** "Waiting On You (v2)" to "waiting-on-you-v2". Words only; at most 60 characters, never cut mid-word. */
export function titleSlug(title: string): string {
  const s = title.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (s.length <= 60) return s;
  const cut = s.slice(0, 61);
  return (cut.lastIndexOf('-') > 20 ? cut.slice(0, cut.lastIndexOf('-')) : s.slice(0, 60)).replace(/-+$/, '');
}
/** The last path part: "waiting-on-you-aB3_x9Qz". A title with no words is the short id alone. */
export const demoSlug = (title: string, id: string) => { const w = titleSlug(title); return (w ? w + '-' : '') + shortId(id); };
/** The canonical address. Without a published handle the Demo stays at /demos/<id>. `k` (private-link token) is carried. */
export function demoPath(d: { id: string; title: string; handle: string | null | undefined }, k?: string | null): string {
  const base = d.handle ? `/${d.handle}/demos/${demoSlug(d.title, d.id)}` : `/demos/${d.id}`;
  return k ? base + '?k=' + encodeURIComponent(k) : base;
}
/**
 * What a slug could name, read from its end: every tail that starts at a "-" boundary (or the whole slug) and is no
 * longer than a short id. Ids may themselves contain "-" or "_", so the words before are never trusted; the server
 * looks these up and keeps only a Demo whose short id is exactly that tail (`slugOwns`).
 */
export function slugCandidates(slug: string): { exact: string[]; prefix: string | null } {
  const s = slug.slice(0, 200);
  if (!/^[A-Za-z0-9_-]+$/.test(s)) return { exact: [], prefix: null };
  const exact: string[] = [];
  let prefix: string | null = null;
  for (let n = 1; n <= Math.min(SHORT_ID, s.length); n++) {
    if (n < s.length && s[s.length - n - 1] !== '-') continue;
    const tail = s.slice(-n);
    if (n === SHORT_ID) prefix = tail; else exact.push(tail);
  }
  return { exact, prefix };
}
/** Does this slug end in this Demo's short id, on a boundary? */
export function slugOwns(slug: string, id: string): boolean {
  const t = shortId(id);
  return slug.endsWith(t) && (slug.length === t.length || slug[slug.length - t.length - 1] === '-');
}
/** The words before the short id, to tell apart two old Demos that happen to share one. */
export const slugWords = (slug: string, id: string) => slug.slice(0, Math.max(0, slug.length - shortId(id).length - 1));

// ---------- link previews (off while Opus is private) ----------

/** Link previews for Demo addresses. OFF: while the app is in private early access nothing about a Demo leaves it. */
export const PUBLIC_DEMO_PREVIEWS = false;
export interface DemoPreview { title: string; description: string; image: string | null; url: string }
/**
 * The one source of social metadata for a Demo page. Returns null unless the flag is on AND the Demo is public and
 * live; private, connections-only, private-link and only-me Demos never yield anything (tests/demos.test.ts).
 */
export function demoPreviewMeta(d: { visibility: Visibility; status: string; title: string; ownerName: string; context: string; artwork: string | null; url: string }, on: boolean = PUBLIC_DEMO_PREVIEWS): DemoPreview | null {
  if (!on || d.visibility !== 'public' || d.status !== 'active') return null;
  return { title: `${d.title} · ${d.ownerName}`, description: d.context.slice(0, 160) || `A demo by ${d.ownerName} on Opus.`, image: d.artwork, url: d.url };
}

// ---------- link Demos ----------

export type DemoSource = 'upload' | 'link';
/**
 * A Demo that lives on another service: its artwork (or nothing), and one "Listen on <provider>" button that opens
 * the provider. When the provider allows embedding (none does yet), a slot that becomes a sandboxed frame only when
 * pressed (src/scripts/demo-player.ts). Only drawn for people `demoAccess` lets listen: the address is restricted.
 */
export function linkPlayerHtml(p: { url: string; provider: string; name: string; title: string; embed?: string | null; size?: 'lg' | 'sm' }): string {
  const ext = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>';
  const slot = p.embed ? `<div class="dl__embed" data-embed="${esc(p.embed)}" data-title="${esc(p.title)}" hidden></div>` : '';
  return `<div class="dl${p.size ? ` dl--${p.size}` : ''}" data-link-player data-provider="${esc(p.provider)}">${p.embed
    ? `<button class="btn-app${p.size === 'sm' ? ' btn-app--sm' : ''}" type="button" data-embed-play>Play</button>` : ''}<a class="btn-app${p.size === 'sm' ? ' btn-app--sm' : ''}${p.embed ? ' btn-app--ghost' : ''} dl__go" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer nofollow">${ext}Listen on ${esc(p.name)}</a>${slot}</div>`;
}
/** The artwork's address through the Worker; the same access rule as the audio decides every request. */
export const artSrc = (demoId: string, key: string | null | undefined, k?: string | null) => (key ? `/api/demos/${demoId}/art?v=${encodeURIComponent(key.split('/').pop()!.split('.')[0]!)}${k ? '&k=' + encodeURIComponent(k) : ''}` : null);
export const ART_MAX_BYTES = 3 * 1024 * 1024;
