const DAY_MS = 24 * 60 * 60 * 1000;
const INVITE_RESPONSE_WINDOW_MS = 30 * DAY_MS;
const TELEGRAM_UPDATE_RETENTION_MS = 24 * 60 * 60 * 1000;
const CLEANUP_BATCH_SIZE = 100;

export function createStorageLifecycleCleanupService({
  ensureWorldTables,
} = {}) {
  const initializedEnvs = new WeakSet();

  async function ensureCleanupTables(env) {
    if (initializedEnvs.has(env)) return;
    if (ensureWorldTables) await ensureWorldTables(env);
    initializedEnvs.add(env);
  }

  async function cleanupExpiredStorageRows(env, at = Date.now()) {
    const now = Number(at) || Date.now();
    const inviteCutoff = now - INVITE_RESPONSE_WINDOW_MS;
    const telegramUpdateCutoff = now - TELEGRAM_UPDATE_RETENTION_MS;

    await ensureCleanupTables(env);

    // This is the invitation product response window, not a generic retention TTL.
    // Only unanswered invitations expire here. Accepted/rejected/cancelled invites
    // are physically removed by their transition handlers.
    const statements = [
      env.DB.prepare(`DELETE FROM city_invites
        WHERE id IN (
          SELECT id FROM city_invites
          WHERE status='pending' AND created_at<?
          ORDER BY created_at ASC
          LIMIT ${CLEANUP_BATCH_SIZE}
        )`).bind(inviteCutoff),
      // Discounts are active only until expires_at and have no ongoing purpose after it.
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
          WHERE status='completed' AND updated_at<?
          ORDER BY updated_at ASC
          LIMIT ${CLEANUP_BATCH_SIZE}
        )`).bind(telegramUpdateCutoff),
    ];

    const results = await env.DB.batch(statements);
    const deleted = {
      cityInvites: Number(results?.[0]?.meta?.changes || 0),
      expiredDiscounts: Number(results?.[1]?.meta?.changes || 0),
      visualDiscountOperations: Number(results?.[2]?.meta?.changes || 0),
    };
    return {
      deleted,
      total: Object.values(deleted).reduce((sum, count) => sum + count, 0),
      cutoffs: {
        invitationsBefore: inviteCutoff,
        discountsAtOrBefore: now,
        visualDiscountOperationsBefore: telegramUpdateCutoff,
      },
    };
  }

  return { cleanupExpiredStorageRows };
}