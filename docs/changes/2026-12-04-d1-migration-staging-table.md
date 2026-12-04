# D1 membership migration staging table note

Date: 2026-12-04

Clarified the distinction between DDL table creation statements and the final persistent D1 inventory:

- The legacy membership conversion creates a temporary `city_memberships_multi` staging table.
- Rows are copied into the staging table and it is renamed to `city_memberships`.
- `city_memberships_multi` is not a separate persistent application table and is intentionally excluded from the 43-table inventory.

No migration or database behavior changed.
