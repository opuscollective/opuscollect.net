/**
 * Settings: the one list of destinations (Bogo 2026-12-15: "a dedicated category navigation column with a dynamic
 * content area beside it" on desktop, "a clean settings index with dedicated subpages" on phones).
 *
 * A category exists only when it holds something real: `visible` drops Connected accounts where no platform can be
 * connected and nothing is connected, and Administration for anyone who is not staff. Works, Services, Studios,
 * Bookings, Cities and Events are places, not settings: they live on Home, in the drawer and on their own pages.
 * Pure, so tests/settings.test.ts covers it.
 */
export type SettingsKey = 'account' | 'profile' | 'connected' | 'privacy' | 'notifications' | 'appearance' | 'support' | 'about' | 'admin';

export interface SettingsCategory {
  key: SettingsKey;
  label: string;
  /** One quiet line in the phone index: what is inside, in a few words. */
  hint: string;
  href: string;
  /** A key of NAV_ICONS (src/data/site.ts). */
  icon: string;
  /** Groups are separated by space in the column: the member, the app, Opus, staff. */
  group: 1 | 2 | 3 | 4;
}

export const SETTINGS: readonly SettingsCategory[] = [
  { key: 'account', label: 'Account', hint: 'Email, password, sign out', href: '/account/settings/account', icon: 'user', group: 1 },
  { key: 'profile', label: 'Profile', hint: 'Your page, photos, availability', href: '/account/settings/profile', icon: 'idcard', group: 1 },
  { key: 'connected', label: 'Connected accounts', hint: 'Spotify, Discord', href: '/account/connected', icon: 'link', group: 1 },
  { key: 'privacy', label: 'Privacy & safety', hint: 'Who sees you, blocked people', href: '/account/settings/privacy', icon: 'shield', group: 2 },
  { key: 'notifications', label: 'Notifications', hint: 'Email', href: '/account/settings/notifications', icon: 'bell', group: 2 },
  { key: 'appearance', label: 'Appearance', hint: 'Theme, motion', href: '/account/settings/appearance', icon: 'appearance', group: 2 },
  { key: 'support', label: 'Help & support', hint: 'Feedback, tips', href: '/account/settings/support', icon: 'help', group: 3 },
  { key: 'about', label: 'About', hint: 'Opus, privacy, terms', href: '/account/settings/about', icon: 'info', group: 3 },
  { key: 'admin', label: 'Administration', hint: 'Staff only', href: '/account/settings/admin', icon: 'key', group: 4 },
];

export const isSettingsKey = (v: unknown): v is SettingsKey => SETTINGS.some((c) => c.key === v);

/** The categories a member is shown. Staff-only and empty categories are left out, never greyed. */
export function visibleSettings(f: { admin: boolean; connectable: boolean }): SettingsCategory[] {
  return SETTINGS.filter((c) => (c.key !== 'admin' || f.admin) && (c.key !== 'connected' || f.connectable));
}

/** May this member open this category's page? The same rule as the list, so a hidden category is a 404, not a secret page. */
export function maySee(key: SettingsKey, f: { admin: boolean; connectable: boolean }): boolean {
  return visibleSettings(f).some((c) => c.key === key);
}

/** Old in-page anchors of the one long Settings page, kept working: `/account#st-look` and friends. */
export const LEGACY_ANCHORS: Record<string, string> = {
  '#st-account': '/account/settings/account',
  '#st-work': '/account/settings/profile',
  '#st-prefs': '/account/settings/privacy',
  '#st-look': '/account/settings/appearance',
  '#st-about': '/account/settings/about',
  '#st-team': '/account/settings/admin',
};
