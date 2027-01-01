/**
 * Example people for previewing Online (Bogo 2026-12-23: "Use isolated preview fixtures where necessary to
 * demonstrate populated states"). Preview and local builds only: `onlineFixture` answers null on production, so
 * nothing here can reach the live site. Every person is marked `sample` and their buttons are inert and say so
 * when pressed; the row itself carries no label (Bogo 2026-12-23: "Remove all preview-specific labels"). The pictures are the repo's labelled placeholder photographs.
 */
import { UNKNOWN_LINE, compose, composeAway, sortOnline, type OnlinePerson, type StatusDoc } from '../../lib/online.ts';

const P = '/images/placeholders/';
const st = (k: StatusDoc['k'], t = ''): StatusDoc => ({ k, t, at: 0, until: Number.MAX_SAFE_INTEGER });
const base = (i: number, name: string, photo: string) => ({ pid: 'example-' + i, handle: '', name, photo: P + photo, verified: i === 1 });

const MANY: OnlinePerson[] = [
  compose(base(1, 'Dre Halston', 'producer.jpg'), { session: { id: 'example', title: 'Late Night Recording', hosting: true, people: 3, private: false, locked: false }, status: null, listening: null }),
  compose(base(2, 'Maya Okafor', 'vocalist.jpg'), { session: { id: 'example', title: 'Late Night Recording', hosting: false, people: 3, private: false, locked: false }, status: null, listening: null }),
  compose(base(3, 'Jules Tran', 'songwriter.jpg'), { session: null, status: st('available'), listening: null }),
  compose(base(4, 'Kira Bell', 'mixing-engineer.jpg'), { session: null, status: st('mixing'), listening: null }),
  compose(base(5, 'Theo Marsh', 'dj.jpg'), { session: null, status: null, listening: { href: '', title: 'Scenic', by: 'Bogo', cover: '/images/scenic-cover.jpg', src: '', ms: 0 } }),
  compose(base(6, 'Ana Reyes', 'recording-artist.jpg'), { session: null, status: st('custom', 'Finishing the EP'), listening: null }),
  compose(base(7, 'Sam Whitfield', 'producer.jpg'), { session: { id: '', title: '', hosting: false, people: 0, private: true, locked: false }, status: null, listening: null }),
  compose(base(8, 'Noor Haddad', 'vocalist.jpg'), { session: null, status: st('writing'), listening: null }),
  compose(base(9, 'Eli Brooks', 'songwriter.jpg'), { session: null, status: null, listening: null }),
  compose(base(10, 'Priya Nair', 'mixing-engineer.jpg'), { session: null, status: null, listening: null }),
  compose(base(11, 'Marcus Lee', 'dj.jpg'), { session: null, status: st('designing'), listening: null }),
  compose(base(12, 'Cora James', 'recording-artist.jpg'), { session: null, status: null, listening: null }),
].map((p) => ({ ...p, sample: true }));

export type OnlineFixture = 'many' | 'one' | 'none';
/** The example people for `?online=many|one|none`, or null when this build may not show examples (production) or none was asked. */
export function onlineFixture(siteEnv: string | undefined, asked: string | null): OnlinePerson[] | null {
  if (siteEnv !== 'preview' && siteEnv !== 'development') return null;
  if (asked === 'many') return sortOnline(MANY);
  if (asked === 'one') return [MANY[3]!];
  if (asked === 'none') return [];
  return null;
}

/** Whole states of the section, for /lab/people. `away` and `unknown` are what `onlineNow` would answer. */
export const PEOPLE_STATES = [
  ['new', 'No connections'], ['one', 'One online'], ['offline', 'Five, all offline'], ['ten', 'Ten, mixed'], ['fifty', 'Fifty'],
  ['live', 'Several live Sessions'], ['discord', 'Discord connected'], ['nodiscord', 'Discord not connected'], ['unavailable', 'Presence unavailable'],
] as const;
export interface PeopleFixture { people: OnlinePerson[]; away: OnlinePerson[]; total: number; unknown: boolean }
const MIN = 60_000, H = 60 * MIN;
const NAMES = 'Remi Cole,Tasha Boyd,Leo Park,Imani West,Owen Pryce,Dani Cruz,Felix Amari,Rosa Lind,Kofi Mensah,Hana Ito,Cal Rivers,Nia Fox,Bram Visser,Zuri Hale,Luca Conti,Edie Shaw,Omar Reyes,Wren Adler,Joss Kane,Mila Petrov,Ty Barnes,Ines Roche,Aki Mori,Cleo Banks,Finn Doyle,Sade Obi,Max Orton,Lena Kraus,Dev Shah,Gia Romano,Pax Miller,Yara Said,Ned Lowe,Bea Lund,Rafe Stone,Opal Grey,Vic Lane,Una Walsh'.split(',');
const FACES = ['producer.jpg', 'dj.jpg', 'vocalist.jpg', 'mixing-engineer.jpg', 'recording-artist.jpg', 'songwriter.jpg'];
export function peopleFixture(siteEnv: string | undefined, asked: string | null): PeopleFixture | null {
  if (siteEnv !== 'preview' && siteEnv !== 'development') return null;
  const T = 1_800_000_000_000;
  const gone = (n: number, ages: (number | null)[]) => Array.from({ length: n }, (_, i) => ({ ...composeAway({ ...base(100 + i, NAMES[i]!, FACES[i % 6]!), ...(i % 7 === 5 ? { photo: null } : {}) }, ages[i] ? T - ages[i]! : null, T), sample: true }));
  const make = (people: OnlinePerson[], away: OnlinePerson[] = [], unknown = false): PeopleFixture => ({ people: sortOnline(people), away: unknown ? away.map((p) => ({ ...p, long: UNKNOWN_LINE })) : away, total: people.length, unknown });
  const pick = (...n: number[]) => n.map((i) => MANY[i]!);
  const room = (p: OnlinePerson, title: string, hosting: boolean, people: number): OnlinePerson => ({ ...compose(p, { session: { id: 'example', title, hosting, people, private: false, locked: false }, status: null, listening: null }), sample: true });
  switch (asked) {
    case 'many': return make(MANY, gone(6, [25 * MIN, 3 * H, 9 * H, 30 * H, null, null]));
    case 'new': case 'none': return make([]);
    case 'one': return make(pick(3));
    case 'offline': return make([], gone(5, [15 * MIN, 4 * H, 26 * H, null, null]));
    case 'ten': return make(pick(0, 2, 3, 8), gone(6, [20 * MIN, 2 * H, 7 * H, 28 * H, null, null]));
    case 'fifty': return make(MANY, gone(38, [10 * MIN, 35 * MIN, H, 2 * H, 5 * H, 11 * H, 20 * H]));
    case 'live': return make([MANY[0]!, MANY[1]!, room(MANY[4]!, 'Beat swap', true, 2), room(MANY[8]!, 'Vocal takes', true, 4), MANY[6]!, MANY[3]!], gone(4, [40 * MIN, 6 * H]));
    case 'discord': return make([MANY[3]!, { ...compose(MANY[8]!, { session: null, status: { k: 'studio', t: 'FL Studio', at: 0, until: Number.MAX_SAFE_INTEGER }, listening: null }), sample: true }, MANY[9]!], gone(3, [50 * MIN, 8 * H]));
    case 'nodiscord': return make([MANY[3]!, MANY[8]!, MANY[9]!], gone(3, [50 * MIN, 8 * H]));
    case 'unavailable': return make([], gone(8, []), true);
    default: return null;
  }
}
