/**
 * Person: the one way a person is drawn outside their own profile page (credits, collaborators, sessions, mutual
 * connections). A circle with their photo, else the quiet Opus mark (never initials), their name, and one true line
 * about them (a role, a specialty, a city). Styles: `.person` and `.faces` in src/styles/system.css.
 * Used by Person.astro on the server and by page scripts that build rows in the browser.
 */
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
}
export interface PersonOpts { size?: 'sm' | 'md' | 'lg' | 'xl'; stack?: boolean; className?: string; title?: string }

const cssUrl = (u: string) => u.replace(/["\\()\s]/g, (c) => '%' + c.charCodeAt(0).toString(16));

/** The circle alone. */
export const facePic = (photo?: string | null, label = '') =>
  `<span class="person__pic${photo ? '' : ' st-blank'}"${photo ? ` style="background-image:url(&quot;${esc(cssUrl(photo))}&quot;)"` : ''}${label ? ` role="img" aria-label="${esc(label)}"` : ' aria-hidden="true"'}></span>`;

export function personHtml(p: PersonView, o: PersonOpts = {}): string {
  const cls = ['person', o.size && o.size !== 'md' ? `person--${o.size}` : '', o.stack ? 'person--stack' : '', o.className ?? ''].filter(Boolean).join(' ');
  const inner = facePic(p.photo) + `<span class="person__t"><b>${esc(p.name)}</b>${p.line ? `<small>${esc(p.line)}</small>` : ''}${p.note ? `<small class="person__n">${esc(p.note)}</small>` : ''}</span>`;
  const title = o.title ? ` title="${esc(o.title)}"` : '';
  return p.href ? `<a class="${cls}" href="${esc(p.href)}"${title}>${inner}</a>` : `<span class="${cls}"${title}>${inner}</span>`;
}

/** A short overlapping row of faces, for "made with" and "you both know" lines. */
export const facesHtml = (people: { name: string; photo?: string | null }[], max = 3) =>
  `<span class="faces" aria-hidden="true">${people.slice(0, max).map((x) => facePic(x.photo)).join('')}</span>`;
