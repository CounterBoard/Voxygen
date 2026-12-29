-- Voxygen account-deletion lock triage.
-- SELECT-only. Confirm the selected Cloudflare D1 environment and schema first.
-- The 24-hour boundary is a diagnostics signal only, NOT an unlock deadline.
-- This file is separate from READ_ONLY_RECOVERY_QUERIES.sql because that file
-- has a regression-tested fixed query inventory.

SELECT
  l.telegram_id,
  l.locked_at,
  datetime(l.locked_at / 1000, 'unixepoch') AS locked_at_utc,
  ROUND((strftime('%s','now') * 1000 - l.locked_at) / 3600000.0, 2) AS age_hours,
  l.reason,
  u.status AS user_status,
  CASE WHEN u.telegram_id IS NOT NULL THEN 1 ELSE 0 END AS has_user_row,
  CASE WHEN d.telegram_id IS NOT NULL THEN 1 ELSE 0 END AS has_directory_row,
  d.hidden AS directory_hidden,
  CASE WHEN i.telegram_id IS NOT NULL THEN 1 ELSE 0 END AS has_inspector_row
FROM account_deletion_locks l
LEFT JOIN users u ON u.telegram_id = l.telegram_id
LEFT JOIN user_directory d ON d.telegram_id = l.telegram_id
LEFT JOIN inspectors i ON i.telegram_id = l.telegram_id
ORDER BY l.locked_at ASC;

SELECT
  COUNT(*) AS total_locks,
  SUM(CASE WHEN locked_at < (strftime('%s','now') * 1000 - 86400000) THEN 1 ELSE 0 END) AS older_than_24h,
  SUM(CASE WHEN NOT EXISTS (
    SELECT 1 FROM users u WHERE u.telegram_id = l.telegram_id
  ) AND NOT EXISTS (
    SELECT 1 FROM inspectors i WHERE i.telegram_id = l.telegram_id
  ) THEN 1 ELSE 0 END) AS without_user_or_inspector
FROM account_deletion_locks l;

-- The aggregate cannot inspect the Worker secret INSPECTOR_CHAT_ID.
-- Compare each candidate against the configured main-inspector identity securely.
-- A missing users row alone never proves that a lock is orphaned.
