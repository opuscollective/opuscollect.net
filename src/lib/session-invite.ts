/**
 * A Session shared in a conversation, drawn as an invitation you can act on: what it is, whether it is happening, who
 * is in, and one action. This file decides the state and builds the markup; how it looks is CSS on that markup
 * (messages.css, and the three treatments being compared in look.css).
 *
 * It shows only what the server already decided this viewer may see (dm-refs.ts builds the card per viewer, on every
 * read). A Session they may not open says so and nothing else: no title, host, people or count.
 */
import { facePic } from './person.ts';
import { esc } from './html.ts';

export interface InviteSession { state: 'live' | 'upcoming' | 'ended'; host: string; faces: (string | null)[]; count: number; spots: number; seat: string | null; when: string; private: boolean; locked?: boolean }
export interface InviteCard { href: string; title: string; sub: string; gone?: boolean; session?: InviteSession }
/** `joining` and `failed` happen in the browser after a press; `expired` is an invitation whose time passed unanswered. */
export type InviteState = 'live' | 'ask' | 'asked' | 'declined' | 'locked' | 'in' | 'full' | 'upcoming' | 'ended' | 'expired' | 'gone' | 'joining' | 'failed';

export function inviteState(c: InviteCard): InviteState {
  const s = c.session;
  if (c.gone || !s) return 'gone';
  if (s.state === 'ended') return s.seat === 'invited' ? 'expired' : 'ended';
  if (s.seat === 'host' || s.seat === 'accepted') return 'in';
  // The host already answered, and the server takes no second request: never offer one.
  if (s.seat === 'declined') return 'declined';
  if (s.state === 'upcoming') return s.seat === 'requested' ? 'asked' : 'upcoming';
  if (s.seat === 'requested') return 'asked';
  if (s.count >= s.spots) return 'full';
  if (s.seat === 'invited') return 'live'; // the host chose them, so a locked room still opens
  return s.locked ? 'locked' : 'ask';
}

const LABEL: Record<InviteState, string> = { live: 'Join Session', ask: 'Ask to join', asked: 'Asked to join', declined: 'Not this time', locked: 'Room is locked', in: 'Open Session', full: 'Session is full', upcoming: 'View Session', ended: 'View Session', expired: 'View Session', gone: '', joining: 'Joining', failed: 'Try again' };
/** Nothing to press: said as words, not drawn as a button that does nothing. */
const QUIET = new Set<InviteState>(['asked', 'declined', 'locked', 'full']);
export const inviteAction = (c: InviteCard, state = inviteState(c)) => state === 'upcoming' && c.session?.seat === 'invited' ? 'Answer invite'
  : state === 'in' && c.session?.state === 'upcoming' ? 'View details'
  : state === 'asked' && c.session?.host ? 'Waiting for ' + c.session.host.split(' ')[0] : LABEL[state];

/** Who is there, from where the reader stands: themselves first when they are in it, and the last place when it is the last. */
function people(s: InviteSession, state: InviteState): string {
  if (s.state === 'ended') return s.count + (s.count === 1 ? ' person' : ' people');
  const doing = s.state === 'live' ? 'in' : 'going';
  if (state === 'in') return s.count < 2 ? 'Only you so far' : 'You and ' + (s.count - 1) + (s.count === 2 ? ' other' : ' others');
  if (s.spots - s.count === 1 && state !== 'declined' && state !== 'locked') return s.count + ' ' + doing + ', 1 place left';
  return s.count + ' of ' + s.spots + ' ' + doing;
}

/** Four circles at most, the last of them the number of people not shown. */
const MAX_FACES = 4;
export function inviteHtml(c: InviteCard, force?: InviteState): string {
  const state = force ?? inviteState(c), s = c.session;
  if (state === 'gone' || !s) return '<span class="ms-card ms-card--gone">This Session isn’t open to you</span>';
  const live = s.state === 'live', over = s.state === 'ended';
  const kicker = state === 'expired' ? 'Invitation expired' : over ? 'Ended' : live ? '<i class="ms-live"></i>Live' : esc(s.when);
  const faces = s.faces.slice(0, s.count > MAX_FACES ? MAX_FACES - 1 : MAX_FACES), more = Math.max(0, s.count - faces.length);
  const art = s.faces.find((f): f is string => !!f);
  const label = esc(inviteAction(c, state));
  return '<a class="ms-card ms-card--ses' + (live ? ' is-live' : over ? ' is-over' : '') + '" data-inv="' + state + '" href="' + esc(c.href) + '"' +
    (art && live ? ' style="--inv-art:url(&quot;' + esc(art.replace(/["\\()\s]/g, encodeURIComponent)) + '&quot;)"' : '') + '>' +
    '<span class="ms-card__k">' + kicker + (s.private ? '<em>Private</em>' : '') + '</span>' +
    '<b class="ms-card__t">' + esc(c.title) + '</b><span class="ms-card__s">' + esc(c.sub) + '</span>' +
    '<span class="ms-card__f"><span class="ms-faces" aria-hidden="true">' + faces.map((f) => facePic(f)).join('') + (more && faces.length ? '<b class="ms-faces__n">+' + more + '</b>' : '') + '</span><span>' + people(s, state) + '</span></span>' +
    (state === 'failed' ? '<span class="ms-card__e">Couldn’t reach the Session.</span>' : '') +
    '<span class="ms-card__b' + (QUIET.has(state) ? ' is-quiet' : '') + '">' + label + '</span></a>';
}
