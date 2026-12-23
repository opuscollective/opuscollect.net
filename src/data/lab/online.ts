/**
 * Example people for previewing Online (Bogo 2026-12-23: "Use isolated preview fixtures where necessary to
 * demonstrate populated states"). Preview and local builds only: `onlineFixture` answers null on production, so
 * nothing here can reach the live site. Every person is marked `sample` and their buttons are inert and say so
 * when pressed; the row itself carries no label (Bogo 2026-12-23: "Remove all preview-specific labels"). The pictures are the repo's labelled placeholder photographs.
 */
import { compose, sortOnline, type OnlinePerson, type StatusDoc } from '../../lib/online.ts';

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
