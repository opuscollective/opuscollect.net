-- Opus Insights: the events the dashboard cannot rebuild from Opus's own tables (Bogo 2026-12-19).
-- NOT applied anywhere but a local database until Bogo approves it for preview and production.
-- Additive only: one new table, nothing existing is changed. Safe before and after: src/server/insight-events.ts
-- does nothing while the table is absent, and the dashboard says "not collected yet" (never 0).
--
-- One row = a named thing happened at a time. What a row may hold:
--   name    one of the fixed names in src/server/insight-events.ts (anything else is dropped)
--   user_id the member, when signed in
--   anon    for a visitor: a 16-character code made from a salt that changes every day, so a visitor can be counted
--           once that day and can never be followed to the next. No IP address is stored, here or anywhere.
--   device  "Phone · Safari": the kind of device and the browser family, nothing finer
--   prop    a short fixed-shape detail: an invitation code, or "POST /api/demos/:id/files 500". Never a search,
--           a message, a form value or an address with a person's handle in it.
CREATE TABLE IF NOT EXISTS insight_events (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  name     TEXT NOT NULL,
  user_id  TEXT REFERENCES users(id) ON DELETE CASCADE,
  anon     TEXT,
  device   TEXT NOT NULL DEFAULT '',
  prop     TEXT NOT NULL DEFAULT '',
  at       INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS insight_events_name ON insight_events (name, at);
CREATE INDEX IF NOT EXISTS insight_events_user ON insight_events (user_id, name, at);
CREATE INDEX IF NOT EXISTS insight_events_anon ON insight_events (anon, name, at);
