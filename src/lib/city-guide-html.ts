/**
 * The city guide header in World: panoramic photo, city name and region, live counts, Follow City,
 * a short introduction and an expandable music history. Pure (strings in, HTML out) so it renders the same
 * wherever World shows a guide. Counts come from the live directory, never from the guide data.
 */
import type { CityGuideEntry } from '../data/city-guides.ts';
import { POP_LABEL, POP_SHORT } from './population.ts';
import { photoSrc, photoSrcset } from '../data/city-guides.ts';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export interface GuideCounts { name: string; total: number; musicians: number; studios: number; organizations: number }

export const FOLLOW_ICON = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="wg__fplus" d="M12 5v14M5 12h14"/><path class="wg__fcheck" d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
/**
 * What the card says under the photograph (Bogo, early access: "remove real-world population from World"). One number
 * is large, Opus Population: the creatives who belong to this city on Opus, filled in by World from /api/population and
 * never guessed while it loads. Online, Sessions and studios are one quiet line, and only when there are any.
 */
function facts(g: GuideCounts, invite: boolean, followId?: string): string {
  const follow = followId
    ? `<button type="button" class="btn-app btn-app--soft btn-app--sm wg__follow" data-follow="${esc(followId)}" data-follow-name="${esc(g.name)}" aria-pressed="false">${FOLLOW_ICON}<span data-follow-label>Follow City</span></button>` : '';
  const ask = invite ? '<a class="btn-app btn-app--soft btn-app--sm wg__invite" href="/account/invite">Invite Creatives</a>' : '';
  return `<div class="wg__facts">
  <p class="wg__pop" data-pop aria-live="polite"><strong data-pop-n>&nbsp;</strong><span data-pop-l></span><span data-pop-s></span></p>
  <p class="wg__now" data-now></p>
  ${follow || ask ? `<div class="wg__acts">${follow}${ask}</div>` : ''}
</div>`;
}
/** The quiet line: what is going on there now, real counts only, nothing for a zero. */
export const nowLine = (o: { online: number; studios: number }): string => [o.online && `${o.online} online`, o.studios && plural(o.studios, 'studio', 'studios')].filter(Boolean).join(' · ');
/** The number and its name. A city nobody represents yet has no zero: it has the words to change that. */
export const popWords = (n: number): { n: string; label: string; /** On the phone's small card. */ short: string } => (n > 0 ? { n: n.toLocaleString('en-US'), label: POP_LABEL, short: POP_SHORT } : { n: '', label: 'Help put this city on the map.', short: 'Nobody here yet' });

/** A city with no photograph still gets a face (Bogo 2026-12-03: every city should have a picture): a soft evening
 *  sky in a colour that is always the same for that city, drawn in CSS. Never a stock photo of somewhere else. */
export function cityHue(name: string): number {
  let h = 0;
  for (const c of name) h = (h * 31 + c.codePointAt(0)!) % 360;
  return h;
}

export function cityGuideHeader(g: GuideCounts, o: { /** The city's centre: its local time is said under its name (src/scripts/clock.ts fills it in). */ at?: { lat: number; lng: number }; region?: string; entry?: CityGuideEntry; followId?: string; /** Signed in: may bring somebody. */ invite?: boolean }): string {
  const e = o.entry;
  const p = e?.photo;
  const img = p ? `<img src="${esc(photoSrc(p))}" srcset="${esc(photoSrcset(p))}" sizes="(max-width: 860px) 100vw, 32vw" alt="${esc(p.alt)}" width="1920" height="${Math.round(1920 / p.ratio)}" decoding="async" fetchpriority="high" onerror="this.remove()" />` : '';
  const credit = p ? `<small class="wg__credit">Photo: <a href="${esc(p.creditUrl)}" target="_blank" rel="noopener">${esc(p.credit)}</a>, <a href="${esc(p.licenseUrl)}" target="_blank" rel="noopener">${esc(p.license)}</a></small>` : '';
  // No About section: Bogo 2026-12-03 found the city's history not relevant here. The copy stays in city-guides.ts.
  // The photo is the header: the city's name, region and live counts sit inside it, so the people are right beneath.
  return `<header class="wg__head">
<div class="wg__banner${p ? '' : ' wg__banner--drawn'}"${p ? ` style="--tone:${esc(p.tone)};--fx:${p.focusX ?? 50}%"` : ` style="--h:${cityHue(g.name)}"`}>
  ${img}
  <div class="wg__ov">
    <div class="wg__id"><h2 class="wg__title" id="wg-title">${esc(g.name)}</h2>${e?.title ? `<p class="wg__kicker">${esc(e.title)}</p>` : ''}<p class="wg__meta" aria-live="polite">${esc(o.region ?? '')}</p>${o.at ? `<p class="ck wg__clock" data-clock="full" data-at="${o.at.lat},${o.at.lng}"></p>` : ''}</div>
  </div>
  ${credit}
</div>
${facts(g, !!o.invite, o.followId)}
</header>`;
}
