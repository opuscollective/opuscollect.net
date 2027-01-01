/** Quick Actions as markup, once: the server draws Home and Create with it, and the browser draws Home again after a change. */
import { ACTION, CREATE, actionIcon, linkOf, type ActionKey, type QuickState } from './quick-actions.ts';

const SLIDERS = '<svg class="qa-ic" viewBox="0 0 256 256" aria-hidden="true"><path d="M40 88h64M152 88h64M40 168h104M192 168h24"/><circle cx="128" cy="88" r="24"/><circle cx="168" cy="168" r="24"/></svg>';
type Order = Pick<QuickState, 'pins' | 'rest' | 'remote'>;

/** One action. It is always a real link to where the action lives; the script does it in place where this page can. */
export const actionLink = (key: ActionKey, s: Order, cls: string, attrs = '', line = false) => {
  const a = ACTION[key];
  return '<a class="' + cls + '" href="' + linkOf(key, s) + '" data-qa="' + key + '"' + (line ? '' : ' title="' + a.line + '"') + (attrs ? ' ' + attrs : '') + '><span class="qa-pic">' + actionIcon(key) + '</span><span class="qa-t"><b>' + a.name + '</b>' + (line ? '<small>' + a.line + '</small>' : '') + '</span></a>';
};

/** Home's section, two by two (Bogo 2026-12-25), or nothing when the member has pinned nothing. */
export const homeHtml = (s: Order) => s.pins.length
  ? '<div class="qa-home__h"><h2 id="qa-home-h">Quick actions</h2><button type="button" class="qa-edit" data-qa-edit>Edit</button></div><ul class="qa-home__l" role="list">' + s.pins.map((k) => '<li>' + actionLink(k, s, 'qa-it') + '</li>').join('') + '</ul>'
  : '';

/**
 * The same shortcuts where Home has one column (phones and tablets): one quiet line that swipes, and the way to change it.
 * Nothing pinned: nothing drawn; they come back from Settings.
 */
export const lineHtml = (s: Order) => s.pins.length
  ? '<ul class="qa-line" role="list" aria-label="Quick actions">' + s.pins.map((k) => '<li>' + actionLink(k, s, 'qa-chip') + '</li>').join('')
    + '<li><button type="button" class="qa-chip qa-chip--edit" data-qa-edit aria-label="Customize quick actions">' + SLIDERS + '</button></li></ul>'
  : '';

/** Create's five rows, the same for everyone. In the page from the start, each a link that works by itself. */
export const createHtml = () => CREATE.map((k) => '<a role="menuitem" tabindex="-1" draggable="false" class="mk__row" href="' + linkOf(k, { remote: true }) + '" data-qa="' + k + '">' + actionIcon(k) + '<span>' + ACTION[k].name + '</span></a>').join('');
