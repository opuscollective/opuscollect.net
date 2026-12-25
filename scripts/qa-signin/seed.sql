-- Local fixtures for verify.mjs: a good invitation, a used one, an expired one and an ended one.
INSERT OR REPLACE INTO access_invites (code, note, max_uses, uses, created_by, created_at, expires_at, revoked_at) VALUES
  ('liveaaaa', '', 500, 0, NULL, 1, NULL, NULL), ('usedaaaa', '', 1, 1, NULL, 1, NULL, NULL),
  ('oldaaaaa', '', 1, 0, NULL, 1, 2, NULL), ('endaaaaa', '', 1, 0, NULL, 1, NULL, 5);
