/**
 * Opus Collective: the founding community (Bogo 2026-12-31: "Opus is the platform. Opus Collective is the founding
 * community."). The one place its public facts are written down. Birmingham is the city it was founded in, at city
 * level: there is no address here, because there is no headquarters, and none of this comes from anyone's profile.
 */
export const COLLECTIVE = {
  /** The organisation's id in org_memberships. Other organisations will get ids of their own. */
  id: 'opus-collective',
  name: 'Opus Collective',
  href: '/collective',
  line: 'Where creativity connects.',
  /** City level, the same point as the city itself. */
  founded: { city: 'Birmingham', region: 'Alabama', metroId: 'us-al-birmingham', lat: 33.5186, lng: -86.8104 },
} as const;

export interface CollectiveFacts {
  /** Everyone listed on Opus: the same people World lists. */
  members: number;
  /** Countries those members choose to show. */
  countries: number;
  /** Members who show Birmingham as their city: not the same thing as membership. */
  birmingham: number;
  online: number;
  live: number;
}

const n = (v: number, one: string, many: string) => `${v.toLocaleString('en-US')} ${v === 1 ? one : many}`;

/**
 * What is worth saying, in order, as [value, words, link]. A number that says nothing is not said: no zeros, one
 * country is not "countries represented", and one person online is the person reading.
 */
export function factRows(f: CollectiveFacts): { key: string; value: string; label: string; href?: string }[] {
  const rows: { key: string; value: string; label: string; href?: string }[] = [];
  if (f.members > 0) rows.push({ key: 'members', value: f.members.toLocaleString('en-US'), label: f.members === 1 ? 'creative worldwide' : 'creatives worldwide', href: '/world' });
  if (f.countries > 1) rows.push({ key: 'countries', value: f.countries.toLocaleString('en-US'), label: 'countries' });
  if (f.online > 1) rows.push({ key: 'online', value: f.online.toLocaleString('en-US'), label: 'online now' });
  if (f.live > 0) rows.push({ key: 'live', value: f.live.toLocaleString('en-US'), label: f.live === 1 ? 'live Session' : 'live Sessions', href: '/world?show=sessions' });
  return rows;
}

/** One line for the card on the map: "1,204 creatives worldwide · 31 online now". */
export const factLine = (f: CollectiveFacts) =>
  [f.members > 0 ? n(f.members, 'creative worldwide', 'creatives worldwide') : '', f.online > 1 ? `${f.online.toLocaleString('en-US')} online now` : ''].filter(Boolean).join(' · ');

/** Whether World's search or filters are asking for the Collective itself. */
export const asksForCollective = (text: string) => {
  const t = text.trim().toLowerCase().replace(/\s+/g, ' ');
  return t.length >= 4 && ('opus collective'.startsWith(t) || t === 'collective' || t === 'the opus collective');
};
