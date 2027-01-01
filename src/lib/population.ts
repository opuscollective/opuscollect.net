/**
 * Opus Population: how many creatives are on Opus, in a city and in the whole world. Not how many people live there.
 * Called "Opus Population" where there is room and "Opus Pop." where there isn't. The counting itself is one query in
 * src/server/population.ts; these are the rules that need no database. Pure, `tests/population.test.ts`.
 */
export const POP_LABEL = 'Opus Population';
export const POP_SHORT = 'Opus Pop.';

export interface CityPop { id: string; name: string; region?: string; countryName: string; lat: number; lng: number; n: number }
/** `world` counts every listed member once. `cities` holds only members whose city is open to everyone, so it can add up to less. */
export interface Population { world: number; cities: CityPop[] }
/** What a new member is shown. `grew` is true only in the answer to the request that added them: a reload shows the same numbers, still. */
export interface Arrival { grew: boolean; world: number; city: CityPop | null; first: boolean }

export const num = (n: number) => Math.max(0, Math.round(n)).toLocaleString('en-US');

/** Where a counter starts: one fewer when this member was just added, otherwise where it already stands. */
export const from = (n: number, grew: boolean) => (grew ? Math.max(0, n - 1) : n);

/** "Birmingham just grew by one.", or what a first member is told. Said only about a city that is shown with their name. */
export function cityWords(a: Arrival): { title: string; line: string } | null {
  if (!a.city || a.city.n < 1) return null;
  const c = a.city.name;
  if (a.first) return { title: 'It starts with you.', line: `You’re the first creative to represent ${c} on Opus.` };
  return { title: a.grew ? `${c} just grew by one.` : `You’re part of ${c}.`, line: 'Bring your people. Build your scene.' };
}
/** "Alabama, United States": the region and country under a city's name. */
export const placeLine = (p: { region?: string; countryName: string }, regionName: (r: string) => string = (r) => r) => [p.region && regionName(p.region), p.countryName].filter(Boolean).join(', ');

/**
 * A number that rolls to its value: each digit is a column of ten, and only the columns that change move. What a screen
 * reader hears is the number itself. Digits are all one width (tabular), so nothing beside it shifts.
 */
export function rollHtml(n: number): string {
  const digits = [...num(n)].map((c) => (/\d/.test(c) ? `<span class="roll__d"><span class="roll__s" style="--at:${c}">${'0123456789'.split('').map((x) => `<i>${x}</i>`).join('')}<i>0</i></span></span>` : `<span class="roll__c">${c}</span>`)).join('');
  return `<span class="roll" data-n="${Math.round(n)}"><span class="sr-only">${num(n)}</span><span class="roll__v" aria-hidden="true">${digits}</span></span>`;
}
