# Database initialization and schema migrations

**Updated:** 2026-12-06

## Bootstrap schema versus runtime schema

`bot/schema.sql` is a small base-schema snapshot containing only the initial `territories`, `users`, `recruitment` and `inspectors` tables. It is not the complete current D1 schema and must not be treated as a standalone rebuild/restore script. The backend Wrangler configuration has no `migrations_dir`; the running Worker creates and upgrades the rest of the schema through the initializer modules listed below.

For an existing database, `bot/src/worker.js` wires `createDatabaseInitialization` from `bot/src/db/initialization.js`; feature handlers call the relevant `ensure*` method before using their tables. The coordinator runs the versioned world (`2026-12-v45`) and recruitment (`2026-10-v25`) migrations and the repeatable feature initializers. Do not infer the deployed schema from `bot/schema.sql` alone; inspect the runtime initializers and the actual D1 database when validating production state.

## Responsibility boundaries

- `bot/src/db/initialization.js` is the coordinator. It exposes the existing initializer methods, owns world/recruitment/map/events caches, and preserves retry-after-failure semantics and dependency ordering.
- `bot/src/db/migrations/world-schema.js` owns the versioned world schema migration `2026-12-v45`.
- `bot/src/db/migrations/recruitment-schema.js` owns the versioned recruitment schema migration `2026-10-v25`.
- `bot/src/db/initializers/account-and-territory.js` owns manager-change, approval-session and user-directory table setup.
- `bot/src/db/initializers/user-preferences.js` owns user and territory-notification preferences, additive column reconciliation and deletion-lock triggers.
- `bot/src/db/initializers/global-settings.js` owns global theme-access and override tables.
- `bot/src/db/initializers/events-schema.js` owns events, reminders, idempotency records, bank transaction schema and related deletion-lock triggers.
- `bot/src/db/initializers/map-settings.js` owns the map publication `app_settings` table.

## Compatibility invariants

The extraction is organizational only. Do not reorder DDL or dependent initializer calls. Keep the existing table and column definitions, indexes, trigger names and predicates, and duplicate-column handling. The `2026-12-v45` world migration intentionally drops the obsolete `vox_grid` table and its data with `DROP TABLE IF EXISTS`; do not recreate it in future schema initialization. Version v43 installed deletion-lock triggers for banker visual-discount operation records; v44 added recovery for a partially completed city-membership staging migration; v45 adds case-insensitive Minecraft nickname guards and an expression index, so existing v44 databases receive these protections instead of returning early. Keep manager-change, approval-session and user-directory setup repeatable as before. Preserve separate per-environment WeakMap promise caches, in-flight promise reuse, and cache deletion after rejected initialization for the initializers that were cached before extraction.

The world schema migration still invokes manager-change setup before the relevant dependent guards and user-directory setup in its original position. Event initialization still awaits world schema initialization before creating event tables. User-preference initialization still awaits world schema initialization first.

The legacy membership-table conversion uses a temporary staging name `city_memberships_multi`: the migration copies rows into it and then renames it to the persistent `city_memberships` table. If a previous run stopped after dropping the original table, v44 restores the staging table; if an empty composite table was recreated, v44 merges the staged rows with `INSERT OR IGNORE` before dropping the staging table. `city_memberships_multi` is therefore not a final D1 table and must not be added to the application table inventory.

## Verification

Run the full test suite and production build, then check all new initializer modules and bundle the Worker with Wrangler. Manual verification should include event/reminder flows, profile settings, global settings, recruitment, map settings, approval sessions and manager-change workflows.
