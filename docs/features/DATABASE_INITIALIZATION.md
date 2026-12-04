# Database initialization and schema migrations

**Updated:** 2026-12-03

## Responsibility boundaries

- `bot/src/db/initialization.js` is the coordinator. It exposes the existing initializer methods, owns world/recruitment/map/events caches, and preserves retry-after-failure semantics and dependency ordering.
- `bot/src/db/migrations/world-schema.js` owns the versioned world schema migration `2026-12-v42`.
- `bot/src/db/migrations/recruitment-schema.js` owns the versioned recruitment schema migration `2026-10-v25`.
- `bot/src/db/initializers/account-and-territory.js` owns manager-change, approval-session and user-directory table setup.
- `bot/src/db/initializers/user-preferences.js` owns user and territory-notification preferences, additive column reconciliation and deletion-lock triggers.
- `bot/src/db/initializers/global-settings.js` owns global theme-access and override tables.
- `bot/src/db/initializers/events-schema.js` owns events, reminders, idempotency records, bank transaction schema and related deletion-lock triggers.
- `bot/src/db/initializers/map-settings.js` owns the map publication `app_settings` table.

## Compatibility invariants

The extraction is organizational only. Do not reorder DDL or dependent initializer calls. Keep the existing table and column definitions, indexes, trigger names and predicates, and duplicate-column handling. The `2026-12-v42` world migration intentionally drops the obsolete `vox_grid` table and its data with `DROP TABLE IF EXISTS`; do not recreate it in future schema initialization. Keep manager-change, approval-session and user-directory setup repeatable as before. Preserve separate per-environment WeakMap promise caches, in-flight promise reuse, and cache deletion after rejected initialization for the initializers that were cached before extraction.

The world schema migration still invokes manager-change setup before the relevant dependent guards and user-directory setup in its original position. Event initialization still awaits world schema initialization before creating event tables. User-preference initialization still awaits world schema initialization first.

The legacy membership-table conversion uses a temporary staging name `city_memberships_multi`: the migration copies rows into it and then renames it to the persistent `city_memberships` table. `city_memberships_multi` is therefore not a final D1 table and must not be added to the application table inventory.

## Verification

Run the full test suite and production build, then check all new initializer modules and bundle the Worker with Wrangler. Manual verification should include event/reminder flows, profile settings, global settings, recruitment, map settings, approval sessions and manager-change workflows.
