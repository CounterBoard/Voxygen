# Territory screenshot photo notifications

**Date:** 2026-12-07  
**Area:** Telegram territory activity notifications

## Screenshot photo delivery

- Directly approved manager/inspector uploads notify opted-in territory recipients with Telegram `sendPhoto` and an HTML caption, not a text-only `sendMessage`.
- The uploader is excluded; managers and opted-in residents retain the existing notification-preference and deletion-lock checks.
- Resident uploads continue to send the photo to managers for moderation. After approval, opted-in residents receive the approved screenshot as a photo using the Telegram `file_id`; managers are not sent a duplicate because they already received the moderation photo.
- Territory and author names are stripped of Minecraft formatting before HTML escaping and caption composition.
- Photo delivery remains best-effort; saving or approving the screenshot is not rolled back if Telegram delivery fails.
- Remove a duplicate `isMainInspector` prop from the screenshot panel invocation so the production build no longer emits the duplicate JSX attribute warning.

## Regression coverage

- `tests/territory-screenshots-service.test.js` covers photo notification arguments, uploader exclusion, moderation flow, and exact caption line breaks.
- `tests/telegram-notifications-service.test.js` exercises multipart photo delivery, Telegram file-ID delivery, preference filtering and resident-only broadcasts.
