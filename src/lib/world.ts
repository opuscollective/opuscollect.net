/** Pure helpers shared by the server render and the browser. No DOM access here. */
import { faceAttrs } from './face.ts';
import { HIRE_ENABLED } from './features.ts';
import { ORG_CATEGORY_LABEL, hasPoint, type Listing, type ListingKind } from '@/types/directory';
import { SPECIALTIES, SPECIALTY_WORDS, allSpecialties, type Specialty } from '@/data/specialties';
import { regionName } from './place-short';
import { shortCountry, shortPlace } from './world-scope';
import { esc } from './html';
import { imageHtml } from './media';
import { keywordTokens, matchesKeywords } from './keywords';
import { portraitHtml } from './person';

export interface WorldFilters {
  kinds: ListingKind[]; // empty = all
  specialty?: Specialty | '';
  genre?: string;
  forHire?: boolean;
  studioType?: 'commercial' | 'home' | 'remote' | '';
  verifiedOnly: boolean;
  text: string;
}

export const isVerified = (l: Listing) =>
  l.kind === 'musician' ? l.verification === 'verified' : l.kind === 'studio' ? l.verification !== 'none' : l.verified;

export function matches(l: Listing, f: WorldFilters): boolean {
  if (f.kinds.length && !f.kinds.includes(l.kind)) return false;
  if (f.verifiedOnly && !isVerified(l)) return false;
  if (f.specialty && (l.kind !== 'musician' || !allSpecialties(l.primarySpecialty, l.specialties).includes(f.specialty))) return false;
  if (f.genre && (l.kind !== 'musician' || !l.genres.includes(f.genre))) return false;
  if (HIRE_ENABLED && f.forHire && (l.kind !== 'musician' || !l.forHire)) return false;
  if (f.studioType && (l.kind !== 'studio' || l.studioType !== f.studioType)) return false;
  const words = keywordTokens(f.text);
  if (words.length) {
    // A place is found by its city, its state or region and its country, short or in full; a role by its name and by the
    // words people use for it ("gfx", "mua"). Only what the listing already shows: a hidden city is not in it.
    const loc = l.location;
    const place = loc.country ? [loc.city, l.metro?.name ?? '', loc.region ?? '', regionName(loc.region ?? '', loc.country), loc.countryName ?? '', shortCountry(loc.country, loc.countryName), loc.country === 'US' ? 'USA United States' : loc.country === 'GB' ? 'United Kingdom' : ''] : [];
    const hay = [l.name, l.slug, ...place, kindLabel(l), ...(l.kind === 'musician' ? [...l.genres, ...allSpecialties(l.primarySpecialty, l.specialties).flatMap((s) => [SPECIALTIES[s]?.label ?? '', ...(SPECIALTY_WORDS[s] ?? [])])] : l.services)]
      .join(' ');
    if (!matchesKeywords(hay, words)) return false;
  }
  return true;
}

export type WorldStats = ReturnType<typeof stats>;
export function stats(listings: Listing[]) {
  return {
    musicians: listings.filter((l) => l.kind === 'musician').length,
    studios: listings.filter((l) => l.kind === 'studio').length,
    countries: new Set(listings.map((l) => l.location.country).filter(Boolean)).size,
    verified: listings.filter((l) => l.kind === 'musician' && l.verification === 'verified').length,
    organizations: listings.filter((l) => l.kind === 'organization').length,
  };
}

/** City-level aggregation for the homepage globe. */
export function byCity(listings: Listing[]) {
  const m = new Map<string, { city: string; country: string; lat: number; lng: number; count: number }>();
  for (const l of listings) {
    if (l.onMap === false || !hasPoint(l)) continue;
    // Aggregate to the metro area (suburbs count toward their city).
    const pt = l.metro ?? { name: l.location.city, lat: l.location.lat, lng: l.location.lng };
    const k = `${pt.name}|${l.location.country}`;
    const e = m.get(k);
    if (e) e.count++;
    else m.set(k, { city: pt.name, country: l.location.country, lat: pt.lat, lng: pt.lng, count: 1 });
  }
  return [...m.values()];
}

export { esc };
export const SEAL =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="s" d="M14.54 2.53A4.2 4.2 0 0 1 18.93 5.07A4.2 4.2 0 0 1 21.47 9.46A4.2 4.2 0 0 1 21.47 14.54A4.2 4.2 0 0 1 18.93 18.93A4.2 4.2 0 0 1 14.54 21.47A4.2 4.2 0 0 1 9.46 21.47A4.2 4.2 0 0 1 5.07 18.93A4.2 4.2 0 0 1 2.53 14.54A4.2 4.2 0 0 1 2.53 9.46A4.2 4.2 0 0 1 5.07 5.07A4.2 4.2 0 0 1 9.46 2.53A4.2 4.2 0 0 1 14.54 2.53Z"/><path class="c" d="M8.4 12.3l2.4 2.4 4.9-5"/></svg>';

export function badgeHtml(l: Listing): string {
  // Sample listings show the badge only to preview the design, and say so.
  if (l.isSample) {
    const b = l.kind === 'musician' ? l.verification === 'verified' : l.kind === 'studio' && l.verification !== 'none';
    return b ? `<span class="vb" title="Sample badge, not a real verification">${SEAL}<span class="sr-only">Sample badge, not a real verification</span></span>` : '';
  }
  if (l.kind === 'musician' && l.verification === 'verified')
    return `<span class="vb" title="Opus Verified">${SEAL}<span class="sr-only">Opus Verified</span></span>`;
  if (l.kind === 'studio' && l.verification === 'studio') return `<span class="vb" title="Opus Studio Verified">${SEAL}<span class="sr-only">Opus Studio Verified</span></span>`;
  if (l.kind === 'studio' && l.verification === 'identity') return `<span class="vchip">ID verified</span>`;
  return '';
}

/** What a listing is, in a few words: Primary Specialty, studio type, or organization category. */
export function kindLabel(l: Listing): string {
  if (l.kind === 'musician') return SPECIALTIES[l.primarySpecialty]?.label ?? '';
  if (l.kind === 'studio') return l.studioType === 'home' ? 'Home studio' : l.studioType === 'remote' ? 'Remote services' : 'Recording studio';
  return ORG_CATEGORY_LABEL[l.category];
}

export function placeText(l: Listing): string {
  const loc = l.location;
  if (loc.precision === 'hidden') return 'Location not shown';
  if (loc.precision === 'region') return [loc.region, loc.countryName ?? loc.country].filter(Boolean).join(', ');
  return loc.region ? `${loc.city}, ${loc.region}` : `${loc.city}, ${loc.countryName ?? loc.country}`;
}

/** The main image for a card or preview: portrait, studio cover, or organization cover. */
export const mainImage = (l: Listing) => (l.kind === 'musician' ? l.photo ?? l.art : l.cover ?? l.photo);

export const PIN = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>';
const STAR = '<svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>';

/** Price line for studios. Real prices come from the studio's services; sample rates say so. */
export function priceHtml(l: Listing): string {
  if (l.kind !== 'studio') return '';
  if (l.priceFrom) return `<p class="wc__price">From <b>${esc(l.priceFrom)}</b></p>`;
  if (l.hourlyRate) return `<p class="wc__price"><b>$${l.hourlyRate.amount}</b>/hr<span> · sample rate</span></p>`;
  return '';
}
/** Only shown when real reviews exist. Opus has no reviews yet, so this renders nothing today. */
export const ratingHtml = (l: Listing) =>
  l.kind === 'studio' && l.rating && l.rating.count > 0 ? `<span class="wc__rating">${STAR}${l.rating.value.toFixed(1)} <span>(${l.rating.count})</span></span>` : '';

/**
 * Tile: the visual card, used everywhere a member is shown in World.
 * 'grid': the directory, two to a row (image fills the card, words over it).
 * 'wide': the same card in the swipeable row over the map on phones.
 * 'portrait': city guide shelves (image on top, words below). The name is the button.
 */
export function tileHtml(l: Listing, variant: 'wide' | 'portrait' | 'grid', shared?: Set<string>, here?: string): string {
  const what = kindLabel(l);
  const over = variant !== 'portrait';
  // Shape says what it is (Bogo 2026-11-29): a person is a circle with their name under it, everything else a card.
  const person = variant !== 'wide' && l.kind === 'musician';
  const src = mainImage(l);
  // A person always has a picture: their photo, else their latest release, else the quiet Opus mark. Never a blank face.
  const media = person && !src ? `<span class="im im--square st-blank"${faceAttrs(l.name)}></span>`
    : imageHtml({ src, seed: l.id, kind: l.kind, ratio: person ? 'square' : variant === 'wide' ? 'photo' : 'portrait' });
  const sample = l.isSample && !l.quiet ? '<span class="wt__sample">Sample</span>' : '';
  const status = HIRE_ENABLED && l.kind === 'musician' && l.forHire ? '<span class="wt__live">For hire</span>' : '';
  const live = l.isSample ? '' : person ? ` data-pid="${esc(l.id)}"` : l.kind === 'studio' ? ` data-sid="${esc(l.id)}"` : '';
  const hours = l.kind === 'studio' ? '<span class="st-hours" data-hours hidden></span>' : '';
  // Who, what they do, where (Bogo 2027-01-01). Years, works and sound are on their card and their profile.
  const where = here && l.location.city === here ? '' : shortPlace(l.location, shared);
  return `<article class="wt wt--${variant}${variant === 'grid' ? ' wt--wide' : ''} wt--${l.kind}${person ? ' wt--person' : ''}" data-id="${esc(l.id)}"${live}>
  <div class="wt__media"${person ? ' data-face' : ''}>${media}</div>
  <div class="wt__body">
    <h3 class="wt__name"><button type="button" class="wt__hit" data-open aria-label="${esc(l.name)}, ${esc(what)}, ${esc(placeText(l))}${l.isSample ? ', sample listing' : ''}. Open preview"><span>${esc(l.name)}</span></button>${badgeHtml(l)}</h3>
    <p class="wt__meta">${esc(what)}${sample}${hours}</p>
    ${over ? (where ? `<p class="wt__where">${esc(where)}</p>` : '') : status}
  </div>
</article>`;
}

/**
 * A person as a portrait (phones and tablets: World's shelves and See all; src/lib/person.ts, src/styles/portraits.css).
 * The circle and the name only: the shelf's heading already says what they do. It keeps World's hooks: `data-id` (open
 * the card, warm it on press, mark it active), `data-pid` (live status on the circle), the `data-open` button.
 */
export function portraitTile(l: Listing, o: { line?: boolean; place?: boolean; shared?: Set<string>; /** The city already named above the row: not said again under each person. */ here?: string } = {}): string {
  const live = l.isSample ? '' : ` data-pid="${esc(l.id)}"`;
  return portraitHtml(
    { name: l.name, photo: mainImage(l) ?? null, badge: badgeHtml(l), sample: !!l.isSample && !l.quiet, line: o.line ? kindLabel(l) : null, note: o.place && !(o.here && l.location.city === o.here) ? shortPlace(l.location, o.shared) || null : null },
    { attrs: `data-id="${esc(l.id)}"${live}`, open: `${l.name}, ${kindLabel(l)}, ${placeText(l)}${l.isSample ? ', sample listing' : ''}. Open preview` },
  );
}
