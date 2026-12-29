# Main inspector D1 diagnostics

**Status:** current implementation  
**Updated:** 2026-12-29  
**UI source:** `src/features/admin-tools/D1DiagnosticsPanel.jsx`  
**API route:** `bot/src/http/router.js` — `GET /api/admin/diagnostics/d1`  
**Read-only report service:** `bot/src/features/diagnostics/d1-diagnostics.js` — `getD1Diagnostics`, `sqlIdentifier`

## Purpose

The main inspector can request a read-only health report for the Voxygen D1 database. The panel is deliberately separate from data repair and cleanup actions: it reports observations and never changes database records.

## Request and response contract

The panel sends a GET request to `/api/admin/diagnostics/d1` with the existing `X-Telegram-Init-Data` authorization header and `cache: no-store`.

The response must explicitly contain `readOnly: true`. Any other value is treated as an invalid report and is not shown as a successful diagnostic result.

The report now includes a structured summary with:
- inspected table count, successfully counted table count and total row count;
- index count and full index inventory (table, name, uniqueness, origin and indexed columns);
- foreign-key violations, orphaned relations and references to territories that are not currently present;
- machine-readable findings with severity, explanation and a cautious next step.

The panel also shows row counts, table/index counts and large text-field volumes. Expandable sections expose table counts, territory references, safe setting metadata and screenshot storage modes. The complete response remains available in an expandable JSON view.

### Data-volume and storage checks

The service measures character totals and largest values for `screenshots.image_data`, `events.image_data`, `customization_items.image_data` and `app_settings.value`. It reads lengths only, never image bytes or setting values.

For `app_settings`, the report includes non-credential-looking key names, value length and a coarse type (`data_url`, `url`, `json_like` or `text`). Keys that look like secrets, tokens, passwords, private values or API credentials are omitted. The `value` itself is never returned.

Screenshot rows are grouped into `telegram_file_id`, `legacy_image_data`, `both` and `missing_reference` modes. This helps confirm whether new screenshots use Telegram references while old inline images remain. No migration or rewrite is performed.

Event retention metadata is also included without exposing event content:
- `eventLifecycle` reports total/active/inactive/past/overdue event counts, aggregate cover-image character counts, and up to 100 event IDs with creation/event timestamps, active state and image length. Event descriptions, creator Telegram IDs and image bytes are never selected. New explicit event deletion physically removes the event and all reminders immediately; inactive rows in the report are legacy rows awaiting the existing 24-hour cleanup.
- `eventCreateRequests` reports reservation counts by status, age bounds and completed reservations whose event row is already absent. `expires_at` is the retry-protection deadline, calculated from verified Telegram `auth_date` plus 24 hours and a 60-second boundary grace. Completed reservations are physically removed by scheduled cleanup after expiry; unfinished `processing` reservations receive a five-minute in-flight grace. The session-only browser form cannot reuse its key after unmounting. New event keys are tied to the current account's generation: `users.created_at`, `inspectors.created_at` for inspector-only accounts, or the configured main-inspector Telegram ID when no database profile row exists. Legacy keys are only replayable when their reservation was created during the current account incarnation. Request keys and Telegram IDs are never returned.
- `workflowLifecycle` reports pending invitations older than 30 days as a review signal (not an expiry rule), legacy terminal invitations, pending manager-change requests past their expiry, legacy terminal manager-change rows, approval sessions whose territory is no longer pending, expired discounts, completed Telegram visual-discount operations older than 24 hours, unfinished discount operations split into `processing` and `applying`, and counts plus the oldest creation and last-progress timestamps for `processing` financial operations and bank transactions. For unfinished visual-discount operations it also reports the oldest `updated_at` timestamp. Terminal invitations are removed at acceptance/rejection/cancellation; manager-change votes and requests are removed after finalization; approval sessions are removed when the territory is approved/rejected. The scheduled cleanup deletes expired discounts, completed Telegram deduplication rows older than 24 hours, and expired event-create reservations in bounded batches of at most 100 (completed rows immediately after expiry; `processing` rows after a five-minute in-flight grace). Pending invitations and active/unfinished workflows are not deleted by age. Financial and bank `processing` records are diagnostic recovery signals only; they are never auto-purged.
- `screenshotLifecycle` groups rows by moderation status and reports row counts, inline-image character totals, Telegram file-reference counts and creation-time bounds. It does not expose screenshot authors or image contents.
- `screenshotMediaLifecycle` reports the number of tracked Telegram source messages by kind (`storage` or `moderation`) and how many still point to a deleted screenshot row. These orphan references remain when Telegram or D1 did not confirm cleanup; there is no scheduled retry yet. The report never returns `chat_id` or `message_id`.
- Territory-reference checks include events, territory notification preferences, territory awards, and other territory-owned relations. Deleted-territory events are detached from the live territory ID and retain its name snapshot in `events.place`; their reminders remain attached to the event. The other territory-owned records are removed with the territory. Missing territory references in the remaining tables are therefore legacy/orphan cleanup candidates, not an approved retention category. A legacy `deleted_territories` table, if present in a deployed database, no longer exempts related orphan rows from diagnostics and is reported separately by row count.
- Findings explicitly flag events whose cleanup deadline has passed, completed creation reservations whose event rows are already gone, and retained rejected screenshots with image payloads. The rejected-screenshot finding is informational: rejected rows and media are intentionally retained for moderation history and are not cleanup candidates.

These are observations only. The diagnostics endpoint does not delete records or release deletion locks. The scheduled cleanup removes expired discounts, completed Telegram visual-discount deduplication rows after the 24-hour Telegram update-retention horizon, and event-creation reservations after their verified Telegram initData retry window (24 hours from `auth_date`, plus a 60-second boundary grace). It never auto-deletes financial operations, bank-transaction ledger rows, visual-discount operations in `processing`/`applying`, pending invitations, unresolved manager-change workflows or account-deletion locks. The diagnostics report counts of expired discounts, old completed Telegram discount operations, unfinished discount operations and event-create reservations, plus processing financial-operation and bank-transaction counts with their oldest creation and last-progress timestamps. The visual-discount report splits unfinished rows by `processing`/`applying` and reports the oldest `updated_at`. This makes stale state distinguishable from a recently touched row without exposing operation IDs, Telegram IDs, chat IDs, message IDs or target query text. Legacy terminal invitation/request rows and approval sessions whose territory is no longer pending are review candidates, not an automatic age-based purge list. Comments, replies and screenshots detached to author sentinel `0` are retained history and are excluded from `orphanUserRelations`; ratings remain cleanup candidates if an absent or removed account reference survives. Events also use `created_by=0`. Inspector-only identities present in `inspectors` and the configured numeric main-inspector ID are treated as valid account references, even when they have no `users` row. The reserved non-account value `0` used to detach a deleted account from shared metadata is excluded from missing-user checks. A completed event-creation reservation whose event is absent is a useful idempotency signal, not a cleanup command.

The report lists SQLite indexes and their columns as an inventory only. It does not infer that an index is useful, measure query latency, or claim that a query is fast. Physical D1 database size is deliberately not estimated from character counts or index counts; use the D1 metrics in Cloudflare Dashboard for actual database usage.

## Retention decisions confirmed by the operator

- A screenshot that reaches the final `rejected` moderation decision remains in D1 with its `file_id`, any legacy `image_data`, and Telegram media references. Both moderation entry points (HTTP and Telegram callback) remove inline moderation controls from every tracked manager-chat copy after either final decision; they do not delete the screenshot or media.
- Since schema v47, Voxygen records original storage and moderation message coordinates in `screenshot_media_messages` and makes a best-effort `deleteMessage` call when a screenshot is deleted. This is limited by Telegram's 48-hour rule and chat permissions; messages from earlier uploads are untracked, and Telegram failures can leave external copies.
- Deleting a territory deletes its `territory_notification_preferences`, invitations, reviews/comments/replies, ratings, screenshots, awards, treasury, gem-spend rows, territory-targeted operation keys and other territory-owned state. Events and their reminders survive; each event loses its live `territory_id` and keeps the deleted territory name in `place`. Event-creation request keys are retained only through the verified Telegram initData retry window: 24 hours from `auth_date` plus a 60-second boundary grace. The form keeps the request key in session state only and unmounts when collapsed; completed reservations are removed after expiry, while `processing` reservations receive a five-minute in-flight grace. This bounded contract is implemented and covered by lifecycle tests.
- These application rules do not retroactively mutate existing D1 rows. Existing rejected screenshots are retained by policy and must not be bulk-cleaned. Orphan preferences and independently verified orphan records require a separately reviewed, backed-up data cleanup operation.

### Account and author-reference checks

The report distinguishes active operational references from account-owned content that must be deleted with its account:

- `orphanUserRelations` reports missing/removed accounts in operational or metadata references such as ownership, manager attribution, reminders, invites, balances, operations, catalog creators and moderation metadata. Detached comments, replies and screenshots use `telegram_id=0` and are excluded; residual ratings that reference absent or removed accounts remain visible. The report exposes table names and aggregate counts only.
- Comments/reviews, manager replies and screenshots remain as authored history after account deletion or Telegram-ID rekey. Their author IDs are detached to `0`, while nickname snapshots and Telegram screenshot media remain; these sentinel rows are not orphans and do not restore account access. Ratings are deleted and are not part of retained author history.
- A non-zero missing account reference in a shared or operational table remains a review finding. If `deleted_territories` exists, the report shows its row count as a legacy cleanup candidate; it is not an approved historical archive.
### Recovery rules for in-progress operations

The diagnostic timestamps are triage signals, not authorization to replay or rewrite a row. A row is considered stale only after checking its last-progress timestamp against the actual deployment/retry context; there is no universal age threshold.

- **`financial_operations` (`processing`):** the reservation, conditional debit, credit and final `completed`/`rejected` status are written in one D1 batch. A persisted `processing` row is therefore not safe to replay or mark complete based on age alone. Compare the relevant user/treasury balances and surrounding ledger evidence, then resolve only after the balance movement is established. If the debit/credit outcome cannot be proven, preserve the row and escalate for manual reconciliation.
- **`bank_transactions` (`processing`):** the original Telegram `update_id` is the idempotency key. The webhook handler can resume the same processing row, and balance movement plus final ledger status are committed in one D1 batch. A duplicate update must not be synthesized with a new update ID. If the original update is redelivered, the existing handler path is the safe retry path; otherwise review the stored transaction context and balances before any manual action. Never delete a processing ledger row.
- **`visual_discount_operations` (`processing`/`applying`):** these operations do not move currency, but replay safety depends on the mode. Reapplying `set` can be idempotent only when the exact original item set and expiry are known. Replaying `decrease` can apply the reduction twice. The current row stores a target summary, not a durable snapshot of selected item IDs and prior discount values, so the diagnostics must not automatically resume either state. Treat both statuses as manual-review candidates; do not change status or discount rows until the exact effects are reconstructed.

No recovery endpoint, scheduled retry, status rewrite or balance correction is introduced by this audit. The current change improves read-only last-progress visibility only. For a live database review, `docs/operations/ACCOUNT_DELETION_LOCK_TRIAGE.sql` contains SELECT-only aggregate and detail queries for Cloudflare D1 Console; confirm the selected environment before running them and share only the fields needed for reconciliation.

## Export and safety

The panel first attempts to copy the full JSON to the clipboard. If clipboard access is missing or denied, it exposes a read-only text area with the same JSON and instructs the operator to copy it manually.

The report is not a database backup and must not be treated as one. A 50,000-character largest-value threshold produces an advisory finding; it is a review heuristic, not a D1 platform limit. Territory references without a live territory are not an approved retention category under the current policy. They are legacy/orphan cleanup candidates, but do not delete them based only on the report. Before any cleanup operation, the operator must inspect the findings and create a separate database snapshot.

## Module boundary

`MainInspectorD1DiagnosticsPanel` owns its loading, error, report and copy-fallback state. The app shell supplies the Telegram init data and the shared `parseApiResponse` / `safeCaughtError` helpers through the `ui` adapter. The panel does not own authorization rules, SQL or repair logic. The API router passes the main-inspector authorization dependency into `getD1Diagnostics`; Worker composes the service and router. The feature service owns the read-only SQL inventory and report shaping. The service deliberately does not call `ensureWorldTables`, so it cannot trigger schema creation or migrations.

## Regression coverage

`tests/admin-diagnostics-ui.test.js` checks the component boundary, the explicit read-only response contract, the absence of mutation methods, JSON inspection, clipboard handling and manual fallback. `tests/d1-diagnostics-service.test.js` checks authorization-before-D1, missing-binding behavior, SQL identifier escaping, safe setting metadata, event image volume and lifecycle metadata, screenshot storage modes/retention metadata, and that the report issues only `SELECT` / `PRAGMA` statements.


## Public system health endpoint

The Worker also exposes `GET /api/health` for deployment/runtime monitoring. This endpoint is separate from the main-inspector D1 inventory and does not require Telegram Web App user authorization.

`bot/src/features/diagnostics/health-service.js` owns the health response. It checks the Worker process, runs three read-only D1 queries (`SELECT 1`, territory count and user count), and calls Telegram `getMe` only when `BOT_TOKEN` is configured. The existing response shape and HTTP status behavior are preserved: HTTP 200 requires both D1 and Telegram checks to succeed; otherwise the endpoint returns HTTP 503 with per-component statuses.

The health service receives only the existing `telegram` and `json` helpers from Worker. It does not initialize tables, run migrations, or write to D1. `bot/src/http/router.js` retains the `GET /api/health` route declaration; Worker composes and injects the health handler.

`tests/health-service.test.js` covers the successful response, missing Telegram configuration, independent D1/Telegram failures and the read-only boundary.

## Account-deletion lock recovery

The diagnostics panel reports aggregate `deletionLocks`, `staleDeletionLocks` (older than 24 hours), and `deletionLocksWithoutUser`. These values are triage signals only: the 24-hour threshold is not a lock expiry, and a missing `users` row does not exclude inspector-only or configured main-inspector identities.

Use the SELECT-only lock query in `docs/operations/ACCOUNT_DELETION_LOCK_TRIAGE.sql` to inspect individual lock metadata in a restricted environment. Correlate failures with the Worker log event `managed_account_deletion_failed`, its `cleanup_stage`, and the request's `cf-ray`/request ID. The lock table stores no cleanup stage or request ID.

The operator procedure is documented in `docs/operations/ACCOUNT_DELETION_LOCK_RECOVERY.md`. It distinguishes an existing account, inspector-only identity, residual directory row, and a candidate orphan. It explicitly prohibits age-based unlocking and generic lock deletion. The supported retry is the existing authorized managed-user deletion flow, only after confirming that the previous attempt ended and no concurrent operation is active. Note that opening the managed-user listing can invoke `purgeLegacyRemovedUsers` for legacy `status='removed'` rows; do not use that page as a deliberate recovery trigger.

There is no automatic expiry, scheduled unlock, dedicated recovery endpoint, or manual mutation procedure in this documentation. Exceptional recovery requires a verified backup, row-level dependency reconciliation, separate approval and an audited narrowly scoped change.
