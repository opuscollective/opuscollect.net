/**
 * Clocks on a page. An element with `data-clock` says a place's local time and keeps saying it: the place is a zone
 * (`data-tz`) or a public point (`data-at="lat,lng"`), and `data-clock` says how much to tell:
 *   time   "7:36 AM"
 *   full   "7:36 AM · 6 hours ahead · Morning", with the sky's icon
 *   apart  "6 hours ahead", and nothing at all when it is the same time as here
 *   away   " · 7:36 AM", and nothing at all when it is the same time as here (on cards, where it would only be noise)
 *   there  the same with the difference in words: " · 7:36 AM, 8 hours ahead"
 * One timer for the whole page, on the minute. The zone lookup is only loaded when something asks for it.
 */
import { clockFor } from '@/lib/clock';
import { esc } from '@/lib/html';
import { roomIcon } from '@/lib/room-icons';

const here = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const lib = () => import('@/lib/tz-any');
/** The zone of a point. Null when it can't be known, and then nothing is claimed. */
export const zoneOfPoint = async (p: { lat: number; lng: number; country?: string; region?: string | null }): Promise<string | null> => (await lib()).zoneAt(p);
export async function zoneOfPlace(id: string): Promise<{ tz: string; place: string } | null> {
  if (!id) return null;
  const { PLACE_BY_ID } = await import('@/data/places'), p = PLACE_BY_ID.get(id), m = p && (PLACE_BY_ID.get(p.metroId) ?? p), tz = m ? await zoneOfPoint(m) : null;
  return m && tz ? { tz, place: m.name } : null;
}
const point = (e: HTMLElement) => { const [lat, lng] = (e.dataset.at ?? '').split(',').map(Number); return e.dataset.at && Number.isFinite(lat) && Number.isFinite(lng) ? { lat: lat!, lng: lng! } : null; };

function write(e: HTMLElement, now: number): void {
  const c = clockFor(now, e.dataset.tz!, here(), point(e)), how = e.dataset.clock;
  const day = c.day === 'Today' ? '' : `, ${c.day.toLowerCase()}`;
  const html = how === 'full' ? `${roomIcon(c.sky)}<b>${esc(c.time)}</b><span>${esc(c.apart ? c.words + day : c.part)}</span>${c.apart ? `<span class="ck__part">${c.part}</span>` : ''}`
    : how === 'apart' ? (c.apart ? esc(c.words + day) : '') : how === 'away' || how === 'there' ? (c.apart ? ` · ${esc(c.time)}${how === 'there' ? ', ' + esc(c.words + day) : ''}` : '') : esc(c.time);
  if (e.innerHTML !== html) e.innerHTML = html;
  if (how !== 'full' && c.apart) e.title = `${c.words}${day}`; else e.removeAttribute('title');
  e.hidden = !html;
}

let timer = 0;
function tick(): void {
  clearTimeout(timer);
  const all = document.querySelectorAll<HTMLElement>('[data-clock][data-tz]'), now = Date.now();
  all.forEach((e) => write(e, now));
  // Nothing left to tell the time to: it stops, and starts again with the next clock drawn.
  if (all.length) timer = window.setTimeout(tick, 60_000 - (now % 60_000) + 30);
}
/** Finds the zones of the clocks inside `root`, draws them and keeps them going. */
export async function fillClocks(root: ParentNode): Promise<void> {
  const all = [...root.querySelectorAll<HTMLElement>('[data-clock]')]; if (!all.length) return;
  for (const e of all) {
    if (e.dataset.tz) continue;
    const p = point(e), z = p ? await zoneOfPoint(p).catch(() => null) : null;
    if (z) e.dataset.tz = z; else e.hidden = true;
  }
  // Written now even if the page hasn't put them in place yet.
  const now = Date.now(); all.forEach((e) => { if (e.dataset.tz) write(e, now); });
  tick();
}
