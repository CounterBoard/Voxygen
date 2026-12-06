# User identity transfer

**Status:** current implementation  
**Updated:** 2026-12-04  
**Runtime:** `bot/src/features/users/identity-transfer-service.js`

## Purpose

This service owns the database transaction that changes a managed user's Telegram identity from one Telegram ID to another. The API router owns method/path dispatch for the admin endpoint. Worker composes the handler, supplies authorization and account-directory dependencies, shapes API responses, and schedules post-transfer Minecraft skin refresh.

## Safety invariants

- A no-op is returned when the source and destination IDs are equal. Both IDs must otherwise be positive safe integers.
- A transfer is rejected when either ID is present in `account_deletion_locks`. Database deletion-lock triggers remain the authoritative race barrier during the D1 batch.
- The source user must exist. An existing destination user is rejected when its status is `verified` or `pending`; legacy/deleted destination data is handled as stale state rather than merged into the active identity.
- All identity, ownership, active-relation and history-reference SQL changes are submitted in one D1 batch. A batch failure is propagated as a safe transfer error; the service does not report a partially completed identity transfer.
- Stale destination active relations are discarded before the source identity is moved. This includes memberships, manager roles, inventory, currency, preferences, notifications, event reminders/requests, inspector role, manager votes/workflows and invitations.
- Historical comments and screenshots are retained. Their author nickname snapshot is filled only when missing; the old destination's historical identity is not overwritten by the incoming account.
- Ratings and inspector ratings move only when the destination does not already have a rating for that territory. Comment replies move only when the destination has no reply for that comment. Existing destination history therefore wins on uniqueness conflicts.
- Active source relations follow the new Telegram ID, including memberships, manager roles and grant attribution, inventory, currency, personal settings, notification preferences, reminders, event creation requests, event authorship, inspector status, comments, screenshots, territory ownership/request attribution, invitations, replies, moderation attribution, gem-spend history and manager-change workflow identities.
- If the stale destination ID owns an approved territory, ownership is conditionally transferred to the earliest eligible verified manager with a non-empty Minecraft nickname who is not under an account-deletion lock, ordered by `granted_at ASC, telegram_id ASC`. If no eligible manager exists, the territory becomes ownerless. The replacement manager row is removed only when the conditional owner update has taken effect; the stale owner's manager row is removed afterward. The ownerless fallback writes `owner_telegram_id = NULL`, allows `owner_telegram_username` to be null, and writes an empty string to the schema-required `owner_input` column.
- Recruitment announcements using the stale destination username are disabled and their contact cleared when that username does not belong to the incoming source identity. This cleanup runs only after the identity D1 batch commits, so a rejected transfer cannot disable announcements.
- Affected territory visual equipment is reconciled after the atomic D1 batch. Reconciliation errors are logged and swallowed, preserving the existing post-commit best-effort behavior; they do not reverse the committed identity transfer.

## Composition

The Worker injects lazy table initializers, username normalization and territory visual reconciliation. The service does not own HTTP routes, authorization, account deletion-lock acquisition/release, primary account-directory CRUD or Minecraft skin-provider calls.

## Regression coverage

- `tests/rekey-owner-handoff.test.js` verifies the conditional stale-destination owner handoff SQL and deterministic manager ordering.
- `tests/account-deletion-lock.test.js` verifies both-side deletion-lock rejection and atomic transfer of personal settings and event state.
- `tests/orphaned-owner-repair.test.js` covers both stale-owner recovery and delayed binding of an approved ownerless territory when a verified nickname/username uniquely matches `owner_input`; these ownership-repair flows remain outside this identity-transfer extraction.
