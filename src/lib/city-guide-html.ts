/**
 * The city guide header in World: panoramic photo, city name and region, live counts, Follow City,
 * a short introduction and an expandable music history. Pure (strings in, HTML out) so it renders the same
 * wherever World shows a guide. Counts come from the live directory, never from the guide data.
 */
import type { CityGuideEntry } from '../data/city-guides.ts';
import { photoSrc, photoSrcset } from '../data/city-guides.ts';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export interface GuideCounts { name: string; total: number; musicians: number; studios: number; organizations: number }

/** "12 professionals · 3 studios · 1 organization", or an honest line when nobody has published yet. */
export function countsLine(g: GuideCounts): string {
  const parts = [g.musicians && plural(g.musicians, 'professional', 'professionals'), g.studios && plural(g.studios, 'studio', 'studios'),
    g.organizations && plural(g.organizations, 'group', 'groups')].filter(Boolean);
  return parts.length ? `${parts.join(' · ')} on Opus` : `No one in ${g.name} has published a profile yet`;
}

/** 6, 1,240, 12.4K, 1.29M: the facts row stays one line on a phone. Exact numbers sit in the score line. */
export const compact = (n: number) => (n < 10_000 ? n.toLocaleString('en-US') : new Intl.NumberFormat('en-US', { notation: 'compact', maximumSignificantDigits: 3 }).format(n));

/**
 * Three numbers, part of the card itself (Bogo 2026-12-04: no Opus score, no bar, nothing extra; "just the studios,
 * people, and then population", made to "look integrated with the card"): one quiet line inside the photo under the
 * city's name. Population arrives once the area's total has loaded and is left out when it can't be.
 * The Opus score (src/lib/territory.ts) is switched off, not deleted: see SCORE_ENABLED in src/lib/features.ts.
 */
function nums(g: GuideCounts): string {
  const n = (v: number, label: string) => `<span${v === 0 ? ' class="is-zero"' : ''}><strong>${compact(v)}</strong> ${label}</span>`;
  return `<p class="wg__nums">${n(g.musicians, g.musicians === 1 ? 'Person' : 'People')}${n(g.studios, g.studios === 1 ? 'Studio' : 'Studios')}<span data-score-popbox hidden><strong data-score-pop></strong> Population</span></p>`;
}

/** A city with no photograph still gets a face (Bogo 2026-12-03: every city should have a picture): a soft evening
 *  sky in a colour that is always the same for that city, drawn in CSS. Never a stock photo of somewhere else. */
export function cityHue(name: string): number {
  let h = 0;
  for (const c of name) h = (h * 31 + c.codePointAt(0)!) % 360;
  return h;
}

export function cityGuideHeader(g: GuideCounts, o: { /** The city's centre: its local time is said under its name (src/scripts/clock.ts fills it in). */ at?: { lat: number; lng: number }; region?: string; entry?: CityGuideEntry; followId?: string }): string {
  const e = o.entry;
  const p = e?.photo;
  const img = p ? `<img src="${esc(photoSrc(p))}" srcset="${esc(photoSrcset(p))}" sizes="(max-width: 860px) 100vw, 32vw" alt="${esc(p.alt)}" width="1920" height="${Math.round(1920 / p.ratio)}" decoding="async" fetchpriority="high" onerror="this.remove()" />` : '';
  const credit = p ? `<small class="wg__credit">Photo: <a href="${esc(p.creditUrl)}" target="_blank" rel="noopener">${esc(p.credit)}</a>, <a href="${esc(p.licenseUrl)}" target="_blank" rel="noopener">${esc(p.license)}</a></small>` : '';
  const follow = o.followId
    ? `<button type="button" class="wg__follow" data-follow="${esc(o.followId)}" data-follow-name="${esc(g.name)}" aria-pressed="false"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="wg__fplus" d="M12 5v14M5 12h14"/><path class="wg__fcheck" d="m5 12.5 4.5 4.5L19 7.5"/></svg><span data-follow-label>Follow City</span></button>`
    : '';
  // No About section: Bogo 2026-12-03 found the city's history not relevant here. The copy stays in city-guides.ts.
  // The photo is the header: the city's name, region and live counts sit inside it, so the people are right beneath.
  return `<header class="wg__head">
<div class="wg__banner${p ? '' : ' wg__banner--drawn'}"${p ? ` style="--tone:${esc(p.tone)};--fx:${p.focusX ?? 50}%"` : ` style="--h:${cityHue(g.name)}"`}>
  ${img}
  <div class="wg__ov">
    <div class="wg__id"><h2 class="wg__title" id="wg-title">${esc(g.name)}</h2>${e?.title ? `<p class="wg__kicker">${esc(e.title)}</p>` : ''}<p class="wg__meta" aria-live="polite">${esc([o.region, g.total ? '' : countsLine(g)].filter(Boolean).join(' · '))}</p>${o.at ? `<p class="ck wg__clock" data-clock="full" data-at="${o.at.lat},${o.at.lng}"></p>` : ''}${nums(g)}</div>
    ${follow}
  </div>
  ${credit}
</div>
</header>`;
}
