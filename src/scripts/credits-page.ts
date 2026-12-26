/** The owner's credits page. Everything on screen is drawn from the desk the server sent; every change sends one request and draws the answer. */
import type { Desk } from '@/server/credits';
import { SOURCE_NAME } from '@/lib/credit-import';
import { askText, byPerson, roleSentence, scopeText, type CreditRow, type PersonCredits } from '@/lib/credit-lines';
import { TRUST_LABEL } from '@/lib/credits';
import { esc } from '@/lib/html';
import { personHtml } from '@/lib/person';
import { CREDIT_ROLE_KEYS, roleBy } from '@/data/music';
import { confirmSheet } from './confirm-sheet';
import { memberSheet, pickSheet, type Who } from './credit-pick';

type Credit = Desk['credits'][number];
const toast = (t: string, error = false) => (window as unknown as { opusToast?: (t: string, o?: { error?: boolean }) => void }).opusToast?.(t, { error });
const X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
const small = (label: string, attr: string, kind = 'quiet') => `<button type="button" class="btn-app btn-app--${kind} btn-app--sm" ${attr}>${esc(label)}</button>`;

export function creditsPage(): void {
  const root = document.querySelector<HTMLElement>('[data-cd]'), src = document.getElementById('cd-data');
  if (!root || !src) return;
  const init = JSON.parse(src.textContent!) as { id: string; desk: Desk; first: string[]; song: number }, host = root.querySelector<HTMLElement>('[data-desk]')!;
  let desk = init.desk, view: 'people' | 'songs' = init.song ? 'songs' : 'people';
  const open = new Set<number>(init.song ? [init.song] : []);

  const send = async (body: Record<string, unknown>) => {
    const r = await fetch(`/api/releases/${init.id}/credits`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    const d = ((await r?.json().catch(() => ({}))) ?? {}) as { error?: string; desk?: Desk; asked?: boolean; added?: number; name?: string };
    if (!r?.ok) throw new Error(d.error ?? 'That didn’t save. Try again.');
    if (d.desk) { desk = d.desk; draw(); }
    return d;
  };

  // ---- reading the desk
  const row = (c: Credit): CreditRow => {
    const member = c.self ? 'me' : c.status === 'unlinked' ? null : '@' + (c.handle ?? c.name);
    return { id: c.id, trackId: c.song, role: c.role, name: c.name, status: c.status, userId: member, createdBy: c.self ? 'me' : 'owner', handle: c.handle, photoKey: c.photo, source: c.source || null, detail: c.detail };
  };
  const songRows = () => desk.songs.map((s) => ({ id: s.id, position: s.n, title: s.title }));
  const mine = () => desk.credits.filter((c) => !c.ask);
  const people = (list: Credit[]) => byPerson(list.map(row), songRows());
  const byId = (id: string) => desk.credits.find((c) => c.id === id);
  const whoOf = (p: PersonCredits): Who => { const c = byId(p.roles[0]!.ids[0]!)!; return { name: c.name, ...(c.self ? { handle: desk.me.handle } : c.status !== 'unlinked' && c.handle ? { handle: c.handle } : {}), credit: c.id, photo: c.photo, self: c.self }; };
  /** Roles of one person that stand on exactly the same songs: read, and changed, as one line. */
  const groups = (p: PersonCredits) => {
    const m = new Map<string, PersonCredits['roles']>();
    for (const r of p.roles) { const k = r.whole ? 'whole' : r.songs.map((s) => s.id).join(); m.set(k, [...(m.get(k) ?? []), r]); }
    return [...m.values()];
  };
  const known = (): Who[] => { const list = people(mine()).map(whoOf); return list.some((w) => w.self) || !desk.me.handle ? list : [{ name: desk.me.name, handle: desk.me.handle, self: true }, ...list]; };
  const named = (w: Who) => (w.credit ? { credit: w.credit } : w.handle ? { handle: w.handle } : { name: w.name });
  const said = (d: { asked?: boolean; name?: string }, t = 'Saved') => toast(d.asked ? `${d.name ?? 'They'} will be asked to confirm` : t);

  // ---- drawing
  const person = (p: PersonCredits) => { const w = whoOf(p); return personHtml({ name: w.name, photo: w.photo, href: p.handle ? '/' + p.handle : null, line: w.self ? 'You' : TRUST_LABEL[p.trust] }); };
  const section = (title: string, body: string, extra = '') => `<section class="cd-sec"><div class="sec-head"><h2>${title}</h2>${extra}</div>${body}</section>`;
  const waits = () => {
    const asks = people(desk.credits.filter((c) => c.ask)), fixes = desk.corrections;
    if (!asks.length && !fixes.length) return '';
    return section('Waiting for you', `<ul class="cd-list" role="list">${asks.map((p) => { const w = whoOf(p), ids = esc(p.roles.flatMap((r) => r.ids).join()); return `<li>${personHtml({ name: w.name, photo: w.photo, href: w.handle ? '/' + w.handle : null, line: 'Says they worked on it' })}<div class="cd-what"><span>${esc(askText(p, desk.songs.length))}</span></div><div class="cd-acts">${small('Yes, credit them', `data-ask="1" data-ids="${ids}"`, 'soft')}${small('Decline', `data-ask="0" data-ids="${ids}"`)}</div></li>`; }).join('')}
      ${fixes.map((c) => `<li>${personHtml({ name: c.name, href: c.handle ? '/' + c.handle : null, line: 'Suggests a correction' })}<div class="cd-what"><span>${esc(c.body)}</span></div><div class="cd-acts">${small('It’s fixed', `data-fix="1" data-id="${esc(c.id)}"`, 'soft')}${small('Dismiss', `data-fix="0" data-id="${esc(c.id)}"`)}</div></li>`).join('')}</ul>`);
  };
  const found = () => {
    if (!desk.canFind && !desk.found?.people.length) return '';
    const f = desk.found, list = f?.people ?? [], title = new Map(desk.songs.map((s) => [s.n, s.title]));
    const what = (p: NonNullable<Desk['found']>['people'][number]) => {
      const by = new Map<string, string[]>();
      for (const i of p.items) { const k = scopeText({ whole: !i.n, songs: p.items.filter((x) => x.role === i.role && x.n).map((x) => ({ id: String(x.n), position: x.n!, title: title.get(x.n!) ?? 'Song ' + x.n })) }, desk.songs.length); by.set(k, [...new Set([...(by.get(k) ?? []), i.role])]); }
      return [...by].map(([k, roles]) => `<span>${esc(roleSentence(roles))}${k ? ` <small>${esc(k)}</small>` : ''}</span>`).join('');
    };
    return section('Found in public sources', (list.length ? `<ul class="cd-list" role="list">${list.map((p) => `<li>${personHtml({ name: p.name, line: 'From ' + SOURCE_NAME[p.source] })}<div class="cd-what">${what(p)}</div><div class="cd-acts" data-key="${esc(p.key)}">${small('This is me', 'data-take="me"', 'soft')}${small('Find on Opus', 'data-take="find"')}${small('Keep the name', 'data-take="name"')}${small('Skip', 'data-take="skip"')}</div></li>`).join('')}</ul>` : '')
      + `<p class="cd-notes">${esc(f ? [...(list.length ? [] : ['Nothing new to add.']), ...f.notes].join(' ') : 'Opus can ask streaming services and MusicBrainz who is credited. Nothing is added until you say so.')}</p>`,
      `<span class="cd-acts">${list.length > 1 ? small('Keep all names', 'data-take-all') : ''}${desk.canFind ? small(f ? 'Look again' : 'Find credits', 'data-find', 'soft') : ''}</span>`);
  };
  const byPeople = () => `<ul class="cd-list" role="list">${people(mine()).map((p, i) => `<li>${person(p)}<div class="cd-what">${groups(p).map((g, k) => `<button type="button" class="cd-g" data-edit="${i}:${k}"><span>${esc(roleSentence(g.map((r) => r.role)))}</span><small>${esc(scopeText(g[0]!, desk.songs.length))}</small></button>`).join('')}</div>
      <div class="cd-acts">${p.userId ? '' : small('Find on Opus', `data-link="${i}"`)}<button type="button" class="icon-btn" data-more-for="${i}" aria-label="Add another role for ${esc(p.name)}">${PLUS}</button></div></li>`).join('')}</ul>`;
  const bySong = () => {
    const at = (c: Credit) => CREDIT_ROLE_KEYS.indexOf(c.role as never);
    return `<ol class="tk" role="list">${desk.songs.map((s) => {
      const list = mine().filter((c) => c.song === s.id).sort((a, b) => at(a) - at(b)), on = open.has(s.n);
      return `<li id="song-${s.n}"><button type="button" class="tk__row" aria-expanded="${on}" aria-controls="cs-${s.n}" data-song="${s.n}"><span class="tk__n">${s.n}</span><span class="tk__t">${esc(s.title)}</span><span class="tk__len">${list.length || ''}</span><svg class="tk__go" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5"/></svg></button>
        <div class="tk__more" id="cs-${s.n}"${on ? '' : ' inert'}><div><div class="tk__in"><ul class="cd-lines" role="list">${list.map((c) => `<li><span><small>${esc(c.role === 'instrumentalist' && c.detail ? c.detail + ' by' : roleBy(c.role))}</small> ${esc(c.name)}${c.status === 'pending' ? ' <small>· asked</small>' : ''}</span><button type="button" class="icon-btn" data-off="${esc(c.id)}" aria-label="Remove ${esc(c.name)}">${X}</button></li>`).join('')}</ul>
        <div class="cd-acts cd-acts--song">${small('Add credit', `data-add-song="${esc(s.id)}"`, 'soft')}${list.length && desk.songs.length > 1 ? small('Copy to other songs', `data-copy="${esc(s.id)}"`) : ''}</div></div></div></div></li>`;
    }).join('')}</ol>`;
  };
  const draw = () => {
    const songs = desk.songs.length > 1;
    if (!songs) view = 'people';
    host.innerHTML = waits() + section('On this work', view === 'people' ? byPeople() : bySong(), songs ? `<div class="ck__chips" role="group" aria-label="Show">${(['people', 'songs'] as const).map((v) => `<button type="button" class="ck__chip" data-view="${v}" aria-pressed="${view === v}">${v === 'people' ? 'By person' : 'By song'}</button>`).join('')}</div>` : '') + found();
  };

  // ---- changing it
  const add = (who?: Who, songs: string[] = []) => pickSheet({
    title: who ? `Another role for ${who.self ? 'you' : who.name}` : 'Add credit', songs: desk.songs, first: init.first, yes: 'Save', who: who ?? { known: known() }, ...(songs.length ? { on: songs, whole: false } : {}),
    save: async (v) => said(await send({ do: 'place', ...named(v.who!), roles: v.roles, whole: v.whole, add: v.add, detail: v.detail, note: v.note })),
  });
  const edit = (p: PersonCredits, g: PersonCredits['roles']) => {
    const who = whoOf(p), was = g.map((r) => r.role), ids = g.flatMap((r) => r.ids), on = g[0]!.whole ? [] : g[0]!.songs.map((s) => s.id);
    pickSheet({
      title: who.self ? 'Your credits' : who.name, songs: desk.songs, first: init.first, yes: 'Save', who, roles: was, on, whole: g[0]!.whole, detail: byId(g.find((r) => r.role === 'instrumentalist')?.ids[0] ?? '')?.detail,
      drop: { label: 'Remove', run: async () => { await send({ do: 'remove', ids }); toast('Removed'); } },
      save: async (v) => {
        const d = await send({ do: 'place', ...named(who), roles: v.roles, whole: v.whole, add: v.add, remove: v.remove, detail: v.detail });
        // A role switched off here comes off exactly where this line had it; the same role on other songs is another line.
        const gone = g.filter((r) => !v.roles.includes(r.role)).flatMap((r) => r.ids).filter((x) => byId(x));
        if (gone.length) await send({ do: 'remove', ids: gone });
        said(d);
      },
    });
  };
  root.querySelector('[data-add]')!.addEventListener('click', () => add());
  host.addEventListener('click', async (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button'); if (!b || b.dataset.busy !== undefined) return;
    const d = b.dataset, list = () => people(mine());
    if (d.view) { view = d.view as typeof view; draw(); host.querySelector<HTMLElement>(`[data-view="${view}"]`)?.focus(); return; }
    if (d.song) { const n = Number(d.song), on = !open.has(n); if (on) open.add(n); else open.delete(n); b.setAttribute('aria-expanded', String(on)); document.getElementById('cs-' + n)!.inert = !on; return; }
    if (d.edit) { const [i, k] = d.edit.split(':').map(Number), p = list()[i!]!; edit(p, groups(p)[k!]!); return; }
    if (d.moreFor) { add(whoOf(list()[Number(d.moreFor)]!)); return; }
    if (d.addSong) { add(undefined, [d.addSong]); return; }
    if (d.link) { const w = whoOf(list()[Number(d.link)]!); memberSheet(`Who is ${w.name}?`, 'Choose them only if you’re sure. They’re asked to confirm.', async (m) => said(await send({ do: 'link', name: w.name, handle: m.handle }))); return; }
    if (d.copy) { const from = d.copy; pickSheet({ title: 'Copy these credits to', songs: desk.songs.filter((s) => s.id !== from), first: false, yes: 'Copy', save: async (v) => { const x = await send({ do: 'copy', from, to: v.add }); toast(x.added ? 'Copied' : 'Those songs already have them'); } }); return; }
    const key = b.closest<HTMLElement>('[data-key]')?.dataset.key;
    if (d.take === 'find') { memberSheet('Find them on Opus', 'Choose them only if you’re sure. They’re asked to confirm.', async (m) => said(await send({ do: 'take', key, handle: m.handle }))); return; }
    const job = d.off ? { do: 'remove', ids: [d.off] } : d.take ? { do: 'take', key, as: d.take } : 'takeAll' in d ? { do: 'take', all: true } : 'find' in d ? { do: 'find' } : d.ask ? { do: 'ask', ids: d.ids!.split(','), yes: d.ask === '1' } : d.fix ? { do: 'fixed', id: d.id, done: d.fix === '1' } : null;
    if (!job) return;
    if ('takeAll' in d && !(await confirmSheet({ title: 'Keep every name found?', text: 'They’re added as written. Nobody is linked to a profile.', yes: 'Keep all' }))) return;
    b.dataset.busy = '';
    try { await send(job); if (job.do !== 'find') toast(d.off || d.take === 'skip' ? 'Removed' : 'Saved'); } catch (x) { toast((x as Error).message, true); }
    delete b.dataset.busy;
  });
  draw();
  if (init.song) {
    const s = desk.songs.find((x) => x.n === init.song);
    document.getElementById('song-' + init.song)?.scrollIntoView({ block: 'center' });
    if (s && !mine().some((c) => c.song === s.id)) add(undefined, [s.id]);
  }
}
