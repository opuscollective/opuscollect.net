/**
 * The wording of every notification, in one place (shared by Home's "For you" list and notification email).
 * A notification says who did what and gives one place to act. Add a kind here when a feature starts sending it;
 * an unknown kind is skipped by the list, never shown as raw text.
 */
export interface NoticeData { title?: string; href?: string }
export interface NoticeText { /** After the person's name: "asked to join Late Night Session". */ line: string; /** Button label. */ act: string; /** Where the button goes. */ href: string }

const t = (d: NoticeData, fallback: string) => (d.title ? d.title.slice(0, 80) : fallback);

type Maker = (d: NoticeData, refId: string | null) => NoticeText;
const KINDS: Record<string, Maker> = {
  connection_request: () => ({ line: 'wants to connect', act: 'Answer', href: '/network?tab=received' }),
  connection_accepted: () => ({ line: 'accepted your connection', act: 'Message', href: '/network' }),
  session_invite: (d, id) => ({ line: `invited you to ${t(d, 'a session')}`, act: 'Open', href: d.href || `/sessions/${id}` }),
  session_request: (d, id) => ({ line: `asked to join ${t(d, 'your session')}`, act: 'Answer', href: d.href || `/sessions/${id}` }),
  session_accepted: (d, id) => ({ line: `let you in to ${t(d, 'the session')}`, act: 'Open', href: d.href || `/sessions/${id}` }),
  session_declined: (d, id) => ({ line: `couldn’t fit you in ${t(d, 'the session')}`, act: 'See sessions', href: d.href || '/world?show=sessions' }),
  session_joined: (d, id) => ({ line: `joined ${t(d, 'your session')}`, act: 'Open', href: d.href || `/sessions/${id}` }),
  credit_added: (d, id) => ({ line: `added a credit on ${t(d, 'your work')}`, act: 'See it', href: d.href || `/r/${id}` }),
  booking_request: (d) => ({ line: `asked to book ${t(d, 'your studio')}`, act: 'Answer', href: d.href || '/business' }),
  booking_answer: (d) => ({ line: `answered your booking at ${t(d, 'the studio')}`, act: 'Open', href: d.href || '/account/bookings' }),
  // Demos (sent by src/server/demos.ts).
  demo_contribute_request: (d, id) => ({ line: `asked to contribute to ${t(d, 'your Demo')}`, act: 'Answer', href: d.href || `/demos/${id}` }),
  demo_session_request: (d, id) => ({ line: `asked for a session on ${t(d, 'your Demo')}`, act: 'Answer', href: d.href || `/demos/${id}` }),
  demo_request_accepted: (d, id) => ({ line: `accepted your request on ${t(d, 'a Demo')}`, act: 'Open', href: d.href || `/demos/${id}` }),
  demo_request_declined: (d, id) => ({ line: `declined your request on ${t(d, 'a Demo')}`, act: 'Open', href: d.href || `/demos/${id}` }),
  demo_invited: (d, id) => ({ line: `shared ${t(d, 'a Demo')} with you`, act: 'Listen', href: d.href || `/demos/${id}` }),
  demo_contribution: (d, id) => ({ line: `sent a contribution to ${t(d, 'your Demo')}`, act: 'Listen', href: d.href || `/demos/${id}` }),
  demo_review: (d, id) => ({ line: `answered your contribution on ${t(d, 'a Demo')}`, act: 'Open', href: d.href || `/demos/${id}` }),
  demo_version: (d, id) => ({ line: `added a new version of ${t(d, 'a Demo')}`, act: 'Listen', href: d.href || `/demos/${id}` }),
  demo_feedback: (d, id) => ({ line: `left feedback on ${t(d, 'your Demo')}`, act: 'Read', href: d.href || `/demos/${id}` }),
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
export const NEEDS_ANSWER = new Set(['connection_request', 'session_invite', 'session_request', 'booking_request', 'demo_contribute_request', 'demo_session_request']);
