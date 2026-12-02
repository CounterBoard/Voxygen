# Database initializer decomposition

**Date:** 2026-12-02

## What changed

- Kept `db/initialization.js` as the coordinator and public composition boundary.
- Moved manager-change, approval-session and user-directory setup into `db/initializers/account-and-territory.js`.
- Moved user preferences and global settings into separate initializer factories while preserving their original per-environment WeakMap caches and retry behavior.
- Moved event table setup into `db/initializers/events-schema.js`; it still awaits world schema initialization first.
- Moved map `app_settings` table setup into `db/initializers/map-settings.js`, retaining the coordinator's cache.
- Moved the versioned recruitment schema migration into `db/migrations/recruitment-schema.js`, retaining its schema version and coordinator cache.
- Updated account-deletion-lock source-contract tests to inspect the new module locations and documented the new boundaries.

## Compatibility

No DDL, schema version, table/column definition, index, trigger name or predicate, SQL cleanup, duplicate-column handling, API contract or initializer method exposed to Worker is intentionally changed. Existing dependency ordering, caching semantics, concurrency sharing and retry-after-failure behavior are preserved.

## Validation

- `npm test`
- `npm run build`
- `node --check` for every new DB module and `initialization.js`
- Wrangler Worker dry-run bundle
