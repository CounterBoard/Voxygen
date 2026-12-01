# Territory ownership recovery service extraction

**Date:** 2026-12-02

## Scope

Moved stale-owner repair, delayed binding of previously unclaimed approved territories, the explicit founder-claim endpoint handler and their conditional SQL builders from `bot/src/worker.js` into `bot/src/features/territories/ownership-service.js`.

The Worker still owns route dispatch and injects auth, database initialization, JSON response, visual-equipment and achievement dependencies. Existing callers in profile loading, managed-user listing and managed-user editing continue to invoke the same background repair operation.

## Preserved behavior

- Only verified users with a non-empty nickname can trigger background owner recovery.
- Stale-owner and unclaimed-owner matching still require a unique verified identity and are repeated inside conditional SQL writes.
- Ownership writes and guarded membership/manager cleanup retain their existing D1 batch boundaries.
- Equipment reconciliation and achievement evaluation remain best-effort post-write effects.
- The explicit claim endpoint keeps its auth checks, status codes, response payloads, idempotent already-owner behavior and race handling.
- No database schema, API path, authorization rule, Telegram notification or frontend contract changed.

## Regression coverage

Updated the SQL-focused orphaned-owner and founder-claim tests to import the service builders directly. Account-removal and Telegram-ID-rekey handoff tests remain separate and unchanged.
