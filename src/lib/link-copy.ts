/**
 * What we may truthfully say about a shared link, for the current mode (QA-01). While Opus is in private early access
 * a link to a profile opens only for members unless PUBLIC_PROFILE_LINKS is on (features.ts); never promise more.
 */
import { PRIVATE_EARLY_ACCESS, PUBLIC_PROFILE_LINKS } from './features.ts';

/** True when someone with no account can open a member's profile link today. */
export const PROFILE_LINK_PUBLIC = !PRIVATE_EARLY_ACCESS || PUBLIC_PROFILE_LINKS;
/** One sentence about who can open a member's page link. */
export const PROFILE_LINK_NOTE = PROFILE_LINK_PUBLIC
  ? 'Send it to anyone; they don’t need an account to see it.'
  : 'Members can see it now, and it opens to everyone at launch.';
/** Same, for a studio's booking page (studio pages are not covered by PUBLIC_PROFILE_LINKS). */
export const BOOKING_LINK_NOTE = !PRIVATE_EARLY_ACCESS
  ? 'Customers can request a session without an account.'
  : 'Members can open it now, and it opens to everyone at launch.';
/** The calm line on sign-in for someone who followed a profile link. */
export const PROFILE_SIGNIN_LINE = 'This profile is on Opus, currently in private early access.';
