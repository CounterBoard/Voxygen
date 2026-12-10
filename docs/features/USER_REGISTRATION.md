# User registration and nickname moderation

**Status:** current implementation  
**Updated:** 2026-12-10  
**Runtime:** `bot/src/features/users/registration-service.js`

## Responsibility

This service owns the user-facing Minecraft nickname claim endpoint and the inspector Telegram callback that approves or rejects a pending nickname.

The API router owns `POST /api/profile/claim` method/path dispatch. Worker composes the registration handler and injects authentication, database initialization, JSON responses, Telegram formatting/client, role lookup, skin synchronization and pending-invitation delivery.

## Invariants preserved

- The claim endpoint requires an authenticated Telegram user, valid JSON and a non-empty nickname.
- The profile nickname-claim form uses the full available profile-card content width: the field wrapper, input and confirmation button all stretch to the same content edges.
- The user's deletion lock is checked before the pending registration write. Database triggers remain the race barrier for concurrent deletion.
- Minecraft nickname uniqueness is case-insensitive (`lower(trim(mc_nickname))`): a preflight query returns HTTP 409 for an existing claim, while D1 INSERT/UPDATE triggers close the race between two simultaneous registrations.
- Existing `users` rows are updated to pending with XUID/skin reset exactly as before; uniqueness and database errors retain their existing HTTP mappings.
- Inspector notification still happens after the pending row is persisted. Missing inspector configuration returns HTTP 500; Telegram delivery failure returns HTTP 502 and does not silently report success.
- Only main inspectors and inspectors may process nickname callbacks. Unauthorized callbacks are answered and ignored. The callback passes the Telegram username into role resolution, preserving main-inspector access when configuration uses a username instead of a numeric Telegram ID.
- Callback handling checks the acting inspector's deletion lock before role resolution and repeats that guard inside the pending-only status UPDATE, closing the race between webhook dispatch and the moderation write. Approval also passes through the normalized nickname trigger; if another account claimed a case-variant nickname first, the callback is answered with a clear conflict instead of failing the webhook. Existing target-account deletion-lock errors, already-processed/idempotent response text, markup removal and applicant notification behavior remain intact.
- Rejection changes only a pending registration to `rejected`; rejected and pending accounts are excluded from the main-inspector managed-users directory, which is built from verified accounts.
- The rejected nickname remains stored with the `rejected` registration record for moderation/history, but the profile client must not display it to the applicant: show the existing `Ник не указан` placeholder and keep the nickname claim field available so the user can enter a replacement and submit a new pending request. The profile must not add a separate rejection label; the applicant is informed by the bot message `❌ Заявка на регистрацию отклонена`. A new claim is allowed because the registration upsert blocks only already verified accounts.
- Skin synchronization and pending-invitation delivery occur only after the account is actually verified. Skin errors remain best-effort and do not undo approval.

## Regression coverage

- `tests/account-deletion-lock.test.js` verifies claim and webhook-level deletion-lock handling; `tests/user-registration-service.test.js` verifies case-insensitive duplicate preflight, write-time conflict handling, moderation conflict handling and deletion-lock guards. `tests/profile-nickname-ui.test.js` verifies the full-width profile field and submit action.
- `tests/webhook-security.test.js` continues to exercise webhook authentication and dispatch through the Worker.
