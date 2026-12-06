# 2026-12-06 — World schema v44 recovery

World schema v44 makes the legacy `city_memberships` key migration recoverable after a partial failure.

- Before creating the persistent table, inspect both `city_memberships` and the temporary `city_memberships_multi` staging table.
- If the original table is absent, rename the staging table back to `city_memberships`.
- If a composite-key table has already been recreated while staging remains, merge staging rows with `INSERT OR IGNORE` and then drop the staging table.
- If the old single-key table still exists, continue the original copy/drop/rename sequence.
- Reject an incomplete staging schema with an explicit error instead of silently continuing with an empty membership table.
- Preserve the v43 banker visual-discount deletion-lock triggers.

Regression tests cover both recoverable intermediate states and the v43 → v44 version transition. The migration remains repeatable and records v44 only after all steps finish.