-- Demos (Bogo 2026-12-01): a member posts a demo or a leftover (an audio file kept private in R2, or a link), others
-- comment on it and follow it until it is a finished product, and anyone who hears a vision in it can take it
-- straight to a session. Additive: four new tables, nothing existing changes.
-- Apply to the PREVIEW D1 only with Bogo's OK; production needs a separate OK.
CREATE TABLE demos (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title         TEXT NOT NULL,
  needs         TEXT NOT NULL DEFAULT '',   -- what it needs, in the member's words: "a hook", "a second verse"
  url           TEXT NOT NULL DEFAULT '',   -- where it plays, when it is a link
  audio_key     TEXT,                       -- R2 key under demo/, when it is an uploaded file
  audio_type    TEXT,
  audio_bytes   INTEGER,
  duration_ms   INTEGER,
  stage         TEXT NOT NULL DEFAULT 'demo' CHECK (stage IN ('demo', 'progress', 'finished')),
  finished_url  TEXT NOT NULL DEFAULT '',   -- the finished song, once there is one
  open_to_all   INTEGER NOT NULL DEFAULT 1, -- 1 = any member can open a session on it; 0 = only its owner
  status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('pending', 'open', 'removed')),  -- pending = waiting for its file
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX demos_feed ON demos (status, created_at);
CREATE INDEX demos_user ON demos (user_id, created_at);

-- Following a demo until it is finished. One row per member per demo.
CREATE TABLE demo_follows (
  demo_id     TEXT NOT NULL REFERENCES demos(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (demo_id, user_id)
);
CREATE INDEX demo_follows_user ON demo_follows (user_id, created_at);

-- Comments, and the owner's updates ("In progress", "Finished") in the same thread.
CREATE TABLE demo_notes (
  id          TEXT PRIMARY KEY,
  demo_id     TEXT NOT NULL REFERENCES demos(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL DEFAULT 'comment' CHECK (kind IN ('comment', 'update')),
  body        TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'removed')),
  created_at  INTEGER NOT NULL
);
CREATE INDEX demo_notes_demo ON demo_notes (demo_id, created_at);

-- A session opened to work on a demo ("Take it to the studio"). The session itself lives in open_sessions.
CREATE TABLE demo_sessions (
  session_id  TEXT PRIMARY KEY REFERENCES open_sessions(id) ON DELETE CASCADE,
  demo_id     TEXT NOT NULL REFERENCES demos(id) ON DELETE CASCADE,
  created_at  INTEGER NOT NULL
);
CREATE INDEX demo_sessions_demo ON demo_sessions (demo_id);
