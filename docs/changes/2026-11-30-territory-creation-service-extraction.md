# Territory creation service extraction

**Date:** 2026-11-30

## Scope

Moved the existing `POST /api/territories` handler into `bot/src/features/territories/creation-service.js`. The Worker keeps the route and injects the existing Telegram authentication, role lookup, database initialization, coordinate validation, formatting, notification and achievement dependencies.

## Preserved behavior

- Telegram initData verification and the existing 401 response.
- World-table initialization and main-inspector role resolution.
- Verified Minecraft nickname requirement for non-main-inspector users.
- Existing territory name, owner and coordinate validation and response messages.
- Verified owner lookup, palette/accent selection, D1 insert fields and pending/approved status.
- Direct main-inspector creation and best-effort achievement evaluation.
- Inspector chat notification, callback payloads, and pending-row cleanup when Telegram delivery fails.
- Existing HTTP path, method, request/response payloads, authorization and database schema.

## Boundaries

Territory approval callbacks, nickname moderation, territory deletion, owner transfer and financial logic remain unchanged in the Worker or their existing modules.
