# User identity transfer service extraction

**Date:** 2026-12-02

## Scope

Moved the Telegram-ID rekey transaction and its stale-destination territory-owner handoff statement builder from `bot/src/worker.js` into `bot/src/features/users/identity-transfer-service.js`. The Worker composes the service with database initialization, username normalization and territory visual reconciliation, and continues to own the admin endpoint and account-directory workflow.

## Preserved behavior

- Both source and destination deletion-lock checks remain in place, with schema triggers still guarding races during the D1 batch.
- The source user, destination-active-user rejection, stale destination cleanup, active identity transfer and history-preservation rules are unchanged.
- All SQL identity/relation/history mutations remain in one D1 batch.
- Existing rating and reply rows at the destination retain precedence; historical comments/screenshots keep author snapshots.
- Stale destination ownership is conditionally handed to the earliest eligible verified manager, or cleared when no eligible manager exists.
- Recruitment contact cleanup and best-effort post-commit visual-equipment reconciliation retain their previous order and failure semantics.
- API routes, authorization, response payloads, database schema, deletion-lock triggers and skin refresh behavior are unchanged.

No orphaned-owner recovery, founder claim, account deletion, directory CRUD or territory ownership administration logic was moved in this change.
