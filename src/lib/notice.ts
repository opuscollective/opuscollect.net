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
  connection_request: () => ({ line: 'wants to connect', act: 'Answer', href: '/network?tab=requests' }),
  connection_accepted: () => ({ line: 'accepted your connection', act: 'Message', href: '/network' }),
  session_invite: (d, id) => ({ line: `invited you to ${t(d, 'a session')}`, act: 'Open', href: d.href || `/sessions/${id}` }),
  session_request: (d, id) => ({ line: `asked to join ${t(d, 'your session')}`, act: 'Answer', href: d.href || `/sessions/${id}` }),
  session_accepted: (d, id) => ({ line: `let you into ${t(d, 'the session')}`, act: 'Open', href: d.href || `/sessions/${id}` }),
  session_declined: (d, id) => ({ line: `couldn’t fit you in ${t(d, 'the session')}`, act: 'Sessions', href: d.href || '/world?show=sessions' }),
  session_joined: (d, id) => ({ line: `joined ${t(d, 'your session')}`, act: 'Open', href: d.href || `/sessions/${id}` }),
  credit_added: (d, id) => ({ line: `added a credit on ${t(d, 'your work')}`, act: 'View', href: d.href || `/r/${id}` }),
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
export const NEEDS_ANSWER = new Set(['connection_request', 'session_invite', 'session_request', 'booking_request', 'demo_contribute_request', 'demo_session_request', 'sreq_new', 'sreq_proposed', 'service_inquiry', 'opportunity_proposal', 'service_proposal', 'service_delivered']);
