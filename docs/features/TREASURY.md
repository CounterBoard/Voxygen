# Treasury and gem withdrawals

**Updated:** 2026-12-06

## Module boundaries

- `bot/src/features/treasury/service.js` owns personal and territory treasury reads, API deposits/donations/withdrawals, financial-operation identifiers and the shared idempotent D1 transfer helper.
- `bot/src/features/treasury/telegram-withdrawal.js` owns Telegram personal and territory treasury withdrawal commands, their parsing, normalized territory lookup and banker notification formatting.
- `bot/src/features/treasury/telegram-bank.js` owns configured-banker message validation, bank command parsing, player/territory resolution, atomic balance updates and the `bank_transactions` ledger. Visual-discount messages are delegated to the customization feature through injected parser/handler callbacks.
- `bot/src/telegram/formatting.js` removes Minecraft color/style codes from dynamic text before Telegram HTML escaping and provides clean, escaped, copyable inline-code formatting for Minecraft nicknames.
- `bot/src/worker.js` composes these modules with D1 initialization, permissions and Telegram delivery; `bot/src/http/router.js` owns HTTP method/path dispatch and receives the composed handlers.
- `bot/src/telegram/webhook.js` keeps the Telegram message dispatch order and calls the injected withdrawal handler before the injected banker handler and inspector commands. Banker balance transfers are handled by the treasury module; visual discounts are delegated to `bot/src/features/customization/telegram-discounts.js`.

## Telegram withdrawal behavior

Personal withdrawals accept a negative amount command, for example `-25` or `- 25`. Territory treasury withdrawals accept either `North City -25` or `-25 North City`. The parser also accepts the Unicode minus sign.

A withdrawal must be a safe positive integer and may not exceed 1,000,000,000 gems. Territory names are resolved against approved territories after Unicode normalization, Minecraft formatting removal, HTML/Markdown wrapper cleanup, invisible-character removal and whitespace/case normalization. If a target-first negative command does not match an approved territory, the withdrawal handler returns control to the webhook so a banker command for a player nickname (for example, `CounterBoard-1`) can be resolved by the bank handler. A matching territory withdrawal is permitted only for its founder or manager. The user-facing invalid-amount prompt intentionally does not expose the internal upper bound. Both personal and territory withdrawal commands are accepted only in private chats; group/supergroup commands receive a safe notice without exposing personal or treasury balances.

## Banker commands and ledger invariants

- Only a message from `BANKER_TELEGRAM_ID` in that user's private chat is accepted for bank/discount command processing. The treasury handler routes discount commands to the customization handler.
- Player targets resolve through the existing `users` and `user_directory` lookup and must identify exactly one Telegram user. Approved territory names are checked first; ambiguous territory names are rejected rather than interpreted as player names.
- Each accepted bank command reserves its Telegram `update_id` in `bank_transactions`. Replayed updates with a terminal ledger status do not perform another balance change.
- Visual-discount commands use a separate `visual_discount_operations` idempotency ledger. Its actor ID is protected by D1 insert/update triggers against active account-deletion locks; a locked banker's command is rejected before discounts are applied.
- The balance update and transition of the ledger row to `success` or `rejected` are committed in one D1 batch. User balance changes also require the target account not to be deletion-locked.
- Territory debits notify eligible founders/mayors who enabled territory notifications, excluding the banker; territory credits retain the established manager/resident notification behavior.
- User balance changes retain the recipient notification and the banker's private receipt. A processing failure keeps the ledger row retryable and returns a retryable webhook error.

## Financial and webhook invariants

- The handler delegates every accepted transfer to `executeIdempotentFinancialTransfer`; it does not maintain a second transaction implementation.
- The operation identifier remains `telegram-withdraw-<update_id>`, and the operation type distinguishes personal and territory treasury withdrawals.
- Conditional D1 debits require sufficient funds and are guarded against active account-deletion locks.
- API deposits recheck approved-territory status and the actor's current founder/manager/member relation inside the debit statement; donations recheck that the territory is still approved and non-governmental and has at least one founder/manager whose account is not under deletion lock, both before the transfer and inside the atomic debit statement.
- API and Telegram user-initiated treasury withdrawals recheck the actor's current founder/manager relation and approved-territory status inside the same D1 statement that debits the treasury. Founder authorization checks `territories.owner_telegram_id` as well as `territory_managers`, because the founder is stored separately and does not have to occupy a manager-table row. A role revoked after the initial UI/handler check therefore cannot authorize a stale withdrawal.
- Visual purchases paid from a territory treasury also recheck that the buyer is still a verified owner/manager of the approved territory in the same D1 debit statement. An explicitly requested treasury scope that is no longer available is rejected; it is never silently converted into a personal-balance purchase.
- Both personal and treasury visual purchases revalidate the item's active state, current price, government-only/hidden visibility and active discount inside the same D1 batch that debits the balance. If the catalog changes after the initial read, the purchase is rejected with a refresh prompt instead of applying stale terms.
- The idempotency helper keeps the operation record, debit, credit placeholder and terminal status in one D1 batch. A completed replay must not debit again or send duplicate notifications.
- Failed or rejected transfers retain the existing Telegram response contract; a successful operation reads the resulting balance, attempts the configured banker notification and replies to the originating chat.
- API donations and deposits notify eligible managers and residents who enabled that territory's notifications, excluding the donor/depositor. Both messages include the `сц` suffix and are suppressed for replayed operations.
- Every successful expense from a territory treasury (API withdrawal, Telegram withdrawal command, banker debit, or purchase paid from the territory treasury) notifies only founders/mayors who enabled that territory's notifications, excluding the actor. Failed and replayed operations do not send duplicate expense notices.
- Minecraft nicknames shown in bot messages use Telegram HTML `<code>` formatting so they can be copied easily.
- Minecraft formatting codes (legacy § color/style codes and hex colors) are display-only: they are removed before Telegram messages are built and before banker/treasury command targets are resolved. For example, §4§lTest -25 is treated exactly like Test -25; the command's debit behavior is unchanged.
- Banker notification failure is intentionally non-fatal after a successful financial transfer.
- The webhook dispatcher continues to perform its account-deletion lock check before dispatching user messages.

## Validation

The relevant automated coverage is in `tests/security-and-bank.test.js`, `tests/financial-atomicity.test.js`, `tests/telegram-bank-handler.test.js`, `tests/visual-discount-handler.test.js`, `tests/treasury-service.test.js`, `tests/treasury-telegram-withdrawal.test.js` and `tests/telegram-bank-handler.test.js`, `tests/treasury-notifications.test.js` and `tests/telegram-formatting.test.js`. Preserve these tests when changing command syntax, permission checks, transfer idempotency, lock predicates or notification behavior.

## Banker read-only information commands (2026-12-06)

The configured banker may request account information in the banker's private chat without creating a financial ledger entry:

- `<territory name> баланс` — reads the territory's gem treasury balance.
- `<Minecraft nickname or Telegram username> баланс` — reads the user's personal gem balance.
- `<territory name> инвентарь` — lists all visual names in the territory inventory, one name per line in Telegram `<code>` formatting.
- `<Minecraft nickname or Telegram username> инвентарь` — lists all visual names in the user's inventory using the same monospaced line format.

Approved territory names are resolved before user identities. User lookup uses the existing unique-match resolver over `users` and `user_directory`; ambiguous or missing identities return a safe error. These commands are read-only: they do not reserve `bank_transactions`, change balances, or send transfer notifications. They retain the existing configured-banker/private-chat and account-deletion-lock checks.

**Regression coverage:** `tests/telegram-bank-handler.test.js` covers command parsing, player balance lookup, territory inventory formatting and the absence of a transfer-ledger write.
