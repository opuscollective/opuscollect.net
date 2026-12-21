/**
 * The grouped specialty picker (Bogo 2026-12-19: Opus is for every creative). One group shows at a time behind a
 * row of tabs (Music first), and the search field finds a role across every group ("gfx", "makeup", "producer").
 * Markup is drawn by the page (the inputs or buttons stay the page's own, so its save code is unchanged):
 *   [data-spec-picker] > input[data-spec-q], [data-spec-tabs] > button[data-spec-tab=<group>],
 *   [data-spec-group=<group>] holding items with [data-spec=<key>] and [data-words="label and other words"].
 * Safe to call more than once on a page (soft navigation runs page scripts again).
 */
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

export function initSpecPickers(root: ParentNode = document) {
  root.querySelectorAll<HTMLElement>('[data-spec-picker]').forEach((box) => {
    if (box.dataset.specReady) return;
    box.dataset.specReady = '1';
    const q = box.querySelector<HTMLInputElement>('[data-spec-q]');
    const tabs = [...box.querySelectorAll<HTMLButtonElement>('[data-spec-tab]')];
    const groups = [...box.querySelectorAll<HTMLElement>('[data-spec-group]')];
    const items = [...box.querySelectorAll<HTMLElement>('[data-spec]')];
    const none = box.querySelector<HTMLElement>('[data-spec-none]');
    const isOn = (el: HTMLElement) => !!el.querySelector<HTMLInputElement>('input:checked') || el.getAttribute('aria-checked') === 'true' || (el as HTMLInputElement).checked;
    const start = groups.find((g) => [...g.querySelectorAll<HTMLElement>('[data-spec]')].some(isOn)) ?? groups[0];
    let current = start?.dataset.specGroup ?? '';

    const show = () => {
      const term = norm(q?.value ?? '');
      if (!term) {
        items.forEach((it) => { it.hidden = false; });
        groups.forEach((g) => { g.hidden = g.dataset.specGroup !== current; g.classList.remove('is-search'); });
        tabs.forEach((t) => { t.setAttribute('aria-selected', String(t.dataset.specTab === current)); t.tabIndex = t.dataset.specTab === current ? 0 : -1; });
        box.classList.remove('is-searching');
        if (none) none.hidden = true;
        return;
      }
      let found = 0;
      items.forEach((it) => { const m = norm(it.dataset.words ?? '').split(/\s*\|\s*|\s+/).some((w) => w.startsWith(term)) || norm(it.dataset.words ?? '').includes(term); it.hidden = !m; if (m) found++; });
      groups.forEach((g) => { g.hidden = ![...g.querySelectorAll<HTMLElement>('[data-spec]')].some((it) => !it.hidden); g.classList.add('is-search'); });
      box.classList.add('is-searching');
      if (none) none.hidden = found > 0;
    };

    tabs.forEach((t, i) => {
      t.addEventListener('click', () => { current = t.dataset.specTab ?? ''; if (q) q.value = ''; show(); });
      t.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]!;
        n.focus(); n.click();
      });
    });
    q?.addEventListener('input', show);
    // Enter in the search field picks the only match instead of submitting the form.
    q?.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const vis = items.filter((it) => !it.hidden);
      if (vis.length === 1) { const t = vis[0]!.querySelector<HTMLElement>('input') ?? vis[0]!; t.click(); }
    });
    // Picking from the search results makes that group the open tab once the search is cleared.
    box.addEventListener('change', (e) => { const g = (e.target as HTMLElement).closest<HTMLElement>('[data-spec-group]'); if (g) current = g.dataset.specGroup ?? current; });
    box.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('button[data-spec]'); const g = b?.closest<HTMLElement>('[data-spec-group]'); if (g) current = g.dataset.specGroup ?? current; });
    show();
  });
}
