/** Example Sessions for the playground /lab/sessions-home. Never imported by a product page: nobody and nothing here is real. */
import type { Face, HomeData, HomeRoom } from '@/lib/sessions-home';
import { addDays, localDay, zonedToUtc } from '@/lib/booking-time';

const pic = (k: string) => `/images/placeholders/${k}.jpg`;
const P: Record<string, Face> = {
  me: { name: 'Marlon Reyes', photo: pic('recording-artist'), handle: 'marlon', you: true },
  ines: { name: 'Ines Okafor', photo: pic('vocalist'), handle: 'ines', friend: true, verified: true },
  theo: { name: 'Theo Lindqvist', photo: pic('producer'), handle: 'theo', friend: true },
  dre: { name: 'Dre Halston', photo: pic('mixing-engineer'), handle: 'dre', verified: true },
  noa: { name: 'Noa Whitfield', photo: pic('songwriter'), handle: 'noa', friend: true },
  kai: { name: 'Kai Mercer', photo: pic('dj'), handle: 'kai' },
};
const TZ = 'America/Chicago', MIN = 60_000, H = 60 * MIN;
let n = 0;
const room = (o: Partial<HomeRoom> & { title: string; who: (keyof typeof P)[] }): HomeRoom => {
  const { who, ...r } = o, id = 'x' + ++n;
  return { id, href: '#' + id, note: '', lookingFor: '', state: 'live', startAt: 0, endAt: null, tz: TZ, people: who.map((k, i) => ({ ...P[k]!, ...(i ? {} : { host: true }) })), count: who.length, capacity: 5, remote: true, city: '', cityHref: null, studio: null, private: false, access: 'ask', call: null, away: false, seat: null, waiting: 0, mutual: 0, near: false, fits: false, sound: null, ...r };
};
export const HOME_STATES = [['busy', 'Live, a good night'], ['mine', 'You’re in a Session'], ['public', 'Live, no connections yet'], ['many', 'Live, 54 Sessions'], ['few', 'Live, one room'], ['quiet', 'Nobody live'], ['upcoming', 'Upcoming'], ['clear', 'Nothing planned'], ['past', 'Past'], ['new', 'No past yet']] as const;
export type HomeState = (typeof HOME_STATES)[number][0];

export function labHome(s: HomeState, now: number): HomeData {
  n = 0;
  const today = localDay(now, TZ), at = (d: number, h: number, m = 0) => zonedToUtc(addDays(today, d), h * 60 + m, TZ);
  const base: HomeData = { me: { name: P.me!.name, photo: P.me!.photo, tz: TZ }, rooms: [], past: [], more: null, circle: [], online: [], requests: 0 };
  const live = [
    room({ title: 'Vocals for “Glasshouse”', who: ['ines', 'theo'], count: 3, seat: 'invited', startAt: now - 6 * MIN, note: 'One hook, two verses' }),
    room({ title: 'Late Night Records', who: ['theo', 'noa', 'kai'], count: 4, capacity: 6, startAt: now - 48 * MIN, lookingFor: 'a vocalist', fits: true }),
    room({ title: 'Sunday Writing Room', who: ['noa', 'dre'], count: 2, capacity: 4, startAt: now - 21 * MIN, note: 'Finishing a bridge' }),
    room({ title: 'Mix Notes, Open Desk', who: ['dre', 'kai'], count: 5, capacity: 5, startAt: now - 96 * MIN, mutual: 3, note: 'Bring one song' }),
    room({ title: 'House Loops and Coffee', who: ['kai'], count: 3, capacity: 8, startAt: now - 12 * MIN, lookingFor: 'a keys player' }),
    room({ title: 'Tracking Drums', who: ['kai', 'dre'], count: 2, capacity: 4, startAt: now - 33 * MIN, remote: false, city: 'Birmingham', cityHref: '#', studio: { name: 'Northside Sound', href: '#' }, near: true }),
  ];
  if (s === 'busy') return { ...base, rooms: live };
  const strangers = live.slice(3).concat(room({ title: 'Beat Night', who: ['kai'], count: 4, capacity: 0, startAt: now - 9 * MIN, people: [{ name: 'nightowl', photo: null, handle: '', host: true, guest: true }, { ...P.kai! }], access: 'open' }), room({ title: 'Quiet Mixing', who: ['dre'], count: 3, startAt: now - 55 * MIN, access: 'locked' }));
  if (s === 'public') return { ...base, rooms: strangers };
  if (s === 'many') return { ...base, rooms: [...live, ...Array.from({ length: 48 }, (_, i) => { const w = (['kai', 'dre', 'noa', 'theo'] as const)[i % 4]!; return room({ title: ['Verse Swap', 'Late Mix', 'Sample Dig', 'Hook Writing', 'A Very Long Session Name That Someone Typed On Purpose To See What Happens'][i % 5]! + ' ' + (i + 1), who: [w], count: 1 + (i % 6), capacity: 6, startAt: now - (3 + i * 7) * MIN, remote: i % 9 > 0, city: i % 9 ? '' : 'Birmingham', access: (['open', 'ask', 'locked'] as const)[i % 3]! }); })] };
  if (s === 'mine') return { ...base, rooms: [room({ title: 'Marlon’s Session', who: ['me', 'ines', 'theo', 'noa'], capacity: 6, seat: 'host', waiting: 1, startAt: now - 74 * MIN, note: 'Two R&B records, one hook each', sound: { title: 'Glasshouse', href: '#' } }), ...live.slice(1, 4)] };
  const next = [
    room({ title: 'Hook Night', who: ['me', 'theo'], state: 'soon', seat: 'host', startAt: now + 42 * MIN, lookingFor: 'a second voice' }),
    room({ title: 'Strings for “Glasshouse”', who: ['ines', 'me', 'noa'], state: 'soon', seat: 'in', startAt: at(2, 14), endAt: at(2, 17), remote: false, city: 'Los Angeles', cityHref: '#', studio: { name: 'Cedar Room', href: '#' }, tz: 'America/Los_Angeles' }),
    room({ title: 'First Listen', who: ['noa', 'dre'], state: 'soon', seat: 'invited', startAt: at(3, 19), capacity: 4, private: true }),
    room({ title: 'Producers’ Table', who: ['dre', 'kai'], count: 4, capacity: 10, state: 'soon', startAt: at(5, 18, 30), lookingFor: 'producers with one unfinished beat', mutual: 2 }),
  ];
  if (s === 'few') return { ...base, rooms: [live[2]!, next[0]!] };
  if (s === 'quiet') return { ...base, rooms: [next[0]!], online: [P.ines!, P.theo!, P.noa!].map((p) => ({ name: p.name, photo: p.photo, handle: p.handle })) };
  if (s === 'upcoming') return { ...base, rooms: next, requests: 1 };
  if (s !== 'past') return base;
  const done = (title: string, who: (keyof typeof P)[], days: number, hour: number, mins: number | null, more: Partial<HomeRoom> = {}) => room({ title, who, state: 'ended', seat: who[0] === 'me' ? 'host' : 'in', startAt: at(-days, hour), endAt: mins ? at(-days, hour) + mins * MIN : null, ...more });
  return { ...base, circle: [['ines', 9], ['theo', 6], ['noa', 4], ['dre', 2]].map(([k, c]) => ({ name: P[k as string]!.name, photo: P[k as string]!.photo, href: '#', n: c as number })), more: null,
    past: [done('Marlon’s Session', ['me', 'ines', 'theo', 'noa'], 2, 21, 130, { sound: { title: 'Glasshouse', href: '#' } }), done('Sunday Writing Room', ['noa', 'me'], 6, 15, 85), done('Drum Day', ['theo', 'me', 'kai'], 13, 12, 4 * H / MIN, { remote: false, city: 'Birmingham', cityHref: '#', studio: { name: 'Northside Sound', href: '#' } }), done('Demo Swap', ['ines', 'me', 'dre', 'kai', 'theo'], 38, 20, null)] };
}
