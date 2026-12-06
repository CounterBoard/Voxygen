# 2026-12-06 — World schema v43

The banker visual-discount deletion-lock triggers were added to `world-schema.js`, but the initializer returns early when `voxygen_schema_meta.world_schema_version` matches the current version. Existing databases already on v42 would therefore skip the new trigger DDL.

Changes:
- Bump `WORLD_SCHEMA_VERSION` from `2026-12-v42` to `2026-12-v43`.
- Apply `guard_visual_discount_operations_deletion_lock_insert` and `_update` to existing v42 databases.
- Add a migration regression test proving that v42 proceeds through the migration, installs both triggers, and records v43 last.
- Update the database initialization guide, architecture map and `Functional_System.txt`.

The migration's existing DDL and data cleanup operations are repeatable: table/index/trigger creation uses `IF NOT EXISTS`, historical backfills are idempotent or limited to missing values, and legacy cleanup safely tolerates already-removed rows.
