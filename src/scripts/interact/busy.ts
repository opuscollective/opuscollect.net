/**
 * Work that would be lost by leaving (a file on its way up). While any is running, moving to another place asks first:
 * `is-uploading` on <html> keeps the soft navigation from swapping the page, and the browser's own question does the rest.
 * Honest by design: Opus does not claim that an upload carries on after the page is closed.
 */
let n = 0;
// The property, not a listener: soft-boot.js takes a page that listens for `beforeunload` as one that must always be left by a full load.
const ask = (e: BeforeUnloadEvent) => { e.preventDefault(); return ''; };
export function uploading<T>(work: Promise<T>): Promise<T> {
  if (!n++) { document.documentElement.classList.add('is-uploading'); window.onbeforeunload = ask; }
  return work.finally(() => { if (!--n) { document.documentElement.classList.remove('is-uploading'); window.onbeforeunload = null; } });
}
/** Sends one body with real progress (0 to 1, as the browser reports it). Rejects with words that are safe to show. */
export function sendBody<T>(url: string, method: string, type: string, body: Blob, onProgress: (f: number) => void, signal?: AbortSignal): Promise<T> {
  return uploading(new Promise<T>((ok, no) => {
    const x = new XMLHttpRequest();
    if (signal?.aborted) { no(new Error('Stopped.')); return; }
    signal?.addEventListener('abort', () => x.abort(), { once: true }); x.onabort = () => no(new Error('Stopped.'));
    x.open(method, url);
    x.setRequestHeader('content-type', type);
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
    x.onload = () => { let d = {} as T & { error?: string }; try { d = JSON.parse(x.responseText); } catch { /* not JSON */ } if (x.status >= 200 && x.status < 300) ok(d); else no(new Error(d.error || 'The upload didn’t finish. Please try again.')); };
    x.onerror = () => no(new Error('The connection dropped. Nothing is lost; try again.'));
    x.send(body);
  }));
}
