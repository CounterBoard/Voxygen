# Worker router and scheduler extraction

**Date:** 2026-12-02

## Scope

Moved the full ordered HTTP path/method dispatch table into bot/src/http/router.js and the scheduled-task sequence into bot/src/scheduler.js.

Worker remains the composition root and runtime adapter: it creates feature services, injects them into the router, creates the scheduled handler, and retains request IDs, outer error handling, response diagnostics and headers.

## Preserved behavior

- All API route paths, methods, route ordering, endpoint-specific dependencies and response payloads.
- OPTIONS/CORS behavior, root descriptor, 404 response and map-upload request ID forwarding.
- Cron task order, per-task diagnostics, continue-after-error behavior and first-error rethrow.
- No database schema, API or frontend contract changes.

## Regression coverage

Added focused router dispatch and scheduled orchestration tests; existing integrated Worker route/auth/webhook tests remain in place.
