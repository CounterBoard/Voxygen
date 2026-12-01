# Territory ownership recovery and founder claims

**Status:** current implementation  
**Updated:** 2026-12-02  
**Runtime:** `bot/src/features/territories/ownership-service.js`

## Responsibility

This service owns two related paths for resolving a territory's founder identity:

1. Background repair when an approved territory still points to a stale Telegram ID, or has no Telegram owner but retains the original `owner_input`.
2. Explicit claim through `POST /api/territories/claim-owner` when a verified user proves that the stored nickname or Telegram username refers to them.

The Worker retains HTTP route dispatch. The service receives authentication, lazy schema initialization, JSON responses, visual-equipment reconciliation and achievement evaluation through injected dependencies.

## Background repair invariants

- Invalid Telegram IDs and empty nicknames are ignored. Only users whose current account status is `verified` can trigger repair.
- A stale owner is considered only for approved territories with a non-null owner ID whose current owner row is not a verified user and whose stored `owner_input` matches the verified user's Minecraft nickname.
- The nickname must identify exactly one verified user. The conditional UPDATE repeats the stale-owner, verified-user, nickname and uniqueness checks at write time; a pre-read alone never grants ownership.
- The owner update and subsequent stale manager/member cleanup are submitted in one D1 batch. Cleanup statements are conditional on the territory actually having the new owner after the update.
- Equipment reconciliation occurs only after a successful ownership change and remains best-effort; errors are logged without undoing the committed repair.
- Unclaimed territories are considered only when `owner_telegram_id IS NULL` and `owner_input` matches the verified user's nickname or Telegram username. The matching identity must again be unique and is revalidated by the conditional UPDATE.
- On successful delayed binding, duplicate membership and manager rows for the new owner are removed in the same batch, then achievement evaluation is attempted best-effort.
- The background repair routine continues processing multiple matching territories sequentially, preserving its existing ordering and per-territory batch boundaries.

## Explicit founder claim invariants

- The endpoint requires an authenticated user and an approved territory.
- Repeating a claim by the current owner returns `{ ok: true, changed: false }`. A territory already owned by someone else is rejected.
- The claimant must be verified and have a non-empty Minecraft nickname. The stored `owner_input` must match that nickname or the claimant's Telegram username (case-insensitive, optional leading @).
- The claim UPDATE rechecks that the territory is still unclaimed and that the same live user row remains verified with a non-empty nickname and matching identity.
- Ownership assignment, removal of duplicate membership and manager rows, and conditional cleanup are kept in one D1 batch.
- If the conditional update loses a race, the service rereads the owner: a claim already completed by this user is idempotent success; a different owner produces HTTP 409.
- Achievement evaluation runs only after a successful claim and remains best-effort, preserving the existing response behavior.

## Regression coverage

- `tests/orphaned-owner-repair.test.js` verifies stale-owner conditional revalidation, uniqueness checks and exact SQL bindings for both stale and unclaimed repairs.
- `tests/claim-territory-owner.test.js` verifies live verified-user revalidation and that owner identity fields are read from the same user row validated by the UPDATE.
- `tests/account-owner-handoff.test.js` and `tests/rekey-owner-handoff.test.js` continue to cover the separate account-deletion and Telegram-ID-transfer ownership handoff paths.
