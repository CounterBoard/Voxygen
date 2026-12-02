# Event backend service decomposition

**Date:** 2026-12-02

## What changed

- Split event payload validation and pure calendar/price rules into `bot/src/features/events/rules.js`.
- Split reminder persistence, expiry cleanup, stale-claim recovery, delivery leases, retry/backoff and Telegram delivery into `bot/src/features/events/reminders-service.js`.
- Kept event listing and create/edit/delete workflows in `bot/src/features/events/service.js`, which composes the two focused modules.
- Preserved the existing `createEventsService` return shape so Worker, HTTP router and scheduler do not need a contract change.
- Added focused tests for the reminder lifecycle service and authenticated reminder removal.
- Updated the event feature guide and architecture map.

## Compatibility and invariants

No event endpoint, HTTP method, request/response payload, authorization condition, territory eligibility rule, database schema, SQL predicate/order, creation idempotency behavior, reminder status transition, claim-token guard, retry delay, notification text or scheduled-task order was intentionally changed. Expiry cleanup remains one atomic D1 batch. Reminder removal remains scoped to the authenticated Telegram user.

## Validation

- `npm test`
- `npm run build`
- `node --check bot/src/features/events/service.js`
- `node --check bot/src/features/events/rules.js`
- `node --check bot/src/features/events/reminders-service.js`
- Wrangler Worker dry-run bundle
