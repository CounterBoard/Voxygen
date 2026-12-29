-- Voxygen: read-only recovery triage for in-progress operations.
-- Run in Cloudflare D1 Console only after confirming the selected database/environment.
-- Every statement below is SELECT-only. This file does not repair or mutate data.
--
-- First inspect counts and last-progress timestamps. If all processing counts are zero,
-- there is no current financial-operation recovery candidate in these three tables.

-- Confirm which schema revision is currently installed before reviewing v47-only tables.
SELECT key, value, updated_at
FROM voxygen_schema_meta
WHERE key IN ('world_schema_version','recruitment_schema_version','event_creator_deletion_guard_version')
ORDER BY key;

-- Screenshot storage mode and moderation status are safe to inspect on the pre-v47 schema.
SELECT
  status,
  COUNT(*) AS rows,
  SUM(CASE WHEN file_id IS NOT NULL AND trim(file_id)<>'' THEN 1 ELSE 0 END) AS telegram_file_id_rows,
  SUM(CASE WHEN image_data IS NOT NULL AND image_data<>'' THEN length(image_data) ELSE 0 END) AS image_data_characters,
  MIN(created_at) AS oldest_created_at,
  MAX(created_at) AS newest_created_at
FROM screenshots
GROUP BY status
ORDER BY status;

SELECT
  CASE
    WHEN file_id IS NOT NULL AND trim(file_id)<>'' AND image_data IS NOT NULL AND image_data<>'' THEN 'both'
    WHEN file_id IS NOT NULL AND trim(file_id)<>'' THEN 'telegram_file_id'
    WHEN image_data IS NOT NULL AND image_data<>'' THEN 'legacy_image_data'
    ELSE 'missing_reference'
  END AS storage_mode,
  COUNT(*) AS rows
FROM screenshots
GROUP BY storage_mode
ORDER BY storage_mode;

-- v47+ only: first confirm the table exists using sqlite_master. Skip the next query on v45/v46.
SELECT name FROM sqlite_master WHERE type='table' AND name='screenshot_media_messages';

SELECT
  m.kind,
  COUNT(*) AS rows,
  SUM(CASE WHEN s.id IS NULL THEN 1 ELSE 0 END) AS orphan_screenshot_rows
FROM screenshot_media_messages m
LEFT JOIN screenshots s ON s.id=m.screenshot_id
GROUP BY m.kind
ORDER BY m.kind;


SELECT
  status,
  COUNT(*) AS rows,
  MIN(created_at) AS oldest_created_at,
  MIN(updated_at) AS oldest_last_progress_at,
  MAX(updated_at) AS newest_last_progress_at
FROM financial_operations
GROUP BY status
ORDER BY status;

SELECT
  status,
  COUNT(*) AS rows,
  MIN(created_at) AS oldest_created_at,
  MIN(updated_at) AS oldest_last_progress_at,
  MAX(updated_at) AS newest_last_progress_at
FROM bank_transactions
GROUP BY status
ORDER BY status;

SELECT
  status,
  COUNT(*) AS rows,
  MIN(created_at) AS oldest_created_at,
  MIN(updated_at) AS oldest_last_progress_at,
  MAX(updated_at) AS newest_last_progress_at
FROM visual_discount_operations
GROUP BY status
ORDER BY status;

-- Detail for financial transfers only if the first query reports processing rows.
-- Compare the operation's direction/type and amount with the relevant balances and
-- other ledger evidence. Do not replay or rewrite a processing row based on age alone.

SELECT
  f.operation_id,
  f.telegram_id,
  f.operation_type,
  f.target_id,
  f.amount,
  f.status,
  f.created_at,
  f.updated_at,
  u.balance AS current_user_balance,
  t.balance AS current_territory_treasury_balance
FROM financial_operations f
LEFT JOIN user_currency u ON u.telegram_id = f.telegram_id
LEFT JOIN city_treasury t ON t.territory_id = f.target_id
WHERE f.status = 'processing'
ORDER BY f.updated_at ASC
LIMIT 100;

-- Detail for bank-ledger rows only if the second query reports processing rows.
-- Preserve update_id: it is the Telegram idempotency key. Do not synthesize a new one.

SELECT
  id,
  update_id,
  actor_telegram_id,
  target_telegram_id,
  target_query,
  amount,
  direction,
  status,
  balance_after,
  created_at,
  updated_at,
  note
FROM bank_transactions
WHERE status = 'processing'
ORDER BY updated_at ASC
LIMIT 100;

-- Detail for visual-discount operations only if the third query reports processing/applying.
-- Do not replay "decrease": the current schema does not persist the exact selected item set
-- and prior per-item discount values needed to prove that a second application is safe.

SELECT
  update_id,
  actor_telegram_id,
  mode,
  target_summary,
  percent,
  expires_at,
  status,
  created_at,
  updated_at
FROM visual_discount_operations
WHERE status IN ('processing', 'applying')
ORDER BY updated_at ASC
LIMIT 100;

-- Account-deletion lock triage (read-only).
-- Run only after confirming the selected Cloudflare D1 environment and schema.
-- The 24-hour boundary is a diagnostics signal only; it is NOT an unlock deadline.
-- Do not add DELETE/UPDATE statements to this query pack.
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

-- Aggregate lock counts, independently matching the read-only diagnostics contract.
SELECT
  COUNT(*) AS total_locks,
  SUM(CASE WHEN locked_at < (strftime('%s','now') * 1000 - 86400000) THEN 1 ELSE 0 END) AS older_than_24h,
  SUM(CASE WHEN NOT EXISTS (
    SELECT 1 FROM users u WHERE u.telegram_id = l.telegram_id
  ) AND NOT EXISTS (
    SELECT 1 FROM inspectors i WHERE i.telegram_id = l.telegram_id
  ) THEN 1 ELSE 0 END) AS without_user_or_inspector
FROM account_deletion_locks l;

-- Important: the aggregate above does not know the Worker secret INSPECTOR_CHAT_ID.
-- Compare each candidate against the configured main-inspector identity securely.
-- A missing users row alone never proves that a lock is orphaned.
