/**
 * The wording of every notification, in one place (shared by Home's "For you" list and notification email).
 * A notification says who did what and gives one place to act. Add a kind here when a feature starts sending it;
 * an unknown kind is skipped by the list, never shown as raw text.
 */
import { esc } from './html.ts';

export interface NoticeData { title?: string; href?: string }
export interface NoticeText { /** After the person's name: "asked to join Late Night Session". */ line: string; /** Button label. */ act: string; /** Where the button goes. */ href: string }

const t = (d: NoticeData, fallback: string) => (d.title ? d.title.slice(0, 80) : fallback);

type Maker = (d: NoticeData, refId: string | null) => NoticeText;
const KINDS: Record<string, Maker> = {
  connection_request: () => ({ line: 'wants to connect', act: 'Answer', href: '/network?tab=requests' }),
  connection_accepted: () => ({ line: 'accepted your connection', act: 'Message', href: '/network' }),
  session_invite: (d, id) => ({ line: `invited you to ${t(d, 'a session')}`, act: 'Open', href: d.href || `/sessions/${id}` }),
  session_request: (d, id) => ({ line: `asked to join ${t(d, 'your session')}`, act: 'Answer', href: d.href || `/sessions/${id}` }),
  session_accepted: (d, id) => ({ line: `let you into ${t(d, 'the session')}`, act: 'Open', href: d.href || `/sessions/${id}` }),
  session_declined: (d, id) => ({ line: `couldn’t fit you in ${t(d, 'the session')}`, act: 'Sessions', href: d.href || '/world?show=sessions' }),
  session_joined: (d, id) => ({ line: `joined ${t(d, 'your session')}`, act: 'Open', href: d.href || `/sessions/${id}` }),
  session_host: (d, id) => ({ line: `made you the host of ${t(d, 'the session')}`, act: 'Open', href: d.href || `/sessions/${id}` }),
  credit_request: (d, id) => ({ line: `credited you on ${t(d, 'their work')}`, act: 'Review', href: d.href || `/r/${id}` }),
  credit_accepted: (d, id) => ({ line: `confirmed their credit on ${t(d, 'your work')}`, act: 'View', href: d.href || `/r/${id}` }),
  credit_added: (d, id) => ({ line: `added a credit on ${t(d, 'your work')}`, act: 'View', href: d.href || `/r/${id}` }),
  // A member asks to be credited on somebody's work; its owner answers. A correction is only ever a suggestion.
  credit_ask: (d, id) => ({ line: `says they worked on ${t(d, 'your work')}`, act: 'Review', href: d.href || `/works/${id}/credits` }),
  credit_approved: (d, id) => ({ line: `confirmed your credit on ${t(d, 'their work')}`, act: 'View', href: d.href || `/r/${id}` }),
  credit_correction: (d, id) => ({ line: `suggested a correction to the credits on ${t(d, 'your work')}`, act: 'Review', href: d.href || `/works/${id}/credits` }),
  credit_corrected: (d, id) => ({ line: `updated the credits on ${t(d, 'their work')}`, act: 'View', href: d.href || `/r/${id}` }),
  booking_request: (d) => ({ line: `asked to book ${t(d, 'your studio')}`, act: 'Answer', href: d.href || '/business' }),
  booking_answer: (d) => ({ line: `answered your booking at ${t(d, 'the studio')}`, act: 'Open', href: d.href || '/account/bookings' }),
  // The feed (sent by src/server/feed.ts and posts.ts). None of these waits for an answer and none is emailed.
  follow: (d) => ({ line: 'followed you', act: 'View', href: d.href || '/network' }),
  post_like: (d, id) => ({ line: 'liked your post', act: 'View', href: d.href || `/p/${id}` }),
  post_comment: (d, id) => ({ line: 'commented on your post', act: 'Read', href: d.href || `/p/${id}` }),
  post_reply: (d, id) => ({ line: 'replied to your comment', act: 'Read', href: d.href || `/p/${id}` }),
  post_repost: (d, id) => ({ line: 'reposted your post', act: 'View', href: d.href || `/p/${id}` }),
  // Demos (sent by src/server/demos.ts).
  demo_contribute_request: (d, id) => ({ line: `asked to contribute to ${t(d, 'your sound')}`, act: 'Answer', href: d.href || `/sounds/${id}` }),
  demo_session_request: (d, id) => ({ line: `asked for a session on ${t(d, 'your sound')}`, act: 'Answer', href: d.href || `/sounds/${id}` }),
  demo_request_accepted: (d, id) => ({ line: `accepted your request on ${t(d, 'a sound')}`, act: 'Open', href: d.href || `/sounds/${id}` }),
  demo_request_declined: (d, id) => ({ line: `declined your request on ${t(d, 'a sound')}`, act: 'Open', href: d.href || `/sounds/${id}` }),
  demo_invited: (d, id) => ({ line: `shared ${t(d, 'a sound')} with you`, act: 'Listen', href: d.href || `/sounds/${id}` }),
  demo_contribution: (d, id) => ({ line: `sent a contribution to ${t(d, 'your sound')}`, act: 'Listen', href: d.href || `/sounds/${id}` }),
  demo_review: (d, id) => ({ line: `answered your contribution on ${t(d, 'a sound')}`, act: 'Open', href: d.href || `/sounds/${id}` }),
  demo_version: (d, id) => ({ line: `added a new version of ${t(d, 'a sound')}`, act: 'Listen', href: d.href || `/sounds/${id}` }),
  demo_feedback: (d, id) => ({ line: `left feedback on ${t(d, 'your sound')}`, act: 'Read', href: d.href || `/sounds/${id}` }),
  // Session requests between creatives (sent by src/server/session-requests.ts). No payments.
  sreq_new: (d, id) => ({ line: `requested a ${t(d, 'session')}`, act: 'Answer', href: d.href || '/sessions/requests' }),
  sreq_proposed: (d, id) => ({ line: `proposed a new time for the ${t(d, 'session')}`, act: 'Answer', href: d.href || '/sessions/requests' }),
  sreq_accepted: (d, id) => ({ line: `confirmed the ${t(d, 'session')}`, act: 'Open', href: d.href || '/sessions/requests' }),
  sreq_declined: (d) => ({ line: `declined the ${t(d, 'session')}`, act: 'Requests', href: d.href || '/sessions/requests' }),
  // Informational: the session is gone, so there is nothing to open.
  sreq_canceled: (d) => ({ line: `canceled the ${t(d, 'session')}`, act: '', href: '' }),
  // Services and paid projects (sent by src/server/services.ts). Always worded as paid work.
  service_inquiry: (d, id) => ({ line: `asked about your service ${t(d, '')}`.trim(), act: 'Reply', href: d.href || `/projects/${id}` }),
  opportunity_proposal: (d, id) => ({ line: `sent a proposal for ${t(d, 'your paid opportunity')}`, act: 'Read', href: d.href || `/projects/${id}` }),
  service_proposal: (d, id) => ({ line: `sent you a proposal for ${t(d, 'your project')}`, act: 'Read', href: d.href || `/projects/${id}` }),
  service_accepted: (d, id) => ({ line: `accepted your proposal for ${t(d, 'the project')}`, act: 'Open', href: d.href || `/projects/${id}` }),
  service_declined: (d, id) => ({ line: `declined ${t(d, 'the project')}`, act: 'Open', href: d.href || `/projects/${id}` }),
  service_paid: (d, id) => ({ line: `paid for ${t(d, 'the project')} (test). You can start`, act: 'Open', href: d.href || `/projects/${id}` }),
  service_delivered: (d, id) => ({ line: `delivered ${t(d, 'your project')}`, act: 'Review', href: d.href || `/projects/${id}` }),
  service_revision: (d, id) => ({ line: `asked for changes on ${t(d, 'the project')}`, act: 'Open', href: d.href || `/projects/${id}` }),
  service_completed: (d, id) => ({ line: `approved ${t(d, 'the project')}`, act: 'Open', href: d.href || `/projects/${id}` }),
  service_cancelled: (d, id) => ({ line: `cancelled ${t(d, 'the project')}`, act: 'Open', href: d.href || `/projects/${id}` }),
  service_disputed: (d, id) => ({ line: `raised a problem on ${t(d, 'a project')}`, act: 'Open', href: d.href || `/projects/${id}` }),
  service_resolved: (d, id) => ({ line: `resolved ${t(d, 'your project')}`, act: 'Open', href: d.href || `/projects/${id}` }),
};

/** A link a notification may carry: a path on this site only. */
export const safeHref = (h: unknown): string => (typeof h === 'string' && /^\/(?!\/)[\w\-./?=&%#~]*$/.test(h) && h.length <= 200 ? h : '');

export function noticeText(kind: string, data: NoticeData, refId: string | null): NoticeText | null {
  const make = KINDS[kind];
  if (!make) return null;
  const clean: NoticeData = { title: typeof data?.title === 'string' ? data.title : undefined, href: safeHref(data?.href) || undefined };
  return make(clean, refId);
}
export const NOTICE_KINDS = Object.keys(KINDS);
/** Kinds that wait for the member's answer; they stay at the top of "For you". */
export const NEEDS_ANSWER = new Set(['connection_request', 'credit_request', 'credit_ask', 'session_invite', 'session_request', 'booking_request', 'demo_contribute_request', 'demo_session_request', 'sreq_new', 'sreq_proposed', 'service_inquiry', 'opportunity_proposal', 'service_proposal', 'service_delivered']);

/** What is true right now between the member and the person or thing a notification is about (read fresh by src/server/notify.ts). */
export interface NoticeFacts { /** The connection's own status. */ conn?: string; connId?: string | null; /** Do I follow them already? Undefined = following isn't available. */ following?: boolean; /** The Session's state, for an invitation. */ session?: 'live' | 'soon'; /** Can this person still be reached (a published page)? */ handle?: string }
/** A thing the member can do on the spot. `go` is a link; everything else is answered in place. */
export interface NoticeAct { do: 'accept' | 'decline' | 'follow' | 'join' | 'go'; label: string; /** The connection, person or Session it acts on; for `go`, the address. */ on: string; strong?: boolean }

/**
 * The actions a notification offers (Bogo 2026-12-25: "an actionable centre"). They follow what is true now, never what
 * was true when it was sent: a request answered elsewhere, someone already followed or a Session that is over offers nothing old.
 * `done` is the quiet word that stands there instead.
 */
export function noticeActs(kind: string, f: NoticeFacts, text: NoticeText): { acts: NoticeAct[]; done: string } {
  const none = { acts: [], done: '' };
  if (kind === 'connection_request') return f.conn === 'pending' && f.connId ? { acts: [{ do: 'accept', label: 'Accept', on: f.connId, strong: true }, { do: 'decline', label: 'Decline', on: f.connId }], done: '' } : none;
  if (kind === 'connection_accepted') return f.conn === 'accepted' && f.handle ? { acts: [{ do: 'go', label: 'Message', on: '/messages?to=' + encodeURIComponent(f.handle) }], done: '' } : none;
  if (kind === 'follow') return f.following === undefined || !f.handle ? none : f.following ? { acts: [], done: 'Following' } : { acts: [{ do: 'follow', label: 'Follow back', on: f.handle }], done: '' };
  if (kind === 'session_invite') { const id = /^\/sessions\/([\w-]+)$/.exec(text.href)?.[1]; return id && f.session ? { acts: [{ do: 'join', label: f.session === 'live' ? 'Join now' : 'Join', on: id, strong: true }], done: '' } : { acts: [{ do: 'go', label: 'View', on: text.href }], done: '' }; }
  return text.act && text.href ? { acts: [{ do: 'go', label: text.act, on: text.href, strong: NEEDS_ANSWER.has(kind) }], done: '' } : none;
}

/** Those actions as markup, the same in the Notifications panel and on Your Opus. Answered by src/scripts/notice-acts.ts. */
export function noticeActsHtml(x: { id: string; unread: boolean; who: { name: string }; acts: NoticeAct[]; done: string }): string {
  if (!x.acts.length) return x.done ? '<span class="nts__done">' + esc(x.done) + '</span>' : '';
  return '<span class="nts__acts" data-nt-acts>' + x.acts.map((a) => {
    const cls = 'btn-app btn-app--sm' + (a.strong && x.unread ? '' : ' btn-app--ghost'), name = ' aria-label="' + esc(a.label + ': ' + x.who.name) + '"';
    return a.do === 'go' ? '<a class="' + cls + '" href="' + esc(a.on) + '" data-nt-go="' + esc(x.id) + '"' + name + '>' + esc(a.label) + '</a>'
      : '<button class="' + cls + '" type="button" data-nt-do="' + a.do + '" data-on="' + esc(a.on) + '" data-id="' + esc(x.id) + '"' + name + '>' + esc(a.label) + '</button>';
  }).join('') + '</span>';
}
