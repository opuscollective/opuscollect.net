/**
 * Opus Insights: the few pieces drawn both on the server (first paint) and in the browser (after a switch of range
 * or metric), so both are one source. Strings in, strings out; every value passes through `esc`.
 */
import { fmt, pctText, signed, type Delta } from './insights-core.ts';

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** "▲ +12 · +8.3%": the change, with the percentage only when there is one. `flip` marks a metric where down is good. */
export function deltaHtml(d: Delta | null | undefined, small = false): string {
  if (!d) return '';
  if (d.dir === 'flat') return '<span class="ins-d ins-d--flat' + (small ? ' ins-d--sm' : '') + '">No change</span>';
  const arrow = d.dir === 'up' ? '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M5 1.5 9 8H1z"/></svg>' : '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M5 8.5 1 2h8z"/></svg>';
  return '<span class="ins-d ins-d--' + d.dir + (small ? ' ins-d--sm' : '') + '">' + arrow + '<span>' + esc(signed(d.abs)) + (d.pct !== null ? ' <i>' + esc(pctText(d.pct)) + '</i>' : '') + '</span><span class="sr-only"> ' + (d.dir === 'up' ? 'up' : 'down') + '</span></span>';
}

export interface HeadLike { key: string; label: string; value: number | null; delta: Delta | null; sub: string; metric?: string; why?: string }
export function headHtml(h: HeadLike, on: boolean): string {
  const tag = h.metric ? 'button type="button" data-metric="' + esc(h.metric) + '" aria-pressed="' + (on ? 'true' : 'false') + '"' : 'div';
  return '<' + tag + ' class="ins-head" data-head="' + esc(h.key) + '">'
    + '<span class="ins-head__l">' + esc(h.label) + '</span>'
    + '<span class="ins-head__n" data-n="' + (h.value ?? '') + '"' + (h.value !== null && fmt(h.value).length >= 9 ? ' data-long="2"' : h.value !== null && fmt(h.value).length >= 7 ? ' data-long="1"' : '') + '>' + (h.value === null ? '<span class="ins-na">Not measured</span>' : esc(fmt(h.value))) + '</span>'
    + '<span class="ins-head__d">' + deltaHtml(h.delta) + '</span>'
    + '<span class="ins-head__s">' + esc(h.value === null && h.why ? h.why : h.sub) + '</span>'
    + '</' + (h.metric ? 'button' : 'div') + '>';
}
export function moreHtml(h: HeadLike): string {
  const tag = h.metric ? 'button type="button" data-metric="' + esc(h.metric) + '"' : 'div';
  return '<' + tag + ' class="ins-more" data-head="' + esc(h.key) + '">'
    + '<span class="ins-more__l">' + esc(h.label) + '</span>'
    + '<span class="ins-more__n" data-n="' + (h.value ?? '') + '">' + (h.value === null ? '<span class="ins-na">–</span>' : esc(fmt(h.value))) + '</span>'
    + '<span class="ins-more__s">' + esc(h.value === null ? h.why ?? '' : h.sub) + '</span>'
    + '</' + (h.metric ? 'button' : 'div') + '>';
}
