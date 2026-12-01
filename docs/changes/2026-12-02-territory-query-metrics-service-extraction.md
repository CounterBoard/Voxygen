# Territory query, metrics and deletion service extraction

**Date:** 2026-12-02

## Scope

Moved shared manager roster and treasury-city queries into `features/territories/manager-read-service.js`, rating aggregation into `features/territories/metrics-service.js`, and territory deletion into the existing `features/territories/administration-service.js`.

Worker now composes these services and continues to own route dispatch.

## Preserved behavior

- Owner-first manager roster, current profile/skin fields, duplicate suppression and `granted_at ASC` order.
- Approved territory filtering and `created_at ASC` order for manager-city reads.
- Rating query ordering, resident one-third weight, top-two/top-five recent windows, 50/50 recent/old blend and vote count.
- Main-inspector authorization, deletion D1 batch ordering, dependent relation cleanup, 404/200 response payloads.
- No database schema, API path or frontend contract changes.

## Regression coverage

Added tests for manager read ordering/deduplication, territory metrics and the complete atomic deletion batch.
