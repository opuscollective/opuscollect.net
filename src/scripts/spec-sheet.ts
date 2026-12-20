/**
 * The specialty sheet (src/components/profile/SpecialtySheet.astro): main role, other roles, search, browse, suggestions,
 * and a role of the member's own. It keeps its answer in the form's hidden inputs and tells the page with a
 * `specs:change` event ({ primary, extra, role }) on the form. Runs again on every visit (soft navigation): it finds
 * its elements each time and keeps no module state between pages.
 */
import { DISCIPLINES, SPECIALTY_BY_ID, TAXONOMY, customRole, familyOf, inDiscipline, searchSpecialties, type SpecialtyDef } from '../data/taxonomy';

export interface SpecState { primary: string; extra: string[]; role: string }

const X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** The label a member sees for a role ("Other Creative" reads as their own words when they typed one). */
export const roleLabel = (id: string, role = '') => (id === 'creative' && role ? role : SPECIALTY_BY_ID.get(id)?.label ?? id);

/** "Recording Artist, Producer +3" */
export function summary(s: SpecState): string {
  const all = [s.primary, ...s.extra].filter(Boolean).map((id) => roleLabel(id, s.role));
  if (!all.length) return 'Choose what you do';
  return all.slice(0, 2).join(', ') + (all.length > 2 ? ' +' + (all.length - 2) : '');
}

export function initSpecSheet(form: HTMLFormElement, onChange?: (s: SpecState) => void) {
  const d = document.querySelector<HTMLDialogElement>('[data-spec-sheet]');
  if (!d) return null;
  const max = Number(d.dataset.max || 6);
  const st: SpecState = { primary: d.dataset.primary || '', extra: (() => { try { return JSON.parse(d.dataset.extra || '[]') as string[]; } catch { return []; } })(), role: d.dataset.role || '' };
  st.extra = st.extra.filter((x) => SPECIALTY_BY_ID.has(x) && x !== st.primary).slice(0, max);

  const $ = <T extends HTMLElement>(sel: string) => d.querySelector<T>(sel)!;
  const mine = $('[data-sps-mine]'), hint = $('[data-sps-hint]'), q = $<HTMLInputElement>('[data-sps-q]'), results = $('[data-sps-results]'), browse = $('[data-sps-browse]');
  const tabs = $('[data-sps-tabs]'), list = $('[data-sps-list]'), more = $<HTMLButtonElement>('[data-sps-more]'), sugWrap = $('[data-sps-suggest-wrap]'), sug = $('[data-sps-suggest]');
  const field = (name: string) => {
    let i = form.querySelector<HTMLInputElement>(`input[type=hidden][name="${name}"]`);
    if (!i) { i = document.createElement('input'); i.type = 'hidden'; i.name = name; form.append(i); }
    return i;
  };

  const chosen = () => [st.primary, ...st.extra].filter(Boolean);
  const has = (id: string) => chosen().includes(id);
  const full = () => chosen().length >= max + 1;

  function commit() {
    field('primarySpecialty').value = st.primary;
    field('specialties').value = JSON.stringify(st.extra);
    field('role').value = st.role;
    form.querySelectorAll<HTMLElement>('[data-spec-summary]').forEach((el) => { el.textContent = summary(st); });
    const detail = { primary: st.primary, extra: [...st.extra], role: st.role };
    form.dispatchEvent(new CustomEvent('specs:change', { detail, bubbles: true }));
    onChange?.(detail);
  }

  function add(id: string) {
    if (has(id)) return;
    if (!st.primary) st.primary = id;
    else if (!full()) st.extra.push(id);
    else { window.opusToast?.('Up to ' + (max + 1) + ' roles. Remove one first.', { error: true }); return; }
    paint(); commit();
  }
  function remove(id: string) {
    if (id === st.primary) { st.primary = st.extra.shift() ?? ''; }
    else st.extra = st.extra.filter((x) => x !== id);
    if (id === 'creative') st.role = '';
    paint(); commit();
  }
  function makeMain(id: string) {
    if (!st.primary || id === st.primary) return;
    st.extra = [st.primary, ...st.extra.filter((x) => x !== id)];
    st.primary = id;
    paint(); commit();
  }
  const toggle = (id: string) => (has(id) ? remove(id) : add(id));

  const chip = (s: SpecialtyDef, note = '') => {
    const on = has(s.id);
    return `<button type="button" class="sps__chip" data-id="${s.id}" aria-pressed="${on}"${!on && full() ? ' disabled' : ''}>${esc(s.label)}${note ? ` <small>${esc(note)}</small>` : ''}</button>`;
  };

  let tab: string = DISCIPLINES[0].id, open = false;
  function paintMine() {
    mine.innerHTML = chosen().map((id) => {
      const main = id === st.primary;
      return `<li class="sps__row"><b>${esc(roleLabel(id, st.role))}</b>${main ? '<span class="sps__main">Main</span>' : `<button type="button" class="sps__mk" data-main="${id}">Make main</button>`}<button type="button" class="sps__x" data-rm="${id}" aria-label="Remove ${esc(roleLabel(id, st.role))}">${X}</button></li>`;
    }).join('');
    hint.textContent = !st.primary ? 'Pick your main role first. You can add more after.' : full() ? 'That’s the most you can add.' : st.extra.length ? '' : 'Do more than one thing? Add it too.';
  }
  function paintTabs() {
    tabs.innerHTML = DISCIPLINES.map((x) => `<button type="button" class="tabs__tab" role="tab" aria-selected="${x.id === tab}" data-tab="${x.id}">${esc(x.label)}</button>`).join('');
  }
  function paintList() {
    const all = inDiscipline(tab);
    const core = all.filter((s) => s.core || has(s.id));
    const shown = open || core.length === 0 ? all : core;
    list.innerHTML = shown.map((s) => chip(s)).join('');
    more.hidden = open || shown.length >= all.length;
    more.textContent = 'More in ' + (DISCIPLINES.find((x) => x.id === tab)?.label ?? '');
  }
  function paintSuggest() {
    if (!st.primary) { sugWrap.hidden = true; return; }
    // Roles close to what they already do: the same family first, then the core roles of their main role's discipline.
    const base = SPECIALTY_BY_ID.get(st.primary)!;
    const fams = chosen().map(familyOf);
    const pool = [
      ...fams.flatMap((f) => TAXONOMY.filter((s) => familyOf(s.id) === f)),
      ...TAXONOMY.filter((s) => s.core && s.disciplines.includes(base.disciplines[0]!)),
    ].filter((s) => !has(s.id) && s.id !== 'creative');
    const seen = new Set<string>(); const out = pool.filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true))).slice(0, 6);
    sugWrap.hidden = !out.length;
    sug.innerHTML = out.map((s) => chip(s)).join('');
  }
  function paintResults() {
    const text = q.value.trim();
    results.hidden = !text; browse.hidden = !!text;
    if (!text) return;
    const hits = searchSpecialties(text, 14);
    const own = customRole(text);
    const exact = hits.some((s) => s.label.toLowerCase() === text.toLowerCase());
    const disc = (s: SpecialtyDef) => DISCIPLINES.find((x) => x.id === s.disciplines[0])?.label ?? '';
    let html = hits.length ? `<div class="sps__chips">${hits.map((s) => chip(s, disc(s))).join('')}</div>` : '<p class="sps__none">Nothing listed by that name.</p>';
    if (own && 'label' in own && !exact && !has('creative')) html += `<div class="sps__chips"><button type="button" class="sps__chip" data-own="${esc(own.label)}"${full() ? ' disabled' : ''}>Add “${esc(own.label)}” as your own</button></div>`;
    results.innerHTML = `<div class="sps__res">${html}</div>`;
  }
  function paint() { paintMine(); paintTabs(); paintList(); paintSuggest(); paintResults(); }

  d.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const c = t.closest<HTMLElement>('[data-id]'); if (c) { toggle(c.dataset.id!); return; }
    const rm = t.closest<HTMLElement>('[data-rm]'); if (rm) { remove(rm.dataset.rm!); return; }
    const mk = t.closest<HTMLElement>('[data-main]'); if (mk) { makeMain(mk.dataset.main!); return; }
    const tb = t.closest<HTMLElement>('[data-tab]'); if (tb) { tab = tb.dataset.tab!; open = false; paintTabs(); paintList(); return; }
    if (t.closest('[data-sps-more]')) { open = true; paintList(); return; }
    const own = t.closest<HTMLElement>('[data-own]');
    if (own) { st.role = own.dataset.own!; q.value = ''; add('creative'); paint(); commit(); }
  });
  q.addEventListener('input', paintResults);
  q.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const first = results.querySelector<HTMLButtonElement>('.sps__chip:not([disabled])');
    if (first && first.getAttribute('aria-pressed') !== 'true') { first.click(); q.value = ''; paintResults(); }
  });
  d.addEventListener('close', () => { q.value = ''; paintResults(); });
  // Start on the main role's discipline.
  if (st.primary) tab = SPECIALTY_BY_ID.get(st.primary)?.disciplines[0] ?? tab;
  paint();
  // Fill the hidden inputs without announcing a change (the page has not been edited yet).
  field('primarySpecialty').value = st.primary; field('specialties').value = JSON.stringify(st.extra); field('role').value = st.role;
  form.querySelectorAll<HTMLElement>('[data-spec-summary]').forEach((el) => { el.textContent = summary(st); });
  return { state: () => ({ ...st, extra: [...st.extra] }) };
}

declare global { interface Window { opusToast?: (t: string, o?: { error?: boolean }) => void } }
