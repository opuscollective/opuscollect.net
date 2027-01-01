-- Opus Collective: members who completed their profile before migration 0058. Run once per database, by hand, after
-- a review. Safe to run again: the primary key keeps one row per person and INSERT OR IGNORE never changes a row.
-- 1. Look first. `to_add` is how many rows step 2 writes.
SELECT COUNT(*) AS to_add FROM profiles p JOIN users u ON u.id = p.owner_user_id
 WHERE p.kind = 'musician' AND p.status = 'published'
   AND NOT EXISTS (SELECT 1 FROM org_memberships m WHERE m.org_id = 'opus-collective' AND m.user_id = p.owner_user_id);
-- 2. Joined = the first time their profile was published, else when the profile was made. welcomed_at is set, so a
--    member who has been here for weeks is never shown the welcome for new people. Nobody's status, role, location,
--    visibility or notifications is touched.
INSERT OR IGNORE INTO org_memberships (org_id, user_id, joined_at, source, welcomed_at)
SELECT 'opus-collective', p.owner_user_id,
       COALESCE((SELECT MIN(a.created_at) FROM audit_log a WHERE a.user_id = p.owner_user_id AND a.action = 'profile.published'), MIN(p.created_at)),
       'existing', CAST(strftime('%s', 'now') AS INTEGER) * 1000
  FROM profiles p JOIN users u ON u.id = p.owner_user_id
 WHERE p.kind = 'musician' AND p.status = 'published'
 GROUP BY p.owner_user_id;
