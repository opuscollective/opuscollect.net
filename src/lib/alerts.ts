/**
 * Alerts about connections (Bogo 2027-01-01). Pure rules, no network (tests/alerts.test.ts).
 *
 * Two kinds of telling, never confused:
 * - an **alert** is for now: a small pane that comes and goes ("JimmyL is online"). It is never kept, because by the
 *   time someone reads a list it would be untrue.
 * - a **notification** is for what is still there tomorrow (a post, a release, a Session on a date). It goes into the
 *   one notification list (notify.ts) and never interrupts.
 * Nothing here uses the browser's own notifications or asks permission for them.
 */
export const ALERT_KINDS = ['online', 'session', 'available', 'scheduled', 'post', 'release'] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];
export const isAlertKind = (v: unknown): v is AlertKind => typeof v === 'string' && (ALERT_KINDS as readonly string[]).includes(v);
/** Told in the moment, or kept in Notifications. */
export const isNow = (k: AlertKind): boolean => k === 'online' || k === 'session' || k === 'available';
export const ALERT_WORDS: Record<AlertKind, { label: string; hint: string }> = {
  online: { label: 'Comes online', hint: 'An alert while you’re on Opus.' },
  session: { label: 'Starts a session', hint: 'An alert while you’re on Opus. Public sessions only.' },
  available: { label: 'Is available to collaborate', hint: 'An alert while you’re on Opus.' },
  scheduled: { label: 'Schedules a session', hint: 'In Notifications.' },
  post: { label: 'Posts', hint: 'In Notifications.' },
  release: { label: 'Releases new work', hint: 'In Notifications.' },
};
export type Choice = boolean | null;
export type Prefs = Partial<Record<AlertKind, Choice>>;
/** Until someone chooses: a live Session from a connection is worth a moment; everything else waits to be asked for. */
export const DEFAULTS: Record<AlertKind, boolean> = { online: false, session: true, available: false, scheduled: false, post: false, release: false };

/**
 * Does this member want to hear this about this person? Their choice for the person, then their own defaults, then
 * Opus's. Coming online is the exception: only ever a choice made for that one person.
 */
export function wants(kind: AlertKind, person: Prefs | null | undefined, own: Prefs | null | undefined): boolean {
  const p = person?.[kind];
  if (p != null) return p;
  if (kind === 'online') return false;
  return own?.[kind] ?? DEFAULTS[kind];
}
/** What a member sent, made safe: known kinds, each yes, no or "not chosen". `online` can't be a default. */
export function cleanPrefs(v: unknown, forAll: boolean): Prefs {
  const out: Prefs = {};
  if (!v || typeof v !== 'object') return out;
  for (const k of ALERT_KINDS) {
    if (forAll && k === 'online') continue;
    const x = (v as Record<string, unknown>)[k];
    if (typeof x === 'boolean' || x === null) out[k] = x;
  }
  return out;
}

/** Away this long before a return is news. Shorter gaps are a reload, a lift, a lost connection or another device. */
export const ABSENCE_MS = 30 * 60_000;
/** How long after saying something about someone Opus stays quiet about it. */
export const COOLDOWN: Record<AlertKind, number> = { online: 2 * 3_600_000, session: 20 * 60_000, available: 4 * 3_600_000, scheduled: 10 * 60_000, post: 30 * 60_000, release: 6 * 3_600_000 };
/** Opus untouched this long, with nothing else true: Away rather than Online. */
export const AWAY_AFTER_MS = 12 * 60_000;
/** "Until I turn it off", for Do Not Disturb and for a status. */
export const OPEN_MS = 365 * 24 * 3_600_000;
export const isOpenEnded = (until: number, now: number): boolean => until - now > OPEN_MS / 2;

export interface AlertEvent {
  id: string; type: 'online' | 'session' | 'available' | 'invite';
  who: { name: string; handle: string; photo: string | null };
  /** The Session it is about. */
  session?: { id: string; title: string; people: number; capacity: number };
  /** The live Session the person being told hosts, so they can invite. */
  hosting?: string;
}
/** What is on screen: one event, or several people said at once. */
export interface AlertCard { id: string; /** One id per person, in step with `who`. */ ids: string[]; type: AlertEvent['type']; who: AlertEvent['who'][]; session?: AlertEvent['session']; hosting?: string; at: number }

/** An alert nobody has looked at yet is worth nothing after this long. */
export const STALE_MS = 60_000;
export const SHOW_MS = 7_000;
/**
 * Add one to what is waiting. The same event is never there twice; people arriving together are one sentence; an
 * invitation goes first, since it is the only one addressed to this person.
 */
export function enqueue(waiting: AlertCard[], e: AlertEvent, now: number): AlertCard[] {
  const live = waiting.filter((c) => now - c.at < STALE_MS);
  if (live.some((c) => c.ids.includes(e.id) || (c.type === e.type && c.who.some((w) => w.handle === e.who.handle) && c.session?.id === e.session?.id))) return live;
  const card: AlertCard = { id: e.id, ids: [e.id], type: e.type, who: [e.who], session: e.session, hosting: e.hosting, at: now };
  if (e.type === 'invite') return [card, ...live];
  if (e.type === 'online' || e.type === 'available') {
    const same = live.findIndex((c) => c.type === e.type);
    if (same >= 0) return live.map((c, i) => (i === same ? { ...c, ids: [...c.ids, e.id], who: [...c.who, e.who] } : c));
  }
  return [...live, card].slice(0, 4);
}

const names = (w: { name: string }[]): string => (w.length === 1 ? w[0]!.name : w.length === 2 ? w[0]!.name + ' and ' + w[1]!.name : w[0]!.name + ' and ' + (w.length - 1) + ' others');
export function alertWords(c: AlertCard): { line: string; sub: string } {
  const be = c.who.length > 1 ? 'are' : 'is', n = names(c.who);
  if (c.type === 'online') return { line: n + ' ' + be + ' online', sub: '' };
  if (c.type === 'available') return { line: n + ' ' + be + ' available to collaborate', sub: '' };
  const s = c.session!;
  return { line: n + (c.type === 'invite' ? ' invited you to a session' : ' started a session'), sub: s.title + (s.capacity ? ' · ' + s.people + ' of ' + s.capacity : '') };
}
