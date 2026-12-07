# Territory award inventory and screenshot media delivery

**Date:** 2026-12-07  
**Area:** Main-inspector government territory appearance / Telegram territory activity notifications

## Government territory awards and banner read

The main-inspector government appearance panel was reading from the manager-scoped profile catalog endpoint. Government territories have no owner/manager/member relationship for the main inspector, so that endpoint discarded the requested territory ID and returned default banner values and an empty award inventory.

The panel now reads from `GET /api/customization/city?territoryId=...`, whose authorization explicitly supports the main-inspector role for government territories and returns the persisted banner fields and `territoryAwards`. The same endpoint is already used for banner writes. The existing `voxygen:awards-changed` refresh event now reloads the actual government territory inventory.

## Screenshot photo delivery

- Directly approved manager/inspector uploads now notify opted-in territory recipients with `sendPhoto` and an HTML caption, not a text-only `sendMessage`.
- The uploader is excluded; managers and opted-in residents retain the existing notification-preference and deletion-lock checks.
- Resident uploads continue to send the photo to managers for moderation. After approval, opted-in residents receive the approved screenshot as a photo using the Telegram `file_id`; managers are not sent a duplicate because they already received the moderation photo.
- Territory and author names are stripped of Minecraft formatting before HTML escaping and caption composition.
- Photo delivery remains best-effort; saving or approving the screenshot is not rolled back if Telegram delivery fails.

## Regression coverage

- `tests/territory-management-ui.test.js` covers the government appearance endpoint and refresh contract.
- `tests/territory-screenshots-service.test.js` covers photo notification arguments, uploader exclusion and moderation flow.
- `tests/telegram-notifications-service.test.js` exercises multipart photo delivery, Telegram file-ID delivery, preference filtering and resident-only broadcasts.
