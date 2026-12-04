# Worker routing and scheduled runtime

**Status:** current implementation  
**Updated:** 2026-12-05

## HTTP routing

The HTTP router in bot/src/http/router.js owns the ordered API method/path dispatch table. It receives already-composed feature handlers and shared dependencies from Worker; it does not initialize databases or create feature services.

The router preserves:
- OPTIONS preflight and CORS response behavior.
- Exact route paths, methods, route ordering and dynamic ID decoding.
- Endpoint-specific injected dependencies for admin awards, sticker delivery, global settings, FAQ and home-feature-button handlers.
- Request ID forwarding to the streamed map publication handler.
- Root service descriptor and the existing 404 response.

Worker retains the outer request lifecycle: request ID creation, route-error handling, response diagnostics, X-Request-ID and Server-Timing headers.

The Telegram ingress is a separate route: `POST /api/webhook`. Its secret validation, account-deletion lock gate and update dispatch sequence are documented in [TELEGRAM_WEBHOOK.md](./TELEGRAM_WEBHOOK.md). Do not apply Mini App Init Data auth to this server-to-server ingress; it has its own Telegram secret-token check.

## Scheduled runtime

The backend Worker is configured in `bot/wrangler.toml` with the cron expression `* * * * *` (once per minute). Cloudflare invokes the Worker's `scheduled(controller, env, ctx)` entry point; the Worker delegates to the coordinator in `bot/src/scheduler.js`. The coordinator uses `controller.scheduledTime` as the task timestamp when provided, otherwise the current runtime time.

The scheduled-task coordinator runs work in this order:

1. Deliver event reminders.
2. Purge expired events.
3. Expire manager-change requests.
4. Retry pending invitation notifications.

Each task retains its own diagnostic event and failure handling. A failure does not prevent later tasks from running; after all tasks are attempted, the first captured error is rethrown to the Worker runtime. The one-minute cron cadence is the configured invocation frequency, not a guarantee that every task completes within one minute or that external Telegram delivery succeeds.

## Regression coverage

- `tests/api-router.test.js` covers preflight, health, normal route dispatch, root descriptor and not-found behavior.
- `tests/scheduler.test.js` covers execution order and continue-then-rethrow failure semantics.
- `tests/route-auth-matrix.test.js`, `tests/auth-response.test.js` and `tests/webhook-security.test.js` continue to exercise the integrated Worker runtime.
