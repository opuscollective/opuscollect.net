-- Feed posts (Bogo 2026-11-29, "a Twitter for music"): a member posts words and pictures, on their own or from a
-- session. A post made in a session lives in that session's folder; its author can put it on their feed. A repost
-- puts someone else's post or song on your feed. Songs stay in feedback_tracks. Pictures are stored in R2 under
-- po/<post>/, shrunk in the browser before upload. Additive: two new tables, nothing existing changes.
-- Apply to the PREVIEW D1 only with Bogo's OK; production needs a separate OK.
CREATE TABLE posts (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body          TEXT NOT NULL DEFAULT '',
  session_id    TEXT,                               -- open_sessions.id when the post belongs to a session's folder
  on_feed       INTEGER NOT NULL DEFAULT 1,         -- 0 = only in the session's folder
  repost_post   TEXT REFERENCES posts(id) ON DELETE CASCADE,
  repost_track  TEXT,                               -- feedback_tracks.id
  status        TEXT NOT NULL DEFAULT 'visible' CHECK (status IN ('draft', 'visible', 'removed')),
  created_at    INTEGER NOT NULL
);
CREATE INDEX posts_feed ON posts (status, on_feed, created_at);
CREATE INDEX posts_user ON posts (user_id, created_at);
CREATE INDEX posts_session ON posts (session_id, created_at);
-- One repost per member per thing.
CREATE UNIQUE INDEX posts_repost_post ON posts (user_id, repost_post) WHERE repost_post IS NOT NULL;
CREATE UNIQUE INDEX posts_repost_track ON posts (user_id, repost_track) WHERE repost_track IS NOT NULL;

CREATE TABLE post_media (
  id        TEXT PRIMARY KEY,
  post_id   TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  key       TEXT NOT NULL,                          -- R2 key, po/<post>/pic-<random>.jpg
  position  INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX post_media_post ON post_media (post_id, position);
