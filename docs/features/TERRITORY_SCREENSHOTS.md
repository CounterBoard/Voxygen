# Territory screenshots

**Status:** current implementation  
**Updated:** 2026-12-26  
**UI source:** `src/features/territory-details/TerritoryScreenshotsPanel.jsx`  
**API source:** `bot/src/features/territories/screenshots-service.js` (composed by `bot/src/worker.js`)

## Purpose

The territory detail page lets verified users upload screenshots, displays approved screenshots, and lets authorized managers or the main inspector moderate or delete them. The service owns screenshot upload, persistence, moderation, listing, deletion and image delivery. The API router owns HTTP method/path matching; Worker composes the service and retains Telegram webhook dispatch.

## API contracts

| Action | Route |
| --- | --- |
| Upload | `POST /api/screenshots` (multipart: `territoryId`, `photo`, `initData`) |
| List approved screenshots | `GET /api/screenshots?territoryId=...` |
| Serve approved image | `GET /api/screenshots/:id` |
| Delete approved screenshot | `DELETE /api/screenshots/:id` |
| Moderate screenshot | `POST /api/screenshots/:id` with `{ initData, approve }` |

The route paths, methods, multipart fields, response shapes and status codes remain unchanged. Telegram moderation callbacks retain `screenshot_ok:<id>` and `screenshot_no:<id>`.

## Workflow and invariants

- Upload requires a verified user, an approved territory, a JPEG file and the existing 10 MB source-file limit.
- The frontend continues to compress images to 1280 px maximum dimension and JPEG quality 0.70 before upload.
- Government-territory screenshots are published directly as approved, without Telegram moderation. The post-compression binary limit remains 900 KB.
- A current verified territory founder/mayor can publish directly to an ordinary territory without Telegram approval. Inspectors, including the main inspector, do not bypass this approval requirement unless they are also a current founder/mayor; government territories remain the explicit exception. After direct publication or successful approval, the service sends a best-effort Telegram photo message only to users who both have an enabled preference for the territory and are current members of it: the primary founder, another founder/mayor, or a resident. A non-member's preference row (including the main inspector's) is not sufficient. The screenshot author is excluded only when they are a current founder/mayor; an ordinary resident author who subscribed receives the notification too. Its caption is exactly `📷 Новый скрин территории <город>` followed by `👤 <username>` on the immediately following line. Direct publications upload the JPEG once to the private Telegram channel configured by `SCREENSHOT_STORAGE_CHAT_ID`, then persist the returned bot-scoped `file_id` and `file_unique_id` in D1 with `image_data=NULL`. The author is not sent a Telegram photo message. For ordinary territories, eligible subscriber notifications reuse the stored `file_id`; government-territory notification behavior remains unchanged. The notification helper rechecks the preference before sending. Direct-publication notifications run through the Worker execution context's `waitUntil`, so delivery does not delay the upload response or toast. Notification delivery does not roll back publication or approval.
- Screenshot list and territory-detail rows expose `is_inspector` from the `inspectors` roster (and recognize the configured main inspector) so inspector authors' nicknames can be styled mint in the gallery.
- Screenshots from users and inspectors who are not current territory managers are sent to territory managers for Telegram moderation. A main inspector cannot approve their own pending screenshot; another authorized founder/mayor must approve it. A manager who is also an inspector may still publish directly in their manager capacity.
- Pending screenshots retain Telegram file IDs from the manager-moderation photo messages and are delivered lazily from Telegram. These pending photo messages are sent to each current manager, not to the storage channel. Direct founder/mayor and government-territory uploads use the private Telegram storage channel. Both upload paths set `image_data=NULL`, so new screenshot uploads do not write image bytes to D1. Since schema v47, every original storage-channel message and every manager-chat moderation copy is tracked in `screenshot_media_messages` using its `chat_id`, `message_id` and message kind. The `image_data` fallback remains supported read-only for older rows and is not migrated or rewritten. Image responses use `Cache-Control: no-store`; rejected screenshots remain inaccessible through the public gallery/image route because only approved rows are served.
- Only approved screenshots from approved territories appear in gallery listing or image delivery. Both the screenshot and its parent territory must be approved; rejected/pending screenshots and screenshots belonging to unapproved territories remain inaccessible through the public image route. A rejected row and its Telegram media are retained for moderation history; rejection removes only the inline buttons from all tracked manager-chat copies.
- The main inspector can moderate or delete screenshots. Territory managers can moderate pending screenshots and delete approved screenshots on their own non-government territories. The author of an approved screenshot can delete that screenshot on any territory, including government territories; authors cannot delete another user's screenshot. The API repeats the author-ID, main-inspector or current-manager authorization inside DELETE. Screenshot upload, HTTP moderation and Telegram callbacks pass the authenticated Telegram username into role resolution, preserving deployments where the main inspector is configured by username rather than numeric ID.
- Moderation updates are conditional on `status='pending'`, preventing a second approval/rejection from overwriting the first decision. The same UPDATE also rechecks the main-inspector branch or the actor's current verified owner/manager relationship. The original territory requester has no separate moderation privilege: losing manager status also removes the ability to moderate through an old Telegram callback. Approved screenshot deletion repeats the main-inspector/verified-manager and non-government checks inside DELETE. Both HTTP moderation and deletion also recheck the acting account's deletion lock inside their write statements, matching the Telegram callback path.
- Approving a screenshot through the HTTP moderation route still triggers territory achievement evaluation. Telegram callback moderation retains its existing callback acknowledgements. On final rejection, both HTTP and Telegram callback moderation preserve the rejected screenshot row and all Telegram media copies, but remove inline moderation controls from every tracked manager-chat copy after either final decision. Because Telegram callbacks do not pass through `requireUser`, they explicitly reject active account-deletion locks before role lookup and recheck the lock inside the moderation UPDATE. HTTP handlers use `requireUser` as the initial barrier and repeat the lock check inside their UPDATE/DELETE statements to close the same race.
- Screenshot gallery authors prefer the stored Minecraft nickname, then Telegram username, then `id<telegram_id>`. Inspector-authored screenshot nicknames use mint text in both gallery thumbnails and the full-screen lightbox; Minecraft formatting codes are stripped for these labels so they cannot override the mint color.

## Telegram storage configuration

- Configure the Worker variable `SCREENSHOT_STORAGE_CHAT_ID` with the numeric chat ID of the private channel (typically a negative ID beginning with `-100`). The bot must be an administrator with permission to post photos. Do not use the channel invite link as the value.
- Direct founder/mayor and government-territory uploads fail closed with HTTP 503 when the variable is missing, and with HTTP 502 when Telegram rejects the storage upload or does not return a photo `file_id`. No approved D1 row is created in either case. Existing permission checks and the `approved` status assignment are unchanged.
- The storage channel is not a user-facing notification destination. Deleting a screenshot removes its Voxygen D1 row and makes it unavailable through the gallery API. For uploads tracked since schema v47, Voxygen also attempts to delete the original channel message and every manager-chat moderation copy. Only Telegram-confirmed deletions clear the corresponding `screenshot_media_messages` row; failures remain visible in read-only diagnostics. Telegram Bot API `deleteMessage` is limited to messages sent less than 48 hours earlier; in channels the bot needs `can_post_messages` to delete its own posts, and private manager-chat copies are outgoing bot messages ([Bot API](https://core.telegram.org/bots/api#deletemessage)). Media uploaded before schema v47 has no stored source-message coordinates; older messages or any Telegram deletion failures may remain externally. Failed deletion references are not retried automatically on a schedule.
- Telegram `file_id` values are scoped to this bot. If the bot identity/token is replaced, existing Telegram-backed screenshot references may no longer be usable.

## Module boundary

- `screenshots-service.js` receives authorization, D1 initialization, role/manager lookup, Telegram API access, achievement evaluation, CORS and JSON helpers through dependency injection.
- `bot/src/http/router.js` keeps HTTP route dispatch; Worker passes `handleScreenshotCallback` to the Telegram webhook dispatcher.
- Frontend compression, upload progress, gallery state and lightbox remain in `TerritoryScreenshotsPanel.jsx` and `TerritoryDetail.jsx`.
