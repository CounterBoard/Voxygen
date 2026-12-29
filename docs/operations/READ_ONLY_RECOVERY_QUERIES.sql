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
