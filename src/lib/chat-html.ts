/**
 * How Messages is drawn. Pure strings, shared by the page (first paint) and the browser (everything after), so a row
 * or a message looks the same whoever draws it. Every value from a member goes through `esc`. Styles: messages.css.
 */
import { clockTime, dayLabel, emojiOnly, pieces, stamp, wordsOf, type InboxRow, type Msg, type MsgCard, type Shape, type Who } from './chat';
import { SEAL_SVG } from './person';

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const svg = (d: string, w = 1.75) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
export const IC = {
  globe: svg('<circle cx="12" cy="12" r="8.75"/><path d="M3.5 12h17M12 3.25c2.4 2.5 3.6 5.4 3.6 8.75s-1.2 6.25-3.6 8.75c-2.4-2.5-3.6-5.4-3.6-8.75S9.6 5.75 12 3.25Z"/>', 1.6),
  pin: svg('<path d="M9 4h6l-.8 6 3.3 3v1.5h-11V13l3.3-3L9 4ZM12 14.5V20"/>'),
  mute: svg('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4ZM16 9.5l5 5M21 9.5l-5 5"/>'),
  more: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18.5" cy="12" r="1.6"/></svg>',
  back: svg('<path d="M14.5 5.5 8 12l6.5 6.5"/>', 2),
  info: svg('<circle cx="12" cy="12" r="8.75"/><path d="M12 11v5M12 8v.01"/>', 1.6),
  session: svg('<path d="M4 9.5v5M8 6.5v11M12 4v16M16 7.5v9M20 10v4"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>', 2),
  send: svg('<path d="M12 19V5.5M6 11l6-6 6 6"/>', 2.2),
  close: svg('<path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/>', 2),
  reply: svg('<path d="M9.5 6 4.5 11l5 5M5 11h8.5c3.5 0 6 2.2 6 6v1"/>'),
  smile: svg('<circle cx="12" cy="12" r="8.75"/><path d="M8.5 14c.8 1.3 2 2 3.5 2s2.7-.7 3.5-2M9 9.5v.01M15 9.5v.01"/>', 1.6),
  compose: svg('<path d="M12.5 4.5H7a2.5 2.5 0 0 0-2.5 2.5v10A2.5 2.5 0 0 0 7 19.5h10a2.5 2.5 0 0 0 2.5-2.5v-5.5M10 14l.6-2.8L18 3.8a1.55 1.55 0 0 1 2.2 2.2l-7.4 7.4L10 14Z"/>'),
  down: svg('<path d="M12 5v13.5M6 13l6 6 6-6"/>', 2),
  check: svg('<path d="m5.5 12.5 4.2 4.2 8.8-9.2"/>', 2.2),
  search: svg('<circle cx="11" cy="11" r="6.25"/><path d="m16 16 4 4"/>'),
  play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.2v13.6a.6.6 0 0 0 .92.5l10.5-6.8a.6.6 0 0 0 0-1L8.92 4.7A.6.6 0 0 0 8 5.2Z"/></svg>',
};

/** A person's circle. The live marks (Online, in a Session) are drawn on it by live-status.ts from `data-pid`. */
export const pic = (p: { photo: string | null; pid?: string }, cls = '') =>
  '<span class="ms-pic' + (cls ? ' ' + cls : '') + (p.photo ? '' : ' st-blank') + '"' + (p.pid ? ' data-pid="' + esc(p.pid) + '" data-face' : '') + '>' +
  (p.photo ? '<img src="' + esc(p.photo) + '" alt="" loading="lazy" decoding="async" />' : '') + '</span>';
const seal = (on: boolean) => (on ? '<span class="ms-seal" role="img" aria-label="Verified">' + SEAL_SVG + '</span>' : '');
export const nameHtml = (w: { name: string; verified?: boolean }) => '<b class="ms-name">' + esc(w.name) + '</b>' + seal(!!w.verified);

// ---------- the inbox ----------
/** `t` is the viewer's clock; the server's first paint is corrected in the browser the moment it runs. */
export function rowHtml(r: InboxRow, t: number, o: { selected?: boolean; menu?: boolean } = {}): string {
  const hasDraft = r.preview.startsWith('Draft: ');
  const label = r.name + (r.verified ? ', verified' : '') + (r.unread ? ', unread' : '') + (r.pinned ? ', pinned' : '') + (r.muted ? ', muted' : '') + '. ' + r.preview + (r.at ? '. ' + stamp(r.at, t) : '');
  return '<a class="ms-row' + (r.unread ? ' is-new' : '') + (r.muted ? ' is-quiet' : '') + '" href="' + esc(r.href) + '" data-thread="' + esc(r.key) + '"' + (o.selected ? ' aria-current="true"' : '') + ' aria-label="' + esc(label) + '">' +
    (r.kind === 'global' ? '<span class="ms-pic ms-pic--globe">' + IC.globe + '</span>' : pic(r, r.kind === 'grp' ? 'ms-pic--sq' : '')) +
    '<span class="ms-row__w"><span class="ms-row__t">' + nameHtml(r) + (r.tag ? '<span class="ms-row__tag">' + esc(r.tag) + '</span>' : '') +
    (r.muted ? '<span class="ms-row__ic">' + IC.mute + '</span>' : '') + (r.pinned && r.kind !== 'global' ? '<span class="ms-row__ic">' + IC.pin + '</span>' : '') + '</span>' +
    '<span class="ms-row__p">' + (hasDraft ? '<i>Draft:</i> ' + esc(r.preview.slice(7)) : esc(r.preview)) + '</span></span>' +
    '<span class="ms-row__r">' + (r.at ? '<time data-at="' + r.at + '">' + esc(stamp(r.at, t)) + '</time>' : '<time></time>') + '<span class="ms-dot" aria-hidden="true"></span></span></a>' +
    (o.menu === false ? '' : '<button class="ms-row__m" type="button" data-row-menu="' + esc(r.key) + '" aria-haspopup="menu" aria-expanded="false" aria-label="' + esc('Options for ' + r.name) + '">' + IC.more + '</button>');
}
export const rowsSkeleton = (n = 7) => Array.from({ length: n }, (_, i) => '<li class="ms-li ms-li--skel" aria-hidden="true"><span class="ms-row"><span class="ms-pic skel"></span><span class="ms-row__w"><span class="skel ms-sk" style="width:' + [42, 55, 36, 48][i % 4] + '%"></span><span class="skel ms-sk" style="width:' + [78, 64, 86, 58][i % 4] + '%"></span></span></span></li>').join('');

/** A person who can be written to: search results, the new-message list, suggestions. */
export const personRow = (p: Who & { connected?: boolean; sub?: string }) =>
  '<button class="ms-row ms-row--person" type="button" data-message-handle="' + esc(p.handle) + '">' + pic(p) +
  '<span class="ms-row__w"><span class="ms-row__t">' + nameHtml(p) + '</span><span class="ms-row__p">' + esc(p.sub ?? '@' + p.handle + (p.connected === false ? ' · Message request' : '')) + '</span></span></button>';

export const stateHtml = (o: { title: string; text?: string; act?: string; cls?: string; icon?: string }) =>
  '<div class="ms-state' + (o.cls ? ' ' + o.cls : '') + '">' + (o.icon ? '<span class="ms-state__ic">' + o.icon + '</span>' : '') + '<p class="ms-state__t">' + esc(o.title) + '</p>' + (o.text ? '<p class="ms-state__s">' + esc(o.text) + '</p>' : '') + (o.act ?? '') + '</div>';

// ---------- shared things ----------
const clock = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const GONE: Record<MsgCard['kind'], string> = { session: 'This Session isn’t open to you', sound: 'This sound isn’t available to you', release: 'This release isn’t available', profile: 'This profile isn’t available', post: 'This post isn’t available' };

/** The measured waveform as fine strokes; nothing is drawn for a file that was never measured. */
export function waveHtml(peaks: number[] | null, n = 44): string {
  if (!peaks?.length) return '<span class="ms-wave ms-wave--flat"></span>';
  const top = Math.max(...peaks, 1), bars: string[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.floor((i * peaks.length) / n), b = Math.max(a + 1, Math.floor(((i + 1) * peaks.length) / n));
    const h = Math.max(1, Math.round((Math.max(...peaks.slice(a, b)) / top) * 22));
    bars.push('<path d="M' + (i * 4 + 1) + ' ' + (12 - h / 2) + 'v' + h + '"/>');
  }
  const s = '<svg viewBox="0 0 ' + (n * 4 - 2) + ' 24" preserveAspectRatio="none" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">' + bars.join('') + '</svg>';
  return '<span class="ms-wave">' + s + '<span class="ms-wave__on">' + s + '</span></span>';
}

export function cardHtml(c: MsgCard, key: string): string {
  if (c.gone) return '<span class="ms-card ms-card--gone">' + esc(GONE[c.kind]) + '</span>';
  if (c.kind === 'session' && c.session) {
    const s = c.session, live = s.state === 'live', over = s.state === 'ended';
    const act = over ? 'View Session' : s.seat === 'host' || s.seat === 'accepted' ? 'Open Session' : s.seat === 'invited' ? (live ? 'Join Session' : 'View invite') : s.seat === 'requested' ? 'Asked to join' : s.count >= s.spots ? 'Session is full' : live ? 'Ask to join' : 'View Session';
    return '<a class="ms-card ms-card--ses' + (live ? ' is-live' : over ? ' is-over' : '') + '" href="' + esc(c.href) + '">' +
      '<span class="ms-card__k">' + (live ? '<i class="ms-live"></i>Live' : over ? 'Ended' : esc(s.when)) + (s.private ? ' · Private' : '') + '</span>' +
      '<b class="ms-card__t">' + esc(c.title) + '</b><span class="ms-card__s">' + esc(c.sub) + '</span>' +
      '<span class="ms-card__f"><span class="ms-faces">' + s.faces.slice(0, 4).map((f) => pic({ photo: f })).join('') + '</span><span>' + (over ? s.count + (s.count === 1 ? ' person' : ' people') : s.count + ' of ' + s.spots + ' in') + '</span></span>' +
      '<span class="ms-card__b">' + esc(act) + '</span></a>';
  }
  if (c.kind === 'sound' && c.audio) {
    return '<div class="ms-card ms-card--snd" data-snd="' + esc(c.audio.src) + '" data-title="' + esc(c.title) + '" data-by="' + esc(c.sub) + '" data-cover="' + esc(c.cover ?? '') + '" data-href="' + esc(c.href) + '" data-ms="' + c.audio.ms + '" data-key="' + esc(key) + '">' +
      '<button class="ms-snd__p" type="button" data-snd-play aria-label="' + esc('Play ' + c.title) + '">' + (c.cover ? '<img src="' + esc(c.cover) + '" alt="" loading="lazy" decoding="async" />' : '') + '<span class="ms-snd__ic"><span class="i-play">' + IC.play + '</span><span class="i-pause"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7.5 5h3v14h-3zM13.5 5h3v14h-3z"/></svg></span></span></button>' +
      '<span class="ms-snd__w"><a class="ms-card__t" href="' + esc(c.href) + '">' + esc(c.title) + '</a><span class="ms-card__s">' + esc(c.sub) + '</span>' +
      '<button class="ms-snd__seek" type="button" data-snd-seek aria-label="Seek. The arrow keys move five seconds">' + waveHtml(c.audio.peaks) + '</button></span><span class="ms-snd__d" data-snd-time>' + clock(c.audio.ms) + '</span></div>';
  }
  return '<a class="ms-card ms-card--link" href="' + esc(c.href) + '"><span class="ms-card__pic' + (c.kind === 'profile' || (c.kind === 'post' && !c.cover) ? ' is-round' : '') + (c.cover ? '' : ' st-blank') + '">' + (c.cover ? '<img src="' + esc(c.cover) + '" alt="" loading="lazy" decoding="async" />' : '') + '</span>' +
    '<span class="ms-card__w"><b class="ms-card__t">' + esc(c.title) + '</b><span class="ms-card__s">' + esc(c.sub) + '</span></span></a>';
}

// ---------- a message ----------
/** What the browser adds to a message it is showing: one on its way, one that failed, a group's shared Session. */
export interface LiveMsg extends Msg {
  cid?: string; state?: 'sending' | 'failed'; error?: string;
  ask?: { title: string; detail: string; when: string; href: string | null; going: number; my: 'going' | 'no' | null; over: boolean };
}
const textHtml = (body: string) => pieces(body).map((p) => (p.href ? '<a href="' + esc(p.href) + '" target="_blank" rel="noopener noreferrer nofollow">' + esc(p.text) + '</a>' : esc(p.text))).join('');

export function msgHtml(m: LiveMsg, s: Shape, o: { t: number; named: boolean; /** The other person's first name, for "Dre: ..." above a reply. */ who?: string; tools: boolean; status?: string; fresh?: boolean }): string {
  const day = s.day ? '<p class="ms-day"><span>' + esc(dayLabel(m.at, o.t)) + '</span></p>' : '';
  const fresh = o.fresh ? '<p class="ms-new"><span>New</span></p>' : '';
  const words = m.card ? wordsOf(m.body) : m.body, big = !m.removed && !m.card && emojiOnly(m.body);
  const who = o.named && !m.mine && m.by;
  const bubble = m.removed ? '<span class="ms-b ms-b--gone">Message removed</span>'
    : (words ? '<span class="ms-b' + (big ? ' ms-b--big' : '') + '">' + textHtml(words) + '</span>' : '');
  const ask = m.ask ? '<span class="ms-card ms-card--ses"><span class="ms-card__k">' + esc(m.ask.when) + '</span><b class="ms-card__t">' + esc(m.ask.title) + '</b>' + (m.ask.detail ? '<span class="ms-card__s">' + esc(m.ask.detail) + '</span>' : '') +
    '<span class="ms-card__f"><span>' + m.ask.going + ' going</span></span>' + (m.ask.over ? '' : '<span class="ms-ask"><button type="button" data-rsvp="going" aria-pressed="' + (m.ask.my === 'going') + '">Going</button><button type="button" data-rsvp="no" aria-pressed="' + (m.ask.my === 'no') + '">Can’t</button></span>') + '</span>' : '';
  const reply = m.reply ? '<button class="ms-q" type="button" data-jump="' + m.reply.id + '"><span>' + esc(m.reply.mine ? 'You' : m.reply.by || o.who || 'Reply') + '</span>' + esc(m.reply.body) + '</button>' : '';
  const reacts = m.reactions?.length ? '<span class="ms-re">' + m.reactions.map((r) => '<button type="button" data-react="' + esc(r.emoji) + '" aria-pressed="' + r.mine + '" aria-label="' + esc(r.emoji + ', ' + r.n + (r.mine ? ', yours' : '')) + '">' + esc(r.emoji) + (r.n > 1 ? '<span>' + r.n + '</span>' : '') + '</button>').join('') + '</span>' : '';
  const tools = o.tools && !m.removed && !m.state ? '<span class="ms-tools"><button type="button" data-msg-menu aria-haspopup="menu" aria-expanded="false" aria-label="Message options">' + IC.more + '</button></span>' : '';
  const foot = m.state === 'failed' ? '<p class="ms-foot ms-foot--bad" role="alert">' + esc(m.error || 'Not sent.') + ' <button type="button" data-retry>Try again</button> <button type="button" data-drop>Delete</button></p>'
    : o.status ? '<p class="ms-foot">' + esc(o.status) + '</p>' : '';
  return day + fresh + '<div class="ms-m' + (m.mine ? ' is-mine' : '') + (s.first ? ' is-first' : '') + (s.last ? ' is-last' : '') + (m.state ? ' is-' + m.state : '') + '">' +
    (o.named && !m.mine ? (s.last && m.by ? (m.by.handle ? '<a class="ms-m__a" href="/' + esc(m.by.handle) + '" tabindex="-1" aria-hidden="true">' + pic(m.by) + '</a>' : '<span class="ms-m__a">' + pic(m.by) + '</span>') : '<span class="ms-m__a"></span>') : '') +
    '<div class="ms-m__c">' + (who && s.first ? '<p class="ms-m__n">' + (m.by!.handle ? '<a href="/' + esc(m.by!.handle) + '">' + esc(m.by!.name) + '</a>' : esc(m.by!.name)) + seal(m.by!.verified) + (m.by!.city ? '<span>' + esc(m.by!.city) + '</span>' : '') + '</p>' : '') +
    reply + '<div class="ms-m__b">' + '<div class="ms-m__s" title="' + esc(clockTime(m.at)) + '">' + bubble + (m.card ? cardHtml(m.card, String(m.id || m.cid)) : '') + ask + reacts + '</div>' + tools + '</div>' +
    '<span class="sr-only">' + esc((m.mine ? 'You, ' : m.by ? m.by.name + ', ' : '') + clockTime(m.at)) + '</span>' + foot + '</div></div>';
}
export const threadSkeleton = () => '<div class="ms-sklog" aria-hidden="true">' + [[0, 46], [0, 30], [1, 38], [0, 54], [1, 26], [1, 44]].map(([me, w]) => '<span class="skel' + (me ? ' is-mine' : '') + '" style="width:' + w + '%"></span>').join('') + '</div>';
