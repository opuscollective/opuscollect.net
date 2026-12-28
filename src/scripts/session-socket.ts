/**
 * "Something changed", from the one place that listens to Discord (src/server/gateway-room.ts). It carries no data:
 * the page then asks the ordinary API, where every privacy rule lives. The page's own timed look stays as the
 * fallback, so a refused or dropped connection only makes it slower, never wrong.
 */
export interface Hear { back(): void; stop(): void }

/** `query` names what to hear about (`id=<session>` or `home`); `on` is called for each word; it listens only while `alive()`. */
export function hear(query: string, on: () => void, alive: () => boolean): Hear {
  let ws: WebSocket | null = null, tries = 0, stopped = false;
  const listen = () => {
    if (stopped || !alive() || tries++ > 6) return;
    let up = 0;
    try { ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/sessions/socket?' + query); } catch { return; }
    const me = ws, ping = window.setInterval(() => { if (me.readyState === 1) me.send('ping'); }, 30_000);
    me.addEventListener('open', () => { up = Date.now(); });
    me.addEventListener('message', (e) => { if (e.data === 'v' && !stopped) on(); });
    // Asked for again after a pause that grows; the count starts over once a connection has held for a minute.
    me.addEventListener('close', (e) => { clearInterval(ping); if (ws === me) ws = null; if (e.code === 4000 || stopped) return; if (up && Date.now() - up > 60_000) tries = 0; window.setTimeout(listen, 5_000 + Math.random() * 5_000 + 15_000 * tries); });
  };
  listen();
  return { back() { if (!ws) { tries = 0; listen(); } }, stop() { stopped = true; ws?.close(); } };
}
