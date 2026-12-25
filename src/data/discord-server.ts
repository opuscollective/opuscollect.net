/**
 * The Opus Collective Discord as Opus would like it: roles, channels and words, in one place that can be reviewed.
 * This file changes nothing by itself. `/account/access/discord` compares it with the real server (read only), and an
 * admin decides there. Reasons and the owner's checklist: docs/discord-ecosystem.md.
 *
 * The Discord points at Opus and Opus points at the Discord: identity, work and Sessions live on Opus; talking lives
 * in Discord. No role here stands for popularity, a city, a genre or an instrument.
 */
import type { DisciplineId } from './taxonomy.ts';

export type RoleFamily = 'team' | 'membership' | 'recognition' | 'specialty' | 'notify';
/** Who gives it: 'opus' = Opus keeps it in step with the member's account; 'people' = the team, by hand; 'self' = the member picks it in onboarding. */
export type RoleOwner = 'opus' | 'people' | 'self';
export interface RolePlan {
  key: string; name: string; family: RoleFamily; owner: RoleOwner; what: string;
  /** Names the server may already use for it, lower case. Only a suggestion: an admin picks the role. */
  aka: string[];
  /** Specialty roles: the Opus disciplines, or exact specialties, that belong to it. */
  disciplines?: DisciplineId[]; specialties?: string[];
}

export const ROLES: readonly RolePlan[] = [
  { key: 'team', name: 'Opus Team', family: 'team', owner: 'people', what: 'Runs Opus and the server. Opus never gives or removes it.', aka: ['admin', 'staff', 'team', 'owner'] },
  { key: 'moderator', name: 'Moderator', family: 'team', owner: 'people', what: 'Keeps the community standards. Opus never gives or removes it.', aka: ['mod', 'mods', 'moderators'] },
  { key: 'member', name: 'Opus Member', family: 'membership', owner: 'opus', what: 'Has an Opus account connected to this Discord.', aka: ['opus', 'connected'] },
  { key: 'core', name: 'Core Collective', family: 'membership', owner: 'people', what: 'The people building this community. Can carry an invitation to Opus.', aka: ['core', 'collective'] },
  { key: 'founding', name: 'Founding Creative', family: 'recognition', owner: 'people', what: 'Invited by the founder to shape Opus early. Given by hand.', aka: ['founding member', 'founder', 'og'] },
  { key: 'verified', name: 'Opus Verified', family: 'recognition', owner: 'opus', what: 'Verified on Opus by hand. Never bought, never automatic.', aka: ['verified on opus'] },
  { key: 'guide', name: 'Guide', family: 'recognition', owner: 'people', what: 'Speakers, educators, mentors and workshop hosts. One role for all of them.', aka: ['mentor', 'educator', 'speaker', 'guest speaker', 'workshop host'] },
  { key: 'artists', name: 'Artists', family: 'specialty', owner: 'opus', what: 'Recording artists, vocalists and performers.', aka: ['artist', 'rapper', 'singer', 'vocalist'], disciplines: ['performance'], specialties: ['recording-artist', 'vocalist'] },
  { key: 'producers', name: 'Producers', family: 'specialty', owner: 'opus', what: 'Producers and beatmakers.', aka: ['producer', 'beatmaker', 'music producer'], specialties: ['producer', 'executive-producer'] },
  { key: 'writers', name: 'Writers', family: 'specialty', owner: 'opus', what: 'Songwriters, lyricists and writers.', aka: ['writer', 'songwriter', 'songwriters'], disciplines: ['writing'], specialties: ['songwriter'] },
  { key: 'musicians', name: 'Musicians and DJs', family: 'specialty', owner: 'opus', what: 'Players, composers and DJs.', aka: ['musician', 'musicians', 'dj', 'instrumentalist', 'composer'], disciplines: ['music'] },
  { key: 'engineers', name: 'Engineers', family: 'specialty', owner: 'opus', what: 'Recording, mixing, mastering and sound design.', aka: ['engineer', 'audio engineer', 'mixing engineer'], disciplines: ['audio'] },
  { key: 'visual', name: 'Visual Creatives', family: 'specialty', owner: 'opus', what: 'Design, art, photography, film and direction.', aka: ['creative', 'creatives', 'designer', 'photographer', 'videographer', 'visual artist'], disciplines: ['design', 'art', 'photo', 'film', 'direction', 'content', 'spaces', 'tech'] },
  { key: 'style', name: 'Fashion and Beauty', family: 'specialty', owner: 'opus', what: 'Fashion, styling, hair and makeup.', aka: ['fashion', 'stylist', 'makeup artist'], disciplines: ['fashion', 'beauty'] },
  { key: 'industry', name: 'Industry', family: 'specialty', owner: 'opus', what: 'Managers, A&R, marketing, labels and live production.', aka: ['manager', 'a&r', 'industry professional', 'business'], disciplines: ['business', 'events'] },
  { key: 'n-news', name: 'Opus news', family: 'notify', owner: 'self', what: 'Mentioned when something ships on Opus.', aka: ['announcements', 'updates'] },
  { key: 'n-sessions', name: 'Sessions', family: 'notify', owner: 'self', what: 'Mentioned for open Sessions and workshops.', aka: ['events', 'event ping'] },
  { key: 'n-collab', name: 'Collaborations', family: 'notify', owner: 'self', what: 'Mentioned when someone is looking for people.', aka: ['collab', 'collabs'] },
];

export type ChannelKind = 'category' | 'text' | 'news' | 'forum' | 'voice' | 'stage';
export interface ChannelPlan { key: string; name: string; kind: ChannelKind; under?: string; what: string; aka: string[]; /** Made by the bot as needed, never by hand. */ bot?: boolean }
export const CHANNELS: readonly ChannelPlan[] = [
  { key: 'c-opus', name: 'Opus', kind: 'category', what: 'Where a new person starts.', aka: ['start here', 'info', 'welcome', 'information'] },
  { key: 'welcome', name: 'welcome', kind: 'text', under: 'c-opus', what: 'What this is, the standards, and the Opus panel.', aka: ['rules', 'start-here', 'info'] },
  { key: 'announcements', name: 'announcements', kind: 'news', under: 'c-opus', what: 'Few, real announcements. Team only.', aka: ['news', 'updates'] },
  { key: 'c-community', name: 'Community', kind: 'category', what: 'Conversation.', aka: ['general chatting', 'general', 'chat'] },
  { key: 'general', name: 'general', kind: 'text', under: 'c-community', what: 'Talk.', aka: ['general-chat', 'chat', 'lounge'] },
  { key: 'feedback', name: 'feedback', kind: 'forum', under: 'c-community', what: 'One post per piece of work, with what you want to know.', aka: ['music-feedback', 'feedback-wednesday', 'feedback-wednesdays'] },
  { key: 'collaborate', name: 'collaborate', kind: 'forum', under: 'c-community', what: 'Who you are looking for, and for what.', aka: ['collabs', 'collab', 'looking-for'] },
  { key: 'workshops', name: 'workshops', kind: 'text', under: 'c-community', what: 'Workshops, guests and what was learned.', aka: ['events', 'event-chat'] },
  { key: 'c-studio', name: 'Sessions', kind: 'category', what: 'Rooms Opus opens and removes.', aka: ['studio', 'sessions', 'voice', 'voice channels'] },
  { key: 'lobby', name: 'Lobby', kind: 'voice', under: 'c-studio', what: 'Wait here and the bot moves you into your Session.', aka: ['waiting room'], bot: true },
  { key: 'stage', name: 'Stage', kind: 'stage', under: 'c-studio', what: 'Talks and workshops.', aka: ['main stage'] },
  { key: 'c-team', name: 'Team', kind: 'category', what: 'Private to the people named on it.', aka: ['staff', 'private', 'admin', 'mods'] },
  { key: 'core', name: 'core-collective', kind: 'text', under: 'c-team', what: 'Core Collective and the team.', aka: ['core', 'collective'] },
  { key: 'team', name: 'team', kind: 'text', under: 'c-team', what: 'The team only.', aka: ['staff-chat', 'admin-chat', 'mod-chat', 'staff'] },
];

export const INTRO = {
  title: 'Welcome to Opus Collective.',
  lead: 'A creative network for people serious about their craft.',
  body: 'Discover talent, build meaningful relationships, develop your skills and create alongside people who share your ambition.',
  line: 'You bring the talent. We provide the blueprint.',
} as const;

/** Onboarding, ready to enter in Server Settings, Onboarding. `roles` are ROLES keys. */
export const ONBOARDING = [
  { title: 'What do you create?', many: true, required: true, options: [
    { title: 'I make or perform music', roles: ['artists'] }, { title: 'I produce', roles: ['producers'] }, { title: 'I write', roles: ['writers'] },
    { title: 'I play, compose or DJ', roles: ['musicians'] }, { title: 'I engineer, mix or master', roles: ['engineers'] }, { title: 'Design, photo, film or art', roles: ['visual'] },
    { title: 'Fashion or beauty', roles: ['style'] }, { title: 'I work in the industry', roles: ['industry'] },
  ] },
  { title: 'What brings you to Opus?', many: true, required: false, options: [
    { title: 'Find people to create with', channels: ['collaborate'] }, { title: 'Get useful feedback', channels: ['feedback'] },
    { title: 'Learn from working creatives', channels: ['workshops'] }, { title: 'Meet people', channels: ['general'] },
  ] },
  { title: 'What would you like to hear about?', many: true, required: false, options: [
    { title: 'New on Opus', roles: ['n-news'] }, { title: 'Sessions and workshops', roles: ['n-sessions'] }, { title: 'People looking for collaborators', roles: ['n-collab'] },
  ] },
] as const;

export const SERVER_GUIDE = [
  { title: 'Open your Opus panel', channel: 'welcome' },
  { title: 'Say what you’re working on', channel: 'general' },
  { title: 'Give someone useful feedback', channel: 'feedback' },
  { title: 'Find someone to create with', channel: 'collaborate' },
] as const;

export const STANDARDS = [
  'Respect the person and the work.',
  'Give feedback that helps. Say what works, then what you would change.',
  'Share with a reason, not to advertise. Ask before you message someone privately.',
  'Unreleased music stays here. Never repost, sample or record it without a yes.',
  'Credit the people you create with.',
] as const;

export const FEEDBACK_PROMPTS = ['What are you working on?', 'What stage is it at?', 'What do you want feedback on?', 'What are you trying to accomplish?'] as const;

/** The Opus Blueprint: a goal, then a few things that work on Opus today. A path that stops working leaves this list. */
export interface Goal { key: string; label: string; line: string; steps: { text: string; label: string; path: string }[] }
export const BLUEPRINT: readonly Goal[] = [
  { key: 'release', label: 'Release Music', line: 'Finish it, credit it, then put it where people look.', steps: [
    { text: 'Share the unfinished version privately and ask one clear question about it.', label: 'Upload a sound', path: '/sounds/new' },
    { text: 'Open a Session to finish it with the people on the song.', label: 'Start a Session', path: '/sessions/new' },
    { text: 'When it is out, add it with everyone’s credits.', label: 'Add a work', path: '/works/add' },
  ] },
  { key: 'audience', label: 'Grow My Audience', line: 'Give people one clear place to understand what you make.', steps: [
    { text: 'Lead your profile with your strongest work and one honest line.', label: 'Edit your page', path: '/account/page' },
    { text: 'Show the work as it happens, not only when it is finished.', label: 'Post on Home', path: '/account/world' },
    { text: 'Meet the creatives in your own city first.', label: 'Open World', path: '/world' },
  ] },
  { key: 'craft', label: 'Improve My Craft', line: 'Make more, and hear more honest ears on it.', steps: [
    { text: 'Upload something unfinished and say what you want to hear about.', label: 'Upload a sound', path: '/sounds/new' },
    { text: 'Listen to someone else’s work in progress and tell them what works.', label: 'Explore Sounds', path: '/sounds' },
    { text: 'Sit in with people better than you.', label: 'See Sessions', path: '/world?show=sessions' },
  ] },
  { key: 'people', label: 'Find Collaborators', line: 'Look for the missing piece, then make something small together.', steps: [
    { text: 'Search by what you need, like “mixing engineer in Atlanta”.', label: 'Search', path: '/search' },
    { text: 'Put a song that needs someone in front of people.', label: 'Upload a sound', path: '/sounds/new' },
    { text: 'Start with one Session.', label: 'Start a Session', path: '/sessions/new' },
  ] },
  { key: 'career', label: 'Build My Career', line: 'Make it easy to see what you have done and how to work with you.', steps: [
    { text: 'Bring in your credits, all of them.', label: 'Add a work', path: '/works/add' },
    { text: 'Say when you can take a Session.', label: 'Set availability', path: '/account/availability' },
    { text: 'Keep the people you have worked with close.', label: 'Your connections', path: '/network' },
  ] },
];
