# 2026-12-06 — World schema v45 nickname uniqueness

World schema v45 makes Minecraft nickname uniqueness match the case-insensitive behavior already used by user management and territory ownership lookup.

- Add `idx_users_mc_nickname_normalized` on `lower(trim(mc_nickname))`.
- Add D1 BEFORE INSERT and BEFORE UPDATE triggers that reject case/whitespace variants already held by another non-removed account.
- Exclude the current row by its old Telegram ID in the UPDATE trigger so identity rekeying does not conflict with itself.
- Return HTTP 409 from registration and managed-user writes on a nickname conflict; Telegram moderation reports a clear conflict instead of failing the webhook.
- Add tests for early duplicate detection, concurrent trigger conflicts, moderation conflict handling and the v44 → v45 migration.

The migration does not automatically delete or rename any pre-existing duplicate accounts. Those require explicit reconciliation; new duplicates are blocked at the D1 write boundary.