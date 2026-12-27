-- Voxygen: read-only recovery triage for in-progress operations.
-- Run in Cloudflare D1 Console only after confirming the selected database/environment.
-- Every statement below is SELECT-only. This file does not repair or mutate data.
--
-- First inspect counts and last-progress timestamps. If all processing counts are zero,
-- there is no current financial-operation recovery candidate in these three tables.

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
