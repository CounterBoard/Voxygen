# Territory manager read queries

**Status:** current implementation  
**Updated:** 2026-12-02  
**Runtime:** `bot/src/features/territories/manager-read-service.js`

## Responsibility

Provides the shared read models used by territory membership, customization, treasury and visual services:

- Ordered current founder/mayor roster for an approved territory, with the primary owner first and duplicate manager rows removed.
- Approved territories where a Telegram user is the primary owner or has a manager row.

## Invariants preserved

- A missing/invalid territory ID returns an empty manager list.
- The manager roster is available only for approved territories and preserves `granted_at ASC` ordering.
- The primary owner is resolved from the current user row, falling back to the stored territory username, and is emitted first with the existing founder role and skin URL fields.
- Duplicate owner rows in `territory_managers` are suppressed without changing the order of other managers.
- Treasury manager cities include only approved territories and preserve `created_at ASC` ordering.

## Regression coverage

- `tests/territory-query-and-admin-services.test.js` covers approved filters, deterministic ordering, owner-first behavior and duplicate suppression.
