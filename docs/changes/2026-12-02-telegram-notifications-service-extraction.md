# Telegram notification service extraction

**Date:** 2026-12-02

## Scope

Moved territory notification preference checks, resident/manager broadcasts, direct manager membership notices and banker purchase notifications from `bot/src/worker.js` into `bot/src/telegram/notifications.js`.

Worker now composes one notification service and injects its handlers into the existing feature modules.

## Preserved behavior

- Explicit preferences and default manager-only notification policy.
- Resident broadcast inclusion rules, actor exclusion and sequential delivery.
- Direct manager notices bypassing resident preference filtering.
- Telegram error logging/continuation and best-effort purchase notifications.
- Existing message text, parse modes, markup, HTML formatting and recipient queries.
- No API, schema or frontend contract changes.

## Regression coverage

Added notification-service tests for preference defaults, broadcast gating, direct manager delivery and banker purchase notifications.
