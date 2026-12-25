/** Everything the Messages page asks of Opus, in one place. `sampleNet` answers from the example data the server put in the page (previews only). */
import type { Counts, Filter, InboxRow, Msg, Relation, ThreadRef, Who } from '@/lib/chat';
import type { LiveMsg } from '@/lib/chat-html';
import { ApiError, api } from './store';

export interface DmData { key: string; kind: 'dm'; id: string; with: Who; messages: LiveMsg[]; more: boolean; canSend: boolean; closed: string; connected: boolean; rel: Relation | null; theirReadAt: number; readAt: number; request: null | 'from-them' | 'from-me'; muted: boolean; pinned: boolean; plus: boolean }
export interface GrpData { key: string; kind: 'grp'; id: string; room: { name: string; handle: string; photo: string | null; members: number }; messages: LiveMsg[]; more: boolean; admin: boolean; canSend: true; closed: ''; muted: boolean; pinned: boolean; plus: boolean }
export type ThreadData = DmData | GrpData;
export interface InboxPage { rows: InboxRow[]; next: string | null; counts: Counts; plus: boolean }
export type Found = { rows: InboxRow[]; people: (Who & { connected: boolean })[] };
export interface Share { kind: 'sound' | 'release' | 'session'; id: string; href: string; title: string; sub: string; cover: string | null; closed: string }
export interface Shares { sessions: Share[]; sounds: Share[]; releases: Share[] }

const at = (r: ThreadRef) => (r.kind === 'grp' ? '/api/group-chat/' : '/api/messages/') + encodeURIComponent(r.id);
export const liveNet = {
  sample: false,
  inbox: (f: Filter, cursor?: string | null) => api<InboxPage>('/api/messages?filter=' + f + (cursor ? '&cursor=' + encodeURIComponent(cursor) : '')),
  find: (q: string) => api<Found>('/api/messages?q=' + encodeURIComponent(q)),
  open: (handle: string) => api<{ id: string }>('/api/messages', { to: handle }),
  thread: (r: ThreadRef, before?: number) => api<ThreadData>(at(r) + (before ? '?before=' + before : '')),
  send: (r: ThreadRef, body: string, cid: string, reply?: number) => api<{ message: Msg }>(at(r), { body, cid, reply }),
  act: (r: ThreadRef, action: string, more: Record<string, unknown> = {}) => api<{ ok?: boolean; message?: Msg }>(at(r), { action, ...more }),
  /** My own view of a thread: pinned, muted, archived, unread. */
  arrange: (r: ThreadRef, action: string) => api('/api/messages/' + encodeURIComponent(r.id), { action, group: r.kind === 'grp' }),
  async shares(r: ThreadRef): Promise<Shares> {
    const s = await api<Shares>('/api/messages/' + encodeURIComponent((r.kind === 'grp' ? 'grp:' : '') + r.id) + '?share=1');
    if (r.kind === 'grp') s.sessions = (await api<{ sessions: { id: string; title: string; when: string }[] }>(at(r) + '?share=1')).sessions.map((x) => ({ kind: 'session', id: x.id, href: '', title: x.title, sub: x.when, cover: null, closed: '' }));
    return s;
  },
  post: (url: string, body: unknown) => api<Record<string, unknown>>(url, body),
};
export type Net = typeof liveNet;

export interface SampleData { rows: InboxRow[]; threads: Record<string, DmData | GrpData>; people: (Who & { connected: boolean })[]; shares: Shares; plus: boolean }
export function sampleNet(d: SampleData): Net {
  const soon = <T>(v: T, ms = 120) => new Promise<T>((r) => setTimeout(() => r(v), ms));
  const row = (r: ThreadRef) => d.rows.find((x) => x.kind === r.kind && x.id === r.id);
  const isReq = (x: InboxRow) => (d.threads[x.key] as DmData | undefined)?.request === 'from-them';
  const counts = (): Counts => ({ unread: d.rows.filter((x) => x.unread && !x.muted && !isReq(x) && !x.archived).length, requests: d.rows.filter(isReq).length });
  const no = async (): Promise<never> => { throw new ApiError('This is an example, so nothing was sent.', 400, {}); };
  let id = 9_000_000;
  return {
    sample: true,
    async inbox(f, cursor) {
      const all = d.rows.filter((x) => (f === 'requests' ? isReq(x) : !isReq(x) && (f === 'archived' ? x.archived : !x.archived) && (f !== 'unread' || x.unread)));
      const from = Number(cursor) || 0;
      return soon({ rows: all.slice(from, from + 40), next: all.length > from + 40 ? String(from + 40) : null, counts: counts(), plus: d.plus });
    },
    async find(q) { const has = (s: string) => s.toLowerCase().includes(q.toLowerCase().replace(/^@/, '')); const rows = q ? d.rows.filter((x) => !isReq(x) && has(x.name + ' ' + x.handle)).slice(0, 20) : []; return soon({ rows, people: d.people.filter((p) => has(p.name + ' ' + p.handle) && !rows.some((r) => r.handle === p.handle)).slice(0, 30) }); },
    async open(h) { const r = d.rows.find((x) => x.kind === 'dm' && x.handle === h); return r ? soon({ id: r.id }) : no(); },
    async thread(r) { const t = d.threads[r.kind + ':' + r.id], x = row(r); if (!t) throw new ApiError('Conversation not found.', 404, {}); if (x && !isReq(x)) x.unread = false; return soon(structuredClone(t)); },
    async send(r, body, cid) { void cid; const m: Msg = { id: ++id, body, at: Date.now(), mine: true }; d.threads[r.kind + ':' + r.id]?.messages.push(m); return soon({ message: { ...m } }, 350); },
    async act(r, action, more = {}) {
      const t = d.threads[r.kind + ':' + r.id] as DmData, m = t?.messages.find((x) => x.id === more.messageId);
      if (action === 'react' && m) { const had = m.reactions?.find((x) => x.mine); m.reactions = (m.reactions ?? []).filter((x) => !x.mine); if (had?.emoji !== more.emoji) m.reactions.push({ emoji: String(more.emoji), n: 1, mine: true }); return soon({ message: structuredClone(m) }); }
      if (action === 'unsend' && m) { m.removed = true; m.body = ''; m.card = null; return soon({ ok: true }); }
      if (action === 'accept' || action === 'decline') { t.request = null; if (action === 'decline') d.rows = d.rows.filter((x) => x.key !== t.key); return soon({ ok: true }); }
      return no();
    },
    async arrange(r, action) {
      const x = row(r); if (!x) return {};
      if (action === 'pin' || action === 'unpin') x.pinned = action === 'pin'; else if (action === 'mute' || action === 'unmute') x.muted = action === 'mute';
      else if (action === 'archive' || action === 'unarchive') x.archived = action === 'archive'; else if (action === 'unread') x.unread = true; else if (action === 'clear') d.rows = d.rows.filter((y) => y !== x);
      return soon({ ok: true });
    },
    shares: () => soon(d.shares),
    // Connecting and following in the example change the example only.
    async post(url, body) {
      const b = body as { to?: string; handle?: string; on?: boolean; action?: string }, all = Object.values(d.threads).filter((t): t is DmData => t.kind === 'dm');
      const rel = (url === '/api/follow' ? all.find((t) => t.with.handle === b.handle) : url === '/api/connections' ? all.find((t) => t.with.handle === b.to) : all.find((t) => t.rel?.connId && url === '/api/connections/' + t.rel.connId))?.rel;
      if (!rel) return no();
      if (url === '/api/follow') rel.following = !!b.on;
      else if (b.action) rel.conn = b.action === 'accept' ? 'connected' : 'none';
      else { rel.conn = 'sent'; rel.connId = 'example-' + b.to; }
      return soon({ ok: true, id: rel.connId });
    },
  };
}
