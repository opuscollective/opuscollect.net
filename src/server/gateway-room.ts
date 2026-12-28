/**
 * The Discord listener (Bogo 2026-12-15, "On demand, free"): one instance of the existing GlobalChat Durable Object
 * class, named `discord-gateway`, holds an outbound connection to Discord's Gateway and keeps, in memory, who is in
 * which voice channel of the Opus server. Nothing about anyone is written to storage.
 *
 * On demand: the Worker says "wanted until <time>" whenever a Session room is live (a room opens, the five-minute
 * timer finds live rooms, someone looks at a live Session). Past that time the connection is closed and the object
 * goes back to sleep, so it costs nothing while no Session is running. While wanted, an alarm every 25 seconds keeps
 * the object awake, sends Discord's heartbeat and reconnects a dropped connection (always a fresh identify: Discord
 * then sends the whole picture again, so nothing missed while away can be stale).
 *
 * Open Session pages hold a socket here (through the Worker, which checks the member may see that Session) and get
 * a bare "v" when their channel's list changes; they then ask the ordinary API, where every privacy rule lives.
 * Nothing private travels on that socket.
 *
 * Automatic status (Bogo 2026-12-24, src/lib/studio.ts): while a member who switched it on has Opus open, their own
 * page asks here every two minutes whether Discord shows a music app running for them. Only then is Discord's
 * Presence intent asked for (it stays on that connection until it closes), and only the members being asked about
 * are kept: every other presence Discord sends is dropped as it arrives, and of a watched member only "which music app, if any" and "at the computer or not" stay,
 * in memory, for a few minutes. If Discord refuses the intent, the connection goes back to voice only and the call
 * list is untouched.
 *
 * Sessions follow Discord from here (session-sync.ts, 2026-12-28): a moment after anything changes, once a minute, and
 * after every reconnect, the whole picture is handed over, one pass at a time. The Sessions page holds a socket here
 * too (`home`), told only that something changed.
 *
 * Only reachable through the Worker. If Discord refuses for good (bad token, intents), it stops trying for an hour
 * and the call list falls back to asking Discord every ten seconds, as before.
 */
import type * as CF from '@cloudflare/workers-types';
import { applyVoice, backoff, channelFact, sameFact, gatewayUrl, inChannel, intentsFor, snapshot, FATAL_CLOSE, GATEWAY_URL, INTENT_REFUSED, type ChannelFact, type RawChannel, type RawVoice, type VoiceMap } from '@/lib/discord-gateway';
import { syncRooms } from './session-sync';
import { studioFact, type StudioFact } from '@/lib/studio';

declare const WebSocketPair: typeof CF.WebSocketPair;
const TICK_MS = 25_000;
/** Nobody can ask for more than this at once; whoever still needs it asks again. */
const WANT_MAX_MS = 15 * 60_000;
const FATAL_MS = 3_600_000;
/** Discord allows 1,000 new connections a day and resets the bot's token past that. Opus stops far short of it. */
const IDENTIFY_DAY = 150;
/** A connection has to hold this long before earlier failures are forgiven (else a connect-then-drop loop retries every 2 s). */
const STABLE_MS = 5 * 60_000;
/** Several events close together (a move is two) are one pass, and with nothing happening there is still one a minute. */
const SYNC_WAIT_MS = 1_200, SYNC_EVERY_MS = 60_000;
const HOME = 'home';
const SUBS_PER_CHANNEL = 200;
/** A member is watched this long after their page last asked (pages ask every two minutes). */
const WATCH_MS = 7 * 60_000;
const WATCH_MAX = 5000;
/** A refused Presence intent is not asked for again for this long. */
const NO_PRESENCE_MS = 3_600_000;
const ASK_EVERY_MS = 10_000;
const FACT_MS = 5 * 60_000;
/** Of the day's new connections, this many are kept for the call list; automatic status never uses them. */
const VOICE_RESERVE = 50;
const ID = /^\d{5,25}$/;
type Out = { send(d: string): void; close(code?: number, reason?: string): void; addEventListener(t: string, f: (e: { data?: unknown; code?: number }) => void): void };

export class GatewayRoom {
  private ws: Out | null = null;
  private seq: number | null = null;
  private voice: VoiceMap = new Map();
  /** The voice channels of the server as Discord has them, and the ones it said were removed. Memory only. */
  private chans = new Map<string, ChannelFact>();
  private gone = new Set<string>();
  private ready = false;
  private hello = false;
  private lastAck = 0;
  private since = 0;
  private fails = 0;
  private retryAt = 0;
  private fatal = '';
  private fatalAt = 0;
  private guild = '';
  private tick = TICK_MS;
  private ids = { day: '', n: 0 };
  private loaded = false;
  /** Discord ids whose own open page asked about them, and until when. Memory only. */
  private watch = new Map<string, number>();
  /** What Discord says of the watched, cut down on arrival (src/lib/studio.ts). Memory only, never anyone else. */
  private facts = new Map<string, StudioFact & { at: number }>();
  /** Whether this connection was opened with the Presence intent. */
  private presence = false;
  private noPresenceUntil = 0;
  private afk = '';
  private syncing = false;
  private syncAgain = false;
  private syncAt = 0;
  private syncTimer: { id: ReturnType<typeof setTimeout>; at: number } | null = null;
  /** When Discord was last asked about one member, so a page asking in a loop cannot flood the connection. */
  private askedAt = new Map<string, number>();

  /**
   * What must outlive a nap: with no connection open the object may be put to sleep between alarms, and a refusal or
   * a growing wait that was only in memory would be forgotten (it would then knock on Discord every 25 seconds).
   */
  private async load() {
    if (this.loaded) return;
    this.loaded = true;
    this.guild = (await this.ctx.storage.get<string>('gw:guild')) ?? '';
    const f = await this.ctx.storage.get<{ fails: number; retryAt: number; fatal: string; fatalAt: number }>('gw:fail');
    if (f) { this.fails = f.fails; this.retryAt = f.retryAt; this.fatal = f.fatal; this.fatalAt = f.fatalAt; }
    this.ids = (await this.ctx.storage.get<{ day: string; n: number }>('gw:ids')) ?? this.ids;
    this.noPresenceUntil = (await this.ctx.storage.get<number>('gw:nop')) ?? 0;
  }
  private saveFail() { void this.ctx.storage.put('gw:fail', { fails: this.fails, retryAt: this.retryAt, fatal: this.fatal, fatalAt: this.fatalAt }); }
  private clearFail() { if (this.fails || this.fatal || this.retryAt) { this.fails = 0; this.retryAt = 0; this.fatal = ''; this.fatalAt = 0; void this.ctx.storage.delete('gw:fail'); } }

  constructor(private ctx: CF.DurableObjectState, private env: Env) {}

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url), t = Date.now();
    await this.load();
    if (url.pathname === '/gw/socket') return this.subscribe(req, url.searchParams.get('c') ?? '');
    if (url.pathname === '/gw/news') { for (const s of this.ctx.getWebSockets(HOME)) try { s.send('v'); } catch { /* gone */ } return Response.json({ ok: true }); }
    const want = Number(url.searchParams.get('want') ?? 0), guild = url.searchParams.get('g') ?? '';
    // A member's own page asking about their own Discord: they are watched before the connection is (re)made, so it opens with the right intents.
    const who = url.pathname === '/gw/presence' ? url.searchParams.get('u') ?? '' : '';
    // Out of its share of today's connections: automatic status waits for tomorrow rather than cost the call list its own.
    if (url.pathname === '/gw/presence' && !(this.ws && this.presence) && !this.mayPresence(t)) return Response.json({ ready: false, fact: null });
    if (ID.test(who) && want > t) {
      this.watching(t);
      // Coming back after their page stopped asking: whatever was known is old, so Discord is asked again.
      if (!this.watch.has(who)) this.facts.delete(who);
      if (this.watch.has(who) || this.watch.size < WATCH_MAX) this.watch.set(who, t + WATCH_MS);
    }
    if (want > t && ID.test(guild)) await this.want(Math.min(want, t + WANT_MAX_MS), guild);
    if (url.pathname === '/gw/presence') {
      if (this.noPresenceUntil > t) return Response.json({ refused: true });
      const ready = this.ready && !!this.ws && this.presence;
      const fact = ready ? this.facts.get(who) ?? null : null;
      // Watched after the server's opening picture arrived: Discord is asked about this one member.
      // Also when the answer is five minutes old: Discord says nothing when someone leaves the server, so "yes" must be earned again.
      if (ready && (!fact || t - fact.at > FACT_MS) && this.watch.has(who) && t - (this.askedAt.get(who) ?? 0) > ASK_EVERY_MS) { this.askedAt.set(who, t); this.ask([who]); }
      return Response.json({ ready, fact: fact ? { app: fact.app, live: fact.live } : null });
    }
    if (url.pathname === '/gw/room') {
      const c = url.searchParams.get('c') ?? '';
      return Response.json({ ready: this.ready && !!this.ws, people: this.ready && ID.test(c) ? inChannel(this.voice, c) : [], ch: this.ready ? this.chans.get(c) ?? null : null, gone: this.gone.has(c) });
    }
    if (url.pathname === '/gw/channel') {
      const c = url.searchParams.get('c') ?? '', was = this.chans.get(c), q = url.searchParams;
      if (was) this.chans.set(c, { ...was, name: q.get('name') ?? was.name, limit: q.has('limit') ? Number(q.get('limit')) || 0 : was.limit, locked: q.has('locked') ? q.get('locked') === '1' : was.locked });
      return Response.json({ ok: true });
    }
    if (url.pathname === '/gw/nudge') { const c = url.searchParams.get('c') ?? ''; if (ID.test(c)) this.notify([c]); return Response.json({ ok: true }); }
    if (url.pathname === '/gw/status') {
      const until = (await this.ctx.storage.get<number>('gw:until')) ?? 0;
      const state = this.fatal ? 'failed' : this.ready && this.ws ? 'connected' : until > t ? 'connecting' : 'asleep';
      const presence = this.noPresenceUntil > t ? 'refused' : this.ready && this.ws && this.presence ? 'on' : 'idle';
      return Response.json({ state, reason: this.fatal, since: this.since, inVoice: this.ready ? this.voice.size : 0, until, fails: this.fails, presence, watching: this.watching(t) });
    }
    return Response.json({ ok: true });
  }

  private async want(until: number, guild: string) {
    const cur = (await this.ctx.storage.get<number>('gw:until')) ?? 0;
    if (guild !== this.guild) {
      if (this.guild && this.ws) this.drop(1000);
      this.guild = guild;
      await this.ctx.storage.put('gw:guild', guild);
    }
    // Written at most once a minute: the wish is renewed by every look at a live Session.
    if (until > cur + 60_000 || cur <= Date.now()) await this.ctx.storage.put({ gw: 1, 'gw:until': until });
    this.step(Date.now(), Math.max(until, cur), false);
    if ((await this.ctx.storage.getAlarm()) == null) await this.ctx.storage.setAlarm(Date.now() + this.tick);
  }

  private mayPresence(t: number) { return this.ids.day !== new Date(t).toISOString().slice(0, 10) || this.ids.n < IDENTIFY_DAY - VOICE_RESERVE; }
  /** How many members' own pages are asking right now; the ones that stopped are forgotten with what was known of them. */
  private watching(t: number): number {
    for (const [id, until] of this.watch) if (until <= t) { this.watch.delete(id); this.facts.delete(id); this.askedAt.delete(id); }
    return this.watch.size;
  }
  /** Ask Discord about these members only (their presence comes back in GUILD_MEMBERS_CHUNK). */
  private ask(ids: string[]) {
    if (!this.ws || !this.ready || !this.presence) return;
    for (let i = 0; i < ids.length; i += 100) this.sendTo(this.ws, { op: 8, d: { guild_id: this.guild, user_ids: ids.slice(i, i + 100), presences: true } });
  }
  /** Keep a presence only if it is a watched member's; everything else is dropped here. */
  private keep(p: unknown, t: number) {
    const f = studioFact(p);
    if (f && (this.watch.get(f.id) ?? 0) > t) this.facts.set(f.id, { ...f, at: t });
  }

  async alarm() {
    await this.load();
    const t = Date.now(), until = (await this.ctx.storage.get<number>('gw:until')) ?? 0;
    if (this.step(t, until, true)) await this.ctx.storage.setAlarm(t + this.tick);
  }

  /** One beat of the clock. False = nothing is wanted any more: the connection is closed and no alarm follows. */
  private step(t: number, until: number, beat: boolean): boolean {
    if (until <= t || !this.guild) {
      this.drop(1000); this.voice.clear(); this.chans.clear(); this.gone.clear(); this.watch.clear(); this.facts.clear(); this.askedAt.clear(); if (!this.fatal) this.clearFail();
      // No Session is live: the pages still listening are let go (they keep their ten-second check and may ask again).
      for (const s of this.ctx.getWebSockets()) if ((s.deserializeAttachment() as { gw?: number } | null)?.gw) try { s.close(4001, 'Asleep'); } catch { /* gone */ }
      return false;
    }
    // A final refusal is not asked again for an hour (two minutes against the simulated Discord, so the checks can be re-run).
    if (this.fatal) { if (t - this.fatalAt < (gatewayUrl(this.env.DISCORD_API_MOCK) === GATEWAY_URL ? FATAL_MS : 120_000)) return true; this.clearFail(); }
    // Discord answers every heartbeat. Two beats with no answer: the connection is dead even if it looks open.
    if (this.ws && this.ready && this.fails && t - this.since > STABLE_MS) this.clearFail();
    if (this.ws && t - this.lastAck > 3 * this.tick) { this.drop(4000); this.fails++; this.retryAt = t + backoff(this.fails); this.saveFail(); }
    this.watching(t);
    // Someone's page started asking while the connection is voice only: open it again with the Presence intent.
    if (this.ws && this.ready && !this.presence && this.noPresenceUntil <= t && this.mayPresence(t) && this.watching(t) > 0) { this.drop(1000); this.notify(null); }
    if (!this.ws) { if (t >= this.retryAt) this.connect(t); }
    else if (beat && this.hello) this.beat();
    if (this.ready && t - this.syncAt > SYNC_EVERY_MS) this.syncSoon(0);
    return true;
  }

  /** One pass in `ms`, unless an earlier one is already on its way. */
  private syncSoon(ms = SYNC_WAIT_MS) {
    const at = Date.now() + ms;
    if (this.syncTimer) { if (this.syncTimer.at <= at) return; clearTimeout(this.syncTimer.id); }
    this.syncTimer = { at, id: setTimeout(() => { this.syncTimer = null; void this.sync(); }, ms) };
  }
  /** The picture as it stands, handed to Sessions. Never two at once: what arrives meanwhile is the next pass. */
  private async sync() {
    if (!this.ready || !this.ws) return;
    if (this.syncing) { this.syncAgain = true; return; }
    this.syncing = true; this.syncAgain = false;
    const t = Date.now();
    try {
      const out = await syncRooms(this.env, { guild: this.guild, at: t, afk: this.afk, chans: new Map(this.chans), people: [...this.voice.values()] }, t);
      this.syncAt = t;
      // Room pages were told when Discord spoke; what they need from the database exists only now.
      if (out.changed) this.notify(null);
      if (out.soon != null) this.syncSoon(out.soon);
    } catch (e) { console.error('session sync', e); this.syncSoon(10_000); }
    this.syncing = false;
    if (this.syncAgain) this.syncSoon();
  }

  private connect(t: number) {
    // The day's allowance of new connections, counted where it survives a nap.
    const day = new Date(t).toISOString().slice(0, 10);
    if (this.ids.day !== day) this.ids = { day, n: 0 };
    if (this.ids.n >= IDENTIFY_DAY) { this.fatal = 'Too many reconnections today.'; this.fatalAt = t; this.saveFail(); console.error('gateway: daily connection allowance used'); return; }
    this.ids.n++; void this.ctx.storage.put('gw:ids', this.ids);
    let ws: Out;
    try { ws = new (globalThis as unknown as { WebSocket: new (u: string) => Out }).WebSocket(gatewayUrl(this.env.DISCORD_API_MOCK)); }
    catch (e) { console.error('gateway connect', e); this.fails++; this.retryAt = t + backoff(this.fails); this.saveFail(); return; }
    this.ws = ws; this.hello = false; this.ready = false; this.seq = null; this.lastAck = t;
    this.presence = false; this.facts.clear();
    ws.addEventListener('message', (e) => { if (ws === this.ws) this.onMessage(ws, e.data); });
    ws.addEventListener('close', (e) => this.onClose(ws, Number(e.code ?? 0)));
    // An error is always followed by a close, which carries Discord's reason; acting on the error first would lose it.
    // A connection that errors and never closes is caught by the missing heartbeat answers.
    ws.addEventListener('error', () => undefined);
  }

  private onMessage(ws: Out, raw: unknown) {
    if (typeof raw !== 'string') return;
    let m: { op?: number; t?: string; s?: number | null; d?: unknown };
    try { m = JSON.parse(raw); } catch { return; }
    if (typeof m.s === 'number') this.seq = m.s;
    const t = Date.now();
    if (m.op === 10) {
      this.hello = true; this.lastAck = t;
      // Discord names its own heartbeat interval (about 41 s today); beat comfortably inside it, never slower than 25 s.
      const hb = Number((m.d as { heartbeat_interval?: number } | undefined)?.heartbeat_interval ?? 0);
      this.tick = hb >= 5_000 ? Math.min(TICK_MS, Math.floor(hb * 0.6)) : TICK_MS;
      // Decided at the last moment, so a member whose page asked while this was connecting is included.
      this.presence = this.noPresenceUntil <= t && this.watching(t) > 0;
      this.sendTo(ws, { op: 2, d: { token: (this.env.DISCORD_BOT_TOKEN ?? '').trim(), intents: intentsFor(this.presence), properties: { os: 'linux', browser: 'opus', device: 'opus' } } });
      return;
    }
    if (m.op === 11) { this.lastAck = t; return; }
    if (m.op === 1) { this.beat(); return; }
    // "Reconnect" and "invalid session": start again from a fresh identify, a moment later as Discord asks.
    if (m.op === 7 || m.op === 9) { this.drop(4000); this.fails++; this.retryAt = t + Math.max(3_000, backoff(this.fails)); this.saveFail(); return; }
    if (m.op !== 0) return;
    const d = (m.d ?? {}) as Record<string, unknown>;
    if (m.t === 'GUILD_CREATE' && String(d.id ?? '') === this.guild) {
      this.voice = snapshot(d as never); this.ready = true; this.afk = String(d.afk_channel_id ?? ''); this.syncSoon(200); this.chans.clear();
      for (const c of Array.isArray(d.channels) ? (d.channels as RawChannel[]) : []) { const f = channelFact(c, this.guild); if (f) this.chans.set(String(c.id), f); }
      this.since = t; this.lastAck = t;
      if (this.fatal) this.clearFail();
      if (this.presence) {
        // The opening picture lists everyone who is not offline. Only the watched are kept; a watched member missing from it is offline.
        this.facts.clear();
        for (const p of Array.isArray(d.presences) ? d.presences : []) this.keep(p, t);
        for (const id of this.watch.keys()) if (!this.facts.has(id)) this.facts.set(id, { id, app: null, live: false, at: t });
      }
      this.notify(null);
    } else if (m.t === 'PRESENCE_UPDATE' && String(d.guild_id ?? '') === this.guild) {
      if (this.ready && this.presence) this.keep(d, t);
    } else if (m.t === 'GUILD_MEMBERS_CHUNK' && String(d.guild_id ?? '') === this.guild) {
      if (!this.ready || !this.presence) return;
      const seen = new Set<string>();
      for (const p of Array.isArray(d.presences) ? d.presences : []) { const f = studioFact(p); if (f) seen.add(f.id); this.keep(p, t); }
      // Asked about and no presence came back (offline, or not in the server): that is an answer too.
      const asked = [...(Array.isArray(d.members) ? d.members : []).map((x) => String((x as { user?: { id?: unknown } })?.user?.id ?? '')), ...(Array.isArray(d.not_found) ? d.not_found.map(String) : [])];
      for (const id of asked) if (!seen.has(id) && (this.watch.get(id) ?? 0) > t) this.facts.set(id, { id, app: null, live: false, at: t });
    } else if (m.t === 'VOICE_STATE_UPDATE' && String(d.guild_id ?? '') === this.guild) {
      if (this.ready) { const hit = applyVoice(this.voice, d as RawVoice); if (hit.length) { this.notify(hit); this.syncSoon(); } }
    } else if ((m.t === 'CHANNEL_CREATE' || m.t === 'CHANNEL_UPDATE') && String(d.guild_id ?? '') === this.guild) {
      // Someone renamed, resized or locked a room in Discord itself (or this is the echo of what Opus just did).
      const id = String(d.id ?? ''), f = channelFact(d as RawChannel, this.guild);
      if (f && !sameFact(this.chans.get(id), f)) { this.chans.set(id, f); this.notify([id]); this.syncSoon(); }
    } else if (m.t === 'GUILD_UPDATE' && String(d.id ?? '') === this.guild) {
      this.afk = String(d.afk_channel_id ?? '');
    } else if (m.t === 'CHANNEL_DELETE' && String(d.guild_id ?? '') === this.guild) {
      const id = String(d.id ?? '');
      if (this.chans.delete(id)) { this.gone.add(id); if (this.gone.size > 200) this.gone = new Set([...this.gone].slice(-100)); this.notify([id]); this.syncSoon(300); }
    } else if (m.t === 'GUILD_DELETE' && String(d.id ?? '') === this.guild) {
      this.ready = false; this.voice.clear(); this.notify(null);
    }
  }

  private onClose(ws: Out, code: number) {
    if (ws !== this.ws) return;
    this.ws = null; this.hello = false; this.ready = false;
    const t = Date.now();
    // Presence asked for and refused: remember that, and go back to voice only at once. The call list must never pay for this.
    if (code === INTENT_REFUSED && this.presence) {
      this.presence = false; this.facts.clear();
      this.noPresenceUntil = t + (gatewayUrl(this.env.DISCORD_API_MOCK) === GATEWAY_URL ? NO_PRESENCE_MS : 120_000);
      void this.ctx.storage.put('gw:nop', this.noPresenceUntil);
      console.error('gateway: presence intent refused');
      this.retryAt = t; this.notify(null);
      return;
    }
    if (FATAL_CLOSE[code]) { this.fatal = FATAL_CLOSE[code]; this.fatalAt = t; console.error('gateway refused', code); }
    else { this.fails++; this.retryAt = t + backoff(this.fails); }
    this.saveFail();
    this.notify(null);
  }

  private beat() { if (this.ws) this.sendTo(this.ws, { op: 1, d: this.seq }); }
  private sendTo(ws: Out, o: unknown) { try { ws.send(JSON.stringify(o)); } catch { this.onClose(ws, 0); } }
  private drop(code: number) {
    const ws = this.ws;
    this.ws = null; this.hello = false; this.ready = false; this.facts.clear();
    if (ws) try { ws.close(code, 'bye'); } catch { /* already closed */ }
  }

  /** Tell the open Session pages of these channels (null = every page) that their list changed. No data: they ask the API. */
  private notify(channels: string[] | null) {
    const socks = channels ? channels.flatMap((c) => this.ctx.getWebSockets('c:' + c)) : this.ctx.getWebSockets();
    for (const s of socks) try { s.send('v'); } catch { /* gone */ }
  }

  private subscribe(req: Request, channel: string): Response {
    if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    if (!ID.test(channel) && channel !== HOME) return new Response('Not found', { status: 404 });
    const tag = channel === HOME ? HOME : 'c:' + channel, mine = this.ctx.getWebSockets(tag);
    for (const old of mine.slice(0, Math.max(0, mine.length - (channel === HOME ? 2000 : SUBS_PER_CHANNEL) + 1))) try { old.close(4000, 'Too many'); } catch { /* gone */ }
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1], [tag]);
    pair[1].serializeAttachment({ gw: 1 });
    return new Response(null, { status: 101, webSocket: pair[0] } as ResponseInit);
  }
}
