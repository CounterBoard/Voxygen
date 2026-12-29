# Database initialization and schema migrations

**Updated:** 2026-12-29

## Bootstrap schema versus runtime schema

`bot/schema.sql` is a small base-schema snapshot containing only the initial `territories`, `users`, `recruitment` and `inspectors` tables. It is not the complete current D1 schema and must not be treated as a standalone rebuild/restore script. The backend Wrangler configuration has no `migrations_dir`; the running Worker creates and upgrades the rest of the schema through the initializer modules listed below.

For an existing database, `bot/src/worker.js` wires `createDatabaseInitialization` from `bot/src/db/initialization.js`; feature handlers call the relevant `ensure*` method before using their tables. The coordinator runs the versioned world (`2026-12-v47`) and recruitment (`2026-10-v25`) migrations and the repeatable feature initializers. Do not infer the deployed schema from `bot/schema.sql` alone; inspect the runtime initializers and the actual D1 database when validating production state.

## Responsibility boundaries

- `bot/src/db/initialization.js` is the coordinator. It exposes the existing initializer methods, owns world/recruitment/map/events caches, and preserves retry-after-failure semantics and dependency ordering.
- `bot/src/db/migrations/world-schema.js` owns the versioned world schema migration `2026-12-v47`.
- `bot/src/db/migrations/recruitment-schema.js` owns the versioned recruitment schema migration `2026-10-v25`.
- `bot/src/db/initializers/account-and-territory.js` owns manager-change, approval-session and user-directory table setup.
- `bot/src/db/initializers/user-preferences.js` owns user and territory-notification preferences, additive column reconciliation and deletion-lock triggers.
- `bot/src/db/initializers/global-settings.js` owns global theme-access and override tables.
- `bot/src/db/initializers/events-schema.js` owns events, reminders, idempotency records, bank transaction schema and related deletion-lock triggers.
- `bot/src/db/initializers/map-settings.js` owns the map publication `app_settings` table.

## World schema version history

- **v43** installed deletion-lock triggers for banker visual-discount operation records.
- **v44** added recovery for a partially completed city-membership staging migration.
- **v45** added case-insensitive Minecraft nickname guards and an expression index. The migration also intentionally drops the obsolete `vox_grid` table and its data with `DROP TABLE IF EXISTS`; the current Worker no longer exposes the Vox Grid API. Do not recreate this table as part of future schema initialization.
- **v47** adds `screenshot_media_messages` and its lookup index, adds `comment_replies.author_mc_nickname`, and backfills reply-author nickname snapshots. It also replaces two deletion-lock update triggers so an old locked ID can be detached while assigning a new locked ID remains blocked.

## Compatibility and retry invariants

A v45-to-v47 upgrade runs the full world initializer body because the stored version does not equal v47; it is not a narrowly scoped two-statement migration. Earlier schema reconciliation and historical cleanup statements are therefore encountered again. The legacy marker cleanup, inspector-rating transfer/deduplication and pending-invitation normalization must remain understood as part of this upgrade review, even though a successfully completed v45 database should already have passed those earlier operations and should have the associated uniqueness constraints.

The world version marker is written only after the initializer's DDL, data updates and index/trigger setup complete. Initialization is not wrapped in one explicit transaction, so an interrupted upgrade can leave a partially upgraded schema while retaining the previous version marker. Additive DDL uses existing-column checks or duplicate-column handling; the city-membership conversion uses a staging table and recovery checks so a retry can restore rows after the known interruption points. Both v47 deletion-lock update-trigger replacements execute each DROP/CREATE pair in one D1 batch. If either replacement fails, the batch rolls back and the old trigger remains installed; the previous version marker is also retained, so a later initializer run can retry without exposing a protection gap. The legacy marker cleanup, inspector-rating deduplication and customization-category cleanup propagate errors instead of silently swallowing them, so a failed cleanup cannot be followed by a successful version-marker write; each operation is safe to retry. Retained comment, screenshot and reply nickname snapshots are backfilled in one checked pass after the user directory is ensured; redundant earlier best-effort backfills were removed. Do not move the version write earlier or remove the staging recovery.

Keep the existing table and column definitions, indexes, trigger names and predicates, and dependent initializer order. The world schema migration still invokes manager-change setup before the relevant dependent guards and user-directory setup in its original position. Event initialization still awaits world schema initialization before creating event tables. User-preference initialization still awaits world schema initialization first.

The legacy membership-table conversion uses a temporary staging name `city_memberships_multi`: the migration copies rows into it and then renames it to the persistent `city_memberships` table. If a previous run stopped after dropping the original table, v44 restores the staging table; if an empty composite table was recreated, v44 merges the staged rows with `INSERT OR IGNORE` before dropping the staging table. `city_memberships_multi` is therefore not a final D1 table and must not be added to the application table inventory.

Preserve separate per-environment WeakMap promise caches, in-flight promise reuse, and cache deletion after rejected initialization. Manager-change, approval-session and user-directory setup remain repeatable as before.

## Verification

Run the full test suite and production build, then check Worker syntax and bundle the Worker with Wrangler. The v45-to-v47 SQLite integration test exercises the actual migration function against a v45-shaped schema and verifies preservation of comments, screenshots, replies, city memberships and player ratings, migration of inspector ratings, nickname backfills, and creation of screenshot media tracking. It complements—not replaces—verification against a representative Cloudflare D1/staging database.

Manual verification should include event/reminder flows, profile settings, global settings, recruitment, map settings, approval sessions and manager-change workflows. Never use production D1 as a migration test database.
