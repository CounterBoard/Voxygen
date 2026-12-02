# Database initialization and schema migrations

**Updated:** 2026-12-02

## Responsibility boundaries

- `bot/src/db/initialization.js` is the coordinator. It exposes the existing initializer methods, owns world/recruitment/map/events caches, and preserves retry-after-failure semantics and dependency ordering.
- `bot/src/db/migrations/world-schema.js` owns the versioned world schema migration `2026-11-v41`.
- `bot/src/db/migrations/recruitment-schema.js` owns the versioned recruitment schema migration `2026-10-v25`.
- `bot/src/db/initializers/account-and-territory.js` owns manager-change, approval-session and user-directory table setup.
- `bot/src/db/initializers/user-preferences.js` owns user and territory-notification preferences, additive column reconciliation and deletion-lock triggers.
- `bot/src/db/initializers/global-settings.js` owns global theme-access and override tables.
- `bot/src/db/initializers/events-schema.js` owns events, reminders, idempotency records, bank transaction schema and related deletion-lock triggers.
- `bot/src/db/initializers/map-settings.js` owns the map publication `app_settings` table.

## Compatibility invariants

The extraction is organizational only. Do not reorder DDL or dependent initializer calls. Keep the existing schema versions, table and column definitions, indexes, trigger names and predicates, data cleanup SQL, and duplicate-column handling. Keep manager-change, approval-session and user-directory setup repeatable as before. Preserve separate per-environment WeakMap promise caches, in-flight promise reuse, and cache deletion after rejected initialization for the initializers that were cached before extraction.

The world schema migration still invokes manager-change setup before the relevant dependent guards and user-directory setup in its original position. Event initialization still awaits world schema initialization before creating event tables. User-preference initialization still awaits world schema initialization first.

## Verification

Run the full test suite and production build, then check all new initializer modules and bundle the Worker with Wrangler. Manual verification should include event/reminder flows, profile settings, global settings, recruitment, map settings, approval sessions and manager-change workflows.
