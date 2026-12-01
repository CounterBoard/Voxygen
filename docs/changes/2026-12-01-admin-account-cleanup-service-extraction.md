# Admin account cleanup service extraction

**Date:** 2026-12-01

## Scope

Moved the account relation-cleanup workflow from `bot/src/worker.js` into `bot/src/features/admin-tools/account-cleanup-service.js`. Worker still owns endpoint authorization, durable deletion-lock acquisition/release, primary account-row deletion and legacy purge orchestration.

## Preserved behavior

- Historical comment and screenshot authorship is snapshotted without overwriting existing names.
- Approved territory ownership is conditionally transferred to the earliest eligible verified manager; the manager role is removed only after a successful handoff.
- Recruitment contacts, manager relations, memberships, pending invitations, personal settings, event reminders/requests, manager workflows, votes, inspector state, inventory and currency are cleaned in the existing order.
- Territory equipment reconciliation remains a required step; any failure propagates so the Worker retains the deletion lock and leaves primary account rows intact.
- Existing schema triggers, lock semantics, route contracts, authorization and response payloads are unchanged.

No identity rekeying, territory deletion, financial transfer logic, schema migration or owner-recovery behavior was changed.
