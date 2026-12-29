# Account deletion-lock recovery runbook

**Status:** operator procedure prepared; no automated recovery is implemented  
**Scope:** `account_deletion_locks` in Cloudflare D1  
**Related code:** `bot/src/features/users/management-service.js`, `bot/src/features/diagnostics/d1-diagnostics.js`, `bot/src/db/migrations/world-schema.js`  
**Related diagnostics:** `docs/features/ADMIN_DIAGNOSTICS.md` and `docs/operations/ACCOUNT_DELETION_LOCK_TRIAGE.sql`

## 1. Purpose and safety boundary

An account-deletion lock is a fail-closed barrier. It prevents account/profile and selected account-owned relations from being recreated or reassigned while account cleanup is running. The lock is created before relation cleanup and is removed only after successful finalization.

A failed cleanup intentionally retains the lock. The current finalization deletes the `users` row, the matching `user_directory` row and the lock in one D1 batch. If that batch fails, all three finalization statements roll back together.

**Never release a lock because it is old, because the account is absent from the visible directory, or because a diagnostic count is non-zero.** The 24-hour age used by diagnostics is only a triage threshold. It is not a timeout, lease, or authorization to unlock.

This runbook is a manual investigation and escalation procedure. It does not add a recovery endpoint, scheduled retry, automatic lock expiry, or permission to edit production D1.

## 2. When to open an incident

Start this procedure when any of the following is observed:

- `staleDeletionLocks > 0` in the read-only D1 diagnostics report (older than 24 hours);
- `deletionLocksWithoutUser > 0`;
- an account deletion returns `ACCOUNT_DELETION_INCOMPLETE`;
- an operator reports that an account remains unavailable for assignment after a deletion attempt.

A lock younger than 24 hours can still represent a failed operation. Conversely, an old lock can still protect an incomplete cleanup. Always investigate the individual lock.

## 3. Capture evidence before retrying anything

1. Confirm the exact Cloudflare account, D1 database, environment (production/staging) and deployed Worker version. Do not rely on a dashboard tab name alone.
2. Record the current schema version from `voxygen_schema_meta`. Check that the expected tables exist before using any table-specific query.
3. Export/save the complete read-only diagnostics JSON and the SELECT-only lock query output. Record the observation time in UTC.
4. If the deletion API returned an error, preserve:
   - response code `ACCOUNT_DELETION_INCOMPLETE`;
   - `cleanupStage`;
   - `requestId` (normally the Cloudflare `cf-ray` value);
   - the corresponding Worker log event `managed_account_deletion_failed`, including `cleanup_stage` and timestamp.
5. Keep evidence in the approved restricted incident record. Telegram IDs and operational logs are sensitive identifiers; do not paste them into public issues, PR comments or screenshots.

Do not run migrations, deploy a Worker, or modify any row as part of evidence collection.

## 4. Read-only classification

Use the SELECT-only queries in `docs/operations/ACCOUNT_DELETION_LOCK_TRIAGE.sql`. The existing `READ_ONLY_RECOVERY_QUERIES.sql` is a separate fixed query pack. For each lock, compare the lock with all applicable identity sources:

- `users`: account row and status (`verified`, `pending`, `removed`, or absent);
- `user_directory`: matching directory row and whether it is visible;
- `inspectors`: inspector identity can legitimately exist without a `users` row;
- configured main-inspector identity: compare with the deployment's `INSPECTOR_CHAT_ID` secret/configuration without exposing it in the incident record.

The diagnostics service already excludes a matching inspector identity and the numeric configured main-inspector ID from its missing-user count when those sources are available. A raw SQL result showing no `users` row is therefore not sufficient to classify a lock as orphaned.

### Case A — matching `users` row exists

Treat the lock as an active or interrupted account deletion, not an orphan.

- Check `users.status`, directory state, `locked_at`, `reason`, request logs and the last deletion `cleanup_stage`.
- If the deletion is still in progress, do not start a second operation.
- If the previous request definitively ended and the operator still intends to delete this same account, the existing managed-user deletion flow is the supported retry path. It uses `INSERT OR IGNORE` for the lock and invokes the existing relation-cleanup service again.
- Retry only through the authorized application flow, after checking for concurrent work and confirming the exact target with the responsible operator. Do not imitate the flow with hand-written SQL.
- If the retry fails again, preserve the lock and escalate with the new request ID and cleanup stage. Do not repeatedly retry without understanding the failing relation or external dependency.

The deletion flow is destructive by design and removes account-owned operational/financial rows according to the already approved account-deletion policy. Do not use it as a generic lock-reset button.

### Case B — no `users` row, but a matching `inspectors` row or configured main-inspector identity exists

Stop. This is not a safe orphan-lock candidate. The identity may be an inspector-only or configured main-inspector account. Do not retry deletion and do not release the lock. Escalate for code/identity review.

### Case C — no `users` row, but a `user_directory` row remains

Stop. Current finalization removes the profile, directory row and lock in one D1 batch. This combination can indicate legacy state, an older code path, manual intervention, or a schema/environment mismatch. Preserve the directory row and inspect deployment history and related references. Do not delete the directory row or unlock as a shortcut.

### Case D — no `users`, `inspectors`, configured main-inspector identity, or `user_directory` row

This is only a **candidate for deeper orphan review**, not permission to unlock.

- Verify that the schema and diagnostics are complete and that no identity source was unavailable.
- Review the original deletion log and cleanup stage. If relation cleanup stopped before completion, account-owned operational rows may still exist.
- Reconcile the account's territory ownership/manager assignments, memberships, invitations, event/reminder/request references, ratings, inventory/currency, financial operations, bank actor references, visual-discount operations, preferences, achievement/gem rows, screenshot authorship/moderation attribution, and any newer account-reference tables.
- Preserve authored comments/replies/screenshots and nickname snapshots according to policy; do not delete them merely because the author account is absent. Financial rows follow the approved account-deletion policy, but must not be independently bulk-deleted during lock triage.
- Check whether a legacy purge or a prior manual cleanup was running. A lock with no identity row may still be the last evidence of an interrupted older deletion.

Only after a backed-up, row-level reconciliation can an authorized maintainer propose a narrowly scoped recovery action. That action must be separately reviewed and approved, with before/after evidence and an audit record. This runbook intentionally does not provide a generic `DELETE FROM account_deletion_locks` statement.

## 5. Supported retry behavior and important side effects

The managed-user deletion handler creates the lock with `INSERT OR IGNORE`, runs `removeManagedUserRelations`, and then finalizes the user, directory row and lock in one D1 batch. If relation cleanup or finalization fails, the handler logs `managed_account_deletion_failed`, returns `ACCOUNT_DELETION_INCOMPLETE`, and retains the lock.

The legacy `purgeLegacyRemovedUsers` routine is also invoked from the managed-user listing path. It selects users with `status='removed'`, creates/retains a `legacy_purge` lock, retries relation cleanup, and finalizes the user/directory/lock in a batch. Therefore, merely opening or refreshing the managed-user list can invoke cleanup work for legacy removed accounts. Do not use that page as a deliberate recovery trigger; inspect logs and coordinate before any action that may invoke it.

The exact cleanup sub-steps are owned by the current service implementation. Do not assume a partial cleanup rolled back: relation cleanup may have completed some operations before a later step failed. The atomic guarantee described above applies to the final three-row finalization batch, not necessarily to every preceding relation-cleanup statement.

## 6. Actions that are prohibited during triage

- Do not delete a lock based only on `locked_at`, `reason`, or a diagnostics count.
- Do not set `users.status='verified'` or `'removed'` to make the lock disappear.
- Do not delete or recreate `users` / `user_directory` rows to bypass the lock.
- Do not transfer or reassign a Telegram ID, territory, manager role, financial record, or authored content while the lock is present.
- Do not bulk-delete orphan references or retained content.
- Do not alter roles, permissions, moderation state, financial messages, recipients or triggers.
- Do not run production migrations, deploy, or modify D1 as part of this procedure.

## 7. Approval and audit record for exceptional recovery

Any exceptional manual recovery requires all of the following before a mutation is prepared:

1. Exact environment/database and schema version recorded.
2. Read-only diagnostics and a database snapshot/backup captured and verified.
3. Identity sources checked, including inspector-only and configured main-inspector identities.
4. Row-level relation inventory completed, with retained authored content and financial policy explicitly respected.
5. Original failure stage and logs reviewed; no concurrent deletion/retry is running.
6. A narrowly scoped change proposal reviewed by a second maintainer and explicitly approved by the responsible operator.
7. A rollback/compensation plan and post-change SELECT verification written before execution.
8. Operator, approver, timestamp, target identifier (in restricted storage), reason, exact statement/change and before/after results recorded.

If any item is missing or uncertain, preserve the lock and escalate. A backup is necessary but does not by itself make a broad delete safe.

## 8. Completion criteria

Close the incident only when one of these outcomes is documented:

- **Deletion completed through the supported flow:** account and directory state are finalized, the lock is absent, and post-operation diagnostics show no unexpected references; or
- **Lock retained intentionally:** the account remains protected while an unresolved cleanup issue is escalated; or
- **Exceptional recovery separately approved and completed:** the reviewed mutation and its post-checks are recorded.

Never report “recovered” merely because the lock row disappeared. The account lifecycle and dependent data must also reconcile.

## 9. Current implementation limits

- Diagnostics expose aggregate lock counts, locks older than 24 hours, and locks without a recognized user/inspector/main-inspector identity. They do not expose individual Telegram IDs or lock details.
- The lock schema currently stores `telegram_id`, `locked_at`, and `reason`; it does not store a durable cleanup stage or request ID. Those details must be correlated from Worker logs.
- No automatic lock expiry, automatic unlock, dedicated recovery endpoint, or scheduled recovery job exists.
- A future operator-facing recovery tool would need authorization, per-account evidence, idempotent service orchestration and an immutable audit trail. It is outside this PR's scope.
