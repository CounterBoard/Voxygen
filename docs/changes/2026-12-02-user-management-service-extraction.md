# User management service extraction

**Date:** 2026-12-02

## Scope

Moved managed-user directory synchronization/listing, inspector registration, pre-registration claims, managed-account edits, legacy removed-account purge and managed-account deletion from `bot/src/worker.js` into `bot/src/features/users/management-service.js`.

The Worker keeps the same HTTP routes and composes the service with existing identity-transfer, territory-ownership-recovery and account-cleanup services. Those services remain the sole owners of their respective transactional operations.

## Preserved behavior

- Main-inspector authorization, input validation, status codes, response payloads and endpoint paths.
- Manual versus auto-linked directory update semantics, verified-user filtering, sort ordering and pre-registration visibility.
- Deletion-lock checks, D1 batch boundaries and trigger-backed race protection.
- Duplicate nickname handling, profile/directory/territory nickname synchronization, ownership repair and recruitment contact cleanup.
- Atomic Telegram-ID transfer and post-commit skin refresh behavior.
- Durable deletion-lock acquisition, required relation cleanup, lock retention on failure and legacy purge continuation.
- No database schema, API or frontend contract changes.

## Regression coverage

Updated account-deletion-lock tests to inspect the new user management module for registration, profile edits, directory synchronization, managed deletion and legacy purge invariants.
