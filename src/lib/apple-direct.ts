/**
 * Apple's public catalogue asked straight from the member's browser. Apple often refuses requests that come from
 * Cloudflare's shared addresses (the Worker), while the same request from a person's own connection is answered.
 * A plain request first; if the browser blocks it, the same address as a script (Apple's documented `callback`).
 */
let n = 0;
const viaScript = (url: string) => new Promise<unknown>((done) => {
  const name = `__opusApple${++n}`;
  const s = document.createElement('script');
  const end = (v: unknown) => { clearTimeout(t); delete (window as unknown as Record<string, unknown>)[name]; s.remove(); done(v); };
  const t = window.setTimeout(() => end(null), 8000);
  (window as unknown as Record<string, unknown>)[name] = end;
  s.onerror = () => end(null);
  s.src = `${url}&callback=${name}`;
  document.head.append(s);
});

export async function appleJson(url: string): Promise<unknown> {
  if (!/^https:\/\/itunes\.apple\.com\/(search|lookup)\?/.test(url)) return null;
  try { const r = await fetch(url, { signal: AbortSignal.timeout(8000) }); if (r.ok) return await r.json(); } catch { /* the script way next */ }
  return viaScript(url);
}

export const appleSongSearch = (term: string, limit = 15, entity = 'song') => `https://itunes.apple.com/search?media=music&entity=${entity}&limit=${limit}&term=${encodeURIComponent(term)}`;
