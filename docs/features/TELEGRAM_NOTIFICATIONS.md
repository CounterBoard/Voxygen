# Telegram notification delivery

**Status:** current implementation  
**Updated:** 2026-12-02  
**Runtime:** `bot/src/telegram/notifications.js`

## Responsibility

This module centralizes Telegram delivery used across Voxygen features:

- Per-territory notification preference checks.
- Territory activity broadcasts to managers and opted-in residents.
- Direct founder/mayor notices for membership/ownership changes.
- Purchase notifications to the configured banker.

The Worker composes the module once and injects its handlers into territory, achievement, treasury and customization services.

## Invariants preserved

- Explicit per-territory preferences override role defaults. Without an explicit preference, current managers receive notifications and ordinary residents remain opted out.
- Activity broadcasts include residents only when no manager-only reply markup is present and `managersOnly` is false. Every recipient is still filtered through the same preference check.
- Excluded actor IDs are skipped without changing recipient ordering or the existing sequential delivery behavior.
- Accounts with an active `account_deletion_locks` row are excluded from both preference-based territory broadcasts and direct manager notices, even before cleanup removes their memberships.
- Direct membership notices go to every current manager, intentionally bypassing resident preference checks. Recipient lookup and per-recipient Telegram failures are logged and do not throw into the membership mutation.
- Territory send failures return false; broadcast failures are logged and processing continues to other recipients.
- Territory photo broadcasts use the same manager/resident recipient set, per-territory notification preferences and account-deletion-lock checks as text broadcasts. They deliver `sendPhoto` with a caption (multipart `File` uploads for direct manager uploads, or an existing Telegram `file_id` after moderation), and can target residents only when managers already received the moderation photo.
- Banker purchase notices use `BANKER_TELEGRAM_ID`, preserve the buyer/contact/item/price/payment message formatting and remain best-effort so a Telegram outage cannot roll back a completed purchase.
- Existing parse modes, reply markup, HTML escaping and notification text remain unchanged.

## Regression coverage

- `tests/telegram-notifications-service.test.js` covers preference defaults, resident broadcast gating, direct manager delivery, deletion-lock recipient filtering and best-effort banker notifications.
- Existing purchase, manager voting, territory feedback and membership tests continue to exercise their injected notification handlers.
