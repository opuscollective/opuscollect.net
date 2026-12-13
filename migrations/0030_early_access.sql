-- Early access foundations (2026-12-12): one notification system for every feature, reports on any content,
-- invite-only registration, privacy-conscious product events, and member feedback.
-- Safe on a database with data: notifications are copied across; nothing else is altered.
-- Rollback: the new tables can be dropped; notifications keeps working with the extra column and no CHECK.

-- 1. Notifications: any kind (wording lives in src/lib/notice.ts) plus a small JSON payload (title, href).
CREATE TABLE notifications_v2 (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL,
  actor_id    TEXT REFERENCES users(id) ON DELETE CASCADE,
  ref_id      TEXT,
  data        TEXT NOT NULL DEFAULT '{}',
  created_at  INTEGER NOT NULL,
  read_at     INTEGER
);
INSERT INTO notifications_v2 (id, user_id, kind, actor_id, ref_id, created_at, read_at)
  SELECT id, user_id, kind, actor_id, ref_id, created_at, read_at FROM notifications;
DROP TABLE notifications;
ALTER TABLE notifications_v2 RENAME TO notifications;
CREATE INDEX notifications_user ON notifications(user_id, read_at, created_at);

-- 2. Reports: a member reports a person, a work, a Demo, a session, a studio, an event or a post.
CREATE TABLE reports (
  id           TEXT PRIMARY KEY,
  reporter_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
  target_kind  TEXT NOT NULL,
  target_id    TEXT NOT NULL,
  reason       TEXT NOT NULL,
  note         TEXT NOT NULL DEFAULT '',
  created_at   INTEGER NOT NULL,
  resolved_at  INTEGER,
  resolved_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  resolution   TEXT
);
CREATE UNIQUE INDEX reports_once ON reports(target_kind, target_id, reporter_id);
CREATE INDEX reports_open ON reports(resolved_at, created_at);

-- 3. Invitations: while early access is on, an account can only be created with one of these.
CREATE TABLE access_invites (
  code        TEXT PRIMARY KEY,
  note        TEXT NOT NULL DEFAULT '',         -- who it is for; only the creator and admins see it
  max_uses    INTEGER NOT NULL DEFAULT 1,
  uses        INTEGER NOT NULL DEFAULT 0,
  created_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER,
  revoked_at  INTEGER
);
CREATE INDEX access_invites_by ON access_invites(created_by, created_at);
CREATE TABLE access_uses (
  user_id  TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  code     TEXT NOT NULL,
  used_at  INTEGER NOT NULL
);
CREATE INDEX access_uses_code ON access_uses(code);

-- 4. Product events: what a member did (a name and a day), never what they typed, no IP, no device.
CREATE TABLE product_events (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id  TEXT REFERENCES users(id) ON DELETE CASCADE,
  name     TEXT NOT NULL,
  at       INTEGER NOT NULL
);
CREATE INDEX product_events_name ON product_events(name, at);
CREATE INDEX product_events_user ON product_events(user_id, at);

-- 5. Feedback and problem reports from members, and errors their browser hit.
CREATE TABLE member_feedback (
  id           TEXT PRIMARY KEY,
  user_id      TEXT REFERENCES users(id) ON DELETE SET NULL,
  kind         TEXT NOT NULL,                   -- 'problem' | 'idea' | 'other' | 'error'
  body         TEXT NOT NULL,
  page         TEXT NOT NULL DEFAULT '',
  created_at   INTEGER NOT NULL,
  resolved_at  INTEGER
);
CREATE INDEX member_feedback_open ON member_feedback(resolved_at, created_at);

-- Age and terms: the member's own confirmation, kept with the account (src/server/consent.ts). A row can only say yes.
CREATE TABLE IF NOT EXISTS account_consents (
  user_id        TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  adult          INTEGER NOT NULL CHECK (adult = 1),
  min_age        INTEGER NOT NULL,
  terms_version  TEXT NOT NULL,
  via            TEXT NOT NULL,
  at             INTEGER NOT NULL
);
