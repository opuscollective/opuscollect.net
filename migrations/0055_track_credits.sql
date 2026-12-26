-- Credits per song (docs/credits.md). Adds only; nothing that exists is changed, moved or removed.
-- What a source says about one recording. ISRC is the recording's own code: the surest way to find its credits elsewhere.
ALTER TABLE release_tracks ADD COLUMN isrc TEXT;
ALTER TABLE release_tracks ADD COLUMN duration_ms INTEGER;

-- Where a credit came from (NULL = a person on Opus wrote it) and who it is there, so the same person can be found again later.
ALTER TABLE release_credits ADD COLUMN source TEXT;
ALTER TABLE release_credits ADD COLUMN source_id TEXT;
-- "Guitar" for an instrumentalist.
ALTER TABLE release_credits ADD COLUMN detail TEXT NOT NULL DEFAULT '';
-- The name this credit was written under before it was linked to a member. If they say it isn't them, the name goes back.
ALTER TABLE release_credits ADD COLUMN was_name TEXT;

-- Somebody telling the release's owner that a credit is wrong.
CREATE TABLE credit_corrections (
  id          TEXT PRIMARY KEY,
  release_id  TEXT NOT NULL REFERENCES releases(id) ON DELETE CASCADE,
  track_id    TEXT REFERENCES release_tracks(id) ON DELETE SET NULL,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body        TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'dismissed')),
  created_at  INTEGER NOT NULL,
  answered_at INTEGER
);
CREATE INDEX credit_corrections_release ON credit_corrections(release_id, status);
