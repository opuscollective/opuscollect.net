/**
 * Voice rooms: the rules both sides share (the room in the Worker, the page in the browser). Pure, so they are tested
 * (tests/voice.test.ts). Costs are data sent from Cloudflare to listeners, so every limit here is a cost limit too.
 */

/** People in one room, the host included. A room is a conversation, not a broadcast. */
export const VOICE_CAP = 12;
/** A room nobody is in closes after this long (long enough to survive a reload or a dropped signal). */
export const EMPTY_CLOSE_MS = 2 * 60_000;
/** No room runs longer than this without being opened again. */
export const MAX_ROOM_MS = 8 * 3_600_000;
/** A voice at this rate is clear speech; silence sends next to nothing (see `withDtx`). */
export const MIC_BITRATE = 32_000;
/** One shared screen: readable, not cinematic. */
export const SCREEN = { width: 1280, height: 720, fps: 8, bitrate: 500_000, audioBitrate: 96_000 };
export const TITLE_MAX = 60;

/** What everyone in the room knows about each person. Media ids never leave the room. */
export interface VoicePeer { uid: string; handle: string; name: string; photo: string | null; host: boolean; muted: boolean; mic: boolean; sharing: boolean }

/** One published track, as the room keeps it: whose it is, what it is, and where it lives on the media service. */
export interface Publication { uid: string; kind: 'mic' | 'screen' | 'screen-audio'; sid: string; track: string }
export const pubKey = (p: Pick<Publication, 'sid' | 'track'>) => `${p.sid}/${p.track}`;

/** The tracks a listener still needs: everyone else's, minus the ones they already receive. */
export function wanted(all: Publication[], me: string, got: string[]): Publication[] {
  const have = new Set(got);
  return all.filter((p) => p.uid !== me && !have.has(pubKey(p)));
}

/** Only one person shares at a time: free when nobody is, or when it is already yours. */
export const canShare = (sharer: string | null, uid: string) => sharer === null || sharer === uid;

/**
 * Asks the browser to send nothing while the microphone is silent (Opus DTX), which is most of any conversation.
 * Applied to the description the media service answers with, before the browser reads it.
 */
export function withDtx(sdp: string): string {
  return sdp.replace(/^(a=fmtp:\d+ (?!.*usedtx=1).*useinbandfec=1[^\r\n]*)/gm, '$1;usedtx=1');
}

/** A room's name: one line, trimmed. */
export const cleanTitle = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX) : '');
