# Admin account cleanup lifecycle

**Status:** current implementation  
**Updated:** 2026-12-04  
**Runtime:** `bot/src/features/admin-tools/account-cleanup-service.js`

## Purpose

This service owns the destructive relation-cleanup phase of main-inspector account removal. The API router owns HTTP method/path dispatch. Worker composes the deletion handler and remains responsible for authorization, durable deletion-lock lifecycle, deletion of the primary `users` and `user_directory` rows, and release of the lock after successful completion.

## Safety invariants

- The caller acquires `account_deletion_locks` before invoking relation cleanup.
- A cleanup failure propagates to the caller. The caller must retain the deletion lock and must not delete the primary account rows.
- Historical comments and screenshots retain their author identity through `author_mc_nickname`; existing snapshots are never overwritten.
- An owned approved territory is transferred only if it still belongs to the account being removed. The earliest eligible verified manager with a non-empty Minecraft nickname is selected using `granted_at ASC, telegram_id ASC`; if none exists, the territory remains ownerless.
- The replacement owner is removed from the manager relation only after the conditional ownership update succeeds and confirms the same owner.
- Recruitment contacts are hidden when the removed account loses the relevant role/contact.
- Pending invitations targeting the account, created by it, or addressed to its registered nickname are cancelled.
- Personal preferences, notification preferences, event reminders, event-create requests, manager workflows, votes, inspector status, inventory and currency are cleaned before account rows can be deleted.
- Territory visual equipment is reconciled after personal inventory removal. Reconciliation failures propagate and therefore prevent account deletion from completing.
- The service does not acquire or release deletion locks and does not delete primary account rows.

## Composition

The Worker injects schema initialization, recruitment-contact cleanup and visual-equipment reconciliation. The service does not own HTTP routes, authorization, schema DDL, Telegram API clients or the deletion-lock triggers.

## Regression coverage

- `tests/account-cleanup.test.js` verifies required cleanup order and failure propagation.
- `tests/account-history-preservation.test.js` verifies historical author snapshots.
- `tests/account-owner-handoff.test.js` verifies conditional ownership transfer and manager-role removal.
- `tests/account-deletion-lock.test.js` verifies the lock lifecycle and relation-cleanup invariants.
