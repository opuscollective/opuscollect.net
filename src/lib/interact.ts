/**
 * The rules behind Opus's everyday interactions, with no page in them so they can be tested (tests/interact.test.ts).
 * Standards: docs/interaction-standards.md. Page side: src/scripts/interact/.
 */

/**
 * A choice that shows at once and is confirmed after (a like, a follow, a mute). Rapid presses never race: one request
 * is out at a time, and when it comes back the latest wish is sent if it differs. A refusal returns the control to the
 * last thing the server confirmed, never to a guess. Never for payments, bookings, access, admission or anything that
 * cannot be undone.
 */
export interface Wish<T> { set(v: T): void; readonly wanted: T; readonly confirmed: T; readonly busy: boolean }
export function wish<T>(start: T, o: { show(v: T): void; send(v: T): Promise<T | void>; failed?(e: Error): void; settled?(v: T): void }): Wish<T> {
  let confirmed = start, wanted = start, busy = false;
  const run = async () => {
    busy = true;
    while (wanted !== confirmed) {
      const ask = wanted;
      try {
        const said = await o.send(ask);
        confirmed = said === undefined ? ask : (said as T);
        // The server settled on something else (already so, not allowed): believe it, unless there is a newer wish.
        if (confirmed !== ask && wanted === ask) { wanted = confirmed; o.show(confirmed); }
      } catch (e) {
        wanted = confirmed; o.show(confirmed); o.failed?.(e as Error);
      }
    }
    busy = false;
    o.settled?.(confirmed);
  };
  return {
    set(v) { if (v === wanted) return; wanted = v; o.show(v); if (!busy) void run(); },
    get wanted() { return wanted; }, get confirmed() { return confirmed; }, get busy() { return busy; },
  };
}

/** How long before asking again, in ms: 1, 2, 4, 8 … seconds, never more than thirty. */
export const waitFor = (tries: number) => Math.min(30_000, 1000 * 2 ** Math.max(0, tries));
/** After this many tries in a row Opus says so and offers a button; it keeps trying quietly at the longest wait. */
export const GIVE_UP = 6;
export type LinkState = { up: true } | { up: false; offline: boolean; tries: number; inMs: number };
/** What a live place says about its connection, in plain words. Never claims a reason it does not know. */
export function linkWords(s: LinkState): { text: string; retry: boolean } {
  if (s.up) return { text: 'Connection restored', retry: false };
  if (s.offline) return { text: 'You’re offline', retry: false };
  if (s.tries >= GIVE_UP) return { text: 'Couldn’t reconnect', retry: true };
  const n = Math.ceil(s.inMs / 1000);
  return { text: n > 0 ? `Reconnecting in ${n}s` : 'Reconnecting', retry: false };
}

/** The width and height written into a post picture's name (`pic-<id>-1600x1067.jpg`), so its room is kept before it loads. */
export function sizeInName(url: string): { w: number; h: number } | null {
  const m = /-(\d{1,5})x(\d{1,5})\.(?:jpe?g|webp|png)(?:$|\?)/i.exec(url), w = Number(m?.[1]), h = Number(m?.[2]);
  return w > 0 && h > 0 ? { w, h } : null;
}

/** Where a small menu opens: under its button, or above it when there is no room below and more above. */
export function sideFor(o: { top: number; bottom: number; h: number; viewTop: number; viewBottom: number; gap?: number }): 'down' | 'up' {
  const gap = o.gap ?? 8, below = o.viewBottom - o.bottom - gap, above = o.top - o.viewTop - gap;
  return o.h <= below || below >= above ? 'down' : 'up';
}

/** Which characters of a number change, from the right, so only those digits move. Text is formatted the same way both times. */
export function digitsChanged(from: string, to: string): boolean[] {
  return [...to].map((c, i) => { const j = from.length - (to.length - i); return j < 0 || from[j] !== c; });
}
