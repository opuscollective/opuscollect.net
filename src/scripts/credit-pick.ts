/**
 * The one way a credit is said: who (when that is asked), what they did, and where. Several roles and several songs go in one
 * step. The release page uses it for "I worked on this", the owner's credits page for everything else.
 */
import { CREDIT_ROLE_KEYS, MUSIC_ROLE_KEYS, roleIsWhole, roleLabel } from '@/data/music';
import { facePic } from '@/lib/person';
import { esc } from '@/lib/html';

export interface PickSong { id: string; n: number; title: string }
export interface Who { name: string; handle?: string; photo?: string | null; self?: boolean; /** One of their credits on this work: how the server knows them. */ credit?: string }
export interface Picked { roles: string[]; whole: boolean; add: string[]; remove: string[]; detail: string; note: string; who: Who | null }
export interface PickOpts {
  title: string; songs: PickSong[]; yes: string; note?: string;
  /** Roles offered first (a work's own); the rest wait behind "More roles". False = this step is only about songs. */
  first?: string[] | false; without?: string[];
  /** Ask who: people already on this work are offered before a search. */
  who?: { known: Who[] } | Who;
  /** What is already true, when an existing credit is being changed. */
  roles?: string[]; on?: string[]; whole?: boolean; detail?: string;
  drop?: { label: string; run: () => Promise<void> };
  save: (v: Picked) => Promise<void>;
}

const X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const TICK = '<span class="ck__tick" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 12.5l4 4 8-9"/></svg></span>';
const chip = (label: string, on: boolean, attr: string) => `<button type="button" class="ck__chip" aria-pressed="${on}" ${attr}>${esc(label)}</button>`;

export function sheet(title: string, body: string, foot: string): HTMLDialogElement {
  const d = document.createElement('dialog');
  d.className = 'sheet sheet--wide'; d.setAttribute('aria-label', title);
  d.innerHTML = `<div class="sheet__head"><h2>${esc(title)}</h2><button type="button" class="icon-btn" data-sheet-close aria-label="Close">${X}</button></div><div class="sheet__body">${body}</div><div class="sheet__foot">${foot}</div>`;
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  return d;
}

/** A field that finds a member, and takes a plain name when they aren't on Opus. Somebody is only ever a member because they were chosen. */
export function whoField(host: HTMLElement, o: { known?: Who[]; nameToo: boolean; pick: (w: Who) => void }) {
  host.innerHTML = `<label class="field"><span class="sr-only">Name</span><input class="input" type="search" autocomplete="off" maxlength="80" placeholder="${o.nameToo ? 'Search Opus, or type a name' : 'Search Opus'}" /></label><div class="ck__found" data-found></div>`;
  const input = host.querySelector('input')!, out = host.querySelector<HTMLElement>('[data-found]')!;
  let shown: Who[] = [], timer = 0, turn = 0;
  const draw = (list: Who[]) => {
    shown = list;
    out.innerHTML = list.map((w, i) => `<button type="button" data-i="${i}">${facePic(w.photo)}<span class="person__t"><b>${esc(w.name)}${w.self ? ' (you)' : ''}</b><small>${w.handle ? '@' + esc(w.handle) : 'Not on Opus'}</small></span></button>`).join('');
  };
  const known = () => draw((o.known ?? []).slice(0, 5));
  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim().replace(/\s+/g, ' '), me = ++turn;
    if (q.length < 2) { known(); return; }
    timer = window.setTimeout(async () => {
      const r = await fetch('/api/people?q=' + encodeURIComponent(q), { credentials: 'same-origin' }).catch(() => null);
      const d = ((await r?.json().catch(() => ({}))) ?? {}) as { people?: Who[] };
      if (me !== turn) return;
      const people = (d.people ?? []).map((p) => ({ name: p.name, handle: p.handle, photo: p.photo, self: p.self }));
      draw([...people, ...(o.nameToo ? [{ name: q }] : [])]);
      if (!people.length && !o.nameToo) out.textContent = r?.ok ? 'Nobody on Opus by that name.' : 'Search didn’t answer. Try again.';
    }, 220);
  });
  // Enter takes the only thing it can safely mean: the name as typed, never a member who happens to match.
  input.addEventListener('keydown', (e) => { if (e.key !== 'Enter') return; e.preventDefault(); const q = input.value.trim(); if (o.nameToo && q.length > 1) o.pick({ name: q }); });
  out.addEventListener('click', (e) => { const b = (e.target as Element).closest<HTMLElement>('[data-i]'); if (b) o.pick(shown[Number(b.dataset.i)]!); });
  known();
  return input;
}

export function pickSheet(o: PickOpts): void {
  const without = new Set(o.without ?? []), asksWhat = o.first !== false, asksWho = !!o.who && 'known' in o.who;
  let who: Who | null = o.who && !('known' in o.who) ? o.who : null, touched = !!('on' in o && o.on?.length);
  const roles = new Set(o.roles ?? []), on = new Set(o.on ?? []), many = o.songs.length > (o.first === false ? 0 : 1);
  let whole = !many || (o.whole ?? !(o.on?.length));
  const lead = (o.first && o.first.length ? o.first : MUSIC_ROLE_KEYS as string[]).filter((k) => !without.has(k));
  const rest = CREDIT_ROLE_KEYS.filter((k) => !lead.includes(k) && !without.has(k));

  const d = sheet(o.title, `<div class="ck">
      ${asksWho ? '<section><h3>Who</h3><div data-who></div></section>' : ''}
      ${asksWhat ? `<section><h3>${asksWho || (who && !who.self) ? 'What they did' : 'What you did'}</h3><div class="ck__chips" role="group" aria-label="Roles" data-roles></div>
        <label class="field" data-inst hidden style="margin-top:14px"><span>Which instrument?</span><input class="input" maxlength="80" placeholder="Guitar" value="${esc(o.detail ?? '')}" /></label></section>` : ''}
      ${many ? `<section><div class="ck__where">${asksWhat ? `<div class="ck__chips" role="group" aria-label="Where">${chip('Entire release', whole, 'data-where="whole"')}${chip('Choose songs', !whole, 'data-where="songs"')}</div>` : '<h3 style="margin:0">Songs</h3>'}<button type="button" class="ck__quick" data-all></button></div>
        <ul class="ck__songs" role="list" data-songs>${o.songs.map((s, i) => `<li><button type="button" class="ck__song" role="checkbox" data-i="${i}"><span>${s.n}</span><span>${esc(s.title)}</span>${TICK}</button></li>`).join('')}</ul></section>` : ''}
      <label class="field" data-msg hidden><span>Message <span class="dim">(optional)</span></span><input class="input" maxlength="400" /></label>
      <p class="ck__say" role="status" data-say>${esc(o.note ?? '')}</p>
    </div>`,
    `${o.drop ? `<button type="button" class="btn-app btn-app--quiet" data-drop>${esc(o.drop.label)}</button>` : ''}<button type="button" class="btn-app" data-yes>${esc(o.yes)}</button>`);
  const q = <T extends HTMLElement>(s: string) => d.querySelector<T>(s), say = q('[data-say]')!;
  const tell = (t: string) => { say.textContent = t; say.classList.toggle('is-bad', !!t); if (t) say.scrollIntoView({ block: 'nearest' }); };

  // ---- What
  let open = [...roles].some((r) => rest.includes(r as never));
  const drawRoles = () => {
    const host = q('[data-roles]'); if (!host) return;
    host.innerHTML = [...lead, ...(open ? rest : [])].map((k) => chip(roleLabel(k), roles.has(k), `data-role="${k}"`)).join('') + (open ? '' : '<button type="button" class="ck__chip" data-more>More roles</button>');
    q('[data-inst]')!.hidden = !roles.has('instrumentalist');
  };
  q('[data-roles]')?.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('button'); if (!b) return;
    if ('more' in b.dataset) { open = true; drawRoles(); q<HTMLElement>(`[data-role="${rest[0]}"]`)?.focus(); return; }
    const k = b.dataset.role!, now = !roles.has(k);
    if (now) roles.add(k); else roles.delete(k);
    b.setAttribute('aria-pressed', String(now)); q('[data-inst]')!.hidden = !roles.has('instrumentalist'); tell('');
    // A mix is on a song, artwork is on the project: the usual answer, until the person gives their own.
    if (!touched && !o.roles && many) { whole = [...roles].every((r) => roleIsWhole(r)); drawWhere(); }
  });

  // ---- Where
  const songs = [...d.querySelectorAll<HTMLButtonElement>('[data-songs] [data-i]')], all = q('[data-all]');
  const drawWhere = () => {
    if (!many) return;
    d.querySelectorAll<HTMLElement>('[data-where]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.where === 'whole') === whole)));
    const hide = asksWhat && whole;
    q('[data-songs]')!.hidden = hide; all!.hidden = hide; all!.textContent = on.size === o.songs.length ? 'Clear all' : 'Select all';
    songs.forEach((b, i) => b.setAttribute('aria-checked', String(on.has(o.songs[i]!.id))));
  };
  if (!asksWhat) whole = false;
  d.querySelectorAll<HTMLElement>('[data-where]').forEach((b) => b.addEventListener('click', () => { touched = true; whole = b.dataset.where === 'whole'; tell(''); drawWhere(); }));
  all?.addEventListener('click', () => { touched = true; const full = on.size === o.songs.length; o.songs.forEach((s) => (full ? on.delete(s.id) : on.add(s.id))); drawWhere(); });
  let last = -1;
  q('[data-songs]')?.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-i]'); if (!b) return;
    const i = Number(b.dataset.i), now = !on.has(o.songs[i]!.id), from = (e as MouseEvent).shiftKey && last >= 0 ? last : i;
    for (let k = Math.min(i, from); k <= Math.max(i, from); k++) if (now) on.add(o.songs[k]!.id); else on.delete(o.songs[k]!.id);
    last = i; touched = true; tell(''); drawWhere();
  });

  // ---- Who
  const drawWho = () => {
    const host = q('[data-who]'); if (!host) return;
    const msg = q('[data-msg]')!; msg.hidden = !who?.handle || !!who.self;
    if (!who) { const i = whoField(host, { known: (o.who as { known: Who[] }).known, nameToo: true, pick: (w) => { who = w; tell(''); drawWho(); q<HTMLElement>('[data-role]')?.focus(); } }); if (matchMedia('(hover: hover)').matches) i.focus(); return; }
    host.innerHTML = `<div class="ck__who"><span class="person">${facePic(who.photo)}<span class="person__t"><b>${esc(who.name)}</b><small>${who.self ? 'You' : who.handle ? '@' + esc(who.handle) + ' · they’ll be asked to confirm' : 'Not on Opus. The name is kept as written.'}</small></span></span><button type="button" class="btn-app btn-app--quiet btn-app--sm" data-again>Change</button></div>`;
    host.querySelector('[data-again]')!.addEventListener('click', () => { who = null; drawWho(); });
  };

  const run = async (b: HTMLButtonElement, job: () => Promise<void>) => {
    if (b.dataset.busy !== undefined) return;
    b.dataset.busy = ''; tell('');
    try { await job(); d.close(); } catch (e) { tell((e as Error).message); } finally { delete b.dataset.busy; }
  };
  q('[data-yes]')!.addEventListener('click', (e) => {
    const was = new Set(o.on ?? []), remove = [...was].filter((x) => !on.has(x));
    if (asksWho && !who) return tell('Choose who.');
    if (asksWhat && !roles.size) return tell('Choose what they did.');
    if (!whole && !on.size && !remove.length) return tell(asksWhat ? 'Choose the songs, or the entire release.' : 'Choose at least one song.');
    void run(e.currentTarget as HTMLButtonElement, () => o.save({ roles: [...roles], whole, add: whole ? [] : [...on], remove: whole ? [] : remove, who,
      detail: roles.has('instrumentalist') ? q<HTMLInputElement>('[data-inst] input')?.value.trim() ?? '' : '', note: q('[data-msg]')!.hidden ? '' : q<HTMLInputElement>('[data-msg] input')!.value.trim() }));
  });
  q('[data-drop]')?.addEventListener('click', (e) => void run(e.currentTarget as HTMLButtonElement, o.drop!.run));
  drawRoles(); drawWhere(); drawWho();
  d.showModal();
}

/** Choose a member, and only a member. */
export function memberSheet(title: string, text: string, save: (w: Who) => Promise<void>): void {
  const d = sheet(title, `<div class="ck"><p class="dim" style="margin:0">${esc(text)}</p><div data-who></div><p class="ck__say" role="status" data-say></p></div>`, ''), say = d.querySelector<HTMLElement>('[data-say]')!;
  d.querySelector('.sheet__foot')!.remove();
  let busy = false;
  const i = whoField(d.querySelector<HTMLElement>('[data-who]')!, { nameToo: false, pick: async (w) => {
    if (busy) return; busy = true; say.textContent = '';
    try { await save(w); d.close(); } catch (e) { say.textContent = (e as Error).message; say.classList.add('is-bad'); }
    busy = false;
  } });
  d.showModal(); i.focus();
}
