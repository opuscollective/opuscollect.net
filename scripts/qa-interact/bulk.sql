-- LOCAL ONLY: ninety plain posts, so a feed is long enough to test loading more and coming back to a place.
DELETE FROM posts WHERE id LIKE 'qabulk-%';
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 90)
INSERT INTO posts (id, user_id, body, on_feed, status, created_at)
SELECT 'qabulk-' || printf('%03d', i), CASE i % 3 WHEN 0 THEN 'qa-u-producer-test' WHEN 1 THEN 'qa-u-writer-test' ELSE 'qa-u-demos-test' END,
 'Example post number ' || i || '. Working on something new this week, more soon.', 1, 'visible', (unixepoch() - 7200 - i * 600) * 1000 FROM n;
