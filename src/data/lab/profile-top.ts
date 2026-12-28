/** Example people for the profile header playground (/lab/profile-top). Labelled there as examples; never in the product. */
import type { Stat } from '@/components/profile/ProfileTop.astro';
interface Example {
  tab: string; own?: boolean; name: string; handle: string; verified?: boolean; roles: string[]; place: string; bio: string;
  face: { src: string; art?: boolean } | null; stage: { kind: 'banner'; src: string; style: string } | { kind: 'light'; src: string } | null;
  stats: Stat[]; status: { label: string; on: boolean; as: 'set' | 'ask' | 'say' };
}
export const EXAMPLES: Record<string, Example> = {
  own: { tab: 'Your own', own: true, name: 'Bogo', handle: 'bogo', verified: true, roles: ['Recording Artist', 'Producer'], place: 'Birmingham, Alabama',
    bio: 'Artist, producer and engineer.\nBuilding the space between vision and sound.', face: { src: '/images/bogo-lookaway.jpg' }, stage: { kind: 'banner', src: '/images/bogo-profile.jpg', style: 'object-position:50% 14%' },
    stats: [{ n: 24, label: 'Works' }, { n: 10, label: 'Connections' }], status: { label: 'Open to sessions', on: true, as: 'set' } },
  bright: { tab: 'Someone else', name: 'Maya Ellis', handle: 'mayaellis', verified: true, roles: ['Vocalist', 'Songwriter'], place: 'Atlanta, Georgia',
    bio: 'Toplines, stacks and harmonies. I write fast and I like a dark chord.', face: { src: '/images/placeholders/vocalist.jpg' }, stage: { kind: 'banner', src: '/images/bogo-scenic.jpg', style: 'object-position:50% 24%' },
    stats: [{ n: 38, label: 'Works' }, { n: 61, label: 'Connections' }, { n: 4, label: 'Mutuals' }], status: { label: 'Open to sessions', on: true, as: 'ask' } },
  none: { tab: 'No banner', name: 'Marcus Delacroix', handle: 'marcusdelacroix', roles: ['Music Producer', 'Mixing Engineer'], place: 'Houston, Texas',
    bio: 'Drums first. Mixing for independent artists since 2016.', face: { src: '/images/placeholders/producer.jpg' }, stage: { kind: 'light', src: '/images/scenic-cover.jpg' },
    stats: [{ n: 112, label: 'Works' }, { n: 47, label: 'Connections' }], status: { label: 'By inquiry', on: true, as: 'ask' } },
  long: { tab: 'Long name', name: 'Alexandria Montgomery-Livingstone', handle: 'alexandriamontgomery', verified: true, roles: ['Mastering Engineer', 'Mixing Engineer', 'Sound Designer'], place: 'New York, New York',
    bio: 'Mastering for vinyl, streaming and film. Send stems, not stories. I work out of a small room with very good ears in it, and I would rather say no than rush a record.', face: { src: '/images/placeholders/mixing-engineer.jpg' }, stage: { kind: 'banner', src: '/images/studio-control-room.jpg', style: 'object-position:50% 50%' },
    stats: [{ n: 206, label: 'Works' }, { n: 88, label: 'Connections' }, { n: 12, label: 'Mutuals' }], status: { label: 'Connections only', on: false, as: 'say' } },
};
