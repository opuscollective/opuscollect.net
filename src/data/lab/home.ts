/**
 * What the phone Home playground shows (/lab/home, Bogo 2027-01-01). Never read by a product page. People, posts, numbers
 * and Sessions are examples, except his own Christmas Eve post; the page says so. Everything is drawn by the product's own
 * functions (feed-html, online-html, live-row), so what is being compared is arrangement and proportion, not new parts.
 */
import { postsOf, ME, type Post } from './posts';
import { peopleFixture } from './online';
import { postHtml, commentHtml, type EntryLike, type PostLike } from '@/lib/feed-html';
import { orderLive, type LiveCard } from '@/lib/live-row';
import type { OnlinePerson } from '@/lib/online';

export type Amount = 'full' | 'five' | 'one' | 'new';
export const AMOUNTS: [Amount, string][] = [['full', '50 people'], ['five', 'Five'], ['one', 'One'], ['new', 'Brand new']];
const H = 3_600_000, AGE: Record<string, number> = { h: H, m: 60_000, d: 24 * H, w: 168 * H };
const at = (t: number, when: string) => { const m = /^(\d+)([mhdw])$/.exec(when); return m ? t - Number(m[1]) * AGE[m[2]!]! : t - 8 * 24 * H; };
const LONG = 'Alexandria Montgomery-Whitfield', FOLLOWED = ['hour', 'trouble', 'desert', 'nightschool', 'crowd'];

export function toPost(p: Post, t: number): PostLike {
  const first = p.release?.tracks.find((x) => x.sound)?.sound;
  return {
    id: p.id, href: '/p/' + p.id, body: p.text, at: at(t, p.when), by: { handle: p.by.handle, name: p.by.name, photo: p.by.photo, verified: !!p.by.verified }, pics: (p.shots ?? []).map((s) => s.src),
    audio: p.sound ? { src: p.sound.src, ms: p.sound.ms, peaks: p.sound.peaks, title: p.sound.title } : null,
    ref: p.release ? { kind: 'release', href: '/r/example', title: p.release.title, sub: `${p.release.by} · ${p.release.kind}`, cover: p.release.cover, audio: first ? { src: first.src, ms: first.ms, peaks: first.peaks, title: p.release.title } : null } : null,
    likes: p.likes, comments: p.answers.length, reposts: Math.round(p.likes / 14), liked: !!p.liked, saved: false, reposted: false, mine: p.by.handle === ME.handle, following: FOLLOWED.includes(p.id),
  };
}
/** The product keeps a picture's size in its stored name; the playground's files don't have it, so it is written in. */
export function sized(html: string, p: Post): string {
  const s = p.shots ?? [];
  if (s.length === 1) return html.replace('alt="" loading', `alt="${s[0]!.alt}" width="${s[0]!.w}" height="${s[0]!.h}" loading`);
  if (s.length > 1) { let i = 0; return html.replace(/--ar:[\d.]+/, '--ar:' + Math.min(1.91, Math.max(0.8, s[0]!.w / s[0]!.h)).toFixed(3)).replace(/alt=""/g, () => `alt="${s[i++]?.alt ?? ''}"`); }
  return html;
}
export interface HomeData { people: OnlinePerson[]; forYou: string[]; following: string[]; live: LiveCard[]; meet: { name: string; photo: string; role: string }[]; talk: Record<string, { id: string; parent: null; moment: number | null; html: string }[]> }
export function homeData(env: string | undefined, n: Amount, t: number, short: boolean): HomeData {
  const all = postsOf('home', 'full', false), by = (id: string) => all.find((p) => p.id === id)!;
  const order = n === 'full' ? ['hour', 'kitchen', 'bridge', 'eve', 'trouble', 'ghost', 'desert', 'nightschool', 'dance', 'vocal', 'drums', 'crowd'] : n === 'five' ? ['hour', 'kitchen', 'eve'] : n === 'one' ? ['eve'] : [];
  // Someone without a picture and with a very long name has to look as intended too.
  const posts = order.map((id) => { const p = by(id); return id === 'ghost' ? { ...p, by: { ...p.by, name: LONG, photo: '' } } : p; });
  const html = (p: Post) => { const x = toPost(p, t); if (!p.by.photo) x.by.photo = null; const e: EntryLike = { key: p.id, post: x, via: p.via ? { handle: p.via.handle, name: p.via.name, photo: p.via.photo, verified: false } : null, viaMine: false, why: '' }; return sized(postHtml(e, t), p); };
  const fix = peopleFixture(env, n === 'full' ? 'fifty' : n === 'five' ? 'ten' : n === 'one' ? 'one' : 'new');
  let people = fix ? [...fix.people, ...fix.away] : [];
  if (n === 'five') people = people.slice(0, 5);
  if (n === 'full') people = people.map((p, i) => (i === 6 ? { ...p, name: LONG, photo: null } : p));
  if (short) people = people.map((p) => ({ ...p, name: p.name.split(' ')[0]! }));
  const P = '/images/placeholders/', live = (id: string, title: string, name: string, photo: string, faces: string[], people: number, capacity: number, lookingFor: string, seat: LiveCard['seat'] = null): LiveCard => ({ id, title, host: { name, handle: '', photo: P + photo }, faces: faces.map((f) => P + f), people, capacity, lookingFor, place: '', seat, locked: false, near: seat === 'invited' ? 'invited' : 'connection' });
  const rooms = [live('ex-1', 'Late Night Recording', 'Dre Halston', 'producer.jpg', ['vocalist.jpg', 'songwriter.jpg'], 3, 6, 'a vocalist', 'invited'), live('ex-2', 'Beat swap', 'Theo Marsh', 'dj.jpg', ['mixing-engineer.jpg'], 2, 8, 'producers'), live('ex-3', 'Vocal takes', 'Eli Brooks', 'songwriter.jpg', ['recording-artist.jpg'], 4, 5, 'an engineer')];
  const meet = [...new Map(all.filter((p) => p.by.handle !== ME.handle).map((p) => [p.by.handle, p.by])).values()].slice(0, 7).map((w) => ({ name: w.name, photo: w.photo, role: w.role }));
  const talk = Object.fromEntries(posts.map((p) => [p.id, p.answers.map((a, i) => { const moment = p.sound && a.at ? Math.round(a.at * p.sound.ms) : null; return { id: p.id + i, parent: null, moment, html: commentHtml({ id: p.id + i, parent: null, body: a.text, at: at(t, a.when), moment, by: { handle: a.by.handle, name: a.by.name, photo: a.by.photo, verified: !!a.by.verified }, mine: false, canRemove: false }, t) }; })]));
  return { people, forYou: posts.map(html), following: posts.filter((p) => FOLLOWED.includes(p.id)).map(html), live: orderLive(n === 'full' ? rooms : n === 'five' ? rooms.slice(0, 1) : []), meet, talk };
}
