/**
 * VoiceRoom: one voice room. Like a listening party's room it runs inside the chat Durable Object class (an
 * instance named voice:<id>; see GlobalChat in chat-room.ts), so there is no new class to deploy and an idle room
 * costs nothing (hibernating WebSockets).
 *
 * The room never touches sound. Sound and the shared screen travel between each browser and Cloudflare Realtime
 * (the SFU). The room is the introduction service around it, and the only thing that holds the SFU's secret:
 *   - who is here (the people really connected, capped at VOICE_CAP), who is muted, who is sharing;
 *   - each person's connection to the SFU: it publishes their microphone, and hands them everyone else's tracks,
 *     and only tracks that belong to this room;
 *   - ONE shared screen at a time (Bogo 2026-12-02);
 *   - the host can remove a person or end the room; an empty room closes itself; no room outlives MAX_ROOM_MS.
 * It mirrors "how many people are here" to the voice_rooms row, which is what the World map counts.
 *
 * The Worker authenticates and checks access before forwarding (src/worker.ts); the room trusts the identity
 * header because the object is only reachable through the Worker.
 */
import type * as CF from '@cloudflare/workers-types';
import { EMPTY_CLOSE_MS, MAX_ROOM_MS, VOICE_CAP, canShare, pubKey, wanted, type Publication, type VoicePeer } from '@/lib/voice';
import type { ChatIdentity } from './chat';

type WebSocket = CF.WebSocket;
declare const WebSocketPair: typeof CF.WebSocketPair;

interface Meta { hostUid: string; status: string; createdAt: number }
interface Attachment {
  /** Tells the shared Durable Object class that this socket belongs to a voice room. */
  vid: string;
  cid: string; uid: string; host: boolean; handle: string; name: string; photo: string | null; muted: boolean;
  /** This connection's session on the SFU, once it has one. */
  sid: string | null;
  mic: boolean;
  /** Screen tracks this connection has published (kept while paused, so sharing again needs no new setup). */
  scr: { v: string; a: string } | null;
  sharing: boolean;
}
interface SfuTrack { mid?: string; trackName?: string; sessionId?: string; errorCode?: string; errorDescription?: string }
interface SfuReply { sessionId?: string; sessionDescription?: { type: string; sdp: string }; requiresImmediateRenegotiation?: boolean; tracks?: SfuTrack[]; errorCode?: string; errorDescription?: string }

const HEARTBEAT_MS = 4 * 60_000;
const SFU = 'https://rtc.live.cloudflare.com/v1';
const enc = (o: unknown) => JSON.stringify(o);
const safeSend = (ws: WebSocket, s: string) => { try { ws.send(s); } catch { /* closing */ } };
const sdpOf = (v: unknown) => (typeof v === 'string' && v.length < 60_000 && v.startsWith('v=') ? v : null);
const midOf = (v: unknown) => (typeof v === 'string' && /^[\w-]{1,16}$/.test(v) ? v : null);

export class VoiceRoom {
  private meta: Meta | null = null;
  private removed: Set<string> | null = null;
  /** Connections with a request to the SFU in flight: one change at a time per connection. */
  private busy = new Set<string>();

  constructor(private ctx: CF.DurableObjectState, private env: Env, readonly id: string) {}

  // ---------- state ----------

  private async loadMeta(fresh = false): Promise<Meta | null> {
    if (this.meta && !fresh) return this.meta;
    const r = await this.env.DB.prepare('SELECT host_user_id, status, created_at FROM voice_rooms WHERE id = ?').bind(this.id).first<{ host_user_id: string; status: string; created_at: number }>();
    return (this.meta = r ? { hostUid: r.host_user_id, status: r.status, createdAt: r.created_at } : null);
  }
  private async removedSet() { return (this.removed ??= new Set((await this.ctx.storage.get<string[]>('removed')) ?? [])); }
  private att(ws: WebSocket) { return ws.deserializeAttachment() as Attachment | null; }
  private all(except?: WebSocket): Attachment[] {
    const out: Attachment[] = [];
    for (const ws of this.ctx.getWebSockets()) { if (ws === except) continue; const a = this.att(ws); if (a) out.push(a); }
    return out;
  }
  private peers(except?: WebSocket): VoicePeer[] {
    const seen = new Set<string>();
    return this.all(except).filter((a) => !seen.has(a.uid) && seen.add(a.uid))
      .map((a) => ({ uid: a.uid, handle: a.handle, name: a.name, photo: a.photo, host: a.host, muted: a.muted, mic: a.mic, sharing: a.sharing }));
  }
  private sharer(except?: WebSocket) { return this.all(except).find((a) => a.sharing)?.uid ?? null; }
  /** Every track published in this room. Nothing outside this list can be handed to anyone here. */
  private publications(): Publication[] {
    const out: Publication[] = [];
    for (const a of this.all()) {
      if (!a.sid) continue;
      if (a.mic) out.push({ uid: a.uid, kind: 'mic', sid: a.sid, track: 'mic' });
      if (a.scr) out.push({ uid: a.uid, kind: 'screen', sid: a.sid, track: a.scr.v }, { uid: a.uid, kind: 'screen-audio', sid: a.sid, track: a.scr.a });
    }
    return out;
  }
  private broadcast(o: unknown, except?: WebSocket) {
    const s = enc(o);
    for (const ws of this.ctx.getWebSockets()) if (ws !== except) safeSend(ws, s);
  }

  /** Tells everyone who is here, and keeps the room's row (what the map counts) in step. */
  private async announce(except?: WebSocket) {
    const peers = this.peers(except);
    this.broadcast({ t: 'peers', peers }, except);
    const t = Date.now();
    try { await this.env.DB.prepare("UPDATE voice_rooms SET people = ?1, peak = MAX(peak, ?1), updated_at = ?2 WHERE id = ?3 AND status = 'live'").bind(peers.length, t, this.id).run(); } catch (e) { console.error('voice db', e); }
    if (peers.length) { await this.ctx.storage.delete('emptySince'); if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(t + HEARTBEAT_MS); }
    else { await this.ctx.storage.put('emptySince', t); await this.ctx.storage.setAlarm(t + EMPTY_CLOSE_MS); }
  }

  private async end() {
    const t = Date.now();
    try { await this.env.DB.prepare("UPDATE voice_rooms SET status = 'ended', people = 0, ended_at = ?, updated_at = ? WHERE id = ? AND status = 'live'").bind(t, t, this.id).run(); } catch (e) { console.error('voice end', e); }
    this.broadcast({ t: 'ended' });
    for (const ws of this.ctx.getWebSockets()) try { ws.close(1000, 'ended'); } catch { /* gone */ }
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    this.meta = null; this.removed = null;
  }

  async alarm() {
    const meta = await this.loadMeta(true);
    if (!meta || meta.status !== 'live') return;
    const t = Date.now(), n = this.peers().length;
    if (!n) {
      const since = (await this.ctx.storage.get<number>('emptySince')) ?? t - EMPTY_CLOSE_MS;
      if (t >= since + EMPTY_CLOSE_MS - 1000) return this.end();
      return this.ctx.storage.setAlarm(since + EMPTY_CLOSE_MS);
    }
    if (t >= meta.createdAt + MAX_ROOM_MS) return this.end();
    try { await this.env.DB.prepare("UPDATE voice_rooms SET people = ?, updated_at = ? WHERE id = ? AND status = 'live'").bind(n, t, this.id).run(); } catch (e) { console.error('voice beat', e); }
    await this.ctx.storage.setAlarm(t + HEARTBEAT_MS);
  }

  // ---------- the SFU ----------

  private async sfu(method: 'POST' | 'PUT', path: string, body?: unknown): Promise<SfuReply> {
    const app = this.env.REALTIME_SFU_APP_ID, secret = this.env.REALTIME_SFU_APP_SECRET;
    if (!app || !secret) throw new Error('Voice isn’t switched on yet.');
    const r = await fetch(`${this.env.REALTIME_SFU_URL || SFU}/apps/${app}/${path}`, {
      method, headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body),
    });
    const d = (await r.json().catch(() => ({}))) as SfuReply;
    if (!r.ok || d.errorCode) { console.error('sfu', path.replace(/sessions\/[^/]+/, 'sessions/…'), r.status, d.errorCode, d.errorDescription); throw new Error('The sound connection couldn’t be set up. Try again.'); }
    return d;
  }
  /** This connection's SFU session, made the first time it is needed. */
  private async session(ws: WebSocket): Promise<string> {
    const a = this.att(ws)!;
    if (a.sid) return a.sid;
    const d = await this.sfu('POST', 'sessions/new');
    if (!d.sessionId) throw new Error('The sound connection couldn’t be set up. Try again.');
    this.patch(ws, { sid: d.sessionId });
    return d.sessionId;
  }
  /** Changes a connection's record, re-reading it first (other messages may have changed it while we waited on the SFU). */
  private patch(ws: WebSocket, change: Partial<Attachment>) {
    const a = this.att(ws);
    if (a) ws.serializeAttachment({ ...a, ...change });
  }
  private async got(cid: string) { return (await this.ctx.storage.get<string[]>('g:' + cid)) ?? []; }

  // ---------- requests ----------

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/voice/socket') return this.openSocket(req);
    if (url.pathname === '/voice/peers') return Response.json({ peers: this.peers() });
    return new Response('Not found', { status: 404 });
  }

  private async openSocket(req: Request) {
    if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    let id: ChatIdentity;
    try { id = JSON.parse(decodeURIComponent(req.headers.get('x-opus-identity') ?? '')) as ChatIdentity; } catch { return new Response('Sign in first', { status: 401 }); }
    const meta = await this.loadMeta(true);
    if (!meta || !id.author) return new Response('Not found', { status: 404 });

    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    // A refusal is said over the socket, so the page can show the reason (an HTTP refusal of an upgrade is invisible to it).
    const refuse = (t: string, code: number) => { server.accept(); safeSend(server, enc({ t })); try { server.close(code, t); } catch { /* gone */ } return new Response(null, { status: 101, webSocket: client } as ResponseInit); };
    if (meta.status !== 'live') return refuse('ended', 4010);
    if ((await this.removedSet()).has(id.uid)) return refuse('kicked', 4003);
    // One connection per person: a new tab or a reconnect takes over from the old one.
    const mine = this.ctx.getWebSockets(`u:${id.uid}`);
    if (!mine.length && this.peers().length >= VOICE_CAP) return refuse('full', 4009);
    for (const old of mine) await this.drop(old, 'moved', 4000);

    await this.ctx.storage.put('vid', this.id);
    this.ctx.acceptWebSocket(server, [`u:${id.uid}`]);
    const host = id.uid === meta.hostUid;
    const att: Attachment = { vid: this.id, cid: crypto.randomUUID().slice(0, 13), uid: id.uid, host, handle: id.author.handle, name: id.author.name, photo: id.author.photo, muted: false, sid: null, mic: false, scr: null, sharing: false };
    server.serializeAttachment(att);
    server.send(enc({ t: 'hello', me: { uid: id.uid, host }, cap: VOICE_CAP, peers: this.peers(), ice: [{ urls: 'stun:stun.cloudflare.com:3478' }] }));
    await this.announce();
    return new Response(null, { status: 101, webSocket: client } as ResponseInit);
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== 'string' || raw.length > 70_000) return;
    let msg: { t?: string; rid?: unknown; [k: string]: unknown };
    try { msg = JSON.parse(raw); } catch { return; }
    const a = this.att(ws);
    if (!a) return;
    switch (msg.t) {
      case 'mute': this.patch(ws, { muted: !!msg.on }); return this.broadcast({ t: 'peers', peers: this.peers() });
      case 'unshare': if (a.sharing) { this.patch(ws, { sharing: false }); this.broadcast({ t: 'peers', peers: this.peers() }); } return;
      case 'kick': return this.kick(a, String(msg.uid));
      case 'end': if (a.host) await this.end(); return;
      case 'publish': case 'pull': case 'answer': case 'share': return this.rtc(ws, a, msg);
    }
  }

  /** One change to a connection's media, answered with the same `rid` so the page can wait for it. */
  private async rtc(ws: WebSocket, a: Attachment, msg: { t?: string; rid?: unknown; [k: string]: unknown }) {
    const rid = typeof msg.rid === 'number' ? msg.rid : 0;
    const reply = (o: object) => safeSend(ws, enc({ t: 'r', rid, ...o }));
    if (this.busy.has(a.cid)) return reply({ error: 'One thing at a time.' });
    this.busy.add(a.cid);
    try {
      if (msg.t === 'publish') {
        const sdp = sdpOf(msg.sdp), mid = midOf(msg.mid);
        if (!sdp || !mid || a.mic) return reply({ error: 'Invalid request.' });
        const sid = await this.session(ws);
        const d = await this.sfu('POST', `sessions/${sid}/tracks/new`, { sessionDescription: { type: 'offer', sdp }, tracks: [{ location: 'local', mid, trackName: 'mic' }] });
        if (!d.sessionDescription || d.tracks?.[0]?.errorCode) throw new Error('Your microphone couldn’t be connected. Try again.');
        this.patch(ws, { mic: true });
        reply({ sdp: d.sessionDescription.sdp });
        return this.broadcast({ t: 'peers', peers: this.peers() });
      }
      if (msg.t === 'share') {
        if (!canShare(this.sharer(ws), a.uid)) return reply({ error: 'Someone is already sharing their screen.' });
        // Take the turn first, so two people tapping at once can't both get it.
        this.patch(ws, { sharing: true });
        if (a.scr) reply({});
        // First time: the turn is taken now, and the page comes back with its screen's description.
        else if (msg.sdp === undefined) reply({ need: true });
        else {
          try {
            const sdp = sdpOf(msg.sdp), v = midOf(msg.video), au = midOf(msg.audio);
            if (!sdp || !v || !au) throw new Error('Invalid request.');
            const sid = await this.session(ws);
            const scr = { v: 'screen', a: 'screen-audio' };
            const d = await this.sfu('POST', `sessions/${sid}/tracks/new`, { sessionDescription: { type: 'offer', sdp }, tracks: [{ location: 'local', mid: v, trackName: scr.v }, { location: 'local', mid: au, trackName: scr.a }] });
            if (!d.sessionDescription || d.tracks?.some((x) => x.errorCode)) throw new Error('Your screen couldn’t be shared. Try again.');
            this.patch(ws, { scr });
            reply({ sdp: d.sessionDescription.sdp });
          } catch (e) { this.patch(ws, { sharing: false }); this.broadcast({ t: 'peers', peers: this.peers() }); throw e; }
        }
        return this.broadcast({ t: 'peers', peers: this.peers() });
      }
      if (msg.t === 'pull') {
        const got = await this.got(a.cid);
        const want = wanted(this.publications(), a.uid, got);
        if (!want.length) return reply({ tracks: [] });
        const sid = await this.session(ws);
        const d = await this.sfu('POST', `sessions/${sid}/tracks/new`, { tracks: want.map((p) => ({ location: 'remote', sessionId: p.sid, trackName: p.track })) });
        const tracks: { mid: string; uid: string; kind: Publication['kind'] }[] = [];
        (d.tracks ?? []).forEach((x, i) => { const p = want[i]; if (p && x.mid && !x.errorCode) { tracks.push({ mid: x.mid, uid: p.uid, kind: p.kind }); got.push(pubKey(p)); } });
        await this.ctx.storage.put('g:' + a.cid, got);
        return reply({ tracks, sdp: d.requiresImmediateRenegotiation ? d.sessionDescription?.sdp : undefined });
      }
      if (msg.t === 'answer') {
        const sdp = sdpOf(msg.sdp);
        if (!sdp || !a.sid) return reply({ error: 'Invalid request.' });
        await this.sfu('PUT', `sessions/${a.sid}/renegotiate`, { sessionDescription: { type: 'answer', sdp } });
        return reply({});
      }
    } catch (e) { reply({ error: (e as Error).message || 'Something went wrong. Try again.' }); }
    finally { this.busy.delete(a.cid); }
  }

  async webSocketClose(ws: WebSocket, code: number) {
    const a = this.att(ws);
    try { ws.close(code === 1005 ? 1000 : code, 'bye'); } catch { /* already closed */ }
    if (!a) return; // replaced by the same person's newer connection
    await this.ctx.storage.delete('g:' + a.cid);
    this.busy.delete(a.cid);
    await this.announce(ws);
  }

  /** The host removes someone: their connection closes and they can't come back to this room. */
  private async kick(a: Attachment, uid: string) {
    const meta = await this.loadMeta();
    if (!a.host || uid === a.uid || uid === meta?.hostUid) return;
    const removed = await this.removedSet();
    removed.add(uid);
    await this.ctx.storage.put('removed', [...removed]);
    for (const ws of this.ctx.getWebSockets(`u:${uid}`)) await this.drop(ws, 'kicked', 4003);
    await this.announce();
  }

  /** Closes a connection from this side, forgetting it at once (its close event may arrive late or never). */
  private async drop(ws: WebSocket, why: string, code: number) {
    const a = this.att(ws);
    if (a) { await this.ctx.storage.delete('g:' + a.cid); this.busy.delete(a.cid); }
    ws.serializeAttachment(null);
    safeSend(ws, enc({ t: why }));
    try { ws.close(code, why); } catch { /* gone */ }
  }
}
