# D1 bootstrap schema and runtime initializer boundary

**Date:** 2026-12-05

Clarified that `bot/schema.sql` is only a small base-schema snapshot, not the complete current D1 schema or a standalone rebuild script.

- Documented that the backend Wrangler configuration does not define a `migrations_dir` and that the running Worker creates/upgrades feature tables through `bot/src/db/initialization.js` and its modules.
- Corrected the stale schema comment that referred to `worker.js` as the upgrade owner.
- Linked the versioned world/recruitment migrations and repeatable feature initializers to the schema source-of-truth guidance.
