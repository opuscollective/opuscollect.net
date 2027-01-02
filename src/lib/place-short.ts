/**
 * How a member's place reads on their profile (Bogo 2026-12-03): in the US "we go by our state", so a US city is
 * "Birmingham, Alabama" with no country; anywhere else keeps the usual label. A small flag sits beside it.
 * The member's visibility choice (city, area, region, hidden) is honoured exactly as `visibleLabel` does.
 */
import { PLACE_BY_ID, visibleLabel } from '../data/places.ts';

const US: Record<string, string> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'D.C.', FL: 'Florida',
  GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland',
  MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire',
  NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania',
  RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington',
  WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming', PR: 'Puerto Rico',
};

/** "Alabama" for AL; anything that isn't a US state code as it is. */
export const regionName = (r: string, country = 'US') => (country.toUpperCase() === 'US' ? US[r.toUpperCase()] ?? r : r);

/** The country's flag as two regional-indicator letters; '' when the code isn't two letters. */
export const flagOf = (country: string | null | undefined): string =>
  country && /^[A-Za-z]{2}$/.test(country) ? String.fromCodePoint(...[...country.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) : '';

export type Vis = 'city' | 'metro' | 'region' | 'hidden';

/** "Birmingham, Alabama" for the US, the usual label elsewhere, '' when hidden or unknown. */
export function shortWhere(placeId: string | null | undefined, vis: Vis = 'city'): { label: string; flag: string } {
  const p = placeId ? PLACE_BY_ID.get(placeId) : undefined;
  if (!p || vis === 'hidden') return { label: '', flag: '' };
  const metro = PLACE_BY_ID.get(p.metroId) ?? p;
  const flag = flagOf(metro.country);
  if (metro.country.toUpperCase() !== 'US') return { label: visibleLabel(placeId, vis), flag };
  const state = (r?: string) => (r ? (US[r.toUpperCase()] ?? r) : '');
  if (vis === 'region') return { label: state(metro.region) || metro.countryName, flag };
  const at = vis === 'metro' && p.kind === 'locality' ? { name: `${metro.name} area`, region: metro.region } : p;
  return { label: [at.name, state(at.region)].filter(Boolean).join(', '), flag };
}
