# Voxygen data lifecycle audit

Status: in progress. This document records the current code-derived inventory and confirmed lifecycle gaps. It is not a migration plan and does not authorize deleting live D1 rows.

## Goals and invariants

- Preserve the current, non-deleted user registry and the identity data required to authenticate and operate those accounts.
- Keep data only while it serves an active product function, security/idempotency, financial accounting, or an explicitly approved historical purpose.
- Do not retain legacy payloads or deleted operational entities merely for backward compatibility.
- Every transient record must have a defined terminal state and a cleanup deadline.
- Deleting an account removes its profile and all account-owned operational data. The only account-created records retained are its reviews/comments (including their replies), screenshots and events. All ratings (including inspector ratings) and every other account-linked operational/history row are deleted. Retained content keeps its original author attribution; a reused Telegram ID or transfer target must never inherit another account's content or permissions. Do not retain a separate identity row merely because an account was deleted.
- Schema changes and data cleanup must be backed up, dependency-checked, tested, and separately reviewed. No live D1 data was modified by this audit.

## Current code-managed table inventory

The current schema/initializer sources declare 44 application tables. The Cloudflare-managed `_cf_KV` table is excluded from this inventory.

| Domain | Tables | Preliminary lifecycle |
|---|---|---|
| Identity and access | `users`, `user_directory`, `pre_registered_users`, `inspectors`, `account_deletion_locks` | Preserve active identities and the user directory. Hidden/pre-registered records need a clear expiry or removal rule. Deletion locks are temporary safety guards; failed deletions need monitored recovery. |
| Territories and membership | `territories`, `recruitment`, `city_memberships`, `territory_managers`, `city_invites`, `territory_notification_preferences`, `territory_approval_sessions`, `manager_change_requests`, `manager_change_votes` | Keep current territories, memberships and manager assignments. Invites, approval sessions, votes and manager-change requests are workflow records and need bounded retention. |
| Events | `events`, `event_reminders`, `event_create_requests` | Events survive creator-account deletion with all entered values intact. When a territory is deleted, its events survive but retain only the territory name as a historical snapshot; the live territory relationship and all other territory-owned data are removed. Events are removed only by the existing age-based purge or an explicit main-inspector action. Reminders remain attached to surviving events; reminders belonging to a deleted account are removed. Request keys are temporary idempotency records. |
| Community content and scores | `ratings`, `inspector_ratings`, `comments`, `comment_replies`, `screenshots` | Territory deletion removes territory-scoped content. Account deletion preserves authored reviews/comments (including replies), screenshot records and events only. It deletes both player and inspector ratings, along with all other account-linked operational/history records. Preserve screenshot and review author snapshots. Rejected screenshots are deleted immediately by both moderation paths. Retained author attribution must not be reassigned when Telegram IDs are reused. Telegram-hosted media cleanup remains a separate dependency to solve. |
| Currency and financial records | `user_currency`, `city_treasury`, `financial_operations`, `bank_transactions`, `gem_spend_log`, `visual_discount_operations` | Balances are operational state. Completed financial and gem-spend records may be necessary for accounting and idempotency; define final-state retention and anonymization rather than deleting them just because an account or territory is removed. |
| Catalog, inventory and achievements | `customization_categories`, `customization_items`, `customization_discounts`, `city_customization`, `city_items`, `user_items`, `achievement_awards` | Active catalog/configuration and currently owned items are operational. Expired discounts and orphaned inventory/achievement references need cleanup rules. |
| Awards | `territory_awards`, `telegram_award_packs`, `telegram_award_pack_stickers` | Keep while displayed or delivered by product features; remove pack stickers with their parent pack. Territory awards are territory-scoped and are removed with a deleted territory. |
| Settings and configuration | `user_preferences`, `global_setting_overrides`, `theme_access_settings`, `app_settings` | Keep current settings. User preferences should be removed with the account. Large active values are not automatically legacy data; validate their consumer before cleanup. |
| Schema metadata | `voxygen_schema_meta` | Keep current migration-version metadata. |
| Migration staging | `city_memberships_multi` | Not a steady-state product table. It is created only while migrating the old single-city membership schema and should disappear after a successful migration. Its recovery logic must remain until all deployed databases are known to have completed migration. |

## Referential-integrity structure

The schema definitions currently contain explicit foreign keys in seven steady-state application tables:
- `city_memberships.territory_id -> territories.id`;
- `territory_managers.territory_id -> territories.id`;
- `city_treasury.territory_id -> territories.id`;
- `territory_awards.territory_id -> territories.id`;
- `telegram_award_pack_stickers.pack_id -> telegram_award_packs.id`;
- `city_items.territory_id -> territories.id` and `city_items.item_id -> customization_items.id`;
- `recruitment.territory_id -> territories.id`.

The migration-only `city_memberships_multi` staging table also has a territory foreign key. Most other relationships (including event reminders, comments/replies, screenshots, ratings, user inventories, user preferences and financial references) are enforced only by application code. Consequently, a clean `PRAGMA foreign_key_check` does not prove that the database has no orphan references. The diagnostics now checks several important application-level user and territory references independently.

A target schema should add database-level constraints where the relationship is unambiguous and stable. Historical/ledger records should use explicit retention or nullable/pseudonymous references rather than cascading away accounting history.

## Confirmed lifecycle behavior

### Territory deletion

The deletion service removes territory-scoped memberships, managers, invitations, notification preferences, comments/replies, ratings, screenshots, achievement awards, city items and customization, and then the territory itself.

The current audit branch additionally:
- preserves events and their reminders when deleting a territory, but the event must retain only the deleted territory's name as a historical snapshot; remove its live territory reference and any other territory-specific snapshot/data;
- removes all invitations for that territory rather than leaving cancelled invitation rows;
- removes `territory_notification_preferences` for that territory.

These changes affect future application operations only. Existing orphan rows in D1 are not retroactively deleted.

`gem_spend_log` is deliberately not deleted with a territory in the current implementation. It appears to be financial history; its retention and display behavior after territory deletion must be explicitly documented and tested.

### Account deletion

Account deletion follows a strict retention allowlist:

- Retain only the account's authored reviews/comments (including replies), screenshots and created events. Preserve the content and its existing author/nickname snapshots.
- Delete player ratings and inspector ratings. They must no longer contribute to territory aggregates after account deletion; recalculate affected territory scores using the remaining ratings.
- Delete all other account-linked data: profile/directory entries, roles, memberships, invites, preferences, reminders, creation-request/idempotency rows, inventories, spendable balances and account-specific operational records. Financial/account-linked rows are not exempt from this rule merely because they are historical; remove them unless they are shared territory state rather than records belonging to the deleted account. Do not change finance bot messages or their delivery behavior.
- Keep replies with their parent review/comment; do not treat them as independent account records. Preserve the existing permission model for manager replies.
- Do not create a separate retained identity record just because an account was deleted. Retained content itself carries the author attribution required for display. Identity transfer must not merge the source user's retained content with a different historical author's content or permissions; reject conflicting transfers before any mutation.
- A deleted account's events retain every entered value and remain subject only to the existing age-based purge or explicit main-inspector deletion. Remove account-specific reminders and creation-request records.

Identity transfer is distinct from account deletion. The source user's retained content and author identity may follow the source user to a new Telegram ID, but the operation must never merge that identity with a historical identity already associated with the destination Telegram ID. In particular:

- If the destination Telegram ID has a retained author-identity mapping from a previously deleted account, do not automatically combine the two identities, comments, screenshots or ratings.
- The transfer service must detect this conflict before changing any rows. Until a deliberate, separately specified conflict-resolution policy exists, fail the transfer safely and leave both identities and all their records unchanged.
- Never let the source user inherit the destination account's old content or rights, and never let a newly registered account inherit content solely because it reuses a Telegram ID.
- Preserve historical nickname snapshots; an identity transfer must not rewrite the nickname displayed on an older comment or screenshot.

Important unresolved dependencies before implementation:

1. Events currently retain `created_by` after account deletion, and the current schema declares `created_by INTEGER NOT NULL`. If Telegram IDs can later be reused, that field can falsely make a new account appear to be the creator. Preserve the event payload, but detach the deleted creator reference safely (for example, make the field nullable or use a rigorously reserved non-account value); verify all event edit/delete/read paths and deletion-lock triggers before choosing. Creator-only controls must remain unavailable after detachment.
2. Finance and gem-spend rows may retain Telegram IDs for ledger/idempotency purposes. Verify whether these IDs are required by active queries or whether an immutable nickname/reference snapshot or nullable actor field is sufficient. Never let a newly registered account inherit access to another account's financial history.
3. Screenshot rows reference Telegram-hosted media. Deleting a D1 row removes Voxygen's pointer, not the Telegram-hosted copy. Current storage uploads do not consistently persist the storage chat/message IDs needed for `deleteMessage`; pending moderation copies are sent to managers' chats. Audit media ownership and deletion capabilities before claiming physical media deletion.
4. `screenshots.moderated_by` is a moderator reference, not the screenshot author's ownership. Decide whether to null it on moderator account deletion or retain a non-identifying moderation marker; do not let an ID reused later be treated as the historical moderator.
5. `account_deletion_locks` are removed after successful deletion but intentionally remain after a failed cleanup. Keep the fail-closed behavior and provide a safe, audited recovery process; never auto-release a lock while cleanup may be incomplete.
6. Territory ownership handoff is an intentional transfer of an active territory responsibility, not a transfer of the deleted user's personal content. Verify recruitment contacts, granted_by references and manager roles separately.

### Events and screenshots

- Expired/deleted events are purged with reminders; event creation request keys are retained for 30 days when their event no longer exists.
- Rejected screenshot rows are now deleted immediately after final rejection, including their Telegram `file_id` and legacy `image_data`.
- Deleting a `file_id` from D1 removes Voxygen's reference; it does not delete media from Telegram.
- `screenshots.image_data` cannot yet be dropped safely: the screenshot retrieval path still reads and serves this field when populated. A legacy upload path can still write it. First retire that path and verify existing approved screenshots have no required inline payload.
- Current direct screenshot uploads use Telegram `file_id` and write `image_data=NULL`.

## Additional read-only diagnostics implemented in this audit branch

The next diagnostics revision reports, without exposing Telegram IDs:
- legacy `users.status='removed'` rows and mismatches between verified users and visible `user_directory` entries;
- deletion locks older than 24 hours and locks whose user row is already absent;
- historical references to absent users in territory ownership, membership, events, reminders, ratings, comments, replies, screenshots, permissions, awards, inventory, and accounting/workflow tables;
- pending invitations older than 30 days, terminal invitations older than 30 days, expired manager-change requests, old terminal manager-change requests, and abandoned approval sessions older than 24 hours.

These are review signals only. The diagnostics endpoint remains read-only; it does not purge rows or release deletion locks. Unit tests cover the new metadata and verify that the endpoint issues only SELECT/PRAGMA statements.

## Priority findings for the next audit pass

| Priority | Finding | Required action |
|---|---|---|
| High | Event records must survive creator-account and territory deletion | Preserve event rows and all entered values. Keep age-based purge and main-inspector deletion as the only deletion paths; add regression tests for both account and territory deletion. |
| High | Account deletion and Telegram-ID reuse can confuse historical authorship | Preserve only reviews/comments (including replies), screenshots and events; delete ratings and every other account-linked record. Retained content keeps its original author attribution without a separate account tombstone. Block identity-transfer conflicts rather than merging histories. |
| High | Financial/idempotency tables have no bounded retention policy | Distinguish processing records from completed ledger entries; retain only what is required and pseudonymize identity references where possible. |
| Medium | Terminal invites and manager-change requests can accumulate indefinitely | Add explicit TTL cleanup after confirming no active UI or dispute workflow depends on them. |
| Medium | Approval sessions have duplicate cleanup but no expiry cleanup | Add a short TTL and scheduled cleanup for abandoned sessions. |
| Medium | Deletion locks can remain after interrupted deletion | Add diagnostics and a safe admin recovery process; never auto-release a lock while cleanup may be incomplete. |
| Medium | `screenshots.image_data` legacy path is still live | Retire the legacy upload/read path before dropping the column. |
| Medium | `city_memberships_multi` is migration staging, not active product state | Keep migration recovery until all deployed schemas are verified, then remove staging compatibility. |

## Explicitly not done

- No live D1 rows have been deleted or updated.
- No production database schema has been rebuilt.
- No legacy column or table has been dropped.
- No claim is made that the Worker changes are deployed to Cloudflare.
- The initial cleanup PR is still awaiting review; CI has two known baseline profile-settings UI test failures, and the build/Worker validation steps are skipped after the unit-test step fails.

## Next steps

1. Complete the retention decision matrix for each table, including owner, creation path, read paths, terminal state, TTL and deletion dependencies.
2. Implement strict account-deletion retention: keep only authored reviews/comments (including replies), screenshots and events; delete ratings and all other account-linked records. Preserve author attribution on retained content and prevent Telegram-ID reuse or identity transfer from inheriting another author's history.
3. Add scheduled cleanup for approved transient records and diagnostics for stuck deletion locks.
4. Plan a versioned schema rebuild only after all dependencies and data-preservation requirements are verified.
5. Prepare a separate, backed-up D1 cleanup script for the existing rejected screenshot rows and known orphan records; execute only after reviewing its exact scope.
