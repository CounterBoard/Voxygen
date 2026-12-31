# Visual purchase: price, account scope, inventory and recovery audit

**Review type:** source-level purchase lifecycle audit; documentation only  
**Source baseline:** repository main  
**Scope:** selected personal / territory treasury account, displayed price and discount, purchase request, D1 debit and inventory grant, retry after uncertain network outcome, and post-purchase UI refresh.

## Executive summary

The purchase service has strong server-side protection against duplicate item acquisition: balance debit, inventory grant and the gem-spend journal are committed in one D1 batch, and the debit is conditional on the selected account not already owning the item. A concurrent or repeated request that finds the item already owned returns success without another debit.

The main risks are at the client/server boundary:

1. The account switcher changes the account label immediately but retains the previous account's balance in component state until the new full catalog read completes. If that read fails, the previous account's balance remains displayed under the newly selected account label.
2. The catalog's displayed price / discount is a snapshot from its last GET. The purchase POST sends item ID and account scope, not the price the user saw. The server recalculates using the current item price and active discount. A price or discount change after the catalog read can therefore cause a different charge from the displayed price; the purchase response does not return the charged price, and the client ignores its returned balance.
3. If the purchase commits but the network response is lost, the client displays a generic purchase error. A retry is protected against a second debit, but the already-owned response contains neither the current balance nor an explicit recovered-purchase result. The UI then relies on an unawaited catalog GET to discover ownership.
4. A successful POST followed by a failed catalog GET leaves the previous inventory snapshot in place. The error is visible, but the item can still appear purchasable until a successful refresh.
5. The Buy button has no per-item pending state, so rapid taps can issue concurrent requests. The server-side ownership guard prevents a second charge, but the client can produce redundant requests and confusing intermediate feedback.

The reviewed transaction logic does not show a double-charge defect for the same item and selected account. These findings concern price transparency, account-balance presentation, and recovery feedback. They are source-level findings, not runtime-confirmed defects.

## 1. User journey and account selection

The Visual screen starts with the personal account scope. For users who manage territories, the switcher cycles through personal and available treasury scopes. The scope is included in the POST body as accountScope.

The server independently resolves the requested treasury against the buyer's current manager-city list. An invalid or stale treasury scope is rejected with 403; it does not silently fall back to the personal account. For a treasury purchase, the debit statement additionally verifies that the buyer is still a verified user with a non-empty nickname and remains the territory owner or an assigned manager of an approved territory.

The purchase is immediate: the Buy button calls the purchase endpoint directly. There is no separate confirmation dialog or summary step showing the exact account and final amount immediately before the debit. This is a description of the current interaction, not an instruction to add a confirmation modal. Any such change requires a separate product decision and must preserve the existing layout unless explicitly approved.

### A11Y-PUR-01 — P1: account switch can retain the previous account's balance

The switch handler updates accountScope and changes the displayed account label in local state, but it does not clear or invalidate the existing data.balance. The new full catalog request begins in an effect after the state change. During that transition the prior balance can be rendered under the new account label. More importantly, loadFull catches a failed request by setting an error but does not clear the previous data; after loading ends, the old balance can remain visible under the newly selected account.

**Impact:** a personal balance can be mistaken for a treasury balance, or one territory's treasury balance for another's. The error message may be present, but the displayed number is still not the selected account's confirmed balance.

**Required test:** switch between personal and treasury scopes while forcing the new GET to fail. The old account's amount must not be presented as the new account's current balance. Repeat with slow responses and rapid scope changes.

## 2. Displayed price, discounts and server charge

The catalog card displays item.price and, while discount_percent / discount_expires_at appear active according to the client clock, displays discounted_price and a countdown. The countdown clock is refreshed every 15 seconds.

The purchase request sends itemId and accountScope; it does not send an expected price, expected discount, catalog revision or quote token. The purchase service re-reads the active item and current discount at request time, computes purchasePrice on the server, and then validates the same base price and discount percentage again in the conditional debit statement within the D1 batch.

This protects the transaction from a price/discount mutation between the server's initial read and its batch. It does not compare the server's current price with the price previously shown in the user's already-loaded catalog.

### A11Y-PUR-02 — P1: server can charge a current price different from the catalog snapshot

If an inspector changes an item's price while a user has the Visual screen open, the POST uses the new server-side price even though the card can still show the old price. Likewise, if a discount expires between the last 15-second UI clock update and the purchase request, the card can briefly show the discounted price while the server sees no active discount and charges the full price. The server returns the final balance and account scope, but not the actual purchasePrice; the client ignores even the returned balance.

The server remains authoritative and does not use a client-supplied amount, which is correct for financial integrity. However, the current contract does not guarantee that the amount displayed immediately before a click is the amount charged.

**Required test:** load a catalog, change the item price or discount in the test fixture without refreshing the client, then purchase. Verify the UI cannot imply that the stale displayed price was charged. Include the discount-expiry boundary within the 15-second UI timer window. The acceptance contract must decide whether to refresh / obtain a server quote before purchase or return and display the committed charge; do not choose an implementation without approval.

### Discount race protection

If the discount percentage changes after the purchase service reads it but before the D1 batch, the conditional debit fails because the currently active discount no longer matches the expected percentage. If the discount expires during that interval, the conditional active-discount lookup returns zero and the batch rejects the stale discounted price. The service then returns 409 with a message to refresh the catalog. No debit or inventory grant occurs in that failed batch.

This protection is distinct from the stale catalog snapshot described above: the latter can still be charged at a different, current server price because the POST does not carry the displayed expected price.

## 3. Atomic debit, inventory and spend record

For a personal purchase, the service executes one D1 batch:
1. conditionally debit user_currency, requiring sufficient balance, no existing user_items ownership, no account-deletion lock, and unchanged active item / price / discount / eligibility;
2. insert user_items with source purchase only when the debit changed one row;
3. insert gem_spend_log only when the debit changed one row and a positive spend-attribution territory exists.

For a territory purchase, the equivalent batch debits city_treasury, inserts city_items with source treasury_purchase, and writes the spend log. The debit predicate also verifies current user and territory eligibility.

If the first batch statement changes no rows, the service re-reads ownership and balance. Existing ownership returns alreadyOwned without a second debit or notification. Insufficient balance returns an insufficient-funds response; changed item / discount / eligibility conditions return 409. This is the server-side retry/concurrency guard for a given account and item.

The spend journal is not guaranteed for every personal purchase: if no attributed territory can be resolved from manager cities or approved memberships, the item and balance transaction can still commit while the spend-log insert is skipped. This is already tracked in the gem economy audit; retain that cross-reference rather than silently changing achievement attribution.

## 4. Lost response and post-commit behavior

The purchase operation does not use a client-generated operation ID. Instead, it relies on the uniqueness / NOT EXISTS ownership guard for the selected account and item. This makes a retry after an uncertain response safe from a second debit for that same item/account, provided the ownership row committed with the debit in the D1 batch.

If the original response is lost after commit:
- the first client attempt can show a generic network / purchase error even though the purchase succeeded;
- a retry sees the item as already owned and returns { ok: true, alreadyOwned: true, accountScope } without a balance;
- the client treats that as success and starts loadFull(), but does not await the read;
- if the read fails, the stale catalog can continue showing the item as unowned and the old balance, with a generic catalog-load error.

The server does not send a second banker / manager purchase notification on the already-owned replay. Notifications, marker setup and achievement evaluation occur after the financial batch and are best-effort; their failure does not roll back the committed purchase. The client cannot infer notification delivery from purchase success.

### A11Y-PUR-03 — P2: uncertain commit is safe to retry but not clearly recoverable in the UI

The server's already-owned response prevents a duplicate charge but does not communicate the authoritative current balance or distinguish a recovered prior purchase from an ordinary already-owned item. The first failed attempt is not automatically reconciled. The UI relies on a later catalog GET, which is unawaited and can fail independently.

**Required test:** let the D1 batch commit, then drop the HTTP response. Confirm the first UI attempt reports an uncertain outcome rather than an unqualified failure. Retry and prove no second debit or spend-log row occurs. Then fail the follow-up catalog GET and verify that the UI does not continue to present an unowned item / old balance as current.

### A11Y-PUR-04 — P2: no per-item pending state for repeated taps

The Buy button is disabled only when the item is already present in the last loaded owned list. It is not disabled while that item's POST is in flight. Rapid taps can therefore send multiple purchase requests. The service's atomic ownership guard should allow only one debit and one inventory grant; subsequent requests should resolve as alreadyOwned.

**Required test:** trigger two or more same-item POSTs concurrently for both personal and treasury scopes. Verify one debit, one inventory row, at most one spend-log row, no duplicate notifications, and a single stable UI outcome. Do not rely solely on a source-regex assertion.

## 5. Existing tests and evidence limits

Reviewed tests/customization-purchase-service.test.js:
- personal purchase with active discount checks debit, inventory grant and spend journal in one mocked D1 batch;
- territory treasury purchase checks treasury debit, city inventory grant and manager notification;
- already-owned item does not debit or notify;
- insufficient personal / treasury balance rejects before batch;
- government and hidden item restrictions are checked;
- a simulated batch race returning zero changes and subsequent ownership returns alreadyOwned;
- account deletion lock rejects the batch;
- notification, marker and achievement failures do not undo a completed purchase;
- stale / invalid treasury scope is rejected rather than falling back to personal balance.

The purchase-service tests use a mocked D1 harness. They do not execute the purchase service against a real Cloudflare D1 runtime or prove concurrent Cloudflare transaction behavior.

Reviewed tests/customization-ui.test.js: these are source-text contract assertions. They verify endpoint names, account-scope guards, and purchase endpoint presence, but do not mount React, assert the rendered price, change a discount after catalog load, switch accounts with a failed read, or simulate lost HTTP responses.

The financial recovery integration suite exercises the shared transfer helper and bank ledger using an SQLite harness when its optional module is available; it is not an end-to-end purchase UI or Cloudflare D1 test.

No browser component test, disposable Cloudflare D1 purchase test, or Telegram Android WebView / TalkBack purchase test was executed during this audit.

## 6. Required acceptance matrix

### E3 / E4
- Personal account purchase: exact displayed amount, one balance debit, one user_items row, one spend-log row when attribution exists.
- Treasury purchase: selected territory scope, current manager authorization, one treasury debit, one city_items row, correct spend-log attribution.
- Account switch with successful, slow, failed and out-of-order full catalog responses; never display one account's balance as another account's confirmed balance.
- Price changed after catalog load; test displayed-versus-committed amount behavior.
- Discount expires inside the 15-second UI timer window; test displayed-versus-committed amount behavior.
- Discount changes between server read and D1 batch; verify 409 and no partial debit / inventory / spend row.
- Insufficient balance, hidden / government item, removed / inactive item, deleted account lock, revoked manager permission and unapproved territory.
- Double tap / concurrent requests; exactly one debit and one inventory grant.
- Commit followed by dropped response; safe retry and deterministic recovery of balance and ownership.
- Commit followed by failed catalog GET; do not leave the prior balance / unowned state looking authoritative.
- Verify notifications and achievement side effects are not treated as proof of purchase commit or financial rollback.

### E5 — Telegram Android WebView
Repeat the above critical journeys on a supported Android device, including slow / offline network, app background and foreground, WebView relaunch, and TalkBack. Capture the displayed amount, selected account, HTTP response, synthetic D1 rows and final balance independently.

## 7. Source snapshot

| Source | SHA |
|---|---|
| src/features/customization/CustomizationScreen.jsx | 4b3b37c6f603090e5f86dc4ed9cebe08da2755bf |
| bot/src/features/customization/purchase-service.js | 76d4131ce4acb923a694a9cf5d3bb233d6c859cd |
| bot/src/http/router.js | cd1823d38a8edc22e99f365c78283330a5654797 |
| tests/customization-purchase-service.test.js | f7dababfa80fb0c271c6c7b83022a29549a93f82 |
| tests/customization-ui.test.js | a59a60aa6c9808693161173cdf55b763b09e84eb |
| tests/financial-recovery.integration.test.js | a5d8045866e63be0194b4e5dcb98d835506a34b2 |

## 8. Scope and implementation gate

This audit documents the current interaction and required verification. It does not authorize adding a confirmation modal, changing displayed prices, introducing purchase operation IDs, changing the D1 batch, modifying account eligibility, changing discounts, changing achievement attribution, or altering notifications.

Preserve the current screen structure, control positions, purchase flow, account scopes, role restrictions, server-side price authority, transaction semantics and inventory ownership rules until a separate implementation proposal is reviewed and approved. No application code, CSS, Worker, API, database schema, production balance, account or live purchase was changed. E3/E4 and E5 evidence remain pending.