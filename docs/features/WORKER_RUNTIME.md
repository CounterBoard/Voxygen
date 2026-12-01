# Worker routing and scheduled runtime

**Status:** current implementation  
**Updated:** 2026-12-02

## HTTP routing

The HTTP router in bot/src/http/router.js owns the ordered API method/path dispatch table. It receives already-composed feature handlers and shared dependencies from Worker; it does not initialize databases or create feature services.

The router preserves:
- OPTIONS preflight and CORS response behavior.
- Exact route paths, methods, route ordering and dynamic ID decoding.
- Endpoint-specific injected dependencies for admin awards, sticker delivery, global settings, FAQ and home-feature-button handlers.
- Request ID forwarding to the streamed map publication handler.
- Root service descriptor and the existing 404 response.

Worker retains the outer request lifecycle: request ID creation, route-error handling, response diagnostics, X-Request-ID and Server-Timing headers.

## Scheduled runtime

The scheduled-task coordinator in bot/src/scheduler.js runs work in this order:

1. Deliver event reminders.
2. Purge expired events.
3. Expire manager-change requests.
4. Retry pending invitation notifications.

Each task retains its own diagnostic event and failure handling. A failure does not prevent later tasks from running; after all tasks are attempted, the first captured error is rethrown to the Worker runtime.

## Regression coverage

- tests/api-router.test.js covers preflight, health, normal route dispatch, root descriptor and not-found behavior.
- tests/scheduler.test.js covers execution order and continue-then-rethrow failure semantics.
- tests/route-auth-matrix.test.js, tests/auth-response.test.js and tests/webhook-security.test.js continue to exercise the integrated Worker runtime.
