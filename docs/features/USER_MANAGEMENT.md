# User and account management

**Status:** current implementation  
**Updated:** 2026-12-07  
**Runtime:** `bot/src/features/users/management-service.js`

## Responsibility

This service owns the managed-user directory and the administrative account lifecycle handlers:

- Synchronizing verified users into the admin directory while preserving manually curated entries.
- Listing verified and pre-registered accounts, including legacy owner repair and removed-account cleanup.
- Registering a verified account from the inspector panel.
- Claiming a pre-registered user and editing an existing account's nickname or Telegram ID.
- Purging legacy `removed` accounts under the durable deletion lock.
- Deleting managed verified or pre-registered accounts.

The API router owns HTTP method/path dispatch. Worker composes this service and injects the identity-transfer, territory-ownership-recovery and account-cleanup services; the management service delegates to them rather than duplicating their transaction logic.

## Invariants preserved

### Directory synchronization and listing

- Only verified users without an active `account_deletion_locks` row are synchronized.
- Auto-linked directory rows refresh both username and nickname; manually curated rows refresh only username, preserving their manually maintained nickname.
- New verified accounts are auto-linked with the existing IDs/timestamps and ordering.
- Listing still performs owner recovery for verified users, directory synchronization, legacy removed-account purge, combines visible verified and pre-registered entries, and sorts by Russian nickname collation.
- Existing authorization, response payload and error handling are unchanged.

### Registration and pre-registration claims

- Inspector authorization, positive Telegram ID and non-empty Minecraft nickname validation remain unchanged. Nickname comparisons are case-insensitive after trimming; managed-user creation and pre-registration claims return HTTP 409 for a duplicate normalized nickname.
- Admin add/restore distinguishes the `users` row from the `user_directory` row. When a pending, rejected or verified account exists without a directory row, it updates the existing `users` record and inserts the directory record in one D1 batch rather than colliding on `users.telegram_id` and returning a generic 500. Existing directory rows are updated/unhidden.
- Both user and directory writes repeat the account-deletion-lock guard inside the batch. The pre-registration cleanup runs only when the account remains verified and unlocked. `removed` rows are rejected rather than resurrected through this UI.
- Deletion locks are checked before account registration; trigger-backed race protection and the existing D1 batch remain authoritative.
- Telegram username lookup and skin resolution retain their existing best-effort behavior. A skin-provider outage does not block account registration.
- Pre-registration claims continue to reject duplicate visible directory IDs and active verified/pending accounts, preserve stored XUID/texture data, hide the source pre-registration row and create the user/directory rows in one batch.

### Account editing

- Only the main inspector can edit managed users. The existing pre-registration and verified-account paths remain distinct.
- Duplicate nickname handling, including best-effort cleanup of legacy `removed` duplicates, is preserved and enforced again by D1 triggers on `users` INSERT and nickname/status UPDATE. A concurrent case-variant claim cannot bypass the service preflight; trigger conflicts are mapped to HTTP 409.
- Nickname-only edits keep the Telegram ID stable, update profile/directory/owned-territory nickname snapshots atomically, remove duplicate manager rows, then attempt owner repair and skin refresh with their existing best-effort semantics.
- Telegram-ID edits continue to repair legacy ownership before changing identity, disable recruitment contacts when the old username is lost, and delegate the atomic identity transaction to `identity-transfer-service.js`. Skin synchronization remains post-commit and cannot block ownership/rights transfer.
- The API response shapes and existing 400/404/409/500 mappings remain unchanged.

### Deletion and legacy purge

- The main inspector account cannot be deleted whether `INSPECTOR_CHAT_ID` is configured as a numeric Telegram ID or as a Telegram username; username-based protection compares the normalized configured username with the directory account before acquiring a deletion lock.
- A durable account-deletion lock is acquired before relation cleanup and remains active until user and directory rows have been deleted.
- Required cleanup is delegated to `account-cleanup-service.js`; a failure retains the lock and returns the existing retryable error response.
- Pre-registered entries are hidden rather than physically deleted.
- Legacy `removed` users are purged one by one under their own deletion lock. Errors are logged per account and do not stop the remaining purge loop.

## Regression coverage

- `tests/account-deletion-lock.test.js` covers lock checks for registration/editing, directory sync, account deletion and legacy purge; `tests/user-management-service.test.js` covers main-inspector deletion protection for both numeric-ID and username configuration, plus case-insensitive duplicate preflight and write-time conflict handling; `tests/user-management-recovery.test.js` covers missing-directory recovery, existing-directory updates and the removed-account guard.
- `tests/rekey-owner-handoff.test.js`, `tests/orphaned-owner-repair.test.js` and `tests/account-owner-handoff.test.js` continue to cover the delegated identity/ownership/cleanup transactions.
