-- Voice rooms (Bogo 2026-12-02): voice hosted on Opus itself, so sessions don't depend on Discord. One row per room.
-- The room's live state (who is in it, who shares their screen) lives in the room's Durable Object; this row is what
-- the rest of Opus reads: is it open, how many people are in it, and which city's Live pin counts it.
-- `visibility`: 'public' = listed and on the map while people are in it; 'invite' = by link only, never listed;
-- 'session' = the voice room of an Opus session, open to that session's host and accepted people only.
-- `metro_id` is stored so the map counts rooms per city with one indexed GROUP BY (NULL = worldwide).
-- Additive: one new table, nothing existing changes. Apply to the PREVIEW D1 only with Bogo's OK; production needs a separate OK.
CREATE TABLE voice_rooms (
  id             TEXT PRIMARY KEY,
  host_user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title          TEXT NOT NULL,
  visibility     TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'invite', 'session')),
  session_id     TEXT,                        -- open_sessions.id when the room belongs to a session
  demo_id        TEXT,                        -- the demo it was opened from, when there is one
  place_id       TEXT,
  metro_id       TEXT,
  status         TEXT NOT NULL DEFAULT 'live' CHECK (status IN ('live', 'ended')),
  people         INTEGER NOT NULL DEFAULT 0,  -- in the room right now, kept by the room itself
  peak           INTEGER NOT NULL DEFAULT 0,
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL,            -- the room's last sign of life
  ended_at       INTEGER
);
CREATE INDEX voice_rooms_live ON voice_rooms (status, visibility, metro_id);
CREATE INDEX voice_rooms_host ON voice_rooms (host_user_id, status);
CREATE INDEX voice_rooms_session ON voice_rooms (session_id);
