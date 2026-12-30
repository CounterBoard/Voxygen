# Gem economy and inventory ledger audit

**Review type:** source-level audit; documentation only  
**Source baseline:** repository `main`, current Worker composition  
**Scope:** personal gem balance, territory treasury, purchases, treasury transfers, banker adjustments, Telegram withdrawals, achievement rewards, administrative inventory operations, account cleanup and related journals.

## Executive summary

The reviewed Worker composition exposes a small set of balance-changing paths, but they do not share one universal ledger:

- `financial_operations` records treasury transfers and Telegram withdrawals using an operation ID and terminal status.
- `bank_transactions` records banker-issued single-account credits/debits using Telegram `update_id`.
- `gem_spend_log` records eligible visual purchases for territory achievement progress; it is not a complete financial ledger.
- `user_items` and `city_items` record inventory ownership and a source label.
- `achievement_awards` records that a territory earned a visual reward; it is not a currency journal.

No automatic achievement path that mints gems was found. Achievement completion grants a visual into `city_items`. The only positive balance mutations found in the reviewed reachable paths are banker credits and treasury withdrawals from city to personal balance; treasury deposits/donations move personal funds into the treasury. Zero-balance row initialization is not a grant.

The most consequential accounting caveat is that the achievement metric named `gems` is calculated from `gem_spend_log`, which is populated by visual purchases only. Banker adjustments, treasury transfers, and Telegram withdrawals do not contribute. A personal purchase is attributed to one territory selected by the purchase service; if no territory can be attributed, no spend-log row is inserted. Account cleanup deletes a user's spend-log rows, which can lower a territory's historical achievement progress after that account is removed.

## 1. Balance and inventory model

| Store | Meaning | Key / ownership |
|---|---|---|
| `user_currency` | Personal gem balance | `telegram_id` |
| `city_treasury` | Territory treasury balance | `territory_id` |
| `user_items` | Personal visual inventory | `telegram_id + item_id` |
| `city_items` | Territory visual inventory | `territory_id + item_id` |
| `financial_operations` | Idempotency/status journal for selected transfer and withdrawal flows | `operation_id` |
| `bank_transactions` | Banker command journal | unique Telegram `update_id` |
| `gem_spend_log` | Territory-attributed visual purchase spend metric | `id` |
| `achievement_awards` | Territory achievement reward history | `territory_id + item_id` |
| `visual_discount_operations` | Banker discount-command journal; changes prices, not balances | Telegram `update_id` |

The schema defines both balances as integer values with zero defaults. The catalog and several transaction entry points use `INSERT OR IGNORE` to initialize missing zero-balance rows. Those statements create account rows, not gems.

## 2. Complete movement map found in the reviewed Worker paths

### Personal balance

**Credits**
- Banker command: positive direction updates `user_currency.balance = balance + amount`; the matching `bank_transactions` row is finalized in the same D1 batch.
- Territory treasury withdrawal: the shared idempotent transfer helper credits the personal account after conditionally debiting the territory treasury.

**Debits**
- Personal visual purchase: conditional balance debit, `user_items` insert and eligible `gem_spend_log` insert are one D1 batch.
- Banker command: negative direction conditionally debits the selected player account and finalizes the bank journal in the same D1 batch.
- Telegram personal withdrawal: conditionally debits the user's balance through `executeIdempotentFinancialTransfer`; the credit statement is a no-op guard because the value leaves the in-app ledger for a separately handled payout.

### Territory treasury

**Credits**
- Resident/manager deposit: personal balance is debited and treasury credited through `executeIdempotentFinancialTransfer`.
- Donation: personal balance is debited and treasury credited through the same helper; government territories are excluded.
- Banker command: positive direction credits the named territory treasury and finalizes `bank_transactions` atomically.

**Debits**
- Manager/owner withdrawal: treasury is debited and personal balance credited through the shared transfer helper.
- Treasury visual purchase: treasury debit, `city_items` grant and eligible `gem_spend_log` insert are one D1 batch.
- Banker command: negative direction conditionally debits the named territory treasury and finalizes `bank_transactions` atomically.
- Telegram treasury withdrawal: an authorized owner/manager can debit the treasury through the shared idempotent helper; the value leaves the in-app ledger for the separately handled payout.

### Inventory grants and removals that do not move gems

- Achievement evaluation inserts `city_items` with `source='achievement'` and records `achievement_awards`; it does not credit `user_currency` or `city_treasury`.
- Main-inspector Telegram inventory commands grant/remove personal or territory visuals using `source='main_inspector'` on grants. These operations do not debit or credit gems.
- Visual purchases grant `user_items` with `source='purchase'` or `city_items` with `source='treasury_purchase'`.
- Territory sticker awards in `territory_awards` are a separate award feature; they do not change gem balances or visual inventory.
- Deleting a customization item removes matching `city_items` rows and deactivates the item. The reviewed delete handler does not delete matching `user_items` rows, so personal ownership records can remain for an inactive catalog item; confirm whether this is intentional archival/restore behavior. The handler does not issue a gem refund. The reviewed manual inventory removal handler also deletes ownership without a balance credit. No refund path was found in these audited handlers.
- Banker discount commands change `customization_discounts` and write `visual_discount_operations`; they do not move balances. The effective discounted price is revalidated inside the purchase debit batch.

## 3. Atomicity, replay and journal coverage

| Operation | Balance + related state | Idempotency / journal | Source-level assessment |
|---|---|---|---|
| Deposit / donation / manager treasury withdrawal | Shared D1 batch: operation reservation, conditional debit, conditional credit, terminal status | `financial_operations.operation_id`; mismatched reuse rejected; existing processing row is not automatically replayed | Atomic batch and replay guard present |
| Telegram personal / treasury withdrawal | Shared helper; conditional debit plus terminal operation state; no in-app credit | `telegram-withdraw-<update_id>` in `financial_operations` | Internal debit is idempotent; payout settlement is outside the reviewed application flow |
| Banker player / treasury credit or debit | Balance mutation and success/rejected journal status in one D1 batch | Unique Telegram `update_id` in `bank_transactions` | Atomic for one target balance; duplicate webhook does not apply the same change twice |
| Personal / treasury visual purchase | Balance debit, inventory insert and spend-log insert in one D1 batch | Ownership `NOT EXISTS` predicate + unique inventory key; no `financial_operations` row | Atomic purchase bundle; retry after committed purchase resolves as already owned |
| Achievement visual grant | `city_items` insert followed by `achievement_awards` insert, as separate statements | Unique city inventory and achievement keys; recheck repairs missing inventory row | Idempotent/self-healing on recheck, but not one cross-table batch |
| Main-inspector inventory grant/remove | Single inventory insert/delete | Unique inventory key; source label on grant | No gem movement; no financial journal required for a non-financial action |
| Discount set/decrease | Discount-operation reservation and item-price updates | `visual_discount_operations` by Telegram update ID | Separate price-control journal, not a gem ledger |

Important distinctions:

1. `financial_operations` and `bank_transactions` are separate journals with different identifiers and semantics. Neither alone is a complete account statement.
2. Banker commands adjust one target balance per operation. A manual debit followed by a separate credit is not an atomic two-account transfer; the two entries can succeed or fail independently.
3. Telegram withdrawals debit the internal balance and then send a best-effort notification to the configured banker. The reviewed code does not record an external payout confirmation or settlement state. A successful in-app debit therefore proves the internal ledger change, not completion of the external payment.
4. Visual purchase notifications are best-effort and occur after the financial/inventory batch. A notification failure does not roll back a purchase.
5. The purchase service uses an ownership guard rather than `financial_operations`. Its retry behavior is appropriate for the current one-item ownership model, but purchase history is not available as a unified financial-operation record.

## 4. Achievement spend metric and attribution

The achievement evaluator computes the `gems` actual value as `SUM(gem_spend_log.amount)` for the territory. In the reviewed code, the only writer of this table is the visual purchase service.

Attribution for a personal purchase is selected in this order:
1. the treasury territory when the purchase is made from that treasury;
2. the first territory returned by the buyer's manager-city list;
3. otherwise the buyer's earliest approved membership territory.

The insert is conditional on a non-null territory and positive amount. Therefore a personal purchase by a user with no attributable territory is not represented in any territory's gem achievement total.

Consequences:
- Banker credits/debits, treasury deposits/donations, treasury withdrawals, and Telegram withdrawals do not increase the `gems` achievement metric.
- A territory purchase and a personal purchase attributed to that territory do increase it.
- A multi-territory resident's personal purchase is attributed to one selected territory, not split across all affiliations.
- The metric is a purchase-spend counter, not gross currency issuance, total circulation, net spend, or a full ledger balance.

These are source-confirmed semantics. Whether they match the intended game-economy rule needs product-owner confirmation; this audit does not recommend changing the metric.

## 5. Account deletion interaction

The account cleanup service removes the deleted user's:
- `user_currency` row;
- `user_items` rows;
- actor-owned `financial_operations`;
- `bank_transactions` rows where the account was the banker actor;
- `gem_spend_log` rows;
- `visual_discount_operations` rows where the account was the actor.

For bank transactions where the deleted account was the target and another account was the actor, the service nulls `target_telegram_id` and clears `target_query`. Territory treasury rows and territory-owned `city_items` / `achievement_awards` are not deleted by the personal-account cleanup path. Territory ownership is handled separately.

**Observed policy side effect:** because achievement progress reads the current `gem_spend_log` rows, deleting a user's spend history can reduce the territory's `gems` achievement total. If the threshold was previously reached but no reward was issued before cleanup, a later recheck may no longer satisfy it. Already recorded `achievement_awards` remain, so an already granted achievement is not automatically revoked by this cleanup path.

This is not labelled a defect until the intended retention rule is decided. It is a required policy decision: should deleted users' historical spending continue to count toward territory achievements, or should deletion intentionally remove that contribution?

## 6. Candidate findings for verification

| ID | Priority | Finding | Evidence / required decision |
|---|---|---|---|
| A11Y-ECON-01 | P1 | Economy records are split across operation, banker, purchase-spend and inventory journals; there is no single reconciled statement. | Decide whether separate purpose-specific journals are sufficient; test a cross-journal reconciliation report without changing runtime data. |
| A11Y-ECON-02 | P1 | Achievement `gems` counts only territory-attributed visual purchase spend, not all currency movements. | Confirm that this is the intended definition and confirm the no-territory attribution behavior. |
| A11Y-ECON-03 | P1 | Account cleanup deletes spend rows used by territory achievement progress. | Confirm whether deleted users' historical contributions should persist or be removed under the approved deletion policy. |
| A11Y-ECON-04 | P1 | Telegram withdrawal records the internal debit but the reviewed flow has no external payout settlement/confirmation state. | Confirm the operational banker workflow and how failed/uncompleted payouts are reconciled. |
| A11Y-ECON-05 | P2 | Banker credit/debit is a single-target adjustment; a manually paired debit and credit is not atomic across both accounts. | Confirm whether this is an intentional administrator primitive or whether a paired transfer workflow is required. |
| A11Y-ECON-06 | P2 | Manual inventory grants/removals are not represented in financial journals, and the reviewed removal/deactivation handlers do not refund gems. | Confirm that these are intentionally non-financial administrative actions and that removal is not expected to refund. |
| A11Y-ECON-07 | P2 | Achievement inventory and award-history writes are separate statements; recheck repairs inventory, but notification delivery is best-effort after the award row. | Test interruption between writes and notification failure; preserve the existing self-healing behavior unless a separate change is approved. |
| A11Y-ECON-08 | P2 | Customization-item deactivation clears territory inventory but leaves matching personal `user_items` rows. | Confirm whether personal ownership should remain dormant for possible reactivation or be explicitly retired; do not infer a refund. |

All findings are source-level candidates or policy questions, not runtime-confirmed defects.

## 7. Required E4/E5 verification

Run only after QA-1 through QA-5 isolation gates are implemented and proven.

### E4 — disposable Cloudflare-compatible D1
- Verify each positive and negative balance path with before/after balances and exact journal rows.
- Interleave banker credit/debit updates for the same target; replay the same Telegram update ID and prove exactly one balance mutation.
- Simulate banker debit followed by a failed second credit to demonstrate the current two-command boundary; do not perform this against production.
- Verify deposit, donation, treasury withdrawal and Telegram withdrawal replay using the same operation ID.
- Simulate a committed Telegram withdrawal whose banker notification fails; confirm the internal state and document the external reconciliation procedure.
- Run simultaneous personal and treasury purchases of the same item and competing balance debits; reconcile inventory, balances and `gem_spend_log`.
- Verify attribution for treasury purchase, personal purchase with one affiliation, multiple affiliations, and no affiliation.
- Verify that banker operations and Telegram withdrawals do not change achievement gem progress under current semantics.
- Simulate account cleanup against synthetic data and measure the territory achievement total before/after; verify `city_treasury`, `city_items` and `achievement_awards` remain as intended.
- Interrupt achievement processing between city inventory insertion, award-history insertion and notification; verify recheck repair and notification behavior.
- Verify manual inventory grant/remove and item deactivation do not alter balances or create misleading spend rows. Inspect whether personal `user_items` rows intentionally remain after item deactivation.
- Reconcile `user_currency`, `city_treasury`, `financial_operations`, `bank_transactions`, `gem_spend_log`, `user_items`, `city_items` and `achievement_awards`.

### E5 — Telegram Android WebView / operator workflow
- Repeat purchase, transfer, banker adjustment and withdrawal journeys with TalkBack and network interruption.
- Test WebView background/foreground and relaunch after a committed request with a lost response.
- Capture the user's displayed balance, the synthetic D1 state and the banker-facing withdrawal notification separately.
- Verify that no user-facing state implies external payout settlement when only the internal debit has committed.

## 8. Existing test evidence and limits

Reviewed tests:
- `tests/financial-atomicity.test.js` — source-text contract assertions for the shared helper, treasury transfer routes, purchases and deletion-lock guards.
- `tests/financial-recovery.integration.test.js` — SQLite in-memory transaction harness for processing/replay and bank balance+ledger behavior; this is not Cloudflare D1.
- `tests/customization-purchase-service.test.js` — mocked D1 purchase behavior, race/idempotency and best-effort notifications.
- `tests/telegram-bank-handler.test.js` — mocked banker command and treasury debit/credit behavior.
- `tests/treasury-telegram-withdrawal.test.js` — mocked personal/treasury withdrawal routing and replay behavior.

These tests cover important contracts, but they do not prove live Cloudflare D1 concurrency, real Telegram delivery, external payout settlement, or Telegram Android WebView recovery. No production D1, live Telegram transaction, or payout was used for this audit.

## 9. Source snapshot

| Source | SHA |
|---|---|
| `bot/src/features/treasury/service.js` | `5d175a0a1a0707f5d11ffdeefc607a3f755032c7` |
| `bot/src/features/customization/purchase-service.js` | `76d4131ce4acb923a694a9cf5d3bb233d6c859cd` |
| `bot/src/features/treasury/telegram-bank.js` | `9eb6d1f4d429668b498427100d04de93842c5894` |
| `bot/src/features/treasury/telegram-withdrawal.js` | `b7f395495d9a41efc2950bed31b71a6635686463` |
| `bot/src/features/customization/achievements.js` | `75d32a243829564fb6cc13332e8fcfc4761d6e8d` |
| `bot/src/features/customization/telegram-inventory.js` | `4b18b14f49b0d880b01e9b57f36fea927a43fcd2` |
| `bot/src/features/customization/admin-service.js` | `e3de947754e06d051233da895937ed0c6c7fa7df` |
| `bot/src/features/customization/catalog-service.js` | `b712a61d7ef4216556cc889cb29de314f0ca1e37` |
| `bot/src/features/customization/telegram-discounts.js` | `467c20812d4f9de9d74f2571b38d29adc6ee9a51` |
| `bot/src/features/admin-tools/account-cleanup-service.js` | `b4bc035b06124d79cec713604f79cc16a17cb5c5` |
| `bot/src/db/migrations/world-schema.js` | `2d657e0dacead52b05b17a61c1bb6e9f7895e465` |
| `bot/src/worker.js` | `388f9b1ac80e492c5dd66982435daacce7eca3b1` |

No application code, CSS, API contract, Worker configuration, database schema, roles, permissions, production data or business logic was changed. This document does not authorize implementation or a change to the approved account-deletion policy.