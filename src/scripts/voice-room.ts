/**
 * A voice room in the browser (see src/server/voice-room.ts for the other half).
 * One WebSocket to the room (who is here, and every change to the media), one connection to Cloudflare Realtime for
 * the sound itself: it sends this person's microphone and receives everyone else's. Changes to that connection are
 * made strictly one at a time (`queue`), because a media connection can only negotiate one change at once.
 * Costs follow what listeners receive, so the microphone is capped, silence sends nothing, and the one shared
 * screen is modest (limits in src/lib/voice.ts).
 */
import { MIC_BITRATE, SCREEN, withDtx, type VoicePeer } from '@/lib/voice';

type Reply = { error?: string; sdp?: string; need?: boolean; tracks?: { mid: string; uid: string; kind: 'mic' | 'screen' | 'screen-audio' }[] };
export interface VoiceView {
  /** 'idle' before joining; 'in' while connected; the rest are ends. */
  state(s: 'joining' | 'in' | 'retry' | 'full' | 'kicked' | 'ended' | 'moved' | 'left' | 'lost', note?: string): void;
  peers(list: VoicePeer[], me: string, host: boolean): void;
  speaking(uids: Set<string>): void;
  /** The shared screen: a stream to show (someone else's or your own preview), or null when nobody shares. */
  screen(stream: MediaStream | null, by: VoicePeer | null): void;
  mic(on: boolean, muted: boolean): void;
  note(text: string): void;
}

export function voiceRoom(roomId: string, view: VoiceView) {
  let ws: WebSocket | null = null, pc: RTCPeerConnection | null = null;
  let me = '', host = false, peers: VoicePeer[] = [], left = false, tries = 0, rid = 0, muted = false;
  let mic: MediaStreamTrack | null = null, micAsked = false;
  let queue: Promise<unknown> = Promise.resolve();
  const waiting = new Map<number, (r: Reply) => void>();
  /** What each received track is, by its slot on this connection. */
  const slots = new Map<string, { uid: string; kind: 'mic' | 'screen' | 'screen-audio' }>();
  const screens = new Map<string, MediaStream>();
  // Every voice plays through one element started by the Join tap, so phones never block a late arrival.
  const mix = new MediaStream();
  const out = new Audio(); out.autoplay = true; out.srcObject = mix;
  let share: { video: RTCRtpSender; audio: RTCRtpSender; stream: MediaStream | null } | null = null;
  let pullTimer = 0, levelTimer = 0;
  let actx: AudioContext | null = null;
  const meters = new Map<string, { uid: string; an: AnalyserNode; src: MediaStreamAudioSourceNode }>();

  const send = (o: object) => { if (ws?.readyState === 1) ws.send(JSON.stringify(o)); };
  const ask = (o: object) => new Promise<Reply>((res, rej) => {
    const id = ++rid;
    const timer = setTimeout(() => { waiting.delete(id); rej(new Error('That took too long. Try again.')); }, 15_000);
    waiting.set(id, (r) => { clearTimeout(timer); if (r.error) rej(new Error(r.error)); else res(r); });
    send({ ...o, rid: id });
  });
  const enqueue = <T>(job: () => Promise<T>) => { const p = queue.then(job); queue = p.catch(() => undefined); return p; };
  /** Network paths are gathered before a description is sent; bounded, so a slow network can't hang the room. */
  const gathered = (c: RTCPeerConnection) => new Promise<void>((res) => {
    if (c.iceGatheringState === 'complete') return res();
    const done = () => { c.removeEventListener('icegatheringstatechange', check); res(); };
    const check = () => { if (c.iceGatheringState === 'complete') done(); };
    c.addEventListener('icegatheringstatechange', check);
    setTimeout(done, 1500);
  });
  const cap = (s: RTCRtpSender, maxBitrate: number, maxFramerate?: number) => {
    const p = s.getParameters();
    p.encodings = [{ ...(p.encodings?.[0] ?? {}), maxBitrate, ...(maxFramerate ? { maxFramerate } : {}) }];
    return s.setParameters(p).catch(() => undefined);
  };

  function meter(key: string, uid: string, track: MediaStreamTrack) {
    try {
      actx ??= new AudioContext();
      const src = actx.createMediaStreamSource(new MediaStream([track])), an = actx.createAnalyser();
      an.fftSize = 256; src.connect(an);
      meters.get(key)?.src.disconnect();
      meters.set(key, { uid, an, src });
    } catch { /* the ring is a nicety */ }
  }
  function levels() {
    const buf = new Uint8Array(128), on = new Set<string>();
    for (const m of meters.values()) {
      m.an.getByteTimeDomainData(buf);
      let peak = 0;
      for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
      if (peak > 10 && !(m.uid === me && muted)) on.add(m.uid);
    }
    view.speaking(on);
  }

  function paintScreen() {
    const by = peers.find((p) => p.sharing) ?? null;
    if (!by) return view.screen(null, null);
    view.screen(by.uid === me ? share?.stream ?? null : screens.get(by.uid) ?? null, by);
  }

  async function publishMic(c: RTCPeerConnection) {
    if (!mic) return;
    const tr = c.addTransceiver(mic, { direction: 'sendonly' });
    await c.setLocalDescription(await c.createOffer());
    await gathered(c);
    const r = await ask({ t: 'publish', sdp: c.localDescription!.sdp, mid: tr.mid });
    await c.setRemoteDescription({ type: 'answer', sdp: withDtx(r.sdp ?? '') });
    await cap(tr.sender, MIC_BITRATE);
    meter('me', me, mic);
  }
  /** Asks the room for every track this connection doesn't receive yet, and answers what comes back. */
  async function pull(c: RTCPeerConnection) {
    const r = await ask({ t: 'pull' });
    for (const t of r.tracks ?? []) slots.set(t.mid, { uid: t.uid, kind: t.kind });
    if (!r.sdp) return;
    await c.setRemoteDescription({ type: 'offer', sdp: r.sdp });
    await c.setLocalDescription(await c.createAnswer());
    await gathered(c);
    await ask({ t: 'answer', sdp: c.localDescription!.sdp });
  }
  const pullSoon = () => { clearTimeout(pullTimer); pullTimer = window.setTimeout(() => { const c = pc; if (c) void enqueue(() => pull(c)).catch((e) => view.note((e as Error).message)); }, 150); };

  function connect(ice: RTCIceServer[]) {
    const c = pc = new RTCPeerConnection({ iceServers: ice, bundlePolicy: 'max-bundle' });
    c.addEventListener('track', (e) => {
      const slot = e.transceiver.mid ? slots.get(e.transceiver.mid) : null;
      if (!slot) return;
      if (slot.kind === 'screen') { screens.set(slot.uid, new MediaStream([e.track])); paintScreen(); return; }
      mix.addTrack(e.track);
      void out.play().catch(() => undefined);
      if (slot.kind === 'mic') meter(e.transceiver.mid!, slot.uid, e.track);
    });
    c.addEventListener('connectionstatechange', () => { if (c === pc && c.connectionState === 'failed') ws?.close(4001, 'media'); });
    void enqueue(async () => {
      if (!micAsked) {
        micAsked = true;
        try { mic = (await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })).getAudioTracks()[0] ?? null; }
        catch { view.note('Your microphone is off, so you’re listening only. Allow it in your browser to talk.'); }
      }
      if (mic) { mic.enabled = !muted; await publishMic(c); }
      view.mic(!!mic, muted);
      await pull(c);
    }).catch((e) => view.note((e as Error).message));
  }

  function teardown() {
    clearTimeout(pullTimer);
    for (const m of meters.values()) m.src.disconnect();
    meters.clear(); slots.clear(); screens.clear();
    for (const t of mix.getTracks()) mix.removeTrack(t);
    for (const [, w] of waiting) w({ error: 'The connection dropped.' });
    waiting.clear();
    if (share) { share.stream?.getTracks().forEach((t) => t.stop()); share = null; }
    pc?.close(); pc = null;
    queue = Promise.resolve();
  }

  function open() {
    view.state(tries ? 'retry' : 'joining');
    const s = ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/voice/socket?id=${encodeURIComponent(roomId)}`);
    let end: 'full' | 'kicked' | 'ended' | 'moved' | null = null;
    s.addEventListener('message', (e) => {
      if (s !== ws || typeof e.data !== 'string' || e.data === 'pong') return;
      let m: { t: string; [k: string]: unknown };
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'hello') {
        const h = m as unknown as { me: { uid: string; host: boolean }; peers: VoicePeer[]; ice: RTCIceServer[] };
        me = h.me.uid; host = h.me.host; peers = h.peers; tries = 0;
        view.state('in'); view.peers(peers, me, host);
        connect(h.ice);
      } else if (m.t === 'peers') {
        peers = m.peers as VoicePeer[];
        const here = new Set(peers.map((p) => p.uid));
        for (const [k, v] of meters) if (k !== 'me' && !here.has(v.uid)) { v.src.disconnect(); meters.delete(k); }
        for (const uid of screens.keys()) if (!here.has(uid)) screens.delete(uid);
        view.peers(peers, me, host); paintScreen(); pullSoon();
      } else if (m.t === 'r') {
        const w = waiting.get(m.rid as number);
        if (w) { waiting.delete(m.rid as number); w(m as Reply); }
      } else if (m.t === 'full' || m.t === 'kicked' || m.t === 'ended' || m.t === 'moved') end = m.t;
    });
    s.addEventListener('close', () => {
      if (s !== ws) return;
      teardown();
      if (left) return view.state('left');
      if (end) { left = true; stopMic(); return view.state(end); }
      if (++tries > 4) { left = true; stopMic(); return view.state('lost'); }
      view.state('retry');
      setTimeout(() => { if (!left) open(); }, 800 * 2 ** (tries - 1));
    });
  }
  const ping = setInterval(() => { if (ws?.readyState === 1) ws.send('ping'); }, 25_000);
  const stopMic = () => { mic?.stop(); mic = null; clearInterval(levelTimer); clearInterval(ping); void actx?.close().catch(() => undefined); actx = null; };

  return {
    /** Called from the Join tap, so sound is allowed to play. */
    join() {
      void out.play().catch(() => undefined);
      levelTimer = window.setInterval(levels, 200);
      open();
    },
    leave() { left = true; ws?.close(1000, 'left'); teardown(); stopMic(); view.state('left'); },
    toggleMute() {
      muted = !muted;
      if (mic) mic.enabled = !muted;
      send({ t: 'mute', on: muted });
      view.mic(!!mic, muted);
    },
    canShare: () => typeof navigator.mediaDevices?.getDisplayMedia === 'function',
    isSharing: () => !!share?.stream,
    /** Shares this screen, if nobody else is. The picker comes first, so the turn is only taken by someone ready to use it. */
    async shareScreen() {
      const c = pc;
      if (!c || share?.stream) return;
      if (peers.some((p) => p.sharing && p.uid !== me)) return view.note('Someone is already sharing their screen.');
      let stream: MediaStream;
      try { stream = await navigator.mediaDevices.getDisplayMedia({ video: { width: { max: SCREEN.width }, height: { max: SCREEN.height }, frameRate: { max: SCREEN.fps } }, audio: true }); }
      catch { return; }
      const v = stream.getVideoTracks()[0], a = stream.getAudioTracks()[0] ?? null;
      if (!v) return;
      v.contentHint = 'detail';
      try {
        await enqueue(async () => {
          const r = await ask({ t: 'share' });
          if (r.need || !share) {
            const tv = c.addTransceiver(v, { direction: 'sendonly' }), ta = c.addTransceiver(a ?? 'audio', { direction: 'sendonly' });
            await c.setLocalDescription(await c.createOffer());
            await gathered(c);
            const p = await ask({ t: 'share', sdp: c.localDescription!.sdp, video: tv.mid, audio: ta.mid });
            await c.setRemoteDescription({ type: 'answer', sdp: p.sdp ?? '' });
            share = { video: tv.sender, audio: ta.sender, stream };
          } else {
            await share.video.replaceTrack(v); await share.audio.replaceTrack(a);
            share.stream = stream;
          }
          await cap(share.video, SCREEN.bitrate, SCREEN.fps);
          if (a) await cap(share.audio, SCREEN.audioBitrate);
        });
        v.addEventListener('ended', () => this.stopShare());
        paintScreen();
      } catch (e) {
        stream.getTracks().forEach((t) => t.stop());
        send({ t: 'unshare' });
        view.note((e as Error).message);
      }
    },
    stopShare() {
      if (!share?.stream) return;
      share.stream.getTracks().forEach((t) => t.stop());
      share.stream = null;
      void share.video.replaceTrack(null); void share.audio.replaceTrack(null);
      send({ t: 'unshare' });
    },
    remove(uid: string) { send({ t: 'kick', uid }); },
    end() { send({ t: 'end' }); },
  };
}
