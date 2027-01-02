/**
 * Person: the one way a person is drawn outside their own profile page (credits, collaborators, sessions, mutual
 * connections). A circle with their photo, else the quiet Opus mark (never initials), their name, and one true line
 * about them (a role, a specialty, a city). Styles: `.person` and `.faces` in src/styles/system.css.
 * Used by Person.astro on the server and by page scripts that build rows in the browser.
 */
import { faceAttrs } from './face.ts';
import { esc } from './html.ts';

export interface PersonView {
  name: string;
  /** Their profile address; someone named on a work who is not a member has none and is not a link. */
  href?: string | null;
  photo?: string | null;
  /** One line under the name. */
  line?: string | null;
  /** A second, quieter line (real counts only). */
  note?: string | null;
  verified?: boolean;
}
export interface PersonOpts { size?: 'sm' | 'md' | 'lg' | 'xl'; stack?: boolean; className?: string; title?: string; /** Profile id: marks the person for live status (live-status.ts) and the picture as its face. */ pid?: string | null }

const cssUrl = (u: string) => u.replace(/["\\()\s]/g, (c) => '%' + c.charCodeAt(0).toString(16));

/** The circle alone. */
export const facePic = (photo?: string | null, label = '', face = false, name = label) =>
  `<span class="person__pic${photo ? '' : ' st-blank'}"${faceAttrs(name, photo)}${face ? ' data-face' : ''}${photo ? ` style="background-image:url(&quot;${esc(cssUrl(photo))}&quot;)"` : ''}${label ? ` role="img" aria-label="${esc(label)}"` : ' aria-hidden="true"'}></span>`;

export function personHtml(p: PersonView, o: PersonOpts = {}): string {
  const cls = ['person', o.size && o.size !== 'md' ? `person--${o.size}` : '', o.stack ? 'person--stack' : '', o.className ?? ''].filter(Boolean).join(' ');
  const inner = facePic(p.photo, '', !!o.pid, p.name) + `<span class="person__t"><b>${esc(p.name)}${p.verified ? SEAL_SVG : ''}</b>${p.line ? `<small>${esc(p.line)}</small>` : ''}${p.note ? `<small class="person__n">${esc(p.note)}</small>` : ''}</span>`;
  const title = (o.title ? ` title="${esc(o.title)}"` : '') + (o.pid ? ` data-pid="${esc(o.pid)}"` : '');
  return p.href ? `<a class="${cls}" href="${esc(p.href)}"${title}>${inner}</a>` : `<span class="${cls}"${title}>${inner}</span>`;
}

/** A short overlapping row of faces, for "made with" and "you both know" lines. */
export const facesHtml = (people: { name: string; photo?: string | null }[], max = 3) =>
  `<span class="faces" aria-hidden="true">${people.slice(0, max).map((x) => facePic(x.photo, '', false, x.name)).join('')}</span>`;

/* ---------------------------------------------------------------------------------------------------------------
 * Portrait: a person offered for discovery (Bogo 2026-12-14, "the photography should dominate"; a streaming app's
 * "Fans also like" row as the reference). A large circle, the name centred under it, a Verified seal right beside a
 * verified name, nothing else unless the heading above does not already say what they do. Rows of them swipe
 * (`.prow`), a collection is a grid (`.pgrid`). Styles: src/styles/portraits.css. Used by World (shelves, New in,
 * People to meet, See all), Discover's People, Network's suggestions and the profile's "Works with" on phones.
 * The picture is their photo, else the artwork the caller passes (their latest release), else their initials (face.ts).
 * There is no saved photo position on Opus, so the crop is centred, a little above the middle
 * (`object-position: 50% 25%`, the same as the profile's own portrait).
 * --------------------------------------------------------------------------------------------------------------- */
export interface PortraitView {
  name: string;
  /** Their profile; World passes none and opens its own card instead (`open`). */
  href?: string | null;
  photo?: string | null;
  verified?: boolean;
  /** Trusted markup that replaces the standard seal (World's own badge, which labels sample badges). */
  badge?: string;
  /** Development and preview data: a small "Sample" tag under the name. Never on production (no sample rows there). */
  sample?: boolean;
  /** One quiet line, only where the heading above does not already say it. */
  line?: string | null;
  /** A second quiet line (Discover's one true reason). */
  note?: string | null;
}
export interface PortraitOpts {
  /** Element for the item: 'li' in a list (default), 'article' in World's results. */
  tag?: 'li' | 'article' | 'div';
  /** Extra attributes on the item, trusted (data-id, data-pid, data-item ...). */
  attrs?: string;
  /** A button instead of a link: World opens its own profile card (`data-open`). The value is its aria-label. */
  open?: string;
  /** Trusted markup after the name (a Connect or Wave button, a hide ×). */
  extra?: string;
  className?: string;
}

export const SEAL_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="s" d="M14.54 2.53A4.2 4.2 0 0 1 18.93 5.07A4.2 4.2 0 0 1 21.47 9.46A4.2 4.2 0 0 1 21.47 14.54A4.2 4.2 0 0 1 18.93 18.93A4.2 4.2 0 0 1 14.54 21.47A4.2 4.2 0 0 1 9.46 21.47A4.2 4.2 0 0 1 5.07 18.93A4.2 4.2 0 0 1 2.53 14.54A4.2 4.2 0 0 1 2.53 9.46A4.2 4.2 0 0 1 5.07 5.07A4.2 4.2 0 0 1 9.46 2.53A4.2 4.2 0 0 1 14.54 2.53Z"/><path class="c" d="M8.4 12.3l2.4 2.4 4.9-5"/></svg>';

export function portraitHtml(p: PortraitView, o: PortraitOpts = {}): string {
  const tag = o.tag ?? 'li';
  const pic = p.photo
    ? `<img class="ptr__img" src="${esc(p.photo)}" alt="" loading="lazy" decoding="async">`
    : '';
  const seal = p.badge ?? (p.verified ? `<span class="ptr__vb" title="Opus Verified">${SEAL_SVG}<span class="sr-only">Opus Verified</span></span>` : '');
  const face = `<span class="ptr__pic${p.photo ? '' : ' st-blank'}"${faceAttrs(p.name, p.photo)} data-face>${pic}</span>`;
  const name = `<span class="ptr__name"><span class="ptr__n">${esc(p.name)}</span>${seal}</span>`;
  const hit = o.open != null
    ? `<button type="button" class="ptr__hit" data-open aria-label="${esc(o.open)}">${face}${name}</button>`
    : p.href ? `<a class="ptr__hit" href="${esc(p.href)}">${face}${name}</a>` : `<span class="ptr__hit">${face}${name}</span>`;
  const lines = (p.line ? `<span class="ptr__line">${esc(p.line)}</span>` : '') + (p.note ? `<span class="ptr__line ptr__line--note">${esc(p.note)}</span>` : '')
    + (p.sample ? '<span class="ptr__sample">Sample</span>' : '');
  const cls = ['ptr', o.className ?? ''].filter(Boolean).join(' ');
  return `<${tag} class="${cls}"${o.attrs ? ' ' + o.attrs : ''}>${hit}${lines}${o.extra ?? ''}</${tag}>`;
}

/** A swipeable row of portraits. `key` names the row so its horizontal position can be put back (World's Back). */
export const portraitRowHtml = (items: string[], o: { key?: string; label?: string; className?: string } = {}) =>
  `<ul class="prow${o.className ? ' ' + o.className : ''}" role="list"${o.key ? ` data-prow="${esc(o.key)}"` : ''}${o.label ? ` aria-label="${esc(o.label)}"` : ''}>${items.join('')}</ul>`;
