/** A Session as the browser receives it (built only by src/server/session-room.ts). No network or database here. */
export interface RoomFace { id: string; handle: string; name: string; photo: string | null }
export interface RoomPerson extends RoomFace {
  host: boolean; you: boolean;
  /** Discord says they are in the call right now. */
  call: boolean; muted: boolean; deaf: boolean;
  /** Muted by the host from Opus, so the host can lift it. */
  hushed: boolean;
}
/** In the call from Discord without being in the Session on Opus. The id reaches only the host. */
export interface RoomGuest { id: string; name: string; photo: string | null; /** Their Opus page, when their Discord is connected. '' = not on Opus. */ handle: string; host?: boolean; muted: boolean; /** Muted by the host from Opus (told to the host only). */ hushed: boolean }
export interface RoomView {
  id: string; href: string; title: string; note: string; lookingFor: string; when: string; startAt: number; endAt: number | null; timezone: string;
  state: 'live' | 'soon' | 'ended' | 'canceled';
  role: 'host' | 'in' | 'invited' | 'asked' | 'declined' | null; signedIn: boolean;
  /** Who runs it: a member, or someone in Discord with no Opus account (then nothing about it is changed from Opus). */
  hosted: 'opus' | 'discord';
  /** Who may come in. `locked` = closed in Discord with nobody on Opus to ask. */
  access: 'open' | 'ask' | 'private' | 'locked';
  remote: boolean; private: boolean; locked: boolean; city: string; studio: { name: string; href: string | null } | null; address: string | null;
  host: RoomFace; people: RoomPerson[]; guests: RoomGuest[];
  /** People in the Session against its size, the host included in both. A size of 0 = Discord sets no limit. */
  count: number; capacity: number;
  /** False = Discord hasn't said who is in the call yet, so nothing is claimed about it. */
  callKnown: boolean;
  asking: RoomFace[]; invited: RoomFace[];
  /** This viewer can be in its Discord room. */
  room: boolean; /** Opus made the channel, so its name and size follow the Session. */ own: boolean; noRoom: boolean; /** Invite only, but Discord wouldn't close its channel to the rest of the server. */ open: boolean;
  join: { url: string; app: string | null } | null; needs: 'connect' | 'server' | null;
  sound: { title: string; href: string } | null;
  /** Bot permissions Discord says are missing (the host only). */
  lacks: string[];
}
