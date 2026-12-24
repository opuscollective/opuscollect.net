-- Messages: requests from people you are not connected with, replies, reactions, unsending, and each member's own
-- view of a conversation (pinned, muted, archived, deleted for them). Additive: nothing existing changes meaning, and
-- the site works without it (src/server/messages.ts, `messagesPlus`).
-- PREVIEW and production only with Bogo's OK.

-- A conversation that began as a request: who asked, and what the other person decided.
-- request_state: NULL = an ordinary conversation, 'pending', 'accepted', 'declined'.
ALTER TABLE conversations ADD COLUMN request_by TEXT;
ALTER TABLE conversations ADD COLUMN request_state TEXT;

ALTER TABLE dm_messages ADD COLUMN reply_to INTEGER;
ALTER TABLE dm_messages ADD COLUMN deleted_at INTEGER;

CREATE TABLE IF NOT EXISTS dm_reactions (
  message_id INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  emoji TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (message_id, user_id)
);

-- One row per member and thread, only for what that member changed. thread: 'dm:<id>', 'grp:<id>', 'global',
-- or 'requests' (muted = this member does not take message requests).
CREATE TABLE IF NOT EXISTS chat_prefs (
  user_id TEXT NOT NULL,
  thread TEXT NOT NULL,
  muted INTEGER NOT NULL DEFAULT 0,
  pinned_at INTEGER,
  archived_at INTEGER,
  cleared_at INTEGER,
  PRIMARY KEY (user_id, thread)
);
CREATE INDEX IF NOT EXISTS conversations_a_last ON conversations (a_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS conversations_b_last ON conversations (b_id, last_message_at DESC);
