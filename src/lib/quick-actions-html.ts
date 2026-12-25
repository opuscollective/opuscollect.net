/** Quick Actions as markup, once: the server draws Home with it, and the browser draws Create, the phone sheet and Home again after a change. */
import { ACTION, actionIcon, linkOf, type ActionKey, type QuickState } from './quick-actions.ts';

type Order = Pick<QuickState, 'pins' | 'rest' | 'remote'>;
/** Home's three layouts: A a two by two grid, B a list of shortcuts, C app icons with a soft colour. */
export type HomeLook = 'a' | 'b' | 'c';
export const isLook = (v: unknown): v is HomeLook => v === 'a' || v === 'b' || v === 'c';

/** One action. It is always a real link to where the action lives; the script does it in place where this page can. */
export const actionLink = (key: ActionKey, s: Order, cls: string, attrs = '', line = false) => {
  const a = ACTION[key];
  return '<a class="' + cls + '" href="' + linkOf(key, s) + '" data-qa="' + key + '"' + (line ? '' : ' title="' + a.line + '"') + (attrs ? ' ' + attrs : '') + '><span class="qa-pic" style="--qa-h:' + a.hue + '">' + actionIcon(key) + '</span><span class="qa-t"><b>' + a.name + '</b>' + (line ? '<small>' + a.line + '</small>' : '') + '</span></a>';
};

/** Home's section, or nothing when the member has pinned nothing. */
export const homeHtml = (s: Order, look: HomeLook) => s.pins.length
  ? '<div class="qa-home__h"><h2 id="qa-home-h">Quick actions</h2><button type="button" class="qa-edit" data-qa-edit>Edit</button></div><ul class="qa-home__l qa-home__l--' + look + '" role="list">' + s.pins.map((k) => '<li>' + actionLink(k, s, 'qa-it') + '</li>').join('') + '</ul>'
  : '';

/** The phone sheet: everything they can start, theirs first, two across. */
export const gridHtml = (s: Order) => '<ul class="qa-grid" role="list">' + [...s.pins, ...s.rest].map((k) => '<li>' + actionLink(k, s, 'qa-tile') + '</li>').join('') + '</ul>';

/** Create's rows, two across like the phone sheet, so all of them are one press away and fit above the button: theirs, the rest, then Customize. */
export const menuHtml = (s: Order) => [...s.pins, ...s.rest].map((k) => '<a role="menuitem" tabindex="-1" class="rcm__row" href="' + linkOf(k, s) + '" data-qa="' + k + '" title="' + ACTION[k].line + '">' + actionIcon(k) + '<span>' + ACTION[k].name + '</span></a>').join('')
  + '<button type="button" role="menuitem" tabindex="-1" class="rcm__row rcm__row--edit" data-qa-edit><svg class="qa-ic" viewBox="0 0 256 256" aria-hidden="true"><path d="M40 88h64M152 88h64M40 168h104M192 168h24"/><circle cx="128" cy="88" r="24"/><circle cx="168" cy="168" r="24"/></svg><span>Customize</span></button>';
/** The next place in that grid for an arrow key: across is the next row's order, down goes through one column, then the other. -1 = not a key for this. */
export const gridStep = (key: string, i: number, n: number): number => {
  if (key === 'Home') return 0;
  if (key === 'End') return n - 1;
  const by = key === 'ArrowRight' || key === 'ArrowDown' ? 1 : key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 0;
  if (!by) return -1;
  const all = Array.from({ length: n }, (_, k) => k), order = key === 'ArrowDown' || key === 'ArrowUp' ? [...all.filter((k) => k % 2 === 0), ...all.filter((k) => k % 2)] : all;
  return order[i < 0 ? (by > 0 ? 0 : n - 1) : (order.indexOf(i) + by + n) % n]!;
};
