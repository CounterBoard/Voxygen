const DAY_MS = 24 * 60 * 60 * 1000;
const INVITE_RETENTION_MS = 30 * DAY_MS;
const MANAGER_CHANGE_RETENTION_MS = 30 * DAY_MS;
const VISUAL_DISCOUNT_OPERATION_RETENTION_MS = 30 * DAY_MS;
const APPROVAL_SESSION_RETENTION_MS = DAY_MS;
const CLEANUP_BATCH_SIZE = 100;

export function createStorageLifecycleCleanupService({
  ensureWorldTables,
  ensureApprovalSessionsTable,
} = {}) {
  const initializedEnvs = new WeakSet();

  async function ensureCleanupTables(env) {
    if (initializedEnvs.has(env)) return;
    if (ensureWorldTables) await ensureWorldTables(env);
    if (ensureApprovalSessionsTable) await ensureApprovalSessionsTable(env);
    initializedEnvs.add(env);
  }

  async function cleanupExpiredStorageRows(env, at = Date.now()) {
    const now = Number(at) || Date.now();
    const inviteCutoff = now - INVITE_RETENTION_MS;
    const managerChangeCutoff = now - MANAGER_CHANGE_RETENTION_MS;
    const visualDiscountOperationCutoff = now - VISUAL_DISCOUNT_OPERATION_RETENTION_MS;
    const approvalSessionCutoff = now - APPROVAL_SESSION_RETENTION_MS;

    await ensureCleanupTables(env);

    // Delete dependent votes before terminal manager-change requests. Active
    // pending/finalizing requests are deliberately excluded and remain recoverable.
    const statements = [
      env.DB.prepare(`DELETE FROM manager_change_votes
        WHERE request_id IN (
          SELECT id FROM manager_change_requests
          WHERE status NOT IN ('pending','finalizing')
            AND COALESCE(decided_at,expires_at,created_at)<?
          ORDER BY COALESCE(decided_at,expires_at,created_at) ASC
          LIMIT ${CLEANUP_BATCH_SIZE}
        )`).bind(managerChangeCutoff),
      env.DB.prepare(`DELETE FROM manager_change_requests
        WHERE id IN (
          SELECT id FROM manager_change_requests
          WHERE status NOT IN ('pending','finalizing')
            AND COALESCE(decided_at,expires_at,created_at)<?
          ORDER BY COALESCE(decided_at,expires_at,created_at) ASC
          LIMIT ${CLEANUP_BATCH_SIZE}
        )`).bind(managerChangeCutoff),
      // Pending invitations older than the 30-day response window and terminal
      // invitations older than the same window are no longer active UI state.
      env.DB.prepare(`DELETE FROM city_invites
        WHERE id IN (
          SELECT id FROM city_invites
          WHERE created_at<?
          ORDER BY created_at ASC
          LIMIT ${CLEANUP_BATCH_SIZE}
        )`).bind(inviteCutoff),
      // Approval sessions are temporary multi-step input state, not audit history.
      env.DB.prepare(`DELETE FROM territory_approval_sessions
        WHERE territory_id IN (
          SELECT territory_id FROM territory_approval_sessions
          WHERE updated_at<?
          ORDER BY updated_at ASC
          LIMIT ${CLEANUP_BATCH_SIZE}
        )`).bind(approvalSessionCutoff),
      // Expired discounts no longer affect purchases; remove their stale rows.
      env.DB.prepare(`DELETE FROM customization_discounts
        WHERE item_id IN (
          SELECT item_id FROM customization_discounts
          WHERE expires_at<=?
          ORDER BY expires_at ASC
          LIMIT ${CLEANUP_BATCH_SIZE}
        )`).bind(now),
      // The Telegram update_id protects webhook retries for a bounded window.
      // Keep unfinished commands for recovery; only terminal commands are purged.
      env.DB.prepare(`DELETE FROM visual_discount_operations
        WHERE update_id IN (
          SELECT update_id FROM visual_discount_operations
          WHERE status='completed' AND updated_at<?
          ORDER BY updated_at ASC
          LIMIT ${CLEANUP_BATCH_SIZE}
        )`).bind(visualDiscountOperationCutoff),
    ];

    const results = await env.DB.batch(statements);
    const deleted = {
      managerChangeVotes: Number(results?.[0]?.meta?.changes || 0),
      managerChangeRequests: Number(results?.[1]?.meta?.changes || 0),
      cityInvites: Number(results?.[2]?.meta?.changes || 0),
      approvalSessions: Number(results?.[3]?.meta?.changes || 0),
      expiredDiscounts: Number(results?.[4]?.meta?.changes || 0),
      visualDiscountOperations: Number(results?.[5]?.meta?.changes || 0),
    };
    return {
      deleted,
      total: Object.values(deleted).reduce((sum, count) => sum + count, 0),
      cutoffs: {
        invitationsBefore: inviteCutoff,
        managerChangesBefore: managerChangeCutoff,
        approvalSessionsBefore: approvalSessionCutoff,
        discountsAtOrBefore: now,
        visualDiscountOperationsBefore: visualDiscountOperationCutoff,
      },
    };
  }

  return { cleanupExpiredStorageRows };
}
