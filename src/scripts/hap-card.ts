/** One Happening card (the World listing card: picture, kind pill, time, details). Shared by the pop-up and the member's opening screen. */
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
