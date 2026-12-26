/**
 * Credits as people read them (docs/credits.md). The database keeps one row per person, role and song (or whole release);
 * nothing here changes a row, it only arranges them:
 *  - a song's own lines: "Produced by Morgan, Stosh";
 *  - a project's people: each once, with everything they did in one sentence;
 *  - everyone: each person once, with where each role applies.
 * A whole-release credit is never shown as a song's credit. Two rows are the same person only when they carry the same Opus
 * member, or, for people who aren't members, the same source identity or exactly the same typed name on this release. A
 * member and a typed name are never joined because they read alike.
 */
import { CREDIT_ROLE_KEYS, roleBy, roleLabel } from '../data/music.ts';
import { creditTrust, type CreditTrust } from './credits.ts';

export interface CreditRow {
  id: string; trackId: string | null; role: string; name: string; status: string; userId: string | null; createdBy: string | null;
  handle: string | null; photoKey: string | null; source?: string | null; sourceId?: string | null; detail?: string | null;
}
export interface SongRow { id: string; position: number; title: string }
export interface CreditName { name: string; handle: string | null; trust: CreditTrust; key: string }
export interface CreditLine { by: string; people: CreditName[] }
export interface PersonRole { role: string; label: string; whole: boolean; songs: SongRow[]; trust: CreditTrust; ids: string[] }
export interface PersonCredits { key: string; name: string; userId: string | null; handle: string | null; photoKey: string | null; trust: CreditTrust; roles: PersonRole[] }

const RANK = new Map<string, number>(CREDIT_ROLE_KEYS.map((k, i) => [k as string, i]));
const rank = (role: string) => RANK.get(role) ?? 999;
/** How sure a standing is. One word for several credits always says the least sure of them. */
const SURE: Record<CreditTrust, number> = { confirmed: 4, self: 3, pending: 2, imported: 1, listed: 0 };
export const tidyName = (s: string) => s.trim().replace(/\s+/g, ' ');
export const personKey = (c: Pick<CreditRow, 'userId' | 'name'>) => (c.userId ? 'u:' + c.userId : 'n:' + tidyName(c.name).toLowerCase());

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** One scope's credits (a song's, or a single's) as short lines in reading order. */
export function creditLines(rows: CreditRow[]): CreditLine[] {
  const lines = new Map<string, { by: string; at: number; people: Map<string, CreditName> }>();
  for (const c of rows) {
    if (c.status === 'declined') continue;
    const what = c.role === 'instrumentalist' && c.detail ? tidyName(c.detail) : '';
    const by = what ? capital(what) + ' by' : roleBy(c.role), l = lines.get(by) ?? { by, at: rank(c.role), people: new Map() };
    const key = personKey(c);
    if (!l.people.has(key)) l.people.set(key, { name: c.name, handle: c.status === 'confirmed' ? c.handle : null, trust: creditTrust(c), key });
    lines.set(by, l);
  }
  return [...lines.values()].sort((a, b) => a.at - b.at || a.by.localeCompare(b.by)).map((l) => ({ by: l.by, people: [...l.people.values()] }));
}

/** Everyone credited, each once: artists first, then whoever did the most. */
export function byPerson(rows: CreditRow[], songs: SongRow[]): PersonCredits[] {
  const at = new Map(songs.map((s) => [s.id, s])), people = new Map<string, PersonCredits & { n: number; map: Map<string, PersonRole> }>();
  rows.forEach((c, n) => {
    if (c.status === 'declined' || (c.trackId && !at.has(c.trackId))) return;
    const key = personKey(c), trust = creditTrust(c);
    let p = people.get(key);
    if (!p) { p = { key, name: c.name, userId: c.userId, handle: null, photoKey: null, trust, roles: [], n, map: new Map() }; people.set(key, p); }
    if (c.status === 'confirmed' && c.handle && !p.handle) { p.handle = c.handle; p.photoKey = c.photoKey; }
    if (SURE[trust] < SURE[p.trust]) p.trust = trust;
    // A role on the whole release and the same role on songs are two statements (one may be waiting for a yes).
    const place = c.role + (c.trackId ? '' : '*');
    let r = p.map.get(place);
    if (!r) { r = { role: c.role, label: roleLabel(c.role), whole: false, songs: [], trust, ids: [] }; p.map.set(place, r); }
    r.ids.push(c.id);
    if (SURE[trust] < SURE[r.trust]) r.trust = trust;
    if (!c.trackId) r.whole = true; else r.songs.push(at.get(c.trackId)!);
  });
  const lead = (p: { roles: PersonRole[] }) => (p.roles.some((r) => r.role === 'primary-artist') ? 0 : p.roles.some((r) => r.role === 'featured-artist') ? 1 : 2);
  return [...people.values()].map(({ map, n, ...p }) => {
    const roles = [...map.values()].sort((a, b) => rank(a.role) - rank(b.role));
    roles.forEach((r) => r.songs.sort((a, b) => a.position - b.position));
    return { n, p: { ...p, roles } };
  }).sort((a, b) => lead(a.p) - lead(b.p) || b.p.roles.length - a.p.roles.length || rank(a.p.roles[0]!.role) - rank(b.p.roles[0]!.role) || a.n - b.n).map((x) => x.p);
}

const list = (words: string[]) => (words.length > 2 ? words.slice(0, -1).join(', ') + ' and ' + words[words.length - 1] : words.join(' and '));

/** Several roles as one readable sentence: "Primary artist, songwriter, recording, mixing and mastering engineer". */
export function roleSentence(roles: string[]): string {
  const known = [...new Set(roles)].sort((a, b) => rank(a) - rank(b)), eng = known.filter((r) => /-engineer$/.test(r) && r !== 'assistant-engineer');
  const out: string[] = [];
  for (const r of known) {
    if (eng.length > 1 && eng.includes(r)) { if (r === eng[0]) out.push(list(eng.map((x) => x.replace(/-engineer$/, ''))) + ' engineer'); continue; }
    out.push(r === 'a-and-r' ? 'A&R' : roleLabel(r).toLowerCase());
  }
  return capital(out.join(', '));
}

/** Where a role applies, in a few words: "Entire release", a song's name, "Songs 1–3 and 7". */
export function scopeText(r: Pick<PersonRole, 'whole' | 'songs'>, total: number): string {
  if (r.whole) return total > 1 ? 'Entire release' : '';
  const s = r.songs;
  if (!s.length || total < 2) return '';
  if (s.length === total) return 'Every song';
  if (s.length <= 2) return s.map((x) => x.title).join(' and ');
  const runs: string[] = [];
  for (let i = 0; i < s.length; i++) {
    let j = i;
    while (s[j + 1]?.position === s[j]!.position + 1) j++;
    if (j - i >= 2) runs.push(s[i]!.position + '–' + s[j]!.position); else for (let k = i; k <= j; k++) runs.push(String(s[k]!.position));
    i = j;
  }
  return 'Songs ' + list(runs);
}

/** Roles that share a scope read together: "Producer, mixing engineer · Songs 1–3". */
export function roleScopes(p: Pick<PersonCredits, 'roles'>, total: number): { what: string; where: string }[] {
  const m = new Map<string, string[]>();
  for (const r of p.roles) { const w = scopeText(r, total); m.set(w, [...(m.get(w) ?? []), r.role]); }
  return [...m].map(([where, roles]) => ({ what: roleSentence(roles), where }));
}

/** "Producer on Amazing and Neverland": what one request asks a member to confirm. */
export function askText(p: Pick<PersonCredits, 'roles'>, total: number): string {
  return roleScopes(p, total).map((x) => x.what + (x.where && x.where !== 'Entire release' ? ' on ' + x.where.replace(/^(Songs|Every)/, (w) => w.toLowerCase()) : '')).join('; ');
}

