const TELEGRAM_UPDATE_RETENTION_MS = 24 * 60 * 60 * 1000;
const CLEANUP_BATCH_SIZE = 100;
const EVENT_REQUEST_IN_FLIGHT_GRACE_MS = 5 * 60 * 1000;

export function createStorageLifecycleCleanupService({
  ensureWorldTables,
  ensureEventsTables,
} = {}) {
  const initializedEnvs = new WeakSet();

  async function ensureCleanupTables(env) {
    if (initializedEnvs.has(env)) return;
    if (ensureWorldTables) await ensureWorldTables(env);
    if (ensureEventsTables) await ensureEventsTables(env);
    initializedEnvs.add(env);
  }

  async function cleanupExpiredStorageRows(env, at = Date.now()) {
    const now = Number(at) || Date.now();
    const telegramUpdateCutoff = now - TELEGRAM_UPDATE_RETENTION_MS;

    await ensureCleanupTables(env);

    // Terminal invitations are deleted at their transition. Pending invitations have
    // no agreed automatic expiry and remain active until accepted, rejected, cancelled,
    // or removed with their account/territory.
    const statements = [
      // Expired discounts no longer affect purchases or the catalog.
      env.DB.prepare(`DELETE FROM customization_discounts
        WHERE item_id IN (
          SELECT item_id FROM customization_discounts
          WHERE expires_at<=?
          ORDER BY expires_at ASC
          LIMIT ${CLEANUP_BATCH_SIZE}
        )`).bind(now),
      // Telegram does not retain incoming updates for more than 24 hours. Keep
      // completed update_id deduplication rows for that documented retry horizon;
      // unfinished commands are deliberately retained for recovery.
      env.DB.prepare(`DELETE FROM visual_discount_operations
        WHERE update_id IN (
          SELECT update_id FROM visual_discount_operations
          WHERE status='completed' AND created_at<?
          ORDER BY created_at ASC
          LIMIT ${CLEANUP_BATCH_SIZE}
        )`).bind(telegramUpdateCutoff),
      // Completed reservations expire with the verified Telegram initData retry window.
      // Keep processing rows for a short in-flight grace after expiry so cleanup cannot
      // race a request that passed authentication just before the 24-hour boundary.
      env.DB.prepare(`DELETE FROM event_create_requests
        WHERE (telegram_id,request_key) IN (
          SELECT telegram_id,request_key FROM event_create_requests
          WHERE expires_at<=? AND (status='completed' OR updated_at<?)
          ORDER BY expires_at ASC
          LIMIT ${CLEANUP_BATCH_SIZE}
        )`).bind(now,now-EVENT_REQUEST_IN_FLIGHT_GRACE_MS),
    ];
    const results = await env.DB.batch(statements);
    const deleted = {
      expiredDiscounts: Number(results?.[0]?.meta?.changes || 0),
      visualDiscountOperations: Number(results?.[1]?.meta?.changes || 0),
      eventCreateRequests: Number(results?.[2]?.meta?.changes || 0),
    };
    return {
      deleted,
      total: Object.values(deleted).reduce((sum, count) => sum + count, 0),
      cutoffs: {
        discountsAtOrBefore: now,
        visualDiscountOperationsBefore: telegramUpdateCutoff,
        eventCreateRequestsAtOrBefore: now,
        processingEventRequestsBefore: now-EVENT_REQUEST_IN_FLIGHT_GRACE_MS,
      },
    };
  }

  return { cleanupExpiredStorageRows };
}