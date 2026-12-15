/**
 * ProfilePreview and ProfileGallery: the expanded profile shown when a card or marker is opened.
 * Pure HTML builders (no DOM), so the same markup works in the split panel, the List view drawer
 * and the phone bottom sheet. Every string from the server is escaped.
 */
import { HIRE_ENABLED } from './features.ts';
import type { Listing } from '@/types/directory';
import type { ProfileDetail, PreviewAction } from '@/server/world-detail';
import { esc } from './html';
import { imageHtml } from './media';
import { PIN, badgeHtml, kindLabel, mainImage, placeText, priceHtml, ratingHtml } from './world';
import { SPECIALTIES, allSpecialties } from '@/data/specialties';
import { SOCIALS } from '@/data/socials';
import { facesHtml } from './person';
import { playerHtml } from './demos';
import type { WorldNow } from '@/server/world-now';

const section = (title: string, body: string, deep = false) => (body ? `<section class="pv__sec${deep ? ' pv__sec--deep' : ''}"><h3>${esc(title)}</h3>${body}</section>` : '');
const chips = (xs: string[]) => (xs.length ? `<ul class="pv__chips">${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
const EXT = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>';
const UP = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-label="Thumbs up"><path d="M7 11v9H4v-9zM7 11l4-7a2 2 0 0 1 2 2v4h5a2 2 0 0 1 2 2.300l-1.200 6a2 2 0 0 1-2 1.700H7"/></svg>';
const PLAY = '<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 5.5v13l11-6.5z"/></svg>';

/** Small drawn icons for the card's actions on phones (hidden on wide screens, where the words are enough). */
const IC = (d: string) => `<svg class="pv__ic" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICONS: Record<string, string> = {
  Connect: IC('<circle cx="10" cy="8" r="3.5"/><path d="M3.5 20a6.5 6.5 0 0 1 13 0M19 8v6M16 11h6"/>'),
  Request: IC('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>'),
  View: IC('<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>'),
};
const iconFor = (label: string) => ICONS[label.split(' ')[0] ?? ''] ?? '';

/** A button only looks live when it does something. Otherwise it is disabled and says why. */
function actionHtml(a: PreviewAction, primary: boolean): string {
  const cls = primary ? 'btn-app btn-app--sm pv__btn' : 'btn-app btn-app--ghost btn-app--sm pv__btn pv__btn--quiet';
  const inner = `${iconFor(a.label)}<span>${esc(a.label)}</span>`;
  if (a.href) return `<a class="${cls}" href="${esc(a.href)}">${inner}</a>`;
  return `<button type="button" class="${cls}" disabled aria-describedby="pv-why">${inner}</button>`;
}

/** ProfileGallery: a scroll-snapping strip of fixed-ratio photos. */
export function galleryHtml(images: string[], seed: string, name: string): string {
  if (!images.length) return '';
  const items = images.map((src, i) => `<li>${imageHtml({ src, seed: `${seed}-g${i}`, kind: 'gallery', ratio: 'photo', alt: `${name}, photo ${i + 1} of ${images.length}` })}</li>`).join('');
  return `<div class="pg" data-gallery>
  <ul class="pg__strip" tabindex="0" aria-label="Photos of ${esc(name)}">${items}</ul>
  ${images.length > 1 ? `<div class="pg__nav"><button type="button" data-g="-1" aria-label="Previous photo">‹</button><button type="button" data-g="1" aria-label="Next photo">›</button></div>` : ''}
</div>`;
}

export function previewHtml(l: Listing, d: ProfileDetail): string {
  const hero = imageHtml({ src: mainImage(l), seed: l.id, kind: l.kind, ratio: l.kind === 'musician' ? 'portrait' : 'wide', alt: l.kind === 'musician' ? `Photo of ${l.name}` : `${l.name}`, eager: true });
  const sample = l.isSample ? '<span class="wc__sample">Sample</span>' : '';

  let roles = '';
  let status = '';
  let conns = '';
  let tags = '';
  let glance = '';
  if (l.kind === 'musician') {
    // The header names the Primary Specialty; everything else they do, and their genres, follow as chips.
    const all = allSpecialties(l.primarySpecialty, l.specialties).map((s) => SPECIALTIES[s]?.label).filter(Boolean) as string[];
    roles = `<p class="pv__roles"><span class="is-primary">${esc(all[0] ?? '')}</span></p>`;
    tags = chips([...all.slice(1), ...l.genres].slice(0, 8));
    status = HIRE_ENABLED && l.forHire ? '<p class="wc__status is-live">For hire</p>' : '';
    // One quiet line with the city: "Birmingham, AL · 12 connections".
    if (typeof d.connections === 'number' && d.connections > 0 && !l.isSample) conns = `<span class="pv__cn">${d.connections.toLocaleString('en-US')} ${d.connections === 1 ? 'connection' : 'connections'}</span>`;
  } else {
    roles = `<p class="pv__roles"><span class="is-primary">${esc(kindLabel(l))}</span></p>`;
    if (l.kind === 'studio') {
      const price = priceHtml(l);
      status = `<div class="pv__price">${price}${ratingHtml(l)}</div>${l.acceptsBookingRequests && !l.isSample ? '<p class="wc__status is-live">Taking session requests</p>' : ''}`;
    }
  }

  const why = d.actions.primary.disabledReason ?? d.actions.profile.disabledReason;
  const actions = `<div class="pv__actions">${actionHtml(d.actions.primary, true)}${l.kind === 'studio' && !d.isSample && d.actions.primary.href ? `<a class="btn-app btn-app--ghost btn-app--sm pv__btn pv__btn--quiet" href="/sessions/new?kind=place&amp;studio=${esc(l.id)}">Open a session here</a>` : ''}${actionHtml(d.actions.profile, false)}</div>${why ? `<p class="pv__why" id="pv-why">${esc(why)}${d.isSample ? '. Actions turn on for real members.' : '.'}</p>` : ''}`;

  const bio = d.bio ? `<p class="pv__bio">${esc(d.bio)}</p>` : '';
  let body = '';
  if (l.kind === 'musician') {
    const featured = d.featured.map((f) => `<li><a href="${esc(f.url)}" target="_blank" rel="noopener noreferrer"><span class="pv__play">${PLAY}</span><span><b>${esc(f.title)}</b><small>${esc(f.platform)}</small></span>${EXT}</a></li>`).join('');
    const credits = d.credits.map((c) => {
      const t = `<b>${esc(c.title)}</b><small>${esc([c.role, c.artist, c.year].filter(Boolean).join(' · '))}</small>`;
      return `<li>${c.url ? `<a href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">${t}</a>` : `<span>${t}</span>`}</li>`;
    }).join('');
    // Releases as covers, with the title and year on the artwork. No artwork: a quiet tinted tile carries the same words.
    const rel = (d.releases ?? []).map((r, i) => `<li><a href="${esc(r.url)}" title="${esc(r.meta)}"${r.cover ? '' : ` class="is-blank" style="--h:${(i * 47 + 210) % 360}"`}>${r.cover ? `<img src="${esc(r.cover)}" alt="" loading="lazy" decoding="async">` : ''}<span class="pv__cv"><b>${esc(r.title)}</b>${r.year ? `<small>${esc(r.year)}</small>` : ''}</span></a></li>`).join('');
    // Their other platforms as one row of icons: the deeper look, one tap away (Bogo 2026-12-07).
    const icons = d.links.map((x) => { const s = SOCIALS.find((k) => k.key === x.key) as { icon: string; fill?: string } | undefined; return s ? `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(x.label)}" title="${esc(x.label)}"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${s.icon}"/>${s.fill ? `<path d="${s.fill}" fill="currentColor" stroke="none"/>` : ''}</svg></a>` : ''; }).join('');
    // What they did, first: three works with their role, each with a 30-second listen when Apple has one.
    // Featured work leads at size with its real artwork; the next two follow as rows. Each cover plays Apple's 30-second preview where Apple has one.
    const playBtn = (t: NonNullable<ProfileDetail['top']>[number], i: number) => `<button type="button" class="pv__tplay" data-play="${esc(t.id)}" aria-label="Play a preview of ${esc(t.title)}"${t.cover ? ` style="background-image:url('${esc(t.cover)}')"` : ` data-blank style="--h:${(i * 47 + 210) % 360}"`}>${PLAY}</button>`;
    const [lead, ...rest] = d.top ?? [];
    const leadHtml = lead ? `<div class="pv__lead">${playBtn(lead, 0)}<a href="${esc(lead.url)}"><b>${esc(lead.title)}</b><small>${esc(lead.line)}</small></a></div>` : '';
    const top = rest.map((t, i) => `<li>${playBtn(t, i + 1)}<a href="${esc(t.url)}"><b>${esc(t.title)}</b><small>${esc(t.line)}</small></a></li>`).join('');
    const more = (d.worksTotal ?? 0) > 3 && d.actions.profile.href ? `<a class="pv__all" href="${esc(d.actions.profile.href)}#works">All ${d.worksTotal} on their profile</a>` : '';
    // At a glance, above the buttons: their own line, then what they do. Below: something to hear, then who they've made work with.
    const proof = [d.years, l.collaborators ? `${l.collaborators} ${l.collaborators === 1 ? 'collaborator' : 'collaborators'}` : '', l.credits ? `${l.credits} ${l.credits === 1 ? 'work' : 'works'}` : ''].filter(Boolean).join(' · ');
    glance = (proof && !l.isSample ? `<p class="pv__proof">${esc(proof)}</p>` : '') + (d.tagline ? `<p class="pv__tag">${esc(d.tagline)}</p>` : '') + tags + (icons ? `<div class="pv__soc">${icons}</div>` : '');
    const song = d.song ? `<li><a href="${esc(d.song.url)}" target="_blank" rel="noopener noreferrer nofollow"><span class="pv__play"${d.song.artwork ? ` style="background-image:url('${esc(encodeURI(d.song.artwork))}')"` : ''}>${PLAY}</span><span><b>${esc(d.song.title)}</b><small>${d.song.ups > 0 ? `${UP} ${d.song.ups}` : 'Latest post'}</small></span>${EXT}</a></li>` : '';
    const ww = d.workedWith;
    const faces = ww ? `<span class="pv__ovf">${ww.people.map((x) => `<span title="${esc(x.name)}"${x.photo ? ` style="background-image:url('${esc(x.photo)}')"` : ''}>${x.photo ? '' : esc(x.name.slice(0, 1))}</span>`).join('')}</span><p class="pv__ov">${ww.people.slice(0, 2).map((x) => `<b>${esc(x.name)}</b>`).join(', ')}${ww.n > 2 ? ` and ${ww.n - 2} more` : ''}</p>` : '';
    const groups = (d.groups ?? []).map((g) => `<li><a href="${esc(g.href)}">${esc(g.name)}</a></li>`).join('');
    // Who they are, what they've made, what they're making now, then the rest. The two "now" slots are filled from
    // GET /api/world/:id/now for signed-in members (public Demos and services); empty slots draw nothing.
    const live = !d.isSample;
    body = section('Works', leadHtml ? `${leadHtml}${top ? `<ul class="pv__top" role="list">${top}</ul>` : ''}${more}` : rel ? `<ul class="pv__covers" role="list">${rel}</ul>` : '')
      + (live ? '<div class="pv__slot" data-pv-demos hidden></div>' : '')
      + (live ? '<div class="pv__slot" data-pv-svc hidden></div>' : '')
      // The deeper sections: in the sheet on phones; on desktop the card is an overview and these wait on the full profile.
      + section('About', bio, true)
      + section('Listen', song || featured ? `<ul class="pv__list pv__list--media">${song}${featured}</ul>` : '', true)
      + section('Worked with', faces ? `<div class="pv__with">${faces}</div>` : '', true)
      + section('Groups', groups ? `<ul class="pv__links">${groups}</ul>` : '', true)
      + section('Credits', credits ? `<ul class="pv__list">${credits}</ul>` : '', true)
      + section('Highlights', d.achievements.length ? `<ul class="pv__bullets">${d.achievements.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : '', true);
    if (body.includes('pv__sec--deep') && d.actions.profile.href) body += `<a class="pv__deeplink" href="${esc(d.actions.profile.href)}">More on ${esc(l.name.split(' ')[0] ?? l.name)}’s profile ${EXT}</a>`;
  } else if (l.kind === 'studio') {
    const services = d.services.map((s) => `<li><span><b>${esc(s.name)}</b><small>${esc([s.detail, s.description].filter(Boolean).join(' · '))}</small></span>${s.price ? `<em>${esc(s.price)}</em>` : ''}</li>`).join('');
    body = section('Gallery', galleryHtml(d.gallery, l.id, l.name))
      + section('About', bio)
      + section('Services', services ? `<ul class="pv__list pv__list--svc">${services}</ul>` : '')
      + section('Equipment', chips(d.equipment))
      + section('Reviews', l.rating && l.rating.count ? ratingHtml(l) : '<p class="pv__muted">No reviews yet. Reviews open with completed bookings.</p>');
  } else {
    body = section('About', bio)
      + section('Services', chips(l.services))
      + section(l.href?.startsWith('/c/') ? 'Members' : 'Selected projects', d.projects.length ? `<ul class="pv__bullets">${d.projects.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : '');
  }

  // The photo carries over to the profile page as one element (cross-document view transition, see global.css).
  const hm = /^\/([A-Za-z0-9_-]+)$/.exec(d.actions.profile.href ?? '');
  const vt = hm ? ` style="view-transition-name:pf-${hm[1]}"` : '';
  const washSrc = mainImage(l);
  const wash = washSrc ? `<div class="pv__wash" aria-hidden="true" style="background-image:url('${esc(washSrc)}')"></div>` : '';
  return `<article class="pv pv--${l.kind}" aria-labelledby="pv-name">
  ${wash}<div class="pv__hero"${vt}>${hero}</div>
  <div class="pv__body">
    <header class="pv__head">
      <div class="pv__title"><h2 id="pv-name">${esc(l.name)}</h2>${badgeHtml(l)}${sample}</div>
      ${roles}
      <p class="wc__where">${PIN}<span>${esc(placeText(l))}</span>${conns}</p>
      ${status}
      ${glance}
    </header>
    ${l.kind === 'musician' && !d.isSample ? '<div class="pv__slot pv__slot--now" data-pv-now hidden></div>' : ''}
    ${actions}
    ${l.kind === 'musician' && !d.isSample ? '<div class="pv__overlap" data-pv-overlap hidden></div>' : ''}
    ${body}
  </div>
</article>`;
}

/**
 * The loading state is the finished card with the parts we don't have yet drawn as their own shapes.
 * Everything the search result already carries (photo, name, badge, specialty, place) is drawn for real,
 * with the same classes as previewHtml, so nothing moves or re-aligns when the profile arrives.
 */
function knownTop(l: Listing): string {
  const hero = imageHtml({ src: mainImage(l), seed: l.id, kind: l.kind, ratio: l.kind === 'musician' ? 'portrait' : 'wide', alt: '', eager: true });
  const washSrc = mainImage(l);
  const wash = washSrc ? `<div class="pv__wash" aria-hidden="true" style="background-image:url('${esc(washSrc)}')"></div>` : '';
  return `${wash}<div class="pv__hero">${hero}</div>`;
}
function knownHead(l: Listing, loading = true): string {
  return `<header class="pv__head">
      <div class="pv__title"><h2 id="pv-name">${esc(l.name)}</h2>${badgeHtml(l)}${l.isSample ? '<span class="wc__sample">Sample</span>' : ''}</div>
      <p class="pv__roles"><span class="is-primary">${esc(kindLabel(l))}</span></p>
      <p class="wc__where">${PIN}<span>${esc(placeText(l))}</span></p>
      ${loading && l.kind === 'musician' ? '<span class="pv__skel pv__skel--line" aria-hidden="true"></span>' : ''}
    </header>`;
}
const bar = (cls = '') => `<span class="pv__skel${cls}"></span>`;
const skelRows = (n: number) => `<ul class="pv__skrows" aria-hidden="true">${Array.from({ length: n }, () => `<li><span class="pv__skel pv__skel--sq"></span><span>${bar()}${bar(' pv__skel--short')}</span></li>`).join('')}</ul>`;

export const previewSkeleton = (l?: Listing) => {
  const kind = l?.kind ?? 'musician';
  const top = l ? knownTop(l) : `<div class="pv__hero"><span class="im im--${kind === 'musician' ? 'portrait' : 'wide'} is-skel"></span></div>`;
  const head = l ? knownHead(l) : `<header class="pv__head" aria-hidden="true">${bar(' pv__skel--name')}${bar(' pv__skel--line')}</header>`;
  return `<article class="pv pv--${kind} pv--loading" aria-busy="true" aria-labelledby="pv-name">
  ${top}
  <div class="pv__body">
    ${head}
    <div class="pv__actions pv__skacts" aria-hidden="true"><span class="pv__skel pv__skel--btn"></span><span class="pv__skel pv__skel--btn"></span></div>
    <section class="pv__sec" aria-hidden="true">${bar(' pv__skel--h')}${kind === 'musician' ? `<div class="pv__lead"><span class="pv__skel pv__tplay pv__skel--cover"></span><span class="pv__sklead">${bar(' pv__skel--title')}${bar(' pv__skel--short')}</span></div>${skelRows(2)}` : skelRows(3)}</section>
    <p class="sr-only">Loading ${esc(l?.name ?? 'profile')}</p>
  </div>
</article>`;
};

/** A failed or missing profile keeps what we already know on screen, then says what happened and what to do. */
export const previewError = (msg: string, retry: boolean, l?: Listing) => `<article class="pv pv--${l?.kind ?? 'musician'} pv--error" role="alert">
  ${l ? knownTop(l) : ''}
  <div class="pv__body">
    ${l ? knownHead(l, false) : ''}
    <div class="pv__fail"><p class="wp__empty-title">${esc(msg)}</p>
    <div class="wp__empty-actions">${retry ? '<button type="button" class="btn-app btn-app--sm" data-preview-retry>Try again</button>' : ''}<button type="button" class="btn-app btn-app--ghost btn-app--sm" data-preview-close>Back to results</button></div></div>
  </div>
</article>`;

/** What the signed-in visitor shares with this member (see /api/world/:id/overlap). Empty string when nothing overlaps. */
export interface OverlapView { connected?: boolean; mutualCount: number; mutuals: { handle: string; name: string; photo: string | null }[]; works: { id: string; title: string; cover: string | null; year: string }[] }
/** One quiet row: overlapping faces of mutual connections and covers of shared works, then one line naming them. */
export function overlapHtml(o: OverlapView): string {
  if (o.mutualCount <= 0 && o.works.length === 0) return '';
  const faces = o.mutuals.slice(0, 3).map((m) => `<a href="/${esc(m.handle)}" title="${esc(m.name)}"${m.photo ? ` style="background-image:url('${esc(m.photo)}')"` : ''}>${m.photo ? '' : esc(m.name.slice(0, 1))}</a>`).join('');
  const thumbs = o.works.slice(0, 3).map((w) => `<a class="is-sq" href="/r/${esc(w.id)}" title="${esc(w.title)}"${w.cover ? ` style="background-image:url('${esc(w.cover)}')"` : ''}>${w.cover ? '' : esc(w.title.slice(0, 1))}</a>`).join('');
  const list = (xs: string[], total: number, more: string) => xs.map((x) => `<b>${esc(x)}</b>`).join(', ') + (total > xs.length ? ` and ${total - xs.length} ${more}` : '');
  const parts: string[] = [];
  if (o.mutualCount > 0) {
    const names = o.mutuals.slice(0, 2).map((m) => m.name.split(' ')[0]!);
    parts.push(names.length ? `You both know ${list(names, o.mutualCount, o.mutualCount - names.length === 1 ? 'other' : 'others')}` : `${o.mutualCount} mutual ${o.mutualCount === 1 ? 'connection' : 'connections'}`);
  }
  if (o.works.length > 0) parts.push(`Together on ${list(o.works.slice(0, 2).map((w) => w.title), o.works.length, 'more')}`);
  return `${faces || thumbs ? `<span class="pv__ovf">${faces}${thumbs}</span>` : ''}<p class="pv__ov">${parts.join('<i aria-hidden="true"> · </i>')}</p>`;
}

/**
 * Opus Presence and the creative's current work, drawn into the card's slots. `presence` is the member's live Session as this
 * viewer may see it (a private one from outside is only "Private Session"); Demos play the current version only, through the same authorised player as the Demo page.
 */
export function nowParts(n: WorldNow): { now: string; demos: string; svc: string } {
  const p = n.presence;
  const now = p ? `<div class="pvp" role="status">
  <p class="pvp__k"><i class="pvp__dot" aria-hidden="true"></i>${esc(p.kicker)}</p>
  ${p.href ? `<a class="pvp__t" href="${esc(p.href)}">${esc(p.title)}</a>` : `<p class="pvp__t">${esc(p.title)}</p>`}
  ${p.faces.length || p.line ? `<div class="pvp__row">${facesHtml(p.faces, 4)}<span class="pvp__l">${esc(p.line)}</span></div>` : ''}
  ${p.action ? `<a class="btn-app btn-app--sm${p.action.quiet ? ' btn-app--ghost' : ''} pvp__go" href="${esc(p.action.href)}">${esc(p.action.label)}</a>` : ''}
</div>` : '';
  const demos = n.demos.length ? section('Working on', `<ul class="pv__demos" role="list">${n.demos.map((d) => `<li>
    <a class="pv__dt" href="${esc(d.href)}"><b>${esc(d.title)}</b><small>${esc(d.needs)}</small></a>
    ${d.current ? playerHtml({ src: d.current.src, title: d.title, ms: d.current.ms, peaks: d.current.peaks, size: 'sm' }) : ''}
  </li>`).join('')}</ul>`) : '';
  const svc = n.services.length ? section('Services', `<ul class="pv__list pv__list--svc">${n.services.map((x) => `<li><a href="${esc(x.href)}"><span><b>${esc(x.title)}</b></span><em><span class="paid">Paid</span> ${esc(x.price)}</em></a></li>`).join('')}</ul>`) : '';
  return { now, demos, svc };
}
