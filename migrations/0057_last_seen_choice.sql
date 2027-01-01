-- 0057: "Show when I was last active" (Bogo 2026-12-31, Home shows connections who are away as well).
-- 1 = never tell anyone when this member was last here; 0 (default) = their accepted connections may see it, coarsely
-- ("3h ago"), for a week. The time itself is sessions.last_seen_at, already kept for Online; nothing new is recorded.
-- Fail-safe: until this column is on a database nobody's time is shown to anyone (seenReady in src/server/online.ts).
ALTER TABLE member_presence ADD COLUMN hide_seen INTEGER NOT NULL DEFAULT 0;
