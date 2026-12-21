/**
 * Right-click a feature (Bogo 2026-12-21: "right click a feature and like report a feature or leave feedback").
 * The pure rules: what the feature is called and how a note says where it came from. The menu itself is
 * src/components/ui/FeatureMenu.astro. Notes go to the existing "Tell us" store (member_feedback, /api/help);
 * reporting a person or their content stays the one Report dialog.
 */

/** Things whose own browser menu matters more than ours: links, pictures, media, fields, the map. */
export const NATIVE_MENU = 'a[href], img, picture, video, audio, canvas, iframe, input, textarea, select, [contenteditable=""], [contenteditable="true"], .maplibregl-map, [data-native-menu]';
/** Running text: a long press there selects words on a phone, so it is left alone on touch. */
export const READING_TEXT = 'p, blockquote, pre, td, li, dd';

/** A feature's name as shown and stored: one line, at most 60 characters. */
export function featureName(raw: string | null | undefined): string {
  const t = (raw ?? '').replace(/\s+/g, ' ').trim();
  return t.length > 60 ? t.slice(0, 59).trimEnd() + '…' : t;
}

/** What is kept with the note: the page's path (never its query, which can carry a private link) and the feature. */
export function pageTag(path: string, feature: string): string {
  const p = (path.split(/[?#]/)[0] || '/').slice(0, 120);
  const f = featureName(feature);
  return (f ? p + ' · ' + f : p).slice(0, 200);
}
