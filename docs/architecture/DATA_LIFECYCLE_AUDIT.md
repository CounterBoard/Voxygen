# Voxygen data lifecycle audit

Status: in progress. This document records the current code-derived inventory and confirmed lifecycle gaps. It is not a migration plan and does not authorize deleting live D1 rows.

## Goals and invariants

- Preserve the current, non-deleted user registry and the identity data required to authenticate and operate those accounts.
- Keep data only while it serves an active product function, security/idempotency, financial accounting, or an explicitly approved historical purpose.
- Do not retain legacy payloads or deleted operational entities merely for backward compatibility.
- Every transient record must have a defined terminal state and a cleanup deadline.
- Account and territory deletion must clean up dependent operational records; historical records must be deliberately anonymized or retained under a documented policy.
- Schema changes and data cleanup must be backed up, dependency-checked, tested, and separately reviewed. No live D1 data was modified by this audit.

## Current code-managed table inventory

The current schema/initializer sources declare 44 application tables. The Cloudflare-managed `_cf_KV` table is excluded from this inventory.

| Domain | Tables | Preliminary lifecycle |
|---|---|---|
| Identity and access | `users`, `user_directory`, `pre_registered_users`, `inspectors`, `account_deletion_locks` | Preserve active identities and the user directory. Hidden/pre-registered records need a clear expiry or removal rule. Deletion locks are temporary safety guards; failed deletions need monitored recovery. |
| Territories and membership | `territories`, `recruitment`, `city_memberships`, `territory_managers`, `city_invites`, `territory_notification_preferences`, `territory_approval_sessions`, `manager_change_requests`, `manager_change_votes` | Keep current territories, memberships and manager assignments. Invites, approval sessions, votes and manager-change requests are workflow records and need bounded retention. |
| Events | `events`, `event_reminders`, `event_create_requests` | Events survive creator-account deletion and territory deletion with all entered values intact. They are removed only by the existing age-based purge or an explicit main-inspector action. Reminders remain attached when a territory is deleted, but reminders belonging to a deleted account are removed. Request keys are temporary idempotency records. |
| Community content and scores | `ratings`, `inspector_ratings`, `comments`, `comment_replies`, `screenshots` | Territory deletion removes its content. Account deletion currently preserves authored history but also retains Telegram identifiers; this needs an explicit anonymization/deletion policy. Rejected screenshots are now deleted immediately by both moderation paths. |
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
- preserves events and their reminders when deleting a territory; the event's `territory_id` may then refer to a territory that no longer exists, while the event's stored title, place, date, coordinates, description, image, page URL and timezone remain intact;
- removes all invitations for that territory rather than leaving cancelled invitation rows;
- removes `territory_notification_preferences` for that territory.

These changes affect future application operations only. Existing orphan rows in D1 are not retroactively deleted.

`gem_spend_log` is deliberately not deleted with a territory in the current implementation. It appears to be financial history; its retention and display behavior after territory deletion must be explicitly documented and tested.

### Account deletion

The current account cleanup:
- transfers or clears territory ownership before removing the account;
- removes memberships, manager roles, user preferences, territory notification preferences, event reminders, event-create request keys, owned items, user currency, inspector role and votes;
- marks manager-change requests involving the account as rejected;
- disables recruitment contact where the deleted account was the contact;
- preserves comment and screenshot author nicknames.

Unresolved issues:
1. Events created by the deleted account must remain unchanged, including `created_by` as a historical creator reference. The account deletion process removes that user's reminders and creation-request/idempotency rows, but must not delete, transfer, rewrite or otherwise alter the event itself. Creator-only edit/delete authorization naturally becomes unavailable to the deleted account; the main inspector retains moderation authority.
2. Comments and screenshots must retain the visible author nickname snapshot (`author_mc_nickname`), including screenshot captions. Telegram identifiers should be detached from retained content only after a stable internal author identity preserves the original author's edit/delete permissions without allowing another account to inherit them.
3. `ratings` and `inspector_ratings` retain the deleted account's Telegram ID. Removing these rows would affect aggregate scores; retaining them as-is keeps a personal identifier.
4. `comment_replies` retain the reply author's Telegram ID and have no author-nickname snapshot field. Add an author nickname snapshot and stable internal author identity before unlinking Telegram IDs; preserve reply edit/delete authorization.
5. Historical `city_invites` and `manager_change_requests` can remain indefinitely after reaching a terminal state.
6. Financial records (`financial_operations`, `bank_transactions`, `gem_spend_log`) must retain the entries needed for accounting and idempotency when an account is deleted. Any identity detachment must preserve ledger correctness and must not change existing finance notifications/messages, their recipients, wording, delivery triggers or historical meaning.
7. `account_deletion_locks` are removed after successful deletion but intentionally remain after a failed cleanup. There is no separate recovery/expiry workflow identified yet.

Identity transfer is a distinct operation: it moves active relations and selected historical rows to the replacement Telegram ID. Its behavior must remain separate from account deletion so that a transfer does not accidentally erase the active user's data.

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
| High | Historical user-generated content retains Telegram IDs after account deletion | Choose full deletion vs anonymized attribution for comments, replies, screenshots and ratings; then change schema and cleanup consistently. |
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
2. Implement account-deletion semantics: preserve events unchanged; preserve visible author nicknames and content ownership rights through stable internal author identities; preserve required financial ledger data without changing finance bot messages.
3. Add scheduled cleanup for approved transient records and diagnostics for stuck deletion locks.
4. Plan a versioned schema rebuild only after all dependencies and data-preservation requirements are verified.
5. Prepare a separate, backed-up D1 cleanup script for the existing rejected screenshot rows and known orphan records; execute only after reviewing its exact scope.
