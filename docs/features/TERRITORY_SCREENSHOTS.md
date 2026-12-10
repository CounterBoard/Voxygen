# Territory screenshots

**Status:** current implementation  
**Updated:** 2026-12-10  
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
- Government-territory screenshots are stored directly as approved images, without Telegram moderation. The post-compression binary limit remains 900 KB.
- Ordinary user screenshots are sent to territory managers for Telegram moderation; territory founders/mayors, inspectors and the main inspector receive direct approval without a moderation confirmation.
- Telegram file IDs remain the primary image reference. A bounded base64 cache is stored when Telegram file retrieval succeeds; image delivery prefers that cache and otherwise fetches the image from Telegram. Image responses use `Cache-Control: no-store` so browser caches cannot keep a screenshot visible after it is rejected or deleted.
- Only approved screenshots from approved territories appear in gallery listing or image delivery. Both the screenshot and its parent territory must be approved; rejected/pending screenshots and screenshots belonging to unapproved territories remain inaccessible through the public image route.
- The main inspector can moderate or delete screenshots. Territory managers can moderate pending screenshots and delete approved screenshots on their own non-government territories. The author of an approved screenshot can delete that screenshot on any territory, including government territories; authors cannot delete another user's screenshot. The API repeats the author-ID, main-inspector or current-manager authorization inside DELETE. Screenshot upload, HTTP moderation and Telegram callbacks pass the authenticated Telegram username into role resolution, preserving deployments where the main inspector is configured by username rather than numeric ID.
- Moderation updates are conditional on `status='pending'`, preventing a second approval/rejection from overwriting the first decision. The same UPDATE also rechecks the main-inspector branch or the actor's current verified owner/manager relationship. The original territory requester has no separate moderation privilege: losing manager status also removes the ability to moderate through an old Telegram callback. Approved screenshot deletion repeats the main-inspector/verified-manager and non-government checks inside DELETE. Both HTTP moderation and deletion also recheck the acting account's deletion lock inside their write statements, matching the Telegram callback path.
- Approving a screenshot through the HTTP moderation route still triggers territory achievement evaluation. Telegram callback moderation retains its existing callback acknowledgements and button cleanup behavior. Because Telegram callbacks do not pass through `requireUser`, they explicitly reject active account-deletion locks before role lookup and recheck the lock inside the moderation UPDATE. HTTP handlers use `requireUser` as the initial barrier and repeat the lock check inside their UPDATE/DELETE statements to close the same race.
- Screenshot gallery authors prefer the stored Minecraft nickname, then Telegram username, then `id<telegram_id>`. The territory detail read API also resolves the author's current role; nicknames belonging to inspectors and the main inspector use the semantic Mint/success text token.\n- When a founder/mayor uploads a screenshot to their own non-government territory, it is published directly. The shared preference-aware territory activity broadcast notifies managers and residents who enabled notifications for that territory, excluding the uploading founder/mayor. Explicitly disabled preferences and active account-deletion locks continue to suppress delivery.

## Module boundary

- `screenshots-service.js` receives authorization, D1 initialization, role/manager lookup, Telegram API access, achievement evaluation, CORS and JSON helpers through dependency injection.
- `bot/src/http/router.js` keeps HTTP route dispatch; Worker passes `handleScreenshotCallback` to the Telegram webhook dispatcher.
- Frontend compression, upload progress, gallery state and lightbox remain in `TerritoryScreenshotsPanel.jsx` and `TerritoryDetail.jsx`.
