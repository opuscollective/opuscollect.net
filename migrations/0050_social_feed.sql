-- The Opus feed (Bogo 2026-12-21: "Make Home the primary social feed"): following, likes, comments, saves, audio on a
-- post and one attachment by reference. Builds on posts / post_media (0020). Additive: four new tables and new columns
-- on posts; nothing existing changes meaning. Everything reads `socialReady`, so the site is safe before this is applied.
-- Apply to the PREVIEW D1 only; production needs Bogo's OK.

-- Follow: one-way, no acceptance. Independent of connections (mutual, accepted) and of who may message whom.
CREATE TABLE follows (
  follower_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  followee_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   INTEGER NOT NULL,
  PRIMARY KEY (follower_id, followee_id)
);
CREATE INDEX follows_followee ON follows (followee_id, created_at);

CREATE TABLE post_likes (
  post_id     TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX post_likes_user ON post_likes (user_id, created_at);

CREATE TABLE post_saves (
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  post_id     TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (user_id, post_id)
);
CREATE INDEX post_saves_user ON post_saves (user_id, created_at);

-- Plain text, one level of replies (parent_id is a top-level comment on the same post).
CREATE TABLE post_comments (
  id          TEXT PRIMARY KEY,
  post_id     TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_id   TEXT REFERENCES post_comments(id) ON DELETE CASCADE,
  body        TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'removed')),
  created_at  INTEGER NOT NULL
);
CREATE INDEX post_comments_post ON post_comments (post_id, status, created_at);
CREATE INDEX post_comments_user ON post_comments (user_id, created_at);

-- One audio file on a post (R2 key po/<post>/audio-<random>.<ext>, served only by the Worker), measured in the browser.
ALTER TABLE posts ADD COLUMN audio_key TEXT;
ALTER TABLE posts ADD COLUMN audio_mime TEXT;
ALTER TABLE posts ADD COLUMN audio_bytes INTEGER;
ALTER TABLE posts ADD COLUMN audio_ms INTEGER;
ALTER TABLE posts ADD COLUMN audio_peaks TEXT;
ALTER TABLE posts ADD COLUMN audio_title TEXT;
-- One thing shared by reference: 'sound' (demos.id, public only) or 'release' (releases.id, published only).
ALTER TABLE posts ADD COLUMN ref_kind TEXT;
ALTER TABLE posts ADD COLUMN ref_id TEXT;
-- Stored counts, kept in step by the same statement batch that adds or removes the row, so a feed page never counts.
ALTER TABLE posts ADD COLUMN like_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE posts ADD COLUMN comment_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE posts ADD COLUMN repost_count INTEGER NOT NULL DEFAULT 0;
UPDATE posts SET repost_count = (SELECT COUNT(*) FROM posts r WHERE r.repost_post = posts.id AND r.status = 'visible');

-- Reading one person's posts and the newest posts by cursor (created_at, id).
CREATE INDEX posts_by_user ON posts (user_id, status, created_at, id);
CREATE INDEX posts_newest ON posts (status, on_feed, created_at, id);

-- Taking a repost, a save or a reply away must not read the whole table.
CREATE INDEX IF NOT EXISTS posts_repost_of ON posts(repost_post);
CREATE INDEX IF NOT EXISTS post_saves_post ON post_saves(post_id);
CREATE INDEX IF NOT EXISTS post_comments_parent ON post_comments(parent_id);

-- A post the product makes for a member when something happens elsewhere on Opus (a release goes out, a Session opens):
-- the name of what happened (src/lib/activity.ts). NULL = the member wrote it. Said once per member and thing.
ALTER TABLE posts ADD COLUMN activity TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS posts_activity_once ON posts (user_id, activity, ref_kind, ref_id) WHERE activity IS NOT NULL;
