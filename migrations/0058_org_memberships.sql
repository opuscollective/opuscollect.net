-- Membership of an organisation on Opus (Bogo 2026-12-31: "Every creative who completes their profile on Opus
-- automatically becomes a member of Opus Collective"; "remain compatible with future membership in multiple
-- organizations"). Additive: one new table, nothing existing is read or changed by this file.
--   org_id       'opus-collective' today (src/lib/collective.ts); another organisation later is another id
--   joined_at    the one time it was established; a second publish never moves it (the primary key decides)
--   source       'profile' (on completing a profile) or 'existing' (already complete when this arrived)
--   welcomed_at  when the welcome was shown, or that it never needs to be
-- It carries no role and no permission: nothing in Opus may read access from this table.
-- It is a record, never a count: who is listed and counted is decided by the profile's own state (publicMusicians).
-- Members who were already complete are added by scripts/collective-backfill.sql, a separate reviewed step.
CREATE TABLE IF NOT EXISTS org_memberships (
  org_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at INTEGER NOT NULL,
  source TEXT NOT NULL DEFAULT 'profile',
  welcomed_at INTEGER,
  PRIMARY KEY (org_id, user_id)
);
CREATE INDEX IF NOT EXISTS org_memberships_user ON org_memberships(user_id);
