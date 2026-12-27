# Voxygen data lifecycle audit

Status: in progress. This document records the current code-derived inventory and confirmed lifecycle gaps. It is not a migration plan and does not authorize deleting live D1 rows.

## Goals and invariants

- Preserve the current, non-deleted user registry and the identity data required to authenticate and operate those accounts.
- Keep operational data only while it serves an active product function. Retain historical content only under the explicit allowlist below; do not keep account- or territory-owned ledger/idempotency rows after their owner is deleted.
- Do not retain legacy payloads or deleted operational entities merely for backward compatibility.
- Workflow data is removed at its terminal transition where possible: accepted/rejected/cancelled invitations are deleted immediately, manager-change requests and votes after finalization, and territory approval sessions after approval/rejection. Pending invitations have no agreed automatic expiry. The remaining bounded scheduled storage cleanup runs with the existing minute scheduler only for expired discounts and completed Telegram visual-discount deduplication rows after Telegram's 24-hour update-retention horizon. `processing`/`applying` rows, pending workflows, financial-operation keys, bank-transaction ledger rows and account-deletion locks are not auto-purged.
- Deleting an account removes its profile and all account-owned operational data. The only user-created records retained are events, with every entered value preserved and `created_by=0`. The account's comments, replies, screenshots, player ratings and inspector ratings are deleted. Replies authored by the account and all replies under comments authored by it are removed. A reused Telegram ID or transfer target must never inherit another account's material or permissions. Do not retain a separate identity row merely to preserve deleted content.
- Schema changes and data cleanup must be backed up, dependency-checked, tested, and separately reviewed. No live D1 data was modified by this audit.

## Current code-managed table inventory

The current schema/initializer sources declare 44 application tables. The Cloudflare-managed `_cf_KV` table is excluded from this inventory.

| Domain | Tables | Preliminary lifecycle |
|---|---|---|
| Identity and access | `users`, `user_directory`, `pre_registered_users`, `inspectors`, `account_deletion_locks` | Preserve active identities and the user directory. An unclaimed pre-registration remains available until claimed or explicitly deleted; once claimed, its staging row is now physically deleted in the same batch that creates the account. Legacy hidden pre-registration rows still need a one-time count/review. Deletion locks are temporary safety guards; failed deletions need monitored recovery. |
| Territories and membership | `territories`, `recruitment`, `city_memberships`, `territory_managers`, `city_invites`, `territory_notification_preferences`, `territory_approval_sessions`, `manager_change_requests`, `manager_change_votes` | Keep current territories, memberships and manager assignments. Pending invitations remain active until accepted, rejected, cancelled, or removed with their account/territory; no automatic invite expiry is established. Terminal invitations are physically deleted at transition. Manager-change requests and votes are deleted after finalization; approval sessions are deleted when the territory is approved/rejected. Existing pending/finalizing workflows remain recoverable; deletion locks are never released automatically. |
| Events | `events`, `event_reminders`, `event_create_requests` | Events survive creator-account deletion with all entered values intact. When a territory is deleted, its events survive but retain only the territory name as a historical snapshot; the live territory relationship and all other territory-owned data are removed. Events are removed by their creator or the main inspector through immediate physical deletion, or by the existing age-based purge. An explicit deletion also removes every event reminder. Its `event_create_requests` key is deliberately retained because the mounted client form can retry with the same key and the retry window currently has no explicit upper bound. New keys are prefixed with the current account-generation identity; the server verifies that generation both when reserving the request and in the atomic event insert. The identity is derived from `users.created_at` for registered users, `inspectors.created_at` for inspector-only accounts, or the configured main-inspector Telegram ID when the main inspector has no database profile row. Legacy unprefixed keys can only replay reservations created during the current account incarnation. An old open tab from a deleted-and-recreated Telegram account cannot use its former key to create a new event. Do not add a TTL until the client/server retry protocol defines and enforces that bound. Reminders remain attached to surviving events; reminders belonging to a deleted account are removed. |
| Community content and scores | `ratings`, `inspector_ratings`, `comments`, `comment_replies`, `screenshots` | Territory deletion removes territory-scoped content. Account deletion physically deletes authored comments, replies, screenshots and both player/inspector ratings. Events alone survive, with their payload unchanged and creator detached to sentinel `0`. If the deleted account moderated someone else's screenshot, the screenshot remains and only `moderated_by` is detached to `0`. Telegram-hosted copies are a separate external-media dependency; deleting the D1 pointer does not erase the Telegram message. |
| Currency and financial records | `user_currency`, `city_treasury`, `financial_operations`, `bank_transactions`, `gem_spend_log`, `visual_discount_operations` | Balances are operational state. Account-owned financial operations and gem-spend rows are deleted with the account; territory treasury and territory-owned spend rows are deleted with the territory. Do not retain actor-linked operational rows after account deletion. |
| Catalog, inventory and achievements | `customization_categories`, `customization_items`, `customization_discounts`, `city_customization`, `city_items`, `user_items`, `achievement_awards` | Active catalog/configuration and currently owned items are operational. Expired discounts are physically removed by the scheduled cleanup; orphaned inventory/achievement references remain diagnostic cleanup candidates. |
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

The migration-only `city_memberships_multi` staging table also has a territory foreign key. Most other relationships (including event reminders, comments/replies, screenshots, ratings, user inventories, user preferences and financial references) are enforced only by application code. Consequently, a clean `PRAGMA foreign_key_check` does not prove that the database has no orphan references. The diagnostics now checks application-level user and territory references independently. It no longer treats a legacy `deleted_territories` archive as a valid reason to retain dependent rows: all relations pointing to a missing live territory are reported as cleanup candidates. If the optional legacy archive table itself exists, its row count is reported separately for review and removal after checking for any hidden dependencies.

A target schema should add database-level constraints where the relationship is unambiguous and stable. Shared territory state must be deleted with its territory; account-owned operation rows must be deleted with the account. Retained event and review content must not retain active-account permissions.

## Confirmed lifecycle behavior

### Territory deletion

The deletion service removes territory-scoped memberships, managers, invitations, notification preferences, comments/replies, ratings, screenshots, achievement awards, territory awards, territory treasury, gem-spend rows, territory-targeted financial operation keys, city items and customization, and then the territory itself. Recruitment and territory awards also have database-level territory cascades.

The current audit branch additionally:
- preserves events and their reminders when deleting a territory, sets `events.territory_id=NULL`, and keeps the territory name in the event's existing `place` snapshot;
- removes all invitations for that territory rather than leaving cancelled invitation rows;
- removes `territory_notification_preferences` for that territory.

These changes affect future application operations only. Existing orphan rows in D1 are not retroactively deleted.

`gem_spend_log` and `financial_operations` rows whose `target_id` is the deleted territory are removed with it. Territory deletion also removes the territory treasury and territory awards. The only territory information retained is its name snapshot inside surviving events. The events API uses that snapshot when the live territory row is gone.

### Account deletion

Account deletion follows a strict retention allowlist:

- Retain only the account's created events, preserving every entered field and detaching `created_by` to sentinel `0`.
- Delete the account's authored comments and replies, every reply under its authored comments, screenshots and both player/inspector ratings. Rating aggregates are calculated from the remaining rows, so deleted ratings no longer contribute.
- Delete all other account-linked data: profile/directory entries, roles, memberships, invites, preferences, reminders, creation-request/idempotency rows, inspector approval sessions, inventories, spendable balances and account-specific operational records. For sender-owned bank transactions addressed to the deleted account, preserve the sender's ledger/idempotency row but clear the deleted recipient's ID and query text. Financial/account-linked rows are not exempt from this rule merely because they are historical; remove them unless they are shared territory state rather than records belonging to the deleted account. Do not change finance bot messages or their delivery behavior.
- Delete replies authored by the account and all replies under comments authored by it before deleting those parent comments. This is a data-retention rule only; manager-reply permissions and moderation behavior remain unchanged.
- Do not create a separate retained identity record just because an account was deleted. Do not assign comments, replies, screenshots or ratings to a replacement Telegram ID. A Telegram-ID rekey moves only active account relations; authored community content and ratings are deleted in the same atomic batch, while created events keep their payload and are detached with `created_by=0`.
- A deleted account's events retain every entered value and remain subject only to the existing age-based purge or explicit main-inspector deletion. Remove account-specific reminders and creation-request records.

Identity transfer moves the active account and its operational relations only. It does not reassign the source account's comments, replies, screenshots or ratings to the new Telegram ID; those authored materials are deleted as part of the same atomic rekey. Created events survive with unchanged values and `created_by=0`. Legacy authored content already present on the destination ID still blocks the transfer so one author's old material cannot be adopted by another account. An active inspector approval session follows the source account ID; any stale destination session is removed.

Remaining dependencies and verification:

1. Event creator detachment is implemented for both account deletion and Telegram-ID rekey: `events.created_by=0`. The value 0 is reserved as a non-account sentinel; event payload fields remain untouched, and creator-only controls no longer match a real Telegram account. The update-lock trigger permits this one-way detachment while continuing to block assignment to a locked account.
2. Account-owned `financial_operations`, actor-side `bank_transactions`, `gem_spend_log` and `visual_discount_operations` rows are deleted during account cleanup. A bank transaction initiated by another account but addressed to the deleted account remains in the sender's history with its recipient Telegram ID and query text cleared. Territory-owned treasury and gem-spend rows are deleted with the territory. The current treasury deposit/donation UI stores each unresolved `operationId` in `localStorage` (with `sessionStorage`/in-memory fallback), reuses it after an uncertain response and across reloads, and clears it only after success or selected terminal 4xx responses. This retry window has no explicit upper bound, so completed financial-operation keys cannot receive an arbitrary TTL. To prevent a stale browser key from executing again after the same Telegram ID is deleted and registered anew, browser operations are scoped to the current account's `users.created_at`: existing rows can only be replayed, new rows require the current timestamp, and the same timestamp is checked in the atomic balance update. Legacy browser keys without an account timestamp may only retrieve an existing operation result; they cannot create a new transfer. Verify all financial consumers and confirm shared balances are not derived from these deleted account-operation rows; finance bot messages remain unchanged.
3. Screenshot rows reference Telegram-hosted media. New direct founder/mayor and government-territory uploads are stored in the private storage channel; pending user/inspector uploads are sent as moderation photo messages to every current manager chat. Both paths store Telegram `file_id`/`file_unique_id` and set `image_data=NULL`. Since schema v47, every source copy is also recorded in `screenshot_media_messages` with its exact `chat_id`, `message_id` and kind (`storage` or `moderation`). If the screenshot D1 insert fails, a fallback batch attempts to persist only the source-message coordinates so rollback failures remain diagnosable. When a screenshot row is deleted by moderation, author account deletion, Telegram-ID rekey, or territory deletion, the service attempts `deleteMessage` for every recorded source. Only sources confirmed deleted (or already absent according to Telegram's specific `message to delete not found` response) have their D1 pointers removed; failed references remain as orphan cleanup candidates. Telegram permits `deleteMessage` only for messages sent less than 48 hours earlier; the bot also needs `can_post_messages` to delete its own channel posts, while private manager-chat copies are outgoing bot messages ([Telegram Bot API](https://core.telegram.org/bots/api#deletemessage)). These deletions are best-effort and are not retried automatically by a scheduled task: old messages, permissions failures, D1 outages or Telegram outages can leave external copies and their D1 pointers for review. Screenshots uploaded before schema v47 have no source-message references and cannot be reliably deleted by this code.
4. Screenshot moderation attribution is detached by setting `moderated_by=0` when the moderator account is deleted. The screenshot author and nickname snapshot remain unchanged.
5. `account_deletion_locks` are removed after successful deletion but intentionally remain after a failed cleanup. Keep the fail-closed behavior and provide a safe, audited recovery process; never auto-release a lock while cleanup may be incomplete.
6. Territory ownership handoff is an intentional transfer of active territory responsibility, not a transfer of the deleted user's personal content. Account cleanup now detaches shared-record attribution fields (`territory_managers.granted_by`, `territories.requested_by_id`, `territory_awards.awarded_by_telegram_id`, catalog creators, award-pack creators, discount updaters and global-setting updaters) to a non-account value or NULL. Continue auditing any newly introduced account-reference columns.
### Events and screenshots

- Expired events are physically purged with their reminders. Explicit creator/main-inspector deletion physically removes the event and all reminders immediately. Its event-creation idempotency key has no automatic TTL until the client/server retry window is explicitly bounded; the current form can retry while it remains mounted.
- Rejected screenshot rows are now deleted immediately after final rejection, including their Telegram `file_id` and legacy `image_data`.
- Deleting a `file_id` from D1 removes Voxygen's gallery reference. For uploads tracked since schema v47, the service attempts deletion of every known Telegram source message. Only confirmed deletions clear their D1 media pointers; failed attempts remain visible in diagnostics for separate review. No automatic retry schedule currently exists.
- New screenshot uploads no longer write Base64 to D1: both direct publications and pending moderation uploads insert `image_data=NULL`. The retrieval endpoint still reads legacy `image_data` when present, so the column remains a read-only compatibility path until diagnostics confirm no retained rows require it. Check live storage-mode counts and remove the fallback only after a backed-up review confirms all remaining approved screenshots have valid Telegram file references.
- All current screenshot upload paths use Telegram `file_id`/`file_unique_id`, write `image_data=NULL`, and since schema v47 record all source message coordinates in `screenshot_media_messages`.

## Additional read-only diagnostics implemented in this audit branch

The next diagnostics revision reports, without exposing Telegram IDs:
- legacy `users.status='removed'` rows and mismatches between verified users and visible `user_directory` entries;
- deletion locks older than 24 hours and locks whose user row is already absent;
- historical references to absent users in territory ownership, membership, events, reminders, ratings, comments, replies, screenshots, permissions, awards, inventory, and accounting/workflow tables;
- pending invitations older than 30 days (review signal only), legacy terminal invitations, pending manager-change requests past expiry, legacy terminal manager-change requests, approval sessions whose territory is no longer pending, expired discounts, and completed Telegram visual-discount commands older than 24 hours.

These are review signals only. The diagnostics endpoint remains read-only; it does not purge rows or release deletion locks. For unfinished visual-discount operations it distinguishes `processing` from `applying` and reports the oldest `updated_at`; for financial and bank rows it reports both the oldest creation timestamp and the oldest last-progress timestamp. Legacy `deleted_territories` records are not a retention exception under the current policy. Comments, replies, screenshots and ratings that still reference absent or removed accounts are reported as legacy account-content cleanup candidates. Events are the deliberate exception and use the reserved `0` creator sentinel; shared-record attribution sentinels are excluded from missing-user checks.

## Priority findings for the next audit pass

| Priority | Finding | Required action |
|---|---|---|
| High | Event records must survive creator-account and territory deletion | Implemented: preserve event payloads, detach deleted creators to sentinel `0`, detach deleted territory IDs and retain the territory name snapshot in `place`. SQLite integration coverage now exercises account, territory and explicit event deletion; repeat the scenarios against a representative Cloudflare D1 schema before merge. |
| High | Account deletion and Telegram-ID reuse can confuse historical authorship | Implemented: delete comments, replies, screenshots and ratings; preserve event values with `created_by=0`; never reassign authored material on Telegram-ID rekey; report legacy rows left by older cleanup behavior. SQLite integration coverage passes; verify against a representative Cloudflare D1 schema before merge. |
| High | Account and territory deletion must remove their owned finance/operation rows | Implemented for account-owned operation rows and territory-owned treasury/spend/targeted financial operations. Verify shared balance calculations and keep finance bot messages unchanged. |
| Medium | Terminal invitations and manager-change workflows can accumulate if their transition handlers retain rows | Implemented: accepted/rejected/cancelled invitations are physically deleted during the transition; manager-change votes and requests are physically deleted after finalization. Legacy terminal rows are diagnostic cleanup candidates only; they are not swept by an arbitrary age rule. |
| Medium | Resolved territory approval sessions can remain after a rejected application | Implemented: sessions are removed on approval and rejection. Sessions for still-pending territories remain active; sessions whose territory is no longer pending are reported as legacy cleanup candidates rather than deleted by idle-time TTL. |
| Medium | Deletion locks can remain after interrupted deletion | Add diagnostics and a safe admin recovery process; never auto-release a lock while cleanup may be incomplete. |
| Medium | `screenshots.image_data` legacy path is still live | Retire the legacy upload/read path before dropping the column. |
| Medium | `city_memberships_multi` is migration staging, not active product state | Keep migration recovery until all deployed schemas are verified, then remove staging compatibility. |

## Explicitly not done

- No live D1 rows have been deleted or updated.
- No production database schema has been rebuilt.
- No legacy column or table has been dropped.
- No claim is made that the Worker changes are deployed to Cloudflare.
- The cleanup PR is still awaiting review. Latest CI run #2362 passed 989 of 991 tests. The account-content, territory-deletion and explicit event-deletion SQLite integration tests passed. The only failures are the two known profile-settings UI assertions. The app build, Worker syntax check and bundle dry-run were skipped because the test step failed, so those checks remain unvalidated for this revision.

## Next steps

1. SQLite integration tests now execute account, territory and explicit event deletion against the actual service code, verifying exact retained rows and removed dependencies. Before merge, repeat these scenarios against a representative Cloudflare D1 schema or staging database.
2. Finish the audit of any remaining account/territory identifier columns and verify shared treasury/balance behavior after account-owned operation rows are removed.
3. Review the scheduled expiry counts after deployment. It removes expired discounts and completed Telegram visual-discount deduplication rows after 24 hours; it does not delete event-creation keys while the browser retry window is unbounded, pending invitations, manager-change legacy rows, unresolved approval sessions, financial-operation keys, bank-transaction history or account-deletion locks. Read-only D1 diagnostics reports counts, oldest creation timestamps and oldest last-progress timestamps for `processing` rows in `financial_operations` and `bank_transactions`, plus separate `processing`/`applying` counts and last-progress time for visual-discount operations. Recovery rules are documented in `docs/features/ADMIN_DIAGNOSTICS.md`: never replay financial transfers by age, allow bank retries only through the same Telegram `update_id`, and do not replay visual-discount `decrease` without an exact item/effect snapshot.
4. Retire the legacy screenshot payload path before dropping `screenshots.image_data`, and separately verify whether Telegram-hosted media can be physically removed.
5. Prepare a backed-up D1 cleanup script for existing rejected screenshot rows and verified orphan records; execute only after reviewing its exact scope.
