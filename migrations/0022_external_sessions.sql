-- Live sessions on the map (Bogo 2026-12-01): sessions that happen somewhere else for now (his Discord's voice and
-- stage events) are fed into Opus automatically and shown as "Live now" in World. One row per outside event, kept
-- in step by the feed (src/server/discord.ts). `place_id` NULL = worldwide ("Global"). `metro_id` is stored so the
-- map can count live sessions per city with one indexed GROUP BY, however many there are.
-- Additive: one new table, nothing existing changes. Apply to the PREVIEW D1 only with Bogo's OK; production needs a separate OK.
CREATE TABLE external_sessions (
  id          TEXT PRIMARY KEY,
  source      TEXT NOT NULL,              -- 'discord'
  source_id   TEXT NOT NULL,              -- the event's id at the source
  feed_id     TEXT,                       -- the connected server it came from (discord_servers.guild_id)
  title       TEXT NOT NULL,
  note        TEXT NOT NULL DEFAULT '',
  image_url   TEXT,
  host_name   TEXT NOT NULL DEFAULT '',   -- who runs it there, e.g. the Discord server's name
  join_url    TEXT NOT NULL,
  place_id    TEXT,                       -- NULL = Global
  metro_id    TEXT,
  start_at    INTEGER NOT NULL,
  end_at      INTEGER,
  status      TEXT NOT NULL CHECK (status IN ('scheduled', 'live', 'ended', 'canceled')),
  people      INTEGER NOT NULL DEFAULT 0, -- the source's own count (Discord: members who marked Interested)
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  UNIQUE (source, source_id)
);
CREATE INDEX external_sessions_live ON external_sessions (status, metro_id);
CREATE INDEX external_sessions_upcoming ON external_sessions (status, start_at);
CREATE INDEX external_sessions_feed ON external_sessions (source, feed_id, status);

-- Discord servers connected to Opus (Bogo 2026-12-02: any server owner can connect their server, not only Opus's own).
-- A member adds the Opus bot to a server they manage; Discord itself confirms which server. That server's events
-- then show in World under the member. `place_id` NULL = its sessions are worldwide.
CREATE TABLE discord_servers (
  guild_id       TEXT PRIMARY KEY,
  owner_user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name           TEXT NOT NULL DEFAULT '',
  place_id       TEXT,
  metro_id       TEXT,
  synced_at      INTEGER NOT NULL DEFAULT 0,
  fails          INTEGER NOT NULL DEFAULT 0,  -- looks in a row that Discord refused (the bot was removed)
  created_at     INTEGER NOT NULL
);
CREATE INDEX discord_servers_owner ON discord_servers (owner_user_id);
CREATE INDEX discord_servers_due ON discord_servers (synced_at);

-- The same count for Opus's own sessions: which are running right now, without reading every row.
CREATE INDEX open_sessions_running ON open_sessions (status, start_at, end_at);
