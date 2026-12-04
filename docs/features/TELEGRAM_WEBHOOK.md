# Telegram webhook ingress and update dispatch

**Status:** current implementation  
**Updated:** 2026-12-05  
**Runtime:** `bot/src/telegram/webhook.js`, composed in `bot/src/worker.js`

## Responsibility and route

Telegram sends Bot API updates to the backend Worker through `POST /api/webhook`, registered in `bot/src/http/router.js`. This is a server-to-server ingress, not a Mini App endpoint: it does not use Telegram Web App Init Data. It has a separate secret-token guard.

Outbound Bot API requests are centralized in `bot/src/telegram/api.js`, which reads `BOT_TOKEN` from the Worker environment. Do not construct Bot API URLs or handle the bot token independently in feature services.

## Request validation

The handler applies checks in this order:

1. Validate that `TELEGRAM_WEBHOOK_SECRET` exists and matches the allowed 1–256 character format `[A-Za-z0-9_-]`. If missing or malformed, return HTTP 503 with `WEBHOOK_SECRET_NOT_CONFIGURED` (fail-closed).
2. Compare the `X-Telegram-Bot-Api-Secret-Token` header with the configured secret. A missing or incorrect value returns HTTP 403 with `INVALID_WEBHOOK_SECRET`.
3. Parse the JSON update. Invalid JSON returns HTTP 400.
4. Identify the actor from `callback_query.from`, `message.from` or `edited_message.from`. If the actor has an `account_deletion_locks` row, stop processing before user synchronization, callback handling, bank commands or other update side effects. A callback receives an alert; a message receives a notice where possible. The update is acknowledged as ignored.

The secret comparison first rejects unequal lengths and then accumulates character differences across the configured value. Never log the secret or full Telegram update payload.

The configured secret must match the `secret_token` used when registering the Telegram webhook. Store the Worker value as a secret; do not place it in source control, docs or logs. Registration itself is an external Telegram configuration step and is not performed by the request handler. See the [operations guide](../OPERATIONS_GUIDE.md) for the initial registration and secret-rotation procedure.

## Callback query dispatch

For callback updates with `callback_query.data`:

1. Best-effort upsert the Telegram user and synchronize the Telegram username.
2. Resolve the actor's current role.
3. Dispatch by callback data prefix:
   - `nickname_` → nickname registration/approval callback handler; `nickname_ok:` selects the approved branch.
   - `territory_` → only `main_inspector` passes the webhook-level role gate; other actors receive an insufficient-permissions alert.
   - `screenshot_` → territory screenshot callback handler.
   - `resident_` → resident invitation callback handler.
   - `manager_vote:` → manager-change voting callback handler.
   - Any other callback data → territory callback handler.
4. If a callback handler throws, log a bounded diagnostic, attempt to answer the callback with a generic failure alert and return HTTP 500.

The prefix gate is an early dispatch guard, not a replacement for authorization inside the domain service. Keep the service-level permission checks even when the webhook already checks a role.

## Message dispatch

For ordinary `message` updates:

1. Best-effort upsert the Telegram user and synchronize the username.
2. Notify the user about pending territory invitations.
3. Pass the update to the gem-withdrawal handler; if it handles the message, stop.
4. Pass the update to the bank-command handler; if it handles the message, stop.
5. Resolve the actor's role. Non-`main_inspector` messages are ignored after the general user/command handlers.
6. For a main inspector, pass text messages to the territory-approval conversation handler, then the visual-inventory command handler.
7. If no handler claims the message, acknowledge it as ignored.

This order is behaviorally significant. In particular, gem withdrawal and bank handling occur before the main-inspector-only branch. Do not move those handlers behind the role check without an explicit product/security decision and regression tests.

The handler currently dispatches `update.message` for message commands. `edited_message` is considered when identifying an actor for the deletion-lock guard, but is not processed as a normal command message.

## Scheduled Telegram-related work

The Worker cron is configured in `bot/wrangler.toml` as `* * * * *` (once per minute). The scheduled coordinator in `bot/src/scheduler.js` runs:

1. Event reminder delivery.
2. Expired-event cleanup.
3. Manager-change request expiry.
4. Pending invitation notification retries.

Each stage is attempted even if an earlier stage fails; the first captured error is rethrown after the sequence. See [WORKER_RUNTIME.md](./WORKER_RUNTIME.md) for the Worker lifecycle and scheduler contract, and [TELEGRAM_NOTIFICATIONS.md](./TELEGRAM_NOTIFICATIONS.md) for outbound notification preferences and delivery semantics.

## Tests and verification boundaries

- `tests/webhook-security.test.js` verifies fail-closed configuration, rejection of missing/incorrect secrets, malformed secret configuration and acceptance of a correctly authenticated empty update.
- `tests/telegram-webhook-dispatch.test.js` verifies the message handler order, that withdrawal/bank handlers run before the main-inspector gate, deletion-lock short-circuiting (including edited messages), callback prefix dispatch and the territory callback role gate.
- `tests/scheduler.test.js` verifies scheduled task order and continue-then-rethrow failure behavior.

These tests do not prove that the production webhook is registered with the matching secret, that Telegram can reach the deployed Worker, or that all real Bot API operations succeed. Verify those separately in the authorized Cloudflare/Telegram environments.
