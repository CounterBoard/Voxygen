# Financial Writes, Idempotency, Purchase and Balance-Recovery Audit

**Дата:** 30 декабря 2026 года  
**Статус:** bounded source + test review. No production/staging D1 mutation, live Telegram transaction, or real-account test was performed.  
**Scope:** personal and territory currency, deposits/donations/withdrawals, visual purchases, banker balance adjustments, Telegram withdrawal commands, discounts, transaction ledgers, retries and recovery.

## 1. Reviewed source snapshot

| Source | Blob SHA | Reviewed behavior |
|---|---|---|
| `bot/src/features/treasury/service.js` | `5d175a0a1a0707f5d11ffdeefc607a3f755032c7` | Financial-operation idempotency helper; deposit, donation, treasury withdrawal |
| `bot/src/features/customization/purchase-service.js` | `76d4131ce4acb923a694a9cf5d3bb233d6c859cd` | Personal/treasury visual purchase, balance debit, inventory grant, spend journal |
| `bot/src/features/treasury/telegram-bank.js` | `9eb6d1f4d429668b498427100d04de93842c5894` | Banker command reservation, balance update, ledger finalization and notices |
| `bot/src/features/treasury/telegram-withdrawal.js` | `b7f395495d9a41efc2950bed31b71a6635686463` | Personal and territory withdrawal commands, update-idempotency |
| `bot/src/features/customization/telegram-discounts.js` | `467c20812d4f9de9d74f2571b38d29adc6ee9a51` | Discount operation reservation, set/decrease batch |
| `bot/src/db/migrations/world-schema.js` | `2d657e0dacead52b05b17a61c1bb6e9f7895e465` | Currency, treasury, financial operations, spend journal, discount ledger and deletion-lock triggers |
| `src/App.jsx` | `f92deec09c14ed274e9ee5a40a0e9fe1151bc32d` | Browser financial-operation token, treasury deposit and donation response handling |
| `src/features/customization/CustomizationScreen.jsx` | `4b3b37c6f603090e5f86dc4ed9cebe08da2755bf` | Purchase request and post-success catalog refresh |

## 2. Atomic financial transfers

### Treasury deposit, donation and withdrawal

The shared `executeIdempotentFinancialTransfer` helper:
1. Validates the operation ID syntax (8–120 characters, bounded alphabet).
2. Looks up an existing operation. Reuse with different Telegram ID, operation type, target or amount is rejected with 409.
3. For browser treasury routes, verifies the current verified account generation (`users.created_at`).
4. Batches the operation reservation, conditional debit, conditional credit and terminal status update in one D1 batch.
5. Reads the persisted operation row after the batch before returning the result.

The debit is conditional on sufficient balance and current account/territory/role relationship. Credit runs only when the debit changed one row. The terminal status uses the immediately preceding statement's change count. The helper does not report success until it reads a matching saved operation with status `completed`.

Existing operation behavior:
- matching `completed` or `rejected` keys return the stored terminal status without another batch;
- a matching pre-existing `processing` key returns `processing` and is not automatically replayed;
- mismatched key reuse returns 409;
- an old browser key may retrieve a matching existing result, but cannot create a new operation after an account-generation change.

D1 batch atomicity means the four statements are committed together or rolled back together. The integration harness exercises this using SQLite transactions; it is not a live Cloudflare D1 deployment test.

### Browser token lifecycle

The browser token is keyed by Telegram user, operation kind and target. The saved record also stores amount and account-generation timestamp.
- A retry with the same target/amount reuses the same operation ID.
- Changing the amount while an unresolved token exists is blocked, preventing a new operation from being issued while the previous outcome is uncertain.
- A successful response clears the token; retryable/network errors retain it.
- A token from a prior account generation is discarded. The server independently checks generation on new browser treasury operations.
- Storage fallback order is localStorage, sessionStorage, then in-memory Map.

**Recovery edge case:** if both localStorage and sessionStorage are unavailable, the token exists only in memory. A WebView/process restart loses it. If the server committed the first operation but its response was lost, a new operation ID may be generated after restart. The server has no stable client key to correlate that retry, so a second debit is theoretically possible. This is a source-level resilience candidate; verify whether the Telegram Android WebView can enter this storage-denied mode and whether the app exposes a reliable recovery path. Do not silently change storage policy or server idempotency without approval.

The browser currently sends a durable operation ID for treasury deposit/donation. The reviewed UI has no equivalent browser withdrawal flow; Telegram command withdrawals use Telegram update ID instead.

## 3. Visual purchase atomicity and recovery

Personal and territory visual purchases perform a conditional balance debit, inventory grant and optional `gem_spend_log` insertion in one D1 batch.

The debit revalidates within the batch:
- item is still active and price unchanged;
- item is not a government marker;
- hidden-item eligibility matches the previously resolved role;
- active discount percentage still matches the calculated price;
- buyer/account deletion lock and, for treasury purchase, current verified owner/manager relationship;
- item is not already owned by the selected account.

If the debit did not change a row, the service re-reads ownership and balance. If another request granted the item first, it returns `alreadyOwned` without another debit. Otherwise it returns insufficient-balance or stale-conditions conflict. A successful response reads the final balance.

The purchase endpoint does not accept a client operation ID. Duplicate protection is based on the unique inventory ownership state and conditional debit, not the treasury operation ledger. The existing tests cover the concurrent/already-owned branch with a harness, but do not simulate two live simultaneous Cloudflare Worker requests.

The browser purchase handler treats `alreadyOwned` as a successful response and reloads the catalog. It does not apply the purchase response balance directly. If the POST commits but the subsequent catalog GET fails, the purchase remains committed while the current screen may temporarily display stale catalog/balance data until a later successful refresh. This is a refresh/reconciliation concern, not evidence of a double debit.

After a successful purchase, banker and (for treasury purchase) manager notifications are best-effort and scheduled through `ctx.waitUntil` when available. Marker/achievement follow-up failures are logged and do not roll back the committed purchase. These side effects are not part of the debit/inventory D1 batch.

## 4. Banker transactions

The Telegram banker handler first reserves a `bank_transactions` row keyed by unique Telegram `update_id`. If a previous Worker stopped while that row is still `processing`, the same update may resume.

`applyBankBalanceChange` batches:
1. conditional balance update;
2. ledger transition to `success` with `balance_after`, or
3. ledger transition to `rejected` if the balance update changed no row.

The balance and terminal ledger status are therefore committed together. A replay after terminal status does not move the balance again. A target account deletion lock is checked in both debit and credit paths; the banker actor lock is also checked.

Post-commit Telegram receipts and notifications are outside the D1 batch. If the Worker commits the balance/ledger and then fails before sending a receipt/notification, replay sees the terminal row and suppresses another financial change. The user/manager notification may remain undelivered; the ledger is authoritative. This is an at-most-once side-effect policy, not an atomic outbox.

## 5. Telegram withdrawal commands

Personal and treasury withdrawals use `telegram-withdraw-<update_id>` as the operation ID and the same atomic transfer helper. Treasury withdrawals additionally check manager authority and verified profile/territory ownership inside the debit statement. Personal withdrawals check balance and account deletion lock.

The command handler reads the resulting balance after a completed transfer, then sends a banker receipt, optional manager notice and user confirmation. A completed replay returns a duplicate result without sending another receipt or moving balance again.

The personal withdrawal debit does not require the browser account-generation argument; its idempotency identity is the Telegram webhook update ID. E4 must verify webhook replay and account-deletion behavior for the personal path separately from the browser treasury path.

## 6. Discount operations

Banker discount commands are keyed by Telegram `update_id`. The operation reservation, transition to applying, per-item set/decrease/delete changes and transition to completed are issued in one D1 batch.

A repeated update does not apply the discount a second time. For `decrease`, the selected item set and prior per-item values are not stored in the operation ledger. The existing recovery SQL explicitly warns not to replay a decrease operation from an old `processing/applying` row: the information required to prove a second application safe is not retained.

Discount changes are not currency transfers, but they directly affect purchase price. Purchase revalidates the current active discount percentage inside the purchase batch before debiting.

## 7. Existing test and recovery evidence

### Tests inspected

| Test | Coverage | Limitation |
|---|---|---|
| `tests/financial-atomicity.test.js` SHA `673400ff06b38629e2fadbdbef2faae8803d9af7` | Source contracts for helper, treasury endpoints, purchase, deletion locks and discount/purchase invariants | Mostly source-text assertions; not runtime proof |
| `tests/financial-recovery.integration.test.js` SHA `a5d8045866e63be0194b4e5dcb98d835506a34b2` | SQLite transaction harness: transfer success/replay, insufficient funds, existing processing row not replayed, bank balance+ledger replay | Skips below Node 22; SQLite emulates D1 batch atomicity but does not reproduce Cloudflare runtime/concurrency |
| `tests/customization-purchase-service.test.js` SHA `f7dababfa80fb0c271c6c7b83022a29549a93f82` | Purchase debit/grant/spend journal, already-owned race branch, insufficient balance, stale scope, notifications | Mock D1 harness, no real simultaneous requests |
| `tests/treasury-service.test.js` SHA `b5890cf227c91b8af70e2d8bfd320a172066bbd8` | Operation key validation, replay, account generation, deletion lock and endpoint contracts | Mock D1 |
| `tests/treasury-telegram-withdrawal.test.js` SHA `9d27d12412e592f371ca0d66b0d60373c17abcfc` | Personal/treasury command paths, manager restriction, update-key reuse | Mock D1 and Telegram |
| `tests/telegram-bank-handler.test.js` SHA `43dd13208b266a7214fe1b6ff4537175c6062c4b` | Banker parsing, duplicate/replay and notifications | Mock D1 and Telegram |

### Read-only recovery pack

`docs/operations/READ_ONLY_RECOVERY_QUERIES.sql` SHA `05fd24ae6067721bd0ff8fa4089852a9c80d8a7b` contains 11 SELECT-only statements. It checks schema revision, screenshots/media status and counts/details for `financial_operations`, `bank_transactions` and `visual_discount_operations`.

It explicitly says:
- confirm the selected D1 environment and schema revision first;
- inspect processing rows and compare ledger, balances and other evidence;
- do not replay or rewrite a processing financial operation based on age alone;
- preserve Telegram `update_id`;
- do not replay a visual discount decrease because the selected item set and prior values are not stored.

The existing test asserts all 11 statements are SELECT-only. This pack is triage, not a repair tool.

## 8. Candidate findings

| ID | Priority | Source evidence | Runtime status |
|---|---|---|---|
| A11Y-FIN-01 | P1 | Browser financial token falls back to in-memory Map if both localStorage and sessionStorage are unavailable; reload loses the idempotency key | Storage-denied + commit/response-loss test pending |
| A11Y-FIN-02 | P2 | Visual purchase commits before catalog refresh; browser ignores returned balance and relies on subsequent GET | POST-success/GET-failure reproduction pending |
| A11Y-FIN-03 | P2 | Banker and manager notices occur after atomic balance/ledger commit and have no transactional outbox; replay suppresses duplicate financial action, not missed notification | Post-commit notification-failure test pending |
| A11Y-FIN-04 | P2 | Existing `processing` financial operation is deliberately not replayed; operator-only read-only triage exists | Stale-row operational runbook drill pending |
| A11Y-FIN-05 | P2 | Personal Telegram withdrawal uses update ID and deletion lock but not browser account-generation parameter | Webhook replay/account lifecycle matrix pending |
| A11Y-FIN-06 | P2 | Visual discount decrease does not persist selected item set/prior values, so recovery correctly forbids blind replay | Interrupted/replayed update test pending |

These priorities are verification order, not confirmed production defects. No evidence here authorizes changing accounting, balances, transaction status, notifications, storage or API behavior.

## 9. E4 deterministic financial matrix

Use disposable D1/SQLite fixtures and synthetic accounts only. Record before/after balances, ledger rows, inventory, spend journal, request/update IDs and notification attempts.

1. Treasury deposit/donation/withdrawal: successful commit, same-key replay, same-key/different-amount conflict, insufficient balance, role/territory change before batch, account-generation mismatch.
2. Commit succeeds but HTTP response is dropped; retry same browser token and prove exactly one balance movement.
3. Repeat with localStorage denied, sessionStorage available; then both denied and WebView restart to verify the memory-only candidate.
4. Force a pre-existing `processing` operation; verify API returns pending/conflict and no automatic second debit. Execute the read-only runbook only against a disposable fixture.
5. Purchase: two simultaneous same-item requests, different items competing for one balance, discount expiry/change between read and debit, price/visibility change, POST commit followed by catalog GET failure.
6. Verify each successful purchase has exactly one inventory row and one applicable spend journal row; failure has no partial debit, grant or journal.
7. Banker command: duplicate Telegram update, crash before balance batch, crash after commit before receipt, insufficient target balance, target/actor deletion lock.
8. Personal and treasury Telegram withdrawal: duplicate update, role change, insufficient funds, deletion lock and post-commit notification failure.
9. Discount set/decrease: duplicate update, crash/rollback at batch boundary, no-match selection, item deactivation and purchase concurrent with discount expiry.
10. Verify the three ledgers and balances agree; distinguish best-effort Telegram delivery from financial commit.
11. Confirm the recovery SQL remains SELECT-only and does not mutate live data.
12. Run under the isolated local QA architecture. Do not use production D1, real Telegram accounts or live banker commands.

## 10. E5 Telegram Android WebView matrix

Record Android, Telegram, Android System WebView and TalkBack versions. Test:
- treasury deposit/donation under network loss before request, during request and after server commit;
- app background/reopen with persisted token and storage-denied fallback;
- same operation retried with same amount, then attempted with changed amount;
- purchase success while catalog refresh fails;
- stale/pending operation messages and user ability to recover without generating a new key;
- balance and inventory after Telegram WebView relaunch;
- TalkBack announcement of pending, rejected, completed and refresh-failed outcomes.

Capture screen recordings, storage availability, operation ID (redacted in shared artifacts), HTTP timeline, final fixture balances and ledger rows.

## 11. Scope and implementation boundary

No change is authorized to balances, accounting formulas, transaction ledgers, operation IDs, retry rules, storage fallback, purchase semantics, discount behavior, notifications, recovery procedures, APIs, schema, roles, permissions, UI layout or business logic.

Any remediation requires a separate proposal with exact reproduction, authoritative before/after ledger evidence, duplicate/concurrency analysis, account-generation and deletion lifecycle implications, outbox/recovery design if relevant, E4/E5 regression plan and explicit approval.

## 12. Current status

Source and existing test/recovery contracts have been reviewed. No live financial operation or production database was touched. E4 Cloudflare-compatible disposable-D1 failure/concurrency tests and E5 Telegram Android WebView/TalkBack tests remain **NOT EXECUTED**. Visual implementation remains **BLOCKED**.
