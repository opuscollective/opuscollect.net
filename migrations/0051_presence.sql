-- 0051: a member's own presence (Bogo 2026-12-23, "Online"). One row per member, written only by that member.
-- * kind / text / status_until: the creative status they chose ("recording", "available", "custom" + their words).
--   It always ends by itself; a row past status_until says nothing.
-- * share_listening: opt-in (0 by default). listen_post / listen_until: the post whose sound they are playing in
--   Opus's own player, kept by reference only and re-read through the post's visibility rule for every viewer.
-- * invisible: "Show when I'm online" turned off (1) or on (0) since this table exists; NULL = as before, in the
--   shared status:v1 document. A row of their own, so nobody else's save can ever undo it.
-- Online itself (sessions.last_seen_at), the Online opt-out and the Session audience are unchanged and live where
-- they were. Additive: nothing existing is altered. The code checks the table exists (presenceReady), so it is safe
-- to deploy before this reaches a database; until then nobody can set a status.
CREATE TABLE IF NOT EXISTS member_presence (
  user_id TEXT PRIMARY KEY,
  kind TEXT,
  text TEXT NOT NULL DEFAULT '',
  status_at INTEGER,
  status_until INTEGER,
  share_listening INTEGER NOT NULL DEFAULT 0,
  listen_post TEXT,
  listen_until INTEGER,
  invisible INTEGER,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS member_presence_until ON member_presence (status_until);
