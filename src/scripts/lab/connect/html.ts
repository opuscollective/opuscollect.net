/**
 * Home D's markup (/lab/connect), drawn once for the first paint and again whenever somebody's activity changes. Pure: no
 * document here. What a person is shown to be doing goes through `shown`, so a private Session has no name and no door. (In Opus the server decides this before anything is sent: src/server/online.ts.)
 */
import { esc } from '@/lib/html';
import { facePic, SEAL_SVG } from '@/lib/person';
import { soundArtUrl, isSoundKind } from '@/lib/sound-art';
import { waveSvg, WAVE } from '@/lib/wave';
import type { World, Person, Room, Snd, Now, Work } from '@/data/lab/connect';

const made = new Map<string, string>();
export function artUrl(a: string): string {
  if (a[0] !== '~') return a;
  let u = made.get(a);
  if (!u) { const [k, seed] = a.slice(1).split(':') as [string, string]; made.set(a, (u = soundArtUrl(isSoundKind(k) ? k : 'demo', seed))); }
  return u;
}
export const bg = (a: string) => `background-image:url(&quot;${esc(artUrl(a).replace(/["\\()\s]/g, (c) => '%' + c.charCodeAt(0).toString(16)))}&quot;)`;
const svg = (d: string, cls = '') => `<svg class="cn-i ${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
export const ICON = { play: '<svg class="cn-pl" viewBox="0 0 24 24" aria-hidden="true"><path class="cn-pl__a" d="M8 5.500v13l11-6.500z"/><path class="cn-pl__b" d="M7 5h3.500v14H7zM13.500 5H17v14h-3.500z"/></svg>', add: svg('M15 19v-1.500a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V19M9 10a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7M19 8v6M16 11h6'), more: svg('M5 12h.01M12 12h.01M19 12h.01', 'cn-i--dots'), pin: svg('M12 21s-6.500-5.600-6.500-11a6.500 6.500 0 0 1 13 0c0 5.400-6.500 11-6.500 11zM12 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4'), back: svg('M15 5l-7 7 7 7'), up: svg('M6 14.500l6-6 6 6'), edit: svg('M4 20h4L19 9l-4-4L4 16z'), people: svg('M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7M2.500 20v-1a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v1M16 4.300a3.500 3.500 0 0 1 0 6.400M21.500 20v-1a5 5 0 0 0-3.500-4.700') };
const WAVES = '<i class="on-wave" aria-hidden="true"><b></b><b></b><b></b></i>';
export const first = (p: Person) => p.name.split(' ')[0]!;
export const count = (n: number) => (n >= 1000 ? (n / 1000).toFixed(n % 1000 >= 100 ? 1 : 0) + 'K' : String(n));
export const by = (w: World, id: string) => w.people.find((p) => p.id === id)!;
export const room = (w: World, id?: string) => w.rooms.find((r) => r.id === id);

/**
 * What this viewer may be told about somebody. Connections see what that person shares; anyone else sees only a public
 * Session, which is public; Do Not Disturb keeps the activity and says so; a private Session has no name and no door.
 */
export function shown(w: World, p: Person): Now {
  const r = room(w, p.now.s), on = p.now.k === 'host' || p.now.k === 'in';
  if (on && !r) return { k: 'online' };
  if (on || p.rel === 'connected') return p.now;
  return { k: 'off' };
}
export function line(n: Now): string {
  return { host: 'Hosting', in: 'In Session', private: 'Private Session', available: 'Available', doing: n.label ?? '', listening: 'Listening', online: '', dnd: 'Do Not Disturb', off: '' }[n.k];
}
const RANK: Record<Now['k'], number> = { host: 0, in: 1, available: 2, doing: 3, listening: 3, private: 3, online: 4, dnd: 5, off: 6 };
/** Sessions, then available, then making something, then here, then away. Inside each: people you have most in common with. */
export const ordered = (w: World) => w.people.filter((p) => p.rel === 'connected').sort((a, b) => { const x = shown(w, a), y = shown(w, b); return RANK[x.k] - RANK[y.k] || +!x.seen - +!y.seen || (b.mutual.length + b.more) - (a.mutual.length + a.more) || (a.name < b.name ? -1 : 1); });
export const mark = (n: Now) => (n.k === 'host' || n.k === 'in' || n.k === 'private' ? WAVES : n.k === 'off' ? '' : `<i class="on-dot"${n.k === 'dnd' ? ' data-mode="dnd"' : ''} aria-hidden="true"></i>`);
const state = (n: Now) => ({ host: 'session', in: 'session', private: 'session', available: 'available', doing: 'activity', listening: 'listening', online: 'online', dnd: 'online', off: 'away' })[n.k];

function item(w: World, p: Person, sub?: string, plus = false): string {
  const n = shown(w, p), l = sub ?? (n.k === 'off' ? (n.seen ?? '').replace(/^(Active|Last seen) /, '').replace('an hour', '1h').replace(/ hours?/, 'h').replace(/ minutes?/, 'm').replace(/ days?/, 'd') : line(n));
  const r = room(w, n.s), said = [p.name, r ? line(n) + ', ' + r.title : sub ?? (n.k === 'off' ? n.seen ?? 'Offline' : n.label || line(n) || 'Online')].join(', ');
  return `<li class="on-p" data-pid="${p.id}" data-state="${plus ? 'away' : state(n)}"${n.s && !plus ? ' data-join' : ''}><button class="on-p__b" type="button" data-cn="${p.id}" aria-haspopup="dialog" aria-label="${esc(said)}"><span class="on-p__pic">${facePic(p.photo || null, '', false, p.name)}${plus ? '<i class="cn-plus" aria-hidden="true"></i>' : mark(n)}</span><span class="on-p__n">${esc(p.name.length > 15 ? first(p) : p.name)}</span>${l ? `<span class="on-p__l">${esc(l)}</span>` : ''}</button></li>`;
}
/** You, the way to add someone, then the people. With few connections, people worth meeting finish the row and say who they are. */
export function rowHtml(w: World): string {
  const mine = ordered(w), asks = w.people.filter((p) => p.rel === 'received').length;
  const add = `<li class="on-p cn-add" data-pid="add"><button class="on-p__b" type="button" data-cn-add aria-haspopup="dialog" aria-label="Add connections${asks ? `, ${asks} waiting for you` : ''}"><span class="on-p__pic"><span class="cn-add__c">${ICON.add}</span>${asks ? `<b class="cn-add__n">${asks}</b>` : ''}</span><span class="on-p__n">Add</span><span class="on-p__l">${asks ? asks + ' request' + (asks > 1 ? 's' : '') : 'Connections'}</span></button></li>`;
  const you = `<li class="on-p on-p--me" data-pid="me" data-state="online"><button class="on-p__b" type="button" data-sheet-open="on-status" aria-haspopup="dialog" aria-label="Set your status"><span class="on-p__pic">${facePic(w.me.photo, '', false, w.me.name)}<i class="on-plus" aria-hidden="true"></i></span><span class="on-p__n">You</span><span class="on-p__l">Set status</span></button></li>`;
  const meet = mine.length < 5 ? w.meet.map((id) => by(w, id)).filter((p) => p.rel !== 'connected') : [];
  return you + (mine.length < 5 ? add : '') + mine.map((p) => item(w, p)).join('') + meet.map((p) => item(w, p, p.rel === 'sent' ? 'Requested' : p.role, p.rel !== 'sent')).join('') + (mine.length < 5 ? '' : add);
}
/** With a full row, adding someone stands in the heading's place instead of at the far end. */
export const asksHtml = (w: World) => { const a = w.people.filter((p) => p.rel === 'received'); return a.length && ordered(w).length >= 5 ? `<button class="cn-ask" type="button" data-cn="${a[0]!.id}" aria-haspopup="dialog">${facePic(a[0]!.photo, '', false, a[0]!.name)}<span><b>${esc(a[0]!.name)}</b> wants to connect</span>${svg('M9 5l7 7-7 7')}</button>` : ''; };

const faces = (w: World, ids: string[], max = 3) => `<span class="cn-faces" aria-hidden="true">${ids.slice(0, max).map((id) => facePic(by(w, id).photo || null, '', false, by(w, id).name)).join('')}</span>`;
export const roomAct = (r: Room) => (r.seat === 'invited' ? { label: 'Join session', go: 'join' } : r.seat === 'left' ? { label: 'Rejoin session', go: 'join' } : r.seat === 'asked' ? { label: 'Requested', go: 'unask' } : r.in.length >= r.cap ? { label: 'Session is full', go: '' } : { label: 'Request to join', go: 'ask' });
const roomBtn = (r: Room, cls: string) => { const a = roomAct(r); return `<button class="btn-app ${cls}${a.go === 'unask' || !a.go ? ' btn-app--soft' : ''}" type="button" data-cn-go="${a.go}" data-room="${r.id}"${a.go ? '' : ' disabled'}>${a.label}</button>`; };

/** One Session large, the next two beside each other under it: what is happening now, without another row to swipe. */
export function liveHtml(w: World): string {
  const order = [...w.rooms].sort((a, b) => +(b.seat === 'left') - +(a.seat === 'left') || +(by(w, b.host).rel === 'connected') - +(by(w, a.host).rel === 'connected') || b.in.length - a.in.length), [a, ...rest] = order;
  if (!a) return `<section class="cn-sec cn-quiet"><h2>Nobody is live right now</h2><p>Open a room and the people you’re connected with can walk in.</p><button class="btn-app btn-app--soft" type="button" data-cn-go="start">Start session</button></section>`;
  const host = by(w, a.host);
  return `<section class="cn-sec" aria-label="Live Sessions"><header><h2><i class="lvr__dot" aria-hidden="true"></i>Live now</h2>${rest.length ? '<a class="see-all" href="/world?show=sessions">See all</a>' : ''}</header>` +
    `<div class="cn-live"><button class="cn-live__art" type="button" data-cn="${host.id}" style="${bg(a.art)}" aria-haspopup="dialog" aria-label="${esc(a.title + ', hosted by ' + host.name)}">${faces(w, a.in)}<span class="cn-live__n">${a.in.length} of ${a.cap}</span></button>` +
    `<div class="cn-live__t"><span><b>${esc(a.title)}</b><small>${esc(first(host))} is hosting · Looking for ${esc(a.need)}</small></span>${roomBtn(a, 'btn-app--sm')}</div></div>` +
    (rest.length ? `<div class="cn-two">${rest.slice(0, 2).map((r) => `<button type="button" data-cn="${r.host}" aria-haspopup="dialog"><span class="cn-two__art" style="${bg(r.art)}">${faces(w, r.in, 2)}</span><b>${esc(r.title)}</b><small>${esc(first(by(w, r.host)))} · ${r.seat === 'invited' ? 'You’re invited' : r.in.length + ' of ' + r.cap}</small></button>`).join('')}</div>` : '') + '</section>';
}
const sndAttr = (s: Snd) => `data-cn-play="${esc(s.id)}"`;
export function contHtml(w: World): string {
  const left = w.rooms.find((r) => r.seat === 'left'), list = [...(left ? [{ id: 'r', what: 'Still live', title: left.title, sub: 'You left a moment ago', art: left.art, room: left.id }] : []), ...w.cont];
  if (!list.length) return '';
  return `<section class="cn-sec" aria-label="Continue"><header><h2>Continue</h2></header><ul class="cn-cont" role="list" data-rubber-row>${list.map((c) => { const s = 'snd' in c ? c.snd : undefined;
    return `<li><button type="button" ${s ? sndAttr(s) : 'room' in c && c.room ? `data-cn-go="join" data-room="${c.room}"` : 'person' in c && c.person ? `data-cn="${c.person}" aria-haspopup="dialog"` : 'data-cn-say="your draft, where you left it"'}><span class="cn-cont__a" style="${bg(c.art)}">${s ? ICON.play : ''}</span><span class="cn-cont__t"><small>${esc(c.what)}</small><b>${esc(c.title)}</b><span>${esc(c.sub)}</span></span></button></li>`; }).join('')}</ul></section>`;
}
export const sndRow = (s: Snd, sub: string, tail = '') => `<li class="cn-snd" data-snd="${esc(s.id)}"><button type="button" ${sndAttr(s)} aria-label="Play ${esc(s.title)}"><span class="cn-snd__a" style="${bg(s.art)}">${ICON.play}</span><span class="cn-snd__t"><b>${esc(s.title)}</b><small>${esc(sub)}</small>${waveSvg(s.peaks, WAVE.small, 'cn-snd__w')}</span></button>${tail}</li>`;
export const needsHtml = (w: World) => `<section class="cn-sec" aria-label="Looking for you"><header><h2>Made for your voice</h2><a class="see-all" href="/search?scope=sounds">See all</a></header><ul class="cn-snds" role="list">${w.needs.map((s) => sndRow(s, `${s.need} · ${s.by}`, `<button class="cn-face" type="button" data-cn="${s.who}" aria-haspopup="dialog" aria-label="${esc(s.by)}">${facePic(by(w, s.who!).photo, '', false, s.by)}</button>`)).join('')}</ul></section>`;
export function meetHtml(w: World): string {
  const list = w.people.filter((p) => w.meet.includes(p.id) || (w.amount === 'full' && ['wren', 'ines', 'ada'].includes(p.id))).filter((p) => p.rel !== 'connected').slice(0, 3);
  if (!list.length) return '';
  return `<section class="cn-sec" aria-label="People to meet"><header><h2>People to meet</h2><a class="see-all" href="/search?scope=people">See all</a></header><ul class="cn-meet" role="list">${list.map((p) => `<li><button type="button" data-cn="${p.id}" aria-haspopup="dialog">${facePic(p.photo, '', false, p.name)}<b>${esc(p.name)}</b><small>${esc(p.role)}</small></button><button class="btn-app btn-app--soft btn-app--sm" type="button" data-cn-go="${p.rel === 'none' ? 'connect' : p.rel === 'received' ? 'accept' : 'withdraw'}" data-who="${p.id}">${p.rel === 'none' ? 'Connect' : p.rel === 'received' ? 'Accept' : 'Requested'}</button></li>`).join('')}</ul></section>`;
}
export const nearHtml = (w: World) => `<section class="cn-sec" aria-label="Around you"><header><h2>Around ${esc(w.me.city)}</h2><a class="see-all" href="/world">Open World</a></header><div class="cn-two cn-two--tall">${w.near.map((n) => `<button type="button" ${n.person ? `data-cn="${n.person}" aria-haspopup="dialog"` : 'data-cn-say="the studio’s page"'}><span class="cn-two__art" style="${bg(n.art)}"></span><b>${esc(n.title)}</b><small>${esc(n.sub)}</small></button>`).join('')}</div></section>`;

/* ---------- the sheet ---------- */
export interface Act { label: string; go: string; room?: string; soft?: boolean }
/** One clear action, then Message. Which one it is follows from what is true now, never from what would be nice. */
export function acts(w: World, p: Person): Act[] {
  const n = shown(w, p), r = room(w, n.s);
  const msg: Act = { label: 'Message ' + first(p), go: 'message', soft: true };
  if (p.rel === 'received') return [{ label: 'Accept', go: 'accept' }, { label: 'Not now', go: 'decline', soft: true }];
  const list: Act[] = [];
  if (r) { const a = roomAct(r); list.push({ ...a, room: r.id, soft: a.go === 'unask' || !a.go }); }
  if (p.rel === 'none') return [...list, { label: 'Connect', go: 'connect', soft: !!r }];
  if (p.rel === 'sent') return [...list, { label: 'Requested', go: 'withdraw', soft: true }];
  if (!r && n.k === 'available') list.push({ label: 'Start a session together', go: 'start' });
  else if (!r && (n.k === 'doing' || n.k === 'online' || n.k === 'listening')) list.push({ label: 'Invite to session', go: 'invite' });
  if (!list.length) return [{ ...msg, soft: false }];
  return [...list, msg];
}
const act = (p: Person, a: Act, cls = '') => `<button class="btn-app ${cls}${a.soft ? ' btn-app--soft' : ''}" type="button" data-cn-go="${a.go}" data-who="${p.id}"${a.room ? ` data-room="${a.room}"` : ''}${a.go ? '' : ' disabled'}>${esc(a.label)}</button>`;
/** The one line that says what they are doing, in words. */
export function activity(w: World, p: Person): string {
  const n = shown(w, p);
  if (p.rel === 'received') return 'Wants to connect';
  if (n.k === 'off') return p.rel === 'connected' ? n.seen ?? '' : '';
  return n.k === 'private' ? 'In a private Session' : n.k === 'dnd' ? [n.label, 'Do Not Disturb'].filter(Boolean).join(' · ') : n.label || line(n) || 'Online';
}
export const mutualWords = (w: World, p: Person): string => { const m = p.mutual.map((id) => by(w, id)).filter((x) => x && x.rel === 'connected' && x.id !== p.id), n = m.length + p.more; return !m.length ? '' : n <= 2 ? 'You both know ' + m.slice(0, n).map(first).join(' and ') : `You both know ${first(m[0]!)}, ${m[1] ? first(m[1]) + ' and ' + (n - 2) : 'and ' + (n - 1)} more`; };
export function quickHtml(w: World, p: Person): string {
  const n = shown(w, p), r = room(w, n.s), host = r && by(w, r.host), ours = p.rel !== 'connected' ? mutualWords(w, p) : '';
  const head = r
    ? `<h2 id="cn-h">${esc(r.title)}</h2><p>${esc(host!.name)} is hosting${host !== p ? `, ${esc(first(p))} is in` : ''}</p><p class="cn-q__l"><i class="lvr__dot" aria-hidden="true"></i>${r.in.length} of ${r.cap} here · Looking for ${esc(r.need)}</p>`
    : `<h2 id="cn-h">${esc(p.name)}${p.v ? SEAL_SVG : ''}</h2><p>${esc(p.role)}</p>${activity(w, p) ? `<p class="cn-q__l">${n.k === 'off' || p.rel === 'received' ? '' : mark(n.k === 'private' ? { k: 'online' } : n)}${esc(activity(w, p))}</p>` : ''}`;
  const say = (p.rel === 'connected' && (n.k === 'available' || n.k === 'doing')) || p.rel === 'received' ? p.note : '';
  return `<div class="cn-q__t">${head}${say && !r ? `<p class="cn-q__say">“${esc(say)}”</p>` : ''}${ours ? `<p class="cn-q__m">${esc(ours)}</p>` : ''}</div><div class="cn-q__a">${acts(w, p).map((a) => act(p, a, 'btn-app--block')).join('')}<button class="cn-q__v" type="button" data-cn-go="profile">View profile</button></div>`;
}
const TABS = ['Posts', 'Works', 'Library', 'Credits'] as const;
const workBig = (k: Work) => `<div class="cn-feat${k.wide ? ' cn-feat--wide' : ''}"><button type="button" ${k.snd ? sndAttr(k.snd) : 'data-cn-say="this work’s own page"'} aria-label="${k.snd ? 'Play' : 'Open'} ${esc(k.title)}"><span class="cn-feat__a" style="${bg(k.art)}">${k.snd ? ICON.play : ''}</span><span class="cn-feat__t"><small>Featured</small><b>${esc(k.title)}</b><span>${esc(k.sub)}</span>${k.snd ? waveSvg(k.snd.peaks, WAVE.narrow, 'cn-snd__w') : ''}</span></button></div>`;
export function profileHtml(w: World, p: Person): string {
  const n = shown(w, p), r = room(w, n.s), a = acts(w, p), mw = mutualWords(w, p), m = p.mutual.map((id) => by(w, id)).filter((x) => x?.rel === 'connected' && x !== p);
  const pair: Act[] = a.length > 1 ? a.slice(0, 2).map((x) => (x.go === 'message' ? { ...x, label: 'Message' } : x)) : p.rel === 'none' || p.rel === 'sent' ? [...a, { label: p.following ? 'Following' : 'Follow', go: 'follow', soft: true }] : a[0]!.go === 'message' ? [{ ...a[0]!, label: 'Message' }, { label: 'Ask for a time', go: 'time', soft: true }] : a;
  const tiles = p.posts.map((t) => (t.snd ? `<button class="cn-tile cn-tile--s" type="button" ${sndAttr(t.snd)} style="${bg(t.snd.art)}" aria-label="Play ${esc(t.snd.title)}">${ICON.play}${waveSvg(t.snd.peaks, WAVE.tile, 'cn-tile__w')}</button>` : t.art ? `<button class="cn-tile" type="button" data-cn-say="this post" aria-label="Open post" style="${bg(t.art)}"></button>` : `<button class="cn-tile cn-tile--t" type="button" data-cn-say="this post"><span>${esc(t.say!)}</span></button>`)).join('');
  const none = (t: string) => `<p class="hm-none">${esc(t)}</p>`;
  return `<div class="cn-p__id"><h2>${esc(p.name)}${p.v ? SEAL_SVG : ''}</h2><p>@${esc(p.id)}</p></div>` +
    `<dl class="cn-st">${([['Works', p.n[0]], ['Followers', p.n[1]], ['Connections', p.n[2]]] as [string, number][]).map(([k, v]) => `<div><button type="button" data-cn-go="${k === 'Works' ? 'works' : 'people'}" data-list="${k}"><dd>${count(v)}</dd><dt>${k}</dt></button></div>`).join('')}</dl>` +
    `<p class="cn-p__r">${esc(p.role)}${p.also.length ? ` <span>+${p.also.length}</span>` : ''}</p><p class="cn-p__c">${esc(p.city)}${!r && activity(w, p) && p.rel === 'connected' ? ` · <em>${n.k === 'off' ? '' : '<i class="on-dot" aria-hidden="true"></i>'}${esc(activity(w, p))}</em>` : ''}</p>` +
    (p.bio ? `<p class="cn-p__b">${esc(p.bio)}</p>` : '') +
    (mw ? `<button class="cn-p__m" type="button" data-cn-go="people" data-list="Mutual">${faces(w, m.map((x) => x.id), 3)}<span>${esc(mw)}</span></button>` : '') +
    (r ? `<div class="cn-p__s"><span style="${bg(r.art)}"></span><div><b>${esc(r.title)}</b><small><i class="lvr__dot" aria-hidden="true"></i>${r.in.length} of ${r.cap} here · Looking for ${esc(r.need)}</small></div></div>` : '') +
    `<div class="cn-p__a">${pair.map((x) => act(p, x.go === 'start' ? { ...x, label: 'Start session' } : x.go === 'message' ? { ...x, label: 'Message' } : x)).join('')}<button class="btn-app btn-app--soft cn-p__x" type="button" data-cn-more="${p.id}" aria-haspopup="menu" aria-label="More">${ICON.more}</button></div>` +
    (p.works[0] ? workBig(p.works[0]) : '') +
    `<div class="cn-tabs" role="tablist" aria-label="${esc(p.name)}">${TABS.map((t, i) => `<button type="button" role="tab" id="cn-t${i}" aria-controls="cn-pn${i}" aria-selected="${i === 0}" tabindex="${i ? -1 : 0}" data-cn-tab="${i}">${t}</button>`).join('')}<i aria-hidden="true"></i></div>` +
    `<div class="cn-pn" id="cn-pn0" role="tabpanel" aria-labelledby="cn-t0">${tiles ? `<div class="cn-tiles">${tiles}</div>` : none('No posts yet.')}</div>` +
    `<div class="cn-pn" id="cn-pn1" role="tabpanel" aria-labelledby="cn-t1" hidden>${p.works.length ? `<div class="cn-works">${p.works.map((k) => `<button type="button" ${k.snd ? sndAttr(k.snd) : 'data-cn-say="this work’s own page"'}><span style="${bg(k.art)}">${k.snd ? ICON.play : ''}</span><b>${esc(k.title)}</b><small>${esc(k.sub)}</small></button>`).join('')}</div>` : none('No works yet.')}</div>` +
    `<div class="cn-pn" id="cn-pn2" role="tabpanel" aria-labelledby="cn-t2" hidden>${p.sounds.length ? `<ul class="cn-snds" role="list">${p.sounds.map((s) => sndRow(s, s.kind)).join('')}</ul>` : none('No sounds you can hear yet.')}</div>` +
    `<div class="cn-pn" id="cn-pn3" role="tabpanel" aria-labelledby="cn-t3" hidden>${p.credits.length ? `<ul class="cn-cr" role="list">${p.credits.map(([t, who, role, art]) => `<li><span style="${bg(art)}"></span><div><b>${esc(t)}</b><small>${esc(who)}</small></div><em>${esc(role)}</em></li>`).join('')}</ul>` : none('No credits yet.')}</div>`;
}
/** Where joining leads. The call itself is Discord's, so nothing here pretends to hear anybody. */
export function roomHtml(w: World, r: Room): string {
  const host = by(w, r.host);
  return `<h2 tabindex="-1">${esc(r.title)}</h2><p>${esc(host.name)} is hosting · Looking for ${esc(r.need)}</p><ul role="list">${r.in.map((id) => by(w, id)).map((p) => `<li><span class="on-p__pic">${facePic(p.photo || null, '', false, p.name)}</span><b>${esc(first(p))}</b>${p === host ? '<small>Host</small>' : `<small>${esc(p.role)}</small>`}</li>`).join('')}<li class="cn-r__me"><span class="on-p__pic">${facePic(w.me.photo, '', false, w.me.name)}</span><b>You</b><small>Just joined</small></li></ul><p class="cn-r__n">${r.in.length + 1} of ${r.cap} here. In Opus the call opens in Discord.</p><button class="btn-app btn-app--soft btn-app--block" type="button" data-cn-go="leave" data-room="${r.id}">Leave session</button>`;
}
export function addHtml(w: World): string {
  const asks = w.people.filter((p) => p.rel === 'received'), meet = w.people.filter((p) => p.rel === 'none' || p.rel === 'sent').filter((p) => p.photo).slice(0, 5);
  const li = (p: Person, b: string) => `<li><button type="button" data-cn="${p.id}">${facePic(p.photo, '', false, p.name)}<span><b>${esc(p.name)}</b><small>${esc([p.role, mutualWords(w, p)].filter(Boolean).join(' · '))}</small></span></button>${b}</li>`;
  return (asks.length ? `<h3>Waiting for you</h3><ul role="list">${asks.map((p) => li(p, `<button class="btn-app btn-app--sm" type="button" data-cn-go="accept" data-who="${p.id}">Accept</button>`)).join('')}</ul>` : '') +
    `<h3>People to meet</h3><ul role="list">${meet.map((p) => li(p, `<button class="btn-app btn-app--soft btn-app--sm" type="button" data-cn-go="${p.rel === 'sent' ? 'withdraw' : 'connect'}" data-who="${p.id}">${p.rel === 'sent' ? 'Requested' : 'Connect'}</button>`)).join('')}</ul><button class="btn-app btn-app--soft btn-app--block" type="button" data-cn-say="your personal invitations">Invite someone you create with</button>`;
}
