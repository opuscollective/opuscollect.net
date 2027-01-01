/** One Happening card (the World listing card: picture, kind pill, time, details). Shared by the pop-up and the member's opening screen. */
import { setFace } from '@/lib/face';
import type { HapRow } from '@/server/happening';

const hm = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }), hr = new Intl.DateTimeFormat(undefined, { hour: 'numeric' });
const day = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric' });
const DAY = 86_400_000;
const clock = (at: number) => (new Date(at).getMinutes() ? hm : hr).format(at);
const ago = (ms: number) => (ms < 3_600_000 ? Math.max(1, Math.round(ms / 60_000)) + 'm' : ms < DAY ? Math.round(ms / 3_600_000) + 'h' : Math.round(ms / DAY) + 'd');
const el = (tag: string, cls: string, text = '') => { const e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; return e; };

/** Tonight runs to 4 in the morning, so a late show still counts as tonight. */
export function tonightEnd(d = new Date()) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + (d.getHours() < 4 ? 0 : 1), 4).getTime(); }

/** A person: a round picture with the name under it (never the rectangular card). `pid` lets live status find them. */
export function personCard(p: { pid?: string; href: string; name: string; sub?: string; line?: string; image: string | null }) {
  const li = el('li', 'pc'), a = el('a', '') as HTMLAnchorElement; a.href = p.href;
  if (p.pid) li.dataset.pid = p.pid;
  const face = el('span', 'pc__face'); face.dataset.face = '';
  const img = el('span', 'pc__img' + (p.image ? '' : ' st-blank'));
  if (p.image) img.style.backgroundImage = `url("${p.image.replace(/"/g, '%22')}")`;
  setFace(img, p.name, p.image);
  face.append(img); a.append(face, el('b', '', p.name));
  if (p.sub) a.append(el('small', '', p.sub));
  if (p.line) a.append(el('small', '', p.line));
  li.append(a); return li;
}

export function hapCard(r: HapRow, now = Date.now(), end = tonightEnd()) {
  if (r.kind === 'member') return personCard({ pid: r.pid, href: r.href, name: r.title, sub: r.sub, line: r.plain ? '' : r.tag + ' · ' + ago(now - r.at), image: r.image });
  const li = el('li', 'hapc' + (r.mine ? ' is-mine' : '')), a = el('a', '') as HTMLAnchorElement; a.href = r.href;
  const time = r.plain ? '' : r.when === 'new' ? ago(now - r.at) : r.live ? '' : r.at <= end ? clock(r.at) : day.format(r.at) + ' · ' + clock(r.at);
  const media = el('span', 'hapc__media', r.image ? '' : r.title.slice(0, 1)); media.dataset.kind = r.kind;
  if (!r.image) { let h = 0; for (const c of r.key) h = (h * 31 + c.charCodeAt(0)) >>> 0; media.style.setProperty('--hx', (10 + (h % 80)) + '%'); media.style.setProperty('--hy', ((h >> 8) % 2 ? 0 : 100) + '%'); media.classList.add('is-blank'); }
  if (r.image) media.style.backgroundImage = `url("${r.image.replace(/"/g, '%22')}")`;
  const pills = el('span', 'hapc__pills');
  if (r.live) pills.append(el('span', 'hapc__pill is-live', 'Live'));
  pills.append(el('span', 'hapc__pill', r.tag));
  // A session that runs on Discord wears Discord's mark, shows who is in voice, and opens there in a new tab.
  if (r.src === 'discord') {
    li.classList.add('is-discord'); a.target = '_blank'; a.rel = 'noopener';
    const d = el('span', 'hapc__pill hapc__dc'); const dt = el('span', ''); dt.textContent = 'Discord'; d.title = 'Discord'; d.append(el('i', ''), dt); pills.append(d);
    if (r.voice) { const v = el('span', 'hapc__time hapc__voice'); v.append(el('i', ''), document.createTextNode(String(r.voice))); v.setAttribute('aria-label', `${r.voice} in voice`); media.append(v); }
  }
  media.append(pills); if (time) media.append(el('span', 'hapc__time', time));
  const body = el('span', 'hapc__body'); body.append(el('b', '', r.title)); if (r.sub) body.append(el('small', '', r.sub));
  if (r.need || r.count) { const n = el('span', 'hapc__need'); n.append(el('span', '', r.need ? 'Looking for ' + r.need : '')); if (r.count) n.append(el('b', '', r.count)); body.append(n); }
  a.append(media, body); li.append(a); return li;
}

const dayName = new Intl.DateTimeFormat(undefined, { weekday: 'short' }), dayNum = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
/** "Started 12m ago" for a running session. */
export const since = (at: number, now = Date.now()) => (now - at < 90_000 ? 'Just started' : 'Started ' + ago(now - at) + ' ago');
/** A row of small round pictures (the Opus mark when someone has no photo yet). */
export function faceStack(faces: (string | null)[]) {
  const w = el('span', 'sx__faces');
  for (const f of faces.slice(0, 3)) { const i = el('i', f ? '' : 'st-blank'); if (f) i.style.backgroundImage = `url("${f.replace(/"/g, '%22')}")`; w.append(i); }
  return w;
}
/**
 * One session, as a row about people (refinement 2026-12-08): the host's round picture, what it is, who is hosting
 * and where it is listed, who it is looking for, the people already in. A running session says Live and how long ago
 * it started; an upcoming one says its day and time. The member's own rows say where they stand (Hosting, Going,
 * Invited, Asked). A voice room fed in from Discord keeps its server picture, the count in voice and Discord's mark.
 */
export function sesCard(r: HapRow, now = Date.now(), end = tonightEnd()) {
  const li = el('li', 'sx' + (r.live ? ' is-live' : '') + (r.mine ? ' is-mine' : '')), a = el('a', 'sx__a') as HTMLAnchorElement; a.href = r.href;
  const dc = r.src === 'discord';
  const pic = el('span', 'sx__pic' + (r.round ? ' is-round' : '') + (r.image ? '' : dc ? ' is-dc' : ' st-blank'));
  if (r.image) pic.style.backgroundImage = `url("${r.image.replace(/"/g, '%22')}")`; else if (dc) pic.append(el('i', 'dc-mark'));
  if (!dc && r.host) setFace(pic, r.host, r.image);
  const body = el('span', 'sx__body');
  body.append(el('b', 'sx__title', r.title));
  const who = r.host ? [r.host, r.city].filter(Boolean).join(' · ') : r.sub;
  if (who) body.append(el('span', 'sx__who', who));
  if (r.need) body.append(el('span', 'sx__need', 'Looking for ' + r.need));
  const foot = el('span', 'sx__foot');
  if (r.role) foot.append(el('span', 'sx__role' + (r.role === 'invited' ? ' is-on' : ''), r.role === 'host' ? 'Hosting' : r.role === 'going' ? 'You’re in' : r.role === 'invited' ? 'Invited' : 'Asked'));
  if (r.priv) foot.append(el('span', 'sx__role', 'Private')); else if (r.locked) foot.append(el('span', 'sx__role', 'Locked'));
  if (r.faces?.length) foot.append(faceStack(r.faces));
  if (dc && r.voice) foot.append(el('span', 'sx__in', `${r.voice} in voice`));
  else if (r.spots) foot.append(el('span', 'sx__in', r.taken ? `${r.taken} of ${r.spots} in` : `${r.spots} ${r.spots === 1 ? 'spot' : 'spots'}`));
  if (r.asking) foot.append(el('span', 'sx__ask', `${r.asking} asking`));
  if (foot.childElementCount) body.append(foot);
  const when = el('span', 'sx__when');
  if (r.ended) when.append(el('b', '', 'Ended'), el('small', '', dayNum.format(r.at)));
  else if (r.live) { const l = el('span', 'sx__live'); l.append(el('i', ''), document.createTextNode('Live')); when.append(l, el('small', '', dc ? 'Discord' : since(r.at, now).replace('Started ', ''))); }
  else when.append(el('b', '', r.at <= end ? 'Today' : r.at <= end + DAY ? 'Tomorrow' : dayName.format(r.at)), el('small', '', r.at <= end + DAY ? clock(r.at) : dayNum.format(r.at) + ' · ' + clock(r.at)));
  if (dc) { li.classList.add('is-discord'); a.target = '_blank'; a.rel = 'noopener'; a.setAttribute('aria-label', `${r.title}, on Discord`); }
  a.append(pic, body, when); li.append(a); return li;
}
