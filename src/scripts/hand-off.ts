/**
 * Audio chosen or recorded on one page and opened on the next: Upload sound opens the file picker where you are, and the
 * upload page starts with the file already in it. Held in this browser only (IndexedDB), one at a time, for its owner,
 * for half an hour, until it is published or replaced; signing out clears it. Nothing is sent to Opus from here.
 */
const DB = 'opus.handoff', STORE = 'file', KEEP = 30 * 60_000;
export interface Held { uid: string; file: File; at: number }

const run = <T>(mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest<T>) => new Promise<T>((yes, no) => {
  const o = indexedDB.open(DB, 1);
  o.onupgradeneeded = () => o.result.createObjectStore(STORE);
  o.onerror = () => no(o.error);
  o.onsuccess = () => {
    const t = o.result.transaction(STORE, mode), r = act(t.objectStore(STORE));
    t.oncomplete = () => { o.result.close(); yes(r.result); };
    t.onerror = t.onabort = () => { o.result.close(); no(t.error); };
  };
});
/** Resolves once it is safely held; rejects where the browser keeps nothing (some private windows). */
export const holdFile = (uid: string, file: File) => run('readwrite', (s) => s.put({ uid, file, at: Date.now() } satisfies Held, 'one')).then(() => undefined);
export const heldFile = async (uid: string): Promise<File | null> => {
  const h = await run<Held | undefined>('readonly', (s) => s.get('one')).catch(() => undefined);
  if (!h) return null;
  if (h.uid === uid && Date.now() - h.at < KEEP) return h.file;
  void dropFile(); return null;
};
export const dropFile = () => run('readwrite', (s) => s.delete('one')).then(() => undefined).catch(() => undefined);
