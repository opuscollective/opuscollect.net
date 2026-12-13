export const SITE = {
  name: 'Opus Collective',
  /** The platform's product name, used in page titles and the app. The organization name stays in the footer, About and legal pages. */
  product: 'Opus',
  url: 'https://opuscollect.net',
  motto: 'The Future. The Legacy. The Sound.',
  /** Broader brand statement (the homepage headline until 2026-11-14). Kept for other contexts. */
  statement: 'The future of music is independent.',
  /** Homepage headline. */
  headline: 'Your world of music.',
  /** Homepage hero (Bogo, 2026-11-14 later): the product name, its promise, and one supporting line. */
  promise: 'The world is within reach.',
  supporting: 'Create connections that create opportunity.',
  /** Homepage hero, launch pass (brief 2026-11-21): the value of World on the first screen. */
  /** The product the homepage introduces, shown as the hero's headline, with heroHeadline as the single line beneath it. Working title (Bogo is choosing between "Opus World" and "Opus Earth"): change it here only. */
  heroProduct: 'Opus World',
  heroHeadline: 'Create connections that create opportunity.',
  /** Who Opus is for, in plain words, under the headline (working copy; a line Bogo approved in the 2026-11-22 brief). */
  heroFor: 'Find artists, producers and engineers in your city.',
  /** The way in for studio owners, on the homepage itself (working copy). */
  heroStudios: { lead: 'Run a studio?', action: 'List it free', href: '/business' },
  heroLine: 'Find artists, producers and engineers in your city. See their work. Connect.',
  description:
    'Opus Collective is the professional network for independent music. Discover artists, producers, engineers and songwriters, and earn Opus Verified recognition.',
  location: 'Birmingham, AL',
};

export interface NavLink { label: string; href: string; soon?: boolean; external?: boolean; /** Opens the Messages panel instead of navigating (when it is available). */ messages?: boolean; /** Shows the live count of pending connection requests. */ count?: 'requests' }
export interface NavItem { label: string; href: string; line: string; soon?: boolean; groups: { title?: string; links: NavLink[] }[] }

/**
 * Main navigation (Chunk 1.5, 2026-11-14): all ten Opus products, each directly in the header.
 * Desktop: one row; each word opens a compact panel sized to its links. Narrower screens move the
 * last few into "More" rather than squeezing the type. Phones: every product in the menu, nothing hover-only.
 * Products still in development say "Coming soon" and open a page that says so.
 */
export const NAV: NavItem[] = [
  {
    label: 'World', href: '/world', line: 'The people, studios and stages behind the music, on one map.',
    groups: [
      { title: 'Explore', links: [
        { label: 'Open the map', href: '/world' },
        { label: 'People', href: '/musicians' },
        { label: 'Groups', href: '/clans' },
        { label: 'Verified members', href: '/world?verified=1' },
      ] },
      { title: 'Studios', links: [
        { label: 'Find a studio', href: '/studios' },
        { label: 'List your studio', href: '/business' },
        { label: 'Your bookings', href: '/account/bookings' },
      ] },
      { title: 'Cities', links: [
        { label: 'Birmingham', href: '/world/birmingham' },
        { label: 'Atlanta', href: '/world/atlanta' },
        { label: 'Los Angeles', href: '/world/los-angeles' },
        { label: 'London', href: '/world/london' },
        { label: 'My Cities', href: '/world/cities' },
      ] },
    ],
  },
  {
    label: 'Works', href: '/works', line: 'Everything you’ve created. One place.',
    groups: [{ links: [
      { label: 'Overview', href: '/works' },
      { label: 'Explore Works', href: '/works/explore' },
      { label: 'My Works', href: '/works/mine' },
      { label: 'Add Work', href: '/works?add=1' },
      { label: 'Opus Collective catalog', href: '/releases' },
    ] }],
  },
  {
    label: 'Studios', href: '/studios', line: 'Find your next session.',
    groups: [{ links: [
      { label: 'Find a studio', href: '/studios' },
      { label: 'Your bookings', href: '/account/bookings' },
      { label: 'List your studio', href: '/business' },
    ] }],
  },
  {
    label: 'Venues', href: '/venues', line: 'Find your stage.', soon: true,
    groups: [{ links: [
      { label: 'What’s coming', href: '/venues' },
      { label: 'Create an event at a venue', href: '/events/new' },
    ] }],
  },
  {
    label: 'Events', href: '/events', line: 'Make something happen.',
    groups: [{ links: [
      { label: 'Upcoming events', href: '/events' },
      { label: 'Create an event', href: '/events/new' },
    ] }],
  },
  {
    label: 'Airplay', href: '/airplay', line: 'Get your music heard.', soon: true,
    groups: [{ links: [
      { label: 'What’s coming', href: '/airplay' },
      { label: 'Get your works ready', href: '/works' },
    ] }],
  },
  {
    label: 'Future', href: '/future', line: 'What’s ahead for you, and for all of us.',
    groups: [{ links: [
      { label: 'My Future', href: '/future?tab=mine' },
      { label: 'Our Future', href: '/future?tab=our' },
      { label: 'Create an event', href: '/events/new' },
    ] }],
  },
  {
    label: 'Charts', href: '/charts', line: 'Every city has a sound. No pay-to-rank.', soon: true,
    groups: [{ links: [
      { label: 'About Charts', href: '/charts' },
    ] }],
  },
  {
    label: 'Network', href: '/network', line: 'Turn discovery into working relationships.',
    groups: [{ links: [
      { label: 'Discover people', href: '/musicians' },
      { label: 'My connections', href: '/network' },
      { label: 'Received requests', href: '/network?tab=received', count: 'requests' },
      { label: 'Sent requests', href: '/network?tab=sent' },
      { label: 'Messages', href: '/network?messages=1', messages: true },
    ] }],
  },
  {
    label: 'Collective', href: '/collective', line: 'Beyond the platform.',
    groups: [{ links: [
      { label: 'About the Collective', href: '/collective' },
    ] }],
  },
];

/** Signed-in account menu. Business and settings live here, not in the main nav. */
/** The Create menu (signed in): start something new. First in the account menu on desktop and phones. */
/** The header shows World and Network (Bogo 2026-11-23: Works is out of the header for launch; its pages stay reachable by URL and the footer). */
export const HEADER_NAV = (): NavItem[] => NAV.filter((n) => n.label === 'World' || n.label === 'Network');

/** The account menu is deliberately short: your profile as the public sees it, everything you own in My World, and settings. */
export const CREATE_MENU: { label: string; href: string }[] = [];

export const ACCOUNT_MENU = [
  { label: 'My profile', href: '/me' },
  { label: 'Home', href: '/account/world' },
  { label: 'Account settings', href: '/account' },
];

/** A member's "More": the one list behind the rail's More button on desktop and the top-bar menu on phones.
 *  Destinations that are real but not worth a place on the bar. Keep it short; ask Bogo before adding. */
export const MEMBER_MORE = [
  { label: 'Connections', href: '/network', badge: 'req' },
  { label: 'My Cities', href: '/world/cities' },
  { label: 'Services', href: '/services', services: true },
  { label: 'List your studio', href: '/business' },
  { label: 'Your bookings', href: '/account/bookings' },
  { label: 'Settings', href: '/account' },
  { label: 'Invite someone', href: '/account/invite' },
  { label: 'Help and feedback', href: '/account/help' },
  { label: 'About', href: '/about' },
  { label: 'Privacy and terms', href: '/legal' },
] as const;

/**
 * The phone menu (Bogo 2026-12-12): a drawer that slides in from the left of the top bar. It opens on the member's
 * own identity, then the secondary places in groups. Only what works today is listed; a future product (Marketplace,
 * Charts, Airplay, Venues) gets a row here, in its group or a new one, on the day it works, and never a tab.
 * A `when: 'discover'` row is drawn only while Discover is on (DISCOVER_ENABLED): Home, which then has no tab of its own.
 */
export const MEMBER_DRAWER: { title: string; links: { label: string; href: string; icon: string; when?: 'discover'; badge?: 'req' | 'ses'; discord?: boolean; services?: boolean }[] }[] = [
  { title: 'Yours', links: [
    { label: 'Home', href: '/account/world', icon: 'home', when: 'discover' },
    { label: 'Works', href: '/works/mine', icon: 'disc' },
    { label: 'Groups', href: '/clans/mine', icon: 'group' },
    { label: 'Events', href: '/events', icon: 'ticket' },
    // Paid work. Drawn hidden and shown once the server says Services is on (`services` in /api/messages/unread).
    { label: 'Services', href: '/services', icon: 'services', services: true },
    { label: 'Cities', href: '/world/cities', icon: 'pin' },
  ] },
  { title: 'Studios', links: [
    { label: 'Studios', href: '/studios', icon: 'studio' },
    { label: 'Business', href: '/business', icon: 'desk' },
    { label: 'Bookings', href: '/account/bookings', icon: 'calendar' },
  ] },
  { title: 'Account', links: [
    { label: 'Settings', href: '/account', icon: 'gear' },
    { label: 'Discord', href: '/account/discord', icon: 'discord', discord: true },
    { label: 'Invite someone', href: '/account/invite', icon: 'invite' },
    { label: 'Help and feedback', href: '/account/help', icon: 'help' },
  ] },
];

export const ACCOUNT = {
  signIn: { label: 'Sign In', href: '/sign-in' },
  join: { label: 'Join Opus', href: '/sign-up' },
};

/** The official Opus Discord. One address for the footer, and for a remote session held there. */
export const DISCORD_INVITE = 'https://discord.gg/QudUMNB5yP';

export const SOCIALS = [
  { label: 'Instagram', href: 'https://www.instagram.com/opuscollect_/' },
  { label: 'YouTube', href: 'https://www.youtube.com/@TheOpusCollective' },
  { label: 'TikTok', href: 'https://www.tiktok.com/@opuscollective' },
  { label: 'SoundCloud', href: 'https://soundcloud.com/opuscollective' },
  { label: 'Discord', href: DISCORD_INVITE },
];

/** Footer: one short row. Everything else is reachable from the header or from these pages. */
/** Footer: only what is live today. Add Works, Future, Charts etc. back here when they launch. */
export const FOOTER_NAV = [
  { label: 'World', href: '/world' },
  { label: 'Studios', href: '/studios' },
  { label: 'List your studio', href: '/business' },
  { label: 'Network', href: '/network' },
  { label: 'About', href: '/about' },
];

/** The Opus Discord server's id (Bogo 2026-12-03). Not a secret; the Worker setting DISCORD_VOICE_GUILD_ID wins when it is set. */
export const OPUS_DISCORD_GUILD_ID = '1338251499595104287';

/**
 * Legal facts shown on /legal/* (Bogo to supply; blank = the page says it is still to be added). The documents are
 * DRAFTS for early access and say so on the page until a lawyer has reviewed them: flip `reviewed` only then.
 */
export const LEGAL = {
  /** The legal person or company that operates Opus. */
  entity: '',
  /** Where privacy, copyright and legal requests are sent. */
  email: '',
  /** The US state whose law governs the terms. */
  state: '',
  /** The youngest age allowed. 18 for early access (my working choice, 2026-12-12; Bogo and counsel to confirm). */
  minAge: 18,
  updated: 'December 12, 2026',
  reviewed: false,
};
