# Territory screenshots

**Status:** current implementation  
**Updated:** 2026-12-07  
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
- Only the main inspector may upload to a government territory. Those screenshots are stored directly as approved images, without Telegram moderation. The post-compression binary limit remains 900 KB.
- Verified residents' ordinary-territory screenshots are sent to current territory managers for Telegram moderation. Founder/mayor uploads are approved directly; inspector uploads retain their direct-approval path.
- Telegram file IDs remain the primary image reference. A bounded base64 cache is stored when Telegram file retrieval succeeds; image delivery prefers that cache and otherwise fetches the image from Telegram. Image responses use `Cache-Control: no-store` so browser caches cannot keep a screenshot visible after it is rejected or deleted.
- Only approved screenshots from approved territories appear in gallery listing or image delivery. Both the screenshot and its parent territory must be approved; rejected/pending screenshots and screenshots belonging to unapproved territories remain inaccessible through the public image route.
- The main inspector can moderate or delete any screenshot. A screenshot author can delete their own approved screenshot, including on government territories. Territory managers can moderate pending screenshots and delete approved screenshots on their own non-government territories. Screenshot upload, HTTP moderation and Telegram callbacks pass the authenticated Telegram username into role resolution, preserving deployments where the main inspector is configured by username rather than numeric ID.
- Moderation updates are conditional on `status='pending'`, preventing a second approval/rejection from overwriting the first decision. The same UPDATE also rechecks the main-inspector branch or the actor's current verified owner/manager relationship. The original territory requester has no separate moderation privilege: losing manager status also removes the ability to moderate through an old Telegram callback. Approved screenshot deletion repeats the main-inspector/verified-manager and non-government checks inside DELETE. Both HTTP moderation and deletion also recheck the acting account's deletion lock inside their write statements, matching the Telegram callback path.
- Approving a screenshot through the HTTP moderation route still triggers territory achievement evaluation. Telegram callback moderation retains its existing callback acknowledgements and button cleanup behavior. Because Telegram callbacks do not pass through `requireUser`, they explicitly reject active account-deletion locks before role lookup and recheck the lock inside the moderation UPDATE. HTTP handlers use `requireUser` as the initial barrier and repeat the lock check inside their UPDATE/DELETE statements to close the same race.
- Screenshot gallery authors prefer the stored Minecraft nickname, then Telegram username, then `id<telegram_id>`. The current role is included in the detail payload so inspector and main-inspector nicknames can be styled in Mint.

## Module boundary

- `screenshots-service.js` receives authorization, D1 initialization, role/manager lookup, Telegram API access, achievement evaluation, CORS and JSON helpers through dependency injection.
- `bot/src/http/router.js` keeps HTTP route dispatch; Worker passes `handleScreenshotCallback` to the Telegram webhook dispatcher.
- Frontend compression, upload progress, gallery state and lightbox remain in `TerritoryScreenshotsPanel.jsx` and `TerritoryDetail.jsx`.

## Upload and deletion permissions (2026-12-06)

- On ordinary territories, verified founders/mayors and current residents may upload screenshots. Founder/mayor uploads are approved directly; resident uploads remain pending and are sent to the current managers for approval. Inspectors retain their direct-approval path.
- Non-residents cannot submit screenshots to an ordinary territory. The UI shows the upload control only to an owner/manager, resident or inspector.
- Government-territory screenshot upload is restricted to the main inspector and remains directly approved/stored without Telegram moderation.
- A screenshot author may delete their own approved screenshot, including on a government territory. The main inspector retains global deletion access; founders/mayors retain deletion access on their own ordinary territories. The DELETE statement repeats the author/manager/main-inspector checks and the account-deletion lock guard.
- Screenshot author labels prefer Minecraft nickname and use the uploader's current role. Inspector and main-inspector nicknames are rendered in Mint.

**Regression coverage:** `tests/territory-screenshots-service.test.js`, `tests/territory-screenshots-ui.test.js`, `tests/territory-read-service.test.js` and `tests/voxygen-change-request-ui.test.js`.


## Direct-upload notification behavior (2026-12-07)

Founder/mayor screenshots are stored directly after client-side JPEG compression and no longer generate a Telegram confirmation message to the uploader. After the screenshot is saved, the territory activity notification is sent as a Telegram photo with an HTML caption to current managers and residents who have enabled notifications for that territory; the uploader is excluded. Minecraft formatting codes are stripped from territory and author names before the caption is composed. Resident submissions still send the image to managers for moderation. After approval, the already-notified managers are not sent a duplicate; opted-in residents receive the approved screenshot itself as a photo, excluding the uploader.
