/**
 * Feature switches. Hiring through Opus is built but OFF: without payments there is no refund path and too much
 * liability, so Bogo put it on hold (2026-11-23). Turn it on only together with payments and migration 0013.
 */
export const HIRE_ENABLED = false;

/**
 * Email confirmation is REQUIRED (Bogo, 2026-11-24): Opus is a directory of real people, so nobody is public,
 * counted, or able to connect, message, join groups or host until their email is confirmed. A member can fill in
 * their whole profile first; confirming is the last step. One account per email. Leave this true.
 * (false lets unconfirmed members publish; it exists only so the gate lives in one place.)
 */
export const EMAIL_CONFIRM_REQUIRED = true;

/**
 * Whether Opus can send email yet. False until Resend (or Cloudflare Email) is connected. It only chooses what
 * the sign-in form opens on for someone with no remembered method: the password form while emailed codes can't
 * arrive, emailed codes once they can. Flip to true when email sends for real.
 */
export const EMAIL_SENDING = false;

/**
 * The Opus score (the share of a city that is on Opus, its bar, its milestone line and the glow on the map) is OFF
 * (Bogo 2026-12-04: "abandon the Opus score for now", it wasn't playing a part). The rules and tests stay in
 * src/lib/territory.ts; the city card shows People, Studios and Population only.
 */
export const SCORE_ENABLED = false;

/**
 * Happening is OFF (Bogo 2026-12-04: not enough events yet to build it on; "we build that up whenever stuff starts
 * to pop up"). The side bar item, World's links and the screen are not drawn and /world/happening goes to World.
 * The component, the feed and /api/happening stay, and the map's event and session pins still read that feed.
 */
export const HAPPENING_ENABLED = false;

/**
 * The Feed is OFF the navigation (Bogo 2026-12-02: "remove the feed entirely for right now"). While it is, nothing
 * offers to put a post "on my feed": a session's posts stay in the session. The pages and tables are kept.
 */
export const FEED_ENABLED = false;

/**
 * Discover (`/discover`: what is relevant to you regardless of place) is BUILT and ON (2026-12-12). It is the first
 * phone tab and where a member lands. Bogo's latest proposal for the phone tabs is Discover, World, Demos, Sessions,
 * Network, "with Home's role reconsidered": Home (what needs you, what is yours) gives up its tab and is reached from
 * the bell (its "For you" list), the first row of the drawer, and the "Next for you" line at the top of Discover; on
 * desktop Home stays on the rail. Awaiting his confirmation. Setting this to false removes every link to Discover,
 * gives Home its tab back and lands members in World again.
 */
export const DISCOVER_ENABLED = true;
/** Where a signed-in member lands (`/`, after signing in). */
export const MEMBER_LANDING = DISCOVER_ENABLED ? '/discover' : '/world';
