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

/** One icon set for the member's menus (the rail's More, the phone drawer, Settings): a 24px box, drawn with the same
 *  1.75 stroke, round caps and joins as the rail's own icons. Paths only; the caller draws the svg. Reuse a name before drawing a new one. */
export const NAV_ICONS: Record<string, string> = {
  home: '<path d="M4 11.500 12 4.500l8 7V19a1.500 1.500 0 0 1-1.500 1.500h-4v-6h-5v6h-4A1.500 1.500 0 0 1 4 19z"/>',
  disc: '<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="2.500"/>',
  services: '<rect x="3.500" y="7.500" width="17" height="12" rx="2"/><path d="M9 7.500V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.500M3.500 13h17"/>',
  studio: '<path d="M3 21h18M5 21V8l7-4 7 4v13"/><path d="M10 21v-6h4v6"/>',
  ticket: '<path d="M4 8.500a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1.700a1.800 1.800 0 0 0 0 3.600v1.700a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-1.700a1.800 1.800 0 0 0 0-3.600z"/>',
  pin: '<path d="M12 21s6.500-5.600 6.500-10.500a6.500 6.500 0 0 0-13 0C5.500 15.400 12 21 12 21z"/><circle cx="12" cy="10.500" r="2.300"/>',
  group: '<circle cx="9" cy="9" r="3"/><circle cx="16.500" cy="10" r="2.500"/><path d="M3 19c.700-3 2.900-4.500 6-4.500s5.300 1.500 6 4.500M15.500 14.600c2.700 0 4.700 1.300 5.500 4"/>',
  network: '<circle cx="9" cy="8.500" r="3.200"/><circle cx="17" cy="9.500" r="2.500"/><path d="M2.800 19.500c.800-3.300 3.200-5 6.200-5s5.400 1.700 6.200 5M15.800 14.700c2.700-.200 4.700 1.300 5.400 4.300"/>',
  calendar: '<rect x="4" y="5.500" width="16" height="14.500" rx="2"/><path d="M4 10h16M8.500 3.500v4M15.500 3.500v4"/>',
  user: '<circle cx="12" cy="8.500" r="3.500"/><path d="M5 20c.900-3.500 3.600-5.300 7-5.300s6.100 1.800 7 5.300"/>',
  gear: '<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h9M17 17h3"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="15" cy="17" r="2"/>',
  appearance: '<circle cx="12" cy="12" r="8.500"/><path d="M12 3.500v17a8.500 8.500 0 0 0 0-17z"/>',
  invite: '<circle cx="9.500" cy="8.500" r="3.500"/><path d="M3 20c.900-3.400 3.400-5.200 6.500-5.200s5.600 1.800 6.500 5.200M18.500 8v6M15.500 11h6"/>',
  help: '<circle cx="12" cy="12" r="8.500"/><path d="M9.700 9.600a2.400 2.400 0 1 1 3.500 2.100c-.800.500-1.200 1-1.200 1.900M12 16.700v.100"/>',
  info: '<circle cx="12" cy="12" r="8.500"/><path d="M12 11v5.500M12 7.700v.100"/>',
  shield: '<path d="M12 3.500 5 6.200v5.300c0 4.300 2.800 7.600 7 9 4.200-1.400 7-4.700 7-9V6.200z"/>',
  bell: '<path d="M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 2h-15zM10 21h4"/>',
  presence: '<circle cx="12" cy="12" r="3"/><path d="M6.500 6.500a8 8 0 0 0 0 11M17.500 6.500a8 8 0 0 1 0 11"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1"/>',
  out: '<path d="M10 4.500H6.500A1.500 1.500 0 0 0 5 6v12a1.500 1.500 0 0 0 1.500 1.500H10M15 8l4 4-4 4M9.500 12H19"/>',
  idcard: '<rect x="3.500" y="5.500" width="17" height="13" rx="2.500"/><circle cx="9" cy="11" r="2"/><path d="M6 15.500c.500-1.500 1.600-2.300 3-2.300s2.500.800 3 2.300M14.500 10h3.500M14.500 13.500h3.500"/>',
  key: '<circle cx="8.500" cy="14.500" r="3.500"/><path d="m11.200 12 7.300-7.300M15.500 7.500l2.500 2.500M13 10l1.800 1.800"/>',
  lock: '<rect x="5.500" y="10.500" width="13" height="9.500" rx="2"/><path d="M8.500 10.500V8a3.500 3.500 0 0 1 7 0v2.500"/>',
  mail: '<rect x="3.500" y="6" width="17" height="12.500" rx="2"/><path d="m4.500 8 7.500 5.500L19.500 8"/>',
  eye: '<path d="M2.800 12S6 6 12 6s9.200 6 9.200 6S18 18 12 18 2.800 12 2.800 12z"/><circle cx="12" cy="12" r="2.700"/>',
  block: '<circle cx="12" cy="12" r="8.500"/><path d="M6 6l12 12"/>',
  image: '<rect x="3.500" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.600"/><path d="m4.500 17 5-4.500 3.500 3 2.500-2 4 3.500"/>',
  spark: '<path d="M12 4v4M12 16v4M4 12h4M16 12h4M6.500 6.500l2.500 2.500M15 15l2.500 2.500M17.500 6.500 15 9M9 15l-2.500 2.500"/>',
  back: '<path d="M14.500 5.500 8 12l6.500 6.500"/>',
  go: '<path d="m9.500 5.500 6.500 6.500-6.500 6.500"/>',
  wave: '<path d="M4 10v4M8 6.500v11M12 3.500v17M16 7.500v9M20 10.500v3"/>',
};

/** A member's "More": the one list behind the rail's More button on desktop (Bogo 2026-12-14: the menu was cluttered; it is
 *  at most five rows and Sign out, drawn like Instagram's). Appearance opens a second view in the same panel (theme and
 *  motion). Everything that used to be here lives where a member would look for it: Network is a tab, My Cities, Works,
 *  Services and Studios are Home tiles and drawer rows (they are places, not settings: Settings no longer lists them,
 *  2026-12-15), About and Privacy are in Settings, About. Events has no navigation entry; its pages remain.
 *  Keep it short; ask Bogo before adding. */
export const MEMBER_MORE = [
  { label: 'Settings', href: '/account', icon: 'gear' },
  { label: 'Appearance', href: '/account/settings/appearance', icon: 'appearance', view: 'appearance' },
  { label: 'Invite', href: '/account/invite', icon: 'invite' },
  { label: 'Help', href: '/account/help', icon: 'help' },
] as const;

/**
 * The phone menu (Bogo 2026-12-12; shortened 2026-12-14): a drawer from the left of the top bar. It opens on the member's
 * own identity, then one short list of places at the More menu's generous pitch (no group headings), then quieter rows,
 * then Sign out. Theme and motion are in Settings. A future product gets a row here on the day it works, never a tab.
 * `when: 'discover'`: drawn only while Discover is on (Home then has no tab); `discord`: only where Discord is configured;
 * `services`: hidden until the server reports Services as on.
 */
type DrawerLink = { label: string; href: string; icon: string; when?: 'discover'; discord?: boolean; services?: boolean };
export const MEMBER_DRAWER: { places: DrawerLink[]; quiet: DrawerLink[] } = {
  places: [
    // Network left the phone tab bar (Bogo 2026-12-14); it leads the drawer, and is on Home and profiles.
    { label: 'Network', href: '/network', icon: 'network' },
    { label: 'Works', href: '/works/mine', icon: 'disc' },
    // Paid work. Drawn hidden and shown once the server says Services is on (`services` in /api/messages/unread).
    { label: 'Services', href: '/services', icon: 'services', services: true },
    { label: 'Studios', href: '/studios', icon: 'studio' },
    { label: 'Settings', href: '/account', icon: 'gear' },
  ],
  quiet: [
    { label: 'Discord', href: '/account/discord', icon: 'discord', discord: true },
    { label: 'Invite', href: '/account/invite', icon: 'invite' },
    { label: 'Help', href: '/account/help', icon: 'help' },
  ],
};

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
