# User registration and nickname moderation

**Status:** current implementation  
**Updated:** 2026-12-07  
**Runtime:** `bot/src/features/users/registration-service.js`

## Responsibility

This service owns the user-facing Minecraft nickname claim endpoint and the inspector Telegram callback that approves or rejects a pending nickname.

The API router owns `POST /api/profile/claim` method/path dispatch. Worker composes the registration handler and injects authentication, database initialization, JSON responses, Telegram formatting/client, role lookup, skin synchronization and pending-invitation delivery.

## Invariants preserved

- The claim endpoint requires an authenticated Telegram user, valid JSON and a non-empty nickname.
- The user's deletion lock is checked before the pending registration write. Database triggers remain the race barrier for concurrent deletion.
- Minecraft nickname uniqueness is case-insensitive (`lower(trim(mc_nickname))`): a preflight query returns HTTP 409 for an existing claim, while D1 INSERT/UPDATE triggers close the race between two simultaneous registrations.
- Existing `users` rows are updated to pending with XUID/skin reset exactly as before; uniqueness and database errors retain their existing HTTP mappings.
- Inspector notification still happens after the pending row is persisted. Missing inspector configuration returns HTTP 500; Telegram delivery failure returns HTTP 502 and does not silently report success.
- Only main inspectors and inspectors may process nickname callbacks. Unauthorized callbacks are answered and ignored. The callback passes the Telegram username into role resolution, preserving main-inspector access when configuration uses a username instead of a numeric Telegram ID.
- Callback handling checks the acting inspector's deletion lock before role resolution and repeats that guard inside the pending-only status UPDATE, closing the race between webhook dispatch and the moderation write. Approval also passes through the normalized nickname trigger; if another account claimed a case-variant nickname first, the callback is answered with a clear conflict instead of failing the webhook. Existing target-account deletion-lock errors, already-processed/idempotent response text, markup removal and applicant notification behavior remain intact.
- A stale rejection callback against an account that is already verified does not downgrade it: the inspector receives an explicit “already verified” response and is directed to the admin user-management recovery flow. It does not send an approval/rejection message to the applicant and does not run skin synchronization or pending-invitation delivery.
- Skin synchronization and pending-invitation delivery occur only after a new approval transition changed the account to verified. Skin errors remain best-effort and do not undo approval.

## Regression coverage

- `tests/account-deletion-lock.test.js` verifies claim and webhook-level deletion-lock handling; `tests/user-registration-service.test.js` verifies case-insensitive duplicate preflight, write-time conflict handling, moderation conflict handling, deletion-lock guards and stale rejection behavior.
- `tests/webhook-security.test.js` continues to exercise webhook authentication and dispatch through the Worker.
