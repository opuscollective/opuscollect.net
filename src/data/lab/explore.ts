/**
 * What the Explore playground (/lab/explore) shows. Never read by a product page.
 * Real: the releases. They are Opus Collective's own catalogue (src/data/catalog.ts), with their own titles, artists and
 * artwork, and their previews come from Apple's public catalogue. The member looking is Bogo.
 * Example: every person, Session, sound, post, studio and service. The photographs are licensed stand-ins
 * (src/assets/lab/explore/SOURCES.md) and the audio is synthesised. The page says so.
 */
import { CITIES, citySlug } from '../cities';
import { stateName, type XDoc } from '@/lib/explore-search';
import type { Seat, XPage, XPerson, XSession, XSound, XWork } from '@/lib/explore';
import { bySpecialty, roleLabel } from '@/lib/explore';
import { kindLabel } from '@/lib/sounds';
import { needLabel } from '@/lib/demos';
import { soundArtUrl } from '@/lib/sound-art';
import { unpackPeaks } from '@/lib/sound';
import measured from '@/assets/lab/audio/peaks.json';
import aScenic from '@/assets/lab/audio/scenic.mp3?url';
import aBright from '@/assets/lab/audio/bright.mp3?url';
import aNight from '@/assets/lab/audio/night.mp3?url';
import aDrive from '@/assets/lab/audio/drive.mp3?url';
import aLow from '@/assets/lab/audio/low.mp3?url';
import aSketch from '@/assets/lab/audio/sketch.mp3?url';
import scenic from '@/assets/lab/covers/scenic.jpg';
import luciaism from '@/assets/lab/covers/luciaism.jpg';
import grace from '@/assets/lab/covers/saving-grace.jpg';
import knowMe from '@/assets/lab/covers/know-me.jpg';
import dream from '@/assets/lab/covers/eternal-dream.jpg';
import amazing from '@/assets/lab/covers/amazing.jpg';
import oldMe from '@/assets/lab/r3.jpg';
import lena from '@/assets/lab/explore/lena.webp';
import imani from '@/assets/lab/explore/imani.webp';
import ada from '@/assets/lab/explore/ada.webp';
import theo from '@/assets/lab/explore/theo.webp';
import dre from '@/assets/lab/explore/dre.webp';
import kit from '@/assets/lab/explore/kit.webp';
import noa from '@/assets/lab/explore/noa.webp';
import jonah from '@/assets/lab/explore/jonah.webp';
import ines from '@/assets/lab/explore/ines.webp';
import marlon from '@/assets/lab/explore/marlon.webp';
import sol from '@/assets/lab/explore/sol.webp';
import studio from '@/assets/lab/explore/studio.webp';
import tape from '@/assets/lab/explore/tape.webp';

const AT = Date.UTC(2026, 11, 28), DAY = 86_400_000;
const work = (id: string, title: string, artist: string, kind: string, year: string, cover: string): XWork => ({ id: 'ex-' + id, href: '/r/ex-' + id, title, artist, kind, year, cover, music: true, saved: false });
/** Real releases from the Collective's catalogue. */
export const CATALOGUE: XWork[] = [
  work('luciaism', 'luciaism', 'NUGGET!', 'Release', '', luciaism.src), work('know-me', 'But I want you to know me', 'Estephanie', 'Release', '', knowMe.src), work('dream', 'Eternal Dream', 'Natalie Chludz', 'Release', '', dream.src),
  work('old-me', 'Old Me', 'Exlines', 'Release', '', oldMe.src), work('grace', 'saving grace', 'chrme.shwty & Natalie Chludz', 'Release', '', grace.src), work('scenic', 'Scenic', 'Bogo', 'Mixtape', '', scenic.src), work('amazing', 'Amazing', 'Bogo', 'Single', '', amazing.src),
];
const M = measured as Record<string, { duration: number; peaks: string }>;
/** 160 readings from 0 to 100, as a Sound on Opus stores them, from the file's own measurement. */
const peaks = (k: string) => { const p = unpackPeaks(M[k]!.peaks), top = Math.max(...p.rms, 0.01), n = 160; return Array.from({ length: n }, (_, i) => { let v = 0; for (let j = Math.floor((i * p.n) / n); j < Math.floor(((i + 1) * p.n) / n); j++) v = Math.max(v, p.rms[j]!); return Math.round((v / top) * 100); }); };
const FILE: Record<string, string> = { scenic: aScenic, bright: aBright, night: aNight, drive: aDrive, low: aLow, sketch: aSketch };
const sound = (id: string, file: string, title: string, by: string, handle: string, kind: string, bpm: number | null, mkey: string, genre: string, needs: string[], cover?: string): XSound & { kindKey: string; needKeys: string[] } => ({
  id: 'ex-' + id, href: '/sounds/ex-' + id, title, by, byHref: '/' + handle, kind: kindLabel(kind), kindKey: kind, cover: cover ?? soundArtUrl(kind === 'verse' ? 'open-verse' : (kind as 'demo' | 'beat' | 'remix'), 'ex-' + id), drawn: !cover, src: FILE[file]!, ms: Math.round(M[file]!.duration * 1000), peaks: peaks(file), bpm, mkey, genre, needs: needs.map(needLabel).filter(Boolean), needKeys: needs, saved: false });
const S = {
  glass: sound('glass', 'night', 'Glass Hour', 'Lena Ortiz', 'lena', 'demo', 92, 'F minor', 'R&B', ['vocals'], undefined), tape: sound('tape', 'drive', 'Tape Season', 'Dre Halston', 'dre', 'verse', 90, 'A minor', 'Hip-Hop', ['vocals'], tape.src),
  halo: sound('halo', 'bright', 'Halo (chorus idea)', 'Ada Quinn', 'ada', 'demo', 118, 'D major', 'Pop', ['production']), low: sound('low', 'low', 'Lowlight', 'Marlon Reyes', 'marlon', 'beat', 140, 'G minor', 'Hip-Hop', []),
  sketch: sound('sketch', 'sketch', 'Kitchen Take', 'Imani Cole', 'imani', 'demo', 74, 'C minor', 'Soul', ['production', 'mixing']), remix: sound('remix', 'scenic', 'Carousel', 'Sol Avery', 'sol', 'remix', 124, 'B minor', 'House', ['production']),
};
const room = (id: string, title: string, host: [string, string, string], o: Partial<XSession> = {}): XSession => ({ id: 'ex-' + id, href: '/sessions/ex-' + id, title, host: { name: host[0], href: '/' + host[1], photo: host[2] }, city: '', remote: true, lookingFor: '', live: true, startAt: AT, when: 'Now', spots: 6, left: 3, faces: [], seat: 'none' as Seat, ...o });
const R = {
  late: room('late', 'Late night writing room', ['Lena Ortiz', 'lena', lena.src], { lookingFor: 'a vocalist', faces: [lena.src, dre.src, ada.src] }),
  drums: room('drums', 'Drums and nothing else', ['Marlon Reyes', 'marlon', marlon.src], { left: 1, spots: 4, lookingFor: 'anyone with a loop', faces: [marlon.src, kit.src, sol.src] }),
  mix: room('mix', 'Mix review, bring one song', ['Theo Banks', 'theo', theo.src], { live: false, when: 'Tomorrow, 7:00 PM', startAt: AT + DAY, left: 5, faces: [theo.src] }),
};
const person = (h: string, name: string, photo: string, roleKey: string, city: string, region: string, why: string, o: Partial<XPerson> = {}): XPerson => ({ pid: 'ex-' + h, name, handle: h, href: '/' + h, photo, role: roleLabel(roleKey), roleKey, city, region: stateName(region), genres: [], verified: false, why, tie: 'none', follows: false, mutual: 0, joined: AT - 90 * DAY, hire: null, works: [], sound: null, live: null, ...o });
const PEOPLE: XPerson[] = [
  person('lena', 'Lena Ortiz', lena.src, 'producer', 'Atlanta', 'GA', '2 mutual connections', { genres: ['R&B'], sound: S.glass, live: R.late, mutual: 2 }),
  person('imani', 'Imani Cole', imani.src, 'vocalist', 'Atlanta', 'GA', 'You both make R&B', { genres: ['R&B', 'Soul'], sound: S.sketch }),
  person('dre', 'Dre Halston', dre.src, 'producer', 'Birmingham', 'AL', 'In Birmingham, like you', { genres: ['Hip-Hop'], sound: S.tape }),
  person('theo', 'Theo Banks', theo.src, 'mixing-engineer', 'Nashville', 'TN', '1 mutual connection', { genres: ['Pop', 'R&B'], mutual: 1, hire: { href: '/services/ex-theo', title: 'Mix one song', price: 'From $120' } }),
  person('ada', 'Ada Quinn', ada.src, 'songwriter', 'Nashville', 'TN', '3 mutual connections', { genres: ['Pop'], sound: S.halo, mutual: 3 }),
  person('noa', 'Noa Calder', noa.src, 'photographer', 'Seattle', 'WA', '1 mutual connection', { mutual: 1, hire: { href: '/services/ex-noa', title: 'Cover shoot, half a day', price: 'From $200' } }),
  person('marlon', 'Marlon Reyes', marlon.src, 'instrumentalist', 'Birmingham', 'AL', 'In Birmingham, like you', { genres: ['Hip-Hop'], sound: S.low, live: R.drums }),
  person('ines', 'Ines Carter', ines.src, 'vocalist', 'Chicago', 'IL', 'New on Opus', { genres: ['R&B'], joined: AT - 4 * DAY }),
  person('kit', 'Kit Moreno', kit.src, 'dj', 'Chicago', 'IL', 'You both make Hip-Hop', { genres: ['Hip-Hop', 'House'] }),
  person('jonah', 'Jonah Reed', jonah.src, 'videographer', 'Los Angeles', 'CA', 'New on Opus', { joined: AT - 9 * DAY, hire: { href: '/services/ex-jonah', title: 'Music video, one location', price: 'From $450' } }),
  person('sol', 'Sol Avery', sol.src, 'recording-artist', 'Los Angeles', 'CA', '', { genres: ['House'], sound: S.remix }),
];
const post = (id: string, body: string, h: string) => { const p = PEOPLE.find((x) => x.handle === h)!; return { id: 'ex-' + id, href: '/p/ex-' + id, body, pic: null, at: AT, by: { name: p.name, href: p.href, photo: p.photo } }; };

/** `quiet` is the size Opus is today: a few people, nothing live. A direction has to be worth opening then too. */
export function labPage(quiet: boolean): XPage {
  const people = quiet ? PEOPLE.filter((p) => ['imani', 'theo', 'ada'].includes(p.handle)).map((p) => ({ ...p, live: null })) : PEOPLE;
  const works = CATALOGUE.filter((w) => w.artist !== 'Bogo');
  return {
    me: { uid: 'lab', first: 'Bogo', city: 'Birmingham' }, people, live: quiet ? [] : [R.late, R.drums], soon: quiet ? [] : [R.mix], releases: quiet ? works.slice(0, 3) : works, sounds: quiet ? [S.halo] : [S.tape, S.halo, S.sketch, S.remix, S.glass],
    posts: quiet ? [] : [post('1', 'Finished the bridge at 3am. It was the first line I ever wrote for it. Go back to your first take.', 'ada'), post('2', 'Looking for a room in Atlanta with a real piano. Not a plugin. A piano.', 'imani'), post('3', 'Turn the vocal up. No, more than that.', 'theo')],
    offers: quiet ? [] : PEOPLE.filter((p) => p.hire).map((p) => ({ key: 'service:' + p.handle, href: p.hire!.href, title: p.hire!.title, line: p.role, price: p.hire!.price, by: p.name, photo: p.photo, wanted: false })),
    studios: quiet ? [] : [{ href: '/studios/ex-harbor', name: 'Harbor Room', city: 'Seattle', photo: studio.src, line: 'Recording, mixing' }], disciplines: bySpecialty(people),
    around: { city: 'Birmingham', href: '/world/birmingham', near: quiet, people: (quiet ? people : people.filter((p) => p.city === 'Birmingham')) },
  };
}
/** The same people and things as search documents, so the playground answers with the real engine. */
export function labDocs(quiet: boolean): XDoc[] {
  const x = labPage(quiet), sounds = [...new Set([...x.sounds, ...x.people.flatMap((p) => (p.sound ? [p.sound] : []))])] as (typeof S.glass)[], who = new Map(x.people.map((p) => [p.name, p]));
  const at = (p?: XPerson) => ({ city: p?.city, region: Object.entries({ GA: 'Georgia', AL: 'Alabama', TN: 'Tennessee', WA: 'Washington', IL: 'Illinois', CA: 'California' }).find(([, v]) => v === p?.region)?.[0] ?? '', country: 'United States' });
  return [
    ...x.people.map((p): XDoc => ({ key: 'person:' + p.pid, type: 'person', title: p.name, handle: p.handle, sub: p.role + ' · ' + p.city, href: p.href, img: p.photo, at: p.joined, roles: [p.roleKey], genres: p.genres, ...at(p), mutual: p.mutual, hire: !!p.hire, live: !!p.live, ...(p.sound && { play: { src: p.sound.src, ms: p.sound.ms, title: p.sound.title, img: p.sound.cover } }) })),
    ...sounds.map((s): XDoc => ({ key: 'demo:' + s.id, type: 'sound', title: s.title, sub: [s.by, s.kind, s.bpm + ' BPM', s.mkey].join(' · '), href: s.href, img: s.cover, at: AT, by: s.by, kind: s.kindKey, bpm: s.bpm, mkey: s.mkey, needs: s.needKeys, genres: [s.genre], text: s.kind, ...at(who.get(s.by)), play: { src: s.src, ms: s.ms } })),
    ...CATALOGUE.map((w): XDoc => ({ key: 'work:' + w.id, type: 'release', title: w.title, sub: [w.artist, w.kind].join(' · '), href: w.href, img: w.cover, at: AT, by: w.artist, credits: w.artist.split(' & ').map((name) => ({ name, role: 'primary-artist' })), text: w.kind, play: { work: w.id } })),
    ...[...x.live, ...x.soon].map((s): XDoc => ({ key: 'session:' + s.id, type: 'session', title: s.title, sub: [s.host.name, s.live ? '' : s.when, 'Remote'].filter(Boolean).join(' · '), href: s.href, img: s.host.photo, at: s.startAt, by: s.host.name, live: s.live, remote: true, text: s.lookingFor })),
    ...x.studios.map((s): XDoc => ({ key: 'studio:' + s.name, type: 'studio', title: s.name, sub: s.city + ' · ' + s.line, href: s.href, img: s.photo, at: AT, city: s.city, region: 'WA', country: 'United States', text: 'recording studio ' + s.line })),
    ...x.offers.map((o): XDoc => ({ key: o.key, type: 'service', title: o.title, sub: [o.by, o.line, o.price].join(' · '), href: o.href, img: o.photo, at: AT, by: o.by, paid: true, hire: true, price: Number(o.price.replace(/\D/g, '')), roles: [who.get(o.by)!.roleKey], ...at(who.get(o.by)) })),
    ...x.posts.map((p): XDoc => ({ key: 'post:' + p.id, type: 'post', title: p.body, sub: p.by.name, href: p.href, img: p.by.photo, at: AT, by: p.by.name, text: p.body })),
    ...CITIES.map((c): XDoc => ({ key: 'place:' + citySlug(c.name), type: 'place', title: c.name, sub: [stateName(c.region), c.countryName].filter(Boolean).join(', '), href: '/world/' + citySlug(c.name), img: null, at: 0, city: c.name, region: c.region ?? '', country: c.countryName })),
  ];
}
