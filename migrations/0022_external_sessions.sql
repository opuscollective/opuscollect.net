-- Live sessions on the map (Bogo 2026-12-01): sessions that happen somewhere else for now (his Discord's voice and
-- stage events) are fed into Opus automatically and shown as "Live now" in World. One row per outside event, kept
-- in step by the feed (src/server/discord.ts). `place_id` NULL = worldwide ("Global"). `metro_id` is stored so the
-- map can count live sessions per city with one indexed GROUP BY, however many there are.
-- Additive: one new table, nothing existing changes. Apply to the PREVIEW D1 only with Bogo's OK; production needs a separate OK.
CREATE TABLE external_sessions (
  id          TEXT PRIMARY KEY,
  source      TEXT NOT NULL,              -- 'discord'
  source_id   TEXT NOT NULL,              -- the event's id at the source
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

-- The same count for Opus's own sessions: which are running right now, without reading every row.
CREATE INDEX open_sessions_running ON open_sessions (status, start_at, end_at);
