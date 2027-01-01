/**
 * Feature switches.
 *
 * World's "For hire" filter, badge and shelf. Still OFF: they were written for the first hiring build (removed
 * 2026-12-12, replaced by Services below) and count rows in the studio `services` table. Point them at
 * `pro_services` before turning this on. Nothing else reads it.
 */
export const HIRE_ENABLED = false;

/**
 * Professional Services, paid opportunities and projects (Bogo 2026-12-12; src/lib/services.ts, src/server/services.ts,
 * migration 0045). With this true they are on for local work and previews; production ALSO needs SERVICES_LIVE=1 in
 * its configuration, which is set only with Bogo's OK. Payments are a separate switch (PAY_MODE, src/server/pay.ts)
 * and are off unless configured; no build can take real money (LIVE_PAYMENTS_APPROVED).
 */
export const SERVICES_ENABLED = true;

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
 * Happening is OFF (Bogo 2026-12-04: not enough events yet to build it on; "we build that up whenever stuff starts
 * to pop up"). The side bar item, World's links and the screen are not drawn and /world/happening goes to World.
 * The component, the feed and /api/happening stay, and the map's event and session pins still read that feed.
 */
export const HAPPENING_ENABLED = false;

/**
 * Events are OFF everywhere (Bogo 2026-12-24: "There should be no events anywhere on Opus site... Take that feature
 * out for right now"). While false: /events and its pages go to the member's landing, /api/events writes answer 404,
 * the list functions in src/server/events.ts return nothing (so Home, World's city card and pins, Future, group pages
 * and profile activity draw none), and nothing links to Events. Pages, tables and rows are kept: set true to bring
 * all of it back.
 */
export const EVENTS_ENABLED = false;

/**
 * Members connecting their OWN Discord server is OFF (Bogo 2026-12-24: "They should not be able to add their Discord
 * server. The only server that they are funneling into right now is Opus Collective"). While false: /account/discord
 * has no "Your server" section, connecting answers 404, and already connected servers are no longer read, so nothing
 * on Opus leads into another server. A member's own Discord account, Sessions from the server and the Opus Collective
 * voice rooms are untouched. The table and its rows are kept.
 */
export const DISCORD_SERVERS_ENABLED = false;

/**
 * The social feed (Bogo 2026-12-21: "Make Home the primary social feed"): Home is For You / Following, posts carry
 * words, pictures, audio or a shared sound or release, and members follow one another. It is on only where migration
 * 0050 is on the database too (`socialReady` in src/server/feed.ts); false returns Home to what it was. The older
 * /feedback pages stay unlinked either way.
 */
export const FEED_ENABLED = true;

/**
 * Discover is the Search page since 2026-12-23 (`/search`; `/discover` redirects there). Before that:
 * Discover (`/discover`: what is relevant to you regardless of place) is BUILT and ON (2026-12-12). It is the first
 * phone tab and where a member lands. Bogo's latest proposal for the phone tabs is Discover, World, Demos, Sessions,
 * Network, "with Home's role reconsidered": Home (what needs you, what is yours) gives up its tab and is reached from
 * the bell (its "For you" list), the first row of the drawer, and the "Next for you" line at the top of Discover; on
 * desktop Home stays on the rail. Awaiting his confirmation. Setting this to false removes every link to Discover,
 * gives Home its tab back and lands members in World again.
 */
export const DISCOVER_ENABLED = true;
/**
 * Where a signed-in member lands (`/`, after signing in with no destination of their own). Bogo 2026-12-14: Home is the
 * landing and the first phone tab (Home, Search, World, Demos, Sessions); a sign-in that came from a shared link keeps
 * its `next` destination. Supersedes "Home gives up its tab" above.
 */
export const MEMBER_LANDING = '/account/world';

/**
 * PRIVATE EARLY ACCESS (Bogo 2026-12-13: "Publicly discoverable. Privately accessible."). The one switch that
 * decides whether Opus is open to visitors. While it is true:
 *   - `/` is the private entrance (src/components/entrance/Entrance.astro) and is the page search engines see;
 *     the full public homepage is kept, untouched, for the official launch.
 *   - every other page, API and media address needs a signed-in member, enforced in the Worker before anything
 *     is served, static pages included (src/server/private-gate.ts, rules in src/lib/private-access.ts).
 *   - visitor navigation shows only the brand, Sign in and the legal pages.
 * Registration stays invitation-only through EARLY_ACCESS (wrangler.jsonc), which is separate on purpose.
 * The public launch is this constant set to false and one deploy, with Bogo's written go-ahead; nothing is rebuilt.
 */
export const PRIVATE_EARLY_ACCESS = true;

/**
 * PUBLIC PROFILE LINKS (QA-01, 2026-12-14). OFF; the founder decides whether to turn it on. While PRIVATE_EARLY_ACCESS
 * is true, a shared `/<handle>` goes to sign-in for anyone who is not a member. With this true, a signed-out GET of a
 * PUBLISHED profile page `/<handle>` (and only what that page needs to draw: the photos and artwork of published
 * profiles and releases under /media, plus build assets) passes the gate and shows the visitor view, still noindex,
 * with no member-only sections and one "Join Opus" action. Unpublished, unknown and reserved addresses, the links page,
 * /r/<id>, every API and every other page stay behind sign-in and answer exactly as they do today.
 * Rules: src/lib/private-access.ts `publicProfileRequest`; enforced in src/server/private-gate.ts.
 */
export const PUBLIC_PROFILE_LINKS = false;

/**
 * GROUPS (Bogo 2026-12-31: "Temporarily remove Groups... Do not permanently delete the feature"). Off for early access:
 * no Groups in World, search, setup, profiles or navigation, and no way to start one (`/clans`, `/organizations` and
 * `/clans/new` lead to World, creating one through the API answers 404). Kept and untouched: every table and row, group
 * messaging, permissions, invitations already sent, and a group's own page for the people who are in it, so nobody is
 * ever stuck inside something they can no longer reach. They come back as Organizations; docs/opus-collective.md.
 */
export const GROUPS_ENABLED = false;

/** Achievements a member typed about themselves (Bogo 2026-12-19: recognition is deferred, no self-awarded distinctions). The data is kept; nothing draws it. */
export const SELF_ACHIEVEMENTS_SHOWN = false;

/** The look Bogo chose (Atmospheric Black, `PICK` in look.ts) on every page. false = the look before it; nothing else changes. */
export const LOOK_ENABLED = true;

/**
 * World's satellite looks and Map appearance (Bogo 2027-01-01, docs/world-cinematic.md). While false they are on previews
 * and local builds only: the real site keeps the street map. Flip it only when he approves.
 */
export const WORLD_LOOKS_ENABLED = false;
export const worldLooksHere = (host: string): boolean => WORLD_LOOKS_ENABLED || !/(^|\.)opuscollect\.net$/.test(host);
