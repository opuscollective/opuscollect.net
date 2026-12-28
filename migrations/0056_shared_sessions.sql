-- One Sessions system for Opus and Discord (Bogo 2026-12-28, "Sessions & Discord Integration").
-- Additive only: seven new tables, nothing existing is changed or rebuilt. The code checks for them (sharedReady in
-- src/server/rooms.ts), so it is safe on a database this has not reached: rooms then stay in KV as before and
-- Sessions started in Discord by someone without an Opus account are not listed.
--
-- Going back: the tables may simply be left. Rooms made after this live only here, so end live Sessions first.

-- Which Opus account holds which Discord account. The primary key and the unique column ARE the rule "one Discord
-- identity, one Opus account": two claims at the same moment cannot both succeed.
CREATE TABLE discord_links (
  discord_id TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  linked_at  INTEGER NOT NULL
);

-- The Discord room of a Session: the one place that says which channel belongs to which Session. `data` is the
-- room's own notes (Room in src/server/discord-link.ts); `rev` goes up with every change, so two changes at once
-- never overwrite each other. A closed room keeps its row: guild, channel and origin stay known.
CREATE TABLE session_rooms (
  session_id TEXT PRIMARY KEY,
  guild_id   TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  origin     TEXT NOT NULL CHECK (origin IN ('opus', 'discord')),
  data       TEXT NOT NULL CHECK (json_valid(data)),
  until_at   INTEGER NOT NULL,
  from_at    INTEGER,
  locked     INTEGER NOT NULL DEFAULT 0,
  rev        INTEGER NOT NULL DEFAULT 1,
  synced_at  INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  closed_at  INTEGER
);
-- One open Session per channel, however many times Discord repeats itself.
CREATE UNIQUE INDEX session_rooms_open_channel ON session_rooms (channel_id) WHERE closed_at IS NULL;
CREATE INDEX session_rooms_open ON session_rooms (until_at) WHERE closed_at IS NULL;

-- A Session whose host has no Opus account: they started it in Discord. Ids share one space with open_sessions, so
-- when that person connects an account the Session moves there under the same id. Capacity counts everyone in the
-- call, the host included; 0 = Discord has no limit on it.
CREATE TABLE discord_sessions (
  id              TEXT PRIMARY KEY,
  title           TEXT NOT NULL,
  host_discord_id TEXT NOT NULL,
  capacity        INTEGER NOT NULL DEFAULT 0,
  started_at      INTEGER NOT NULL,
  ended_at        INTEGER,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);
CREATE INDEX discord_sessions_live ON discord_sessions (started_at) WHERE ended_at IS NULL;

-- What Discord shows for someone in a Session who has no Opus account: name and picture, nothing else. Not a
-- profile, not searchable, never listed; cleared when nobody has seen them in a Session for a year.
CREATE TABLE discord_people (
  discord_id TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  avatar     TEXT,
  -- The address of their picture on Opus (/api/sessions/face/<face>): random, so it never says who they are on Discord.
  face       TEXT NOT NULL UNIQUE,
  updated_at INTEGER NOT NULL
);

-- Who was in a Session's call. `user_id` is the Opus account that held that Discord identity at the time, or the
-- first one to connect it afterwards; it is never moved from one account to another.
CREATE TABLE session_people (
  session_id TEXT NOT NULL,
  discord_id TEXT NOT NULL,
  user_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
  first_at   INTEGER NOT NULL,
  last_at    INTEGER NOT NULL,
  left_at    INTEGER,
  -- 1 = this member's place in the Session came from walking into its open room. It goes when they walk out.
  walked     INTEGER NOT NULL DEFAULT 0,
  -- What the host's screen calls them when it asks for something about them: random, never their Discord id.
  key        TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (session_id, discord_id)
);
CREATE INDEX session_people_user ON session_people (user_id, last_at);
CREATE INDEX session_people_discord ON session_people (discord_id) WHERE user_id IS NULL;

-- What an admin chose for the server: which categories hold Sessions, and which channels never do.
CREATE TABLE discord_scope (
  guild_id   TEXT PRIMARY KEY,
  categories TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(categories)),
  skip       TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(skip)),
  updated_by TEXT,
  updated_at INTEGER NOT NULL
);

-- What was carried over from KV, once: 'links' and 'rooms'. From then on the tables above are the only word.
CREATE TABLE discord_moved (
  what TEXT PRIMARY KEY,
  at   INTEGER NOT NULL
);
