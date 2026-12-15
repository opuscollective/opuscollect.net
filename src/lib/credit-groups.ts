/**
 * Credits as people read them (Bogo 2026-12-15: "someone should be able to open a release and discover everyone
 * responsible for bringing it to life"). The database keeps one row per person, role and track (or the whole
 * release); nothing here changes or drops a row. This only arranges them:
 *  - by person: each contributor once, their roles gathered under the kind of contribution;
 *  - by role: each role once, the people who did it beside it;
 *  - by track: what was credited on that track specifically. A whole-release credit is never copied onto its tracks.
 *
 * Two contributors are the same person only when the rows carry the same Opus member, or, for people who are not
 * members, exactly the same typed name on this release. A member and a typed name are never joined by their names.
 */
import { CREDIT_GROUPS, CREDIT_GROUP_KEYS, CREDIT_ROLE_KEYS, roleGroup, roleLabel, type CreditGroup } from '../data/music.ts';
import { creditTrust, type CreditTrust } from './credits.ts';

export interface CreditRow {
  id: string; trackId: string | null; role: string; name: string; status: string;
  userId: string | null; createdBy: string | null; handle: string | null; photoKey: string | null;
}
export interface TrackRow { id: string; position: number; title: string }

/** Where a role applies: the whole release, or the tracks named. */
export interface RoleScope { whole: boolean; tracks: TrackRow[] }
export interface PersonRole { role: string; label: string; group: CreditGroup; scope: RoleScope; trust: CreditTrust; ids: string[] }
export interface PersonCredits {
  key: string; name: string;
  /** Set only for a member with a confirmed credit and a published profile: the one case a name is a link. */
  handle: string | null; photoKey: string | null; userId: string | null;
  /** The least certain standing among their credits here, so one tag never overstates any of them. */
  trust: CreditTrust; mixedTrust: boolean;
  groups: { key: CreditGroup; label: string; roles: PersonRole[] }[];
  roles: PersonRole[];
}
export interface RoleCredits { role: string; label: string; group: CreditGroup; people: { person: PersonCredits; scope: RoleScope; trust: CreditTrust }[] }

const ROLE_RANK = new Map<string, number>(CREDIT_ROLE_KEYS.map((k, i) => [k as string, i]));
const rank = (role: string) => ROLE_RANK.get(role) ?? 999;
const TRUST_RANK: Record<CreditTrust, number> = { confirmed: 3, self: 2, pending: 1, listed: 0 };

export const personKey = (c: Pick<CreditRow, 'userId' | 'name'>) => (c.userId ? 'u:' + c.userId : 'n:' + c.name.trim().replace(/\s+/g, ' ').toLowerCase());

/** Everyone credited, each once. Declined credits are left out. Artists lead, then whoever did the most. */
export function byPerson(credits: CreditRow[], tracks: TrackRow[]): PersonCredits[] {
  const trackOf = new Map(tracks.map((t) => [t.id, t]));
  const people = new Map<string, PersonCredits & { first: number; map: Map<string, PersonRole> }>();
  credits.forEach((c, i) => {
    if (c.status === 'declined') return;
    if (c.trackId && !trackOf.has(c.trackId)) return;
    const key = personKey(c);
    let p = people.get(key);
    if (!p) { p = { key, name: c.name, handle: null, photoKey: null, userId: c.userId, trust: 'confirmed', mixedTrust: false, groups: [], roles: [], first: i, map: new Map() }; people.set(key, p); }
    if (c.status === 'confirmed' && c.handle && !p.handle) { p.handle = c.handle; p.photoKey = c.photoKey; p.name = c.name; }
    const trust = creditTrust(c);
    let r = p.map.get(c.role);
    if (!r) { r = { role: c.role, label: roleLabel(c.role), group: roleGroup(c.role), scope: { whole: false, tracks: [] }, trust, ids: [] }; p.map.set(c.role, r); }
    r.ids.push(c.id);
    if (TRUST_RANK[trust] < TRUST_RANK[r.trust]) r.trust = trust;
    if (!c.trackId) r.scope.whole = true;
    else if (!r.scope.tracks.some((t) => t.id === c.trackId)) r.scope.tracks.push(trackOf.get(c.trackId)!);
  });
  const out = [...people.values()].map((p) => {
    const roles = [...p.map.values()].sort((a, b) => rank(a.role) - rank(b.role) || a.label.localeCompare(b.label));
    for (const r of roles) r.scope.tracks.sort((a, b) => a.position - b.position);
    const trusts = new Set(roles.map((r) => r.trust));
    const trust = roles.reduce<CreditTrust>((m, r) => (TRUST_RANK[r.trust] < TRUST_RANK[m] ? r.trust : m), 'confirmed');
    const groups = CREDIT_GROUP_KEYS.map((g) => ({ key: g, label: CREDIT_GROUPS[g], roles: roles.filter((r) => r.group === g) })).filter((g) => g.roles.length);
    return { key: p.key, name: p.name, handle: p.handle, photoKey: p.photoKey, userId: p.userId, trust, mixedTrust: trusts.size > 1, groups, roles, first: p.first };
  });
  const lead = (p: PersonCredits) => (p.roles.some((r) => r.role === 'primary-artist') ? 0 : p.roles.some((r) => r.role === 'featured-artist') ? 1 : 2);
  out.sort((a, b) => lead(a) - lead(b) || b.roles.length - a.roles.length || rank(a.roles[0]!.role) - rank(b.roles[0]!.role) || a.first - b.first);
  return out.map(({ first: _first, ...p }) => p);
}

/** Every role once, in reading order, with who did it and where. */
export function byRole(people: PersonCredits[]): { key: CreditGroup; label: string; roles: RoleCredits[] }[] {
  const roles = new Map<string, RoleCredits>();
  for (const person of people) for (const r of person.roles) {
    const cur = roles.get(r.role) ?? { role: r.role, label: r.label, group: r.group, people: [] };
    cur.people.push({ person, scope: r.scope, trust: r.trust });
    roles.set(r.role, cur);
  }
  const list = [...roles.values()].sort((a, b) => rank(a.role) - rank(b.role) || a.label.localeCompare(b.label));
  return CREDIT_GROUP_KEYS.map((g) => ({ key: g, label: CREDIT_GROUPS[g], roles: list.filter((r) => r.group === g) })).filter((g) => g.roles.length);
}

/** What was credited on one track specifically: people, each once, with their roles on it. Whole-release credits are not repeated here. */
export function forTrack(people: PersonCredits[], trackId: string): { person: PersonCredits; roles: PersonRole[] }[] {
  return people.map((person) => ({ person, roles: person.roles.filter((r) => r.scope.tracks.some((t) => t.id === trackId)) })).filter((x) => x.roles.length);
}

/**
 * Where a role applies, in a few words. Nothing for the whole release; "Neverland" or "Neverland and Amazing" for one
 * or two tracks; "Tracks 2, 4 and 7" (runs folded: "Tracks 1–3 and 7") beyond that. On a release with no tracklist on
 * Opus there is nothing to tell apart, so nothing is said.
 */
export function scopeLine(scope: RoleScope, totalTracks: number): string {
  if (scope.whole || !scope.tracks.length || totalTracks < 2) return '';
  const t = scope.tracks;
  if (t.length === totalTracks) return 'Every track';
  if (t.length === 1) return t[0]!.title;
  if (t.length === 2) return t[0]!.title + ' and ' + t[1]!.title;
  const runs: string[] = [];
  for (let i = 0; i < t.length; i++) {
    let j = i;
    while (j + 1 < t.length && t[j + 1]!.position === t[j]!.position + 1) j++;
    runs.push(j - i >= 2 ? t[i]!.position + '–' + t[j]!.position : j > i ? t[i]!.position + ', ' + t[j]!.position : String(t[i]!.position));
    i = j;
  }
  return 'Tracks ' + (runs.length > 1 ? runs.slice(0, -1).join(', ') + ' and ' + runs[runs.length - 1] : runs[0]);
}

/**
 * Typed names that read the same as a member credited on the same release. Never joined automatically: the owner is
 * asked whether they are the same person (linkName in src/server/releases.ts).
 */
export function sameNamePairs(people: PersonCredits[]): { typed: PersonCredits; member: PersonCredits }[] {
  const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
  const out: { typed: PersonCredits; member: PersonCredits }[] = [];
  for (const typed of people) {
    if (typed.userId) continue;
    const members = people.filter((m) => m.userId && m.handle && norm(m.name) === norm(typed.name));
    if (members.length === 1) out.push({ typed, member: members[0]! });
  }
  return out;
}
